export const CHUNK_SIZE = 8 * 1024 * 1024;
export const CHUNK_THRESHOLD = 8 * 1024 * 1024;
export const DOWNLOAD_PARALLEL_MIN = CHUNK_SIZE;
export const DOWNLOAD_PARALLEL_CHUNK = CHUNK_SIZE;
export const DOWNLOAD_PARALLEL_MAX = 128 * 1024 * 1024;
export const DOWNLOAD_PARALLEL_MOBILE_MIN = 4 * 1024 * 1024;
export const DOWNLOAD_PARALLEL_MOBILE_CHUNK = 2 * 1024 * 1024;
export const DOWNLOAD_PARALLEL_MOBILE_MAX = 48 * 1024 * 1024;
export const UPLOAD_CONCURRENCY = { slow: 1, mobile: 2, desktop: 3 } as const;
export const UPLOAD_LANES_MAX = 4;
export const UPLOAD_SPEED_UP_BPS = 1.5 * 1024 * 1024;
export const UPLOAD_SPEED_DOWN_BPS = 300 * 1024;
export const UPLOAD_MAX_ATTEMPTS = { slow: 5, mobile: 4, desktop: 3 } as const;
export const DOWNLOAD_CONCURRENCY = { slow: 2, mobile: 4, desktop: 4 } as const;
export const TRANSFER_MAX_ATTEMPTS = 3;
export const TRANSFER_RETRY_BASE_MS = 400;
export const TRANSFER_PAINT_INTERVAL_MS = 200;
export const TRANSFER_STALL_MS = 45_000;
export const REQUEST_TIMEOUT_MS = 30_000;
export const ADMIN_PAGE_SIZE = 50;
export const DEFAULT_MAX_SIZE = 300 * 1024 * 1024;
export const DEFAULT_EXPIRE_DAYS = 7;
export const MAX_TEXT_BYTES = 512 * 1024;
export const MAX_TEXT_BODY_BYTES = MAX_TEXT_BYTES * 4 + 64 * 1024;
export const MAX_JSON_BODY_BYTES = 64 * 1024;
export const MAX_THUMB_BYTES = 128 * 1024;
export const MAX_CONFIG_SIZE = 1024 * 1024 * 1024;
export const MAX_CONFIG_EXPIRE_DAYS = 3650;

export const RATE_WINDOW_MS = 60_000;

export const RATE_LIMITS = {
  upload: { bucket: 'upload_ratelimit', max: 10, message: '上传过于频繁，请稍后再试' },
  login: { bucket: 'login_ratelimit', max: 5, message: '尝试次数过多，请稍后再试' },
  lookup: { bucket: 'lookup_ratelimit', max: 5, message: '查询失败次数过多，请稍后再试' },
  codes: { bucket: 'codes_ratelimit', max: 3, message: '申请取件码过于频繁，请稍后再试' },
} as const;

export type RateKind = keyof typeof RATE_LIMITS;

export const MESSAGES = {
  codeFormat: '取件码必须为 5 位数字',
  codeTaken: '取件码已被占用',
  codeNotReserved: '取件码未被预占或已失效',
  codeGenerateFailed: '无法生成唯一取件码',
  missingCode: '缺少取件码',
  chunkMissing: '上传任务不存在或已过期',
  chunkIndexInvalid: '无效的分片序号',
  chunkEmpty: '分片内容为空',
  chunkTooLarge: `分片超过 ${Math.floor(CHUNK_SIZE / 1024 / 1024)}MB`,
  chunkPartMissing: (n: number) => `缺少第 ${n} 片，请先上传`,
  chunkSizeMismatch: (got: number, want: number) => `分片总大小与声明不一致（${got} ≠ ${want}）`,
  chunkPartSizeInvalid: (part: number, got: number, want: number) => `第 ${part} 片大小不正确（${got} ≠ ${want}）`,
  chunkCompleting: '上传任务正在合并或已完成，请稍后重试',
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
  contentLengthRequired: '上传必须带 Content-Length（分块传输请改走分片接口）',
  textEmpty: '文本内容不能为空',
  textTooLong: (maxKb: number) => `文本过长，最大支持 ${maxKb}KB`,
  invalidFileSize: '无效的文件大小',
  bodyTooLarge: (maxKb: number) => `请求体过大，最大支持 ${maxKb}KB`,
  chunkCountMismatch: (expected: number) => `分片数量应为 ${expected}`,
  passwordRequired: '密码不能为空',
  passwordWrong: '密码错误',
  passwordUnconfigured:
    '未配置管理员密码：请先运行 wrangler secret put ADMIN_PASSWORD 后用该密码登录；登录后可在后台或受保护的 /api/admin/password 设置新密码（写入 D1，Secret 移除后仍有效）',
  currentPasswordWrong: '当前密码错误',
  passwordTooShort: (min: number) => `新密码至少 ${min} 位`,
  passwordNotSet: '当前未设置密码，请先登录或配置 Secret',
  unauthorized: '未授权',
  missingFileId: '缺少文件 ID',
  fileMissing: '文件不存在',
  quotaExceeded: (usedMb: number, limitMb: number) => `存储配额不足（已用 ${usedMb}MB / 上限 ${limitMb}MB）`,
  codeCountRange: '数量需为 1 到 20 的整数',
  codeRunFailed: '无法分配足够的连号取件码，请稍后重试',
  operationFailed: '操作失败',
  internal: '服务器内部错误',
} as const;

export const CHUNK_STALE_MS = 6 * 3_600_000;
export const UPLOAD_RESERVATION_MS = CHUNK_STALE_MS;
export const CODE_RESERVATION_MS = 30 * 60_000;
export const ORPHAN_GRACE_MS = 3_600_000;

export const ADMIN_TOKEN_KEY = 'admin_token';
export const ADMIN_TOKEN_MAX_AGE = 86_400;
export const ADMIN_MIN_PASSWORD_LEN = 6;

export const FILE_PREFIX = 'file:';
export const THUMB_PREFIX = 'thumb:';
export const fileKey = (code: string) => `${FILE_PREFIX}${code}`;
export const stripFilePrefix = (key: string) => key.slice(FILE_PREFIX.length);
export const thumbKey = (code: string) => `${THUMB_PREFIX}${code}`;
export const stripThumbPrefix = (key: string) => key.slice(THUMB_PREFIX.length);

export const SESSION_PREFIX = 'session:';
export const sessionKey = (uploadId: string) => `${SESSION_PREFIX}${uploadId}`;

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

export const CODE_LENGTH = 5;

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

export const tooLarge = (maxSize: number) =>
  new HttpError(413, `文件过大，最大 ${mbOf(maxSize)}MB`);

export function getClientIp(headers: Headers): string {
  return (
    headers.get('cf-connecting-ip') ??
    headers.get('x-real-ip') ??
    headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    ''
  );
}

const HOSTNAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,61}[a-zA-Z0-9](\.[a-zA-Z0-9][a-zA-Z0-9-]{0,61}[a-zA-Z0-9])*$/;

export function getBaseUrl(origin: string, host: string | undefined): string {
  if (!host || !HOSTNAME_RE.test(host)) return origin;
  return `${host.startsWith('localhost') ? 'http' : 'https'}://${host}`;
}

const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_SALT = new TextEncoder().encode('filecodebox-admin-v1');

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

export const toInt = (v: unknown, fallback: number): number => {
  const n = typeof v === 'number' ? v : parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
};

export const toBoundedInt = (v: unknown, fallback: number, max: number): number => {
  const n = toInt(v, fallback);
  if (n < 1) return fallback;
  return Math.min(n, max);
};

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
