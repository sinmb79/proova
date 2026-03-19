import type { Request, Response, NextFunction } from 'express';

const API_KEY = process.env['API_KEY'];

/**
 * API Key 인증 미들웨어
 * Header: x-api-key
 *
 * SECURITY: API_KEY 환경변수가 미설정이면 모든 요청 거부
 */
export function apiKeyAuth(req: Request, res: Response, next: NextFunction): void {
  if (!API_KEY) {
    res.status(503).json({
      error: 'Service Unavailable',
      message: 'API key not configured on server',
    });
    return;
  }

  const key = req.headers['x-api-key'];

  if (!key || key !== API_KEY) {
    res.status(401).json({
      error: 'Unauthorized',
      message: 'Invalid or missing API key',
    });
    return;
  }

  next();
}
