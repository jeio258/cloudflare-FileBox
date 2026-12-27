export interface FileRow {
  id: number;
  code: string;
  filename: string;
  size: number;
  mime_type: string;
  expire_at: string;
  download_count: number;
  max_downloads: number;
  created_at: string;
  ip: string;
  is_text: number;
  has_thumb: number;
}

export interface ChunkTaskRow {
  upload_id: string;
  code: string;
  filename: string;
  size: number;
  total_chunks: number;
  mime_type: string;
  expire_at: string;
  max_downloads: number;
  client_ip: string;
  created_at: string;
  updated_at: string;
  r2_upload_id: string | null;
  completing_at: number;
}

export interface ChunkPartRow {
  upload_id: string;
  part_index: number;
  etag: string;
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
}

export interface ChunkTask {
  uploadId: string;
  code: string;
  filename: string;
  size: number;
  totalChunks: number;
  mimeType: string;
  expireAt: string;
  maxDownloads: number;
  clientIp: string;
  createdAt: string;
  updatedAt: string;
  r2UploadId: string | null;
  completingAt: number;
}

export interface ChunkPart {
  partIndex: number;
  etag: string;
}

export interface NewFile {
  code: string;
  filename: string;
  size: number;
  mimeType: string;
  expireAt: string;
  maxDownloads: number;
  isText?: boolean;
  clientIp?: string;
}

export interface Env {
  DB: D1Database;
  FILE_STORE: R2Bucket;
  ADMIN_PASSWORD?: string;
  ORPHAN_SESSION_GRACE_MS?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;
}

export interface RuntimeConfig {
  maxSize: number;
  defaultExpireDays: number;
  openUpload: boolean;
  maxTotalStorage: number;
  turnstileEnabled: boolean;
  wallpaperUrl: string;
}

export interface ExpireInput {
  expireValue?: string | number | null;
  expireDays?: string | number | null;
  expireStyle?: string | null;
  maxDownloads?: string | number | null;
}

export interface FileFilters {
  keyword: string;
  dateFrom: string;
  dateTo: string;
  sort: string;
}

export interface DashboardStats {
  totalFiles: number;
  totalSize: number;
  todayCount: number;
  todaySize: number;
  yesterdayCount: number;
  yesterdaySize: number;
}
