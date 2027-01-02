import type { Hono } from 'hono';
import type { Env } from '../types';
import { CONFIG_READ_KEYS, configFromSettings, getConfig } from '../config';
import { getFileWithSettings, incrementDownloads } from '../db';
import { homePage, retrievePage, filePage, errorPage } from '../templates/pages';
import { turnstileConfigured, turnstileSiteKey } from '../turnstile';
import { CHUNK_SIZE, getClientIp, isValidCode, MESSAGES } from '../utils';
import { baseUrlOf, noStore, pathParam } from '../respond';
import { cached } from '../cache';
import { allowRate } from '../rate';
import { generateQRCodeGIF } from '../qr';

async function renderHome(env: Env): Promise<Response> {
  const config = await getConfig(env);
  return new Response(
    homePage({
      chunkThreshold: Math.min(config.maxSize, CHUNK_SIZE),
      maxFileSize: config.maxSize,
      defaultExpireDays: config.defaultExpireDays,
      turnstileSiteKey: config.turnstileEnabled && turnstileConfigured(env) ? turnstileSiteKey(env) : '',
      wallpaperUrl: config.wallpaperUrl,
    }),
    { headers: { 'Content-Type': 'text/html; charset=UTF-8' } },
  );
}

export function registerPageRoutes(app: Hono<{ Bindings: Env }>): void {
  app.get('/', (c) => cached(c, 300, () => renderHome(c.env), { swr: 600, ignoreQuery: true }));

  app.get('/r', async (c) => {
    const code = (c.req.query('code') ?? '').trim();
    if (code) return c.redirect(`/r/${encodeURIComponent(code)}`);
    c.header('Cache-Control', 'private, max-age=30');
    return c.html(retrievePage(undefined, (await getConfig(c.env)).wallpaperUrl));
  });

  app.get('/r/:code', async (c) => {
    const code = pathParam(c, 'code');
    if (!isValidCode(code)) {
      noStore(c);
      let wallpaper = '';
      try {
        wallpaper = (await getConfig(c.env)).wallpaperUrl;
      } catch {
        wallpaper = '';
      }
      return c.html(retrievePage(code, wallpaper));
    }
    const { file, settings } = await getFileWithSettings(c.env.DB, code, CONFIG_READ_KEYS);
    const config = configFromSettings(settings);
    if (!file) {
      noStore(c);
      const allowed = await allowRate(c.env.DB, 'lookup', getClientIp(c.req.raw.headers) || 'unknown');
      if (!allowed) return c.html(errorPage(MESSAGES.operationFailed, '查询失败次数过多，请稍后再试', config.wallpaperUrl), 429);
      return c.html(retrievePage(code, config.wallpaperUrl));
    }
    const baseUrl = baseUrlOf(c);
    if (!file.isText) {
      c.header('Cache-Control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=60');
      return c.html(filePage(file, baseUrl, config.wallpaperUrl));
    }
    noStore(c);
    const purpose = `${c.req.header('sec-purpose') ?? ''} ${c.req.header('purpose') ?? ''}`.toLowerCase();
    const counting = c.req.method === 'GET' && !purpose.includes('prefetch') && !purpose.includes('prerender');
    if (counting) {
      const counted = await incrementDownloads(c.env.DB, code);
      if (!counted) {
        return c.html(filePage(file, baseUrl, config.wallpaperUrl, { error: '该内容已达最大查看次数。' }));
      }
      return c.html(filePage(file, baseUrl, config.wallpaperUrl, { text: file.textBody }));
    }
    if (file.maxDownloads >= 0 && file.downloadCount >= file.maxDownloads) {
      return c.html(filePage(file, baseUrl, config.wallpaperUrl, { error: '该内容已达最大查看次数。' }));
    }
    return c.html(filePage(file, baseUrl, config.wallpaperUrl, { text: file.textBody }));
  });

  app.get('/qrcode/:code', async (c) => {
    const code = pathParam(c, 'code');
    if (!isValidCode(code)) return c.body(null, 404);
    const gif = await generateQRCodeGIF(`${baseUrlOf(c)}/r/${code}`, 200);
    const buf = new ArrayBuffer(gif.byteLength);
    new Uint8Array(buf).set(gif);
    return new Response(buf, {
      headers: {
        'Content-Type': 'image/gif',
        'Cache-Control': 'public, max-age=3600',
      },
    });
  });
}
