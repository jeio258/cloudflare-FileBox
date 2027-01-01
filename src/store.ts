/**
 * 存储门面：R2 绑定与阿里云 OSS（S3 兼容）统一为同一领域接口。
 * OSS_* 四项齐备时走 OSS 预签名直传/直链；否则走 R2 绑定流式。
 * 会话登记对象始终存放在 R2，供 D1 丢失后的孤儿会话回收使用。
 */

import type { Env, StorageKind } from './types';
import { createOssStore, ossConfigOf, type OssStore } from './oss';
import { sessionKey } from './utils';
import { getState, setState } from './db';

type R2PutBody = string | ArrayBuffer | ArrayBufferView | Blob | ReadableStream | null;

export interface StoreObject {
  body: ReadableStream<Uint8Array>;
  size: number;
  etag: string;
  uploaded: Date;
  contentType?: string;
  filename?: string;
  range?: { offset: number; length: number };
}

export interface StoreMeta {
  contentType: string;
  filename?: string;
}

export interface Store {
  kind: 'r2' | 'oss';
  presignPut(key: string, contentType?: string, expiresSec?: number): Promise<string | null>;
  presignGet(key: string, expiresSec?: number): Promise<string | null>;
  presignPart(key: string, uploadId: string, partNumber: number, expiresSec?: number): Promise<string | null>;
  put(key: string, body: string | ArrayBuffer | ArrayBufferView | ReadableStream | null, meta: StoreMeta): Promise<{ size: number }>;
  head(key: string): Promise<{ size: number; etag: string; uploaded: Date } | null>;
  get(key: string, range?: { offset: number; length: number }): Promise<StoreObject | null>;
  delete(keys: string[]): Promise<void>;
  list(prefix: string): Promise<{ key: string; uploaded: Date; size: number }[]>;
  initMultipart(key: string, meta: StoreMeta): Promise<string>;
  completeMultipart(key: string, uploadId: string, parts: { partNumber: number; etag: string }[]): Promise<{ size: number }>;
  abortMultipart(key: string, uploadId: string): Promise<void>;
  uploadPart(key: string, uploadId: string, partNumber: number, data: ReadableStream | ArrayBuffer | ArrayBufferView): Promise<string>;
}

const r2Store = (bucket: R2Bucket): Store => ({
  kind: 'r2',
  presignPut: async () => null,
  presignGet: async () => null,
  presignPart: async () => null,

  async put(key, body, meta) {
    const obj = await bucket.put(key, body as R2PutBody, {
      httpMetadata: { contentType: meta.contentType },
      ...(meta.filename ? { customMetadata: { filename: meta.filename } } : {}),
    });
    return { size: obj.size };
  },

  async head(key) {
    const obj = await bucket.head(key);
    return obj ? { size: obj.size, etag: obj.httpEtag, uploaded: obj.uploaded } : null;
  },

  async get(key, range) {
    const obj = await bucket.get(key, range ? { range } : undefined);
    if (!obj) return null;
    return {
      body: obj.body,
      size: obj.size,
      etag: obj.httpEtag,
      uploaded: obj.uploaded,
      contentType: obj.httpMetadata?.contentType,
      filename: obj.customMetadata?.filename,
      range,
    };
  },

  async delete(keys) {
    for (let i = 0; i < keys.length; i += 1000) await bucket.delete(keys.slice(i, i + 1000));
  },

  async list(prefix) {
    const out: { key: string; uploaded: Date; size: number }[] = [];
    let cursor: string | undefined;
    do {
      const listed = await bucket.list({ prefix, cursor });
      for (const o of listed.objects) out.push({ key: o.key, uploaded: o.uploaded, size: o.size });
      cursor = listed.truncated && listed.cursor ? listed.cursor : undefined;
    } while (cursor);
    return out;
  },

  async initMultipart(key, meta) {
    return (await bucket.createMultipartUpload(key, {
      httpMetadata: { contentType: meta.contentType },
      ...(meta.filename ? { customMetadata: { filename: meta.filename } } : {}),
    })).uploadId;
  },

  async completeMultipart(key, uploadId, parts) {
    const obj = await bucket.resumeMultipartUpload(key, uploadId).complete(parts);
    return { size: obj.size };
  },

  async abortMultipart(key, uploadId) {
    await bucket.resumeMultipartUpload(key, uploadId).abort();
  },

  async uploadPart(key, uploadId, partNumber, data) {
    return (await bucket.resumeMultipartUpload(key, uploadId).uploadPart(partNumber, data)).etag;
  },
});

