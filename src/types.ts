export type StorageKind = 'oss' | 'r2';

export interface Env {
  DB: D1Database;
  FILE_STORE: R2Bucket;
  ADMIN_PASSWORD?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;
  OSS_BUCKET?: string;
  OSS_REGION?: string;
  OSS_ACCESS_KEY_ID?: string;
  OSS_ACCESS_KEY_SECRET?: string;
  OSS_ENDPOINT?: string;
  STORAGE_BACKEND?: string;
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
  mode: string;
}

export interface UploadPlan {
  uploadId: string;
  code: string;
  storage: StorageKind;
  mode: 'single' | 'multipart';
  uploadUrl?: string;
  partSize: number;
  totalParts: number;
  parts?: { partNumber: number; url: string }[];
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
