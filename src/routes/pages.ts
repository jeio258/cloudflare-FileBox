import type { Hono } from 'hono';
import type { Env } from '../types';
import { getConfig } from '../config';
import { getFileByCode } from '../db';
import { assertLookupAllowed, loadTextView } from '../files';
import { homePage, retrievePage, filePage } from '../templates/pages';
import { turnstileConfigured, turnstileSiteKey } from '../turnstile';
import { CHUNK_THRESHOLD, fileKey, getClientIp, isValidCode } from '../utils';
import { baseUrlOf, deferTask, noStore, pathParam } from '../respond';
import { cached } from '../cache';

async function renderHome(env: Env): Promise<Response> {
  const config = await getConfig(env);
  return new Response(
    homePage({
      chunkThreshold: Math.min(config.maxSize, CHUNK_THRESHOLD),
      maxFileSize: config.maxSize,
      defaultExpireDays: config.defaultExpireDays,
      turnstileSiteKey: config.turnstileEnabled && turnstileConfigured(env) ? turnstileSiteKey(env) : '',
      wallpaperUrl: config.wallpaperUrl,
    }),
    { headers: { 'Content-Type': 'text/html; charset=UTF-8' } },
  );
}
export function registerPageRoutes(app: Hono<{ Bindings: Env }>): void {

  app.get('/', (c) =>
    cached(c, 30, () => renderHome(c.env), { swr: 300, ignoreQuery: true }),
  );

  app.get('/r', async (c) => {
    const code = (c.req.query('code') ?? '').trim();
    if (code) return c.redirect(`/r/${encodeURIComponent(code)}`);
    noStore(c);
    return c.html(retrievePage(undefined, (await getConfig(c.env)).wallpaperUrl));
  });

  app.get('/r/:code', async (c) => {
    noStore(c);
    const code = pathParam(c, 'code');
    const ip = getClientIp(c.req.raw.headers);
    const objPromise: Promise<R2ObjectBody | null> =
      isValidCode(code) ? c.env.FILE_STORE.get(fileKey(code)) : Promise.resolve(null);
    objPromise.catch(() => {});
    const [file, config] = await Promise.all([getFileByCode(c.env.DB, code), getConfig(c.env)]);
    if (!file) {
      void objPromise.then((obj) => obj?.body?.cancel()).catch(() => {});
      await assertLookupAllowed(c.env, ip);
      return c.html(retrievePage(code, config.wallpaperUrl));
    }
    if (!file.isText) {
      void objPromise.then((obj) => obj?.body?.cancel()).catch(() => {});
      return c.html(filePage(file, baseUrlOf(c), config.wallpaperUrl));
    }
    const view = await loadTextView(c.env, file, {
      defer: (task) => {
        void deferTask(c, task);
      },
      objPromise,
    });
    if (view.status === 'maxExceeded') {
      return c.html(
        filePage(file, baseUrlOf(c), config.wallpaperUrl, { error: '该内容已达最大查看次数。' }),
      );
    }
    if (view.status === 'notFound') {
      return c.html(
        filePage(file, baseUrlOf(c), config.wallpaperUrl, { error: '内容不存在或已被清理。' }),
      );
    }
    return c.html(filePage(file, baseUrlOf(c), config.wallpaperUrl, { text: view.text }));
  });

}
