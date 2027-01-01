import type { Env } from './types';
import {
  claimUploadForCleanup,
  cleanupExpiredRateLimits,
  deleteFileRowsByCodes,
  deleteUploadSession,
  ensureSchema,
  listExpiredFiles,
  listUploadCleanupCandidates,
} from './db';
import { fileKey, thumbKey } from './utils';
import { storageFor } from './storage';

export interface MaintenanceReport {
  expiredFiles: number;
  expiredUploads: number;
  errors: string[];
}

export async function runMaintenance(env: Env): Promise<MaintenanceReport> {
  await ensureSchema(env.DB);
  const errors: string[] = [];
  let expiredFiles = 0;
  let expiredUploads = 0;

  for (;;) {
    const files = await listExpiredFiles(env.DB, 100);
    if (!files.length) break;
    const byStore = new Map<string, { fileKeys: string[]; codes: string[] }>();
    for (const f of files) {
      const bucket = byStore.get(f.storage) ?? { fileKeys: [], codes: [] };
      if (!f.isText) bucket.fileKeys.push(fileKey(f.code));
      if (f.hasThumb) bucket.fileKeys.push(thumbKey(f.code));
      bucket.codes.push(f.code);
      byStore.set(f.storage, bucket);
    }
    let progressed = 0;
    for (const [kind, bucket] of byStore) {
      try {
        if (bucket.fileKeys.length) await storageFor(env, kind === 'oss' ? 'oss' : 'r2').delete(bucket.fileKeys);
        await deleteFileRowsByCodes(env.DB, bucket.codes);
        expiredFiles += bucket.codes.length;
        progressed += bucket.codes.length;
      } catch (e) {
        errors.push(`expired:${String(e)}`);
      }
    }
    if (!progressed) break;
  }

  for (;;) {
    const uploads = await listUploadCleanupCandidates(env.DB, 50);
    if (!uploads.length) break;
    let progressed = 0;
    for (const candidate of uploads) {
      const session = await claimUploadForCleanup(env.DB, candidate.id, Date.now()).catch(() => null);
      if (!session) continue;
      try {
        const store = storageFor(env, session.storage);
        const key = fileKey(session.code);
        if (session.remoteUploadId) await store.abortMultipart(key, session.remoteUploadId).catch(() => {});
        else await store.delete([key]).catch(() => {});
        await deleteUploadSession(env.DB, session.id);
        expiredUploads += 1;
        progressed += 1;
      } catch (e) {
        errors.push(`upload:${String(e)}`);
      }
    }
    if (!progressed) break;
  }

  await cleanupExpiredRateLimits(env.DB).catch((e) => errors.push(`rate:${String(e)}`));
  return { expiredFiles, expiredUploads, errors };
}
