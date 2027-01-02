export type StorageKind = 'oss' | 'r2';
export type UploadMode = 'single' | 'multipart';

export interface SqlStatement {
  bind(...values: unknown[]): SqlStatement;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ meta: { changes?: number } }>;
}

export interface SqlBatchResult {
  results?: unknown[];
  meta?: { changes?: number };
}

export interface SqlDatabase {
  prepare(sql: string): SqlStatement;
  batch(statements: SqlStatement[]): Promise<SqlBatchResult[]>;
}

export interface R2ObjectBodyLike {
  body: ReadableStream;
  size: number;
  httpEtag: string;
  uploaded: Date;
}

export interface R2MultipartUploadLike {
  uploadId: string;
  uploadPart(partNumber: number, value: ReadableStream | ArrayBuffer | ArrayBufferView): Promise<{ etag: string }>;
  complete(parts: { partNumber: number; etag: string }[]): Promise<unknown>;
  abort(): Promise<void>;
}

export interface R2BucketLike {
  createMultipartUpload(key: string, options?: { httpMetadata?: { contentType?: string } }): Promise<R2MultipartUploadLike>;
  resumeMultipartUpload(key: string, uploadId: string): R2MultipartUploadLike;
  put(
    key: string,
    value: ReadableStream | ArrayBuffer | ArrayBufferView | string | null,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
  head(key: string): Promise<{ size: number; httpEtag: string; uploaded: Date } | null>;
  get(key: string, options?: { range?: { offset: number; length: number } }): Promise<R2ObjectBodyLike | null>;
  delete(keys: string[]): Promise<void>;
}

export interface Env {
  DB: SqlDatabase;
  FILE_STORE?: R2BucketLike;
  ADMIN_PASSWORD?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;
  S3_ENDPOINT?: string;
  S3_BUCKET?: string;
  S3_REGION?: string;
  S3_ACCESS_KEY_ID?: string;
  S3_ACCESS_KEY_SECRET?: string;
  CF_API_TOKEN?: string;
}

export interface FileRecord {
  id: number;
  code: string;
  filename: string;
  size: number;
  mimeType: string;
  expireAt: string;
  downloadCount: number;
  maxDownloads: number;
  createdAt: string;
  clientIp: string;
  isText: boolean;
  hasThumb: boolean;
  storage: StorageKind;
  textBody: string;
}

export interface UploadSession {
  id: string;
  code: string;
  filename: string;
  size: number;
  mimeType: string;
  expireAt: number;
  maxDownloads: number;
  createdAt: number;
  expiresAt: number;
  clientIp: string;
  storage: StorageKind;
  partSize: number;
  totalParts: number;
  remoteUploadId: string;
  mode: UploadMode;
}

export interface UploadPartUrl {
  partNumber: number;
  url: string;
}

export interface UploadPlanBase {
  uploadId: string;
  code: string;
  storage: StorageKind;
  partSize: number;
  totalParts: number;
}

export type UploadPlan =
  | (UploadPlanBase & { mode: 'single'; uploadUrl: string })
  | (UploadPlanBase & { mode: 'multipart'; parts?: UploadPartUrl[] });

export interface UploadPart {
  partNumber: number;
  etag: string;
}

export interface UploadResult {
  code: string;
  filename: string;
  size: number;
}

export interface RuntimeConfig {
  maxSize: number;
  defaultExpireDays: number;
  openUpload: boolean;
  maxTotalStorage: number;
  turnstileEnabled: boolean;
  wallpaperUrl: string;
}

export interface FileFilters {
  keyword: string;
  dateFrom: string;
  dateTo: string;
  sort: string;
}

export interface ConfigPatch {
  maxSize?: number;
  defaultExpireDays?: number;
  openUpload?: boolean;
  maxTotalStorage?: number;
  turnstileEnabled?: boolean;
  wallpaperUrl?: string;
}
