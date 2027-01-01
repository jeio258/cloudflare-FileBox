import type { Env, UploadPlan, UploadResult, UploadSession, RuntimeConfig } from './types';
import {
  CHUNK_SIZE,
  MAX_TEXT_BYTES,
  MAX_THUMB_BYTES,
  MESSAGES,
  UPLOAD_SESSION_TTL_MS,
  HttpError,
  fileKey,
  generateCode,
  getClientIp,
  isValidCode,
  normalizeMimeType,
  resolveExpire,
  sanitizeFilename,
  summarize,
  thumbKey,
  tooLarge,
} from './utils';
import { readRequestBytes } from './body';
import { getConfig } from './config';
import {
  codeInUse,
  completeUploadToFile,
  createUploadSession,
  deleteUploadSession,
  getActiveFileByCode,
  getStorageUsed,
  getUploadSession,
  insertTextFile,
  listUploadParts,
  markHasThumb,
  saveUploadPart,
} from './db';
import { assertUploadAllowed } from './auth';
import { assertTurnstile } from './turnstile';
import { enforceRate } from './rate';
import { primaryStorageKind, storageFor } from './storage';

function jsonBody(request: Request): Promise<Record<string, unknown>> {
  return readRequestBytes(request, 64 * 1024, (max) => MESSAGES.bodyTooLarge(Math.floor(max / 1024)))
    .then((bytes) => {
      try {
        const parsed = JSON.parse(new TextDecoder().decode(bytes));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
      } catch {
      }
      throw new HttpError(422, MESSAGES.bodyRequired);
    });
}

async function checkQuota(env: Env, config: RuntimeConfig, bytes: number): Promise<void> {
  if (config.maxTotalStorage <= 0) return;
  const used = await getStorageUsed(env.DB);
  if (used + bytes > config.maxTotalStorage) {
    throw new HttpError(507, MESSAGES.quotaExceeded(Math.ceil(used / 1048576), Math.ceil(config.maxTotalStorage / 1048576)));
  }
}

async function allocateCode(env: Env, requested: string): Promise<string> {
  if (requested) {
    if (!isValidCode(requested)) throw new HttpError(422, MESSAGES.codeFormat);
    if (await codeInUse(env.DB, requested)) throw new HttpError(409, MESSAGES.codeTaken);
    return requested;
  }
  for (let i = 0; i < 30; i++) {
    const code = generateCode();
    if (!(await codeInUse(env.DB, code))) return code;
  }
  throw new HttpError(500, MESSAGES.codeGenerateFailed);
}

export async function planUpload(env: Env, request: Request): Promise<UploadPlan> {
  const config = await getConfig(env);
  await assertUploadAllowed(env, config, request);
  const body = await jsonBody(request);
  await assertTurnstile(env, config.turnstileEnabled, request, typeof body.turnstile === 'string' ? body.turnstile : undefined);
  await enforceRate(env.DB, 'upload', getClientIp(request.headers) || 'unknown');

  const size = Number(body.size);
  if (!Number.isSafeInteger(size) || size <= 0) throw new HttpError(422, MESSAGES.invalidFileSize);
  if (size > config.maxSize) throw tooLarge(config.maxSize);
  await checkQuota(env, config, size);

  const filename = sanitizeFilename(typeof body.name === 'string' ? body.name : typeof body.filename === 'string' ? body.filename : undefined);
  const mimeType = normalizeMimeType(typeof body.mime === 'string' ? body.mime : typeof body.type === 'string' ? body.type : undefined);
  const expire = resolveExpire(body, config);
  const requested = typeof body.code === 'string' ? body.code.trim() : '';
  const ip = getClientIp(request.headers);
  const kind = primaryStorageKind(env);
  const store = storageFor(env, kind);
  const partSize = CHUNK_SIZE;
  const totalParts = Math.max(1, Math.ceil(size / partSize));
  const now = Date.now();

  let lastError: unknown = null;
  for (let attempt = 0; attempt < (requested ? 1 : 5); attempt++) {
    const code = await allocateCode(env, requested);
    const key = fileKey(code);
    const uploadId = crypto.randomUUID();
    let remoteUploadId = '';
    let mode: 'single' | 'multipart' = 'single';
    let uploadUrl: string | undefined;
    let parts: { partNumber: number; url: string }[] | undefined;
    try {
      if (kind === 'oss') {
        if (size <= CHUNK_SIZE) {
          mode = 'single';
          uploadUrl = (await store.presignPut(key, 3600)) ?? undefined;
          if (!uploadUrl) throw new HttpError(500, MESSAGES.operationFailed);
        } else {
          mode = 'multipart';
          remoteUploadId = await store.initMultipart(key, mimeType);
          parts = [];
          for (let i = 1; i <= totalParts; i++) {
            const url = await store.presignPart(key, remoteUploadId, i, 3600);
            if (!url) throw new HttpError(500, MESSAGES.operationFailed);
            parts.push({ partNumber: i, url });
          }
        }
      } else {
        mode = 'multipart';
        remoteUploadId = await store.initMultipart(key, mimeType);
      }
      const session: UploadSession = {
        id: uploadId,
        code,
        filename,
        size,
        mimeType,
        expireAt: expire.expireAt,
        maxDownloads: expire.maxDownloads,
        createdAt: now,
        expiresAt: now + UPLOAD_SESSION_TTL_MS,
        clientIp: ip,
        storage: kind,
        partSize,
        totalParts,
        remoteUploadId,
        mode,
      };
      await createUploadSession(env.DB, session);
      return {
        uploadId,
        code,
        storage: kind,
        mode,
        uploadUrl,
        partSize,
        totalParts,
        parts,
      };
    } catch (e) {
      lastError = e;
      if (remoteUploadId) await store.abortMultipart(key, remoteUploadId).catch(() => {});
      if (requested || (e instanceof HttpError && e.status !== 409)) throw e;
    }
  }
  throw lastError instanceof HttpError ? lastError : new HttpError(500, MESSAGES.codeGenerateFailed);
}

