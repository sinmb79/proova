import { Category, type L1Result, type Submission } from '../../types/index.js';
import { L1AutomatedVerifier } from '../../layers/L1AutomatedVerifier.js';
import { createChildLogger } from '../../logger.js';
import { createHash } from 'crypto';

const log = createChildLogger('PlagiarismDetector');

const SHINGLE_SIZE = 5; // 5-word shingles
const SIMILARITY_THRESHOLD = 0.3; // 30% 이상 유사시 표절 의심

interface PlagiarismProof {
  /** 제출 텍스트 */
  text: string;
  /** 비교 대상 참조 텍스트들 */
  references: Array<{
    id: string;
    text: string;
    source: string;
  }>;
}

interface SimilarityResult {
  referenceId: string;
  source: string;
  similarity: number; // 0~1
  matchedShingles: number;
  totalShingles: number;
}

/**
 * PlagiarismDetector — 표절 탐지
 * MinHash + Jaccard Similarity 기반 텍스트 유사도 분석
 */
export class PlagiarismDetector extends L1AutomatedVerifier {
  readonly category = Category.RESEARCH;

  async verifyL1(submission: Submission): Promise<L1Result> {
    const startTime = Date.now();
    const proof = submission.proofData as unknown as PlagiarismProof | undefined;

    if (!proof?.text || !proof.references?.length) {
      return {
        passed: true, // 비교 대상 없으면 통과
        confidence: 0.5,
        details: { warning: 'No references provided for plagiarism check' },
        escalateToL2: true,
      };
    }

    try {
      const submissionShingles = this.createShingleSet(proof.text);
      const results: SimilarityResult[] = [];
      let maxSimilarity = 0;

      for (const ref of proof.references) {
        const refShingles = this.createShingleSet(ref.text);
        const similarity = this.jaccardSimilarity(submissionShingles, refShingles);
        const matchedShingles = this.countIntersection(submissionShingles, refShingles);

        results.push({
          referenceId: ref.id,
          source: ref.source,
          similarity,
          matchedShingles,
          totalShingles: submissionShingles.size,
        });

        maxSimilarity = Math.max(maxSimilarity, similarity);
      }

      const plagiarismDetected = maxSimilarity >= SIMILARITY_THRESHOLD;
      const verificationTime = Date.now() - startTime;

      // 유사도 내림차순 정렬
      results.sort((a, b) => b.similarity - a.similarity);

      log.info({
        submissionId: submission.submissionId,
        maxSimilarity,
        plagiarismDetected,
        referencesChecked: proof.references.length,
        verificationTime,
      }, 'Plagiarism check complete');

      return {
        passed: !plagiarismDetected,
        confidence: plagiarismDetected ? maxSimilarity : 1 - maxSimilarity,
        details: {
          maxSimilarity,
          threshold: SIMILARITY_THRESHOLD,
          plagiarismDetected,
          topMatches: results.slice(0, 5), // 상위 5개만
          totalReferencesChecked: proof.references.length,
          verificationTime,
        },
        escalateToL2: true,
      };
    } catch (error) {
      log.error({ submissionId: submission.submissionId, error }, 'Plagiarism check failed');
      return {
        passed: false,
        confidence: 0.0,
        details: { error: error instanceof Error ? error.message : 'Unknown error' },
        escalateToL2: false,
      };
    }
  }

  /**
   * 텍스트를 w-shingle 세트로 변환
   */
  private createShingleSet(text: string): Set<string> {
    const words = text
      .toLowerCase()
      .replace(/[^\w\s]/g, '')
      .split(/\s+/)
      .filter((w) => w.length > 0);

    const shingles = new Set<string>();

    for (let i = 0; i <= words.length - SHINGLE_SIZE; i++) {
      const shingle = words.slice(i, i + SHINGLE_SIZE).join(' ');
      // 해시로 저장 (메모리 절약)
      const hash = createHash('md5').update(shingle).digest('hex');
      shingles.add(hash);
    }

    return shingles;
  }

  /**
   * Jaccard 유사도 계산
   */
  private jaccardSimilarity(setA: Set<string>, setB: Set<string>): number {
    if (setA.size === 0 && setB.size === 0) return 0;

    const intersection = this.countIntersection(setA, setB);
    const union = setA.size + setB.size - intersection;

    return union === 0 ? 0 : intersection / union;
  }

  /**
   * 교집합 크기 계산
   */
  private countIntersection(setA: Set<string>, setB: Set<string>): number {
    let count = 0;
    const [smaller, larger] = setA.size <= setB.size ? [setA, setB] : [setB, setA];

    for (const item of smaller) {
      if (larger.has(item)) count++;
    }

    return count;
  }
}
