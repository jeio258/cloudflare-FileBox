/**
 * 写入域：普通上传、文本分享、R2 原生分片上传（init/put/status/complete/abort）与超时回收。
 * 对外统一接收原生 Request，Hono 路由与入口数据面共用同一实现，字节流不依赖框架层。
 * 控制面契约：读取配置 → 校验载荷/大小 → 并行门控/限流/人机/配额/取码 → 落 R2 → 写 D1；
 * 任一步失败都会回滚已占用的取件码、R2 对象、分片会话与分片记录。
 */

import type { ChunkTask, Env, NewFile, RuntimeConfig } from './types';
import { getConfig } from './config';
import { readExpireInput, resolveExpire } from './expire';
import { assertUploadAllowed } from './auth';
import { assertTurnstile } from './turnstile';
import {
  claimCode,
  deleteChunkParts,
  deleteChunkTask,
  extendCodeReservation,
  getChunkTask,
  getFileByCode,
  getStorageUsed,
  insertChunkTask,
  insertFile,
  listChunkParts,
  releaseCode,
  saveChunkPart,
  takeStaleChunkTasks,
} from './db';
import {
  abortMultipartSession,
  completeMultipartSession,
  createMultipartSession,
  getSessionRecord,
  listSessionRecords,
  putFileObject,
  putSessionRecord,
  removeObject,
  removeSessionRecord,
  uploadMultipartPart,
} from './storage';
import {
  CHUNK_SIZE,
  CHUNK_STALE_MS,
  CHUNK_THRESHOLD,
  CODE_RESERVATION_MS,
  HttpError,
  MAX_TEXT_BYTES,
  MESSAGES,
  SESSION_PREFIX,
  UPLOAD_RESERVATION_MS,
  fileKey,
  generateCode,
  getClientIp,
  isValidCode,
  mbOf,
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
}

// ===================== 请求与取码 =====================

const queryOf = (request: Request): Record<string, string> =>
  Object.fromEntries(new URL(request.url).searchParams);

/** 批量分配连号取件码（多文件上传用），失败回滚已占用 */
export async function allocateCodeRun(env: Env, count: number): Promise<string[]> {
  if (!Number.isInteger(count) || count < 1 || count > 20) {
    throw new HttpError(422, MESSAGES.codeCountRange);
  }
  for (let attempt = 0; attempt < 40; attempt++) {
    const start = Math.floor(Math.random() * (10000 - count + 1));
    const codes = Array.from({ length: count }, (_, i) => String(start + i).padStart(4, '0'));
    const claimed: string[] = [];
    let ok = true;
    for (const code of codes) {
      if (!(await claimCode(env.DB, code, CODE_RESERVATION_MS))) {
        ok = false;
        break;
      }
      claimed.push(code);
    }
    if (ok) return codes;
    await Promise.all(claimed.map((code) => releaseCode(env.DB, code)));
  }
  throw new HttpError(500, MESSAGES.codeRunFailed);
}

/** 认领批量接口预占的码：校验未过期并延长单上传保护期 */
async function adoptCode(rawCode: string, env: Env): Promise<string> {
  if (!isValidCode(rawCode)) throw new HttpError(400, MESSAGES.codeFormat);
  if (!(await extendCodeReservation(env.DB, rawCode, UPLOAD_RESERVATION_MS))) {
    throw new HttpError(409, MESSAGES.codeNotReserved);
  }
  return rawCode;
}

/**
 * 原子抢占取件码：未指定时自动生成（最多 20 次）。
 * claimCode 单条语句同时排除占用表与未过期文件，changes 即并发门闩；
 * 失败方不写 R2/D1，避免为冲突请求产生孤儿对象。
 */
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
    await releaseCode(env.DB, await codePromise);
  } catch {
    // 取码本身失败时没有占用，或释放失败留给无主码清理兜底
  }
}

// ===================== 共用前置与落库 =====================

/** 全站配额：maxTotalStorage<=0 表示不限制 */
async function assertStorageQuota(env: Env, config: RuntimeConfig, incoming: number): Promise<void> {
  if (config.maxTotalStorage <= 0) return;
  const used = await getStorageUsed(env.DB);
  if (used + incoming > config.maxTotalStorage) {
    throw new HttpError(507, MESSAGES.quotaExceeded(mbOf(used), mbOf(config.maxTotalStorage)));
  }
}

