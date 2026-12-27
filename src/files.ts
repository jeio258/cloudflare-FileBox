/**
 * 读取域：取件码 → 文件 + R2 对象（文件下载与文本分享共用同一解析），
 * 以及删除、过期清理、缩略图、孤儿对象清理。
 */

import type { Env, FileRecord } from './types';
import {
  type ByteRange,
  HttpError,
  MAX_THUMB_BYTES,
  MESSAGES,
  ORPHAN_GRACE_MS,
  RATE_LIMITS,
  fileKey,
  parseByteRange,
  stripFilePrefix,
  stripThumbPrefix,
  thumbKey,
} from './utils';
import { allowRate } from './rate';
import {
  claimFileThumb,
  claimFirstDownload,
  deleteFileRecords,
  findFileStates,
  getFileByCode,
  incrementDownload,
  listExpiredFiles,
  releaseFileThumb,
} from './db';
import {
  listFileObjects,
  listThumbObjects,
  putThumbObject,
  readThumbObject,
  removeObject,
  removeObjects,
} from './storage';

/** 达查看上限的文本：标题遮蔽，避免正文被拒读而标题仍泄露 */
export function displayFilename(file: {
  isText: boolean;
  maxDownloads: number;
  downloadCount: number;
  filename: string;
}): string {
  return file.isText && file.maxDownloads >= 0 && file.downloadCount >= file.maxDownloads ? '***' : file.filename;
}

/** 416 响应：Range 越界时统一附带 Content-Range 与 Accept-Ranges */
export function rangeNotSatisfiableResponse(size: number): Response {
  return new Response(null, {
    status: 416,
    headers: { 'Content-Range': `bytes */${size}`, 'Accept-Ranges': 'bytes' },
  });
}

/** 缺失取件码按 IP 限流，防 4 位码暴力枚举（策略表见 utils.RATE_LIMITS.lookup） */
export async function assertLookupAllowed(env: Env, clientIp?: string): Promise<void> {
  if (clientIp && !(await allowRate(env.DB, 'lookup', clientIp))) {
    throw new HttpError(429, RATE_LIMITS.lookup.message);
  }
}

export type ShareLookup =
  | { status: 'ok'; file: FileRecord; obj: R2ObjectBody; range?: ByteRange }
  | { status: 'maxExceeded'; file: FileRecord }
  | { status: 'rangeNotSatisfiable'; file: FileRecord }
  | { status: 'notFound' };

/** If-Range 校验：ETag 强匹配，或日期与对象上传时间一致（秒级）；不匹配则忽略 Range 回完整内容 */
function ifRangeMatches(value: string, obj: R2ObjectBody): boolean {
  const v = value.trim();
  if (v.startsWith('"') || v.startsWith('W/')) return v === obj.httpEtag;
  const at = Date.parse(v);
  if (Number.isNaN(at)) return false;
  return Math.floor(at / 1000) === Math.floor(obj.uploaded.getTime() / 1000);
}

async function cancelBody(obj: R2ObjectBody): Promise<void> {
  await obj.body?.cancel().catch(() => {});
}

export type CountMode = 'none' | 'increment' | 'claim' | 'defer';

/**
 * 计数唯一判定：
 * - 限次文件：每个数据请求都严格原子 +1，忽略续传标记（Range 偏移无法绕过上限）；
 * - 不限次文件：一次逻辑下载只计一次；同一次下载的续传/重试/回退请求带 continuation 时跳过；
 *   无 Range 且调用方可 defer 时丢后台，无 Range 或 Range 从 0 起时同步 +1，
 *   Range 偏移 > 0 且从未计过（外部续传/后缀请求）时原子补计一次。
 */
