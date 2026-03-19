import { Category, type L1Result, type Submission } from '../../types/index.js';
import { L1AutomatedVerifier } from '../../layers/L1AutomatedVerifier.js';
import { createChildLogger } from '../../logger.js';

const log = createChildLogger('EvidenceCrossReferencer');

interface Evidence {
  id: string;
  type: 'witness' | 'physical' | 'digital' | 'document' | 'forensic';
  description: string;
  source: string;
  claims: string[]; // 이 증거가 지지하는 주장들
  reliability: number; // 0~1
}

interface CrossRefResult {
  claimId: string;
  supportingEvidence: string[];
  contradictingEvidence: string[];
  corroborationScore: number; // 0~1
}

/**
 * EvidenceCrossReferencer — 증거 교차 참조
 * 복수 증거 간 일관성 및 상호 지지 여부 검증
 */
export class EvidenceCrossReferencer extends L1AutomatedVerifier {
  readonly category = Category.COLD_CASE;

  async verifyL1(submission: Submission): Promise<L1Result> {
    const startTime = Date.now();
    const evidence = submission.proofData?.['evidence'] as Evidence[] | undefined;
    const claims = submission.proofData?.['claims'] as string[] | undefined;

    if (!evidence || evidence.length === 0 || !claims || claims.length === 0) {
      return {
        passed: false,
        confidence: 1.0,
        details: { error: 'Both evidence array and claims array required' },
        escalateToL2: false,
      };
    }

    try {
      const crossRefResults: CrossRefResult[] = [];

      for (const claim of claims) {
        const supporting: string[] = [];
        const contradicting: string[] = [];

        for (const ev of evidence) {
          // 증거의 claims에 해당 주장이 포함되어 있는지 확인
          const supports = ev.claims.some((c) =>
            this.textSimilarity(c, claim) > 0.6,
          );
          const contradicts = ev.claims.some((c) =>
            this.isContradiction(c, claim),
          );

          if (supports) supporting.push(ev.id);
          if (contradicts) contradicting.push(ev.id);
        }

        // 지지도 점수: 지지 증거의 신뢰도 가중 평균
        const supportScore = supporting.length > 0
          ? supporting.reduce((sum, id) => {
              const ev = evidence.find((e) => e.id === id);
              return sum + (ev?.reliability ?? 0);
            }, 0) / supporting.length
          : 0;

        // 모순 페널티
        const contradictionPenalty = contradicting.length * 0.2;
        const corroborationScore = Math.max(0, supportScore - contradictionPenalty);

        crossRefResults.push({
          claimId: claim,
          supportingEvidence: supporting,
          contradictingEvidence: contradicting,
          corroborationScore,
        });
      }

      // 전체 점수
      const avgCorroboration = crossRefResults.reduce(
        (sum, r) => sum + r.corroborationScore, 0,
      ) / crossRefResults.length;

      const unsupportedClaims = crossRefResults.filter(
        (r) => r.supportingEvidence.length === 0,
      );
      const contradictedClaims = crossRefResults.filter(
        (r) => r.contradictingEvidence.length > 0,
      );

      // 증거 다양성 점수 (단일 유형에 의존하지 않는지)
      const evidenceTypes = new Set(evidence.map((e) => e.type));
      const diversityScore = evidenceTypes.size / 5; // 5가지 유형 중

      const passed = avgCorroboration >= 0.4 && unsupportedClaims.length === 0;
      const confidence = (avgCorroboration * 0.6 + diversityScore * 0.2 + (passed ? 0.2 : 0));

      const verificationTime = Date.now() - startTime;

      log.info({
        submissionId: submission.submissionId,
        totalClaims: claims.length,
        totalEvidence: evidence.length,
        avgCorroboration,
        unsupported: unsupportedClaims.length,
        contradicted: contradictedClaims.length,
        passed,
        verificationTime,
      }, 'Evidence cross-reference complete');

      return {
        passed,
        confidence: Math.min(1, confidence),
        details: {
          crossRefResults,
          summary: {
            avgCorroboration,
            unsupportedClaims: unsupportedClaims.length,
            contradictedClaims: contradictedClaims.length,
            evidenceDiversity: diversityScore,
            evidenceTypes: Array.from(evidenceTypes),
          },
          verificationTime,
        },
        escalateToL2: true,
      };
    } catch (error) {
      log.error({ submissionId: submission.submissionId, error }, 'Evidence cross-ref failed');
      return {
        passed: false,
        confidence: 0.0,
        details: { error: error instanceof Error ? error.message : 'Unknown error' },
        escalateToL2: false,
      };
    }
  }

  /**
   * 단순 단어 겹침 기반 텍스트 유사도
   */
  private textSimilarity(a: string, b: string): number {
    const wordsA = new Set(a.toLowerCase().split(/\s+/));
    const wordsB = new Set(b.toLowerCase().split(/\s+/));

    let intersection = 0;
    for (const w of wordsA) {
      if (wordsB.has(w)) intersection++;
    }

    const union = wordsA.size + wordsB.size - intersection;
    return union === 0 ? 0 : intersection / union;
  }

  /**
   * 모순 탐지 (부정어 포함 여부)
   */
  private isContradiction(claimA: string, claimB: string): boolean {
    const negations = ['not', 'never', 'no', 'impossible', 'false', 'denied'];
    const aLower = claimA.toLowerCase();
    const bLower = claimB.toLowerCase();

    // 유사한 내용이지만 부정어 존재 여부가 다르면 모순
    if (this.textSimilarity(aLower, bLower) < 0.3) return false;

    const aNeg = negations.some((n) => aLower.includes(n));
    const bNeg = negations.some((n) => bLower.includes(n));

    return aNeg !== bNeg;
  }
}