/** 所有上传入口的统一控制面：门控/限流/人机/配额/取码并行，失败释放已抢到的码 */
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

type FileMeta = Omit<NewFile, 'code' | 'size'>;

/**
 * 主对象已写入 R2 后写 D1；任何失败统一回滚主对象与取件码。
 * R2 key 由取件码唯一决定，删除幂等。
 */
async function finalizeUpload(env: Env, code: string, meta: FileMeta, write: () => Promise<number>): Promise<number> {
  try {
    const size = await write();
    await insertFile(env.DB, { code, size, ...meta });
    return size;
  } catch (e) {
    await removeObject(env.FILE_STORE, fileKey(code));
    await releaseCode(env.DB, code).catch(() => {});
    throw e;
  }
}

// ===================== 普通上传 =====================

export async function uploadFile(env: Env, request: Request): Promise<UploadResult> {
  // Content-Length 是限流与内存保护前提：同步校验，不合法请求直接拒绝、不读体
  const rawLength = request.headers.get('content-length');
  if (rawLength === null || !/^\d+$/.test(rawLength)) {
    throw new HttpError(411, MESSAGES.contentLengthRequired);
  }
  const declared = Number(rawLength);
  if (!Number.isSafeInteger(declared)) throw new HttpError(411, MESSAGES.contentLengthRequired);

  const query = queryOf(request);
  const filename = sanitizeFilename(request.headers.get('x-filename') ?? undefined);
  const mimeType = request.headers.get('content-type') || 'application/octet-stream';

  // 请求体立即开始读取，与配置/校验/控制面并行：客户端上行不必等 D1 往返才开始流动。
  // <=分片阈值的请求在内存缓冲（内存可控）；更大的单请求保持流式直写 R2。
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

  const size = await finalizeUpload(
    env,
    code,
    {
      filename,
      mimeType,
      expireAt: expire.expireAt,
      maxDownloads: expire.maxDownloads,
      clientIp,
    },
    async () => {
      const body = buffered ? await bodyPromise! : request.body!;
      const obj = await putFileObject(env.FILE_STORE, key, body, r2Meta);
      if (!obj) throw new Error('R2 put failed');
      return obj.size;
    },
  );
  return { code, filename, size };
}

// ===================== 文本分享 =====================

export async function uploadText(env: Env, request: Request): Promise<TextResult> {
  const formPromise = request.formData();
  formPromise.catch(() => {});
  const config = await getConfig(env);
  const form = await formPromise;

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
    },
    async () => {
      await putFileObject(env.FILE_STORE, fileKey(code), text, { contentType: 'text/plain', filename: title });
      return size;
    },
  );
  return { code, title, size: sizeWritten };
}

// ===================== 分片上传 =====================

export async function chunkInit(env: Env, request: Request): Promise<ChunkInitResult> {
  const bodyPromise = request.json().catch(() => null) as Promise<Record<string, unknown> | null>;
  const config = await getConfig(env);
  const body = await bodyPromise;
  if (!body || typeof body !== 'object') throw new HttpError(422, MESSAGES.bodyRequired);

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
  const now = new Date().toISOString();
  const task: ChunkTask = {
    uploadId: crypto.randomUUID(),
    code,
    filename: sanitizeFilename(typeof body.filename === 'string' ? body.filename : undefined),
    size,
    totalChunks,
    mimeType: typeof body.mime_type === 'string' && body.mime_type ? body.mime_type : 'application/octet-stream',
    expireAt: expire.expireAt,
    maxDownloads: expire.maxDownloads,
    clientIp,
    createdAt: now,
    updatedAt: now,
    r2UploadId: null,
  };

  const key = fileKey(code);
  let r2UploadId: string | null = null;
  try {
    r2UploadId = await createMultipartSession(env.FILE_STORE, key, {
      contentType: task.mimeType,
      filename: task.filename,
    });
    // 关键顺序：会话一建好就先在 R2 留登记对象。
    // R2 的 multipart 会话无法被 Worker 枚举，只有登记成普通对象，
    // D1 记录丢了（迁移/重建库/进程被杀）才能靠 list('session:') 找回并 abort。
    await putSessionRecord(env.FILE_STORE, task.uploadId, { r2UploadId, key, code });
    await insertChunkTask(env.DB, { ...task, r2UploadId });
  } catch (e) {
    if (r2UploadId) await abortMultipartSession(env.FILE_STORE, key, r2UploadId).catch(() => {});
    await removeSessionRecord(env.FILE_STORE, task.uploadId).catch(() => {});
    await releaseCode(env.DB, code).catch(() => {});
    throw e;
  }
  return { uploadId: task.uploadId, code, chunkSize: CHUNK_SIZE, totalChunks };
}

