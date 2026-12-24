/**
 * 基础设施层：常量、错误类型、纯函数工具。不依赖 D1/R2/Hono。
 */

// ===================== 常量 =====================

/**
 * R2 multipart 单块大小；非尾块必须严格等长（R2 约束），内存峰值即此值。
 * 选 8MiB：满足 R2 multipart 最小 5MiB，1GiB 上限下最多 128 片，远小于 R2 10000 片上限。
 */
export const CHUNK_SIZE = 8 * 1024 * 1024;
/** 分片阈值：与单片大小一致，超过即走多连接分片，弱网下单连接不再拖住中等文件 */
export const CHUNK_THRESHOLD = 8 * 1024 * 1024;
/** 并行 Range 下载门槛与分块大小：与 CHUNK_SIZE 同源，上限独立避免浏览器内存峰值 */
export const DOWNLOAD_PARALLEL_MIN = CHUNK_SIZE;
export const DOWNLOAD_PARALLEL_CHUNK = CHUNK_SIZE;
export const DOWNLOAD_PARALLEL_MAX = 128 * 1024 * 1024;
/** 传输并发与重试策略（前端脚本统一注入）：移动/慢网降低上传并发与进度 DOM 频率，避免抢占弱上行与主线程 */
export const UPLOAD_CONCURRENCY = { slow: 1, mobile: 2, desktop: 3 } as const;
export const UPLOAD_MAX_ATTEMPTS = { slow: 5, mobile: 4, desktop: 3 } as const;
export const DOWNLOAD_CONCURRENCY = { slow: 2, mobile: 3, desktop: 4 } as const;
export const TRANSFER_MAX_ATTEMPTS = 3;
export const TRANSFER_RETRY_BASE_MS = 400;
/** 进度 UI 最小刷新间隔（毫秒）：移动端降低 XHR progress 触发的布局/样式压力 */
export const TRANSFER_PAINT_INTERVAL_MS = 200;
/** 管理后台每页文件数（列表路由与分页模板共用） */
export const ADMIN_PAGE_SIZE = 50;
export const DEFAULT_MAX_SIZE = 300 * 1024 * 1024;
export const DEFAULT_EXPIRE_DAYS = 7;
export const MAX_TEXT_BYTES = 512 * 1024;
/** 文本表单/JSON 请求体上限（覆盖 URL 编码放大与字段开销） */
export const MAX_TEXT_BODY_BYTES = MAX_TEXT_BYTES * 4 + 64 * 1024;
export const MAX_JSON_BODY_BYTES = 64 * 1024;
/** 缩略图上限：浏览器端生成的 webp，不大于 128KB */
export const MAX_THUMB_BYTES = 128 * 1024;
/** 配置项硬上限，防误配 */
export const MAX_CONFIG_SIZE = 1024 * 1024 * 1024;
export const MAX_CONFIG_EXPIRE_DAYS = 3650;

export const RATE_WINDOW_MS = 60_000;

/**
 * 限流策略表：桶名、窗口内上限、超限文案集中在此。
 * 新增受保护动作只在这里加一行，避免桶名与文案散落在各路由。
 */
export const RATE_LIMITS = {
  upload: { bucket: 'upload_ratelimit', max: 10, message: '上传过于频繁，请稍后再试' },
  login: { bucket: 'login_ratelimit', max: 5, message: '尝试次数过多，请稍后再试' },
  /** 失败取件码查询：防 4 位码暴力枚举 */
  lookup: { bucket: 'lookup_ratelimit', max: 5, message: '查询失败次数过多，请稍后再试' },
  /** 批量分配取件码：码只有 1 万个，必须比上传更紧 */
  codes: { bucket: 'codes_ratelimit', max: 3, message: '申请取件码过于频繁，请稍后再试' },
} as const;

export type RateKind = keyof typeof RATE_LIMITS;

