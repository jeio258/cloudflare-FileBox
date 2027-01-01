import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { Env, FileFilters } from './types';
import { ossConfigOf } from './oss';
import { MESSAGES, getBaseUrl, publicMessage, statusOf } from './utils';
import { errorPage } from './templates/pages';

export type Ctx = Context<{ Bindings: Env }>;

const CONNECT_SRC = "'self' https://cloudflareinsights.com https://challenges.cloudflare.com";

function cspOf(env?: Env): string {
  let connectSrc = CONNECT_SRC;
  let imgSrc = "'self' https://t.alcy.cc https://q1.qlogo.cn https: data: blob:";
  const cfg = env ? ossConfigOf(env) : null;
  if (cfg) {
    let origin = '';
    try {
      origin = new URL(cfg.endpoint).origin;
    } catch {
      origin = '';
    }
    if (origin) {
      connectSrc += ' ' + origin;
      imgSrc += ' ' + origin;
    }
  }
  return (
    "default-src 'self'; " +
    "script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com https://challenges.cloudflare.com; " +
    `connect-src ${connectSrc}; ` +
    "frame-src https://challenges.cloudflare.com; " +
    "style-src 'self' 'unsafe-inline'; " +
    `img-src ${imgSrc}; ` +
    "object-src 'none'; " +
    "frame-ancestors 'none';"
  );
}

export const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';

const BASELINE_HEADERS: Record<string, string> = {
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

export interface ResponseHeaderOptions {
  apiPath?: boolean;
  varyOrigin?: boolean;
  env?: Env;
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

export async function deferTask(source: Ctx | ExecutionContext, task: Promise<unknown>): Promise<void> {
  const safe = task.catch(() => {});
  try {
    if ('executionCtx' in source) source.executionCtx.waitUntil(safe);
    else (source as ExecutionContext).waitUntil(safe);
  } catch {
    await safe;
  }
}

const statusCode = (e: unknown, fallback = 500) => statusOf(e, fallback) as ContentfulStatusCode;

export const json =
  (fn: (c: Ctx) => Promise<Response>) =>
  async (c: Ctx): Promise<Response> => {
    try {
      return await fn(c);
    } catch (e) {
      return c.json({ error: publicMessage(e, MESSAGES.internal) }, statusCode(e));
    }
  };

export const html =
  (fn: (c: Ctx) => Promise<Response>) =>
  async (c: Ctx): Promise<Response> => {
    try {
      return await fn(c);
    } catch (e) {
      return c.html(errorPage(publicMessage(e, MESSAGES.operationFailed), ''), statusCode(e));
    }
  };

export const text =
  (fn: (c: Ctx) => Promise<Response>) =>
  async (c: Ctx): Promise<Response> => {
    try {
      return await fn(c);
    } catch (e) {
      return c.text(publicMessage(e, MESSAGES.internal), statusCode(e));
    }
  };

export const compatOk = (c: Ctx, detail: unknown, msg = 'success') => c.json({ code: 200, msg, detail });

export const compatFail = (c: Ctx, status: number, msg: string) =>
  c.json({ code: status, msg }, status as ContentfulStatusCode);

export const compat =
  (fn: (c: Ctx) => Promise<Response>) =>
  async (c: Ctx): Promise<Response> => {
    try {
      return await fn(c);
    } catch (e) {
      return compatFail(c, statusOf(e), publicMessage(e, MESSAGES.internal));
    }
  };

export const codeOf = (c: Ctx): string =>
  (c.req.param('code') ?? c.req.query('code') ?? c.req.query('key') ?? '').trim();

export const pathParam = (c: Ctx, name: string): string => (c.req.param(name) ?? '').trim();

export const isHead = (c: Ctx): boolean => c.req.method === 'HEAD';

export const baseUrlOf = (c: Ctx): string => getBaseUrl(new URL(c.req.url).origin, c.req.header('host'));

export const fileFilters = (c: Ctx): FileFilters => ({
  keyword: (c.req.query('keyword') ?? '').trim(),
  dateFrom: c.req.query('date_from') ?? '',
  dateTo: c.req.query('date_to') ?? '',
  sort: c.req.query('sort') ?? 'newest',
});

export const noStore = (c: Ctx) => c.header('Cache-Control', 'no-store');
