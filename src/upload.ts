import type { ChunkTask, Env, NewFile, RuntimeConfig, StorageKind } from './types';
import { getConfig } from './config';
import { readExpireInput, resolveExpire } from './expire';
import { assertUploadAllowed } from './auth';
import { assertTurnstile } from './turnstile';
import { contentLengthOf, readRequestBytes } from './body';
import {
  claimChunkComplete,
  claimCode,
  claimCodes,
  dropChunkRecords,
  extendCodeReservation,
  codeInUse,
  deleteFileByCode,
  getChunkTask,
  getStorageUsed,
  insertChunkTask,
  insertFile,
  listChunkParts,
  releaseCodeIfUnused,
  saveChunkPart,
  takeStaleChunkTasks,
} from './db';
import {
  availableStorageKinds,
  chooseStorage,
  getSessionRecord,
  listSessionRecords,
  putSessionRecord,
  recordTransferResult,
  removeSessionRecord,
  storeForBackend,
} from './store';
import {
  CHUNK_SIZE,
  CHUNK_STALE_MS,
  CHUNK_THRESHOLD,
  CODE_LENGTH,
  CODE_RESERVATION_MS,
  HttpError,
  MAX_JSON_BODY_BYTES,
  MAX_TEXT_BODY_BYTES,
  MAX_TEXT_BYTES,
  MESSAGES,
  SESSION_PREFIX,
  UPLOAD_RESERVATION_MS,
  fileKey,
  generateCode,
  getClientIp,
  isValidCode,
  mbOf,
  normalizeMimeType,
  sanitizeFilename,
  summarize,
  toInt,
  tooLarge,
} from './utils';
import { enforceRate } from './rate';

export interface UploadResult {
  code: string;
  filename: string;
  size: number;
}

export interface TextResult {
  code: string;
  title: string;
  size: number;
}

export interface ChunkInitResult {
  uploadId: string;
  code: string;
  chunkSize: number;
  totalChunks: number;
  storage: StorageKind;
}

export interface ChunkStatusResult {
  uploadId: string;
  code: string;
  chunkSize: number;
  totalChunks: number;
  received: number[];
  storage: StorageKind;
}

const queryOf = (request: Request): Record<string, string> =>
  Object.fromEntries(new URL(request.url).searchParams);

export async function allocateCodeRun(env: Env, count: number): Promise<string[]> {
  if (!Number.isInteger(count) || count < 1 || count > 20) {
    throw new HttpError(422, MESSAGES.codeCountRange);
  }
  for (let attempt = 0; attempt < 40; attempt++) {
    const space = 10 ** CODE_LENGTH;
    const start = Math.floor(Math.random() * (space - count + 1));
    const codes = Array.from({ length: count }, (_, i) => String(start + i).padStart(CODE_LENGTH, '0'));
    if (await claimCodes(env.DB, codes, CODE_RESERVATION_MS)) return codes;
  }
  throw new HttpError(500, MESSAGES.codeRunFailed);
}

async function adoptCode(rawCode: string, env: Env): Promise<string> {
  if (!isValidCode(rawCode)) throw new HttpError(400, MESSAGES.codeFormat);
  if (!(await extendCodeReservation(env.DB, rawCode, UPLOAD_RESERVATION_MS))) {
    throw new HttpError(409, MESSAGES.codeNotReserved);
  }
  return rawCode;
}

async function allocateCode(rawCode: string, env: Env): Promise<string> {
  if (rawCode && !isValidCode(rawCode)) throw new HttpError(400, MESSAGES.codeFormat);

  for (let i = 0; i < 20; i++) {
    const code = rawCode || generateCode();
    if (await claimCode(env.DB, code, UPLOAD_RESERVATION_MS)) return code;
    if (rawCode) break;
  }
  throw new HttpError(rawCode ? 409 : 500, rawCode ? MESSAGES.codeTaken : MESSAGES.codeGenerateFailed);
}

async function claimRequestedCode(rawCode: string, reserved: boolean, env: Env): Promise<string> {
  return reserved ? adoptCode(rawCode, env) : allocateCode(rawCode, env);
}