/** 对外错误文案的唯一来源，避免同一句话在多个文件里各写一遍 */
export const MESSAGES = {
  codeFormat: '取件码必须为 4 位数字',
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

/** 分片任务无活动多久后回收（put 会刷新活跃时间） */
export const CHUNK_STALE_MS = 6 * 3_600_000;
/** 单上传/adopt 后取件码保护时长：与分片任务回收口径一致 */
export const UPLOAD_RESERVATION_MS = CHUNK_STALE_MS;
/** 批量分配/默认取件码预占时长：覆盖选文件与上传启动前的准备期 */
export const CODE_RESERVATION_MS = 30 * 60_000;
/** 孤儿 R2 对象宽限期：上传先写 R2 后写 D1，过早清理会丢数据 */
export const ORPHAN_GRACE_MS = 3_600_000;

export const ADMIN_TOKEN_KEY = 'admin_token';
export const ADMIN_TOKEN_MAX_AGE = 86_400;
export const ADMIN_MIN_PASSWORD_LEN = 6;

// ===================== R2 key =====================

export const FILE_PREFIX = 'file:';
export const THUMB_PREFIX = 'thumb:';
export const fileKey = (code: string) => `${FILE_PREFIX}${code}`;
export const stripFilePrefix = (key: string) => key.slice(FILE_PREFIX.length);
export const thumbKey = (code: string) => `${THUMB_PREFIX}${code}`;
export const stripThumbPrefix = (key: string) => key.slice(THUMB_PREFIX.length);

/**
 * 分片会话登记对象：`session:{uploadId}` → JSON { r2UploadId, key, code }。
 * R2 的 multipart 会话无法被 Worker 枚举，只有把它登记成一个普通对象，
 * 才能靠 list() 在 D1 记录丢失时仍找回并 abort —— 这是自愈的关键。
 */
export const SESSION_PREFIX = 'session:';
export const sessionKey = (uploadId: string) => `${SESSION_PREFIX}${uploadId}`;

// ===================== 错误 =====================

/** 业务错误：路由层据此决定对外状态码与文案 */
export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const isHttpError = (e: unknown): e is HttpError => e instanceof HttpError;

export const statusOf = (e: unknown, fallback = 500): number => (isHttpError(e) ? e.status : fallback);

/** 仅业务错误可对外暴露文案；未知异常一律用兜底文案 */
export const publicMessage = (e: unknown, fallback: string): string => {
  if (isHttpError(e)) return e.message;
  console.error(JSON.stringify({ event: 'unexpected_error', error: String(e) }));
  return fallback;
};

// ===================== 取件码 =====================

/** 生成 4 位纯数字取件码（拒绝采样，无模偏差） */
export function generateCode(): string {
  const bytes = new Uint8Array(1);
  let code = '';
  while (code.length < 4) {
    crypto.getRandomValues(bytes);
    // 拒绝 250-255，使每个数字等概率（250/10 = 25 个取值）
    if (bytes[0] < 250) code += (bytes[0] % 10).toString();
  }
  return code;
}

export const isValidCode = (code: string): boolean => /^\d{4}$/.test(code);

// ===================== 文本 =====================

/** HTML 转义（含单引号），用于所有插入模板的用户数据 */
export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 文件名规范化：解码（容忍非法编码）→ 去控制字符与路径分隔符 → 截断 */
export function sanitizeFilename(raw: string | undefined, fallback = '未命名'): string {
  let name = raw ?? fallback;
  try {
    name = decodeURIComponent(name);
  } catch {
    /* 保留原始值 */
  }
  name = name.replace(/[\u0000-\u001f\u007f/\\]/g, '').trim().slice(0, 200);
  return name || fallback;
}

/** MIME 类型归一化：去控制字符/换行并限长，非法回退二进制流（防止拼进响应头时报错） */
export function normalizeMimeType(raw: string | null | undefined): string {
  const v = (raw ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 120);
  return v || 'application/octet-stream';
}

/** 文本摘要：折叠空白后截断，用作文本分享的展示标题 */
export function summarize(text: string, limit = 50): string {
  const flat = text.replace(/\s+/g, ' ');
  return flat.slice(0, limit) + (flat.length > limit ? '…' : '');
}

/** 格式化文件大小 */
export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

/** 字节数 → MB 整数（错误文案用） */
export const mbOf = (bytes: number) => Math.floor(bytes / 1024 / 1024);

/** 超限错误的唯一构造处，避免同一文案散落在各上传路径 */
export const tooLarge = (maxSize: number) =>
  new HttpError(413, `文件过大，最大 ${mbOf(maxSize)}MB`);

// ===================== 请求信息 =====================

/** 客户端真实 IP（优先 CF-Connecting-IP，回退代理头） */
export function getClientIp(headers: Headers): string {
  return (
    headers.get('cf-connecting-ip') ??
    headers.get('x-real-ip') ??
    headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    ''
  );
}

const HOSTNAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,61}[a-zA-Z0-9](\.[a-zA-Z0-9][a-zA-Z0-9-]{0,61}[a-zA-Z0-9])*$/;

/**
 * 站点根 URL。仅接受合法主机名（拒绝 IP 与异常值），防止 Host 头注入造成开放重定向；
 * 不合法时回退到请求 origin。
 */
export function getBaseUrl(origin: string, host: string | undefined): string {
  if (!host || !HOSTNAME_RE.test(host)) return origin;
  return `${host.startsWith('localhost') ? 'http' : 'https'}://${host}`;
}

// ===================== 密码 =====================

const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_SALT = new TextEncoder().encode('filecodebox-admin-v1');

/** PBKDF2-SHA256 哈希（固定盐 + 10 万次迭代，抗暴力破解） */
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

/** 常数时间字符串比较，防时序攻击（workers-types 未声明 timingSafeEqual） */
export function timingSafeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const encoder = new TextEncoder();
  const ab = encoder.encode(a);
  const bb = encoder.encode(b);
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

// ===================== 数值解析 =====================

export const toInt = (v: unknown, fallback: number): number => {
  const n = typeof v === 'number' ? v : parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
};

/** 正整数并夹取上限，非法值回落默认 */
export const toBoundedInt = (v: unknown, fallback: number, max: number): number => {
  const n = toInt(v, fallback);
  if (n < 1) return fallback;
  return Math.min(n, max);
};


// ===================== Range 解析 =====================

/** 单段字节范围（已按文件大小校验） */
export interface ByteRange {
  offset: number;
  length: number;
}

/**
 * 解析请求的单个 Range 头（bytes=start-end / start- / -suffix）。
 * 返回 null 表示忽略 Range（未提供、语法非法或多段）：按完整 200 响应；
 * 返回 'unsatisfiable' 表示范围无法满足（越界/空范围）：应回 416。
 * 不把 Range 头原样交给 R2 —— 无法满足时 R2 会抛异常导致 500。
 */
export function parseByteRange(header: string | null | undefined, size: number): ByteRange | 'unsatisfiable' | null {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!m) return null; // 非法或多段 Range：忽略，回完整内容
  const [, first, last] = m;
  if (!first && !last) return null;
  if (size <= 0) return 'unsatisfiable';

  if (!first) {
    // 后缀范围 bytes=-N：取末尾 N 字节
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
    if (e < start) return null; // last-byte-pos < first-byte-pos：该范围无效，忽略
    end = Math.min(e, size - 1);
  }
  return { offset: start, length: end - start + 1 };
}
