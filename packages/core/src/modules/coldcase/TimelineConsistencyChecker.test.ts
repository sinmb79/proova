import { describe, it, expect } from 'vitest';
import { TimelineConsistencyChecker } from './TimelineConsistencyChecker.js';
import { Category, type Submission } from '../../types/index.js';

const checker = new TimelineConsistencyChecker();

function makeSub(timeline: unknown[]): Submission {
  return {
    id: 'test', missionId: 'm1', submissionId: 's1',
    category: Category.COLD_CASE, reportHash: 'Qm',
    proofData: { timeline },
  };
}

describe('TimelineConsistencyChecker', () => {
  it('detects spatial conflict (same person, two places, same time)', async () => {
    const result = await checker.verifyL1(makeSub([
      { id: 'e1', timestamp: '2024-01-01T10:00:00Z', description: 'Seen at cafe', source: 'witness1', actors: ['John'], location: 'Cafe' },
      { id: 'e2', timestamp: '2024-01-01T10:02:00Z', description: 'Seen at park', source: 'witness2', actors: ['John'], location: 'Park' },
    ]));
    expect(result.passed).toBe(false);
    expect((result.details['conflicts'] as unknown[]).length).toBeGreaterThan(0);
  });

  it('passes consistent timeline', async () => {
    const result = await checker.verifyL1(makeSub([
      { id: 'e1', timestamp: '2024-01-01T10:00:00Z', description: 'Left home', source: 'cam', actors: ['Jane'], location: 'Home' },
      { id: 'e2', timestamp: '2024-01-01T12:00:00Z', description: 'Arrived office', source: 'cam', actors: ['Jane'], location: 'Office' },
    ]));
    expect(result.passed).toBe(true);
  });

  it('detects temporal conflict (30min travel impossible)', async () => {
    const result = await checker.verifyL1(makeSub([
      { id: 'e1', timestamp: '2024-01-01T10:00:00Z', description: 'At Seoul', source: 's1', actors: ['Kim'], location: 'Seoul' },
      { id: 'e2', timestamp: '2024-01-01T10:10:00Z', description: 'At Busan', source: 's2', actors: ['Kim'], location: 'Busan' },
    ]));
    const conflicts = result.details['conflicts'] as Array<{ type: string }>;
    expect(conflicts.length).toBeGreaterThan(0);
  });

  it('fails with less than 2 events', async () => {
    const result = await checker.verifyL1(makeSub([
      { id: 'e1', timestamp: '2024-01-01T10:00:00Z', description: 'Single event', source: 's1' },
    ]));
    expect(result.passed).toBe(false);
  });

  it('always escalates to L2 for COLD_CASE', async () => {
    const result = await checker.verifyL1(makeSub([
      { id: 'e1', timestamp: '2024-01-01T10:00:00Z', description: 'A', source: 's1', actors: ['X'], location: 'A' },
      { id: 'e2', timestamp: '2024-01-02T10:00:00Z', description: 'B', source: 's2', actors: ['X'], location: 'B' },
    ]));
    expect(result.escalateToL2).toBe(true);
  });
});
