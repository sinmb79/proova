import {
  Category,
  Verdict,
  type L1Result,
  type L2Result,
  type L3Result,
} from '../types/index.js';

/**
 * VerdictResolver — L1/L2/L3 결과를 종합하여 최종 Verdict 결정
 *
 * 카테고리별 판정 기준:
 * - MATH: L1 passed → VERIFIED. L1 failed → REJECTED.
 * - RESEARCH: L1+L2 passed → PROGRESS. L1+L2+L3 passed → VERIFIED.
 * - COLD_CASE: L1+L2 passed → PROGRESS. L3 passed → PROGRESS(상위). 외부확인 → VERIFIED.
 */
export class VerdictResolver {
  resolve(
    category: Category,
    l1Result: L1Result,
    l2Result?: L2Result,
    l3Result?: L3Result,
  ): { verdict: Verdict; reason: string } {
    switch (category) {
      case Category.MATH:
        return this.resolveMath(l1Result);
      case Category.RESEARCH:
        return this.resolveResearch(l1Result, l2Result, l3Result);
      case Category.COLD_CASE:
        return this.resolveColdCase(l1Result, l2Result, l3Result);
      default:
        return {
          verdict: Verdict.INCONCLUSIVE,
          reason: `Unknown category: ${category as string}`,
        };
    }
  }

  private resolveMath(l1: L1Result): { verdict: Verdict; reason: string } {
    if (l1.passed) {
      return {
        verdict: Verdict.VERIFIED,
        reason: `L1 formal verification passed with confidence ${l1.confidence}`,
      };
    }
    return {
      verdict: Verdict.REJECTED,
      reason: `L1 formal verification failed: ${JSON.stringify(l1.details)}`,
    };
  }

  private resolveResearch(
    l1: L1Result,
    l2?: L2Result,
    l3?: L3Result,
  ): { verdict: Verdict; reason: string } {
    // L1 실패 → REJECTED
    if (!l1.passed) {
      return {
        verdict: Verdict.REJECTED,
        reason: `L1 research verification failed: ${JSON.stringify(l1.details)}`,
      };
    }

    // L1만 통과, L2 없음 → 에스컬레이션 대기
    if (!l2) {
      return {
        verdict: Verdict.INCONCLUSIVE,
        reason: 'L1 passed but L2 cross-verification pending',
      };
    }

    // L2 미수렴
    if (!l2.consensusReached) {
      if (!l3) {
        return {
          verdict: Verdict.INCONCLUSIVE,
          reason: 'L2 consensus not reached, awaiting L3 expert review',
        };
      }
    }

    // L1 + L2 통과, L3 없음 → PROGRESS
    if (l2.consensusReached && !l3) {
      return {
        verdict: Verdict.PROGRESS,
        reason: `L1+L2 passed. Convergence score: ${l2.convergenceScore}`,
      };
    }

    // L3 최종 판정
    if (l3) {
      if (l3.approved) {
        return {
          verdict: Verdict.VERIFIED,
          reason: `All layers passed. Expert approval: ${l3.approvalCount}/${l3.reviewCount}`,
        };
      }
      return {
        verdict: Verdict.REJECTED,
        reason: `Expert panel rejected. Rejection: ${l3.rejectionCount}/${l3.reviewCount}`,
      };
    }

    return {
      verdict: Verdict.INCONCLUSIVE,
      reason: 'Verification incomplete',
    };
  }

  private resolveColdCase(
    l1: L1Result,
    l2?: L2Result,
    l3?: L3Result,
  ): { verdict: Verdict; reason: string } {
    // L1 실패 (PII 등) → REJECTED
    if (!l1.passed) {
      return {
        verdict: Verdict.REJECTED,
        reason: `L1 cold case verification failed: ${JSON.stringify(l1.details)}`,
      };
    }

    if (!l2) {
      return {
        verdict: Verdict.INCONCLUSIVE,
        reason: 'L1 passed, awaiting L2 cross-verification',
      };
    }

    // L1 + L2 → PROGRESS
    if (l2.consensusReached && !l3) {
      return {
        verdict: Verdict.PROGRESS,
        reason: `L1+L2 passed. Evidence cross-reference convergence: ${l2.convergenceScore}`,
      };
    }

    // L3 전문가 → PROGRESS(상위) — 미제사건은 외부확인 전까지 VERIFIED 불가
    if (l3?.approved) {
      return {
        verdict: Verdict.PROGRESS,
        reason: `Expert panel approved as significant progress. Awaiting external confirmation for VERIFIED.`,
      };
    }

    if (l3 && !l3.approved) {
      return {
        verdict: Verdict.REJECTED,
        reason: `Expert panel rejected: ${l3.rejectionCount}/${l3.reviewCount}`,
      };
    }

    return {
      verdict: Verdict.INCONCLUSIVE,
      reason: 'Verification incomplete',
    };
  }
}
