import type { NextFunction, Request, Response } from 'express';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

export interface RateLimitOptions {
  windowMs: number;
  max?: number;
  maxRequests?: number;
  keyPrefix: string;
}

const localStore = new Map<string, { count: number; resetAt: number }>();

function getRedisClient(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return new Redis({ url, token });
}

export function createRateLimiter(options: RateLimitOptions) {
  const redis = getRedisClient();
  const windowSeconds = Math.max(1, Math.ceil(options.windowMs / 1000));
  const max = options.maxRequests ?? options.max ?? 60;
  const upstashLimiter = redis
    ? new Ratelimit({
        redis,
        limiter: Ratelimit.slidingWindow(max, `${windowSeconds} s`),
        prefix: `pitech:${options.keyPrefix}`,
      })
    : null;

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const identity = req.authUser?.uid ? `uid:${req.authUser.uid}` : `ip:${req.ip || 'unknown'}`;
    const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

    if (!upstashLimiter) {
      if (isProd) {
        res.status(503).json({
          error: 'Distributed rate limiter is not configured.',
          code: 'RATE_LIMITER_UNAVAILABLE',
        });
        return;
      }

      // Local development fallback only
      const now = Date.now();
      const key = `${options.keyPrefix}:${identity}`;
      const existing = localStore.get(key);
      if (!existing || existing.resetAt <= now) {
        localStore.set(key, { count: 1, resetAt: now + options.windowMs });
        next();
        return;
      }
      if (existing.count >= max) {
        const retryAfter = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
        res.setHeader('Retry-After', String(retryAfter));
        res.status(429).json({
          error: 'Too many requests. Please slow down and try again shortly.',
          code: 'RATE_LIMITED',
          retryAfter,
        });
        return;
      }
      existing.count += 1;
      next();
      return;
    }

    try {
      const result = await upstashLimiter.limit(identity);
      if (!result.success) {
        const retryAfter = Math.max(1, Math.ceil((result.reset - Date.now()) / 1000));
        res.setHeader('Retry-After', String(retryAfter));
        res.status(429).json({
          error: 'Too many requests. Please slow down and try again shortly.',
          code: 'RATE_LIMITED',
          retryAfter,
        });
        return;
      }
      next();
    } catch {
      if (isProd) {
        res.status(503).json({
          error: 'Rate-limiting service unavailable.',
          code: 'RATE_LIMITER_ERROR',
        });
        return;
      }
      next();
    }
  };
}
