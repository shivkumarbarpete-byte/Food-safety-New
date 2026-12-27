/**
 * rateLimitMiddleware.js
 * ----------------------
 * Lightweight in-memory rate limiter (zero external dependencies) to protect
 * auth, audit, and ML endpoints from abuse.
 */

function createRateLimiter({ windowMs = 60 * 1000, maxRequests = 120 } = {}) {
  const hits = new Map();

  return (req, res, next) => {
    const key = req.ip || req.headers['x-forwarded-for'] || 'unknown';
    const now = Date.now();
    const record = hits.get(key);

    if (!record || now > record.resetAt) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    record.count += 1;
    if (record.count > maxRequests) {
      return res.status(429).json({
        success: false,
        message: 'Too many requests. Please slow down and try again shortly.',
      });
    }
    return next();
  };
}

module.exports = { createRateLimiter };
