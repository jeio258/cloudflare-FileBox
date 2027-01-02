import type { Context } from 'hono';
import type { Env } from './types';
import { cachePublic } from './respond';

type Ctx = Context<{ Bindings: Env }>;

function cacheControl(ttl: number, swr?: number): string {
  return `public, max-age=${ttl}, s-maxage=${ttl}${swr ? `, stale-while-revalidate=${swr}` : ''}`;
}

export interface CachedOptions {
  swr?: number;
  ignoreQuery?: boolean;
}

const CACHED_AT_HEADER = 'x-fcb-cached-at';

function hasEdgeCache(): boolean {
  return typeof caches !== 'undefined' && typeof caches.open === 'function';
}

function cacheable(c: Ctx): boolean {
  if (c.req.method !== 'GET') return false;
  if (c.req.header('Authorization') || c.req.header('Cookie')) return false;
  const control = c.req.header('Cache-Control');
  return !control || !/no-store|no-cache/i.test(control);
}

function stripMeta(res: Response): Response {
  if (!res.headers.has(CACHED_AT_HEADER)) return res;
  const headers = new Headers(res.headers);
  headers.delete(CACHED_AT_HEADER);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

function buildCacheEntry(res: Response, headers: Headers): Response {
  const cacheHeaders = new Headers(headers);
  cacheHeaders.set(CACHED_AT_HEADER, String(Date.now()));
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: cacheHeaders });
}

function deferTask(c: Ctx, task: Promise<unknown>): Promise<void> {
  const safe = task.then(() => undefined, () => undefined);
  try {
    c.executionCtx.waitUntil(safe);
    return Promise.resolve();
  } catch {
    return safe;
  }
}

interface InternalCachedOptions extends CachedOptions {
  ttlMs: number;
}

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
      const ageMs = Date.now() - storedAt;
      if (ageMs <= opts.ttlMs) return stripMeta(hit);
      if (ageMs <= opts.ttlMs + opts.swr * 1000) {
        const revalidate = (async () => {
          try {
            const res = await render();
            if (res.status !== 200) return;
            await cache.put(key, buildCacheEntry(res, headersOf(res))).catch(() => {});
          } catch {
          }
        })();
        void deferTask(c, revalidate);
        return stripMeta(hit);
      }
    }
  }

  const res = await render();
  if (res.status !== 200) return res;
  const headers = headersOf(res);
  const toCache = buildCacheEntry(res, headers);
  const returnHeaders = new Headers(headers);
  returnHeaders.delete(CACHED_AT_HEADER);
  const toReturn = new Response(toCache.clone().body, { status: res.status, statusText: res.statusText, headers: returnHeaders });
  await deferTask(c, cache.put(key, toCache).catch(() => {}));
  return toReturn;
}

export function cached(
  c: Ctx,
  ttl: number,
  render: () => Promise<Response>,
  opts: CachedOptions = {},
): Promise<Response> {
  if (!hasEdgeCache()) return render().then((res) => cachePublic(res, ttl, opts.swr));
  return serveCache(c, render, { ...opts, ttlMs: ttl * 1000 }, (res) => {
    const headers = new Headers(res.headers);
    headers.set('Cache-Control', cacheControl(ttl, opts.swr));
    return headers;
  });
}

export function cachedAsset(c: Ctx, render: () => Promise<Response>): Promise<Response> {
  if (!hasEdgeCache()) return render();
  return serveCache(c, render, { ttlMs: 0 }, (res) => new Headers(res.headers));
}
