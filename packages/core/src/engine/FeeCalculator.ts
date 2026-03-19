import type { FeeConfig } from '../types/index.js';

const DEFAULT_FEE_CONFIG: FeeConfig = {
  koinaraFeeRate: 0.025, // 2.5%
  minimumFee: '0.01',
};

/**
 * FeeCalculator — 검증 수수료 계산
 * Koinara: 보상의 2~3% 수수료
 * B2B: 건당 또는 구독 기반 (Phase 3)
 */
export class FeeCalculator {
  private readonly config: FeeConfig;

  constructor(config?: Partial<FeeConfig>) {
    this.config = { ...DEFAULT_FEE_CONFIG, ...config };
  }

  /**
   * Koinara 미션 검증 수수료 계산
   * @param rewardAmount - 미션 보상 총액 (KOIN, string decimal)
   * @returns 수수료 (string decimal)
   */
  calculateKoinaraFee(rewardAmount: string): string {
    const reward = parseFloat(rewardAmount);
    if (isNaN(reward) || reward <= 0) {
      return '0';
    }

    const fee = reward * this.config.koinaraFeeRate;
    const minimum = parseFloat(this.config.minimumFee);

    return Math.max(fee, minimum).toFixed(18);
  }

  /**
   * B2B API 과금 (Phase 3)
   */
  calculateB2BFee(_tier: string): string {
    // Phase 3에서 구현
    return '0';
  }
}
