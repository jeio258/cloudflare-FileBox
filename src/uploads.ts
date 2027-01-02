import type {
  Env,
  RuntimeConfig,
  UploadMode,
  UploadPart,
  UploadPartUrl,
  UploadPlan,
  UploadResult,
  UploadSession,
} from './types';
import {
  CHUNK_SIZE,
  HttpError,
  MAX_TEXT_BYTES,
  MAX_TEXT_FORM_BYTES,
  MAX_THUMB_BYTES,
  MESSAGES,
  RATE_LIMITS,
  RATE_WINDOW_MS,
  UPLOAD_SESSION_TTL_MS,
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
import { assertDeclaredSize, readJsonBody, readRequestBytes } from './body';
import { getConfig } from './config';
import {
  claimUploadForCleanup,
  codeInUse,
  commitUploadPlan,
  completeUploadToFile,
  deleteUploadSession,
  getActiveFileByCode,
  getStorageUsed,
  getUploadSession,
  insertTextFile,
  markHasThumb,
} from './db';
import { assertUploadAllowed } from './auth';
import { assertTurnstile } from './turnstile';
import { enforceRate } from './rate';
import { presignAvailable, primaryStorageKind, storageFor } from './storage';

function stringField(input: Record<string, unknown>, key: string): string {
  const value = input[key];
  return typeof value === 'string' ? value : '';
}

function clientIpOf(request: Request): string {
  return getClientIp(request.headers) || 'unknown';
}

function modeOf(size: number): UploadMode {
  return size <= CHUNK_SIZE ? 'single' : 'multipart';
}

async function assertQuota(env: Env, config: RuntimeConfig, bytes: number): Promise<void> {
  if (config.maxTotalStorage <= 0) return;
  const used = await getStorageUsed(env.DB);
  if (used + bytes > config.maxTotalStorage) {
    throw new HttpError(507, MESSAGES.quotaExceeded(Math.ceil(used / 1048576), Math.ceil(config.maxTotalStorage / 1048576)));
  }
}

async function reserveCode(env: Env, requested: string): Promise<string> {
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

function parseParts(raw: unknown, totalParts: number): UploadPart[] {
  if (!Array.isArray(raw)) throw new HttpError(422, MESSAGES.uploadPartMissing(1));
  const seen = new Set<number>();
  const parts: UploadPart[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') throw new HttpError(422, MESSAGES.uploadPartInvalid);
    const record = item as Record<string, unknown>;
    const partNumber = Number(record.partNumber);
    const etag = typeof record.etag === 'string' ? record.etag.trim() : '';
    if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > totalParts || !etag || seen.has(partNumber)) {
      throw new HttpError(422, MESSAGES.uploadPartInvalid);
    }
    seen.add(partNumber);
    parts.push({ partNumber, etag });
  }
  for (let partNumber = 1; partNumber <= totalParts; partNumber++) {
    if (!seen.has(partNumber)) throw new HttpError(422, MESSAGES.uploadPartMissing(partNumber));
  }
  parts.sort((a, b) => a.partNumber - b.partNumber);
  return parts;
}

export async function planUpload(env: Env, request: Request): Promise<UploadPlan> {
  const config = await getConfig(env);
  await assertUploadAllowed(env, config, request);
  const body = await readJsonBody(request);
  await assertTurnstile(env, config.turnstileEnabled, request, stringField(body, 'turnstile') || undefined);

  const size = Number(body.size);
  if (!Number.isSafeInteger(size) || size <= 0) throw new HttpError(422, MESSAGES.invalidFileSize);
  if (size > config.maxSize) throw tooLarge(config.maxSize);

  const kind = primaryStorageKind(env);
  const store = kind ? storageFor(env, kind) : null;
  if (!kind || !store) throw new HttpError(503, MESSAGES.storageUnconfigured);

  const filename = sanitizeFilename(stringField(body, 'name'));
  const mimeType = normalizeMimeType(stringField(body, 'mime'));
  const expire = resolveExpire(body, config);
  const requestedCode = stringField(body, 'code').trim();
  if (requestedCode && !isValidCode(requestedCode)) throw new HttpError(422, MESSAGES.codeFormat);
  const ip = clientIpOf(request);
  const presigned = presignAvailable(env, kind);
  const mode: UploadMode = presigned ? modeOf(size) : 'multipart';
  const totalParts = mode === 'single' ? 1 : Math.ceil(size / CHUNK_SIZE);
  const now = Date.now();
  const maxAttempts = requestedCode ? 1 : 5;
  const rate = { bucket: RATE_LIMITS.upload.bucket, ip, max: RATE_LIMITS.upload.max, windowMs: RATE_WINDOW_MS };

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const code = requestedCode || generateCode();
    const key = fileKey(code);
    const uploadId = crypto.randomUUID();
    let remoteUploadId = '';
    const base = {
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
      partSize: CHUNK_SIZE,
      totalParts,
    } satisfies Omit<UploadSession, 'remoteUploadId' | 'mode'>;
    try {
      let uploadUrl: string | undefined;
      let parts: UploadPartUrl[] | undefined;
      if (mode === 'single') {
        uploadUrl = (await store.presignPut(key)) ?? '';
        if (!uploadUrl) throw new HttpError(500, MESSAGES.operationFailed);
      } else {
        remoteUploadId = await store.initMultipart(key, mimeType);
        if (presigned) {
          parts = [];
          for (let partNumber = 1; partNumber <= totalParts; partNumber++) {
            const url = await store.presignPart(key, remoteUploadId, partNumber);
            if (!url) throw new HttpError(500, MESSAGES.operationFailed);
            parts.push({ partNumber, url });
          }
        }
      }
      const committed = await commitUploadPlan(
        env.DB,
        { ...base, remoteUploadId, mode },
        rate,
        config.maxTotalStorage,
      );
      if (committed.status === 'ok') {
        if (mode === 'single') {
          return { uploadId, code, storage: kind, mode, uploadUrl: uploadUrl!, partSize: CHUNK_SIZE, totalParts };
        }
        if (presigned) {
          return { uploadId, code, storage: kind, mode, partSize: CHUNK_SIZE, totalParts, parts };
        }
        return { uploadId, code, storage: kind, mode, partSize: CHUNK_SIZE, totalParts };
      }
      if (committed.status === 'conflict' && !requestedCode) {
        if (remoteUploadId) await store.abortMultipart(key, remoteUploadId).catch(() => {});
        continue;
      }
      if (committed.status === 'rate') throw new HttpError(429, RATE_LIMITS.upload.message);
      if (committed.status === 'quota') {
        throw new HttpError(
          507,
          MESSAGES.quotaExceeded(Math.ceil(committed.used / 1048576), Math.ceil(config.maxTotalStorage / 1048576)),
        );
      }
      throw new HttpError(409, MESSAGES.codeTaken);
    } catch (error) {
      if (remoteUploadId) await store.abortMultipart(key, remoteUploadId).catch(() => {});
      if (error instanceof HttpError) throw error;
      throw new HttpError(502, MESSAGES.operationFailed);
    }
  }
  throw new HttpError(500, MESSAGES.codeGenerateFailed);
}

