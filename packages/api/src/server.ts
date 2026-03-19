import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import pino from 'pino';
import cors from 'cors';

import { apiKeyAuth } from './middleware/auth.js';
import { apiRateLimit } from './middleware/rateLimit.js';
import { verificationRouter } from './routes/verification.js';
import { adminRouter } from './routes/admin.js';
import { missionsRouter } from './routes/missions.js';

const PORT = parseInt(process.env['API_PORT'] ?? '3000', 10);

const logger = pino({
  name: 'proova-api',
  level: process.env['LOG_LEVEL'] ?? 'info',
});

const app = express();

// --- Middleware ---
app.use(helmet());
app.use(cors({
  origin: process.env['CORS_ORIGIN']?.split(',') ?? ['http://localhost:5173', 'http://localhost:5174'],
  credentials: true,
}));
app.use(express.json({ limit: '10mb' }));
app.use((pinoHttp as unknown as typeof pinoHttp.default)({ logger }));
app.use(apiRateLimit);

// --- Health Check ---
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// --- API Routes (authenticated) ---
app.use('/api/v1/verify', apiKeyAuth, verificationRouter);
app.use('/api/v1/admin', apiKeyAuth, adminRouter);
app.use('/api/v1/missions', apiKeyAuth, missionsRouter);

// --- Error Handler ---
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logger.error({ err }, 'Unhandled error');
  res.status(500).json({
    error: 'Internal Server Error',
    message: process.env['NODE_ENV'] === 'production' ? 'Something went wrong' : err.message,
  });
});

// --- Start ---
app.listen(PORT, () => {
  logger.info({ port: PORT }, 'Proova API server started');
});

export { app };
