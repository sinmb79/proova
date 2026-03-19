import { Router } from 'express';
import { PrismaClient } from '@prisma/client';

const router = Router();
const prisma = new PrismaClient();

// --- GET /api/v1/missions/:missionId/verifications ---
// 특정 미션의 모든 검증 요청 조회

router.get('/:missionId/verifications', async (req, res) => {
  const { missionId } = req.params;

  const verifications = await prisma.verificationRequest.findMany({
    where: { missionId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      submissionId: true,
      category: true,
      status: true,
      currentLayer: true,
      verdict: true,
      verdictReason: true,
      createdAt: true,
      completedAt: true,
    },
  });

  res.json({ missionId, verifications });
});

export { router as missionsRouter };
