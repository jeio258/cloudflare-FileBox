/**
 * 读取域：取件码 → 文件 + R2 对象（文件下载与文本分享共用同一解析），
 * 以及删除、孤儿对象清理。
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
  claimFirstDownload,
  deleteFileRecord,
  findExistingCodes,
  getFileByCode,
  incrementDownload,
  markFileThumb,
  takeExpiredFiles,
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
  | { status: 'maxExceeded'; file: FileRecord; obj: R2ObjectBody }
  | { status: 'rangeNotSatisfiable'; file: FileRecord }
  | { status: 'notFound' };

/**
 * 解析取件码。count=true 且非 HEAD 时递增查看/下载计数（达上限返回 maxExceeded）。
 * textOnly=true 时非文本记录视为不存在（文本接口专用）。
 */
/** If-Range 校验：ETag 强匹配，或日期与对象上传时间一致（秒级）；不匹配则忽略 Range 回完整内容 */
function ifRangeMatches(value: string, obj: R2ObjectBody): boolean {
  const v = value.trim();
  if (v.startsWith('"') || v.startsWith('W/')) return v === obj.httpEtag;
  const at = Date.parse(v);
  if (Number.isNaN(at)) return false;
  return Math.floor(at / 1000) === Math.floor(obj.uploaded.getTime() / 1000);
}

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
  if (opts.textOnly && !file.isText) return { status: 'notFound' };

  // 自己解析 Range 并校验：非法/多段忽略（回整文件 200），越界回 416；
  // 不把原始 Range 头交给 R2（无法满足时 R2 抛异常会变成 500）
  const parsed = parseByteRange(opts.rangeHeader, file.size);
  if (parsed === 'unsatisfiable') return { status: 'rangeNotSatisfiable', file };

  let range: ByteRange | undefined = parsed ?? undefined;
  const key = fileKey(code);
  const getObj = (r?: ByteRange) => env.FILE_STORE.get(key, r ? { range: r } : undefined);

  // If-Range 需要先取对象做 ETag 校验（无法并行）；否则与计数并行取对象
  let obj: R2ObjectBody | null = null;
  if (range && opts.ifRange) {
    const probe = await getObj(range);
    if (!probe) return { status: 'notFound' };
    if (ifRangeMatches(opts.ifRange, probe)) {
      obj = probe;
    } else {
      // 对象已变：忽略 Range 回完整文件
      range = undefined;
      obj = await getObj();
      if (!obj) return { status: 'notFound' };
    }
  }

  // 计数策略：
  // - 首次请求（无 Range 或起始 0）：原子严格计数，达上限返回 maxExceeded
  // - 续传段（起始 > 0）：该文件已计过数则不重复计；从未计过（如只请求后缀）则原子补计一次
  // - 不限次数且无 Range 的普通下载：计数丢后台，不阻塞首字节
  let countMode: 'none' | 'increment' | 'claim' | 'defer' = 'none';
  if (opts.count && !opts.isHead) {
    if (range && range.offset > 0) {
      if (file.downloadCount === 0) countMode = 'claim';
    } else if (file.maxDownloads < 0 && !range && opts.defer) {
      countMode = 'defer';
    } else {
      countMode = 'increment';
    }
  }

  if (!obj) {
    const counting =
      countMode === 'increment'
        ? incrementDownload(env.DB, code)
        : countMode === 'claim'
          ? claimFirstDownload(env.DB, code)
          : null;
    const [fetched, counted] = await Promise.all([getObj(range), counting ?? Promise.resolve(null)]);
    if (!fetched) return { status: 'notFound' };
    obj = fetched;
    if (countMode === 'increment' && counted === false) {
      return { status: 'maxExceeded', file, obj };
    }
  } else if (countMode === 'increment') {
    if (!(await incrementDownload(env.DB, code))) return { status: 'maxExceeded', file, obj };
  } else if (countMode === 'claim') {
    await claimFirstDownload(env.DB, code);
  }

  if (countMode === 'defer' && opts.defer) {
    opts.defer(incrementDownload(env.DB, code).catch(() => false));
  }
  return { status: 'ok', file, obj, range };
}

