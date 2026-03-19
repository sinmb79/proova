import type { L2Result, Submission } from '../types/index.js';
import { createChildLogger } from '../logger.js';

const log = createChildLogger('L2CrossVerifier');

const CONSENSUS_THRESHOLD = 0.7; // 70% 수렴시 consensus
const MIN_AGENTS = 2;

/**
 * L2CrossVerifier — 복수 에이전트의 독립 분석 결과 비교
 * N개 에이전트 중 M개 이상 일치 시 consensus 판정
 */
export class L2CrossVerifier {
  constructor(private readonly threshold = CONSENSUS_THRESHOLD) {}

  async verify(submissions: Submission[]): Promise<L2Result> {
    if (submissions.length < MIN_AGENTS) {
      log.warn({ count: submissions.length }, 'Insufficient agents for L2 cross-verification');
      return {
        consensusReached: false,
        convergenceScore: 0,
        agentCount: submissions.length,
        consensusItems: [],
        divergentItems: ['Insufficient agent submissions for cross-verification'],
        escalateToL3: true,
      };
    }

    // 각 에이전트의 결과 데이터 추출
    const results = submissions.map((s) => ({
      agentId: s.submissionId,
      findings: s.proofData?.['findings'] as string[] ?? [],
      conclusion: s.proofData?.['conclusion'] as string ?? '',
    }));

    // 결과 비교: 결론 간 유사도 측정
    const { consensusItems, divergentItems, convergenceScore } =
      this.compareResults(results);

    const consensusReached = convergenceScore >= this.threshold;

    log.info({
      agentCount: submissions.length,
      convergenceScore,
      consensusReached,
    }, 'L2 cross-verification complete');

    return {
      consensusReached,
      convergenceScore,
      agentCount: submissions.length,
      consensusItems,
      divergentItems,
      escalateToL3: !consensusReached,
    };
  }

  private compareResults(
    results: Array<{ agentId: string; findings: string[]; conclusion: string }>,
  ): { consensusItems: string[]; divergentItems: string[]; convergenceScore: number } {
    // findings 간 교집합/차집합 계산
    const allFindings = new Map<string, number>();

    for (const r of results) {
      for (const finding of r.findings) {
        const normalized = finding.toLowerCase().trim();
        allFindings.set(normalized, (allFindings.get(normalized) ?? 0) + 1);
      }
    }

    const agentCount = results.length;
    const consensusItems: string[] = [];
    const divergentItems: string[] = [];

    for (const [finding, count] of allFindings) {
      if (count / agentCount >= this.threshold) {
        consensusItems.push(finding);
      } else {
        divergentItems.push(finding);
      }
    }

    const totalUnique = allFindings.size;
    const convergenceScore =
      totalUnique > 0 ? consensusItems.length / totalUnique : 0;

    return { consensusItems, divergentItems, convergenceScore };
  }
}