export async function uploadR2Part(
  env: Env,
  uploadId: string,
  index: number,
  request: Request,
): Promise<{ ok: true; index: number; etag: string }> {
  const session = await getUploadSession(env.DB, uploadId);
  if (!session || session.expiresAt <= Date.now()) throw new HttpError(404, MESSAGES.uploadMissing);
  if (session.storage !== 'r2' || presignAvailable(env, 'r2')) throw new HttpError(409, MESSAGES.operationFailed);
  if (!Number.isInteger(index) || index < 0 || index >= session.totalParts) {
    throw new HttpError(422, MESSAGES.uploadPartInvalid);
  }
  const expected = index === session.totalParts - 1 ? session.size - session.partSize * index : session.partSize;
  if (expected <= 0) throw new HttpError(422, MESSAGES.uploadPartInvalid);
  const rawLength = request.headers.get('content-length');
  if (rawLength !== null) {
    if (!/^\d+$/.test(rawLength)) throw new HttpError(422, MESSAGES.uploadPartMismatch);
    if (Number(rawLength) !== expected) throw new HttpError(422, MESSAGES.uploadPartMismatch);
  }
  let body: ReadableStream | Uint8Array;
  if (rawLength !== null && Number(rawLength) === expected && request.body) {
    body = request.body;
  } else {
    const data = await readRequestBytes(request, expected, MESSAGES.uploadPartTooLarge);
    if (data.byteLength !== expected) throw new HttpError(422, MESSAGES.uploadPartMismatch);
    body = data;
  }
  const store = storageFor(env, 'r2');
  if (!store) throw new HttpError(503, MESSAGES.storageUnconfigured);
  const etag = await store.uploadPart(fileKey(session.code), session.remoteUploadId, index + 1, body);
  return { ok: true, index, etag };
}

