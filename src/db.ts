import type { FileRecord, FileFilters, RuntimeConfig, StorageKind, UploadSession } from './types';
import { HttpError, MESSAGES } from './utils';

interface FileDbRow {
  id: number;
  code: string;
  name: string;
  size: number;
  mime: string;
  expire_at: number;
  max_downloads: number;
  downloads: number;
  created_at: number;
  ip: string;
  is_text: number;
  has_thumb: number;
  storage: string;
  text_body: string;
}

interface UploadDbRow {
  id: string;
  code: string;
  name: string;
  size: number;
  mime: string;
  expire_at: number;
  max_downloads: number;
  created_at: number;
  expires_at: number;
  ip: string;
  storage: string;
  part_size: number;
  total_parts: number;
  remote_upload_id: string;
  mode: string;
}

const DDL = [
  `CREATE TABLE IF NOT EXISTS files (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    size INTEGER NOT NULL,
    mime TEXT NOT NULL,
    expire_at INTEGER NOT NULL,
    max_downloads INTEGER NOT NULL DEFAULT -1,
    downloads INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    ip TEXT NOT NULL DEFAULT '',
    is_text INTEGER NOT NULL DEFAULT 0,
    has_thumb INTEGER NOT NULL DEFAULT 0,
    storage TEXT NOT NULL DEFAULT 'r2',
    text_body TEXT NOT NULL DEFAULT ''
  )`,
  `CREATE INDEX IF NOT EXISTS idx_files_expire ON files(expire_at)`,
  `CREATE INDEX IF NOT EXISTS idx_files_created ON files(created_at)`,
  `CREATE TABLE IF NOT EXISTS uploads (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    size INTEGER NOT NULL,
    mime TEXT NOT NULL,
    expire_at INTEGER NOT NULL,
    max_downloads INTEGER NOT NULL DEFAULT -1,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    ip TEXT NOT NULL DEFAULT '',
    storage TEXT NOT NULL,
    part_size INTEGER NOT NULL,
    total_parts INTEGER NOT NULL,
    remote_upload_id TEXT NOT NULL DEFAULT '',
    mode TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_uploads_expires ON uploads(expires_at)`,
  `CREATE TABLE IF NOT EXISTS upload_parts (
    upload_id TEXT NOT NULL,
    part_index INTEGER NOT NULL,
    etag TEXT NOT NULL,
    PRIMARY KEY (upload_id, part_index)
  )`,
  `CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS rate_limits (
    key TEXT PRIMARY KEY,
    count INTEGER NOT NULL,
    reset_at INTEGER NOT NULL
  )`,
];

const SCHEMA_MARKER = 'https://fcb.internal/schema-ready-v1';
let schemaReady = false;
let schemaPromise: Promise<void> | null = null;

async function schemaMarkerHit(): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    const cache = await caches.open('fcb-meta');
    return Boolean(await cache.match(SCHEMA_MARKER));
  } catch {
    return false;
  }
}

async function markSchemaReady(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open('fcb-meta');
    await cache.put(SCHEMA_MARKER, new Response('1', { headers: { 'Cache-Control': 'max-age=86400' } }));
  } catch {
  }
}

export function ensureSchema(db: D1Database): Promise<void> {
  if (schemaReady) return Promise.resolve();
  if (!schemaPromise) {
    schemaPromise = (async () => {
      if (await schemaMarkerHit()) {
        schemaReady = true;
        return;
      }
      await db.batch(DDL.map((sql) => db.prepare(sql)));
      schemaReady = true;
      await markSchemaReady();
    })().catch((e) => {
      schemaPromise = null;
      throw e;
    });
  }
  return schemaPromise;
}

export async function getSettings(db: D1Database, keys: string[]): Promise<Record<string, string>> {
  if (!keys.length) return {};
  const placeholders = keys.map(() => '?').join(',');
  const res = await db
    .prepare(`SELECT key, value FROM settings WHERE key IN (${placeholders})`)
    .bind(...keys)
    .all<{ key: string; value: string }>();
  const out: Record<string, string> = {};
  for (const row of res.results ?? []) out[row.key] = row.value;
  return out;
}

export async function getSetting(db: D1Database, key: string): Promise<string | null> {
  const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>();
  return row?.value ?? null;
}

export async function setSetting(db: D1Database, key: string, value: string): Promise<void> {
  await db
    .prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .bind(key, value)
    .run();
}

