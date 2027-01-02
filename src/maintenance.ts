import type { Env, StorageKind } from './types';
import {
  claimUploadForCleanup,
  cleanupExpiredRateLimits,
  deleteFileRowsByCodes,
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
  const errors: string[] = [];
  let expiredFiles = 0;
  let expiredUploads = 0;

  for (;;) {
    const files = await listExpiredFiles(env.DB, 100);
    if (!files.length) break;
    const groups = new Map<StorageKind, { keys: string[]; codes: string[] }>();
    for (const file of files) {
      const group = groups.get(file.storage) ?? { keys: [], codes: [] };
      if (!file.isText) group.keys.push(fileKey(file.code));
      if (file.hasThumb) group.keys.push(thumbKey(file.code));
      group.codes.push(file.code);
      groups.set(file.storage, group);
    }
    let progressed = 0;
    for (const [kind, group] of groups) {
      try {
        const storage = storageFor(env, kind);
        if (storage && group.keys.length) await storage.delete(group.keys);
        await deleteFileRowsByCodes(env.DB, group.codes);
        expiredFiles += group.codes.length;
        progressed += group.codes.length;
      } catch (e) {
        errors.push(`expired:${String(e)}`);
      }
    }
    if (!progressed) break;
  }

  for (;;) {
    const candidates = await listUploadCleanupCandidates(env.DB, 50);
    if (!candidates.length) break;
    let progressed = 0;
    for (const candidate of candidates) {
      const session = await claimUploadForCleanup(env.DB, candidate.id, Date.now()).catch(() => null);
      if (!session) continue;
      progressed += 1;
      expiredUploads += 1;
      const storage = storageFor(env, session.storage);
      if (!storage) continue;
      try {
        const key = fileKey(session.code);
        if (session.remoteUploadId) await storage.abortMultipart(key, session.remoteUploadId).catch(() => {});
        else await storage.delete([key]).catch(() => {});
      } catch (e) {
        errors.push(`upload:${String(e)}`);
      }
    }
    if (!progressed) break;
  }

  await cleanupExpiredRateLimits(env.DB).catch((e) => errors.push(`rate:${String(e)}`));
  return { expiredFiles, expiredUploads, errors };
}
