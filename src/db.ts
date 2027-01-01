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
  FileState,
  NewFile,
} from './types';

export const SCHEMA_VERSION = 8;
const SCHEMA_KEY = 'schema_version';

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
  storage: row.storage === 'oss' ? 'oss' : 'r2',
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
  storage: row.storage === 'oss' ? 'oss' : 'r2',
});

const toChunkPart = (row: ChunkPartRow): ChunkPart => ({ partIndex: row.part_index, etag: row.etag });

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
    has_thumb INTEGER DEFAULT 0,
    storage TEXT NOT NULL DEFAULT 'r2'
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
    completing_at INTEGER NOT NULL DEFAULT 0,
    storage TEXT NOT NULL DEFAULT 'r2'
  )`,
  `CREATE TABLE IF NOT EXISTS fc_chunk_parts (
    upload_id TEXT NOT NULL,
    part_index INTEGER NOT NULL,
    etag TEXT NOT NULL,
    PRIMARY KEY (upload_id, part_index)
  )`,
];

export async function initDB(db: D1Database): Promise<void> {
  const previousVersion = await getSchemaVersion(db);
  for (const sql of SCHEMA_STATEMENTS) await db.prepare(sql).run();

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
  await alter("ALTER TABLE fc_files ADD COLUMN storage TEXT NOT NULL DEFAULT 'r2'");
  await alter("ALTER TABLE fc_chunk_uploads ADD COLUMN storage TEXT NOT NULL DEFAULT 'r2'");
  const addedExpiresAt = await alter('ALTER TABLE fc_used_codes ADD COLUMN expires_at INTEGER NOT NULL DEFAULT 0');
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

let readySchemaVersion: number | null = null;
async function ensureSchema(db: D1Database): Promise<void> {
  if (readySchemaVersion === SCHEMA_VERSION) return;
  if ((await getSchemaVersion(db)) !== SCHEMA_VERSION) await initDB(db);
  readySchemaVersion = SCHEMA_VERSION;
}

export async function ensureSchemaSafe(db: D1Database): Promise<void> {
  await ensureSchema(db).catch((e) => {
    console.error(JSON.stringify({ event: 'schema_ensure_failed', error: String(e) }));
  });
}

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
      'INSERT INTO fc_files(code, filename, size, mime_type, expire_at, max_downloads, created_at, ip, is_text, storage) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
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
      file.storage === 'oss' ? 'oss' : 'r2',
    )
    .run();
  invalidateStorageUsed();
}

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

export async function getStorageUsed(db: D1Database): Promise<number> {
  const now = Date.now();
  if (storageUsedCache && now - storageUsedCache.at < STORAGE_USED_TTL_MS) return storageUsedCache.used;
  const row = await db.prepare('SELECT COALESCE(SUM(size),0) AS used FROM fc_files').first<{ used: number }>();
  const used = row?.used ?? 0;
  storageUsedCache = { used, at: now };
  return used;
}

export async function claimFileThumb(db: D1Database, code: string): Promise<boolean> {
  const result = await db
    .prepare(
      "UPDATE fc_files SET has_thumb = 1 WHERE code = ? AND has_thumb = 0 AND datetime(expire_at) > datetime('now')",
    )
    .bind(code)
    .run();
  return (result.meta.changes ?? 0) > 0;
}

export async function releaseFileThumb(db: D1Database, code: string): Promise<void> {
  await db.prepare('UPDATE fc_files SET has_thumb = 0 WHERE code = ? AND has_thumb = 1').bind(code).run();
}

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

export async function listExpiredFiles(db: D1Database): Promise<FileRecord[]> {
  const rows = await db
    .prepare("SELECT * FROM fc_files WHERE datetime(expire_at) <= datetime('now')")
    .all<FileRow>();
  return (rows.results ?? []).map(toFile);
}

export async function findFileStates(db: D1Database, codes: string[]): Promise<Map<string, FileState>> {
  const BATCH = 100;
  const found = new Map<string, FileState>();
  for (let i = 0; i < codes.length; i += BATCH) {
    const batch = codes.slice(i, i + BATCH);
    const placeholders = batch.map(() => '?').join(',');
    const rows = await db
      .prepare(`SELECT code, has_thumb, storage FROM fc_files WHERE code IN (${placeholders})`)
      .bind(...batch)
      .all<{ code: string; has_thumb: number; storage: string }>();
    for (const row of rows.results ?? []) {
      found.set(row.code, { hasThumb: row.has_thumb === 1, storage: row.storage === 'oss' ? 'oss' : 'r2' });
    }
  }
  return found;
}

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

export async function claimCodes(db: D1Database, codes: string[], ttlMs: number): Promise<boolean> {
  const now = Date.now();
  const results = await db.batch(
    codes.map((code) =>
      db
        .prepare(
          `INSERT INTO fc_used_codes(code, expires_at)
           SELECT ?1, ?2
           WHERE NOT EXISTS (SELECT 1 FROM fc_files WHERE code = ?1)
             AND NOT EXISTS (SELECT 1 FROM fc_chunk_uploads WHERE code = ?1)
           ON CONFLICT(code) DO UPDATE SET expires_at = excluded.expires_at
           WHERE fc_used_codes.expires_at <= ?3`,
        )
        .bind(code, now + ttlMs, now),
    ),
  );
  const ok = results.every((r) => (r.meta.changes ?? 0) === 1);
  if (!ok) await releaseCodesIfUnused(db, codes);
  return ok;
}

export async function releaseCodesIfUnused(db: D1Database, codes: string[]): Promise<void> {
  const BATCH = 25;
  for (let i = 0; i < codes.length; i += BATCH) {
    const batch = codes.slice(i, i + BATCH);
    const ph = batch.map(() => '?').join(',');
    await db
      .prepare(
        `DELETE FROM fc_used_codes WHERE code IN (${ph})
           AND NOT EXISTS (SELECT 1 FROM fc_files WHERE code IN (${ph}))
           AND NOT EXISTS (SELECT 1 FROM fc_chunk_uploads WHERE code IN (${ph}))`,
      )
      .bind(...batch, ...batch, ...batch)
      .run();
  }
}

export async function releaseCode(db: D1Database, code: string): Promise<void> {
  await db.prepare('DELETE FROM fc_used_codes WHERE code = ?').bind(code).run();
}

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

export async function cleanupOrphanChunkParts(db: D1Database): Promise<number> {
  const result = await db
    .prepare('DELETE FROM fc_chunk_parts WHERE upload_id NOT IN (SELECT upload_id FROM fc_chunk_uploads)')
    .run();
  return result.meta?.changes ?? 0;
}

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

export async function setSettings(db: D1Database, entries: { key: string; value: string }[]): Promise<void> {
  if (!entries.length) return;
  await db.batch(
    entries.map((e) => db.prepare('INSERT OR REPLACE INTO fc_settings(key, value) VALUES(?, ?)').bind(e.key, e.value)),
  );
}

export async function getState(db: D1Database, key: string): Promise<string | null> {
  const row = await db.prepare('SELECT value FROM fc_state WHERE key = ?').bind(key).first<{ value: string }>();
  return row?.value ?? null;
}

export async function setState(db: D1Database, key: string, value: string): Promise<void> {
  await db.prepare('INSERT OR REPLACE INTO fc_state(key, value) VALUES(?, ?)').bind(key, value).run();
}

export async function insertChunkTask(db: D1Database, t: ChunkTask): Promise<void> {
  await db
    .prepare(
      'INSERT INTO fc_chunk_uploads(upload_id, code, filename, size, total_chunks, mime_type, expire_at, max_downloads, client_ip, created_at, updated_at, r2_upload_id, completing_at, storage) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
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
      t.storage === 'oss' ? 'oss' : 'r2',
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

export async function claimChunkComplete(db: D1Database, uploadId: string): Promise<boolean> {
  const result = await db
    .prepare(
      'UPDATE fc_chunk_uploads SET completing_at = ?, updated_at = ? WHERE upload_id = ? AND completing_at = 0',
    )
    .bind(Date.now(), new Date().toISOString(), uploadId)
    .run();
  return (result.meta.changes ?? 0) > 0;
}

export async function listChunkParts(db: D1Database, uploadId: string): Promise<ChunkPart[]> {
  const rows = await db
    .prepare('SELECT upload_id, part_index, etag FROM fc_chunk_parts WHERE upload_id = ? ORDER BY part_index')
    .bind(uploadId)
    .all<ChunkPartRow>();
  return (rows.results ?? []).map(toChunkPart);
}

export async function dropChunkRecords(
  db: D1Database,
  uploadId: string,
  code: string,
  releaseCode: boolean,
): Promise<void> {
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

export async function cleanupRateLimits(db: D1Database, windowMs: number): Promise<number> {
  const result = await db
    .prepare('DELETE FROM fc_rate_limits WHERE window_start < ?')
    .bind(Date.now() - windowMs)
    .run();
  return result.meta?.changes ?? 0;
}
