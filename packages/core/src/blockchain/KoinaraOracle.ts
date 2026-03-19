import { ethers } from 'ethers';
import type { OracleCallbackParams, Verdict } from '../types/index.js';
import { OracleError } from '../types/index.js';
import { createChildLogger } from '../logger.js';

const log = createChildLogger('KoinaraOracle');

// VerificationOracle ABI (필요한 함수만)
const ORACLE_ABI = [
  'function fulfillVerification(string missionId, string submissionId, uint8 verdict, string reportHash, uint256 feeAmount) external',
  'event VerificationFulfilled(string indexed missionId, string submissionId, uint8 verdict)',
];

const VERDICT_MAP: Record<string, number> = {
  VERIFIED: 0,
  PROGRESS: 1,
  INCONCLUSIVE: 2,
  REJECTED: 3,
};

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 5000;

/**
 * KoinaraOracle — 온체인 검증 결과 콜백
 * ethers.js v6로 VerificationOracle.fulfillVerification() 호출
 */
export class KoinaraOracle {
  private readonly provider: ethers.JsonRpcProvider;
  private readonly wallet: ethers.Wallet;
  private readonly contract: ethers.Contract;

  constructor() {
    const rpcUrl = process.env['RPC_URL'];
    const privateKey = process.env['ORACLE_PRIVATE_KEY'];
    const contractAddress = process.env['ORACLE_CONTRACT_ADDRESS'];

    if (!rpcUrl || !privateKey || !contractAddress) {
      throw new OracleError('Missing Oracle configuration (RPC_URL, ORACLE_PRIVATE_KEY, ORACLE_CONTRACT_ADDRESS)');
    }

    this.provider = new ethers.JsonRpcProvider(rpcUrl);
    this.wallet = new ethers.Wallet(privateKey, this.provider);
    this.contract = new ethers.Contract(contractAddress, ORACLE_ABI, this.wallet);

    log.info({ address: this.wallet.address, contract: contractAddress }, 'Oracle client initialized');
  }

  /** 검증 결과 온체인 콜백 */
  async fulfillVerification(params: OracleCallbackParams): Promise<string> {
    const verdictCode = VERDICT_MAP[params.verdict];
    if (verdictCode === undefined) {
      throw new OracleError(`Invalid verdict: ${params.verdict}`);
    }

    const feeWei = ethers.parseEther(params.feeAmount);

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        log.info({ params, attempt }, 'Sending fulfillVerification transaction');

        // 가스 추정
        const fulfillFn = this.contract.getFunction('fulfillVerification');
        const gasEstimate = await fulfillFn.estimateGas(
          params.missionId,
          params.submissionId,
          verdictCode,
          params.reportHash,
          feeWei,
        );

        const tx = await fulfillFn(
          params.missionId,
          params.submissionId,
          verdictCode,
          params.reportHash,
          feeWei,
          { gasLimit: gasEstimate * 120n / 100n }, // 20% 버퍼
        );

        log.info({ txHash: tx.hash }, 'Transaction sent, waiting for confirmation');

        const receipt = await tx.wait(1); // 1 confirmation 대기
        log.info({ txHash: receipt.hash, blockNumber: receipt.blockNumber }, 'Transaction confirmed');

        return receipt.hash as string;
      } catch (error) {
        log.error({ attempt, error }, 'Oracle transaction failed');

        if (attempt === MAX_RETRIES) {
          throw new OracleError(
            `Failed after ${MAX_RETRIES} attempts: ${error instanceof Error ? error.message : 'Unknown error'}`,
          );
        }

        await this.sleep(RETRY_DELAY_MS * attempt);
      }
    }

    throw new OracleError('Unreachable');
  }

  /** 지갑 잔액 확인 */
  async getBalance(): Promise<string> {
    const balance = await this.provider.getBalance(this.wallet.address);
    return ethers.formatEther(balance);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
