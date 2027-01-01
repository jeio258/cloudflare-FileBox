import type { Context } from 'hono';
import type { Env, FileFilters } from './types';

type Ctx = Context<{ Bindings: Env }>;

export interface ResponseHeaderOptions {
  apiPath?: boolean;
  varyOrigin?: boolean;
  env?: Env;
}

export const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';

const BASELINE_HEADERS: Record<string, string> = {
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

function ossOrigin(env?: Env): string {
  if (!env) return '';
  const bucket = env.OSS_BUCKET?.trim();
  const rawRegion = env.OSS_REGION?.trim();
  if (!bucket || !rawRegion) return '';
  const region = rawRegion.startsWith('oss-') ? rawRegion : `oss-${rawRegion}`;
  const endpoint = (env.OSS_ENDPOINT?.trim() || `https://${bucket}.${region}.aliyuncs.com`).replace(/\/+$/, '');
  try {
    return new URL(endpoint).origin;
  } catch {
    return '';
  }
}

function cspOf(env?: Env): string {
  const origin = ossOrigin(env);
  const connect = ["'self'", 'https://cloudflareinsights.com', 'https://challenges.cloudflare.com'];
  const img = ["'self'", 'data:', 'blob:', 'https:', 'https://t.alcy.cc', 'https://q1.qlogo.cn'];
  if (origin) {
    connect.push(origin);
    img.push(origin);
  }
  return (
    "default-src 'self'; " +
    "script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com https://challenges.cloudflare.com; " +
    `connect-src ${connect.join(' ')}; ` +
    "frame-src https://challenges.cloudflare.com; " +
    "style-src 'self' 'unsafe-inline'; " +
    `img-src ${img.join(' ')}; ` +
    "object-src 'none'; " +
    "frame-ancestors 'none';"
  );
}

export function applyResponseHeaders(headers: Headers, opts: ResponseHeaderOptions = {}): void {
  for (const [k, v] of Object.entries(BASELINE_HEADERS)) headers.set(k, v);
  headers.set('Content-Security-Policy', cspOf(opts.env));
  if (opts.varyOrigin) headers.set('Vary', 'Origin');
  if (opts.apiPath && !headers.has('Cache-Control')) headers.set('Cache-Control', 'no-store');
}

export function withResponseHeaders(res: Response, opts: ResponseHeaderOptions = {}): Response {
  try {
    applyResponseHeaders(res.headers, opts);
    return res;
  } catch {
    const headers = new Headers(res.headers);
    applyResponseHeaders(headers, opts);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  }
}

export function htmlResponse(html: string, status = 200): Response {
  return new Response(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

export function noStore(c: Ctx): void {
  c.header('Cache-Control', 'no-store');
}

export async function deferTask(source: Ctx | ExecutionContext, task: Promise<unknown>): Promise<void> {
  const safe = task.catch(() => {});
  try {
    if ('executionCtx' in source) source.executionCtx.waitUntil(safe);
    else (source as ExecutionContext).waitUntil(safe);
  } catch {
    await safe;
  }
}

export function pathParam(c: Ctx, name: string): string {
  const raw = c.req.param(name) ?? '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function baseUrlOf(c: Ctx): string {
  return new URL(c.req.url).origin;
}

export function fileFilters(c: Ctx): FileFilters {
  const sortRaw = c.req.query('sort') ?? 'newest';
  const allowed = ['newest', 'oldest', 'largest', 'smallest', 'mostDownloaded', 'leastDownloaded'];
  return {
    keyword: (c.req.query('keyword') ?? '').trim().slice(0, 100),
    dateFrom: (c.req.query('date_from') ?? '').trim().slice(0, 10),
    dateTo: (c.req.query('date_to') ?? '').trim().slice(0, 10),
    sort: allowed.includes(sortRaw) ? sortRaw : 'newest',
  };
}

