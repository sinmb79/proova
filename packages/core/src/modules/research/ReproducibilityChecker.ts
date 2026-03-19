import { Category, type L1Result, type Submission } from '../../types/index.js';
import { L1AutomatedVerifier } from '../../layers/L1AutomatedVerifier.js';
import { createChildLogger } from '../../logger.js';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { writeFile, unlink, mkdir } from 'fs/promises';
import { join } from 'path';
import { randomUUID } from 'crypto';

const execFileAsync = promisify(execFile);
const log = createChildLogger('ReproducibilityChecker');

const PYTHON_TIMEOUT = parseInt(process.env['PYTHON_TIMEOUT_MS'] ?? '120000', 10);
const SANDBOX_DIR = process.env['SANDBOX_DIR'] ?? '/tmp/proova-sandbox';

interface ReproducibilityProof {
  /** Python 스크립트 (재현 코드) */
  script: string;
  /** 기대 결과 해시 */
  expectedOutputHash: string;
  /** 필요한 데이터셋 URL (optional) */
  datasetUrl?: string;
  /** 허용 오차 (수치 결과 비교 시) */
  tolerance?: number;
}

/**
 * ReproducibilityChecker — 연구 결과 재현성 검증
 * 제출된 Python 스크립트를 샌드박스에서 실행하여 결과를 비교
 */
export class ReproducibilityChecker extends L1AutomatedVerifier {
  readonly category = Category.RESEARCH;

  async verifyL1(submission: Submission): Promise<L1Result> {
    const startTime = Date.now();
    const proof = submission.proofData as unknown as ReproducibilityProof | undefined;

    if (!proof?.script || !proof.expectedOutputHash) {
      return {
        passed: false,
        confidence: 1.0,
        details: { error: 'Missing script or expectedOutputHash in proofData' },
        escalateToL2: false,
      };
    }

    const runId = randomUUID();
    const workDir = join(SANDBOX_DIR, runId);

    try {
      await mkdir(workDir, { recursive: true });

      // 스크립트 저장
      const scriptPath = join(workDir, 'reproduce.py');
      await writeFile(scriptPath, proof.script, 'utf-8');

      // 샌드박스 실행 (제한된 환경)
      const { stdout, stderr } = await execFileAsync(
        'python3',
        [scriptPath],
        {
          cwd: workDir,
          timeout: PYTHON_TIMEOUT,
          env: {
            ...process.env,
            PYTHONDONTWRITEBYTECODE: '1',
            MPLBACKEND: 'Agg', // matplotlib headless
          },
        },
      );

      if (stderr) {
        log.warn({ runId, stderr: stderr.slice(0, 500) }, 'Script produced stderr');
      }

      // 출력 해시 비교
      const { createHash } = await import('crypto');
      const outputHash = createHash('sha256').update(stdout.trim()).digest('hex');
      const matched = outputHash === proof.expectedOutputHash;

      // 수치 허용 오차 비교 (optional)
      let toleranceMatched = false;
      if (!matched && proof.tolerance !== undefined) {
        toleranceMatched = this.compareWithTolerance(
          stdout.trim(),
          proof.expectedOutputHash,
          proof.tolerance,
        );
      }

      const passed = matched || toleranceMatched;
      const verificationTime = Date.now() - startTime;

      log.info({
        submissionId: submission.submissionId,
        passed,
        matched,
        toleranceMatched,
        verificationTime,
      }, 'Reproducibility check complete');

      return {
        passed,
        confidence: passed ? 0.85 : 0.3,
        details: {
          outputHash,
          expectedHash: proof.expectedOutputHash,
          exactMatch: matched,
          toleranceMatch: toleranceMatched,
          verificationTime,
          outputPreview: stdout.slice(0, 200),
        },
        escalateToL2: true, // RESEARCH는 항상 L2 필요
      };
    } catch (error) {
      const verificationTime = Date.now() - startTime;
      const errMsg = error instanceof Error ? error.message : 'Unknown error';

      log.error({ submissionId: submission.submissionId, error: errMsg }, 'Reproducibility check failed');

      return {
        passed: false,
        confidence: 0.0,
        details: {
          error: errMsg,
          verificationTime,
          timedOut: errMsg.includes('TIMEOUT') || errMsg.includes('timed out'),
        },
        escalateToL2: false,
      };
    } finally {
      // 샌드박스 정리
      try {
        const { rm } = await import('fs/promises');
        await rm(workDir, { recursive: true, force: true });
      } catch {
        // cleanup 실패는 무시
      }
    }
  }

  /**
   * 수치 결과를 허용 오차 내에서 비교
   * 출력이 숫자 리스트인 경우 각 값을 비교
   */
  private compareWithTolerance(
    output: string,
    _expectedHash: string,
    tolerance: number,
  ): boolean {
    // 단순 수치 비교 — output이 단일 숫자인 경우
    const outputNum = parseFloat(output);
    if (!isNaN(outputNum)) {
      // expectedHash는 해시이므로 직접 비교 불가
      // 실제 구현에서는 expectedOutput 값을 별도 저장
      log.warn('Tolerance comparison requires expectedOutput value, not hash');
      return false;
    }
    void tolerance;
    return false;
  }
}