export async function uploadR2Part(env: Env, uploadId: string, index: number, request: Request): Promise<{ ok: true; index: number; etag: string }> {
  const session = await getUploadSession(env.DB, uploadId);
  if (!session || session.expiresAt <= Date.now()) throw new HttpError(404, MESSAGES.uploadMissing);
  if (session.storage !== 'r2') throw new HttpError(409, MESSAGES.operationFailed);
  if (!Number.isInteger(index) || index < 0 || index >= session.totalParts) throw new HttpError(422, MESSAGES.uploadPartInvalid);
  const expected = index === session.totalParts - 1 ? session.size - session.partSize * index : session.partSize;
  if (expected <= 0) throw new HttpError(422, MESSAGES.uploadPartInvalid);
  const rawLength = request.headers.get('content-length');
  if (rawLength !== null) {
    if (!/^\d+$/.test(rawLength)) throw new HttpError(422, MESSAGES.uploadPartMismatch);
    const declared = Number(rawLength);
    if (declared !== expected) throw new HttpError(422, MESSAGES.uploadPartMismatch);
  }
  const data = await readRequestBytes(request, expected, MESSAGES.uploadPartTooLarge);
  if (data.byteLength !== expected) throw new HttpError(422, MESSAGES.uploadPartMismatch);
  const store = storageFor(env, 'r2');
  const etag = await store.uploadR2Part(fileKey(session.code), session.remoteUploadId, index + 1, data);
  await saveUploadPart(env.DB, session.id, index, etag);
  return { ok: true, index, etag };
}

export async function completeUpload(env: Env, uploadId: string, request: Request): Promise<UploadResult> {
  const session = await getUploadSession(env.DB, uploadId);
  if (!session || session.expiresAt <= Date.now()) throw new HttpError(404, MESSAGES.uploadMissing);
  const body = await jsonBody(request).catch(() => ({} as Record<string, unknown>));
  const store = storageFor(env, session.storage);
  const key = fileKey(session.code);

  if (session.storage === 'oss' && session.mode === 'multipart') {
    const rawParts = Array.isArray(body.parts) ? body.parts : [];
    const parts: { partNumber: number; etag: string }[] = [];
    for (const item of rawParts) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const partNumber = Number(rec.partNumber);
      const etag = typeof rec.etag === 'string' ? rec.etag.trim() : '';
      if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > session.totalParts || !etag) {
        throw new HttpError(422, MESSAGES.uploadPartInvalid);
      }
      parts.push({ partNumber, etag });
    }
    if (parts.length !== session.totalParts) throw new HttpError(422, MESSAGES.uploadPartMissing(parts.length + 1));
    parts.sort((a, b) => a.partNumber - b.partNumber);
    await store.completeMultipart(key, session.remoteUploadId, parts);
  } else if (session.storage === 'r2') {
    const saved = await listUploadParts(env.DB, session.id);
    if (saved.length !== session.totalParts) {
      const have = new Set(saved.map((p) => p.index));
      for (let i = 0; i < session.totalParts; i++) {
        if (!have.has(i)) throw new HttpError(422, MESSAGES.uploadPartMissing(i + 1));
      }
    }
    const parts = saved.map((p) => ({ partNumber: p.index + 1, etag: p.etag })).sort((a, b) => a.partNumber - b.partNumber);
    await store.completeMultipart(key, session.remoteUploadId, parts);
  }

  const head = await store.head(key);
  if (!head || head.size !== session.size) {
    await store.delete([key]).catch(() => {});
    await deleteUploadSession(env.DB, session.id).catch(() => {});
    throw new HttpError(422, MESSAGES.uploadSizeMismatch(head?.size ?? 0, session.size));
  }
  await completeUploadToFile(env.DB, session, {
    filename: session.filename,
    size: head.size,
    mimeType: session.mimeType,
  });
  return { code: session.code, filename: session.filename, size: head.size };
}