async function releaseClaimedCode(env: Env, codePromise: Promise<string>): Promise<void> {
  try {
    await releaseCodeIfUnused(env.DB, await codePromise);
  } catch {
  }
}

async function assertStorageQuota(env: Env, config: RuntimeConfig, incoming: number): Promise<void> {
  if (config.maxTotalStorage <= 0) return;
  const used = await getStorageUsed(env.DB);
  if (used + incoming > config.maxTotalStorage) {
    throw new HttpError(507, MESSAGES.quotaExceeded(mbOf(used), mbOf(config.maxTotalStorage)));
  }
}

async function authorizeUpload(
  env: Env,
  config: RuntimeConfig,
  request: Request,
  opts: { bytes: number; code?: string; reserved?: boolean; formToken?: string },
): Promise<{ code: string; clientIp: string }> {
  const clientIp = getClientIp(request.headers);
  const requested = (opts.code ?? '').trim();
  const codePromise = claimRequestedCode(requested, Boolean(opts.reserved), env);
  codePromise.catch(() => {});

  try {
    const [, , , , code] = await Promise.all([
      assertUploadAllowed(env, config, request),
      enforceRate(env.DB, 'upload', clientIp || 'unknown'),
      assertTurnstile(env, config.turnstileEnabled, request, opts.formToken),
      assertStorageQuota(env, config, opts.bytes),
      codePromise,
    ]);
    return { code, clientIp };
  } catch (e) {
    await releaseClaimedCode(env, codePromise);
    throw e;
  }
}

type FileMeta = Omit<NewFile, 'code' | 'size'> & { storage: StorageKind };

function normalizeBackend(v: unknown): StorageKind | null {
  return v === 'r2' || v === 'oss' ? v : null;
}

async function selectUploadStore(env: Env, requested?: unknown): Promise<{ kind: StorageKind; store: ReturnType<typeof storeForBackend> }> {
  const kind = normalizeBackend(requested);
  if (kind && availableStorageKinds(env).includes(kind)) {
    return { kind, store: storeForBackend(env, kind) };
  }
  const selected = await chooseStorage(env);
  return { kind: selected.kind, store: selected.store };
}

async function finalizeUpload(
  env: Env,
  code: string,
  meta: FileMeta,
  write: () => Promise<number>,
  knownSize?: number,
): Promise<number> {
  if (knownSize !== undefined) {
    const [w, i] = await Promise.allSettled([
      write(),
      insertFile(env.DB, { code, size: knownSize, ...meta }),
    ]);
    const sizeMismatch = w.status === 'fulfilled' && w.value !== knownSize;
    if (w.status === 'fulfilled' && i.status === 'fulfilled' && !sizeMismatch) return w.value;
    if (i.status === 'fulfilled') {
      await deleteFileByCode(env.DB, code).catch((e) =>
        console.error(JSON.stringify({ event: 'upload_rollback_db_failed', code, error: String(e) })),
      );
    }
    if (w.status === 'fulfilled' || i.status === 'fulfilled') {
      try {
        if (!(await codeInUse(env.DB, code))) await storeForBackend(env, meta.storage).delete([fileKey(code)]);
      } catch {
      }
    }
    await releaseCodeIfUnused(env.DB, code).catch(() => {});
    if (sizeMismatch) throw new HttpError(422, MESSAGES.invalidFileSize);
    throw (w.status === 'rejected' ? w.reason : (i as PromiseRejectedResult).reason);
  }
  try {
    const size = await write();
    await insertFile(env.DB, { code, size, ...meta });
    return size;
  } catch (e) {
    try {
      if (!(await codeInUse(env.DB, code))) await storeForBackend(env, meta.storage).delete([fileKey(code)]);
    } catch {
    }
    await releaseCodeIfUnused(env.DB, code).catch(() => {});
    throw e;
  }
}

