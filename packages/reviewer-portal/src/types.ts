export type Verdict = 'VERIFIED' | 'PROGRESS' | 'INCONCLUSIVE' | 'REJECTED';
export type Category = 'MATH' | 'RESEARCH' | 'COLD_CASE';
export type VerificationStatus = 'PENDING' | 'L1_PROCESSING' | 'L2_PROCESSING' | 'L3_REVIEW' | 'COMPLETED' | 'FAILED';

export interface ReviewItem {
  id: string;
  requestId: string;
  missionId: string;
  submissionId: string;
  category: Category;
  status: VerificationStatus;
  reportHash: string;
  currentLayer: number;
  l1Result?: Record<string, unknown>;
  l2Result?: Record<string, unknown>;
  createdAt: string;
  assignedAt?: string;
}

export interface ReviewFormData {
  verdict: Verdict;
  reasoning: string;
  confidence: number; // 1~10
}
