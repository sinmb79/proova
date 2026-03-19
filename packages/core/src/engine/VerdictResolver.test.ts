import { describe, it, expect } from 'vitest';
import { VerdictResolver } from './VerdictResolver.js';
import { Category, Verdict, type L1Result, type L2Result, type L3Result } from '../types/index.js';

const resolver = new VerdictResolver();

// --- Helper factories ---

function makeL1(passed: boolean, confidence = 1.0, escalate = false): L1Result {
  return { passed, confidence, details: {}, escalateToL2: escalate };
}

function makeL2(consensus: boolean, score = 0.8, escalate = false): L2Result {
  return {
    consensusReached: consensus,
    convergenceScore: score,
    agentCount: 3,
    consensusItems: consensus ? ['finding-a'] : [],
    divergentItems: consensus ? [] : ['finding-a', 'finding-b'],
    escalateToL3: escalate,
  };
}

function makeL3(approved: boolean, reviews = 3): L3Result {
  return {
    approved,
    reviewCount: reviews,
    approvalCount: approved ? reviews : 0,
    rejectionCount: approved ? 0 : reviews,
    averageConfidence: 8,
    reviews: [],
  };
}

// --- MATH ---

describe('VerdictResolver — MATH', () => {
  it('L1 passed → VERIFIED', () => {
    const { verdict } = resolver.resolve(Category.MATH, makeL1(true));
    expect(verdict).toBe(Verdict.VERIFIED);
  });

  it('L1 failed → REJECTED', () => {
    const { verdict } = resolver.resolve(Category.MATH, makeL1(false));
    expect(verdict).toBe(Verdict.REJECTED);
  });
});

// --- RESEARCH ---

describe('VerdictResolver — RESEARCH', () => {
  it('L1 failed → REJECTED', () => {
    const { verdict } = resolver.resolve(Category.RESEARCH, makeL1(false));
    expect(verdict).toBe(Verdict.REJECTED);
  });

  it('L1 passed, no L2 → INCONCLUSIVE', () => {
    const { verdict } = resolver.resolve(Category.RESEARCH, makeL1(true));
    expect(verdict).toBe(Verdict.INCONCLUSIVE);
  });

  it('L1 + L2 passed → PROGRESS', () => {
    const { verdict } = resolver.resolve(Category.RESEARCH, makeL1(true), makeL2(true));
    expect(verdict).toBe(Verdict.PROGRESS);
  });

  it('L1 + L2 + L3 approved → VERIFIED', () => {
    const { verdict } = resolver.resolve(
      Category.RESEARCH,
      makeL1(true),
      makeL2(true),
      makeL3(true),
    );
    expect(verdict).toBe(Verdict.VERIFIED);
  });

  it('L1 + L2 + L3 rejected → REJECTED', () => {
    const { verdict } = resolver.resolve(
      Category.RESEARCH,
      makeL1(true),
      makeL2(true),
      makeL3(false),
    );
    expect(verdict).toBe(Verdict.REJECTED);
  });
});

// --- COLD_CASE ---

describe('VerdictResolver — COLD_CASE', () => {
  it('L1 failed (PII) → REJECTED', () => {
    const { verdict } = resolver.resolve(Category.COLD_CASE, makeL1(false));
    expect(verdict).toBe(Verdict.REJECTED);
  });

  it('L1 + L2 passed → PROGRESS', () => {
    const { verdict } = resolver.resolve(Category.COLD_CASE, makeL1(true), makeL2(true));
    expect(verdict).toBe(Verdict.PROGRESS);
  });

  it('L3 approved → PROGRESS (not VERIFIED, needs external confirmation)', () => {
    const { verdict } = resolver.resolve(
      Category.COLD_CASE,
      makeL1(true),
      makeL2(true),
      makeL3(true),
    );
    expect(verdict).toBe(Verdict.PROGRESS);
  });

  it('L3 rejected → REJECTED', () => {
    const { verdict } = resolver.resolve(
      Category.COLD_CASE,
      makeL1(true),
      makeL2(true),
      makeL3(false),
    );
    expect(verdict).toBe(Verdict.REJECTED);
  });
});