export async function abortUpload(env: Env, uploadId: string): Promise<{ ok: true }> {
  const session = await getUploadSession(env.DB, uploadId);
  if (session) {
    const store = storageFor(env, session.storage);
    const key = fileKey(session.code);
    if (session.remoteUploadId) await store.abortMultipart(key, session.remoteUploadId).catch(() => {});
    else await store.delete([key]).catch(() => {});
    await deleteUploadSession(env.DB, session.id);
  }
  return { ok: true };
}

export async function uploadText(env: Env, request: Request): Promise<UploadResult> {
  const config = await getConfig(env);
  await assertUploadAllowed(env, config, request);
  const form = await request.formData().catch(() => null);
  if (!form) throw new HttpError(422, MESSAGES.bodyRequired);
  const textField = form.get('text');
  const text = typeof textField === 'string' ? textField : '';
  if (!text.trim()) throw new HttpError(422, MESSAGES.textEmpty);
  const size = new TextEncoder().encode(text).length;
  if (size > MAX_TEXT_BYTES) throw new HttpError(400, MESSAGES.textTooLong(Math.floor(MAX_TEXT_BYTES / 1024)));
  const tokenField = form.get('cf-turnstile-response');
  await assertTurnstile(env, config.turnstileEnabled, request, typeof tokenField === 'string' ? tokenField : undefined);
  await enforceRate(env.DB, 'upload', getClientIp(request.headers) || 'unknown');
  await checkQuota(env, config, size);
  const fields: Record<string, unknown> = {};
  form.forEach((v, k) => {
    if (typeof v === 'string') fields[k] = v;
  });
  const expire = resolveExpire(fields, config);
  const requested = typeof fields.code === 'string' ? fields.code.trim() : '';
  const code = await allocateCode(env, requested);
  const filename = summarize(text);
  await insertTextFile(env.DB, {
    code,
    filename,
    size,
    expireAt: expire.expireAt,
    maxDownloads: expire.maxDownloads,
    clientIp: getClientIp(request.headers),
    storage: primaryStorageKind(env),
    text,
  });
  return { code, filename, size };
}

function isWebp(data: Uint8Array): boolean {
  if (data.byteLength < 12) return false;
  return (
    String.fromCharCode(data[0], data[1], data[2], data[3]) === 'RIFF' &&
    String.fromCharCode(data[8], data[9], data[10], data[11]) === 'WEBP'
  );
}

export async function saveThumb(env: Env, code: string, request: Request): Promise<{ ok: true }> {
  const file = await getActiveFileByCode(env.DB, code);
  if (!file) throw new HttpError(404, MESSAGES.notFound);
  if (file.hasThumb) throw new HttpError(409, MESSAGES.thumbExists);
  const data = await readRequestBytes(request, MAX_THUMB_BYTES, MESSAGES.thumbTooLarge);
  if (data.byteLength === 0) throw new HttpError(422, MESSAGES.thumbEmpty);
  if (!isWebp(data)) throw new HttpError(415, MESSAGES.thumbNotWebp);
  const store = storageFor(env, file.storage);
  await store.put(thumbKey(code), data, 'image/webp');
  const marked = await markHasThumb(env.DB, code);
  if (!marked) {
    await store.delete([thumbKey(code)]).catch(() => {});
    throw new HttpError(409, MESSAGES.thumbExists);
  }
  return { ok: true };
}

export async function thumbResponse(env: Env, code: string): Promise<Response | null> {
  const file = await getActiveFileByCode(env.DB, code);
  if (!file || !file.hasThumb) return null;
  const store = storageFor(env, file.storage);
  if (store.kind === 'oss') {
    const url = await store.presignGet(thumbKey(code), undefined, 3600);
    if (!url) return null;
    return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'private, max-age=3600' } });
  }
  const obj = await store.getR2(thumbKey(code));
  if (!obj) return null;
  return new Response(obj.body, {
    headers: {
      'Content-Type': 'image/webp',
      'Content-Length': String(obj.size),
      'Cache-Control': 'private, max-age=3600',
      ETag: obj.httpEtag,
    },
  });
}