/**
 * 取可续传的分片会话：任务必须存在且带 R2 会话句柄。
 * 旧版本（无 r2UploadId）的任务无法续传，与“不存在”同样处理。
 */
async function requireSession(env: Env, uploadId: string): Promise<{ task: ChunkTask; r2UploadId: string }> {
  const task = uploadId ? await getChunkTask(env.DB, uploadId) : null;
  if (!task?.r2UploadId) throw new HttpError(404, MESSAGES.chunkMissing);
  return { task, r2UploadId: task.r2UploadId };
}

/** 读取未知长度分片：逐块读并严密限长，超限立即取消 */
async function readCapped(request: Request, max: number): Promise<Uint8Array> {
  const body = request.body;
  if (!body) return new Uint8Array(0);
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value || value.byteLength === 0) continue;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {});
      throw new HttpError(413, MESSAGES.chunkTooLarge);
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/** 已知长度分片预检：在开始读体前拒绝空片/超限；返回 null 表示未知长度 */
function chunkLengthOf(headers: Headers): number | null {
  const raw = headers.get('content-length');
  if (raw === null || !/^\d+$/.test(raw)) return null;
  const declared = Number(raw);
  if (!Number.isSafeInteger(declared)) throw new HttpError(413, MESSAGES.chunkTooLarge);
  if (declared === 0) throw new HttpError(422, MESSAGES.chunkEmpty);
  if (declared > CHUNK_SIZE) throw new HttpError(413, MESSAGES.chunkTooLarge);
  return declared;
}

/** 读分片体并完成空片/限长校验（已知长度走原生读取，未知长度走带限长的逐块读） */
async function readChunkBody(request: Request, declared: number | null): Promise<Uint8Array> {
  if (declared !== null) {
    const buf = await request.arrayBuffer();
    if (buf.byteLength === 0) throw new HttpError(422, MESSAGES.chunkEmpty);
    if (buf.byteLength > CHUNK_SIZE) throw new HttpError(413, MESSAGES.chunkTooLarge);
    return new Uint8Array(buf);
  }
  const data = await readCapped(request, CHUNK_SIZE);
  if (data.byteLength === 0) throw new HttpError(422, MESSAGES.chunkEmpty);
  return data;
}

export async function chunkPut(
  env: Env,
  request: Request,
  uploadId: string,
  index: number,
): Promise<{ ok: true; index: number }> {
  if (!Number.isInteger(index) || index < 0) throw new HttpError(422, MESSAGES.chunkIndexInvalid);

  // 长度预检与读体均在实际控制面前启动：拒绝超大/空片时不再消费请求体
  const declared = chunkLengthOf(request.headers);
  const bodyPromise = readChunkBody(request, declared);
  bodyPromise.catch(() => {});

  const { task, r2UploadId } = await requireSession(env, uploadId);
  if (index >= task.totalChunks) throw new HttpError(422, MESSAGES.chunkIndexInvalid);

  const data = await bodyPromise;
  // 同片重传覆盖 etag：R2 只保留最后一次 uploadPart 的结果
  const etag = await uploadMultipartPart(env.FILE_STORE, fileKey(task.code), r2UploadId, index + 1, data);
  // etag 落库与任务刷活合并为一次 D1 batch
  await saveChunkPart(env.DB, task.uploadId, index, etag);
  return { ok: true, index };
}

export async function chunkStatus(
  env: Env,
  uploadId: string,
): Promise<{ uploadId: string; code: string; totalChunks: number; received: number[] }> {
  const { task } = await requireSession(env, uploadId);
  const parts = await listChunkParts(env.DB, task.uploadId);
  return {
    uploadId: task.uploadId,
    code: task.code,
    totalChunks: task.totalChunks,
    received: parts.map((p) => p.partIndex).filter((i) => i >= 0 && i < task.totalChunks),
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

  try {
    const obj = await completeMultipartSession(env.FILE_STORE, key, r2UploadId, parts);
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
    });

    // 落库已成功：清理失败不影响本次上传结果，仅留待 Cron 兜底
    await removeSessionRecord(env.FILE_STORE, task.uploadId);
    await dropChunkRecords(env, task).catch((e) =>
      console.error(JSON.stringify({ event: 'chunk_purge_failed', uploadId: task.uploadId, error: String(e) })),
    );
    return { code: task.code, filename: task.filename, size: obj.size };
  } catch (e) {
    // 会话可能已完结（大小不符）或仍开着（complete 失败）：清理幂等
    await purgeChunkArtifacts(env, task);
    await removeObject(env.FILE_STORE, key);
    await releaseCodeIfUnused(env, task.code);
    throw e;
  }
}

