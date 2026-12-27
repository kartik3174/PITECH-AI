import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import { createRateLimiter } from '../server/rateLimit';

function mockReqRes(uid?: string, ip = '127.0.0.1') {
  const req = {
    ip,
    authUser: uid ? { uid, email: 'u@example.com', emailVerified: true, name: 'U' } : undefined,
  } as unknown as Request;
  const headers: Record<string, string> = {};
  const res = {
    statusCode: 200,
    body: null as unknown,
    setHeader(k: string, v: string) {
      headers[k] = v;
    },
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      res.body = payload;
      return res;
    },
  } as unknown as Response & { statusCode: number; body: unknown };
  const next = vi.fn() as unknown as NextFunction;
  return { req, res, next, headers };
}

describe('Distributed Rate Limiter', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    process.env.NODE_ENV = 'test';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('allows requests under limit and returns 429 with Retry-After when exceeded in dev', async () => {
    const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 2, keyPrefix: 'test-dev' });
    const r1 = mockReqRes('user-1');
    await limiter(r1.req, r1.res, r1.next);
    expect(r1.next).toHaveBeenCalledTimes(1);

    const r2 = mockReqRes('user-1');
    await limiter(r2.req, r2.res, r2.next);
    expect(r2.next).toHaveBeenCalledTimes(1);

    const r3 = mockReqRes('user-1');
    await limiter(r3.req, r3.res, r3.next);
    expect(r3.next).not.toHaveBeenCalled();
    expect(r3.res.statusCode).toBe(429);
    expect(r3.headers['Retry-After']).toBeDefined();
  });

  it('fails closed with 503 in production when Upstash Redis is not configured', async () => {
    process.env.NODE_ENV = 'production';
    const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 2, keyPrefix: 'test-prod' });
    const r1 = mockReqRes('user-2');
    await limiter(r1.req, r1.res, r1.next);
    expect(r1.next).not.toHaveBeenCalled();
    expect(r1.res.statusCode).toBe(503);
  });
});
