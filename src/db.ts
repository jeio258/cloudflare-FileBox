/**
 * 数据层：全部 D1 读写。对外只暴露领域模型（camelCase），
 * 数据库行的 snake_case 形状仅在本文件内出现，避免命名在两套体系间泄漏。
 */

import { CODE_RESERVATION_MS } from './utils';
import type {
  ChunkPart,
  ChunkPartRow,
  ChunkTask,
  ChunkTaskRow,
  DashboardStats,
  FileFilters,
  FileRecord,
  FileRow,
  NewFile,
} from './types';

/** 表结构版本：增删表/列时必须 +1；ensureSchema 据此决定是否补建 */
export const SCHEMA_VERSION = 7;
const SCHEMA_KEY = 'schema_version';

// ===================== 行 → 领域模型 =====================

const toFile = (row: FileRow): FileRecord => ({
  id: row.id,
  code: row.code,
  filename: row.filename,
  size: row.size,
  mimeType: row.mime_type,
  expireAt: row.expire_at,
  downloadCount: row.download_count,
  maxDownloads: row.max_downloads,
  createdAt: row.created_at,
  clientIp: row.ip,
  isText: row.is_text === 1,
  hasThumb: row.has_thumb === 1,
});

const toChunkTask = (row: ChunkTaskRow): ChunkTask => ({
  uploadId: row.upload_id,
  code: row.code,
  filename: row.filename,
  size: row.size,
  totalChunks: row.total_chunks,
  mimeType: row.mime_type,
  expireAt: row.expire_at,
  maxDownloads: row.max_downloads,
  clientIp: row.client_ip,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  r2UploadId: row.r2_upload_id,
  completingAt: row.completing_at ?? 0,
});

const toChunkPart = (row: ChunkPartRow): ChunkPart => ({ partIndex: row.part_index, etag: row.etag });

