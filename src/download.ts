import type { Env } from './types';
import {
  DOWNLOAD_SESSION_TTL_MS,
  MESSAGES,
  contentDisposition,
  fileKey,
  getClientIp,
  isValidCode,
  parseByteRange,
} from './utils';
import { consumeDownload, getActiveFileByCode, getSessionSecret } from './db';
import { storageFor } from './storage';
import { enforceRate } from './rate';
import { errorPage } from './templates/pages';
import { signJwt, verifyJwt } from './jwt';

const SESSION_COOKIE = 'dl_session';

function errorHtml(title: string, message: string, status: number): Response {
  return new Response(errorPage(title, message, ''), { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

function ifRangeMatches(value: string, etag: string, uploaded: Date): boolean {
  const v = value.trim();
  if (v.startsWith('"') || v.startsWith('W/')) return v === etag;
  const at = Date.parse(v);
  if (Number.isNaN(at)) return false;
  return Math.floor(at / 1000) === Math.floor(uploaded.getTime() / 1000);
}

function cookieOf(request: Request, name: string): string | null {
  const header = request.headers.get('cookie') ?? '';
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    const raw = part.slice(eq + 1).trim();
    if (!raw) continue;
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return null;
}

function sessionCookie(token: string, maxAgeSec: number, secure: boolean): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/api/stream; HttpOnly;${secure ? ' Secure;' : ''} SameSite=Lax; Max-Age=${maxAgeSec}`;
}

export async function downloadResponse(env: Env, request: Request, code: string): Promise<Response> {
  if (!isValidCode(code)) return errorHtml(MESSAGES.notFound, '该文件可能已被清理', 404);

  if (request.method === 'HEAD') {
    const file = await getActiveFileByCode(env.DB, code);
    if (!file) {
      await enforceRate(env.DB, 'lookup', getClientIp(request.headers) || 'unknown');
      return errorHtml(MESSAGES.notFound, '该文件可能已被清理', 404);
    }
    return new Response(null, {
      status: 200,
      headers: {
        'Content-Type': file.mimeType || 'application/octet-stream',
        'Content-Disposition': contentDisposition(file.filename),
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
        'Content-Length': String(file.size),
      },
    });
  }

  const file = await consumeDownload(env.DB, code);
  if (!file) {
    const active = await getActiveFileByCode(env.DB, code);
    if (!active) {
      await enforceRate(env.DB, 'lookup', getClientIp(request.headers) || 'unknown');
      return errorHtml(MESSAGES.notFound, '该文件可能已被清理', 404);
    }
    return errorHtml(MESSAGES.maxExceeded, '该文件的下载次数已用完', 403);
  }

  if (file.isText) {
    return new Response(file.textBody, {
      headers: {
        'Content-Type': file.mimeType || 'text/plain',
        'Content-Disposition': contentDisposition(file.filename),
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
        'Content-Length': String(new TextEncoder().encode(file.textBody).byteLength),
      },
    });
  }

  const store = storageFor(env, file.storage);
  if (!store) return errorHtml(MESSAGES.notFound, '该文件所在存储未配置', 404);
  const direct = await store.presignGet(fileKey(code), file.filename);
  if (direct) {
    return new Response(null, { status: 302, headers: { Location: direct, 'Cache-Control': 'no-store' } });
  }

  const secret = await getSessionSecret(env.DB);
  const ttlSec = Math.floor(DOWNLOAD_SESSION_TTL_MS / 1000);
  const token = await signJwt({ purpose: 'download', code, exp: Math.floor(Date.now() / 1000) + ttlSec }, secret);
  return new Response(null, {
    status: 302,
    headers: {
      Location: `/api/stream/${encodeURIComponent(code)}`,
      'Set-Cookie': sessionCookie(token, ttlSec, new URL(request.url).protocol === 'https:'),
      'Cache-Control': 'no-store',
    },
  });
}

export async function streamResponse(env: Env, request: Request, code: string): Promise<Response> {
  const token = cookieOf(request, SESSION_COOKIE);
  if (!isValidCode(code) || !token) return new Response('Not Found', { status: 404 });
  const secret = await getSessionSecret(env.DB);
  const payload = await verifyJwt(token, secret);
  if (!payload || payload.purpose !== 'download' || payload.code !== code) {
    return new Response('Not Found', { status: 404 });
  }
  const file = await getActiveFileByCode(env.DB, code);
  if (!file) return new Response('Not Found', { status: 404 });
  const store = storageFor(env, file.storage);
  if (!store) return new Response('Not Found', { status: 404 });
  const location = await store.presignGet(fileKey(code), file.filename);
  if (location) return new Response(null, { status: 302, headers: { Location: location } });

  const key = fileKey(code);
  const isHead = request.method === 'HEAD';
  let range = parseByteRange(request.headers.get('range'), file.size);
  if (range === 'unsatisfiable') {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${file.size}`, 'Accept-Ranges': 'bytes' },
    });
  }
  if (range && request.headers.get('if-range')) {
    const meta = await store.head(key);
    if (meta && !ifRangeMatches(request.headers.get('if-range')!, meta.etag, meta.uploaded)) range = null;
  }
  const headers = new Headers({
    'Content-Type': file.mimeType || 'application/octet-stream',
    'Content-Disposition': contentDisposition(file.filename),
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
  });
  if (isHead) {
    const meta = await store.head(key);
    if (!meta) return new Response('Not Found', { status: 404 });
    headers.set('Content-Length', String(range ? range.length : meta.size));
    headers.set('ETag', meta.etag);
    headers.set('Last-Modified', meta.uploaded.toUTCString());
    if (range) headers.set('Content-Range', `bytes ${range.offset}-${range.offset + range.length - 1}/${meta.size}`);
    return new Response(null, { status: range ? 206 : 200, headers });
  }
  const obj = await store.get(key, range ?? undefined);
  if (!obj) return new Response('Not Found', { status: 404 });
  headers.set('Content-Length', String(range ? range.length : obj.size));
  headers.set('ETag', obj.httpEtag);
  headers.set('Last-Modified', obj.uploaded.toUTCString());
  if (range) headers.set('Content-Range', `bytes ${range.offset}-${range.offset + range.length - 1}/${file.size}`);
  return new Response(obj.body, { status: range ? 206 : 200, headers });
}