export async function setSettings(db: D1Database, entries: { key: string; value: string }[]): Promise<void> {
  if (!entries.length) return;
  const stmts = entries.map(({ key, value }) =>
    db
      .prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .bind(key, value),
  );
  await db.batch(stmts);
}

export async function deleteSetting(db: D1Database, key: string): Promise<void> {
  await db.prepare('DELETE FROM settings WHERE key = ?').bind(key).run();
}

export async function claimMaintenanceLock(db: D1Database, key: string, intervalMs: number): Promise<boolean> {
  const now = Date.now();
  const res = await db
    .prepare(
      `INSERT INTO settings(key, value) VALUES(?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value
       WHERE CAST(settings.value AS INTEGER) <= ?`,
    )
    .bind(key, String(now), now - intervalMs)
    .run();
  return (res.meta.changes ?? 0) > 0;
}

export async function consumeRate(
  db: D1Database,
  bucket: string,
  ip: string,
  max: number,
  windowMs: number,
): Promise<boolean> {
  const key = `${bucket}:${ip || 'unknown'}`;
  const now = Date.now();
  const reset = now + windowMs;
  const row = await db
    .prepare(
      `INSERT INTO rate_limits(key, count, reset_at) VALUES(?, 1, ?)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN reset_at <= ? THEN 1 ELSE count + 1 END,
         reset_at = CASE WHEN reset_at <= ? THEN ? ELSE reset_at END
       RETURNING count`,
    )
    .bind(key, reset, now, now, reset)
    .first<{ count: number }>();
  return (row?.count ?? 0) <= max;
}

function storageOf(v: string): StorageKind {
  return v === 'oss' ? 'oss' : 'r2';
}

function toFile(row: FileDbRow): FileRecord {
  return {
    id: row.id,
    code: row.code,
    filename: row.name,
    size: row.size,
    mimeType: row.mime,
    expireAt: new Date(row.expire_at).toISOString(),
    downloadCount: row.downloads,
    maxDownloads: row.max_downloads,
    createdAt: new Date(row.created_at).toISOString(),
    clientIp: row.ip,
    isText: row.is_text === 1,
    hasThumb: row.has_thumb === 1,
    storage: storageOf(row.storage),
    textBody: row.text_body,
  };
}

function toUpload(row: UploadDbRow): UploadSession {
  return {
    id: row.id,
    code: row.code,
    filename: row.name,
    size: row.size,
    mimeType: row.mime,
    expireAt: row.expire_at,
    maxDownloads: row.max_downloads,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    clientIp: row.ip,
    storage: storageOf(row.storage),
    partSize: row.part_size,
    totalParts: row.total_parts,
    remoteUploadId: row.remote_upload_id,
    mode: row.mode,
  };
}

export async function getFileWithSettings(
  db: D1Database,
  code: string,
  keys: string[],
): Promise<{ file: FileRecord | null; settings: Record<string, string> }> {
  const placeholders = keys.map(() => '?').join(',');
  const [fileRes, settingsRes] = await db.batch([
    db.prepare('SELECT * FROM files WHERE code = ? AND expire_at > ?').bind(code, Date.now()),
    db.prepare(`SELECT key, value FROM settings WHERE key IN (${placeholders})`).bind(...keys),
  ]);
  const row = ((fileRes.results ?? []) as FileDbRow[])[0];
  const settings: Record<string, string> = {};
  for (const r of (settingsRes.results ?? []) as { key: string; value: string }[]) settings[r.key] = r.value;
  return { file: row ? toFile(row) : null, settings };
}

export async function getActiveFileByCode(db: D1Database, code: string): Promise<FileRecord | null> {
  const row = await db
    .prepare('SELECT * FROM files WHERE code = ? AND expire_at > ?')
    .bind(code, Date.now())
    .first<FileDbRow>();
  return row ? toFile(row) : null;
}

export async function getFileById(db: D1Database, id: number): Promise<FileRecord | null> {
  const row = await db.prepare('SELECT * FROM files WHERE id = ?').bind(id).first<FileDbRow>();
  return row ? toFile(row) : null;
}

export async function codeInUse(db: D1Database, code: string, excludeUploadId = ''): Promise<boolean> {
  const now = Date.now();
  const row = await db
    .prepare(
      `SELECT 1 AS hit FROM files WHERE code = ? AND expire_at > ?
       UNION ALL
       SELECT 1 AS hit FROM uploads WHERE code = ? AND expires_at > ? AND id <> ?
       LIMIT 1`,
    )
    .bind(code, now, code, now, excludeUploadId)
    .first<{ hit: number }>();
  return Boolean(row);
}

