// ============================================================
// Proova Core Types
// ============================================================

// --- Enums (mirroring Prisma, but standalone for core logic) ---

export enum Category {
  MATH = 'MATH',
  RESEARCH = 'RESEARCH',
  COLD_CASE = 'COLD_CASE',
}

export enum Verdict {
  VERIFIED = 'VERIFIED',
  PROGRESS = 'PROGRESS',
  INCONCLUSIVE = 'INCONCLUSIVE',
  REJECTED = 'REJECTED',
}

export enum VerificationStatus {
  PENDING = 'PENDING',
  L1_PROCESSING = 'L1_PROCESSING',
  L2_PROCESSING = 'L2_PROCESSING',
  L3_REVIEW = 'L3_REVIEW',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

// --- Submission ---

export interface Submission {
  id: string;
  missionId: string;
  submissionId: string;
  category: Category;
  reportHash: string; // IPFS hash
  proofData?: Record<string, unknown>;
  agentAddress?: string;
}

// --- Layer Results ---

export interface L1Result {
  passed: boolean;
  confidence: number; // 0~1
  details: Record<string, unknown>;
  escalateToL2: boolean;
}

export interface L2Result {
  consensusReached: boolean;
  convergenceScore: number; // 0~1
  agentCount: number;
  consensusItems: string[];
  divergentItems: string[];
  escalateToL3: boolean;
}

export interface L3Result {
  approved: boolean;
  reviewCount: number;
  approvalCount: number;
  rejectionCount: number;
  averageConfidence: number;
  reviews: ExpertReviewData[];
}

export interface ExpertReviewData {
  reviewerAddress: string;
  verdict: Verdict;
  reasoning: string;
  confidence: number; // 1~10
}

// --- Verification Module Interface ---

export interface IVerificationModule {
  readonly category: Category;
  readonly supportedLayers: number[];

  /** L1 자동 검증 */
  verifyL1(submission: Submission): Promise<L1Result>;

  /** L2 교차 검증 (optional — 단일 모듈이 아닌 CrossVerifier가 처리할 수도 있음) */
  verifyL2?(submissions: Submission[]): Promise<L2Result>;
}

// --- Verification Request (Engine internal) ---

export interface VerificationRequest {
  id: string;
  missionId: string;
  submissionId: string;
  category: Category;
  status: VerificationStatus;
  reportHash: string;
  proofData?: Record<string, unknown>;
  currentLayer: number;
  verdict?: Verdict;
  verdictReason?: string;
  feeAmount?: string; // decimal as string
  onchainTxHash?: string;
}

// --- Engine Events ---

export interface VerificationCompleteEvent {
  requestId: string;
  missionId: string;
  submissionId: string;
  verdict: Verdict;
  verdictReason: string;
  feeAmount: string;
}

// --- Fee Config ---

export interface FeeConfig {
  /** Koinara 수수료 비율 (0.02 = 2%) */
  koinaraFeeRate: number;
  /** 최소 수수료 (KOIN) */
  minimumFee: string;
}

// --- Oracle Callback ---

export interface OracleCallbackParams {
  missionId: string;
  submissionId: string;
  verdict: Verdict;
  reportHash: string;
  feeAmount: string;
}

// --- API Request/Response ---

export interface CreateVerificationBody {
  missionId: string;
  submissionId: string;
  category: Category;
  reportHash: string;
  proofData?: Record<string, unknown>;
}

export interface VerificationStatusResponse {
  requestId: string;
  status: VerificationStatus;
  currentLayer: number;
  verdict?: Verdict;
  verdictReason?: string;
  createdAt: string;
  completedAt?: string;
}

// --- Errors ---

export class ProovaError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number = 500,
  ) {
    super(message);
    this.name = 'ProovaError';
  }
}

export class VerificationError extends ProovaError {
  constructor(message: string, code: string) {
    super(message, code, 500);
    this.name = 'VerificationError';
  }
}

export class ModuleNotFoundError extends ProovaError {
  constructor(category: Category) {
    super(
      `No verification module found for category: ${category}`,
      'MODULE_NOT_FOUND',
      400,
    );
    this.name = 'ModuleNotFoundError';
  }
}

export class OracleError extends ProovaError {
  constructor(message: string) {
    super(message, 'ORACLE_ERROR', 502);
    this.name = 'OracleError';
  }
}
