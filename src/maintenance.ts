import type { Env } from './types';
import {
  SCHEMA_VERSION,
  cleanupOrphanChunkParts,
  cleanupRateLimits,
  cleanupUsedCodes,
  getSchemaVersion,
  initDB,
} from './db';
import { cleanupOrphanObjects, purgeExpiredFiles } from './files';
import { cleanupOrphanSessions, cleanupStaleChunks } from './upload';
import { RATE_WINDOW_MS } from './utils';

export interface MaintenanceReport {
  expiredFiles: number;
  r2Scanned: number;
  r2Removed: number;
  rateLimits: number;
  staleChunks: number;
  orphanSessions: number;
  orphanChunkParts: number;
  orphanCodes: number;
  errors: string[];
}

const step = async <T>(errors: string[], name: string, fn: () => Promise<T>, fallback: T): Promise<T> => {
  try {
    return await fn();
  } catch (e) {
    errors.push(`${name}: ${String(e)}`);
    return fallback;
  }
};

export async function runMaintenance(env: Env): Promise<MaintenanceReport> {
  const errors: string[] = [];

  if ((await getSchemaVersion(env.DB)) !== SCHEMA_VERSION) await initDB(env.DB);

  const expiredFiles = await step(errors, 'expired', () => purgeExpiredFiles(env), 0);

  const orphans = await step(errors, 'orphans', () => cleanupOrphanObjects(env), { scanned: 0, removed: 0 });
  const rateLimits = await step(errors, 'rateLimits', () => cleanupRateLimits(env.DB, RATE_WINDOW_MS), 0);
  const staleChunks = await step(errors, 'staleChunks', () => cleanupStaleChunks(env), 0);
  const orphanSessions = await step(errors, 'orphanSessions', () => cleanupOrphanSessions(env), 0);
  const orphanChunkParts = await step(errors, 'orphanChunkParts', () => cleanupOrphanChunkParts(env.DB), 0);
  const orphanCodes = await step(errors, 'orphanCodes', () => cleanupUsedCodes(env.DB), 0);

  return {
    expiredFiles,
    r2Scanned: orphans.scanned,
    r2Removed: orphans.removed,
    rateLimits,
    staleChunks,
    orphanSessions,
    orphanChunkParts,
    orphanCodes,
    errors,
  };
}
