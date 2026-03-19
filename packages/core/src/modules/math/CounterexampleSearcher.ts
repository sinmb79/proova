import { Category, type L1Result, type Submission } from '../../types/index.js';
import { L1AutomatedVerifier } from '../../layers/L1AutomatedVerifier.js';
import { createChildLogger } from '../../logger.js';

const log = createChildLogger('CounterexampleSearcher');

interface SearchRange {
  start: number;
  end: number;
  step?: number;
}

interface SearchCondition {
  /** JavaScript 표현식 문자열 (변수 n 사용) — 안전한 검증 환경에서만 실행 */
  expression: string;
  /** 반례가 되는 조건: 이 표현식이 false가 되면 반례 */
  description: string;
}

/**
 * CounterexampleSearcher — 반례 탐색 미션용
 * 주어진 범위에서 조건 위반 케이스를 탐색
 */
export class CounterexampleSearcher extends L1AutomatedVerifier {
  readonly category = Category.MATH;

  async verifyL1(submission: Submission): Promise<L1Result> {
    const startTime = Date.now();

    const range = submission.proofData?.['searchRange'] as SearchRange | undefined;
    const condition = submission.proofData?.['condition'] as SearchCondition | undefined;
    const counterexample = submission.proofData?.['counterexample'];

    if (!range || !condition) {
      return {
        passed: false,
        confidence: 1.0,
        details: { error: 'Missing searchRange or condition in proofData' },
        escalateToL2: false,
      };
    }

    try {
      // 제출된 반례가 있으면 직접 검증
      if (counterexample !== undefined) {
        const isValid = await this.validateCounterexample(
          counterexample as number,
          condition,
        );
        const verificationTime = Date.now() - startTime;

        log.info({
          submissionId: submission.submissionId,
          counterexample,
          isValid,
          verificationTime,
        }, 'Counterexample validation complete');

        return {
          passed: isValid,
          confidence: isValid ? 1.0 : 0.0,
          details: {
            counterexample,
            isValidCounterexample: isValid,
            verificationTime,
          },
          escalateToL2: false,
        };
      }

      // 범위 탐색
      const result = await this.searchRange(range, condition);
      const verificationTime = Date.now() - startTime;

      log.info({
        submissionId: submission.submissionId,
        found: result.found,
        verificationTime,
      }, 'Counterexample search complete');

      return {
        passed: result.found,
        confidence: result.found ? 1.0 : 0.5, // 못 찾으면 확신도 낮음
        details: {
          found: result.found,
          counterexample: result.counterexample,
          searchedRange: range,
          verificationTime,
        },
        escalateToL2: !result.found, // 못 찾으면 L2로
      };
    } catch (error) {
      log.error({ submissionId: submission.submissionId, error }, 'Counterexample search error');
      return {
        passed: false,
        confidence: 0.0,
        details: { error: error instanceof Error ? error.message : 'Unknown error' },
        escalateToL2: false,
      };
    }
  }

  /**
   * Validate expression against allowlist to prevent code injection.
   * Only permits: numbers, n, basic arithmetic (+,-,*,/,%), comparisons,
   * logical operators, parentheses, Math.*, and common functions.
   */
  private validateExpression(expr: string): boolean {
    // Max length guard
    if (expr.length > 500) return false;
    // Remove allowed tokens, check nothing dangerous remains
    const sanitized = expr
      .replace(/Math\.\w+/g, '')       // Math.floor, Math.sqrt, etc.
      .replace(/[0-9]+(\.[0-9]+)?/g, '') // numbers
      .replace(/[n+\-*/%()&|!=<>?:, ]/g, '') // operators, variable n
      .replace(/true|false/g, '')       // boolean literals
      .trim();
    // If anything remains, expression is suspicious
    return sanitized.length === 0;
  }

  private createSafeFunction(expression: string): (n: number) => unknown {
    if (!this.validateExpression(expression)) {
      throw new Error(`Unsafe expression rejected: ${expression.slice(0, 50)}`);
    }
    return new Function('n', `"use strict"; return ${expression}`) as (n: number) => unknown;
  }

  private async validateCounterexample(
    value: number,
    condition: SearchCondition,
  ): Promise<boolean> {
    // 반례: 조건을 위반하는 값
    const fn = this.createSafeFunction(condition.expression);
    const result = fn(value);
    return result === false; // 조건 위반 = 유효한 반례
  }

  private async searchRange(
    range: SearchRange,
    condition: SearchCondition,
  ): Promise<{ found: boolean; counterexample?: number }> {
    const step = range.step ?? 1;
    const fn = this.createSafeFunction(condition.expression);

    for (let n = range.start; n <= range.end; n += step) {
      const result = fn(n);
      if (result === false) {
        return { found: true, counterexample: n };
      }
    }
    return { found: false };
  }
}