export async function uploadFile(env: Env, request: Request): Promise<UploadResult> {
  const startedAt = Date.now();
  const declared = contentLengthOf(request.headers);
  if (declared === null) throw new HttpError(411, MESSAGES.contentLengthRequired);
  if (declared === 0) throw new HttpError(422, MESSAGES.bodyRequired);

  const query = queryOf(request);
  const filename = sanitizeFilename(request.headers.get('x-filename') ?? undefined);
  const mimeType = normalizeMimeType(request.headers.get('content-type'));

  const buffered = declared <= CHUNK_THRESHOLD;
  const bodyPromise: Promise<ArrayBuffer> | null = buffered ? request.arrayBuffer() : null;
  if (bodyPromise) bodyPromise.catch(() => {});

  const config = await getConfig(env);
  if (declared > config.maxSize) throw tooLarge(config.maxSize);

  const requested = (query['code'] ?? '').trim();
  const { code, clientIp } = await authorizeUpload(env, config, request, {
    bytes: declared,
    code: requested,
    reserved: query['reserved'] === '1',
  });
  const expire = resolveExpire(readExpireInput(query), config);
  const key = fileKey(code);
  const r2Meta = { contentType: mimeType, filename };
  const selected = await selectUploadStore(env, query['storage']);

  const size = await finalizeUpload(
    env,
    code,
    {
      filename,
      mimeType,
      expireAt: expire.expireAt,
      maxDownloads: expire.maxDownloads,
      clientIp,
      storage: selected.kind,
    },
    async () => {
      const body = buffered ? await bodyPromise! : request.body;
      if (!body || (buffered && (body as ArrayBuffer).byteLength === 0)) {
        throw new HttpError(422, MESSAGES.bodyRequired);
      }
      return (await selected.store.put(key, body, r2Meta)).size;
    },
    declared,
  );
  recordTransferResult(selected.kind, true, size, Date.now() - startedAt);
  if (query['fallback'] === 'oss') recordTransferResult('oss', false);
  return { code, filename, size };
}

export async function uploadText(env: Env, request: Request): Promise<TextResult> {
  const configPromise = getConfig(env);
  const declared = contentLengthOf(request.headers);
  const tooLarge = () => MESSAGES.bodyTooLarge(Math.floor(MAX_TEXT_BODY_BYTES / 1024));
  if (declared !== null && declared > MAX_TEXT_BODY_BYTES) throw new HttpError(413, tooLarge());

  let form: FormData | null;
  if (declared !== null) {
    form = await request.formData().catch(() => null);
  } else {
    const bytes = await readRequestBytes(request, MAX_TEXT_BODY_BYTES, tooLarge);
    const contentType = request.headers.get('content-type') || '';
    form = await new Request('http://fcb.local/', {
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body: bytes as unknown as BodyInit,
    })
      .formData()
      .catch(() => null);
  }
  if (!form) throw new HttpError(422, MESSAGES.bodyRequired);
  const config = await configPromise;

  const textField = form.get('text');
  const text = typeof textField === 'string' ? textField : '';
  if (!text.trim()) throw new HttpError(422, MESSAGES.textEmpty);

  const size = new TextEncoder().encode(text).length;
  if (size > MAX_TEXT_BYTES) {
    throw new HttpError(400, MESSAGES.textTooLong(Math.floor(MAX_TEXT_BYTES / 1024)));
  }

  const fields: Record<string, unknown> = {};
  form.forEach((value, key) => {
    if (typeof value === 'string') fields[key] = value;
  });
  const tokenField = form.get('cf-turnstile-response');
  const { code, clientIp } = await authorizeUpload(env, config, request, {
    bytes: size,
    code: typeof fields['code'] === 'string' ? fields['code'].trim() : '',
    reserved: fields['reserved'] === '1',
    formToken: typeof tokenField === 'string' ? tokenField : undefined,
  });
  const expire = resolveExpire(readExpireInput(fields), config);
  const title = summarize(text);
  const selected = await chooseStorage(env);

  const sizeWritten = await finalizeUpload(
    env,
    code,
    {
      filename: title,
      mimeType: 'text/plain',
      expireAt: expire.expireAt,
      maxDownloads: expire.maxDownloads,
      isText: true,
      clientIp,
      storage: selected.kind,
    },
    async () => {
      await selected.store.put(fileKey(code), text, { contentType: 'text/plain', filename: title });
      return size;
    },
    size,
  );
  return { code, title, size: sizeWritten };
}

