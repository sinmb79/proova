import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';

// Mock PrismaClient + Prisma namespace
vi.mock('@prisma/client', () => {
  const mockPrisma = {
    verificationRequest: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
  };
  return {
    PrismaClient: vi.fn(() => mockPrisma),
    Prisma: {
      InputJsonValue: {},
      JsonNull: 'DbNull',
    },
  };
});

// Mock BullMQ
vi.mock('bullmq', () => ({
  Queue: vi.fn(() => ({
    add: vi.fn().mockResolvedValue({ id: 'job-1' }),
  })),
}));

import { PrismaClient } from '@prisma/client';

// Import after mocks
const { verificationRouter } = await import('../verification.js');

function createApp() {
  const app = express();
  app.use(express.json());
  app.use('/verify', verificationRouter);
  return app;
}

describe('POST /verify', () => {
  let app: express.Express;
  let prisma: InstanceType<typeof PrismaClient>;

  beforeEach(() => {
    app = createApp();
    prisma = new PrismaClient();
    vi.clearAllMocks();
  });

  it('creates verification request with valid body', async () => {
    const mockRequest = {
      id: 'req-1',
      missionId: 'mission-1',
      submissionId: 'sub-1',
      category: 'MATH',
      status: 'PENDING',
      currentLayer: 0,
      reportHash: 'QmTest123',
      proofData: null,
      verdict: null,
      verdictReason: null,
      feeAmount: null,
      onchainTxHash: null,
      createdAt: new Date(),
      completedAt: null,
    };

    (prisma.verificationRequest.create as ReturnType<typeof vi.fn>).mockResolvedValue(mockRequest);

    const res = await request(app)
      .post('/verify')
      .send({
        missionId: 'mission-1',
        submissionId: 'sub-1',
        category: 'MATH',
        reportHash: 'QmTest123',
      });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('requestId', 'req-1');
    expect(res.body).toHaveProperty('status', 'PENDING');
  });

  it('rejects invalid category', async () => {
    const res = await request(app)
      .post('/verify')
      .send({
        missionId: 'mission-1',
        submissionId: 'sub-1',
        category: 'INVALID',
        reportHash: 'QmTest',
      });

    expect(res.status).toBe(400);
  });

  it('rejects missing required fields', async () => {
    const res = await request(app)
      .post('/verify')
      .send({ missionId: 'mission-1' });

    expect(res.status).toBe(400);
  });
});

describe('GET /verify/:requestId', () => {
  let app: express.Express;
  let prisma: InstanceType<typeof PrismaClient>;

  beforeEach(() => {
    app = createApp();
    prisma = new PrismaClient();
    vi.clearAllMocks();
  });

  it('returns verification status', async () => {
    const mockReq = {
      id: 'req-1',
      status: 'L1_PROCESSING',
      currentLayer: 1,
      verdict: null,
      verdictReason: null,
      createdAt: new Date('2024-01-01'),
      completedAt: null,
    };

    (prisma.verificationRequest.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(mockReq);

    const res = await request(app).get('/verify/req-1');

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('status', 'L1_PROCESSING');
    expect(res.body).toHaveProperty('currentLayer', 1);
  });

  it('returns 404 for unknown request', async () => {
    (prisma.verificationRequest.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);

    const res = await request(app).get('/verify/unknown-id');

    expect(res.status).toBe(404);
  });
});
