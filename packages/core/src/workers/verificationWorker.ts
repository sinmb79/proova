import 'dotenv/config';
import { Worker, Queue } from 'bullmq';
import { PrismaClient } from '@prisma/client';

import { VerificationEngine } from '../engine/VerificationEngine.js';
import { Lean4Verifier } from '../modules/math/Lean4Verifier.js';
import { CounterexampleSearcher } from '../modules/math/CounterexampleSearcher.js';
import { StatisticalValidator } from '../modules/research/StatisticalValidator.js';
import { PlagiarismDetector } from '../modules/research/PlagiarismDetector.js';
import { PIIFilter } from '../modules/coldcase/PIIFilter.js';
import { AgentOrchestrator } from '../layers/AgentOrchestrator.js';
import { L3ExpertVerifier } from '../layers/L3ExpertVerifier.js';
import { createChildLogger } from '../logger.js';

const log = createChildLogger('VerificationWorker');

const REDIS_URL = process.env['REDIS_URL'] ?? 'redis://localhost:6379';
const VERIFICATION_QUEUE = 'verification';
const L2_QUEUE = 'verification-l2';
const L3_QUEUE = 'verification-l3';
const MAX_CONCURRENCY = 3;

// --- Setup ---

const redisConnection = { url: REDIS_URL };
const prisma = new PrismaClient();

// Engine 초기화 및 모듈 등록 — 모든 카테고리
const engine = new VerificationEngine(prisma);

// MATH modules
engine.registerModule(new Lean4Verifier());
engine.registerModule(new CounterexampleSearcher());

// RESEARCH modules — StatisticalValidator를 기본 L1 모듈로 사용
// (ReproducibilityChecker는 Python 런타임 필요, 별도 환경에서)
engine.registerModule(new StatisticalValidator());

// COLD_CASE modules — PIIFilter를 기본 L1 모듈로 사용
engine.registerModule(new PIIFilter());

// L2/L3 helper
const agentOrchestrator = new AgentOrchestrator(prisma);
const l3Verifier = new L3ExpertVerifier();

// --- Queues ---

export const verificationQueue = new Queue(VERIFICATION_QUEUE, { connection: redisConnection });
export const l2Queue = new Queue(L2_QUEUE, { connection: redisConnection });
export const l3Queue = new Queue(L3_QUEUE, { connection: redisConnection });

// --- L1 Worker ---

const l1Worker = new Worker(
  VERIFICATION_QUEUE,
  async (job) => {
    const { requestId } = job.data as { requestId: string };
    log.info({ requestId, jobId: job.id }, 'Processing L1 verification job');

    try {
      await engine.processVerification(requestId);

      // L1 후 상태 확인 — L2로 에스컬레이트된 경우 L2 큐에 추가
      const request = await prisma.verificationRequest.findUnique({
        where: { id: requestId },
      });
      if (request?.status === 'L2_PROCESSING') {
        await l2Queue.add('l2-check', {
          requestId,
          missionId: request.missionId,
        }, {
          attempts: 3,
          backoff: { type: 'exponential', delay: 10000 },
          delay: 5000, // L2는 다른 에이전트 제출을 기다리기 위해 약간의 딜레이
        });
        log.info({ requestId }, 'Enqueued L2 cross-verification check');
      }

      log.info({ requestId, jobId: job.id }, 'L1 verification job completed');
    } catch (error) {
      log.error({ requestId, jobId: job.id, error }, 'L1 verification job failed');
      throw error;
    }
  },
  {
    connection: redisConnection,
    concurrency: MAX_CONCURRENCY,
    removeOnComplete: { count: 1000 },
    removeOnFail: { count: 5000 },
  },
);

// --- L2 Worker ---