export async function chunkInit(env: Env, request: Request): Promise<ChunkInitResult> {
  const configPromise = getConfig(env);
  const bytes = await readRequestBytes(request, MAX_JSON_BODY_BYTES, (max) =>
    MESSAGES.bodyTooLarge(Math.max(1, Math.floor(max / 1024))),
  );
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    parsed = null;
  }
  const body =
    parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  const config = await configPromise;
  if (!body) throw new HttpError(422, MESSAGES.bodyRequired);

  const size = Number(body.size);
  if (!Number.isInteger(size) || size <= 0) throw new HttpError(422, MESSAGES.invalidFileSize);
  if (size > config.maxSize) throw tooLarge(config.maxSize);

  const totalChunks = Math.ceil(size / CHUNK_SIZE);
  if (Number(body.total_chunks) !== totalChunks) {
    throw new HttpError(422, MESSAGES.chunkCountMismatch(totalChunks));
  }

  const requested = typeof body.code === 'string' ? body.code.trim() : '';
  const reserved = body.reserved === true || body.reserved === '1';
  const { code, clientIp } = await authorizeUpload(env, config, request, {
    bytes: size,
    code: requested,
    reserved,
  });
  const expire = resolveExpire(readExpireInput(body), config);
  const selected = await selectUploadStore(env, body.storage);
  const now = new Date().toISOString();
  const task: ChunkTask = {
    uploadId: crypto.randomUUID(),
    code,
    filename: sanitizeFilename(typeof body.filename === 'string' ? body.filename : undefined),
    size,
    totalChunks,
    mimeType: normalizeMimeType(typeof body.mime_type === 'string' ? body.mime_type : null),
    expireAt: expire.expireAt,
    maxDownloads: expire.maxDownloads,
    clientIp,
    createdAt: now,
    updatedAt: now,
    r2UploadId: null,
    completingAt: 0,
    storage: selected.kind,
  };

  const key = fileKey(code);
  let r2UploadId: string | null = null;
  try {
    r2UploadId = await selected.store.initMultipart(key, {
      contentType: task.mimeType,
      filename: task.filename,
    });
    await putSessionRecord(env, task.uploadId, { r2UploadId, key, code, backend: selected.kind });
    await insertChunkTask(env.DB, { ...task, r2UploadId });
  } catch (e) {
    if (r2UploadId) await abortSessionAndRecord(env, task.uploadId, key, r2UploadId);
    else await removeSessionRecord(env, task.uploadId);
    await releaseCodeIfUnused(env.DB, code).catch(() => {});
    throw e;
  }
  return { uploadId: task.uploadId, code, chunkSize: CHUNK_SIZE, totalChunks, storage: selected.kind };
}

async function requireSession(env: Env, uploadId: string): Promise<{ task: ChunkTask; r2UploadId: string }> {
  const task = uploadId ? await getChunkTask(env.DB, uploadId) : null;
  if (!task?.r2UploadId) throw new HttpError(404, MESSAGES.chunkMissing);
  return { task, r2UploadId: task.r2UploadId };
}

const TASK_CACHE_MS = 10 * 60_000;
const taskCache = new Map<string, { task: ChunkTask; at: number }>();
const forgetChunkTask = (uploadId: string): void => {
  taskCache.delete(uploadId);
};

async function chunkTaskForPut(env: Env, uploadId: string): Promise<ChunkTask | null> {
  const hit = taskCache.get(uploadId);
  if (hit && Date.now() - hit.at < TASK_CACHE_MS) return hit.task;
  const task = await getChunkTask(env.DB, uploadId);
  if (task) {
    if (taskCache.size > 500) taskCache.clear();
    taskCache.set(uploadId, { task, at: Date.now() });
  }
  return task;
}

