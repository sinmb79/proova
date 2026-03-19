import { describe, it, expect } from 'vitest';
import { EvidenceCrossReferencer } from './EvidenceCrossReferencer.js';
import { Category, type Submission } from '../../types/index.js';

const crossRef = new EvidenceCrossReferencer();

function makeSub(evidence: unknown[], claims: string[]): Submission {
  return {
    id: 'test', missionId: 'm1', submissionId: 's1',
    category: Category.COLD_CASE, reportHash: 'Qm',
    proofData: { evidence, claims },
  };
}

describe('EvidenceCrossReferencer', () => {
  it('passes when all claims have supporting evidence', async () => {
    const result = await crossRef.verifyL1(makeSub(
      [
        { id: 'e1', type: 'witness', description: 'Saw suspect at scene', source: 'w1', claims: ['suspect was at the crime scene'], reliability: 0.8 },
        { id: 'e2', type: 'physical', description: 'Fingerprint match', source: 'lab', claims: ['suspect was at the crime scene'], reliability: 0.95 },
      ],
      ['suspect was at the crime scene'],
    ));
    expect(result.passed).toBe(true);
    expect(result.confidence).toBeGreaterThan(0.5);
  });

  it('fails when claims have no supporting evidence', async () => {
    const result = await crossRef.verifyL1(makeSub(
      [
        { id: 'e1', type: 'witness', description: 'Heard a noise', source: 'w1', claims: ['loud noise at 3am'], reliability: 0.6 },
      ],
      ['suspect fled the country'],
    ));
    expect(result.passed).toBe(false);
  });

  it('detects contradicting evidence', async () => {
    const result = await crossRef.verifyL1(makeSub(
      [
        { id: 'e1', type: 'witness', description: 'Alibi', source: 'w1', claims: ['suspect was not at the scene'], reliability: 0.7 },
        { id: 'e2', type: 'physical', description: 'DNA', source: 'lab', claims: ['suspect was at the scene'], reliability: 0.9 },
      ],
      ['suspect was at the scene'],
    ));
    const summary = result.details['summary'] as Record<string, unknown>;
    expect(summary['contradictedClaims']).toBeGreaterThan(0);
  });

  it('values evidence diversity', async () => {
    const result = await crossRef.verifyL1(makeSub(
      [
        { id: 'e1', type: 'witness', description: 'Saw it', source: 'w1', claims: ['event happened'], reliability: 0.7 },
        { id: 'e2', type: 'digital', description: 'CCTV footage', source: 'cam', claims: ['event happened'], reliability: 0.9 },
        { id: 'e3', type: 'forensic', description: 'DNA match', source: 'lab', claims: ['event happened'], reliability: 0.95 },
      ],
      ['event happened'],
    ));
    const summary = result.details['summary'] as Record<string, unknown>;
    expect((summary['evidenceTypes'] as string[]).length).toBe(3);
  });

  it('fails without evidence or claims', async () => {
    const result = await crossRef.verifyL1({
      id: 'test', missionId: 'm1', submissionId: 's1',
      category: Category.COLD_CASE, reportHash: 'Qm',
      proofData: { evidence: [], claims: [] },
    });
    expect(result.passed).toBe(false);
  });

  it('always escalates to L2', async () => {
    const result = await crossRef.verifyL1(makeSub(
      [{ id: 'e1', type: 'witness', description: 'test', source: 's', claims: ['claim'], reliability: 0.5 }],
      ['claim'],
    ));
    expect(result.escalateToL2).toBe(true);
  });
});
