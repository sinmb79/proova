import { describe, it, expect } from 'vitest';
import { StatisticalValidator } from './StatisticalValidator.js';
import { Category, type Submission } from '../../types/index.js';

const validator = new StatisticalValidator();

function makeSub(claims: unknown[]): Submission {
  return {
    id: 'test', missionId: 'm1', submissionId: 's1',
    category: Category.RESEARCH, reportHash: 'Qm',
    proofData: { statisticalClaims: claims },
  };
}

describe('StatisticalValidator', () => {
  it('passes valid claims', async () => {
    const result = await validator.verifyL1(makeSub([
      { testType: 'ttest', reportedPValue: 0.003, reportedStatistic: 3.2, sampleSize: 100 },
    ]));
    expect(result.passed).toBe(true);
    expect(result.details['criticalIssues']).toBe(0);
  });

  it('detects invalid p-value', async () => {
    const result = await validator.verifyL1(makeSub([
      { testType: 'ttest', reportedPValue: -0.5, reportedStatistic: 2.0, sampleSize: 50 },
    ]));
    expect(result.passed).toBe(false);
  });

  it('detects negative chi-square', async () => {
    const result = await validator.verifyL1(makeSub([
      { testType: 'chi_square', reportedPValue: 0.01, reportedStatistic: -5, sampleSize: 200 },
    ]));
    expect(result.passed).toBe(false);
  });

  it('detects correlation out of range', async () => {
    const result = await validator.verifyL1(makeSub([
      { testType: 'correlation', reportedPValue: 0.01, reportedStatistic: 1.5, sampleSize: 50 },
    ]));
    expect(result.passed).toBe(false);
  });

  it('warns on suspicious p-value near threshold', async () => {
    const result = await validator.verifyL1(makeSub([
      { testType: 'ttest', reportedPValue: 0.049, reportedStatistic: 2.0, sampleSize: 30 },
    ]));
    // warning, not critical → still passes
    expect(result.passed).toBe(true);
    expect(result.details['warnings']).toBeGreaterThan(0);
  });

  it('fails without claims', async () => {
    const result = await validator.verifyL1(makeSub([]));
    expect(result.passed).toBe(false);
  });

  it('always escalates to L2 for RESEARCH', async () => {
    const result = await validator.verifyL1(makeSub([
      { testType: 'ttest', reportedPValue: 0.01, reportedStatistic: 2.5, sampleSize: 100 },
    ]));
    expect(result.escalateToL2).toBe(true);
  });
});