export async function chunkPut(
  env: Env,
  request: Request,
  uploadId: string,
  index: number,
): Promise<{ ok: true; index: number }> {
  if (!Number.isInteger(index) || index < 0) throw new HttpError(422, MESSAGES.chunkIndexInvalid);

  const declared = contentLengthOf(request.headers);
  if (declared !== null) {
    if (declared === 0) throw new HttpError(422, MESSAGES.chunkEmpty);
    if (declared > CHUNK_SIZE) throw new HttpError(413, MESSAGES.chunkTooLarge);
  }
  const task = await chunkTaskForPut(env, uploadId);
  const r2UploadId = task?.r2UploadId;
  if (!task || !r2UploadId) {
    forgetChunkTask(uploadId);
    throw new HttpError(404, MESSAGES.chunkMissing);
  }
  if (task.completingAt > 0) throw new HttpError(409, MESSAGES.chunkCompleting);
  if (index >= task.totalChunks) throw new HttpError(422, MESSAGES.chunkIndexInvalid);

  const expected = index === task.totalChunks - 1 ? task.size - CHUNK_SIZE * index : CHUNK_SIZE;
  if (declared !== null && declared !== expected) {
    throw new HttpError(422, MESSAGES.chunkPartSizeInvalid(index + 1, declared, expected));
  }

  let body: ReadableStream<Uint8Array> | Uint8Array;
  if (declared === expected && request.body) {
    body = request.body;
  } else {
    const data = await readRequestBytes(request, CHUNK_SIZE, MESSAGES.chunkTooLarge);
    if (data.byteLength === 0) throw new HttpError(422, MESSAGES.chunkEmpty);
    if (data.byteLength !== expected) {
      throw new HttpError(422, MESSAGES.chunkPartSizeInvalid(index + 1, data.byteLength, expected));
    }
    body = data;
  }

  let etag: string;
  try {
    etag = await storeForBackend(env, task.storage).uploadPart(fileKey(task.code), r2UploadId, index + 1, body);
  } catch (e) {
    if (isMultipartGoneError(e)) {
      forgetChunkTask(uploadId);
      throw new HttpError(404, MESSAGES.chunkMissing);
    }
    throw e;
  }
  const saved = await saveChunkPart(env.DB, task.uploadId, index, etag);
  if (!saved) throw new HttpError(409, MESSAGES.chunkCompleting);
  return { ok: true, index };
}

export async function chunkStatus(env: Env, uploadId: string): Promise<ChunkStatusResult> {
  const { task } = await requireSession(env, uploadId);
  const parts = await listChunkParts(env.DB, task.uploadId);
  return {
    uploadId: task.uploadId,
    code: task.code,
    chunkSize: CHUNK_SIZE,
    totalChunks: task.totalChunks,
    received: parts.map((p) => p.partIndex).filter((i) => i >= 0 && i < task.totalChunks),
    storage: task.storage,
  };
}

export async function chunkComplete(env: Env, uploadId: string): Promise<UploadResult> {
  const { task, r2UploadId } = await requireSession(env, uploadId);
  const key = fileKey(task.code);

  const etags = new Map((await listChunkParts(env.DB, task.uploadId)).map((p) => [p.partIndex, p.etag]));
  const parts: R2UploadedPart[] = [];
  for (let i = 0; i < task.totalChunks; i++) {
    const etag = etags.get(i);
    if (!etag) throw new HttpError(409, MESSAGES.chunkPartMissing(i + 1));
    parts.push({ partNumber: i + 1, etag });
  }

  if (!(await claimChunkComplete(env.DB, task.uploadId))) {
    throw new HttpError(409, MESSAGES.chunkCompleting);
  }

  try {
    const obj = await storeForBackend(env, task.storage).completeMultipart(key, r2UploadId, parts);
    if (obj.size !== task.size) {
      throw new HttpError(409, MESSAGES.chunkSizeMismatch(obj.size, task.size));
    }
    await insertFile(env.DB, {
      code: task.code,
      filename: task.filename,
      size: obj.size,
      mimeType: task.mimeType,
      expireAt: task.expireAt,
      maxDownloads: task.maxDownloads,
      clientIp: task.clientIp,
      storage: task.storage,
    });

    forgetChunkTask(task.uploadId);
    await removeSessionRecord(env, task.uploadId);
    await dropChunkRecords(env.DB, task.uploadId, task.code, false).catch((e) =>
      console.error(JSON.stringify({ event: 'chunk_purge_failed', uploadId: task.uploadId, error: String(e) })),
    );
    return { code: task.code, filename: task.filename, size: obj.size };
  } catch (e) {
    await purgeChunkArtifacts(env, task, { removeObject: true, dropRecords: true, releaseCode: true });
    throw e;
  }
}

