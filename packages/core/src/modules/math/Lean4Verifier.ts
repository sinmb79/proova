import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Category, type L1Result, type Submission } from '../../types/index.js';
import { L1AutomatedVerifier } from '../../layers/L1AutomatedVerifier.js';
import { createChildLogger } from '../../logger.js';

const execFileAsync = promisify(execFile);
const log = createChildLogger('Lean4Verifier');

const LEAN4_TIMEOUT = parseInt(process.env['LEAN4_TIMEOUT_MS'] ?? '300000', 10);
const LEAN4_BINARY = process.env['LEAN4_BINARY_PATH'] ?? 'lean';

/**
 * Lean4Verifier — Lean4 형식적 증명 검증
 * 입력: Lean4 형식의 증명 코드
 * 처리: Lean4 검증기 실행 → 에러 여부 확인
 * 출력: { passed, errors, verificationTime }
 */
export class Lean4Verifier extends L1AutomatedVerifier {
  readonly category = Category.MATH;

  async verifyL1(submission: Submission): Promise<L1Result> {
    const startTime = Date.now();
    const proofCode = this.extractProofCode(submission);

    if (!proofCode) {
      return {
        passed: false,
        confidence: 1.0,
        details: { error: 'No proof code provided in submission' },
        escalateToL2: false,
      };
    }

    let tempDir: string | undefined;

    try {
      // 임시 디렉토리에 증명 파일 작성
      tempDir = await mkdtemp(join(tmpdir(), 'proova-lean4-'));
      const proofFile = join(tempDir, 'Proof.lean');
      await writeFile(proofFile, proofCode, 'utf-8');

      // Lean4 실행
      const { stdout, stderr } = await execFileAsync(LEAN4_BINARY, [proofFile], {
        timeout: LEAN4_TIMEOUT,
        maxBuffer: 10 * 1024 * 1024, // 10MB
      });

      const verificationTime = Date.now() - startTime;
      const hasErrors = stderr.includes('error');

      log.info({
        submissionId: submission.submissionId,
        passed: !hasErrors,
        verificationTime,
      }, 'Lean4 verification complete');

      return {
        passed: !hasErrors,
        confidence: hasErrors ? 0.0 : 1.0, // 형식 검증은 이진적
        details: {
          stdout: stdout.slice(0, 2000),
          stderr: stderr.slice(0, 2000),
          verificationTime,
          errors: hasErrors ? this.parseErrors(stderr) : [],
        },
        escalateToL2: false, // 수학은 L1 단독 충분
      };
    } catch (error: unknown) {
      const verificationTime = Date.now() - startTime;

      // 타임아웃
      if (error instanceof Error && 'killed' in error && (error as any).killed) {
        log.warn({ submissionId: submission.submissionId }, 'Lean4 verification timed out');
        return {
          passed: false,
          confidence: 0.0,
          details: {
            error: 'Verification timed out',
            timeout: LEAN4_TIMEOUT,
            verificationTime,
          },
          escalateToL2: false,
        };
      }

      log.error({ submissionId: submission.submissionId, error }, 'Lean4 verification error');
      return {
        passed: false,
        confidence: 0.0,
        details: {
          error: error instanceof Error ? error.message : 'Unknown error',
          verificationTime,
        },
        escalateToL2: false,
      };
    } finally {
      // 임시 파일 정리
      if (tempDir) {
        await rm(tempDir, { recursive: true, force: true }).catch(() => {});
      }
    }
  }

  private extractProofCode(submission: Submission): string | undefined {
    if (submission.proofData?.['leanCode']) {
      return submission.proofData['leanCode'] as string;
    }
    return undefined;
  }

  private parseErrors(stderr: string): string[] {
    return stderr
      .split('\n')
      .filter((line) => line.includes('error'))
      .map((line) => line.trim())
      .slice(0, 20); // 최대 20개 에러
  }
}
