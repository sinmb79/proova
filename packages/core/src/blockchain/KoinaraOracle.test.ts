import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Verdict, type OracleCallbackParams } from '../types/index.js';

// Mock ethers before importing KoinaraOracle
const mockEstimateGas = vi.fn();
const mockFulfillFn = vi.fn();
const mockGetFunction = vi.fn().mockReturnValue(
  Object.assign(mockFulfillFn, { estimateGas: mockEstimateGas }),
);
const mockGetBalance = vi.fn();

vi.mock('ethers', () => ({
  ethers: {
    JsonRpcProvider: vi.fn().mockImplementation(() => ({
      getBalance: mockGetBalance,
    })),
    Wallet: vi.fn().mockImplementation(() => ({
      address: '0xProovaOracle',
    })),
    Contract: vi.fn().mockImplementation(() => ({
      getFunction: mockGetFunction,
    })),
    parseEther: vi.fn((val: string) => BigInt(Math.round(parseFloat(val) * 1e18))),
    formatEther: vi.fn((val: bigint) => (Number(val) / 1e18).toString()),
  },
}));

describe('KoinaraOracle', () => {
  let oracle: any;

  beforeEach(async () => {
    vi.clearAllMocks();
    process.env['RPC_URL'] = 'http://localhost:8545';
    process.env['ORACLE_PRIVATE_KEY'] = '0x' + 'a'.repeat(64);
    process.env['ORACLE_CONTRACT_ADDRESS'] = '0x' + 'b'.repeat(40);

    // Dynamic import after env setup
    const mod = await import('./KoinaraOracle.js');
    oracle = new mod.KoinaraOracle();
  });

  afterEach(() => {
    delete process.env['RPC_URL'];
    delete process.env['ORACLE_PRIVATE_KEY'];
    delete process.env['ORACLE_CONTRACT_ADDRESS'];
  });

  it('sends fulfillVerification tx and returns hash', async () => {
    mockEstimateGas.mockResolvedValue(100000n);
    mockFulfillFn.mockResolvedValue({
      hash: '0xTxHash123',
      wait: vi.fn().mockResolvedValue({ hash: '0xTxHash123', blockNumber: 42 }),
    });

    const params: OracleCallbackParams = {
      missionId: 'mission-1',
      submissionId: 'sub-1',
      verdict: Verdict.VERIFIED,
      reportHash: 'QmHash',
      feeAmount: '0.025',
    };

    const txHash = await oracle.fulfillVerification(params);
    expect(txHash).toBe('0xTxHash123');
    expect(mockGetFunction).toHaveBeenCalledWith('fulfillVerification');
    expect(mockEstimateGas).toHaveBeenCalled();
  });

  it('retries on transient failure', async () => {
    mockEstimateGas.mockResolvedValue(100000n);
    // Fail first, succeed second
    mockFulfillFn
      .mockRejectedValueOnce(new Error('nonce too low'))
      .mockResolvedValueOnce({
        hash: '0xRetryHash',
        wait: vi.fn().mockResolvedValue({ hash: '0xRetryHash', blockNumber: 43 }),
      });

    const params: OracleCallbackParams = {
      missionId: 'mission-2',
      submissionId: 'sub-2',
      verdict: Verdict.REJECTED,
      reportHash: 'QmHash2',
      feeAmount: '0.01',
    };

    // Override sleep to not actually wait
    (oracle as any).sleep = vi.fn().mockResolvedValue(undefined);

    const txHash = await oracle.fulfillVerification(params);
    expect(txHash).toBe('0xRetryHash');
    expect(mockFulfillFn).toHaveBeenCalledTimes(2);
  });

  it('throws OracleError after max retries', async () => {
    mockEstimateGas.mockResolvedValue(100000n);
    mockFulfillFn.mockRejectedValue(new Error('gas price too high'));
    (oracle as any).sleep = vi.fn().mockResolvedValue(undefined);

    const params: OracleCallbackParams = {
      missionId: 'mission-3',
      submissionId: 'sub-3',
      verdict: Verdict.INCONCLUSIVE,
      reportHash: 'QmHash3',
      feeAmount: '0.05',
    };

    await expect(oracle.fulfillVerification(params)).rejects.toThrow('Failed after 3 attempts');
  });

  it('rejects invalid verdict', async () => {
    const params = {
      missionId: 'mission-4',
      submissionId: 'sub-4',
      verdict: 'INVALID_VERDICT' as any,
      reportHash: 'QmHash4',
      feeAmount: '0.01',
    };

    await expect(oracle.fulfillVerification(params)).rejects.toThrow('Invalid verdict');
  });

  it('checks wallet balance', async () => {
    mockGetBalance.mockResolvedValue(1000000000000000000n);
    const balance = await oracle.getBalance();
    expect(balance).toBeDefined();
  });
});
