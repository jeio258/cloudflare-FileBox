/**
 * 路由响应层：三种对外形态的唯一出口，避免每个路由各写一套 try/catch。
 *   json   — Web JSON：错误 `{ error }`
 *   html   — 页面：错误渲染错误页
 *   compat — 兼容 API：`{ code, msg, detail }`
 * 未知异常一律掩码，只记录日志，不向客户端泄露内部实现。
 */

import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { Env, FileFilters } from './types';
import { MESSAGES, getBaseUrl, publicMessage, statusOf } from './utils';
import { errorPage } from './templates/pages';

export type Ctx = Context<{ Bindings: Env }>;

const CSP =
  "default-src 'self'; " +
  // Cloudflare Web Analytics 由边缘自动注入，不放开会被 CSP 拦掉并产生控制台报错
  "script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com https://challenges.cloudflare.com; " +
  "connect-src 'self' https://cloudflareinsights.com https://challenges.cloudflare.com; " +
  "frame-src https://challenges.cloudflare.com; " +
  "style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' https://t.alcy.cc https://q1.qlogo.cn https: data: blob:; " +
  "object-src 'none'; " +
  "frame-ancestors 'none';";

export const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';

const BASELINE_HEADERS: Record<string, string> = {
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': CSP,
  'X-Content-Type-Options': 'nosniff',
};

export interface ResponseHeaderOptions {
  /** /api/* 默认禁止共享缓存；已有 Cache-Control（如 immutable 静态/缩略图）保留自身策略 */
  apiPath?: boolean;
  /** 数据面绕过 Hono cors 时需自行声明 Vary: Origin */
  varyOrigin?: boolean;
}

/** 统一补齐全站安全头与缓存策略（Hono 中间件、onError、数据面共用同一规则） */
export function applyResponseHeaders(headers: Headers, opts: ResponseHeaderOptions = {}): void {
  for (const [k, v] of Object.entries(BASELINE_HEADERS)) headers.set(k, v);
  if (opts.varyOrigin) headers.set('Vary', 'Origin');
  if (opts.apiPath && !headers.has('Cache-Control')) headers.set('Cache-Control', 'no-store');
}

/**
 * 给任意 Response 补齐策略头：响应头可写时直接修改，避免复制流式响应体；
 * 不可写（如 c.html()/c.json() 复用响应）时才重建 Response。
 */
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

/** 数据面（绕过 Hono）使用的原生响应构造器 */
export function htmlResponse(html: string, status = 200): Response {
  return new Response(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

/** 安全调度后台任务：有 executionCtx 走 waitUntil，否则退化为等待任务完成 */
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

// ===================== 请求参数 =====================

/** 取件码：兼容 path 参数与 query 的 code/key 两种写法 */
export const codeOf = (c: Ctx): string =>
  (c.req.param('code') ?? c.req.query('code') ?? c.req.query('key') ?? '').trim();

/** 路径参数（去空白，缺失返回空串） */
export const pathParam = (c: Ctx, name: string): string => (c.req.param(name) ?? '').trim();

export const isHead = (c: Ctx): boolean => c.req.method === 'HEAD';

export const baseUrlOf = (c: Ctx): string => getBaseUrl(new URL(c.req.url).origin, c.req.header('host'));

/** 文件列表筛选参数解析（管理端页面与兼容 API 共用） */
export const fileFilters = (c: Ctx): FileFilters => ({
  keyword: (c.req.query('keyword') ?? '').trim(),
  dateFrom: c.req.query('date_from') ?? '',
  dateTo: c.req.query('date_to') ?? '',
  sort: c.req.query('sort') ?? 'newest',
});

/** 私密内容禁止缓存 */
export const noStore = (c: Ctx) => c.header('Cache-Control', 'no-store');