export async function chunkAbort(env: Env, uploadId: string): Promise<{ ok: true }> {
  const task = await getChunkTask(env.DB, uploadId);
  if (task) {
    await purgeChunkArtifacts(env, task, { removeObject: false, dropRecords: true, releaseCode: true });
  }
  return { ok: true };
}

function isMultipartGoneError(e: unknown): boolean {
  return /NoSuchUpload|not\s*found|not\s*exist|no\s*such|invalid\s*upload|already\s*(?:completed|aborted)|UploadNotFound/i.test(
    String(e),
  );
}

async function abortSessionAndRecord(
  env: Env,
  uploadId: string,
  key: string,
  r2UploadId: string,
  backend: 'r2' | 'oss' = 'r2',
): Promise<boolean> {
  try {
    await storeForBackend(env, backend).abortMultipart(key, r2UploadId);
  } catch (e) {
    if (!isMultipartGoneError(e)) {
      console.error(JSON.stringify({ event: 'chunk_abort_failed', uploadId, error: String(e) }));
      return false;
    }
  }
  await removeSessionRecord(env, uploadId).catch((e) =>
    console.error(JSON.stringify({ event: 'chunk_session_remove_failed', uploadId, error: String(e) })),
  );
  return true;
}

interface PurgeOptions {
  removeObject: boolean;
  dropRecords: boolean;
  releaseCode: boolean;
}

async function purgeChunkArtifacts(env: Env, task: ChunkTask, opts: PurgeOptions): Promise<void> {
  forgetChunkTask(task.uploadId);
  if (task.r2UploadId) {
    await abortSessionAndRecord(env, task.uploadId, fileKey(task.code), task.r2UploadId, task.storage);
  } else {
    await removeSessionRecord(env, task.uploadId).catch(() => {});
  }
  if (opts.removeObject) {
    let exists = true;
    try {
      exists = await codeInUse(env.DB, task.code, task.uploadId);
    } catch {
    }
    if (!exists) await storeForBackend(env, task.storage).delete([fileKey(task.code)]);
  }
  if (opts.dropRecords) {
    await dropChunkRecords(env.DB, task.uploadId, task.code, opts.releaseCode).catch((e) =>
      console.error(JSON.stringify({ event: 'chunk_purge_failed', uploadId: task.uploadId, error: String(e) })),
    );
  }
}

export async function cleanupStaleChunks(env: Env): Promise<number> {
  const tasks = await takeStaleChunkTasks(env.DB, CHUNK_STALE_MS);
  for (const task of tasks) {
    try {
      await purgeChunkArtifacts(env, task, { removeObject: false, dropRecords: false, releaseCode: false });
    } catch (e) {
      console.error(JSON.stringify({ event: 'stale_chunk_purge_failed', uploadId: task.uploadId, error: String(e) }));
    }
  }
  return tasks.length;
}

export async function cleanupOrphanSessions(
  env: Env,
  graceMs = toInt(env.ORPHAN_SESSION_GRACE_MS, CHUNK_STALE_MS),
): Promise<number> {
  const records = await listSessionRecords(env);
  if (!records.length) return 0;

  const now = Date.now();
  let aborted = 0;
  for (const obj of records) {
    if (now - obj.uploaded.getTime() < graceMs) continue;

    const uploadId = obj.key.slice(SESSION_PREFIX.length);
    const task = await getChunkTask(env.DB, uploadId).catch(() => null);
    if (task) continue;

    const record = await getSessionRecord(env, uploadId);
    if (!record?.r2UploadId) {
      await removeSessionRecord(env, uploadId);
      aborted += 1;
      continue;
    }
    if (await abortSessionAndRecord(env, uploadId, record.key, record.r2UploadId, record.backend)) aborted += 1;
  }
  return aborted;
}

export interface UploadPlan {
  backend: StorageKind;
  url?: string;
  code?: string;
  filename?: string;
  maxBytes?: number;
}