export async function createUploadSession(db: D1Database, s: UploadSession): Promise<void> {
  const now = Date.now();
  await db
    .prepare('DELETE FROM files WHERE code = ? AND expire_at <= ?')
    .bind(s.code, now)
    .run();
  await db
    .prepare('DELETE FROM uploads WHERE code = ? AND expires_at <= ?')
    .bind(s.code, now)
    .run();
  try {
    await db
      .prepare(
        `INSERT INTO uploads(id, code, name, size, mime, expire_at, max_downloads, created_at, expires_at, ip, storage, part_size, total_parts, remote_upload_id, mode)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        s.id,
        s.code,
        s.filename,
        s.size,
        s.mimeType,
        s.expireAt,
        s.maxDownloads,
        s.createdAt,
        s.expiresAt,
        s.clientIp,
        s.storage,
        s.partSize,
        s.totalParts,
        s.remoteUploadId,
        s.mode,
      )
      .run();
  } catch (e) {
    if (/UNIQUE|constraint/i.test(String(e))) throw new HttpError(409, MESSAGES.codeTaken);
    throw e;
  }
}

export async function getUploadSession(db: D1Database, id: string): Promise<UploadSession | null> {
  const row = await db.prepare('SELECT * FROM uploads WHERE id = ?').bind(id).first<UploadDbRow>();
  return row ? toUpload(row) : null;
}

export async function deleteUploadSession(db: D1Database, id: string): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM upload_parts WHERE upload_id = ?').bind(id),
    db.prepare('DELETE FROM uploads WHERE id = ?').bind(id),
  ]);
}

export async function saveUploadPart(
  db: D1Database,
  uploadId: string,
  index: number,
  etag: string,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO upload_parts(upload_id, part_index, etag) VALUES(?, ?, ?)
       ON CONFLICT(upload_id, part_index) DO UPDATE SET etag = excluded.etag`,
    )
    .bind(uploadId, index, etag)
    .run();
}

export async function listUploadParts(
  db: D1Database,
  uploadId: string,
): Promise<{ index: number; etag: string }[]> {
  const res = await db
    .prepare('SELECT part_index, etag FROM upload_parts WHERE upload_id = ? ORDER BY part_index ASC')
    .bind(uploadId)
    .all<{ part_index: number; etag: string }>();
  return (res.results ?? []).map((r) => ({ index: r.part_index, etag: r.etag }));
}

export async function completeUploadToFile(
  db: D1Database,
  session: UploadSession,
  record: { filename: string; size: number; mimeType: string; hasThumb?: boolean },
): Promise<void> {
  const now = Date.now();
  try {
    const results = await db.batch([
      db.prepare('DELETE FROM files WHERE code = ? AND expire_at <= ?').bind(session.code, now),
      db
        .prepare(
          `INSERT INTO files(code, name, size, mime, expire_at, max_downloads, downloads, created_at, ip, is_text, has_thumb, storage, text_body)
           SELECT ?, ?, ?, ?, ?, ?, 0, ?, ?, 0, ?, ?, ''
           WHERE EXISTS (SELECT 1 FROM uploads WHERE id = ?)`,
        )
        .bind(
          session.code,
          record.filename,
          record.size,
          record.mimeType,
          session.expireAt,
          session.maxDownloads,
          now,
          session.clientIp,
          record.hasThumb ? 1 : 0,
          session.storage,
          session.id,
        ),
      db.prepare('DELETE FROM upload_parts WHERE upload_id = ?').bind(session.id),
      db.prepare('DELETE FROM uploads WHERE id = ?').bind(session.id),
    ]);
    const inserted = Number((results[1]?.meta?.changes ?? 0) as number);
    if (inserted === 0) throw new HttpError(409, MESSAGES.uploadMissing);
  } catch (e) {
    if (/UNIQUE|constraint/i.test(String(e))) throw new HttpError(409, MESSAGES.codeTaken);
    throw e;
  }
}

export async function insertTextFile(
  db: D1Database,
  file: {
    code: string;
    filename: string;
    size: number;
    expireAt: number;
    maxDownloads: number;
    clientIp: string;
    storage: StorageKind;
    text: string;
  },
): Promise<void> {
  const now = Date.now();
  await db.prepare('DELETE FROM files WHERE code = ? AND expire_at <= ?').bind(file.code, now).run();
  try {
    await db
      .prepare(
        `INSERT INTO files(code, name, size, mime, expire_at, max_downloads, downloads, created_at, ip, is_text, has_thumb, storage, text_body)
         VALUES(?, ?, ?, 'text/plain', ?, ?, 0, ?, ?, 1, 0, ?, ?)`,
      )
      .bind(
        file.code,
        file.filename,
        file.size,
        file.expireAt,
        file.maxDownloads,
        now,
        file.clientIp,
        file.storage,
        file.text,
      )
      .run();
  } catch (e) {
    if (/UNIQUE|constraint/i.test(String(e))) throw new HttpError(409, MESSAGES.codeTaken);
    throw e;
  }
}

export async function incrementDownloads(db: D1Database, code: string): Promise<boolean> {
  const now = Date.now();
  const res = await db
    .prepare(
      `UPDATE files SET downloads = downloads + 1
       WHERE code = ? AND expire_at > ? AND (max_downloads < 0 OR downloads < max_downloads)`,
    )
    .bind(code, now)
    .run();
  return (res.meta.changes ?? 0) > 0;
}

export async function markHasThumb(db: D1Database, code: string): Promise<boolean> {
  const res = await db
    .prepare('UPDATE files SET has_thumb = 1 WHERE code = ? AND has_thumb = 0 AND expire_at > ?')
    .bind(code, Date.now())
    .run();
  return (res.meta.changes ?? 0) > 0;
}

export async function deleteFileRow(db: D1Database, id: number): Promise<void> {
  await db.prepare('DELETE FROM files WHERE id = ?').bind(id).run();
}

export async function deleteFileRowsByCodes(db: D1Database, codes: string[]): Promise<void> {
  if (!codes.length) return;
  const stmts = codes.map((code) => db.prepare('DELETE FROM files WHERE code = ?').bind(code));
  for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
}

export async function listExpiredFiles(db: D1Database, limit = 100): Promise<FileRecord[]> {
  const res = await db
    .prepare('SELECT * FROM files WHERE expire_at <= ? ORDER BY expire_at ASC LIMIT ?')
    .bind(Date.now(), limit)
    .all<FileDbRow>();
  return (res.results ?? []).map(toFile);
}

function fileQuery(filters: FileFilters): { whereSql: string; params: (string | number)[]; order: string } {
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (filters.keyword) {
    where.push('(name LIKE ? OR code LIKE ?)');
    params.push(`%${filters.keyword}%`, `%${filters.keyword}%`);
  }
  if (filters.dateFrom) {
    const t = Date.parse(`${filters.dateFrom}T00:00:00Z`);
    if (Number.isFinite(t)) {
      where.push('created_at >= ?');
      params.push(t);
    }
  }
  if (filters.dateTo) {
    const t = Date.parse(`${filters.dateTo}T23:59:59Z`);
    if (Number.isFinite(t)) {
      where.push('created_at <= ?');
      params.push(t);
    }
  }
  const whereSql = where.length ? ` WHERE ${where.join(' AND ')}` : '';
  const orderMap: Record<string, string> = {
    newest: 'created_at DESC, id DESC',
    oldest: 'created_at ASC, id ASC',
    largest: 'size DESC, id DESC',
    smallest: 'size ASC, id ASC',
    mostDownloaded: 'downloads DESC, id DESC',
    leastDownloaded: 'downloads ASC, id ASC',
  };
  return { whereSql, params, order: orderMap[filters.sort] || orderMap.newest };
}

export async function listFiles(
  db: D1Database,
  page: number,
  size: number,
  filters: FileFilters,
): Promise<{ files: FileRecord[]; total: number }> {
  const { whereSql, params, order } = fileQuery(filters);
  const totalRow = await db.prepare(`SELECT COUNT(*) AS n FROM files${whereSql}`).bind(...params).first<{ n: number }>();
  const offset = (Math.max(1, page) - 1) * size;
  const rows = await db
    .prepare(`SELECT * FROM files${whereSql} ORDER BY ${order} LIMIT ? OFFSET ?`)
    .bind(...params, size, offset)
    .all<FileDbRow>();
  return { files: (rows.results ?? []).map(toFile), total: totalRow?.n ?? 0 };
}

function settingsMap(res: D1Result<unknown> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const row of ((res?.results ?? []) as { key: string; value: string }[])) out[row.key] = row.value;
  return out;
}