export async function completeUpload(env: Env, uploadId: string, request: Request): Promise<UploadResult> {
  const session = await getUploadSession(env.DB, uploadId);
  if (!session || session.expiresAt <= Date.now()) throw new HttpError(404, MESSAGES.uploadMissing);
  const store = storageFor(env, session.storage);
  if (!store) throw new HttpError(503, MESSAGES.storageUnconfigured);
  const key = fileKey(session.code);

  if (session.mode === 'multipart') {
    const body = await readJsonBody(request, true);
    const parts = parseParts(body.parts, session.totalParts);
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
  const session = await claimUploadForCleanup(env.DB, uploadId);
  if (session) {
    const store = storageFor(env, session.storage);
    if (store) {
      const key = fileKey(session.code);
      if (session.remoteUploadId) await store.abortMultipart(key, session.remoteUploadId).catch(() => {});
      else await store.delete([key]).catch(() => {});
    }
  }
  return { ok: true };
}

export async function uploadText(env: Env, request: Request): Promise<UploadResult> {
  const config = await getConfig(env);
  await assertUploadAllowed(env, config, request);
  assertDeclaredSize(request, MAX_TEXT_FORM_BYTES, (max) => MESSAGES.bodyTooLarge(Math.floor(max / 1024)));
  const form = await request.formData().catch(() => null);
  if (!form) throw new HttpError(422, MESSAGES.bodyRequired);

  const fields: Record<string, string> = {};
  form.forEach((value, key) => {
    if (typeof value === 'string') fields[key] = value;
  });
  const text = fields['text'] ?? '';
  if (!text.trim()) throw new HttpError(422, MESSAGES.textEmpty);
  const size = new TextEncoder().encode(text).length;
  if (size > MAX_TEXT_BYTES) {
    throw new HttpError(400, MESSAGES.textTooLong(Math.floor(MAX_TEXT_BYTES / 1024)));
  }
  await assertTurnstile(env, config.turnstileEnabled, request, fields['cf-turnstile-response']);
  await enforceRate(env.DB, 'upload', clientIpOf(request));
  await assertQuota(env, config, size);

  const expire = resolveExpire(fields, config);
  const code = await reserveCode(env, (fields['code'] ?? '').trim());
  const filename = summarize(text);
  await insertTextFile(env.DB, {
    code,
    filename,
    size,
    expireAt: expire.expireAt,
    maxDownloads: expire.maxDownloads,
    clientIp: getClientIp(request.headers),
    storage: primaryStorageKind(env) ?? 'oss',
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
  const config = await getConfig(env);
  await assertUploadAllowed(env, config, request);
  await enforceRate(env.DB, 'upload', clientIpOf(request));
  const file = await getActiveFileByCode(env.DB, code);
  if (!file) throw new HttpError(404, MESSAGES.notFound);
  if (file.hasThumb) throw new HttpError(409, MESSAGES.thumbExists);
  const data = await readRequestBytes(request, MAX_THUMB_BYTES, MESSAGES.thumbTooLarge);
  if (data.byteLength === 0) throw new HttpError(422, MESSAGES.thumbEmpty);
  if (!isWebp(data)) throw new HttpError(415, MESSAGES.thumbNotWebp);
  await assertQuota(env, config, data.byteLength);
  const store = storageFor(env, file.storage);
  if (!store) throw new HttpError(503, MESSAGES.storageUnconfigured);
  await store.put(thumbKey(code), data, 'image/webp');
  const marked = await markHasThumb(env.DB, code);
  if (!marked) throw new HttpError(409, MESSAGES.thumbExists);
  return { ok: true };
}

export async function thumbResponse(env: Env, code: string): Promise<Response | null> {
  const file = await getActiveFileByCode(env.DB, code);
  if (!file || !file.hasThumb) return null;
  const store = storageFor(env, file.storage);
  if (!store) return null;
  const url = await store.presignGet(thumbKey(code));
  if (url) {
    return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'private, max-age=3600' } });
  }
  const obj = await store.get(thumbKey(code));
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