// ===================== 建表 =====================

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS fc_files (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    filename TEXT NOT NULL,
    size INTEGER NOT NULL DEFAULT 0,
    mime_type TEXT DEFAULT 'application/octet-stream',
    expire_at TEXT NOT NULL,
    download_count INTEGER DEFAULT 0,
    max_downloads INTEGER DEFAULT -1,
    created_at TEXT NOT NULL,
    ip TEXT DEFAULT '',
    is_text INTEGER DEFAULT 0,
    has_thumb INTEGER DEFAULT 0
  )`,
  'CREATE INDEX IF NOT EXISTS idx_fc_code ON fc_files(code)',
  'CREATE INDEX IF NOT EXISTS idx_fc_expire ON fc_files(expire_at)',
  'CREATE TABLE IF NOT EXISTS fc_used_codes (code TEXT PRIMARY KEY, expires_at INTEGER NOT NULL DEFAULT 0)',
  `CREATE TABLE IF NOT EXISTS fc_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS fc_state (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS fc_rate_limits (
    key TEXT PRIMARY KEY,
    count INTEGER NOT NULL,
    window_start INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS fc_chunk_uploads (
    upload_id TEXT PRIMARY KEY,
    code TEXT NOT NULL,
    filename TEXT NOT NULL,
    size INTEGER NOT NULL,
    total_chunks INTEGER NOT NULL,
    mime_type TEXT DEFAULT 'application/octet-stream',
    expire_at TEXT NOT NULL,
    max_downloads INTEGER DEFAULT -1,
    client_ip TEXT DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    r2_upload_id TEXT,
    completing_at INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS fc_chunk_parts (
    upload_id TEXT NOT NULL,
    part_index INTEGER NOT NULL,
    etag TEXT NOT NULL,
    PRIMARY KEY (upload_id, part_index)
  )`,
];

/**
 * 初始化/升级表结构（幂等）。由 ensureSchema 与 Cron 调用。
 * 新表通过 CREATE IF NOT EXISTS 建立；老库缺列通过 ALTER 补齐；
 * 旧布局（token 存设置表、限流存设置表 JSON）在此一次性迁移。
 */
export async function initDB(db: D1Database): Promise<void> {
  const previousVersion = await getSchemaVersion(db);
  for (const sql of SCHEMA_STATEMENTS) await db.prepare(sql).run();

  // 列已存在时 SQLite 报 duplicate column，忽略即可；其它 DDL/迁移错误必须抛出，不能写入新版本号
  const alter = async (sql: string): Promise<boolean> => {
    try {
      await db.prepare(sql).run();
      return true;
    } catch (e) {
      if (!/duplicate column/i.test(String(e))) throw e;
      return false;
    }
  };
  await alter('ALTER TABLE fc_files ADD COLUMN is_text INTEGER DEFAULT 0');
  await alter('ALTER TABLE fc_files ADD COLUMN has_thumb INTEGER DEFAULT 0');
  await alter("ALTER TABLE fc_chunk_uploads ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''");
  await alter('ALTER TABLE fc_chunk_uploads ADD COLUMN r2_upload_id TEXT');
  await alter('ALTER TABLE fc_chunk_uploads ADD COLUMN completing_at INTEGER NOT NULL DEFAULT 0');
  const addedExpiresAt = await alter('ALTER TABLE fc_used_codes ADD COLUMN expires_at INTEGER NOT NULL DEFAULT 0');
  // 仅版本升级/缺列补齐时回填；WHERE expires_at = 0 保证 /api/init 重跑不改动已占用的未来时间
  if (previousVersion < SCHEMA_VERSION || addedExpiresAt) {
    await db
      .prepare('UPDATE fc_used_codes SET expires_at = ? WHERE expires_at = 0')
      .bind(Date.now() + CODE_RESERVATION_MS)
      .run();
  }
  await db
    .prepare(
      "INSERT OR IGNORE INTO fc_state(key, value) SELECT 'admin_token', value FROM fc_settings WHERE key = 'admin_token'",
    )
    .run();
  await db.prepare("DELETE FROM fc_settings WHERE key = 'admin_token'").run();
  await db
    .prepare(
      "INSERT OR IGNORE INTO fc_rate_limits(key, count, window_start) SELECT key, 1, CAST(json_extract(value, '$.windowStart') AS INTEGER) FROM fc_settings WHERE key LIKE '%ratelimit:%'",
    )
    .run();
  await db
    .prepare("DELETE FROM fc_settings WHERE key LIKE 'login_ratelimit:%' OR key LIKE 'upload_ratelimit:%'")
    .run();

  await db
    .prepare('INSERT OR REPLACE INTO fc_settings(key, value) VALUES(?, ?)')
    .bind(SCHEMA_KEY, String(SCHEMA_VERSION))
    .run();
}

/** 读取库内 schema 版本（表缺失或损坏视为 0，触发重建） */
export async function getSchemaVersion(db: D1Database): Promise<number> {
  try {
    const row = await db
      .prepare('SELECT value FROM fc_settings WHERE key = ?')
      .bind(SCHEMA_KEY)
      .first<{ value: string }>();
    return row ? Number(row.value) || 0 : 0;
  } catch {
    return 0;
  }
}

/** 惰性建表：当前 isolate 已确认版本一致则不再查库（入口与 Hono 路径共用） */
let readySchemaVersion: number | null = null;
async function ensureSchema(db: D1Database): Promise<void> {
  if (readySchemaVersion === SCHEMA_VERSION) return;
  if ((await getSchemaVersion(db)) !== SCHEMA_VERSION) await initDB(db);
  readySchemaVersion = SCHEMA_VERSION;
}

/** 惰性建表但失败不阻断请求：记录日志，后续查询会暴露具体错误 */
export async function ensureSchemaSafe(db: D1Database): Promise<void> {
  await ensureSchema(db).catch((e) => {
    console.error(JSON.stringify({ event: 'schema_ensure_failed', error: String(e) }));
  });
}

/** 原子抢维护锁：把 key 从旧值更新为当前时间，成功者才执行清理 */
export async function claimMaintenanceLock(
  db: D1Database,
  key: string,
  intervalMs: number,
): Promise<boolean> {
  const now = Date.now();
  await db.prepare("INSERT OR IGNORE INTO fc_settings(key, value) VALUES(?1, '0')").bind(key).run();
  const res = await db
    .prepare('UPDATE fc_settings SET value = ?1 WHERE key = ?2 AND CAST(value AS INTEGER) <= ?3')
    .bind(now, key, now - intervalMs)
    .run();
  return (res.meta.changes ?? 0) > 0;
}

// ===================== 文件 =====================

export async function getFileByCode(db: D1Database, code: string): Promise<FileRecord | null> {
  const row = await db
    .prepare("SELECT * FROM fc_files WHERE code = ? AND datetime(expire_at) > datetime('now')")
    .bind(code)
    .first<FileRow>();
  return row ? toFile(row) : null;
}

export async function getFileById(db: D1Database, id: number): Promise<FileRecord | null> {
  const row = await db.prepare('SELECT * FROM fc_files WHERE id = ?').bind(id).first<FileRow>();
  return row ? toFile(row) : null;
}

export async function insertFile(db: D1Database, file: NewFile): Promise<void> {
  await db
    .prepare(
      'INSERT INTO fc_files(code, filename, size, mime_type, expire_at, max_downloads, created_at, ip, is_text) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    )
    .bind(
      file.code,
      file.filename,
      file.size,
      file.mimeType,
      file.expireAt,
      file.maxDownloads,
      new Date().toISOString(),
      file.clientIp ?? '',
      file.isText ? 1 : 0,
    )
    .run();
  invalidateStorageUsed();
}

/** 下载计数：已达上限时不递增并返回 false */
export async function incrementDownload(db: D1Database, code: string): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE fc_files SET download_count = download_count + 1
       WHERE code = ? AND (max_downloads < 0 OR download_count < max_downloads)`,
    )
    .bind(code)
    .run();
  return result.meta.changes > 0;
}

/** 首段补计：仅当 download_count = 0 时原子 +1，并发多段只会有一次成功 */
export async function claimFirstDownload(db: D1Database, code: string): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE fc_files SET download_count = download_count + 1
       WHERE code = ? AND download_count = 0 AND (max_downloads < 0 OR download_count < max_downloads)`,
    )
    .bind(code)
    .run();
  return result.meta.changes > 0;
}

const STORAGE_USED_TTL_MS = 5000;
let storageUsedCache: { used: number; at: number } | null = null;

const invalidateStorageUsed = (): void => {
  storageUsedCache = null;
};

/** 全站已用存储（以 D1 实际记录求和，避免计数器漂移；缩略图不计入） */
export async function getStorageUsed(db: D1Database): Promise<number> {
  const now = Date.now();
  if (storageUsedCache && now - storageUsedCache.at < STORAGE_USED_TTL_MS) return storageUsedCache.used;
  const row = await db.prepare('SELECT COALESCE(SUM(size),0) AS used FROM fc_files').first<{ used: number }>();
  const used = row?.used ?? 0;
  storageUsedCache = { used, at: now };
  return used;
}

/** 原子认领缩略图写入权（每文件仅一次，失败方可直接 409，不再“先写后回滚”误删并发缩略图） */
export async function claimFileThumb(db: D1Database, code: string): Promise<boolean> {
  const result = await db
    .prepare(
      "UPDATE fc_files SET has_thumb = 1 WHERE code = ? AND has_thumb = 0 AND datetime(expire_at) > datetime('now')",
    )
    .bind(code)
    .run();
  return (result.meta.changes ?? 0) > 0;
}

/** 缩略图写入失败时归还认领标记 */
export async function releaseFileThumb(db: D1Database, code: string): Promise<void> {
  await db.prepare('UPDATE fc_files SET has_thumb = 0 WHERE code = ? AND has_thumb = 1').bind(code).run();
}

/** 批量删除文件记录并释放取件码（批量语句单事务；不会误解其它仍在文件/分片任务中的码） */
export async function deleteFileRecords(
  db: D1Database,
  records: { id: number; code: string }[],
): Promise<void> {
  if (!records.length) return;
  const BATCH = 25;
  for (let i = 0; i < records.length; i += BATCH) {
    const batch = records.slice(i, i + BATCH);
    const ids = batch.map((f) => f.id);
    const codes = [...new Set(batch.map((f) => f.code))];
    const ph = (n: number) => Array.from({ length: n }, () => '?').join(',');
    await db.batch([
      db.prepare(`DELETE FROM fc_files WHERE id IN (${ph(ids.length)})`).bind(...ids),
      db
        .prepare(
          `DELETE FROM fc_used_codes WHERE code IN (${ph(codes.length)})
             AND NOT EXISTS (SELECT 1 FROM fc_files WHERE code IN (${ph(codes.length)}))
             AND NOT EXISTS (SELECT 1 FROM fc_chunk_uploads WHERE code IN (${ph(codes.length)}))`,
        )
        .bind(...codes, ...codes, ...codes),
    ]);
  }
  invalidateStorageUsed();
}

/** 按取件码删除单条文件记录并释放无主码（上传并行落库失败回滚用） */
export async function deleteFileByCode(db: D1Database, code: string): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM fc_files WHERE code = ?').bind(code),
    db
      .prepare(
        `DELETE FROM fc_used_codes WHERE code = ?
           AND NOT EXISTS (SELECT 1 FROM fc_files WHERE code = ?)
           AND NOT EXISTS (SELECT 1 FROM fc_chunk_uploads WHERE code = ?)`,
      )
      .bind(code, code, code),
  ]);
  invalidateStorageUsed();
}

/** 列出已过期文件记录（先清理 R2 再删记录，避免码复用后被旧清理误删新对象） */
export async function listExpiredFiles(db: D1Database): Promise<FileRecord[]> {
  const rows = await db
    .prepare("SELECT * FROM fc_files WHERE datetime(expire_at) <= datetime('now')")
    .all<FileRow>();
  return (rows.results ?? []).map(toFile);
}

/** 给定取件码，返回 D1 中存在文件记录及其缩略图标记（孤儿对象比对用） */
export async function findFileStates(db: D1Database, codes: string[]): Promise<Map<string, boolean>> {
  const BATCH = 100; // D1 单语句绑定变量上限
  const found = new Map<string, boolean>();
  for (let i = 0; i < codes.length; i += BATCH) {
    const batch = codes.slice(i, i + BATCH);
    const placeholders = batch.map(() => '?').join(',');
    const rows = await db
      .prepare(`SELECT code, has_thumb FROM fc_files WHERE code IN (${placeholders})`)
      .bind(...batch)
      .all<{ code: string; has_thumb: number }>();
    for (const row of rows.results ?? []) found.set(row.code, row.has_thumb === 1);
  }
  return found;
}

// ===================== 取件码占用 =====================

/**
 * 原子抢占/回收取件码（单条 UPSERT）：
 * - code 在 fc_files（含待清理过期行）或 fc_chunk_uploads 中时禁止抢占；
 * - 占用表已有同码且未过期时禁止抢占；已过期且无文件/分片占用时回收并续期；
 * - 无占用记录时新增并写入过期时间。changes === 1 即抢到。
 */
export async function claimCode(
  db: D1Database,
  code: string,
  ttlMs = CODE_RESERVATION_MS,
): Promise<boolean> {
  const now = Date.now();
  const result = await db
    .prepare(
      `INSERT INTO fc_used_codes(code, expires_at)
       SELECT ?1, ?2
       WHERE NOT EXISTS (SELECT 1 FROM fc_files WHERE code = ?1)
         AND NOT EXISTS (SELECT 1 FROM fc_chunk_uploads WHERE code = ?1)
       ON CONFLICT(code) DO UPDATE SET expires_at = excluded.expires_at
       WHERE fc_used_codes.expires_at <= ?3`,
    )
    .bind(code, now + ttlMs, now)
    .run();
  return (result.meta.changes ?? 0) === 1;
}

/** adopt 已预占的码并延长保护期：仅未过期记录可续期，原子 UPDATE */
export async function extendCodeReservation(db: D1Database, code: string, ttlMs: number): Promise<boolean> {
  const now = Date.now();
  const result = await db
    .prepare(
      `UPDATE fc_used_codes SET expires_at = ?1
       WHERE code = ?2 AND expires_at > ?3
         AND NOT EXISTS (SELECT 1 FROM fc_files WHERE code = ?2)
         AND NOT EXISTS (SELECT 1 FROM fc_chunk_uploads WHERE code = ?2)`,
    )
    .bind(now + ttlMs, code, now)
    .run();
  return (result.meta.changes ?? 0) > 0;
}

export async function releaseCode(db: D1Database, code: string): Promise<void> {
  await db.prepare('DELETE FROM fc_used_codes WHERE code = ?').bind(code).run();
}

/** 仅当取件码未被任何文件记录或分片任务占用时释放，供失败回滚使用 */
export async function releaseCodeIfUnused(db: D1Database, code: string): Promise<void> {
  await db
    .prepare(
      `DELETE FROM fc_used_codes WHERE code = ?
         AND NOT EXISTS (SELECT 1 FROM fc_files WHERE code = ?)
         AND NOT EXISTS (SELECT 1 FROM fc_chunk_uploads WHERE code = ?)`,
    )
    .bind(code, code, code)
    .run();
}

/** 取件码是否已被文件记录（含未清理过期行）或其它在途分片任务占用：清理对象前防误删 */
export async function codeInUse(db: D1Database, code: string, excludeUploadId = ''): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 AS ok FROM fc_files WHERE code = ?1
       UNION ALL SELECT 1 AS ok FROM fc_chunk_uploads WHERE code = ?1 AND upload_id != ?2
       LIMIT 1`,
    )
    .bind(code, excludeUploadId)
    .first<{ ok: number }>();
  return Boolean(row?.ok);
}