function sessionValue(res: D1Result<unknown> | undefined): string | null {
  const row = ((res?.results ?? []) as { value?: string }[])[0];
  return row?.value ?? null;
}

export async function getAdminPageData(
  db: D1Database,
  page: number,
  size: number,
  filters: FileFilters,
  configKeys: string[],
  sessionKey: string,
): Promise<{
  settings: Record<string, string>;
  session: string | null;
  files: FileRecord[];
  total: number;
  used: number;
}> {
  const { whereSql, params, order } = fileQuery(filters);
  const offset = (Math.max(1, page) - 1) * size;
  const placeholders = configKeys.map(() => '?').join(',');
  const [settingsRes, sessionRes, countRes, rowsRes, usedRes] = await db.batch([
    db.prepare(`SELECT key, value FROM settings WHERE key IN (${placeholders})`).bind(...configKeys),
    db.prepare('SELECT value FROM settings WHERE key = ?').bind(sessionKey),
    db.prepare(`SELECT COUNT(*) AS n FROM files${whereSql}`).bind(...params),
    db.prepare(`SELECT * FROM files${whereSql} ORDER BY ${order} LIMIT ? OFFSET ?`).bind(...params, size, offset),
    db.prepare('SELECT COALESCE(SUM(size), 0) AS used FROM files WHERE expire_at > ?').bind(Date.now()),
  ]);
  const total = Number((((countRes.results ?? [])[0]) as { n?: number } | undefined)?.n ?? 0);
  const files = ((rowsRes.results ?? []) as FileDbRow[]).map(toFile);
  const used = Number((((usedRes.results ?? [])[0]) as { used?: number } | undefined)?.used ?? 0);
  return {
    settings: settingsMap(settingsRes),
    session: sessionValue(sessionRes),
    files,
    total,
    used,
  };
}

