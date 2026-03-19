import { describe, it, expect, vi, beforeEach } from 'vitest';
import { VerificationEngine } from './VerificationEngine.js';
import { Category, VerificationStatus, Verdict, type IVerificationModule, type L1Result, type L2Result, type L3Result } from '../types/index.js';
import { FeeCalculator } from './FeeCalculator.js';

// --- Mock Prisma ---
const mockFindUniqueOrThrow = vi.fn();
const mockUpdate = vi.fn();
const mockCreate = vi.fn();

const mockPrisma = {
  verificationRequest: {
    findUniqueOrThrow: mockFindUniqueOrThrow,
    update: mockUpdate,
  },
  layerResult: {
    create: mockCreate,
  },
} as any;

// --- Mock Module ---
function makeMathModule(result: L1Result): IVerificationModule {
  return {
    category: Category.MATH,
    supportedLayers: [1],
    verifyL1: vi.fn().mockResolvedValue(result),
  };
}

function makeResearchModule(result: L1Result): IVerificationModule {
  return {
    category: Category.RESEARCH,
    supportedLayers: [1, 2, 3],
    verifyL1: vi.fn().mockResolvedValue(result),
  };
}

describe('VerificationEngine', () => {
  let engine: VerificationEngine;

  beforeEach(() => {
    vi.clearAllMocks();
    mockUpdate.mockResolvedValue({});
    mockCreate.mockResolvedValue({});
    engine = new VerificationEngine(mockPrisma, new FeeCalculator());
  });

  describe('MATH category — L1 only', () => {
    it('completes verification with VERIFIED when L1 passes', async () => {
      const module = makeMathModule({
        passed: true,
        confidence: 1.0,
        details: {},
        escalateToL2: false,
      });
      engine.registerModule(module);

      mockFindUniqueOrThrow.mockResolvedValue({
        id: 'req-1',
        missionId: 'mission-1',
        submissionId: 'sub-1',
        category: 'MATH',
        reportHash: 'QmHash',
        proofData: {},
        currentLayer: 0,
      });

      await engine.processVerification('req-1');

      // Should update status to L1_PROCESSING, then COMPLETED
      expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 'req-1' },
        data: expect.objectContaining({ status: VerificationStatus.L1_PROCESSING }),
      }));

      // Final completion
      const completionCall = mockUpdate.mock.calls.find(
        (call: any) => call[0]?.data?.status === VerificationStatus.COMPLETED,
      );
      expect(completionCall).toBeTruthy();
      expect(completionCall[0].data.verdict).toBe(Verdict.VERIFIED);
    });

    it('completes with REJECTED when L1 fails', async () => {
      const module = makeMathModule({
        passed: false,
        confidence: 0.0,
        details: { error: 'proof invalid' },
        escalateToL2: false,
      });
      engine.registerModule(module);

      mockFindUniqueOrThrow.mockResolvedValue({
        id: 'req-2',
        missionId: 'mission-1',
        submissionId: 'sub-2',
        category: 'MATH',
        reportHash: 'QmHash2',
        proofData: {},
      });

      await engine.processVerification('req-2');

      const completionCall = mockUpdate.mock.calls.find(
        (call: any) => call[0]?.data?.status === VerificationStatus.COMPLETED,
      );
      expect(completionCall).toBeTruthy();
      expect(completionCall[0].data.verdict).toBe(Verdict.REJECTED);
    });
  });

  describe('RESEARCH category — L1 → L2 escalation', () => {
    it('escalates to L2 when L1 escalateToL2 is true', async () => {
      const module = makeResearchModule({
        passed: true,
        confidence: 0.7,
        details: {},
        escalateToL2: true,
      });
      engine.registerModule(module);

      mockFindUniqueOrThrow.mockResolvedValue({
        id: 'req-3',
        missionId: 'mission-2',
        submissionId: 'sub-3',
        category: 'RESEARCH',
        reportHash: 'QmHash3',
        proofData: {},
      });

      await engine.processVerification('req-3');

      // Should set status to L2_PROCESSING
      const l2Call = mockUpdate.mock.calls.find(
        (call: any) => call[0]?.data?.status === VerificationStatus.L2_PROCESSING,
      );
      expect(l2Call).toBeTruthy();
    });
  });

  describe('processL2Result', () => {
    it('escalates to L3 when L2 has no consensus', async () => {
      engine.registerModule(makeResearchModule({
        passed: true, confidence: 0.8, details: {}, escalateToL2: true,
      }));

      mockFindUniqueOrThrow.mockResolvedValue({
        id: 'req-4',
        category: 'RESEARCH',
        layerResults: [{ layer: 1, result: { passed: true, confidence: 0.8, details: {}, escalateToL2: true } }],
      });

      const l2Result: L2Result = {
        consensusReached: false,
        convergenceScore: 0.3,
        agentCount: 3,
        consensusItems: [],
        divergentItems: ['method-a', 'method-b'],
        escalateToL3: true,
      };

      await engine.processL2Result('req-4', l2Result);

      const l3Call = mockUpdate.mock.calls.find(
        (call: any) => call[0]?.data?.status === VerificationStatus.L3_REVIEW,
      );
      expect(l3Call).toBeTruthy();
    });

    it('completes when L2 reaches consensus', async () => {
      mockFindUniqueOrThrow.mockResolvedValue({
        id: 'req-5',
        category: 'RESEARCH',
        layerResults: [{ layer: 1, result: { passed: true, confidence: 0.9, details: {}, escalateToL2: true } }],
      });

      const l2Result: L2Result = {
        consensusReached: true,
        convergenceScore: 0.85,
        agentCount: 3,
        consensusItems: ['finding-a', 'finding-b'],
        divergentItems: [],
        escalateToL3: false,
      };

      await engine.processL2Result('req-5', l2Result);

      const completionCall = mockUpdate.mock.calls.find(
        (call: any) => call[0]?.data?.status === VerificationStatus.COMPLETED,
      );
      expect(completionCall).toBeTruthy();
    });
  });

  describe('processL3Result', () => {
    it('completes with expert panel verdict', async () => {
      mockFindUniqueOrThrow.mockResolvedValue({
        id: 'req-6',
        category: 'RESEARCH',
        layerResults: [
          { layer: 1, result: { passed: true, confidence: 0.8, details: {}, escalateToL2: true } },
          { layer: 2, result: { consensusReached: false, convergenceScore: 0.3, agentCount: 2, consensusItems: [], divergentItems: [], escalateToL3: true } },
        ],
      });

      const l3Result: L3Result = {
        approved: true,
        reviewCount: 3,
        approvalCount: 2,
        rejectionCount: 1,
        averageConfidence: 7.5,
        reviews: [
          { reviewerAddress: '0x1', verdict: Verdict.VERIFIED, reasoning: 'Valid', confidence: 8 },
          { reviewerAddress: '0x2', verdict: Verdict.VERIFIED, reasoning: 'Confirmed', confidence: 9 },
          { reviewerAddress: '0x3', verdict: Verdict.REJECTED, reasoning: 'Unclear', confidence: 5 },
        ],
      };

      await engine.processL3Result('req-6', l3Result);

      const completionCall = mockUpdate.mock.calls.find(
        (call: any) => call[0]?.data?.status === VerificationStatus.COMPLETED,
      );
      expect(completionCall).toBeTruthy();
    });
  });

  it('throws ModuleNotFoundError for unregistered category', async () => {
    mockFindUniqueOrThrow.mockResolvedValue({
      id: 'req-7',
      category: 'COLD_CASE',
      missionId: 'm-7',
      submissionId: 's-7',
      reportHash: 'QmX',
      proofData: {},
    });

    await expect(engine.processVerification('req-7')).rejects.toThrow('No verification module found');
  });

  it('sets FAILED status on processing error', async () => {
    const module = makeMathModule({
      passed: true, confidence: 1, details: {}, escalateToL2: false,
    });
    module.verifyL1 = vi.fn().mockRejectedValue(new Error('Sandbox crash'));
    engine.registerModule(module);

    mockFindUniqueOrThrow.mockResolvedValue({
      id: 'req-8',
      category: 'MATH',
      missionId: 'm-8',
      submissionId: 's-8',
      reportHash: 'QmY',
      proofData: {},
    });

    await expect(engine.processVerification('req-8')).rejects.toThrow('Sandbox crash');

    const failCall = mockUpdate.mock.calls.find(
      (call: any) => call[0]?.data?.status === VerificationStatus.FAILED,
    );
    expect(failCall).toBeTruthy();
  });
});
