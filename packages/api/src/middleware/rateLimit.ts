import rateLimit from 'express-rate-limit';

export const apiRateLimit = rateLimit({
  windowMs: 60 * 1000, // 1분
  max: 100,
  message: {
    error: 'Too Many Requests',
    message: 'Rate limit exceeded. Please try again later.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});

export const verifyRateLimit = rateLimit({
  windowMs: 60 * 1000,
  max: 20, // 검증 요청은 분당 20개로 제한
  message: {
    error: 'Too Many Requests',
    message: 'Verification rate limit exceeded.',
  },
  standardHeaders: true,
  legacyHeaders: false,
});
