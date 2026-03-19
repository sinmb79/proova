import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { Queue } from 'bullmq';
import { z } from 'zod';
import { verifyRateLimit } from '../middleware/rateLimit.js';

const router = Router();
const prisma = new PrismaClient();

const REDIS_URL = process.env['REDIS_URL'] ?? 'redis://localhost:6379';
const verificationQueue = new Queue('verification', { connection: { url: REDIS_URL } });

// --- Request Validation ---

const createVerificationSchema = z.object({
  missionId: z.string().min(1),
  submissionId: z.string().min(1),
  category: z.enum(['MATH', 'RESEARCH', 'COLD_CASE']),
  reportHash: z.string().min(1),
  proofData: z.record(z.unknown()).optional(),
});

// --- POST /api/v1/verify ---

router.post('/', verifyRateLimit, async (req, res) => {
  try {
    const body = createVerificationSchema.parse(req.body);

    const request = await prisma.verificationRequest.create({
      data: {
        missionId: body.missionId,
        submissionId: body.submissionId,
        category: body.category,
        reportHash: body.reportHash,
        proofData: body.proofData ? JSON.parse(JSON.stringify(body.proofData)) : undefined,
      },
    });

    // BullMQ에 검증 작업 추가
    await verificationQueue.add('verify', { requestId: request.id }, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
    });

    res.status(201).json({
      requestId: request.id,
      status: request.status,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({
        error: 'Validation Error',
        details: error.errors,
      });
      return;
    }
    throw error;
  }
});

// --- GET /api/v1/verify/:requestId ---

router.get('/:requestId', async (req, res) => {
  const request = await prisma.verificationRequest.findUnique({
    where: { id: req.params['requestId'] },
  });

  if (!request) {
    res.status(404).json({ error: 'Not Found' });
    return;
  }

  res.json({
    requestId: request.id,
    status: request.status,
    currentLayer: request.currentLayer,
    verdict: request.verdict,
    verdictReason: request.verdictReason,
    createdAt: request.createdAt.toISOString(),
    completedAt: request.completedAt?.toISOString(),
  });
});

// --- GET /api/v1/verify/:requestId/details ---

router.get('/:requestId/details', async (req, res) => {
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
    requestId: request.id,
    status: request.status,
    category: request.category,
    currentLayer: request.currentLayer,
    verdict: request.verdict,
    verdictReason: request.verdictReason,
    layerResults: request.layerResults.map((lr) => ({
      layer: lr.layer,
      result: lr.result,
      passed: lr.passed,
      processedAt: lr.processedAt.toISOString(),
    })),
    expertReviews: request.expertReviews.map((er) => ({
      verdict: er.verdict,
      reasoning: er.reasoning,
      confidence: er.confidence,
      submittedAt: er.submittedAt.toISOString(),
    })),
  });
});

export { router as verificationRouter };
