import rateLimit from 'express-rate-limit';

// Skip rate limiting if not in production and RATE_LIMIT_ENABLED is set to false
const limiterOff = () =>
  process.env.NODE_ENV !== 'production' && process.env.RATE_LIMIT_ENABLED === 'false';

let apiMax = 1000;
const parsed = parseInt(process.env.RATE_LIMIT_MAX, 10);
if (!isNaN(parsed) && parsed > 0) {
  apiMax = parsed;
}

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: apiMax,
  skip: limiterOff,
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skip: limiterOff,
});
