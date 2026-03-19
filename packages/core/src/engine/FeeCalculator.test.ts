import { describe, it, expect } from 'vitest';
import { FeeCalculator } from './FeeCalculator.js';

describe('FeeCalculator', () => {
  const calc = new FeeCalculator();

  it('calculates 2.5% fee on reward', () => {
    const fee = calc.calculateKoinaraFee('100');
    expect(parseFloat(fee)).toBeCloseTo(2.5, 5);
  });

  it('returns minimum fee when reward is very small', () => {
    const fee = calc.calculateKoinaraFee('0.1');
    // 0.1 * 0.025 = 0.0025, minimum = 0.01
    expect(parseFloat(fee)).toBeCloseTo(0.01, 5);
  });

  it('returns 0 for invalid reward', () => {
    expect(calc.calculateKoinaraFee('-10')).toBe('0');
    expect(calc.calculateKoinaraFee('abc')).toBe('0');
    expect(calc.calculateKoinaraFee('0')).toBe('0');
  });

  it('respects custom fee config', () => {
    const custom = new FeeCalculator({ koinaraFeeRate: 0.03 });
    const fee = custom.calculateKoinaraFee('1000');
    expect(parseFloat(fee)).toBeCloseTo(30, 5);
  });
});
