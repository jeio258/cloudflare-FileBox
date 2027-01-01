export const CHUNK_SIZE = 8 * 1024 * 1024;
export const CODE_LENGTH = 5;
export const ADMIN_PAGE_SIZE = 50;
export const DEFAULT_MAX_SIZE = 300 * 1024 * 1024;
export const DEFAULT_EXPIRE_DAYS = 7;
export const MAX_CONFIG_SIZE = 1024 * 1024 * 1024;
export const MAX_CONFIG_EXPIRE_DAYS = 3650;
export const MAX_TOTAL_STORAGE = 10 * 1024 * 1024 * 1024 * 1024;
export const MAX_TEXT_BYTES = 512 * 1024;
export const MAX_TEXT_BODY_BYTES = MAX_TEXT_BYTES * 4 + 64 * 1024;
export const MAX_JSON_BODY_BYTES = 64 * 1024;
export const MAX_THUMB_BYTES = 128 * 1024;
export const MAX_EXPIRE_DAYS = 100 * 365;
export const RATE_WINDOW_MS = 60_000;
export const CODE_RESERVATION_MS = 30 * 60_000;
export const UPLOAD_SESSION_TTL_MS = 30 * 60_000;
export const DOWNLOAD_TOKEN_TTL_MS = 6 * 3_600_000;
export const ADMIN_TOKEN_KEY = 'filebox_admin';
export const ADMIN_TOKEN_MAX_AGE = 86_400;
export const FILE_PREFIX = 'file:';
export const THUMB_PREFIX = 'thumb:';
export const fileKey = (code: string) => `${FILE_PREFIX}${code}`;
export const thumbKey = (code: string) => `${THUMB_PREFIX}${code}`;
export const stripFilePrefix = (key: string) => key.slice(FILE_PREFIX.length);
export const stripThumbPrefix = (key: string) => key.slice(THUMB_PREFIX.length);

export const RATE_LIMITS = {
  upload: { bucket: 'upload', max: 10, message: '上传过于频繁，请稍后再试' },
  login: { bucket: 'login', max: 5, message: '尝试次数过多，请稍后再试' },
  lookup: { bucket: 'lookup', max: 5, message: '查询失败次数过多，请稍后再试' },
} as const;

export type RateKind = keyof typeof RATE_LIMITS;

export const MESSAGES = {
  codeFormat: '取件码必须为 5 位数字',
  codeTaken: '取件码已被占用',
  codeGenerateFailed: '无法生成唯一取件码',
  missingCode: '缺少取件码',
  uploadMissing: '上传任务不存在或已过期',
  uploadPartInvalid: '无效的分片序号',
  uploadPartEmpty: '分片内容为空',
  uploadPartTooLarge: '分片大小超出限制',
  uploadPartMismatch: '分片大小与声明不一致',
  uploadPartMissing: (n: number) => `缺少第 ${n} 片，请先上传`,
  uploadSizeMismatch: (got: number, want: number) => `文件大小与声明不一致（${got} ≠ ${want}）`,
  turnstileRequired: '请先完成人机校验',
  turnstileFailed: '人机校验未通过，请重试',
  uploadDisabled: '游客上传已关闭，请先登录',
  bodyRequired: '请求体不能为空',
  notFound: '文件不存在或已过期',
  maxExceeded: '已达最大下载次数',
  thumbExists: '缩略图已存在',
  thumbEmpty: '缩略图为空',
  thumbTooLarge: '缩略图过大',
  thumbNotWebp: '缩略图必须是 WEBP',
  rangeNotSatisfiable: '请求范围无效',
  textEmpty: '文本内容不能为空',
  textTooLong: (maxKb: number) => `文本过长，最大支持 ${maxKb}KB`,
  invalidFileSize: '无效的文件大小',
  bodyTooLarge: (maxKb: number) => `请求体过大，最大支持 ${maxKb}KB`,
  passwordWrong: '密码错误',
  passwordUnconfigured: '未配置管理员密码：请先配置 ADMIN_PASSWORD',
  unauthorized: '未授权',
  fileMissing: '文件不存在',
  quotaExceeded: (usedMb: number, limitMb: number) => `存储配额不足（已用 ${usedMb}MB / 上限 ${limitMb}MB）`,
  operationFailed: '操作失败',
  internal: '服务器内部错误',
} as const;

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const isHttpError = (e: unknown): e is HttpError => e instanceof HttpError;
export const statusOf = (e: unknown, fallback = 500): number => (isHttpError(e) ? e.status : fallback);
export const publicMessage = (e: unknown, fallback: string): string => {
  if (isHttpError(e)) return e.message;
  console.error(JSON.stringify({ event: 'unexpected_error', error: String(e) }));
  return fallback;
};

