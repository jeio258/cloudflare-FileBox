import type { Env, R2BucketLike, R2ObjectBodyLike, StorageKind } from './types';
import { createS3Client, s3ConfigOf, type S3Client } from './s3';

export interface StoredHead {
  size: number;
  etag: string;
  uploaded: Date;
}

export interface Storage {
  kind: StorageKind;
  presignPut(key: string): Promise<string | null>;
  presignGet(key: string, filename?: string): Promise<string | null>;
  presignPart(key: string, uploadId: string, partNumber: number): Promise<string | null>;
  initMultipart(key: string, contentType: string): Promise<string>;
  completeMultipart(key: string, uploadId: string, parts: { partNumber: number; etag: string }[]): Promise<void>;
  abortMultipart(key: string, uploadId: string): Promise<void>;
  uploadPart(
    key: string,
    uploadId: string,
    partNumber: number,
    body: ReadableStream | ArrayBuffer | ArrayBufferView,
  ): Promise<string>;
  put(key: string, body: string | ArrayBuffer | ArrayBufferView, contentType: string): Promise<void>;
  head(key: string): Promise<StoredHead | null>;
  delete(keys: string[]): Promise<void>;
  get(key: string, range?: { offset: number; length: number }): Promise<R2ObjectBodyLike | null>;
}

function s3Storage(kind: StorageKind, client: S3Client): Storage {
  return {
    kind,
    presignPut: (key) => client.presignPut(key),
    presignGet: (key, filename) => client.presignGet(key, filename),
    presignPart: (key, uploadId, partNumber) => client.presignPart(key, uploadId, partNumber),
    initMultipart: (key, contentType) => client.initMultipart(key, contentType),
    completeMultipart: (key, uploadId, parts) => client.completeMultipart(key, uploadId, parts),
    abortMultipart: (key, uploadId) => client.abortMultipart(key, uploadId),
    uploadPart: async () => {
      throw new Error('part upload requires object binding');
    },
    put: (key, body, contentType) => client.put(key, body, contentType),
    head: (key) => client.head(key),
    delete: (keys) => client.delete(keys),
    get: async () => null,
  };
}

function r2BindingStorage(bucket: R2BucketLike): Storage {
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
      await bucket.resumeMultipartUpload(key, uploadId).complete(parts);
    },
    abortMultipart: async (key, uploadId) => {
      try {
        await bucket.resumeMultipartUpload(key, uploadId).abort();
      } catch (e) {
        if (!/not\s*found|404|NoSuchUpload/i.test(String(e))) throw e;
      }
    },
    uploadPart: async (key, uploadId, partNumber, body) => {
      const part = await bucket.resumeMultipartUpload(key, uploadId).uploadPart(partNumber, body);
      return part.etag;
    },
    put: async (key, body, contentType) => {
      await bucket.put(key, body, { httpMetadata: { contentType } });
    },
    head: async (key) => {
      const obj = await bucket.head(key);
      return obj ? { size: obj.size, etag: obj.httpEtag, uploaded: obj.uploaded } : null;
    },
    delete: async (keys) => {
      for (let i = 0; i < keys.length; i += 1000) await bucket.delete(keys.slice(i, i + 1000));
    },
    get: (key, range) => bucket.get(key, range ? { range } : undefined),
  };
}

export function primaryStorageKind(env: Env): StorageKind | null {
  return s3ConfigOf(env)?.kind ?? (env.FILE_STORE ? 'r2' : null);
}

export function presignAvailable(env: Env, kind: StorageKind): boolean {
  const cfg = s3ConfigOf(env);
  return Boolean(cfg && cfg.kind === kind);
}

export function storageFor(env: Env, kind: StorageKind): Storage | null {
  const cfg = s3ConfigOf(env);
  if (cfg && cfg.kind === kind) return s3Storage(kind, createS3Client(cfg));
  if (kind === 'r2' && env.FILE_STORE) return r2BindingStorage(env.FILE_STORE);
  return null;
}