export async function chunkAbort(env: Env, uploadId: string): Promise<{ ok: true }> {
  const task = await getChunkTask(env.DB, uploadId);
  if (task) {
    await purgeChunkArtifacts(env, task);
    await releaseCodeIfUnused(env, task.code);
  }
  return { ok: true };
}

/** 中断 R2 会话（有句柄才可能）+ 清 session 登记对象 + 清 D1 分片记录/任务行；各步独立失败不影响后续清理 */
async function purgeChunkArtifacts(env: Env, task: ChunkTask): Promise<void> {
  if (task.r2UploadId) {
    await abortMultipartSession(env.FILE_STORE, fileKey(task.code), task.r2UploadId).catch((e) =>
      console.error(JSON.stringify({ event: 'chunk_abort_failed', uploadId: task.uploadId, error: String(e) })),
    );
  }
  await removeSessionRecord(env.FILE_STORE, task.uploadId).catch((e) =>
    console.error(JSON.stringify({ event: 'chunk_session_remove_failed', uploadId: task.uploadId, error: String(e) })),
  );
  await dropChunkRecords(env, task).catch((e) =>
    console.error(JSON.stringify({ event: 'chunk_purge_failed', uploadId: task.uploadId, error: String(e) })),
  );
}

/** 只清 D1：分片 etag 与任务行 */
async function dropChunkRecords(env: Env, task: ChunkTask): Promise<void> {
  await deleteChunkParts(env.DB, task.uploadId);
  await deleteChunkTask(env.DB, task.uploadId);
}

/** 已合并但任务残留时，码已归属真实文件，不能再释放（否则与文件抢码） */
async function releaseCodeIfUnused(env: Env, code: string): Promise<void> {
  if (!(await getFileByCode(env.DB, code))) await releaseCode(env.DB, code);
}

/** Cron：回收 6h 未活跃的分片任务并释放取件码 */
export async function cleanupStaleChunks(env: Env): Promise<number> {
  const tasks = await takeStaleChunkTasks(env.DB, CHUNK_STALE_MS);
  for (const task of tasks) {
    try {
      await purgeChunkArtifacts(env, task);
      await releaseCodeIfUnused(env, task.code);
    } catch (e) {
      console.error(JSON.stringify({ event: 'stale_chunk_purge_failed', uploadId: task.uploadId, error: String(e) }));
    }
  }
  return tasks.length;
}

/**
 * Cron：回收“R2 有会话、D1 无任务”的孤儿 multipart。
 * 这些是 D1 记录丢失（重建库/迁移/进程被杀）后无法通过任务行找到的会话，
 * 只能靠 R2 里的 session: 登记对象反查；超过宽限期仍未完成的一律 abort。
 */
export async function cleanupOrphanSessions(
  env: Env,
  graceMs = toInt(env.ORPHAN_SESSION_GRACE_MS, CHUNK_STALE_MS),
): Promise<number> {
  const records = await listSessionRecords(env.FILE_STORE);
  if (!records.length) return 0;

  const now = Date.now();
  let aborted = 0;
  for (const obj of records) {
    if (now - obj.uploaded.getTime() < graceMs) continue;

    const uploadId = obj.key.slice(SESSION_PREFIX.length);
    const task = await getChunkTask(env.DB, uploadId).catch(() => null);
    if (task) continue; // 有任务行：交给 cleanupStaleChunks 按 updated_at 处理

    const record = await getSessionRecord(env.FILE_STORE, uploadId);
    if (record?.r2UploadId) {
      await abortMultipartSession(env.FILE_STORE, record.key, record.r2UploadId).catch((e) =>
        console.error(JSON.stringify({ event: 'orphan_session_abort_failed', uploadId, error: String(e) })),
      );
    }
    await removeSessionRecord(env.FILE_STORE, uploadId);
    aborted += 1;
  }
  return aborted;
}
