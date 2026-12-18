const { Ratelimit } = require('@upstash/ratelimit');
const { redis } = require('./redis');

// 10 auth attempts per 10 minutes per IP+identifier.
const authLimiter = redis ? new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(10, '10 m'),
  prefix: 'ludo:ratelimit:auth'
}) : null;

async function checkAuthLimit(identifier) {
  if (!authLimiter) return { success: true };
  const result = await authLimiter.limit(String(identifier || 'unknown'));
  if (result.pending) await result.pending.catch(() => {});
  return result;
}

module.exports = { authLimiter, checkAuthLimit };