export function countModeOf(
  file: Pick<FileRecord, 'maxDownloads' | 'downloadCount'>,
  opts: {
    count: boolean;
    isHead: boolean;
    range?: ByteRange;
    continuation?: boolean;
    hasDefer: boolean;
  },
): CountMode {
  if (!opts.count || opts.isHead) return 'none';
  if (file.maxDownloads >= 0) return 'increment';
  if (opts.continuation) return 'none';
  if (!opts.range) return opts.hasDefer ? 'defer' : 'increment';
  if (opts.range.offset === 0) return 'increment';
  return file.downloadCount === 0 ? 'claim' : 'none';
}

/**
 * 解析取件码。count=true 且非 HEAD 时按 countModeOf 计数：
 * 限次文件严格每请求计数；不限次文件分段去重，续传/重试/回退（continuation）不再重复计数。
 * HEAD 不计数，但上限已满时与 GET 一样返回 maxExceeded；textOnly=true 时非文本记录视为不存在。
 */
export async function resolveShare(
  env: Env,
  code: string,
  opts: {
    count: boolean;
    isHead: boolean;
    textOnly?: boolean;
    clientIp?: string;
    rangeHeader?: string | null;
    ifRange?: string | null;
    /** 同一次逻辑下载的续传/重试/回退请求：仅对不限次数文件生效 */
    continuation?: boolean;
    /** 计数可丢后台时（ctx.waitUntil）的调度器 */
    defer?: (task: Promise<unknown>) => void;
  },
): Promise<ShareLookup> {
  if (!code) throw new HttpError(422, MESSAGES.missingCode);

  const file = await getFileByCode(env.DB, code);
  if (!file) {
    await assertLookupAllowed(env, opts.clientIp);
    return { status: 'notFound' };
  }
  if (opts.textOnly && !file.isText) {
    await assertLookupAllowed(env, opts.clientIp);
    return { status: 'notFound' };
  }

  const limited = file.maxDownloads >= 0;
  // 上限已满时在读取 R2 之前直接拒绝（HEAD 同样反映状态）；写操作计数原子失败也会兜底
  if (opts.count && limited && file.downloadCount >= file.maxDownloads) {
    return { status: 'maxExceeded', file };
  }

  // 自己解析 Range 并校验：非法/多段忽略（回整文件 200），越界回 416；
  // 不把原始 Range 头交给 R2（无法满足时 R2 抛异常会变成 500）
  const parsed = parseByteRange(opts.rangeHeader, file.size);
  if (parsed === 'unsatisfiable') return { status: 'rangeNotSatisfiable', file };

  let range: ByteRange | undefined = parsed ?? undefined;
  const key = fileKey(code);
  const getObj = (r?: ByteRange) => env.FILE_STORE.get(key, r ? { range: r } : undefined);

  // If-Range 需要先取对象做 ETag 校验（无法并行）；不匹配时取消探测对象再取完整对象
  let obj: R2ObjectBody | null = null;
  if (range && opts.ifRange) {
    const probe = await getObj(range);
    if (!probe) return { status: 'notFound' };
    if (ifRangeMatches(opts.ifRange, probe)) {
      obj = probe;
    } else {
      await cancelBody(probe);
      range = undefined;
      obj = await getObj();
      if (!obj) return { status: 'notFound' };
    }
  }

  const mode = countModeOf(file, {
    count: opts.count,
    isHead: opts.isHead,
    range,
    continuation: Boolean(opts.continuation),
    hasDefer: Boolean(opts.defer),
  });
  let countTask: Promise<boolean> | null = null;
  let countFailureIsMax = false;
  let deferCount = false;
  if (mode === 'increment') {
    countTask = incrementDownload(env.DB, code);
    countFailureIsMax = limited;
  } else if (mode === 'claim') {
    countTask = claimFirstDownload(env.DB, code);
  } else if (mode === 'defer') {
    deferCount = true;
  }

  let counted: boolean | null = null;
  if (!obj) {
    const [fetched, result] = await Promise.all([getObj(range), countTask ?? Promise.resolve(null)]);
    if (!fetched) return { status: 'notFound' };
    obj = fetched;
    counted = result;
  } else if (countTask) {
    counted = await countTask;
  }

  if (countFailureIsMax && counted === false) {
    await cancelBody(obj);
    return { status: 'maxExceeded', file };
  }
  if (deferCount && opts.defer) {
    opts.defer(incrementDownload(env.DB, code).catch(() => false));
  }
  return { status: 'ok', file, obj, range };
}