export async function getAdminSettingsData(
  db: D1Database,
  configKeys: string[],
  sessionKey: string,
): Promise<{ settings: Record<string, string>; session: string | null; used: number }> {
  const placeholders = configKeys.map(() => '?').join(',');
  const [settingsRes, sessionRes, usedRes] = await db.batch([
    db.prepare(`SELECT key, value FROM settings WHERE key IN (${placeholders})`).bind(...configKeys),
    db.prepare('SELECT value FROM settings WHERE key = ?').bind(sessionKey),
    db.prepare('SELECT COALESCE(SUM(size), 0) AS used FROM files WHERE expire_at > ?').bind(Date.now()),
  ]);
  const used = Number((((usedRes.results ?? [])[0]) as { used?: number } | undefined)?.used ?? 0);
  return {
    settings: settingsMap(settingsRes),
    session: sessionValue(sessionRes),
    used,
  };
}

export async function getStorageUsed(db: D1Database): Promise<number> {
  const row = await db
    .prepare('SELECT COALESCE(SUM(size), 0) AS used FROM files WHERE expire_at > ?')
    .bind(Date.now())
    .first<{ used: number }>();
  return row?.used ?? 0;
}

export async function listUploadCleanupCandidates(db: D1Database, limit = 50): Promise<UploadSession[]> {
  const res = await db
    .prepare('SELECT * FROM uploads WHERE expires_at <= ? ORDER BY expires_at ASC LIMIT ?')
    .bind(Date.now(), limit)
    .all<UploadDbRow>();
  return (res.results ?? []).map(toUpload);
}

export async function claimUploadForCleanup(
  db: D1Database,
  id: string,
  expiredBefore?: number,
): Promise<UploadSession | null> {
  const stmt = expiredBefore === undefined
    ? db.prepare('DELETE FROM uploads WHERE id = ? RETURNING *').bind(id)
    : db.prepare('DELETE FROM uploads WHERE id = ? AND expires_at <= ? RETURNING *').bind(id, expiredBefore);
  const row = await stmt.first<UploadDbRow>();
  if (!row) return null;
  await db.prepare('DELETE FROM upload_parts WHERE upload_id = ?').bind(id).run();
  return toUpload(row);
}

const SESSION_SECRET_KEY = 'session_secret';
let cachedSessionSecret = '';

export async function getSessionSecret(db: D1Database): Promise<string> {
  if (cachedSessionSecret) return cachedSessionSecret;
  const stored = await getSetting(db, SESSION_SECRET_KEY);
  if (stored && stored.length >= 32) {
    cachedSessionSecret = stored;
    return stored;
  }
  const bytes = new Uint8Array(new ArrayBuffer(32));
  crypto.getRandomValues(bytes);
  const secret = Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
  await setSetting(db, SESSION_SECRET_KEY, secret);
  cachedSessionSecret = secret;
  return secret;
}

export async function cleanupExpiredRateLimits(db: D1Database): Promise<void> {
  await db.prepare('DELETE FROM rate_limits WHERE reset_at <= ?').bind(Date.now()).run();
}

export type { RuntimeConfig };
