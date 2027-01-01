import type { Env, StorageKind } from './types';
import { createS3Client, s3ConfigOf, type S3Client, type S3Config } from './s3';

export interface StoredObjectHead {
  size: number;
  etag: string;
  uploaded: Date;
}

export interface Storage {
  kind: StorageKind;
  presignPut(key: string, expiresSec?: number): Promise<string | null>;
  presignGet(key: string, filename?: string, expiresSec?: number): Promise<string | null>;
  presignPart(key: string, uploadId: string, partNumber: number, expiresSec?: number): Promise<string | null>;
  initMultipart(key: string, contentType: string): Promise<string>;
  completeMultipart(key: string, uploadId: string, parts: { partNumber: number; etag: string }[]): Promise<void>;
  abortMultipart(key: string, uploadId: string): Promise<void>;
  uploadR2Part(key: string, uploadId: string, partNumber: number, body: ReadableStream | ArrayBuffer | Uint8Array): Promise<string>;
  put(key: string, body: string | ArrayBuffer | ArrayBufferView, contentType: string): Promise<void>;
  head(key: string): Promise<StoredObjectHead | null>;
  delete(keys: string[]): Promise<void>;
  list(prefix: string): Promise<{ key: string; uploaded: Date; size: number }[]>;
  getR2(key: string, range?: { offset: number; length: number }): Promise<R2ObjectBody | null>;
}

export function s3For(env: Env, kind: StorageKind): S3Config | null {
  const cfg = s3ConfigOf(env);
  return cfg && cfg.kind === kind ? cfg : null;
}

export function primaryStorageKind(env: Env): StorageKind {
  return s3ConfigOf(env)?.kind ?? 'r2';
}

export function presignAvailable(env: Env, kind: StorageKind): boolean {
  return Boolean(s3For(env, kind));
}

function s3Storage(kind: StorageKind, cfg: S3Config): Storage {
  const client: S3Client = createS3Client(cfg);
  return {
    kind,
    presignPut: (key, expires) => client.presignPut(key, expires),
    presignGet: (key, filename, expires) => client.presignGet(key, filename, expires),
    presignPart: (key, uploadId, partNumber, expires) => client.presignPart(key, uploadId, partNumber, expires),
    initMultipart: (key, contentType) => client.initMultipart(key, contentType),
    completeMultipart: (key, uploadId, parts) => client.completeMultipart(key, uploadId, parts),
    abortMultipart: (key, uploadId) => client.abortMultipart(key, uploadId),
    uploadR2Part: async () => {
      throw new Error('R2 part upload not available in S3 mode');
    },
    put: (key, body, contentType) => client.put(key, body, contentType),
    head: (key) => client.head(key),
    delete: (keys) => client.delete(keys),
    list: (prefix) => client.list(prefix),
    getR2: async () => null,
  };
}

function r2BindingStorage(env: Env): Storage {
  const bucket = env.FILE_STORE;
  return {
    kind: 'r2',
    presignPut: async () => null,
    presignGet: async () => null,
    presignPart: async () => null,
    initMultipart: async (key, contentType) => {
      const upload = await bucket.createMultipartUpload(key, { httpMetadata: { contentType } });
      return upload.uploadId;
    },
    completeMultipart: async (key, uploadId, parts) => {
      const upload = bucket.resumeMultipartUpload(key, uploadId);
      await upload.complete(parts);
    },
    abortMultipart: async (key, uploadId) => {
      const upload = bucket.resumeMultipartUpload(key, uploadId);
      try {
        await upload.abort();
      } catch (e) {
        if (!/not\s*found|404|NoSuchUpload/i.test(String(e))) throw e;
      }
    },
    uploadR2Part: async (key, uploadId, partNumber, body) => {
      const upload = bucket.resumeMultipartUpload(key, uploadId);
      const part = await upload.uploadPart(partNumber, body);
      return part.etag;
    },
    put: async (key, body, contentType) => {
      const raw = typeof body === 'string' ? body : (body as ArrayBuffer | ArrayBufferView);
      await bucket.put(key, raw as unknown as Parameters<R2Bucket['put']>[1], { httpMetadata: { contentType } });
    },
    head: async (key) => {
      const obj = await bucket.head(key);
      return obj ? { size: obj.size, etag: obj.httpEtag, uploaded: obj.uploaded } : null;
    },
    delete: async (keys) => {
      for (let i = 0; i < keys.length; i += 1000) await bucket.delete(keys.slice(i, i + 1000));
    },
    list: async (prefix) => {
      const out: { key: string; uploaded: Date; size: number }[] = [];
      let cursor: string | undefined;
      for (;;) {
        const page = await bucket.list({ prefix, cursor, limit: 1000 });
        for (const obj of page.objects) out.push({ key: obj.key, uploaded: obj.uploaded, size: obj.size });
        if (!page.truncated) break;
        cursor = page.cursor;
      }
      return out;
    },
    getR2: async (key, range) => bucket.get(key, range ? { range } : undefined),
  };
}

export function storageFor(env: Env, kind: StorageKind): Storage {
  const cfg = s3For(env, kind);
  if (cfg) return s3Storage(kind, cfg);
  if (kind === 'oss') throw new Error('OSS not configured');
  return r2BindingStorage(env);
}

export function primaryStorage(env: Env): Storage {
  return storageFor(env, primaryStorageKind(env));
}

