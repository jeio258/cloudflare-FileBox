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
  thumbKey,
} from './utils';
import { allowRate } from './rate';
import { deleteFileRecord, findExistingCodes, getFileByCode, incrementDownload, markFileThumb } from './db';
import { listFileObjects, putThumbObject, readThumbObject, removeObject, removeObjects } from './storage';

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
  },
): Promise<ShareLookup> {
  if (!code) throw new HttpError(422, MESSAGES.missingCode);

  const file = await getFileByCode(env.DB, code);
  if (!file) {
    // 失败查询按 IP 限流，防 4 位码暴力枚举（策略表见 utils.RATE_LIMITS.lookup）
    if (opts.clientIp && !(await allowRate(env.DB, 'lookup', opts.clientIp))) {
      throw new HttpError(429, RATE_LIMITS.lookup.message);
    }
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

  // 续传（起始偏移 > 0 且该文件已有过计数）不重复计数；首次请求（含 bytes=0-）计一次
  const resumed = !!range && range.offset > 0 && file.downloadCount > 0;
  const countNeeded = opts.count && !opts.isHead && !resumed;

  // 取对象与计数并行，缩短首字节等待
  const [obj0, inc0] = await Promise.all([
    getObj(range),
    countNeeded ? incrementDownload(env.DB, code) : Promise.resolve(null),
  ]);
  let obj = obj0;
  let inc = inc0;
  if (!obj) return { status: 'notFound' };

  // If-Range 不匹配（同一取件码换了对象）：忽略 Range 回完整文件，并按一次新下载计数
  if (range && opts.ifRange && !ifRangeMatches(opts.ifRange, obj)) {
    obj = await getObj();
    if (!obj) return { status: 'notFound' };
    range = undefined;
    if (resumed && opts.count && !opts.isHead) inc = await incrementDownload(env.DB, code);
  }

  if (inc === false) return { status: 'maxExceeded', file, obj };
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

/** 删除文件：先删 R2（主对象 + 缩略图）再删 D1，避免孤儿 */
export async function deleteStoredFile(env: Env, file: FileRecord): Promise<void> {
  try {
    await removeObjects(env.FILE_STORE, [fileKey(file.code), thumbKey(file.code)]);
  } finally {
    await deleteFileRecord(env.DB, file.id);
  }
}

/** 保存浏览器端生成的缩略图（每文件仅一次，不可覆盖） */
export async function saveThumb(env: Env, code: string, data: ArrayBuffer): Promise<void> {
  if (!code) throw new HttpError(422, MESSAGES.missingCode);
  if (data.byteLength === 0) throw new HttpError(422, '缩略图为空');
  if (data.byteLength > MAX_THUMB_BYTES) throw new HttpError(413, '缩略图过大');

  // 只接受真实 WEBP（浏览器端 canvas 输出）：避免任意字节被当作图片长期托管
  const head = new Uint8Array(data.slice(0, 12));
  const isWebp =
    head.length === 12 &&
    String.fromCharCode(head[0], head[1], head[2], head[3]) === 'RIFF' &&
    String.fromCharCode(head[8], head[9], head[10], head[11]) === 'WEBP';
  if (!isWebp) throw new HttpError(415, '缩略图必须是 WEBP');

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
 * 孤儿对象清理：R2 有、D1 无的 file:* 对象。
 * 宽限期内的对象可能是上传中（先写 R2 后写 D1），过早删除会静默丢数据。
 */
export async function cleanupOrphanObjects(env: Env): Promise<{ scanned: number; removed: number }> {
  const objects = await listFileObjects(env.FILE_STORE);
  if (!objects.length) return { scanned: 0, removed: 0 };

  const existing = await findExistingCodes(env.DB, objects.map((o) => stripFilePrefix(o.key)));
  const now = Date.now();
  const orphans = objects
    .filter((o) => !existing.has(stripFilePrefix(o.key)) && now - o.uploaded.getTime() > ORPHAN_GRACE_MS)
    .map((o) => o.key);

  if (orphans.length) await removeObjects(env.FILE_STORE, orphans);
  return { scanned: objects.length, removed: orphans.length };
}
