/**
 * 边缘缓存：Cloudflare 不会自动缓存 Worker 响应（响应头里看不到 cf-cache-status），
 * 想让"只依赖配置"的页面真正命中边缘，必须显式用 Cache API。
 *
 * 只缓存匿名、无 Cookie 的 GET；带 Cookie 或 Authorization 一律跳过，
 * 避免把管理员/私密内容落到共享缓存。
 */

import type { Context } from 'hono';
import type { Env } from './types';
import { deferTask } from './respond';

type Ctx = Context<{ Bindings: Env }>;

/** 统一生成公共缓存头（页面与二维码等共用） */
function cacheControl(ttl: number, swr?: number): string {
  return `public, max-age=${ttl}, s-maxage=${ttl}${swr ? `, stale-while-revalidate=${swr}` : ''}`;
}

export interface CachedOptions {
  /** stale-while-revalidate 秒数：过期后先回旧内容并后台刷新 */
  swr?: number;
  /** 缓存键忽略 query（仅首页使用；静态资源必须保留 ?v= 版本键） */
  ignoreQuery?: boolean;
}

const CACHED_AT_HEADER = 'x-fcb-cached-at';

/** 请求是否适合走共享缓存 */
function cacheable(c: Ctx): boolean {
  if (c.req.method !== 'GET') return false;
  if (c.req.header('Authorization') || c.req.header('Cookie')) return false;
  const cacheControl = c.req.header('Cache-Control');
  return !cacheControl || !/no-store|no-cache/i.test(cacheControl);
}

/** 缓存时间戳只留在缓存副本中，返回客户端前剥离内部头 */
function stripMeta(res: Response): Response {
  if (!res.headers.has(CACHED_AT_HEADER)) return res;
  const headers = new Headers(res.headers);
  headers.delete(CACHED_AT_HEADER);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

/** 构造带写入时间戳的缓存副本 */
function buildCacheEntry(res: Response, headers: Headers): Response {
  const cacheHeaders = new Headers(headers);
  cacheHeaders.set(CACHED_AT_HEADER, String(Date.now()));
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: cacheHeaders });
}

interface InternalCachedOptions extends CachedOptions {
  ttlMs: number;
}

/**
 * 读缓存 → 命中直接返回；未命中执行 render 写入缓存。
 * 缓存键默认用完整请求 URL（含 query），静态资源版本键不被合并；
 * ignoreQuery 时仅保留 origin + pathname。
 */
async function serveCache(
  c: Ctx,
  render: () => Promise<Response>,
  opts: InternalCachedOptions,
  headersOf: (res: Response) => Headers,
): Promise<Response> {
  if (!cacheable(c)) {
    const res = await render();
    if (res.status !== 200) return res;
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers: headersOf(res) });
  }

  const cache = await caches.open('fcb-edge');
  const keyUrl = new URL(c.req.url);
  if (opts.ignoreQuery) keyUrl.search = '';
  const key = new Request(keyUrl.toString(), { method: 'GET' });

  const hit = await cache.match(key).catch(() => undefined);
  if (hit) {
    if (!opts.swr) return stripMeta(hit);

    const storedAt = Number(hit.headers.get(CACHED_AT_HEADER));
    if (Number.isFinite(storedAt) && storedAt > 0) {
      const ttlMs = opts.ttlMs;
      const swrMs = opts.swr * 1000;
      const ageMs = Date.now() - storedAt;
      if (ageMs <= ttlMs) return stripMeta(hit);
      if (ageMs <= ttlMs + swrMs) {
        const revalidate = (async () => {
          try {
            const res = await render();
            if (res.status !== 200) return;
            await cache.put(key, buildCacheEntry(res, headersOf(res))).catch(() => {});
          } catch {
            // 后台刷新失败保留旧缓存，等下次请求重试
          }
        })();
        void deferTask(c, revalidate);
        return stripMeta(hit);
      }
    }
    // 无法判断写入时间或已超过 swr 窗口：按未命中同步重建
  }

  const res = await render();
  if (res.status !== 200) return res;

  const headers = headersOf(res);
  const toCache = buildCacheEntry(res, headers);
  const returnHeaders = new Headers(headers);
  returnHeaders.delete(CACHED_AT_HEADER);
  const toReturn = new Response(toCache.clone().body, {
    status: res.status,
    statusText: res.statusText,
    headers: returnHeaders,
  });
  await deferTask(c, cache.put(key, toCache).catch(() => {}));
  return toReturn;
}

/** 通用页面/数据缓存：Cache-Control 由 cached 统一生成 */
export function cached(
  c: Ctx,
  ttl: number,
  render: () => Promise<Response>,
  opts: CachedOptions = {},
): Promise<Response> {
  const internal: InternalCachedOptions = { ...opts, ttlMs: ttl * 1000 };
  return serveCache(c, render, internal, (res) => {
    const headers = new Headers(res.headers);
    headers.set('Cache-Control', cacheControl(ttl, opts.swr));
    return headers;
  });
}

/** 静态资源缓存：保留 render 自带的 Cache-Control（如一年 immutable） */
export function cachedAsset(c: Ctx, render: () => Promise<Response>): Promise<Response> {
  return serveCache(c, render, { ttlMs: 0 }, (res) => new Headers(res.headers));
}

/** 配置变更后清掉受影响的边缘缓存页（如首页），避免最长 ttl 内继续看到旧内容 */
export async function purgeEdge(c: Ctx, paths: string[]): Promise<void> {
  const origin = new URL(c.req.url).origin;
  const cache = await caches.open('fcb-edge');
  await Promise.all(paths.map((p) => cache.delete(new Request(origin + p)).catch(() => false)));
}
