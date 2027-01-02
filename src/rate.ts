import type { SqlDatabase } from './types';
import { consumeRate } from './db';
import { HttpError, RATE_LIMITS, RATE_WINDOW_MS, type RateKind } from './utils';

export async function allowRate(db: SqlDatabase, kind: RateKind, ip: string): Promise<boolean> {
  const rule = RATE_LIMITS[kind];
  return consumeRate(db, rule.bucket, ip, rule.max, RATE_WINDOW_MS);
}

export async function enforceRate(db: SqlDatabase, kind: RateKind, ip: string): Promise<void> {
  if (!(await allowRate(db, kind, ip))) throw new HttpError(429, RATE_LIMITS[kind].message);
}