const ossStore = (oss: OssStore): Store => ({
  kind: 'oss',
  presignPut: (key, _contentType, expiresSec) => oss.presignPut(key, expiresSec),
  presignGet: (key, expiresSec) => oss.presignGet(key, expiresSec),
  presignPart: (key, uploadId, partNumber, expiresSec) => oss.presignPart(key, uploadId, partNumber, expiresSec),

  async head(key) {
    return oss.head(key);
  },

  async put(key, body, meta) {
    if (body === null) throw new Error('Empty upload body');
    const buffered = body instanceof ReadableStream ? await new Response(body).arrayBuffer() : body;
    await oss.put(key, buffered, meta);
    const size = typeof buffered === 'string'
      ? new TextEncoder().encode(buffered).byteLength
      : buffered.byteLength;
    return { size };
  },

  async get(key, range) {
    const obj = await oss.get(key, range);
    if (!obj) return null;
    return {
      body: obj.body,
      size: obj.size,
      etag: obj.etag,
      uploaded: obj.uploaded,
      contentType: obj.contentType,
      filename: obj.filename,
      range,
    };
  },

  delete: (keys) => oss.delete(keys),
  list: (prefix) => oss.list(prefix),
  async initMultipart(key, meta) {
    return oss.initMultipart(key, meta);
  },
  async completeMultipart(key, uploadId, parts) {
    await oss.completeMultipart(key, uploadId, parts);
    const h = await oss.head(key);
    return { size: h?.size ?? 0 };
  },
  abortMultipart: (key, uploadId) => oss.abortMultipart(key, uploadId),
  uploadPart: (key, uploadId, partNumber, data) => oss.uploadPart(key, uploadId, partNumber, data),
});

export async function readObjectText(obj: StoreObject): Promise<string> {
  return new Response(obj.body).text();
}

const METRICS_KEY = 'storage_metrics';
const PROBE_TTL_MS = 30_000;
const PROBE_TIMEOUT_MS = 1_500;

interface BackendMetric {
  latency: number;
  speed: number;
  failures: number;
  at: number;
}

const metrics: Partial<Record<StorageKind, BackendMetric>> = {};
let metricsLoadedAt = 0;
let lastProbeAt = 0;
let probeInFlight: Promise<void> | null = null;

function rawStoreFor(env: Env, backend: StorageKind): Store {
  if (backend === 'oss') {
    const cfg = ossConfigOf(env);
    if (cfg) return ossStore(createOssStore(cfg));
  }
  return r2Store(env.FILE_STORE);
}

export function availableStorageKinds(env: Env): StorageKind[] {
  const kinds: StorageKind[] = ['r2'];
  if (ossConfigOf(env)) kinds.push('oss');
  return kinds;
}

function recordMetric(kind: StorageKind, ms: number, ok: boolean, bytes?: number): void {
  const prev = metrics[kind];
  let speed = prev?.speed ?? 0;
  if (ok && bytes && bytes > 0 && ms > 0) {
    const inst = bytes / (ms / 1000);
    speed = speed > 0 ? speed * 0.6 + inst * 0.4 : inst;
  }
  metrics[kind] = {
    latency: ok ? (prev ? Math.round(prev.latency * 0.6 + ms * 0.4) : Math.round(ms)) : 3000,
    speed,
    failures: ok ? 0 : (prev?.failures ?? 0) + 1,
    at: Date.now(),
  };
}

function scoreOf(kind: StorageKind): number {
  const m = metrics[kind];
  if (!m) return 1_000;
  if (m.failures > 0) return 1_000_000 + m.failures * 5_000;
  if (m.speed > 0) return -m.speed;
  return kind === 'oss' ? 0 : 1;
}

export function recordTransferResult(kind: StorageKind, ok: boolean, bytes = 0, ms = 0): void {
  recordMetric(kind, ms, ok, bytes);
}

function instrument(kind: StorageKind, store: Store): Store {
  const wrap = <T extends (...args: any[]) => Promise<any>>(fn: T): T =>
    ((...args: any[]) => {
      const started = Date.now();
      return Promise.resolve()
        .then(() => fn(...args))
        .then(
          (res) => {
            recordMetric(kind, Date.now() - started, true);
            return res;
          },
          (err) => {
            recordMetric(kind, 3000, false);
            throw err;
          },
        );
    }) as T;
  return {
    ...store,
    presignPut: wrap(store.presignPut),
    presignGet: wrap(store.presignGet),
    presignPart: wrap(store.presignPart),
    put: wrap(store.put),
    head: wrap(store.head),
    get: wrap(store.get),
    delete: wrap(store.delete),
    list: wrap(store.list),
    initMultipart: wrap(store.initMultipart),
    completeMultipart: wrap(store.completeMultipart),
    abortMultipart: wrap(store.abortMultipart),
    uploadPart: wrap(store.uploadPart),
  };
}

