import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';

const router = Router();
const prisma = new PrismaClient();

// --- POST /api/v1/admin/manual-verdict ---
// Phase 1: L3 전문가 패널 대신 admin이 수동 판정

const manualVerdictSchema = z.object({
  requestId: z.string().min(1),
  verdict: z.enum(['VERIFIED', 'PROGRESS', 'INCONCLUSIVE', 'REJECTED']),
  reason: z.string().min(1),
});

router.post('/manual-verdict', async (req, res) => {
  try {
    const body = manualVerdictSchema.parse(req.body);

    const request = await prisma.verificationRequest.findUnique({
      where: { id: body.requestId },
    });

    if (!request) {
      res.status(404).json({ error: 'Not Found' });
      return;
    }

    if (request.status === 'COMPLETED') {
      res.status(409).json({ error: 'Already completed' });
      return;
    }

    const updated = await prisma.verificationRequest.update({
      where: { id: body.requestId },
      data: {
        status: 'COMPLETED',
        verdict: body.verdict,
        verdictReason: `[ADMIN] ${body.reason}`,
        completedAt: new Date(),
      },
    });

    res.json({
      requestId: updated.id,
      verdict: updated.verdict,
      verdictReason: updated.verdictReason,
      status: updated.status,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation Error', details: error.errors });
      return;
    }
    throw error;
  }
});

// --- GET /api/v1/admin/requests ---
// 검증 요청 목록 (필터링)

router.get('/requests', async (req, res) => {
  const { status, category, limit = '50', offset = '0' } = req.query;

  const where: Record<string, unknown> = {};
  if (status) where['status'] = status;
  if (category) where['category'] = category;

  const requests = await prisma.verificationRequest.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: Math.min(parseInt(limit as string, 10), 100),
    skip: parseInt(offset as string, 10),
    select: {
      id: true,
      missionId: true,
      submissionId: true,
      category: true,
      status: true,
      currentLayer: true,
      verdict: true,
      createdAt: true,
      completedAt: true,
    },
  });

  const total = await prisma.verificationRequest.count({ where });

  res.json({ requests, total });
});

// --- GET /api/v1/admin/stats ---

router.get('/stats', async (req, res) => {
  const [total, byStatus, byCategory, byVerdict] = await Promise.all([
    prisma.verificationRequest.count(),
    prisma.verificationRequest.groupBy({ by: ['status'], _count: true }),
    prisma.verificationRequest.groupBy({ by: ['category'], _count: true }),
    prisma.verificationRequest.groupBy({
      by: ['verdict'],
      _count: true,
      where: { verdict: { not: null } },
    }),
  ]);

  res.json({
    total,
    byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])),
    byCategory: Object.fromEntries(byCategory.map((c) => [c.category, c._count])),
    byVerdict: Object.fromEntries(byVerdict.map((v) => [v.verdict, v._count])),
  });
});

// --- GET /api/v1/admin/reviews/pending ---
// L3 대기 중인 리뷰 목록 (reviewer portal이 사용)

router.get('/reviews/pending', async (_req, res) => {
  const requests = await prisma.verificationRequest.findMany({
    where: { status: 'L3_REVIEW' },
    orderBy: { createdAt: 'asc' },
    include: {
      layerResults: { orderBy: { layer: 'asc' } },
    },
  });

  const items = requests.map((r) => ({
    id: r.id,
    requestId: r.id,
    missionId: r.missionId,
    submissionId: r.submissionId,
    category: r.category,
    status: r.status,
    reportHash: r.reportHash,
    currentLayer: r.currentLayer,
    l1Result: r.layerResults.find((lr) => lr.layer === 1)?.result ?? null,
    l2Result: r.layerResults.find((lr) => lr.layer === 2)?.result ?? null,
    createdAt: r.createdAt.toISOString(),
  }));

  res.json(items);
});

// --- GET /api/v1/admin/reviews/:requestId ---
// 리뷰 대상 상세 조회

router.get('/reviews/:requestId', async (req, res) => {
  const request = await prisma.verificationRequest.findUnique({
    where: { id: req.params['requestId'] },
    include: {
      layerResults: { orderBy: { layer: 'asc' } },
      expertReviews: { orderBy: { submittedAt: 'asc' } },
    },
  });

  if (!request) {
    res.status(404).json({ error: 'Not Found' });
    return;
  }

  res.json({
    id: request.id,
    requestId: request.id,
    missionId: request.missionId,
    submissionId: request.submissionId,
    category: request.category,
    status: request.status,
    reportHash: request.reportHash,
    currentLayer: request.currentLayer,
    l1Result: request.layerResults.find((lr) => lr.layer === 1)?.result ?? null,
    l2Result: request.layerResults.find((lr) => lr.layer === 2)?.result ?? null,
    createdAt: request.createdAt.toISOString(),
    expertReviews: request.expertReviews.map((er) => ({
      verdict: er.verdict,
      reasoning: er.reasoning,
      confidence: er.confidence,
      submittedAt: er.submittedAt.toISOString(),
    })),
  });
});

// --- POST /api/v1/admin/reviews/:requestId/submit ---
// 전문가 리뷰 제출 (reviewer portal)

const reviewSubmitSchema = z.object({
  verdict: z.enum(['VERIFIED', 'PROGRESS', 'INCONCLUSIVE', 'REJECTED']),
  reasoning: z.string().min(20),
  confidence: z.number().min(1).max(10),
});

router.post('/reviews/:requestId/submit', async (req, res) => {
  try {
    const requestId = req.params['requestId']!;
    const body = reviewSubmitSchema.parse(req.body);

    const request = await prisma.verificationRequest.findUnique({
      where: { id: requestId },
    });

    if (!request) {
      res.status(404).json({ error: 'Not Found' });
      return;
    }

    if (request.status !== 'L3_REVIEW') {
      res.status(409).json({ error: 'Request is not in L3_REVIEW status' });
      return;
    }

    // 리뷰 저장 (reviewer address는 Phase2에서 JWT에서 추출)
    const review = await prisma.expertReview.create({
      data: {
        requestId,
        reviewerAddress: req.headers['x-reviewer-address'] as string ?? 'anonymous',
        verdict: body.verdict,
        reasoning: body.reasoning,
        confidence: body.confidence,
      },
    });

    // 리뷰 수가 3개 이상이면 L3 완료 처리 트리거
    const reviewCount = await prisma.expertReview.count({ where: { requestId } });

    res.json({
      ok: true,
      reviewId: review.id,
      totalReviews: reviewCount,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation Error', details: error.errors });
      return;
    }
    throw error;
  }
});

export { router as adminRouter };