export type TextView =
  | { status: 'ok'; text: string }
  | { status: 'maxExceeded' }
  | { status: 'notFound' };

/**
 * 文本取件页专用：一次请求内完成“上限判断 + 计数 + 读取 R2 正文”，
 * 正文直接内联进页面，避免页面加载后再二次请求 /api/text/:code。
 * objPromise 可由调用方与 D1 查询并行预取；未提供时自行读取。
 */
export async function loadTextView(
  env: Env,
  file: FileRecord,
  opts: {
    defer?: (task: Promise<unknown>) => void;
    objPromise?: Promise<R2ObjectBody | null>;
  } = {},
): Promise<TextView> {
  const limited = file.maxDownloads >= 0;
  if (limited && file.downloadCount >= file.maxDownloads) return { status: 'maxExceeded' };

  const mode = countModeOf(file, {
    count: true,
    isHead: false,
    continuation: false,
    hasDefer: Boolean(opts.defer),
  });
  let countTask: Promise<boolean> | null = null;
  let countFailureIsMax = false;
  let deferCount = false;
  if (mode === 'increment') {
    countTask = incrementDownload(env.DB, file.code);
    countFailureIsMax = limited;
  } else if (mode === 'defer') {
    deferCount = true;
  }

  const objPromise = opts.objPromise ?? env.FILE_STORE.get(fileKey(file.code));
  const [obj, counted] = await Promise.all([objPromise, countTask ?? Promise.resolve(null)]);
  if (!obj) return { status: 'notFound' };
  if (countFailureIsMax && counted === false) {
    await cancelBody(obj);
    return { status: 'maxExceeded' };
  }
  if (deferCount && opts.defer) {
    opts.defer(incrementDownload(env.DB, file.code).catch(() => false));
  }
  return { status: 'ok', text: await obj.text() };
}

/**
 * 下载响应：RFC 5987 文件名 + 实际长度；HEAD 不带 body（并取消未消费的 R2 流）。
 * 带已校验的 Range 时回 206 + Content-Range；ETag / Last-Modified 供浏览器断点续传校验。
 */
export function buildDownloadResponse(
  file: FileRecord,
  obj: R2ObjectBody,
  isHead: boolean,
  range?: ByteRange,
): Response {
  const headers = new Headers({
    'Content-Type': file.mimeType || 'application/octet-stream',
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes',
    ETag: obj.httpEtag,
    'Last-Modified': obj.uploaded.toUTCString(),
  });

  if (isHead) void cancelBody(obj);

  if (range) {
    headers.set('Content-Length', String(range.length));
    headers.set('Content-Range', `bytes ${range.offset}-${range.offset + range.length - 1}/${file.size}`);
    return new Response(isHead ? null : obj.body, { status: 206, headers });
  }

  headers.set('Content-Length', String(obj.size));
  return new Response(isHead ? null : obj.body, { status: 200, headers });
}

const artifactKeys = (code: string): string[] => [fileKey(code), thumbKey(code)];

/** 删除文件：先删 R2（主对象 + 缩略图）再删 D1，避免码复用后误删新对象 */
export async function deleteStoredFile(env: Env, file: FileRecord): Promise<void> {
  await removeObjects(env.FILE_STORE, artifactKeys(file.code));
  await deleteFileRecords(env.DB, [file]);
}

/** 清理过期文件：先删 R2 再删 D1/释放码，防止清理期间码被复用误删新对象 */
export async function purgeExpiredFiles(env: Env): Promise<number> {
  const expired = await listExpiredFiles(env.DB);
  if (!expired.length) return 0;
  await removeObjects(env.FILE_STORE, expired.flatMap((f) => artifactKeys(f.code)));
  await deleteFileRecords(env.DB, expired);
  return expired.length;
}

