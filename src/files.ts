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

export function displayFilename(file: {
  isText: boolean;
  maxDownloads: number;
  downloadCount: number;
  filename: string;
}): string {
  return file.isText && file.maxDownloads >= 0 && file.downloadCount >= file.maxDownloads ? '***' : file.filename;
}

export function rangeNotSatisfiableResponse(size: number): Response {
  return new Response(null, {
    status: 416,
    headers: { 'Content-Range': `bytes */${size}`, 'Accept-Ranges': 'bytes' },
  });
}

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
    continuation?: boolean;
    defer?: (task: Promise<unknown>) => void;
    objPromise?: Promise<R2ObjectBody | null>;
  },
): Promise<ShareLookup> {
  const discardPrefetch = () => {
    void opts.objPromise?.then((o) => o?.body?.cancel()).catch(() => {});
  };
  if (!code) throw new HttpError(422, MESSAGES.missingCode);

  const file = await getFileByCode(env.DB, code);
  if (!file) {
    await assertLookupAllowed(env, opts.clientIp);
    return { status: 'notFound' };
  }
  if (opts.textOnly && !file.isText) {
    discardPrefetch();
    await assertLookupAllowed(env, opts.clientIp);
    return { status: 'notFound' };
  }

  const limited = file.maxDownloads >= 0;
  if (opts.count && limited && file.downloadCount >= file.maxDownloads) {
    discardPrefetch();
    return { status: 'maxExceeded', file };
  }

  const parsed = parseByteRange(opts.rangeHeader, file.size);
  if (parsed === 'unsatisfiable') {
    discardPrefetch();
    return { status: 'rangeNotSatisfiable', file };
  }

  let range: ByteRange | undefined = parsed ?? undefined;
  const key = fileKey(code);
  const getObj = (r?: ByteRange) => env.FILE_STORE.get(key, r ? { range: r } : undefined);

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
    const [fetched, result] = await Promise.all([
      range ? getObj(range) : (opts.objPromise ?? getObj()),
      countTask ?? Promise.resolve(null),
    ]);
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

export async function deleteStoredFile(env: Env, file: FileRecord): Promise<void> {
  await removeObjects(env.FILE_STORE, artifactKeys(file.code));
  await deleteFileRecords(env.DB, [file]);
}

export async function purgeExpiredFiles(env: Env): Promise<number> {
  const expired = await listExpiredFiles(env.DB);
  if (!expired.length) return 0;
  await removeObjects(env.FILE_STORE, expired.flatMap((f) => artifactKeys(f.code)));
  await deleteFileRecords(env.DB, expired);
  return expired.length;
}

export async function saveThumb(env: Env, code: string, data: Uint8Array): Promise<void> {
  if (!code) throw new HttpError(422, MESSAGES.missingCode);
  if (data.byteLength === 0) throw new HttpError(422, MESSAGES.thumbEmpty);
  if (data.byteLength > MAX_THUMB_BYTES) throw new HttpError(413, MESSAGES.thumbTooLarge);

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

export async function readThumb(env: Env, code: string): Promise<R2ObjectBody | null> {
  if (!code) return null;
  return readThumbObject(env.FILE_STORE, code);
}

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
