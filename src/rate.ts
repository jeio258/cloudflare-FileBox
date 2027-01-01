import { consumeRate } from './db';
import { HttpError, RATE_LIMITS, RATE_WINDOW_MS, getClientIp, type RateKind } from './utils';

export async function allowRate(db: D1Database, kind: RateKind, ip: string): Promise<boolean> {
  const rule = RATE_LIMITS[kind];
  return consumeRate(db, rule.bucket, ip, rule.max, RATE_WINDOW_MS);
}

export async function enforceRate(db: D1Database, kind: RateKind, ip: string): Promise<void> {
  if (!(await allowRate(db, kind, ip))) throw new HttpError(429, RATE_LIMITS[kind].message);
}

export async function enforceRateForRequest(
  db: D1Database,
  kind: RateKind,
  headers: Headers,
): Promise<void> {
  await enforceRate(db, kind, getClientIp(headers) || 'unknown');
}