/** 保存浏览器端生成的缩略图（每文件仅一次，不可覆盖）：先原子认领 D1 标记，再写 R2 */
export async function saveThumb(env: Env, code: string, data: Uint8Array): Promise<void> {
  if (!code) throw new HttpError(422, MESSAGES.missingCode);
  if (data.byteLength === 0) throw new HttpError(422, MESSAGES.thumbEmpty);
  if (data.byteLength > MAX_THUMB_BYTES) throw new HttpError(413, MESSAGES.thumbTooLarge);

  // 只接受真实 WEBP（浏览器端 canvas 输出）：避免任意字节被当作图片长期托管
  const head = data.subarray(0, 12);
  const isWebp =
    head.length === 12 &&
    String.fromCharCode(head[0], head[1], head[2], head[3]) === 'RIFF' &&
    String.fromCharCode(head[8], head[9], head[10], head[11]) === 'WEBP';
  if (!isWebp) throw new HttpError(415, MESSAGES.thumbNotWebp);

  const file = await getFileByCode(env.DB, code);
  if (!file) throw new HttpError(404, MESSAGES.notFound);
  if (file.hasThumb) throw new HttpError(409, MESSAGES.thumbExists);

  if (!(await claimFileThumb(env.DB, code))) throw new HttpError(409, MESSAGES.thumbExists);
  try {
    await putThumbObject(env.FILE_STORE, code, data);
  } catch (e) {
    await releaseFileThumb(env.DB, code).catch(() => {});
    await removeObject(env.FILE_STORE, thumbKey(code));
    throw e;
  }
}

/** 读取缩略图对象（不存在返回 null） */
export async function readThumb(env: Env, code: string): Promise<R2ObjectBody | null> {
  if (!code) return null;
  return readThumbObject(env.FILE_STORE, code);
}

/**
 * 孤儿对象清理：R2 有、D1 无的 file:* 与 thumb:* 对象。
 * 宽限期内的对象可能是上传/缩略图写入中（先写 R2 后写 D1），过早删除会静默丢数据；
 * 删除前再次查 D1，收窄“清理期间恰好写入新对象”的竞态。
 */
export async function cleanupOrphanObjects(env: Env): Promise<{ scanned: number; removed: number }> {
  const [files, thumbs] = await Promise.all([listFileObjects(env.FILE_STORE), listThumbObjects(env.FILE_STORE)]);
  if (!files.length && !thumbs.length) return { scanned: 0, removed: 0 };

  const codes = new Set<string>();
  for (const obj of files) codes.add(stripFilePrefix(obj.key));
  for (const obj of thumbs) codes.add(stripThumbPrefix(obj.key));
  const states = await findFileStates(env.DB, [...codes]);
  const now = Date.now();
  const oldEnough = (uploaded: Date) => now - uploaded.getTime() > ORPHAN_GRACE_MS;

  const candidates: { code: string; key: string; kind: 'file' | 'thumb' }[] = [];
  for (const obj of files) {
    const code = stripFilePrefix(obj.key);
    if (!states.has(code) && oldEnough(obj.uploaded)) candidates.push({ code, key: obj.key, kind: 'file' });
  }
  for (const obj of thumbs) {
    const code = stripThumbPrefix(obj.key);
    if (states.get(code) !== true && oldEnough(obj.uploaded)) candidates.push({ code, key: obj.key, kind: 'thumb' });
  }
  if (!candidates.length) return { scanned: files.length + thumbs.length, removed: 0 };

  const latest = await findFileStates(env.DB, [...new Set(candidates.map((c) => c.code))]);
  const orphans = candidates
    .filter((c) => (c.kind === 'file' ? !latest.has(c.code) : latest.get(c.code) !== true))
    .map((c) => c.key);
  if (orphans.length) await removeObjects(env.FILE_STORE, orphans);
  return { scanned: files.length + thumbs.length, removed: orphans.length };
}
