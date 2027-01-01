import type { Env, FileRecord, StorageKind } from './types';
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
  availableStorageKinds,
  otherBackend,
  readObjectText,
  storeForBackend,
  type StoreObject,
} from './store';
import { FILE_PREFIX, THUMB_PREFIX } from './utils';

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
  | { status: 'ok'; file: FileRecord; obj: StoreObject; range?: ByteRange }
  | { status: 'maxExceeded'; file: FileRecord }
  | { status: 'rangeNotSatisfiable'; file: FileRecord }
  | { status: 'notFound' };

function ifRangeMatches(value: string, obj: StoreObject): boolean {
  const v = value.trim();
  if (v.startsWith('"') || v.startsWith('W/')) return v === obj.etag;
  const at = Date.parse(v);
  if (Number.isNaN(at)) return false;
  return Math.floor(at / 1000) === Math.floor(obj.uploaded.getTime() / 1000);
}

async function cancelBody(obj: StoreObject): Promise<void> {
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
    allowOssRedirect?: boolean;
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
  if (opts.count && limited && file.downloadCount >= file.maxDownloads) {
    return { status: 'maxExceeded', file };
  }

  const parsed = parseByteRange(opts.rangeHeader, file.size);
  if (parsed === 'unsatisfiable') {
    return { status: 'rangeNotSatisfiable', file };
  }

  let range: ByteRange | undefined = parsed ?? undefined;
  const key = fileKey(code);
  const primary = storeForBackend(env, file.storage);
  const fallbackKind = otherBackend(file.storage, env);
  const getObj = async (r?: ByteRange): Promise<StoreObject | null> => {
    const opt = r ? { offset: r.offset, length: r.length } : undefined;
    const found = await primary.get(key, opt);
    if (found) return found;
    if (!fallbackKind) return null;
    return storeForBackend(env, fallbackKind).get(key, opt);
  };

  let obj: StoreObject | null = null;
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

  if (opts.allowOssRedirect && !range && file.storage === 'oss') {
    const head = await primary.head(key);
    if (head) {
      const counted = countTask ? await countTask : null;
      if (countFailureIsMax && counted === false) return { status: 'maxExceeded', file };
      if (deferCount && opts.defer) {
        opts.defer(incrementDownload(env.DB, code).catch(() => false));
      }
      return {
        status: 'ok',
        file,
        obj: { size: head.size, etag: head.etag, uploaded: head.uploaded, body: null },
      };
    }
  }

  let counted: boolean | null = null;
  if (!obj) {
    const [fetched, result] = await Promise.all([
      getObj(range),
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

  const key = fileKey(file.code);
  const loadObj = async (): Promise<StoreObject | null> => {
    const primary = storeForBackend(env, file.storage);
    const found = await primary.get(key);
    if (found) return found;
    const fallback = otherBackend(file.storage, env);
    return fallback ? storeForBackend(env, fallback).get(key) : null;
  };
  const [obj, counted] = await Promise.all([loadObj(), countTask ?? Promise.resolve(null)]);
  if (!obj) return { status: 'notFound' };
  if (countFailureIsMax && counted === false) {
    await cancelBody(obj);
    return { status: 'maxExceeded' };
  }
  if (deferCount && opts.defer) {
    opts.defer(incrementDownload(env.DB, file.code).catch(() => false));
  }
  return { status: 'ok', text: await readObjectText(obj) };
}

export function buildDownloadResponse(
  file: FileRecord,
  obj: StoreObject,
  isHead: boolean,
  range?: ByteRange,
): Response {
  const headers = new Headers({
    'Content-Type': file.mimeType || 'application/octet-stream',
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes',
    ETag: obj.etag,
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

async function deleteArtifacts(env: Env, file: FileRecord): Promise<void> {
  await storeForBackend(env, file.storage).delete(artifactKeys(file.code));
}

export async function deleteStoredFile(env: Env, file: FileRecord): Promise<void> {
  await deleteArtifacts(env, file);
  await deleteFileRecords(env.DB, [file]);
}

export async function purgeExpiredFiles(env: Env): Promise<number> {
  const expired = await listExpiredFiles(env.DB);
  if (!expired.length) return 0;
  const byStore = new Map<StorageKind, string[]>();
  for (const file of expired) {
    const keys = artifactKeys(file.code);
    if (!byStore.has(file.storage)) byStore.set(file.storage, []);
    byStore.get(file.storage)!.push(...keys);
  }
  for (const [kind, keys] of byStore) await storeForBackend(env, kind).delete(keys);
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
  const store = storeForBackend(env, file.storage);
  try {
    await store.put(thumbKey(code), data, { contentType: 'image/webp' });
  } catch (e) {
    await releaseFileThumb(env.DB, code).catch(() => {});
    await store.delete([thumbKey(code)]);
    throw e;
  }
}

export async function readThumb(env: Env, code: string): Promise<StoreObject | null> {
  if (!code) return null;
  const file = await getFileByCode(env.DB, code);
  if (!file) return null;
  const primary = storeForBackend(env, file.storage);
  const found = await primary.get(thumbKey(code));
  if (found) return found;
  const fallback = otherBackend(file.storage, env);
  return fallback ? storeForBackend(env, fallback).get(thumbKey(code)) : null;
}

export async function cleanupOrphanObjects(env: Env): Promise<{ scanned: number; removed: number }> {
  const kinds = availableStorageKinds(env);
  const listings = await Promise.all(
    kinds.map(async (kind) => {
      const store = storeForBackend(env, kind);
      const [files, thumbs] = await Promise.all([store.list(FILE_PREFIX), store.list(THUMB_PREFIX)]);
      return { kind, store, files, thumbs };
    }),
  );
  const all = listings.flatMap((l) => [...l.files, ...l.thumbs]);
  if (!all.length) return { scanned: 0, removed: 0 };

  const codes = new Set<string>();
  for (const l of listings) {
    for (const obj of l.files) codes.add(stripFilePrefix(obj.key));
    for (const obj of l.thumbs) codes.add(stripThumbPrefix(obj.key));
  }
  const states = await findFileStates(env.DB, [...codes]);
  const now = Date.now();
  const oldEnough = (uploaded: Date) => now - uploaded.getTime() > ORPHAN_GRACE_MS;
  const candidates: { kind: StorageKind; code: string; key: string; type: 'file' | 'thumb' }[] = [];
  for (const l of listings) {
    for (const obj of l.files) {
      const code = stripFilePrefix(obj.key);
      const state = states.get(code);
      if ((!state || state.storage !== l.kind) && oldEnough(obj.uploaded)) {
        candidates.push({ kind: l.kind, code, key: obj.key, type: 'file' });
      }
    }
    for (const obj of l.thumbs) {
      const code = stripThumbPrefix(obj.key);
      const state = states.get(code);
      if ((!state || state.storage !== l.kind || !state.hasThumb) && oldEnough(obj.uploaded)) {
        candidates.push({ kind: l.kind, code, key: obj.key, type: 'thumb' });
      }
    }
  }
  if (!candidates.length) return { scanned: all.length, removed: 0 };

  const latest = await findFileStates(env.DB, [...new Set(candidates.map((c) => c.code))]);
  const orphansByKind = new Map<StorageKind, string[]>();
  for (const c of candidates) {
    const state = latest.get(c.code);
    const ok = c.type === 'file'
      ? !!state && state.storage === c.kind
      : !!state && state.storage === c.kind && state.hasThumb;
    if (ok) continue;
    if (!orphansByKind.has(c.kind)) orphansByKind.set(c.kind, []);
    orphansByKind.get(c.kind)!.push(c.key);
  }
  let removed = 0;
  for (const [kind, keys] of orphansByKind) {
    if (keys.length) {
      await storeForBackend(env, kind).delete(keys);
      removed += keys.length;
    }
  }
  return { scanned: all.length, removed };
}
