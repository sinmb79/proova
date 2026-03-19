import { Category, type L1Result, type Submission } from '../../types/index.js';
import { L1AutomatedVerifier } from '../../layers/L1AutomatedVerifier.js';
import { createChildLogger } from '../../logger.js';

const log = createChildLogger('StatisticalValidator');

interface StatisticalClaim {
  /** 검정 유형 */
  testType: 'ttest' | 'chi_square' | 'anova' | 'regression' | 'correlation';
  /** 보고된 p-value */
  reportedPValue: number;
  /** 보고된 검정 통계량 */
  reportedStatistic: number;
  /** 표본 크기 */
  sampleSize: number;
  /** 자유도 */
  degreesOfFreedom?: number;
  /** 효과 크기 (Cohen's d 등) */
  effectSize?: number;
  /** 원본 데이터 해시 (검증용) */
  dataHash?: string;
  /** 유의 수준 */
  alpha?: number;
}

interface ValidationResult {
  valid: boolean;
  issues: string[];
  severity: 'none' | 'warning' | 'critical';
}

/**
 * StatisticalValidator — 통계적 주장 검증
 * p-value 일관성, 검정력 분석, GRIM/SPRITE 테스트 등
 */
export class StatisticalValidator extends L1AutomatedVerifier {
  readonly category = Category.RESEARCH;

  async verifyL1(submission: Submission): Promise<L1Result> {
    const startTime = Date.now();
    const claims = submission.proofData?.['statisticalClaims'] as StatisticalClaim[] | undefined;

    if (!claims || claims.length === 0) {
      return {
        passed: false,
        confidence: 1.0,
        details: { error: 'No statistical claims provided in proofData' },
        escalateToL2: false,
      };
    }

    const results: Array<{ claim: StatisticalClaim; validation: ValidationResult }> = [];
    let criticalCount = 0;
    let warningCount = 0;

    for (const claim of claims) {
      const validation = this.validateClaim(claim);
      results.push({ claim, validation });

      if (validation.severity === 'critical') criticalCount++;
      if (validation.severity === 'warning') warningCount++;
    }

    const passed = criticalCount === 0;
    const confidence = this.calculateConfidence(claims.length, criticalCount, warningCount);
    const verificationTime = Date.now() - startTime;

    log.info({
      submissionId: submission.submissionId,
      totalClaims: claims.length,
      criticalCount,
      warningCount,
      passed,
      verificationTime,
    }, 'Statistical validation complete');

    return {
      passed,
      confidence,
      details: {
        totalClaims: claims.length,
        criticalIssues: criticalCount,
        warnings: warningCount,
        results: results.map((r) => ({
          testType: r.claim.testType,
          valid: r.validation.valid,
          severity: r.validation.severity,
          issues: r.validation.issues,
        })),
        verificationTime,
      },
      escalateToL2: true, // RESEARCH는 항상 L2 필요
    };
  }

  private validateClaim(claim: StatisticalClaim): ValidationResult {
    const issues: string[] = [];

    // 1. p-value 범위 체크
    if (claim.reportedPValue < 0 || claim.reportedPValue > 1) {
      issues.push(`Invalid p-value: ${claim.reportedPValue} (must be 0~1)`);
    }

    // 2. 의심스러운 p-value (p-hacking 징후)
    const alpha = claim.alpha ?? 0.05;
    if (claim.reportedPValue > 0.04 && claim.reportedPValue < alpha) {
      issues.push(`Suspiciously close to significance threshold (p=${claim.reportedPValue}, α=${alpha})`);
    }

    // 3. 표본 크기 적절성
    if (claim.sampleSize < 10) {
      issues.push(`Very small sample size (n=${claim.sampleSize})`);
    }

    // 4. GRIM 테스트 (평균값 일관성) — 정수 데이터 기반
    // 실제로는 보고된 평균과 표본 크기의 일관성 검사
    if (claim.sampleSize > 0 && claim.effectSize !== undefined) {
      const grimResult = this.grimTest(claim.effectSize, claim.sampleSize);
      if (!grimResult) {
        issues.push('GRIM test failed: reported mean inconsistent with sample size');
      }
    }

    // 5. 효과 크기와 표본 크기 대비 p-value 합리성
    if (claim.effectSize !== undefined && claim.sampleSize > 0) {
      const powerCheck = this.checkStatisticalPower(
        claim.effectSize,
        claim.sampleSize,
        claim.reportedPValue,
      );
      if (!powerCheck.consistent) {
        issues.push(powerCheck.reason);
      }
    }

    // 6. 검정 통계량 부호/범위 체크
    const statCheck = this.checkStatisticRange(claim);
    if (!statCheck.valid) {
      issues.push(statCheck.reason);
    }

    // severity 결정
    let severity: ValidationResult['severity'] = 'none';
    if (issues.some((i) => i.includes('Invalid') || i.includes('GRIM test failed') || i.includes('cannot be negative') || i.includes('out of range'))) {
      severity = 'critical';
    } else if (issues.length > 0) {
      severity = 'warning';
    }

    return {
      valid: severity !== 'critical',
      issues,
      severity,
    };
  }

  /**
   * GRIM 테스트 — 보고된 평균이 정수 데이터에서 가능한지 확인
   * mean * n 이 정수에 가까운지 검사
   */
  private grimTest(mean: number, n: number): boolean {
    const product = mean * n;
    const remainder = Math.abs(product - Math.round(product));
    // 허용 오차: 소수점 반올림 고려
    return remainder < 0.01 * n;
  }

  /**
   * 통계적 검정력과 p-value의 일관성 확인
   */
  private checkStatisticalPower(
    effectSize: number,
    sampleSize: number,
    pValue: number,
  ): { consistent: boolean; reason: string } {
    // 큰 효과 크기 + 큰 표본 → p-value는 매우 작아야 함
    const approxPower = Math.min(0.99, effectSize * Math.sqrt(sampleSize) * 0.1);

    if (approxPower > 0.9 && pValue > 0.01) {
      return {
        consistent: false,
        reason: `High effect size (d=${effectSize}) with large sample (n=${sampleSize}) but relatively high p-value (${pValue})`,
      };
    }

    // 작은 효과 크기 + 작은 표본 → 매우 낮은 p-value는 의심스러움
    if (effectSize < 0.2 && sampleSize < 30 && pValue < 0.001) {
      return {
        consistent: false,
        reason: `Small effect size (d=${effectSize}) with small sample (n=${sampleSize}) but very low p-value (${pValue})`,
      };
    }

    return { consistent: true, reason: '' };
  }

  /**
   * 검정 통계량 범위 유효성 검사
   */
  private checkStatisticRange(claim: StatisticalClaim): { valid: boolean; reason: string } {
    switch (claim.testType) {
      case 'chi_square':
        if (claim.reportedStatistic < 0) {
          return { valid: false, reason: 'Chi-square statistic cannot be negative' };
        }
        break;
      case 'correlation':
        if (Math.abs(claim.reportedStatistic) > 1) {
          return { valid: false, reason: `Correlation coefficient out of range: ${claim.reportedStatistic}` };
        }
        break;
    }
    return { valid: true, reason: '' };
  }

  private calculateConfidence(
    total: number,
    critical: number,
    warnings: number,
  ): number {
    if (total === 0) return 0;
    const passRate = (total - critical) / total;
    const warningPenalty = warnings * 0.05;
    return Math.max(0, Math.min(1, passRate - warningPenalty));
  }
}
