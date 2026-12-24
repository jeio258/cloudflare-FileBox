/**
 * 静态资源路由：样式表与首页脚本。
 * 均带内容哈希 URL + immutable 长缓存，改动靠 URL 变化失效。
 */

import type { Hono } from 'hono';
import type { Env } from '../types';
import { STYLE } from '../templates/style';
import { HOME_JS } from '../templates/home-script';
import { cachedAsset } from '../cache';
import { IMMUTABLE_CACHE } from '../respond';

export function registerStaticRoutes(app: Hono<{ Bindings: Env }>): void {

  app.get('/static/style.css', (c) =>
    cachedAsset(c, async () =>
      new Response(STYLE, {
        headers: { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': IMMUTABLE_CACHE },
      }),
    ),
  );

  // 首页脚本外置：内容哈希换 URL + immutable，避免每次请求都重新下载 ~19KB 内联 JS
  app.get('/static/home.js', (c) =>
    cachedAsset(c, async () =>
      new Response(HOME_JS, {
        headers: {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': IMMUTABLE_CACHE,
          'X-Content-Type-Options': 'nosniff',
        },
      }),
    ),
  );
}