export function generateCode(): string {
  const bytes = new Uint8Array(1);
  let code = '';
  while (code.length < CODE_LENGTH) {
    crypto.getRandomValues(bytes);
    if (bytes[0] < 250) code += (bytes[0] % 10).toString();
  }
  return code;
}

export const isValidCode = (code: string): boolean => new RegExp(`^\\d{${CODE_LENGTH}}$`).test(code);

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeFilename(raw: string | undefined, fallback = '未命名'): string {
  let name = raw ?? fallback;
  try {
    name = decodeURIComponent(name);
  } catch {
  }
  name = name.replace(/[\u0000-\u001f\u007f/\\]/g, '').trim().slice(0, 200);
  return name || fallback;
}

export function normalizeMimeType(raw: string | null | undefined): string {
  const v = (raw ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 120);
  return v || 'application/octet-stream';
}

export function summarize(text: string, limit = 50): string {
  const flat = text.replace(/\s+/g, ' ');
  return flat.slice(0, limit) + (flat.length > limit ? '…' : '');
}

export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

export const mbOf = (bytes: number) => Math.floor(bytes / 1024 / 1024);
export const tooLarge = (maxSize: number) => new HttpError(413, `文件过大，最大 ${mbOf(maxSize)}MB`);

export function getClientIp(headers: Headers): string {
  return (
    headers.get('cf-connecting-ip') ??
    headers.get('x-real-ip') ??
    headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    ''
  );
}

const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_SALT = new TextEncoder().encode('filebox-admin-v1');

export async function hashPassword(pwd: string): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey('raw', new TextEncoder().encode(pwd), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: PBKDF2_SALT, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    256,
  );
  return Array.from(new Uint8Array(bits))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function timingSafeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const encoder = new TextEncoder();
  const ab = encoder.encode(a);
  const bb = encoder.encode(b);
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

export function toInt(v: unknown, fallback: number): number {
  const n = typeof v === 'number' ? v : parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

export function toBoundedInt(v: unknown, fallback: number, max: number): number {
  const n = toInt(v, fallback);
  if (n < 1) return fallback;
  return Math.min(n, max);
}

export interface ByteRange {
  offset: number;
  length: number;
}

export function parseByteRange(header: string | null | undefined, size: number): ByteRange | 'unsatisfiable' | null {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!m) return null;
  const [, first, last] = m;
  if (!first && !last) return null;
  if (size <= 0) return 'unsatisfiable';
  if (!first) {
    const suffix = Number(last);
    if (!Number.isSafeInteger(suffix) || suffix < 0) return null;
    if (suffix === 0) return 'unsatisfiable';
    const offset = Math.max(0, size - suffix);
    return { offset, length: size - offset };
  }
  const start = Number(first);
  if (!Number.isSafeInteger(start)) return null;
  if (start >= size) return 'unsatisfiable';
  let end: number;
  if (last === '') end = size - 1;
  else {
    const e = Number(last);
    if (!Number.isSafeInteger(e)) return null;
    if (e < start) return null;
    end = Math.min(e, size - 1);
  }
  return { offset: start, length: end - start + 1 };
}

export function contentDisposition(filename: string): string {
  const fallback = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_') || 'download';
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export function resolveExpire(
  input: Record<string, unknown>,
  config: { defaultExpireDays: number },
): { expireAt: number; maxDownloads: number } {
  const rawValue = input['expire_value'] ?? input['expireValue'] ?? input['expire_days'] ?? input['expireDays'];
  const rawStyle = input['expire_style'] ?? input['expireStyle'];
  const rawMax = input['max_downloads'] ?? input['maxDownloads'];
  const parsed = rawValue === undefined || rawValue === null || rawValue === '' ? config.defaultExpireDays : toInt(rawValue, config.defaultExpireDays);
  const value = Math.min(1_000_000, Math.max(1, parsed || config.defaultExpireDays));
  const style = typeof rawStyle === 'string' ? rawStyle : 'day';
  const now = Date.now();
  const maxMs = MAX_EXPIRE_DAYS * 86_400_000;
  let expireAt: number;
  let maxDownloads = -1;
  if (style === 'minute') expireAt = now + Math.min(Math.max(1, value * 60_000), maxMs);
  else if (style === 'hour') expireAt = now + Math.min(Math.max(1, value * 3_600_000), maxMs);
  else if (style === 'forever') expireAt = now + maxMs;
  else if (style === 'count') {
    expireAt = now + 30 * 86_400_000;
    maxDownloads = Math.min(value, 1_000_000);
  } else expireAt = now + Math.min(Math.max(1, value * 86_400_000), maxMs);
  const explicitMax = toInt(rawMax, -1);
  if (explicitMax >= 0) maxDownloads = Math.min(explicitMax, 1_000_000);
  return { expireAt, maxDownloads };
}
