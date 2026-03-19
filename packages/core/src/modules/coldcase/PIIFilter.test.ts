import { describe, it, expect } from 'vitest';
import { PIIFilter } from './PIIFilter.js';
import { Category, type Submission } from '../../types/index.js';

const filter = new PIIFilter();

function makeSub(data: Record<string, unknown>): Submission {
  return {
    id: 'test', missionId: 'm1', submissionId: 's1',
    category: Category.COLD_CASE, reportHash: 'Qm',
    proofData: data,
  };
}

describe('PIIFilter', () => {
  it('blocks SSN', async () => {
    const result = await filter.verifyL1(makeSub({
      report: 'Suspect SSN is 123-45-6789',
    }));
    expect(result.passed).toBe(false);
    expect(result.details['piiSummary']).toHaveProperty('SSN');
  });

  it('blocks Korean phone number', async () => {
    const result = await filter.verifyL1(makeSub({
      witness: 'Contact: 010-1234-5678',
    }));
    expect(result.passed).toBe(false);
    expect(result.details['piiSummary']).toHaveProperty('PHONE_KR');
  });

  it('blocks email address', async () => {
    const result = await filter.verifyL1(makeSub({
      notes: 'Send to john.doe@example.com',
    }));
    expect(result.passed).toBe(false);
    expect(result.details['piiSummary']).toHaveProperty('EMAIL');
  });

  it('blocks Korean resident registration number', async () => {
    const result = await filter.verifyL1(makeSub({
      evidence: 'ID: 901201-1234567',
    }));
    expect(result.passed).toBe(false);
    expect(result.details['piiSummary']).toHaveProperty('RESIDENT_REG_KR');
  });

  it('passes clean text', async () => {
    const result = await filter.verifyL1(makeSub({
      report: 'The suspect was seen near the abandoned warehouse at 3pm.',
      timeline: 'Investigation started on January 5th.',
    }));
    expect(result.passed).toBe(true);
    expect(result.details['totalMatches']).toBe(0);
  });

  it('scans nested objects recursively', async () => {
    const result = await filter.verifyL1(makeSub({
      nested: {
        deep: {
          value: 'Credit card: 4111-1111-1111-1111',
        },
      },
    }));
    expect(result.passed).toBe(false);
    expect(result.details['piiSummary']).toHaveProperty('CREDIT_CARD');
  });

  it('does not escalate to L2 (auto-block)', async () => {
    const result = await filter.verifyL1(makeSub({
      text: 'Contains 123-45-6789',
    }));
    expect(result.escalateToL2).toBe(false);
  });
});
