import { PrismaClient } from '@prisma/client';
import { createChildLogger } from '../logger.js';
import { Category, type L2Result, type Submission } from '../types/index.js';
import { L2CrossVerifier } from './L2CrossVerifier.js';

const log = createChildLogger('AgentOrchestrator');

interface AgentSubmission {
  agentAddress: string;
  submissionId: string;
  reportHash: string;
  proofData: Record<string, unknown>;
  submittedAt: Date;
}

/**
 * AgentOrchestrator — 복수 에이전트 제출물 수집 및 L2 교차 검증 트리거
 * 동일 미션에 참여한 에이전트들의 제출물을 수집하여 비교
 */
export class AgentOrchestrator {
  private readonly crossVerifier = new L2CrossVerifier();

  constructor(
    private readonly prisma: PrismaClient,
    private readonly minAgents: number = 2,
    private readonly maxWaitMs: number = 7 * 24 * 60 * 60 * 1000, // 7일
  ) {}

  /**
   * 미션에 대한 에이전트 제출물이 충분한지 확인
   * 충분하면 L2 교차 검증 실행
   */
  async checkAndTriggerL2(missionId: string): Promise<{
    ready: boolean;
    l2Result?: L2Result;
    reason?: string;
  }> {
    const submissions = await this.collectSubmissions(missionId);

    log.info({
      missionId,
      submissionCount: submissions.length,
      minRequired: this.minAgents,
    }, 'Checking L2 readiness');

    if (submissions.length < this.minAgents) {
      return {
        ready: false,
        reason: `Insufficient agents: ${submissions.length}/${this.minAgents}`,
      };
    }

    // 에이전트 고유 여부 확인 (동일 에이전트 중복 제출 방지)
    const uniqueAgents = new Set(submissions.map((s) => s.agentAddress));
    if (uniqueAgents.size < this.minAgents) {
      return {
        ready: false,
        reason: `Insufficient unique agents: ${uniqueAgents.size}/${this.minAgents}`,
      };
    }

    // L2 교차 검증 실행
    const l2Submissions: Submission[] = submissions.map((s) => ({
      id: s.submissionId,
      missionId,
      submissionId: s.submissionId,
      category: Category.RESEARCH, // L2는 RESEARCH/COLD_CASE에서만 사용
      reportHash: s.reportHash,
      proofData: s.proofData,
      agentAddress: s.agentAddress,
    }));

    const l2Result = await this.crossVerifier.verify(l2Submissions);

    log.info({
      missionId,
      agentCount: l2Result.agentCount,
      consensusReached: l2Result.consensusReached,
      convergenceScore: l2Result.convergenceScore,
    }, 'L2 cross-verification complete');

    return { ready: true, l2Result };
  }

  /**
   * 미션에 대한 모든 에이전트 제출물 수집
   */
  private async collectSubmissions(missionId: string): Promise<AgentSubmission[]> {
    const requests = await this.prisma.verificationRequest.findMany({
      where: {
        missionId,
        status: { in: ['COMPLETED', 'L2_PROCESSING'] },
      },
      include: {
        layerResults: {
          where: { layer: 1 },
          orderBy: { processedAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    return requests
      .filter((r: { layerResults: unknown[] }) => r.layerResults.length > 0)
      .map((r: { submissionId: string; reportHash: string; proofData: unknown; createdAt: Date; [key: string]: unknown }) => ({
        agentAddress: (r as Record<string, unknown>)['agentAddress'] as string ?? 'unknown',
        submissionId: r.submissionId,
        reportHash: r.reportHash,
        proofData: (r.proofData as Record<string, unknown>) ?? {},
        submittedAt: r.createdAt,
      }));
  }

  /**
   * 특정 미션의 교차 검증 타임아웃 여부 확인
   */
  async isTimedOut(missionId: string): Promise<boolean> {
    const oldest = await this.prisma.verificationRequest.findFirst({
      where: { missionId },
      orderBy: { createdAt: 'asc' },
    });

    if (!oldest) return false;

    const elapsed = Date.now() - oldest.createdAt.getTime();
    return elapsed > this.maxWaitMs;
  }
}
