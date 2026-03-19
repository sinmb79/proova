import type { L3Result, ExpertReviewData, Verdict } from '../types/index.js';
import { createChildLogger } from '../logger.js';

const log = createChildLogger('L3ExpertVerifier');

const QUORUM = 3; // 최소 리뷰어 수
const APPROVAL_RATIO = 0.5; // 과반수 승인

/**
 * L3ExpertVerifier — 인간 전문가 패널 최종 판정
 * Phase 1에서는 admin 수동 판정으로 대체
 */
export class L3ExpertVerifier {
  constructor(
    private readonly minReviewers = QUORUM,
    private readonly approvalThreshold = APPROVAL_RATIO,
  ) {}

  /** 리뷰 결과 집계 */
  aggregateReviews(reviews: ExpertReviewData[]): L3Result {
    if (reviews.length < this.minReviewers) {
      log.warn({ reviewCount: reviews.length, required: this.minReviewers }, 'Insufficient reviews for L3');
      return {
        approved: false,
        reviewCount: reviews.length,
        approvalCount: 0,
        rejectionCount: 0,
        averageConfidence: 0,
        reviews,
      };
    }

    const approvalCount = reviews.filter((r) => r.verdict === 'VERIFIED' || r.verdict === 'PROGRESS').length;
    const rejectionCount = reviews.filter((r) => r.verdict === 'REJECTED').length;
    const averageConfidence =
      reviews.reduce((sum, r) => sum + r.confidence, 0) / reviews.length;

    const approved = approvalCount / reviews.length >= this.approvalThreshold;

    log.info({
      reviewCount: reviews.length,
      approvalCount,
      rejectionCount,
      averageConfidence,
      approved,
    }, 'L3 expert review aggregated');

    return {
      approved,
      reviewCount: reviews.length,
      approvalCount,
      rejectionCount,
      averageConfidence,
      reviews,
    };
  }
}
