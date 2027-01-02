import type {
  FileFilters,
  FileRecord,
  SqlBatchResult,
  SqlDatabase,
  StorageKind,
  UploadMode,
  UploadSession,
} from './types';
import { HttpError, MESSAGES } from './utils';

interface FileRow {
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

interface UploadRow {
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

interface SettingRow {
  key: string;
  value: string;
}

const UPSERT_SETTING_SQL =
  'INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value';

function rowsOf<T>(result: SqlBatchResult | undefined): T[] {
  return (result?.results ?? []) as T[];
}

function mapSettings(rows: SettingRow[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const row of rows) out[row.key] = row.value;
  return out;
}

function storageOf(v: string): StorageKind {
  return v === 'oss' ? 'oss' : 'r2';
}

function modeOf(v: string): UploadMode {
  return v === 'multipart' ? 'multipart' : 'single';
}

function toFile(row: FileRow): FileRecord {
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

function toUpload(row: UploadRow): UploadSession {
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
    mode: modeOf(row.mode),
  };
}

function isUniqueViolation(error: unknown): boolean {
  return /UNIQUE|constraint/i.test(String(error));
}

export async function getSettings(db: SqlDatabase, keys: string[]): Promise<Record<string, string>> {
  if (!keys.length) return {};
  const placeholders = keys.map(() => '?').join(',');
  const res = await db
    .prepare(`SELECT key, value FROM settings WHERE key IN (${placeholders})`)
    .bind(...keys)
    .all<SettingRow>();
  return mapSettings(res.results ?? []);
}

export async function getSetting(db: SqlDatabase, key: string): Promise<string | null> {
  const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>();
  return row?.value ?? null;
}

export async function setSetting(db: SqlDatabase, key: string, value: string): Promise<void> {
  await db.prepare(UPSERT_SETTING_SQL).bind(key, value).run();
}

export async function setSettings(db: SqlDatabase, entries: { key: string; value: string }[]): Promise<void> {
  if (!entries.length) return;
  await db.batch(entries.map(({ key, value }) => db.prepare(UPSERT_SETTING_SQL).bind(key, value)));
}

export async function claimMaintenanceLock(db: SqlDatabase, key: string, intervalMs: number): Promise<boolean> {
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

export function rateKey(bucket: string, ip: string): string {
  return `${bucket}:${ip || 'unknown'}`;
}

export async function consumeRate(
  db: SqlDatabase,
  bucket: string,
  ip: string,
  max: number,
  windowMs: number,
): Promise<boolean> {
  const key = rateKey(bucket, ip);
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

export async function getFileViewWithSettings(
  db: SqlDatabase,
  code: string,
  keys: string[],
  countText: boolean,
): Promise<{ file: FileRecord | null; settings: Record<string, string>; counted: boolean }> {
  const placeholders = keys.map(() => '?').join(',');
  const now = Date.now();
  const statements = [
    db.prepare('SELECT * FROM files WHERE code = ? AND expire_at > ?').bind(code, now),
    db.prepare(`SELECT key, value FROM settings WHERE key IN (${placeholders})`).bind(...keys),
  ];
  if (countText) {
    statements.push(
      db
        .prepare(
          `UPDATE files SET downloads = downloads + 1
           WHERE code = ? AND expire_at > ? AND is_text = 1 AND (max_downloads < 0 OR downloads < max_downloads)
           RETURNING downloads`,
        )
        .bind(code, now),
    );
  }
  const results = await db.batch(statements);
  const row = rowsOf<FileRow>(results[0])[0];
  const counted = countText ? rowsOf<{ downloads?: number }>(results[2]).length > 0 : false;
  return {
    file: row ? toFile(row) : null,
    settings: mapSettings(rowsOf<SettingRow>(results[1])),
    counted,
  };
}

export async function getActiveFileByCode(db: SqlDatabase, code: string): Promise<FileRecord | null> {
  const row = await db
    .prepare('SELECT * FROM files WHERE code = ? AND expire_at > ?')
    .bind(code, Date.now())
    .first<FileRow>();
  return row ? toFile(row) : null;
}

export async function getFileById(db: SqlDatabase, id: number): Promise<FileRecord | null> {
  const row = await db.prepare('SELECT * FROM files WHERE id = ?').bind(id).first<FileRow>();
  return row ? toFile(row) : null;
}

export async function codeInUse(db: SqlDatabase, code: string, excludeUploadId = ''): Promise<boolean> {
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

export type UploadPlanCommitResult =
  | { status: 'ok' }
  | { status: 'rate' }
  | { status: 'quota'; used: number }
  | { status: 'conflict' };

export async function commitUploadPlan(
  db: SqlDatabase,
  session: UploadSession,
  rate: { bucket: string; ip: string; max: number; windowMs: number },
  quotaLimit: number,
): Promise<UploadPlanCommitResult> {
  const now = Date.now();
  const key = rateKey(rate.bucket, rate.ip);
  const reset = now + rate.windowMs;
  const hasQuota = quotaLimit > 0;
  const quotaSql = hasQuota ? ' AND (SELECT COALESCE(SUM(size), 0) FROM files WHERE expire_at > ?) + ? <= ?' : '';
  const insert = db
    .prepare(
      `INSERT INTO uploads(id, code, name, size, mime, expire_at, max_downloads, created_at, expires_at, ip, storage, part_size, total_parts, remote_upload_id, mode)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
       WHERE NOT EXISTS (SELECT 1 FROM files WHERE code = ? AND expire_at > ?)
         AND NOT EXISTS (SELECT 1 FROM uploads WHERE code = ? AND expires_at > ?)
         AND (SELECT count FROM rate_limits WHERE key = ?) <= ?${quotaSql}`,
    )
    .bind(
      session.id,
      session.code,
      session.filename,
      session.size,
      session.mimeType,
      session.expireAt,
      session.maxDownloads,
      session.createdAt,
      session.expiresAt,
      session.clientIp,
      session.storage,
      session.partSize,
      session.totalParts,
      session.remoteUploadId,
      session.mode,
      session.code,
      now,
      session.code,
      now,
      key,
      rate.max,
      ...(hasQuota ? [now, session.size, quotaLimit] : []),
    );
  let results;
  try {
    results = await db.batch([
      db.prepare('SELECT COALESCE(SUM(size), 0) AS used FROM files WHERE expire_at > ?').bind(now),
      db
        .prepare(
          `INSERT INTO rate_limits(key, count, reset_at) VALUES(?, 1, ?)
           ON CONFLICT(key) DO UPDATE SET
             count = CASE WHEN reset_at <= ? THEN 1 ELSE count + 1 END,
             reset_at = CASE WHEN reset_at <= ? THEN ? ELSE reset_at END
           RETURNING count`,
        )
        .bind(key, reset, now, now, reset),
      db.prepare('DELETE FROM files WHERE code = ? AND expire_at <= ?').bind(session.code, now),
      db.prepare('DELETE FROM uploads WHERE code = ? AND expires_at <= ?').bind(session.code, now),
      insert,
    ]);
  } catch (e) {
    if (isUniqueViolation(e)) return { status: 'conflict' };
    throw e;
  }
  const inserted = Number(results[4]?.meta?.changes ?? 0);
  if (inserted > 0) return { status: 'ok' };
  const rateCount = Number(rowsOf<{ count?: number }>(results[1])[0]?.count ?? 0);
  const used = Number(rowsOf<{ used?: number }>(results[0])[0]?.used ?? 0);
  if (rateCount > rate.max) return { status: 'rate' };
  if (hasQuota && used + session.size > quotaLimit) return { status: 'quota', used };
  return { status: 'conflict' };
}

export async function getUploadSession(db: SqlDatabase, id: string): Promise<UploadSession | null> {
  const row = await db.prepare('SELECT * FROM uploads WHERE id = ?').bind(id).first<UploadRow>();
  return row ? toUpload(row) : null;
}

export async function deleteUploadSession(db: SqlDatabase, id: string): Promise<void> {
  await db.prepare('DELETE FROM uploads WHERE id = ?').bind(id).run();
}

export async function completeUploadToFile(
  db: SqlDatabase,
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
      db.prepare('DELETE FROM uploads WHERE id = ?').bind(session.id),
    ]);
    const inserted = Number(results[1]?.meta?.changes ?? 0);
    if (inserted === 0) throw new HttpError(409, MESSAGES.uploadMissing);
  } catch (e) {
    if (isUniqueViolation(e)) throw new HttpError(409, MESSAGES.codeTaken);
    throw e;
  }
}

export async function insertTextFile(
  db: SqlDatabase,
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
  try {
    await db.batch([
      db.prepare('DELETE FROM files WHERE code = ? AND expire_at <= ?').bind(file.code, now),
      db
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
        ),
    ]);
  } catch (e) {
    if (isUniqueViolation(e)) throw new HttpError(409, MESSAGES.codeTaken);
    throw e;
  }
}

export async function consumeDownload(db: SqlDatabase, code: string): Promise<FileRecord | null> {
  const row = await db
    .prepare(
      `UPDATE files SET downloads = downloads + 1
       WHERE code = ? AND expire_at > ? AND (max_downloads < 0 OR downloads < max_downloads)
       RETURNING *`,
    )
    .bind(code, Date.now())
    .first<FileRow>();
  return row ? toFile(row) : null;
}

export async function markHasThumb(db: SqlDatabase, code: string): Promise<boolean> {
  const res = await db
    .prepare('UPDATE files SET has_thumb = 1 WHERE code = ? AND has_thumb = 0 AND expire_at > ?')
    .bind(code, Date.now())
    .run();
  return (res.meta.changes ?? 0) > 0;
}

export async function deleteFileRow(db: SqlDatabase, id: number): Promise<void> {
  await db.prepare('DELETE FROM files WHERE id = ?').bind(id).run();
}

export async function deleteFileRowsByCodes(db: SqlDatabase, codes: string[]): Promise<void> {
  if (!codes.length) return;
  const statements = codes.map((code) => db.prepare('DELETE FROM files WHERE code = ?').bind(code));
  for (let i = 0; i < statements.length; i += 50) await db.batch(statements.slice(i, i + 50));
}

export async function listExpiredFiles(db: SqlDatabase, limit = 100): Promise<FileRecord[]> {
  const res = await db
    .prepare('SELECT * FROM files WHERE expire_at <= ? ORDER BY expire_at ASC LIMIT ?')
    .bind(Date.now(), limit)
    .all<FileRow>();
  return (res.results ?? []).map(toFile);
}

function fileQuery(filters: FileFilters): { whereSql: string; params: (string | number)[]; order: string } {
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (filters.keyword) {
    const escaped = filters.keyword.replace(/[\\%_]/g, '\\$&');
    where.push("(name LIKE ? ESCAPE '\\' OR code LIKE ? ESCAPE '\\')");
    params.push(`%${escaped}%`, `%${escaped}%`);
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

export async function getAdminPageData(
  db: SqlDatabase,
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
  return {
    settings: mapSettings(rowsOf<SettingRow>(settingsRes)),
    session: rowsOf<{ value?: string }>(sessionRes)[0]?.value ?? null,
    files: rowsOf<FileRow>(rowsRes).map(toFile),
    total: Number(rowsOf<{ n?: number }>(countRes)[0]?.n ?? 0),
    used: Number(rowsOf<{ used?: number }>(usedRes)[0]?.used ?? 0),
  };
}

export async function getAdminSettingsData(
  db: SqlDatabase,
  configKeys: string[],
  sessionKey: string,
): Promise<{ settings: Record<string, string>; session: string | null; used: number }> {
  const placeholders = configKeys.map(() => '?').join(',');
  const [settingsRes, sessionRes, usedRes] = await db.batch([
    db.prepare(`SELECT key, value FROM settings WHERE key IN (${placeholders})`).bind(...configKeys),
    db.prepare('SELECT value FROM settings WHERE key = ?').bind(sessionKey),
    db.prepare('SELECT COALESCE(SUM(size), 0) AS used FROM files WHERE expire_at > ?').bind(Date.now()),
  ]);
  return {
    settings: mapSettings(rowsOf<SettingRow>(settingsRes)),
    session: rowsOf<{ value?: string }>(sessionRes)[0]?.value ?? null,
    used: Number(rowsOf<{ used?: number }>(usedRes)[0]?.used ?? 0),
  };
}

export async function getStorageUsed(db: SqlDatabase): Promise<number> {
  const row = await db
    .prepare('SELECT COALESCE(SUM(size), 0) AS used FROM files WHERE expire_at > ?')
    .bind(Date.now())
    .first<{ used: number }>();
  return row?.used ?? 0;
}

export async function listUploadCleanupCandidates(db: SqlDatabase, limit = 50): Promise<UploadSession[]> {
  const res = await db
    .prepare('SELECT * FROM uploads WHERE expires_at <= ? ORDER BY expires_at ASC LIMIT ?')
    .bind(Date.now(), limit)
    .all<UploadRow>();
  return (res.results ?? []).map(toUpload);
}

export async function claimUploadForCleanup(
  db: SqlDatabase,
  id: string,
  expiredBefore?: number,
): Promise<UploadSession | null> {
  const stmt = expiredBefore === undefined
    ? db.prepare('DELETE FROM uploads WHERE id = ? RETURNING *').bind(id)
    : db.prepare('DELETE FROM uploads WHERE id = ? AND expires_at <= ? RETURNING *').bind(id, expiredBefore);
  const row = await stmt.first<UploadRow>();
  return row ? toUpload(row) : null;
}

const SESSION_SECRET_KEY = 'session_secret';
let cachedSessionSecret = '';

export async function getSessionSecret(db: SqlDatabase): Promise<string> {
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

export async function cleanupExpiredRateLimits(db: SqlDatabase): Promise<void> {
  await db.prepare('DELETE FROM rate_limits WHERE reset_at <= ?').bind(Date.now()).run();
}
