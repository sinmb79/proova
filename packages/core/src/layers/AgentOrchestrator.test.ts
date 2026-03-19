import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AgentOrchestrator } from './AgentOrchestrator.js';

// Mock Prisma client
const mockFindMany = vi.fn();
const mockFindFirst = vi.fn();

const mockPrisma = {
  verificationRequest: {
    findMany: mockFindMany,
    findFirst: mockFindFirst,
  },
} as unknown as import('@prisma/client').PrismaClient;

describe('AgentOrchestrator', () => {
  let orchestrator: AgentOrchestrator;

  beforeEach(() => {
    vi.clearAllMocks();
    orchestrator = new AgentOrchestrator(mockPrisma, 2, 7 * 24 * 60 * 60 * 1000);
  });

  it('returns not ready when insufficient submissions', async () => {
    mockFindMany.mockResolvedValue([]);

    const result = await orchestrator.checkAndTriggerL2('mission-1');
    expect(result.ready).toBe(false);
    expect(result.reason).toContain('Insufficient agents');
  });

  it('returns not ready when duplicate agents submit', async () => {
    mockFindMany.mockResolvedValue([
      {
        submissionId: 'sub-1',
        reportHash: 'hash1',
        proofData: { findings: ['a'] },
        agentAddress: 'agent-A',
        createdAt: new Date(),
        layerResults: [{ layer: 1 }],
      },
      {
        submissionId: 'sub-2',
        reportHash: 'hash2',
        proofData: { findings: ['b'] },
        agentAddress: 'agent-A', // same agent
        createdAt: new Date(),
        layerResults: [{ layer: 1 }],
      },
    ]);

    const result = await orchestrator.checkAndTriggerL2('mission-1');
    expect(result.ready).toBe(false);
    expect(result.reason).toContain('Insufficient unique agents');
  });

  it('triggers L2 cross-verification with sufficient unique agents', async () => {
    mockFindMany.mockResolvedValue([
      {
        submissionId: 'sub-1',
        reportHash: 'hash1',
        proofData: { findings: ['finding-a', 'finding-b'], conclusion: 'yes' },
        agentAddress: 'agent-A',
        createdAt: new Date(),
        layerResults: [{ layer: 1 }],
      },
      {
        submissionId: 'sub-2',
        reportHash: 'hash2',
        proofData: { findings: ['finding-a', 'finding-c'], conclusion: 'yes' },
        agentAddress: 'agent-B',
        createdAt: new Date(),
        layerResults: [{ layer: 1 }],
      },
    ]);

    const result = await orchestrator.checkAndTriggerL2('mission-1');
    expect(result.ready).toBe(true);
    expect(result.l2Result).toBeDefined();
    expect(result.l2Result!.agentCount).toBe(2);
  });

  it('filters out submissions without L1 results', async () => {
    mockFindMany.mockResolvedValue([
      {
        submissionId: 'sub-1',
        reportHash: 'hash1',
        proofData: {},
        agentAddress: 'agent-A',
        createdAt: new Date(),
        layerResults: [{ layer: 1 }],
      },
      {
        submissionId: 'sub-2',
        reportHash: 'hash2',
        proofData: {},
        agentAddress: 'agent-B',
        createdAt: new Date(),
        layerResults: [], // no L1 result
      },
    ]);

    const result = await orchestrator.checkAndTriggerL2('mission-1');
    expect(result.ready).toBe(false);
    expect(result.reason).toContain('Insufficient agents: 1/2');
  });

  it('detects timeout for stale missions', async () => {
    const oldDate = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000); // 8 days ago
    mockFindFirst.mockResolvedValue({ createdAt: oldDate });

    const timedOut = await orchestrator.isTimedOut('mission-1');
    expect(timedOut).toBe(true);
  });

  it('returns false for non-timed-out missions', async () => {
    mockFindFirst.mockResolvedValue({ createdAt: new Date() });

    const timedOut = await orchestrator.isTimedOut('mission-1');
    expect(timedOut).toBe(false);
  });

  it('returns false when no requests exist', async () => {
    mockFindFirst.mockResolvedValue(null);

    const timedOut = await orchestrator.isTimedOut('mission-1');
    expect(timedOut).toBe(false);
  });
});