export function storeForBackend(env: Env, backend: StorageKind): Store {
  const raw = rawStoreFor(env, backend);
  return instrument(raw.kind, raw);
}

function withTimeout<T>(task: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('storage probe timeout')), ms);
    task.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}

async function loadMetrics(env: Env): Promise<void> {
  if (Date.now() - metricsLoadedAt < PROBE_TTL_MS) return;
  metricsLoadedAt = Date.now();
  try {
    const raw = await getState(env.DB, METRICS_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<Record<StorageKind, BackendMetric>>;
    for (const kind of ['r2', 'oss'] as StorageKind[]) {
      const m = parsed[kind];
      if (m && Number.isFinite(m.latency) && Number.isFinite(m.at)) {
        metrics[kind] = m;
      }
    }
  } catch {
  }
}

export async function probeStorage(env: Env): Promise<void> {
  const kinds = availableStorageKinds(env);
  if (kinds.length < 2) return;
  if (probeInFlight) return probeInFlight;
  if (Date.now() - lastProbeAt < PROBE_TTL_MS && kinds.every((k) => metrics[k])) return;
  lastProbeAt = Date.now();
  probeInFlight = (async () => {
    await Promise.all(kinds.map(async (kind) => {
      const store = rawStoreFor(env, kind);
      const started = Date.now();
      try {
        const probeKey = '__storage_probe__';
        await withTimeout(
          (async () => {
            await store.put(probeKey, '1', { contentType: 'text/plain' });
            await store.delete([probeKey]);
          })(),
          PROBE_TIMEOUT_MS,
        );
        recordMetric(kind, Date.now() - started, true);
      } catch {
        recordMetric(kind, 3000, false);
      }
    }));
    await setState(env.DB, METRICS_KEY, JSON.stringify(metrics)).catch(() => {});
  })().finally(() => { probeInFlight = null; });
  return probeInFlight;
}

export async function chooseStorage(env: Env): Promise<{ kind: StorageKind; store: Store }> {
  const kinds = availableStorageKinds(env);
  if (kinds.length === 1) return { kind: kinds[0], store: storeForBackend(env, kinds[0]) };
  await loadMetrics(env);
  if (probeInFlight) await probeInFlight.catch(() => {});
  if (kinds.some((k) => !metrics[k])) {
    await probeStorage(env).catch(() => {});
  } else if (Date.now() - lastProbeAt > PROBE_TTL_MS) {
    void probeStorage(env).catch(() => {});
  }
  const kind = kinds.slice().sort((a, b) => scoreOf(a) - scoreOf(b))[0];
  return { kind, store: storeForBackend(env, kind) };
}

export function otherBackend(kind: StorageKind, env: Env): StorageKind | null {
  const kinds = availableStorageKinds(env);
  const other = kind === 'r2' ? 'oss' : 'r2';
  return kinds.includes(other) ? other : null;
}


export interface SessionRecord {
  r2UploadId: string;
  key: string;
  code: string;
  backend: 'r2' | 'oss';
}

export async function putSessionRecord(env: Env, uploadId: string, record: SessionRecord): Promise<void> {
  await env.FILE_STORE.put(sessionKey(uploadId), JSON.stringify(record), {
    httpMetadata: { contentType: 'application/json' },
  });
}

export async function getSessionRecord(env: Env, uploadId: string): Promise<SessionRecord | null> {
  const obj = await env.FILE_STORE.get(sessionKey(uploadId));
  if (!obj) return null;
  try {
    const p = JSON.parse(await obj.text()) as Partial<SessionRecord>;
    if (!p.r2UploadId || !p.key || !p.code) return null;
    return { r2UploadId: p.r2UploadId, key: p.key, code: p.code, backend: p.backend === 'oss' ? 'oss' : 'r2' };
  } catch {
    return null;
  }
}

export async function removeSessionRecord(env: Env, uploadId: string): Promise<void> {
  await env.FILE_STORE.delete(sessionKey(uploadId)).catch(() => {});
}

export async function listSessionRecords(env: Env): Promise<{ key: string; uploaded: Date }[]> {
  const out: { key: string; uploaded: Date }[] = [];
  let cursor: string | undefined;
  do {
    const listed = await env.FILE_STORE.list({ prefix: 'session:', cursor });
    for (const o of listed.objects) out.push({ key: o.key, uploaded: o.uploaded });
    cursor = listed.truncated && listed.cursor ? listed.cursor : undefined;
  } while (cursor);
  return out;
}