export async function issueUploadUrl(env: Env, request: Request): Promise<UploadPlan> {
  const sizeHeader = request.headers.get('x-file-size');
  const declared = contentLengthOf(request.headers);
  const size = sizeHeader && /^\d+$/.test(sizeHeader) ? Number(sizeHeader) : (declared ?? NaN);
  if (!Number.isSafeInteger(size) || size <= 0) throw new HttpError(422, MESSAGES.invalidFileSize);

  const config = await getConfig(env);
  if (size > config.maxSize) throw tooLarge(config.maxSize);
  const selected = await chooseStorage(env);
  if (selected.kind === 'r2') return { backend: 'r2', maxBytes: config.maxSize };

  const query = queryOf(request);
  const filename = sanitizeFilename(request.headers.get('x-filename') ?? undefined);
  const mimeType = normalizeMimeType(request.headers.get('content-type'));
  const { code } = await authorizeUpload(env, config, request, {
    bytes: size,
    code: (query['code'] ?? '').trim(),
    reserved: query['reserved'] === '1',
  });
  const url = await selected.store.presignPut(fileKey(code), mimeType, 3600);
  if (!url) throw new HttpError(500, 'Failed to issue upload URL');
  return { backend: 'oss', url, code, filename, maxBytes: config.maxSize };
}

export async function finalizePresignedUpload(env: Env, request: Request): Promise<UploadResult> {
  const query = queryOf(request);
  const code = (query['code'] ?? '').trim();
  if (!isValidCode(code)) throw new HttpError(400, MESSAGES.codeFormat);
  const sizeHeader = request.headers.get('x-file-size') ?? query['size'] ?? '';
  const declared = Number(sizeHeader);
  if (!Number.isSafeInteger(declared) || declared <= 0) throw new HttpError(422, MESSAGES.invalidFileSize);

  const store = storeForBackend(env, 'oss');
  const key = fileKey(code);
  const config = await getConfig(env);
  if (declared > config.maxSize) throw tooLarge(config.maxSize);
  const obj = await store.head(key);
  if (!obj || obj.size !== declared) throw new HttpError(422, MESSAGES.invalidFileSize);
  const transferMs = Number(query['ms'] || request.headers.get('x-transfer-ms') || 0);
  recordTransferResult('oss', true, declared, transferMs > 0 ? transferMs : 0);

  const expire = resolveExpire(readExpireInput(query), config);
  const filename = sanitizeFilename(request.headers.get('x-filename') ?? undefined);
  const mimeType = normalizeMimeType(request.headers.get('content-type'));
  await insertFile(env.DB, {
    code,
    filename,
    size: declared,
    mimeType,
    expireAt: expire.expireAt,
    maxDownloads: expire.maxDownloads,
    clientIp: getClientIp(request.headers),
    storage: 'oss',
  });
  return { code, filename, size: declared };
}

export async function issuePartUrl(
  env: Env,
  uploadId: string,
  index: number,
): Promise<{ url: string; backend: 'oss' }> {
  const { task, r2UploadId } = await requireSession(env, uploadId);
  if (task.storage !== 'oss') throw new HttpError(409, 'Task is not on OSS');
  if (task.completingAt > 0) throw new HttpError(409, MESSAGES.chunkCompleting);
  if (!Number.isInteger(index) || index < 0 || index >= task.totalChunks) {
    throw new HttpError(422, MESSAGES.chunkIndexInvalid);
  }
  const url = await storeForBackend(env, 'oss').presignPart(fileKey(task.code), r2UploadId, index + 1);
  if (!url) throw new HttpError(500, 'Failed to issue part URL');
  return { url, backend: 'oss' };
}

export async function savePresignedPart(
  env: Env,
  uploadId: string,
  index: number,
  etag: string,
): Promise<{ ok: true; index: number }> {
  const { task } = await requireSession(env, uploadId);
  if (task.completingAt > 0) throw new HttpError(409, MESSAGES.chunkCompleting);
  if (!Number.isInteger(index) || index < 0 || index >= task.totalChunks) {
    throw new HttpError(422, MESSAGES.chunkIndexInvalid);
  }
  if (!etag || !/^"?[a-f0-9]{16,}"?$/i.test(etag)) throw new HttpError(422, 'Invalid part ETag');
  if (!(await saveChunkPart(env.DB, uploadId, index, etag.replace(/^"|"$/g, '')))) {
    throw new HttpError(409, MESSAGES.chunkCompleting);
  }
  return { ok: true, index };
}
