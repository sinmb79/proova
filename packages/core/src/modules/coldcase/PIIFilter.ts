import { Category, type L1Result, type Submission } from '../../types/index.js';
import { L1AutomatedVerifier } from '../../layers/L1AutomatedVerifier.js';
import { createChildLogger } from '../../logger.js';

const log = createChildLogger('PIIFilter');

interface PIIMatch {
  type: string;
  value: string; // 마스킹된 값
  position: number;
  length: number;
}

// PII 탐지 패턴
const PII_PATTERNS: Array<{ type: string; pattern: RegExp; mask: (m: string) => string }> = [
  {
    type: 'SSN',
    pattern: /\b\d{3}-\d{2}-\d{4}\b/g,
    mask: (m) => m.replace(/\d/g, '*'),
  },
  {
    type: 'PHONE_KR',
    pattern: /\b01[016789]-?\d{3,4}-?\d{4}\b/g,
    mask: (m) => m.slice(0, 3) + '-****-' + m.slice(-4),
  },
  {
    type: 'PHONE_US',
    pattern: /\b\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g,
    mask: (m) => m.replace(/\d(?=\d{4})/g, '*'),
  },
  {
    type: 'EMAIL',
    pattern: /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g,
    mask: (m) => {
      const [local, domain] = m.split('@');
      return (local?.slice(0, 2) ?? '') + '***@' + (domain ?? '');
    },
  },
  {
    type: 'CREDIT_CARD',
    pattern: /\b\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}\b/g,
    mask: (m) => '**** **** **** ' + m.slice(-4),
  },
  {
    type: 'RESIDENT_REG_KR', // 주민등록번호
    pattern: /\b\d{6}-[1-4]\d{6}\b/g,
    mask: (m) => m.slice(0, 8) + '******',
  },
  {
    type: 'PASSPORT_KR',
    pattern: /\b[A-Z]{1,2}\d{7,8}\b/g,
    mask: (m) => m.slice(0, 2) + '*'.repeat(m.length - 2),
  },
  {
    type: 'IP_ADDRESS',
    pattern: /\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g,
    mask: (m) => m.split('.').map((_, i) => i < 2 ? _ : '***').join('.'),
  },
];

/**
 * PIIFilter — 개인식별정보 필터링
 * 미제사건 카테고리에서 필수. PII 포함 시 L1에서 자동 차단.
 */
export class PIIFilter extends L1AutomatedVerifier {
  readonly category = Category.COLD_CASE;

  async verifyL1(submission: Submission): Promise<L1Result> {
    const startTime = Date.now();

    // 제출물의 모든 텍스트 필드를 수집
    const textContent = this.extractTextContent(submission);

    if (!textContent) {
      return {
        passed: true,
        confidence: 0.5,
        details: { warning: 'No text content to scan' },
        escalateToL2: false,
      };
    }

    const matches: PIIMatch[] = [];

    for (const { type, pattern, mask } of PII_PATTERNS) {
      // 패턴 리셋 (global flag 사용 시 필수)
      pattern.lastIndex = 0;
      let match: RegExpExecArray | null;

      while ((match = pattern.exec(textContent)) !== null) {
        matches.push({
          type,
          value: mask(match[0]),
          position: match.index,
          length: match[0].length,
        });
      }
    }

    const hasPII = matches.length > 0;
    const verificationTime = Date.now() - startTime;

    // PII 유형별 집계
    const piiSummary: Record<string, number> = {};
    for (const m of matches) {
      piiSummary[m.type] = (piiSummary[m.type] ?? 0) + 1;
    }

    log.info({
      submissionId: submission.submissionId,
      hasPII,
      totalMatches: matches.length,
      piiTypes: Object.keys(piiSummary),
      verificationTime,
    }, 'PII filter scan complete');

    return {
      passed: !hasPII, // PII 발견 → 차단
      confidence: 1.0, // 패턴 매칭은 확신도 높음
      details: {
        hasPII,
        totalMatches: matches.length,
        piiSummary,
        matches: matches.slice(0, 20), // 최대 20개만 반환 (마스킹 상태)
        verificationTime,
      },
      escalateToL2: false, // PII는 자동 차단, 에스컬레이션 불필요
    };
  }

  /**
   * 제출물에서 텍스트 콘텐츠 추출
   */
  private extractTextContent(submission: Submission): string | null {
    const parts: string[] = [];

    // proofData의 모든 문자열 값 수집
    if (submission.proofData) {
      this.collectStrings(submission.proofData, parts);
    }

    return parts.length > 0 ? parts.join('\n') : null;
  }

  /**
   * 객체에서 재귀적으로 문자열 값 수집
   */
  private collectStrings(obj: unknown, result: string[]): void {
    if (typeof obj === 'string') {
      result.push(obj);
      return;
    }

    if (Array.isArray(obj)) {
      for (const item of obj) {
        this.collectStrings(item, result);
      }
      return;
    }

    if (obj && typeof obj === 'object') {
      for (const value of Object.values(obj as Record<string, unknown>)) {
        this.collectStrings(value, result);
      }
    }
  }
}
