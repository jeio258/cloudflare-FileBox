import type { Context } from 'hono';
import type { Env } from './types';
import { checkRateLimit } from './db';
import { HttpError, RATE_LIMITS, RATE_WINDOW_MS, getClientIp, type RateKind } from './utils';

type Ctx = Context<{ Bindings: Env }>;

export async function allowRate(db: D1Database, kind: RateKind, ip: string): Promise<boolean> {
  const rule = RATE_LIMITS[kind];
  return checkRateLimit(db, rule.bucket, ip, rule.max, RATE_WINDOW_MS);
}

export async function enforceRate(db: D1Database, kind: RateKind, ip: string): Promise<void> {
  if (!(await allowRate(db, kind, ip))) throw new HttpError(429, RATE_LIMITS[kind].message);
}

export async function enforceRateFor(c: Ctx, kind: RateKind): Promise<void> {
  await enforceRate(c.env.DB, kind, getClientIp(c.req.raw.headers) || 'unknown');
}
