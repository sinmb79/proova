import { describe, it, expect } from 'vitest';
import { CounterexampleSearcher } from './CounterexampleSearcher.js';
import { Category, type Submission } from '../../types/index.js';

const searcher = new CounterexampleSearcher();

function makeSubmission(proofData: Record<string, unknown>): Submission {
  return {
    id: 'test-id',
    missionId: 'mission-1',
    submissionId: 'sub-1',
    category: Category.MATH,
    reportHash: 'QmTest',
    proofData,
  };
}

describe('CounterexampleSearcher', () => {
  it('validates a correct counterexample → VERIFIED', async () => {
    // 조건: n은 짝수여야 한다 (n % 2 === 0)
    // 반례: 3 (홀수)
    const result = await searcher.verifyL1(
      makeSubmission({
        searchRange: { start: 1, end: 100 },
        condition: { expression: 'n % 2 === 0', description: 'n is even' },
        counterexample: 3,
      }),
    );

    expect(result.passed).toBe(true);
    expect(result.confidence).toBe(1.0);
  });

  it('rejects an invalid counterexample', async () => {
    // 조건: n > 0
    // 반례: 5 (조건 만족하므로 유효한 반례가 아님)
    const result = await searcher.verifyL1(
      makeSubmission({
        searchRange: { start: 1, end: 100 },
        condition: { expression: 'n > 0', description: 'n is positive' },
        counterexample: 5,
      }),
    );

    expect(result.passed).toBe(false);
  });

  it('finds counterexample in range', async () => {
    // 조건: n * n < 50 → n=8 이상에서 반례 (64 >= 50)
    const result = await searcher.verifyL1(
      makeSubmission({
        searchRange: { start: 1, end: 20 },
        condition: { expression: 'n * n < 50', description: 'n^2 < 50' },
      }),
    );

    expect(result.passed).toBe(true);
    expect(result.details['found']).toBe(true);
    expect(result.details['counterexample']).toBe(8);
  });

  it('returns INCONCLUSIVE when no counterexample found', async () => {
    // 조건: n > 0 (항상 참인 범위)
    const result = await searcher.verifyL1(
      makeSubmission({
        searchRange: { start: 1, end: 10 },
        condition: { expression: 'n > 0', description: 'n is positive' },
      }),
    );

    expect(result.passed).toBe(false);
    expect(result.confidence).toBe(0.5);
    expect(result.escalateToL2).toBe(true);
  });

  it('fails without required proofData', async () => {
    const result = await searcher.verifyL1(makeSubmission({}));
    expect(result.passed).toBe(false);
  });

  it('rejects malicious expression with process.exit', async () => {
    const result = await searcher.verifyL1(
      makeSubmission({
        searchRange: { start: 1, end: 10 },
        condition: { expression: 'process.exit(1)', description: 'malicious' },
        counterexample: 1,
      }),
    );
    expect(result.passed).toBe(false);
    expect(result.details['error']).toContain('Unsafe expression');
  });

  it('rejects expression with require()', async () => {
    const result = await searcher.verifyL1(
      makeSubmission({
        searchRange: { start: 1, end: 10 },
        condition: { expression: 'require("fs").readFileSync("/etc/passwd")', description: 'injection' },
        counterexample: 1,
      }),
    );
    expect(result.passed).toBe(false);
    expect(result.details['error']).toContain('Unsafe expression');
  });

  it('allows Math.* functions in expressions', async () => {
    const result = await searcher.verifyL1(
      makeSubmission({
        searchRange: { start: 1, end: 10 },
        condition: { expression: 'Math.sqrt(n) < 3', description: 'sqrt check' },
        counterexample: 10,
      }),
    );
    // sqrt(10) ≈ 3.16, not < 3, so condition is false → valid counterexample
    expect(result.passed).toBe(true);
  });
});