/** 清理过期且无文件/在途分片占用的取件码（删除中途失败的兜底） */
export async function cleanupUsedCodes(db: D1Database): Promise<number> {
  const result = await db
    .prepare(
      `DELETE FROM fc_used_codes
       WHERE expires_at <= ?
         AND code NOT IN (SELECT code FROM fc_files)
         AND code NOT IN (SELECT code FROM fc_chunk_uploads)`,
    )
    .bind(Date.now())
    .run();
  return result.meta?.changes ?? 0;
}

/** 清理已无对应分片任务的孤立 part 行 */
export async function cleanupOrphanChunkParts(db: D1Database): Promise<number> {
  const result = await db
    .prepare('DELETE FROM fc_chunk_parts WHERE upload_id NOT IN (SELECT upload_id FROM fc_chunk_uploads)')
    .run();
  return result.meta?.changes ?? 0;
}

// ===================== 列表与统计 =====================

const SORT_SQL: Record<string, string> = {
  newest: 'id DESC',
  oldest: 'id ASC',
  largest: 'size DESC',
  smallest: 'size ASC',
  mostDownloaded: 'download_count DESC',
  leastDownloaded: 'download_count ASC',
};

export async function listFiles(
  db: D1Database,
  page: number,
  size: number,
  filters: FileFilters,
): Promise<{ files: FileRecord[]; total: number }> {
  const conditions: string[] = [];
  const args: (string | number)[] = [];

  if (filters.keyword.trim()) {
    conditions.push('filename LIKE ?');
    args.push(`%${filters.keyword.trim()}%`);
  }
  if (filters.dateFrom) {
    conditions.push('date(created_at) >= ?');
    args.push(filters.dateFrom);
  }
  if (filters.dateTo) {
    conditions.push('date(created_at) <= ?');
    args.push(filters.dateTo);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const orderBy = SORT_SQL[filters.sort] ?? SORT_SQL.newest;

  const [rows, countRow] = await Promise.all([
    db
      .prepare(`SELECT * FROM fc_files ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
      .bind(...args, size, (page - 1) * size)
      .all<FileRow>(),
    db.prepare(`SELECT COUNT(*) as count FROM fc_files ${where}`).bind(...args).first<{ count: number }>(),
  ]);
  return { files: (rows.results ?? []).map(toFile), total: countRow?.count ?? 0 };
}

export async function getDashboardStats(db: D1Database): Promise<DashboardStats> {
  const query = (where: string) =>
    db
      .prepare(`SELECT COUNT(*) as count, COALESCE(SUM(size),0) as size FROM fc_files ${where}`)
      .first<{ count: number; size: number }>();

  const [total, today, yesterday] = await Promise.all([
    query(''),
    query("WHERE date(created_at) = date('now')"),
    query("WHERE date(created_at) = date('now', '-1 day')"),
  ]);
  return {
    totalFiles: total?.count ?? 0,
    totalSize: total?.size ?? 0,
    todayCount: today?.count ?? 0,
    todaySize: today?.size ?? 0,
    yesterdayCount: yesterday?.count ?? 0,
    yesterdaySize: yesterday?.size ?? 0,
  };
}

// ===================== 设置（管理员可编辑） =====================

export async function getSettings(db: D1Database, keys: string[]): Promise<Record<string, string>> {
  if (!keys.length) return {};
  const placeholders = keys.map(() => '?').join(',');
  const rows = await db
    .prepare(`SELECT key, value FROM fc_settings WHERE key IN (${placeholders})`)
    .bind(...keys)
    .all<{ key: string; value: string }>();
  const out: Record<string, string> = {};
  for (const row of rows.results ?? []) out[row.key] = row.value;
  return out;
}

export async function getSetting(db: D1Database, key: string): Promise<string | null> {
  const row = await db.prepare('SELECT value FROM fc_settings WHERE key = ?').bind(key).first<{ value: string }>();
  return row?.value ?? null;
}

export async function setSetting(db: D1Database, key: string, value: string): Promise<void> {
  await db.prepare('INSERT OR REPLACE INTO fc_settings(key, value) VALUES(?, ?)').bind(key, value).run();
}

/** 批量写设置（D1 batch 单事务，避免配置更新部分落库） */
export async function setSettings(db: D1Database, entries: { key: string; value: string }[]): Promise<void> {
  if (!entries.length) return;
  await db.batch(
    entries.map((e) => db.prepare('INSERT OR REPLACE INTO fc_settings(key, value) VALUES(?, ?)').bind(e.key, e.value)),
  );
}

// ===================== 会话状态 =====================

export async function getState(db: D1Database, key: string): Promise<string | null> {
  const row = await db.prepare('SELECT value FROM fc_state WHERE key = ?').bind(key).first<{ value: string }>();
  return row?.value ?? null;
}

export async function setState(db: D1Database, key: string, value: string): Promise<void> {
  await db.prepare('INSERT OR REPLACE INTO fc_state(key, value) VALUES(?, ?)').bind(key, value).run();
}

// ===================== 分片任务 =====================

export async function insertChunkTask(db: D1Database, t: ChunkTask): Promise<void> {
  await db
    .prepare(
      'INSERT INTO fc_chunk_uploads(upload_id, code, filename, size, total_chunks, mime_type, expire_at, max_downloads, client_ip, created_at, updated_at, r2_upload_id, completing_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
    )
    .bind(
      t.uploadId,
      t.code,
      t.filename,
      t.size,
      t.totalChunks,
      t.mimeType,
      t.expireAt,
      t.maxDownloads,
      t.clientIp,
      t.createdAt,
      t.updatedAt,
      t.r2UploadId,
      t.completingAt,
    )
    .run();
}

export async function getChunkTask(db: D1Database, uploadId: string): Promise<ChunkTask | null> {
  const row = await db
    .prepare('SELECT * FROM fc_chunk_uploads WHERE upload_id = ?')
    .bind(uploadId)
    .first<ChunkTaskRow>();
  return row ? toChunkTask(row) : null;
}

/** 取出并删除超过宽限期未活跃的分片任务；同事务收尾分片记录与无主码，调用方负责 R2 会话回收 */
export async function takeStaleChunkTasks(db: D1Database, olderThanMs: number): Promise<ChunkTask[]> {
  const cutoff = new Date(Date.now() - olderThanMs).toISOString();
  const rows = await db
    .prepare(
      "SELECT * FROM fc_chunk_uploads WHERE datetime(COALESCE(NULLIF(updated_at, ''), created_at)) <= datetime(?)",
    )
    .bind(cutoff)
    .all<ChunkTaskRow>();
  const tasks = (rows.results ?? []).map(toChunkTask);
  if (!tasks.length) return tasks;

  const BATCH = 25;
  for (let i = 0; i < tasks.length; i += BATCH) {
    const batch = tasks.slice(i, i + BATCH);
    const uploadIds = batch.map((t) => t.uploadId);
    const codes = [...new Set(batch.map((t) => t.code))];
    const ph = (n: number) => Array.from({ length: n }, () => '?').join(',');
    await db.batch([
      db.prepare(`DELETE FROM fc_chunk_parts WHERE upload_id IN (${ph(uploadIds.length)})`).bind(...uploadIds),
      db.prepare(`DELETE FROM fc_chunk_uploads WHERE upload_id IN (${ph(uploadIds.length)})`).bind(...uploadIds),
      db
        .prepare(
          `DELETE FROM fc_used_codes WHERE code IN (${ph(codes.length)})
             AND NOT EXISTS (SELECT 1 FROM fc_files WHERE code IN (${ph(codes.length)}))
             AND NOT EXISTS (SELECT 1 FROM fc_chunk_uploads WHERE code IN (${ph(codes.length)}))`,
        )
        .bind(...codes, ...codes, ...codes),
    ]);
  }
  return tasks;
}

// ===================== 分片 etag =====================

/**
 * 写入分片 etag 并刷活任务：同一 D1 batch 内先校验任务仍存在且未进入合并，
 * 防止任务被清理/abort 后并发 PUT 留下孤立 etag 行。返回 false 表示任务已失效。
 */
export async function saveChunkPart(
  db: D1Database,
  uploadId: string,
  partIndex: number,
  etag: string,
): Promise<boolean> {
  const results = await db.batch([
    db
      .prepare(
        `INSERT OR REPLACE INTO fc_chunk_parts(upload_id, part_index, etag)
         SELECT ?1, ?2, ?3
         WHERE EXISTS (SELECT 1 FROM fc_chunk_uploads WHERE upload_id = ?1 AND completing_at = 0)`,
      )
      .bind(uploadId, partIndex, etag),
    db
      .prepare('UPDATE fc_chunk_uploads SET updated_at = ? WHERE upload_id = ? AND completing_at = 0')
      .bind(new Date().toISOString(), uploadId),
  ]);
  return (results[0]?.meta.changes ?? 0) > 0;
}

/** 原子抢占合并权：同一任务只允许一个 complete 请求收尾，防止并发 abort/删对象竞态 */
export async function claimChunkComplete(db: D1Database, uploadId: string): Promise<boolean> {
  const result = await db
    .prepare(
      'UPDATE fc_chunk_uploads SET completing_at = ?, updated_at = ? WHERE upload_id = ? AND completing_at = 0',
    )
    .bind(Date.now(), new Date().toISOString(), uploadId)
    .run();
  return (result.meta.changes ?? 0) > 0;
}

/** 已上传分片（part_index 升序） */
export async function listChunkParts(db: D1Database, uploadId: string): Promise<ChunkPart[]> {
  const rows = await db
    .prepare('SELECT upload_id, part_index, etag FROM fc_chunk_parts WHERE upload_id = ? ORDER BY part_index')
    .bind(uploadId)
    .all<ChunkPartRow>();
  return (rows.results ?? []).map(toChunkPart);
}

/** 单事务删除分片记录与任务行；releaseCode 时仅当码未被任何文件/分片占用才释放 */
export async function dropChunkRecords(
  db: D1Database,
  uploadId: string,
  code: string,
  releaseCode: boolean,
): Promise<void> {
  // 顺序很重要：同一 batch 事务内先删任务行，再按“未占用文件/分片任务”条件释放码
  const statements: D1PreparedStatement[] = [
    db.prepare('DELETE FROM fc_chunk_parts WHERE upload_id = ?').bind(uploadId),
    db.prepare('DELETE FROM fc_chunk_uploads WHERE upload_id = ?').bind(uploadId),
  ];
  if (releaseCode) {
    statements.push(
      db
        .prepare(
          `DELETE FROM fc_used_codes WHERE code = ?
             AND NOT EXISTS (SELECT 1 FROM fc_files WHERE code = ?)
             AND NOT EXISTS (SELECT 1 FROM fc_chunk_uploads WHERE code = ?)`,
        )
        .bind(code, code, code),
    );
  }
  await db.batch(statements);
}

// ===================== 限流 =====================

/**
 * 固定窗口限流：单条 UPSERT 原子完成"窗口重置或计数 +1"，避免 get-then-set 竞态与两次往返。
 * 限流表异常时降级放行（可用性优先），并记录事件。
 */
export async function checkRateLimit(
  db: D1Database,
  bucket: string,
  ip: string,
  max: number,
  windowMs: number,
): Promise<boolean> {
  try {
    const now = Date.now();
    const row = await db
      .prepare(
        `INSERT INTO fc_rate_limits(key, count, window_start) VALUES(?1, 1, ?2)
         ON CONFLICT(key) DO UPDATE SET
           count = CASE WHEN ?2 - window_start >= ?3 THEN 1 ELSE count + 1 END,
           window_start = CASE WHEN ?2 - window_start >= ?3 THEN ?2 ELSE window_start END
         RETURNING count`,
      )
      .bind(`${bucket}:${ip}`, now, windowMs)
      .first<{ count: number }>();
    return (row?.count ?? 1) <= max;
  } catch (e) {
    console.error(JSON.stringify({ event: 'ratelimit_unavailable', error: String(e) }));
    return true;
  }
}

/** 单条 SQL 回收过期窗口 */
export async function cleanupRateLimits(db: D1Database, windowMs: number): Promise<number> {
  const result = await db
    .prepare('DELETE FROM fc_rate_limits WHERE window_start < ?')
    .bind(Date.now() - windowMs)
    .run();
  return result.meta?.changes ?? 0;
}