const l2Worker = new Worker(
  L2_QUEUE,
  async (job) => {
    const { requestId, missionId } = job.data as { requestId: string; missionId: string };
    log.info({ requestId, missionId, jobId: job.id }, 'Processing L2 cross-verification');

    try {
      // 타임아웃 체크
      const timedOut = await agentOrchestrator.isTimedOut(missionId);
      if (timedOut) {
        log.warn({ missionId }, 'L2 cross-verification timed out, escalating to L3');
        await prisma.verificationRequest.update({
          where: { id: requestId },
          data: { status: 'L3_REVIEW', currentLayer: 3 },
        });
        await l3Queue.add('l3-check', { requestId }, { attempts: 1 });
        return;
      }

      // 에이전트 제출물 충분한지 확인
      const result = await agentOrchestrator.checkAndTriggerL2(missionId);

      if (!result.ready) {
        // 아직 부족 — 재시도 (최대 job attempts로 제한)
        log.info({ missionId, reason: result.reason }, 'L2 not ready, will retry');
        throw new Error(`L2 not ready: ${result.reason}`);
      }

      // L2 결과 처리
      await engine.processL2Result(requestId, result.l2Result!);

      // L3로 에스컬레이트된 경우 L3 큐에 추가
      const updated = await prisma.verificationRequest.findUnique({
        where: { id: requestId },
      });
      if (updated?.status === 'L3_REVIEW') {
        await l3Queue.add('l3-check', { requestId }, { attempts: 1 });
        log.info({ requestId }, 'Enqueued L3 expert review');
      }
    } catch (error) {
      log.error({ requestId, jobId: job.id, error }, 'L2 job failed');
      throw error;
    }
  },
  {
    connection: redisConnection,
    concurrency: 2,
    removeOnComplete: { count: 500 },
    removeOnFail: { count: 2000 },
  },
);

// --- L3 Worker ---
// L3는 전문가 리뷰를 폴링하여 충분한 리뷰가 모이면 완료 처리

const l3Worker = new Worker(
  L3_QUEUE,
  async (job) => {
    const { requestId } = job.data as { requestId: string };
    log.info({ requestId, jobId: job.id }, 'Checking L3 expert reviews');

    const reviews = await prisma.expertReview.findMany({
      where: { requestId },
      orderBy: { submittedAt: 'asc' },
    });

    if (reviews.length < 3) {
      log.info({ requestId, reviewCount: reviews.length }, 'Waiting for more expert reviews');
      // 리뷰 부족 — 나중에 다시 확인 (API의 review submit에서도 트리거 가능)
      // 여기서는 재스케줄
      await l3Queue.add('l3-check', { requestId }, {
        delay: 60000, // 1분 후 재확인
        attempts: 1,
      });
      return;
    }

    // 충분한 리뷰 수집 — L3 결과 처리
    const { Verdict } = await import('../types/index.js');
    const l3Result = l3Verifier.aggregateReviews(reviews.map((r: { reviewerAddress: string; verdict: string; reasoning: string; confidence: number }) => ({
      reviewerAddress: r.reviewerAddress,
      verdict: r.verdict as unknown as typeof Verdict[keyof typeof Verdict],
      reasoning: r.reasoning,
      confidence: r.confidence,
    })));

    await engine.processL3Result(requestId, l3Result);
    log.info({ requestId, approved: l3Result.approved }, 'L3 verification complete');
  },
  {
    connection: redisConnection,
    concurrency: 1,
    removeOnComplete: { count: 500 },
    removeOnFail: { count: 1000 },
  },
);

// --- Event handlers ---

for (const [name, w] of Object.entries({ l1: l1Worker, l2: l2Worker, l3: l3Worker })) {
  w.on('completed', (job) => log.info({ worker: name, jobId: job.id }, 'Job completed'));
  w.on('failed', (job, error) => log.error({ worker: name, jobId: job?.id, error: error.message }, 'Job failed'));
  w.on('error', (error) => log.error({ worker: name, error }, 'Worker error'));
}

log.info('All verification workers started (L1, L2, L3)');

// Graceful shutdown
const shutdown = async () => {
  log.info('Shutting down workers...');
  await Promise.all([l1Worker.close(), l2Worker.close(), l3Worker.close()]);
  await prisma.$disconnect();
  process.exit(0);
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
