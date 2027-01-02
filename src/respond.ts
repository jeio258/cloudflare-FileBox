import type { Context } from 'hono';
import type { Env, FileFilters } from './types';
import { s3Origin } from './s3';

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

const FILTER_SORTS = ['newest', 'oldest', 'largest', 'smallest', 'mostDownloaded', 'leastDownloaded'];

function cspOf(env?: Env): string {
  const origin = s3Origin(env);
  const connect = ["'self'", 'https://cloudflareinsights.com', 'https://challenges.cloudflare.com'];
  const img = ["'self'", 'data:', 'blob:', 'https:', 'https://t.alcy.cc', 'https://q1.qlogo.cn'];
  if (origin) {
    connect.push(origin);
    img.push(origin);
  }
  return (
    "default-src 'self'; " +
    "script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com https://cdnstatic.tencentcs.com https://challenges.cloudflare.com; " +
    `connect-src ${connect.join(' ')}; ` +
    "frame-src https://challenges.cloudflare.com; " +
    "style-src 'self' 'unsafe-inline'; " +
    `img-src ${img.join(' ')}; ` +
    "object-src 'none'; " +
    "frame-ancestors 'none'; " +
    "base-uri 'none'; " +
    "form-action 'self';"
  );
}

export function withResponseHeaders(res: Response, opts: ResponseHeaderOptions = {}): Response {
  const apply = (headers: Headers): void => {
    for (const [key, value] of Object.entries(BASELINE_HEADERS)) headers.set(key, value);
    headers.set('Content-Security-Policy', cspOf(opts.env));
    if (opts.varyOrigin) headers.set('Vary', 'Origin');
    if (opts.apiPath && !headers.has('Cache-Control')) headers.set('Cache-Control', 'no-store');
  };
  try {
    apply(res.headers);
    return res;
  } catch {
    const headers = new Headers(res.headers);
    apply(headers);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  }
}

export function cachePublic(res: Response, ttl: number, swr?: number): Response {
  if (res.status !== 200) return res;
  const headers = new Headers(res.headers);
  headers.set('Cache-Control', `public, max-age=${ttl}, s-maxage=${ttl}${swr ? `, stale-while-revalidate=${swr}` : ''}`);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export function noStore(c: Ctx): void {
  c.header('Cache-Control', 'no-store');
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
  return {
    keyword: (c.req.query('keyword') ?? '').trim().slice(0, 100),
    dateFrom: (c.req.query('date_from') ?? '').trim().slice(0, 10),
    dateTo: (c.req.query('date_to') ?? '').trim().slice(0, 10),
    sort: FILTER_SORTS.includes(sortRaw) ? sortRaw : 'newest',
  };
}

export async function maybeCompress(request: Request, res: Response): Promise<Response> {
  if (res.status !== 200 || request.method !== 'GET') return res;
  const type = res.headers.get('content-type') ?? '';
  if (!/^text\/html/i.test(type)) return res;
  if (res.headers.has('content-encoding') || res.headers.has('content-range')) return res;
  const accept = request.headers.get('accept-encoding') ?? '';
  if (!/\bgzip\b/i.test(accept)) return res;
  const raw = await res.arrayBuffer();
  if (raw.byteLength < 1024) {
    return new Response(raw, { status: res.status, statusText: res.statusText, headers: res.headers });
  }
  const gzip = await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  const headers = new Headers(res.headers);
  headers.set('Content-Encoding', 'gzip');
  headers.set('Content-Length', String(gzip.byteLength));
  const vary = headers.get('Vary');
  if (vary) {
    if (!/accept-encoding/i.test(vary)) headers.set('Vary', `${vary}, Accept-Encoding`);
  } else headers.set('Vary', 'Accept-Encoding');
  return new Response(gzip, { status: res.status, statusText: res.statusText, headers });
}
