import { describe, it, expect } from 'vitest';
import { PlagiarismDetector } from './PlagiarismDetector.js';
import { Category, type Submission } from '../../types/index.js';

const detector = new PlagiarismDetector();

function makeSub(text: string, references: Array<{ id: string; text: string; source: string }>): Submission {
  return {
    id: 'test', missionId: 'm1', submissionId: 's1',
    category: Category.RESEARCH, reportHash: 'Qm',
    proofData: { text, references },
  };
}

describe('PlagiarismDetector', () => {
  it('detects identical text as plagiarism', async () => {
    const text = 'The quick brown fox jumps over the lazy dog and runs across the field to find water in the river near the mountain';
    const result = await detector.verifyL1(makeSub(text, [
      { id: 'ref1', text, source: 'Paper A' },
    ]));
    expect(result.passed).toBe(false);
    expect((result.details['maxSimilarity'] as number)).toBeGreaterThan(0.3);
  });

  it('passes for completely different text', async () => {
    const result = await detector.verifyL1(makeSub(
      'Artificial intelligence transforms modern healthcare through deep learning algorithms and neural network architectures designed for medical imaging',
      [{ id: 'ref1', text: 'The history of ancient Rome spans thousands of years of civilization growth trade wars and political development across the Mediterranean region', source: 'Book B' }],
    ));
    expect(result.passed).toBe(true);
  });

  it('passes with no references (nothing to compare)', async () => {
    const result = await detector.verifyL1({
      id: 'test', missionId: 'm1', submissionId: 's1',
      category: Category.RESEARCH, reportHash: 'Qm',
      proofData: { text: 'Some text', references: [] },
    });
    expect(result.passed).toBe(true);
  });

  it('always escalates to L2', async () => {
    const result = await detector.verifyL1(makeSub('hello world test data sample', [
      { id: 'r1', text: 'completely different content about something else entirely', source: 'src' },
    ]));
    expect(result.escalateToL2).toBe(true);
  });
});
