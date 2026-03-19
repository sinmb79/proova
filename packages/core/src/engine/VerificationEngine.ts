import { PrismaClient } from '@prisma/client';
import {
  Category,
  VerificationStatus,
  type IVerificationModule,
  type L1Result,
  type L2Result,
  type L3Result,
  type Submission,
  type VerificationRequest,
  ModuleNotFoundError,
  VerificationError,
} from '../types/index.js';
import { VerdictResolver } from './VerdictResolver.js';
import { FeeCalculator } from './FeeCalculator.js';
import { createChildLogger } from '../logger.js';

const log = createChildLogger('VerificationEngine');

/**
 * VerificationEngine — 메인 검증 오케스트레이터
 * 카테고리별 모듈 로드 → L1 실행 → 결과에 따라 L2/L3 에스컬레이션
 */
export class VerificationEngine {
  private readonly modules = new Map<Category, IVerificationModule>();
  private readonly verdictResolver = new VerdictResolver();
  private readonly feeCalculator: FeeCalculator;

  constructor(
    private readonly prisma: PrismaClient,
    feeCalculator?: FeeCalculator,
  ) {
    this.feeCalculator = feeCalculator ?? new FeeCalculator();
  }

  /** 검증 모듈 등록 */
  registerModule(module: IVerificationModule): void {
    this.modules.set(module.category, module);
    log.info({ category: module.category }, 'Verification module registered');
  }

  /** 메인 검증 처리 진입점 */
  async processVerification(requestId: string): Promise<void> {
    const request = await this.prisma.verificationRequest.findUniqueOrThrow({
      where: { id: requestId },
    });

    const module = this.modules.get(request.category as Category);
    if (!module) {
      throw new ModuleNotFoundError(request.category as Category);
    }

    try {
      // L1 자동 검증
      await this.updateStatus(requestId, VerificationStatus.L1_PROCESSING, 1);

      const submission = this.toSubmission(request);
      const l1Result = await module.verifyL1(submission);

      await this.saveLayerResult(requestId, 1, l1Result, l1Result.passed);

      log.info({ requestId, l1Passed: l1Result.passed, confidence: l1Result.confidence }, 'L1 verification complete');

      // 카테고리별 요구 계층 판단
      const requiredLayers = this.getRequiredLayers(request.category as Category);

      // L1만 필요한 경우 (MATH)
      if (requiredLayers.max === 1 || !l1Result.escalateToL2) {
        const { verdict, reason } = this.verdictResolver.resolve(
          request.category as Category,
          l1Result,
        );
        await this.completeVerification(requestId, verdict, reason);
        return;
      }

      // L2 에스컬레이션 필요
      if (l1Result.escalateToL2 && requiredLayers.max >= 2) {
        await this.updateStatus(requestId, VerificationStatus.L2_PROCESSING, 2);

        // L2는 복수 에이전트 결과 비교 — 별도 AgentOrchestrator가 처리
        // 여기서는 상태만 업데이트하고 L2 큐에 추가
        log.info({ requestId }, 'Escalating to L2 cross-verification');
        return; // L2 Worker가 이어서 처리
      }

      // L1 완료, 에스컬레이션 불필요
      const { verdict, reason } = this.verdictResolver.resolve(
        request.category as Category,
        l1Result,
      );
      await this.completeVerification(requestId, verdict, reason);
    } catch (error) {
      log.error({ requestId, error }, 'Verification processing failed');
      await this.prisma.verificationRequest.update({
        where: { id: requestId },
        data: { status: VerificationStatus.FAILED },
      });
      throw error;
    }
  }

  /** L2 결과 처리 (L2 Worker에서 호출) */
  async processL2Result(requestId: string, l2Result: L2Result): Promise<void> {
    const request = await this.prisma.verificationRequest.findUniqueOrThrow({
      where: { id: requestId },
      include: { layerResults: true },
    });

    await this.saveLayerResult(requestId, 2, l2Result, l2Result.consensusReached);

    const l1LayerResult = request.layerResults.find((lr: { layer: number }) => lr.layer === 1);
    const l1Result = l1LayerResult?.result as unknown as L1Result;

    if (l2Result.escalateToL3) {
      await this.updateStatus(requestId, VerificationStatus.L3_REVIEW, 3);
      log.info({ requestId }, 'Escalating to L3 expert review');
      return;
    }

    const { verdict, reason } = this.verdictResolver.resolve(
      request.category as Category,
      l1Result,
      l2Result,
    );
    await this.completeVerification(requestId, verdict, reason);
  }

  /** L3 결과 처리 (Expert Panel 완료 시 호출) */
  async processL3Result(requestId: string, l3Result: L3Result): Promise<void> {
    const request = await this.prisma.verificationRequest.findUniqueOrThrow({
      where: { id: requestId },
      include: { layerResults: true },
    });

    await this.saveLayerResult(requestId, 3, l3Result, l3Result.approved);

    const l1Result = request.layerResults.find((lr: { layer: number }) => lr.layer === 1)?.result as unknown as L1Result;
    const l2Result = request.layerResults.find((lr: { layer: number }) => lr.layer === 2)?.result as unknown as L2Result | undefined;

    const { verdict, reason } = this.verdictResolver.resolve(
      request.category as Category,
      l1Result,
      l2Result,
      l3Result,
    );
    await this.completeVerification(requestId, verdict, reason);
  }

  // --- Private helpers ---

  private async updateStatus(
    requestId: string,
    status: VerificationStatus,
    layer: number,
  ): Promise<void> {
    await this.prisma.verificationRequest.update({
      where: { id: requestId },
      data: { status, currentLayer: layer },
    });
  }

  private async saveLayerResult(
    requestId: string,
    layer: number,
    result: L1Result | L2Result | L3Result,
    passed: boolean | null,
  ): Promise<void> {
    await this.prisma.layerResult.create({
      data: {
        requestId,
        layer,
        result: JSON.parse(JSON.stringify(result)),
        passed,
      },
    });
  }

  private async completeVerification(
    requestId: string,
    verdict: string,
    reason: string,
  ): Promise<void> {
    await this.prisma.verificationRequest.update({
      where: { id: requestId },
      data: {
        status: VerificationStatus.COMPLETED,
        verdict: verdict as any,
        verdictReason: reason,
        completedAt: new Date(),
      },
    });
    log.info({ requestId, verdict, reason }, 'Verification completed');
  }

  private getRequiredLayers(category: Category): { min: number; max: number } {
    switch (category) {
      case Category.MATH:
        return { min: 1, max: 1 };
      case Category.RESEARCH:
        return { min: 1, max: 3 };
      case Category.COLD_CASE:
        return { min: 1, max: 3 };
      default:
        return { min: 1, max: 1 };
    }
  }

  private toSubmission(request: any): Submission {
    return {
      id: request.id,
      missionId: request.missionId,
      submissionId: request.submissionId,
      category: request.category as Category,
      reportHash: request.reportHash,
      proofData: request.proofData as Record<string, unknown> | undefined,
    };
  }
}