/**
 * 下载响应：RFC 5987 文件名 + 实际长度；HEAD 不带 body。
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

  if (range) {
    headers.set('Content-Length', String(range.length));
    headers.set('Content-Range', `bytes ${range.offset}-${range.offset + range.length - 1}/${file.size}`);
    return new Response(isHead ? null : obj.body, { status: 206, headers });
  }

  headers.set('Content-Length', String(obj.size));
  return new Response(isHead ? null : obj.body, { status: 200, headers });
}

const artifactKeys = (code: string): string[] => [fileKey(code), thumbKey(code)];

/** 删除文件：先删 R2（主对象 + 缩略图）再删 D1，避免孤儿 */
export async function deleteStoredFile(env: Env, file: FileRecord): Promise<void> {
  try {
    await removeObjects(env.FILE_STORE, artifactKeys(file.code));
  } finally {
    await deleteFileRecord(env.DB, file.id);
  }
}

/** 清理过期文件：取走 D1 过期记录后，批量删除 R2 主对象与缩略图 */
export async function purgeExpiredFiles(env: Env): Promise<number> {
  const expired = await takeExpiredFiles(env.DB);
  if (expired.length) {
    await removeObjects(env.FILE_STORE, expired.flatMap((f) => artifactKeys(f.code)));
  }
  return expired.length;
}

/** 保存浏览器端生成的缩略图（每文件仅一次，不可覆盖） */
export async function saveThumb(env: Env, code: string, data: ArrayBuffer): Promise<void> {
  if (!code) throw new HttpError(422, MESSAGES.missingCode);
  if (data.byteLength === 0) throw new HttpError(422, MESSAGES.thumbEmpty);
  if (data.byteLength > MAX_THUMB_BYTES) throw new HttpError(413, MESSAGES.thumbTooLarge);

  // 只接受真实 WEBP（浏览器端 canvas 输出）：避免任意字节被当作图片长期托管
  const head = new Uint8Array(data.slice(0, 12));
  const isWebp =
    head.length === 12 &&
    String.fromCharCode(head[0], head[1], head[2], head[3]) === 'RIFF' &&
    String.fromCharCode(head[8], head[9], head[10], head[11]) === 'WEBP';
  if (!isWebp) throw new HttpError(415, MESSAGES.thumbNotWebp);

  const file = await getFileByCode(env.DB, code);
  if (!file) throw new HttpError(404, MESSAGES.notFound);
  if (file.hasThumb) throw new HttpError(409, MESSAGES.thumbExists);

  await putThumbObject(env.FILE_STORE, code, data);
  const ok = await markFileThumb(env.DB, code);
  if (!ok) {
    await removeObject(env.FILE_STORE, thumbKey(code));
    throw new HttpError(409, MESSAGES.thumbExists);
  }
}

/** 读取缩略图对象（不存在返回 null） */
export async function readThumb(env: Env, code: string): Promise<R2ObjectBody | null> {
  if (!code) return null;
  return readThumbObject(env.FILE_STORE, code);
}

/**
 * 孤儿对象清理：R2 有、D1 无的 file:* 与 thumb:* 对象。
 * 宽限期内的对象可能是上传/缩略图写入中（先写 R2 后写 D1），过早删除会静默丢数据。
 */
export async function cleanupOrphanObjects(env: Env): Promise<{ scanned: number; removed: number }> {
  const [files, thumbs] = await Promise.all([listFileObjects(env.FILE_STORE), listThumbObjects(env.FILE_STORE)]);
  if (!files.length && !thumbs.length) return { scanned: 0, removed: 0 };

  const codes = new Set<string>();
  for (const obj of files) codes.add(stripFilePrefix(obj.key));
  for (const obj of thumbs) codes.add(stripThumbPrefix(obj.key));
  const existing = await findExistingCodes(env.DB, [...codes]);
  const now = Date.now();
  const isOrphan = (code: string, uploaded: Date) =>
    !existing.has(code) && now - uploaded.getTime() > ORPHAN_GRACE_MS;
  const orphans = [
    ...files.filter((o) => isOrphan(stripFilePrefix(o.key), o.uploaded)).map((o) => o.key),
    ...thumbs.filter((o) => isOrphan(stripThumbPrefix(o.key), o.uploaded)).map((o) => o.key),
  ];

  if (orphans.length) await removeObjects(env.FILE_STORE, orphans);
  return { scanned: files.length + thumbs.length, removed: orphans.length };
}
