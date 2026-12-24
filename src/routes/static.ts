/**
 * 静态资源路由：首页脚本。
 * 带内容哈希 URL + immutable 长缓存，改动靠 URL 变化失效；样式已随页面内联，不再单独提供 CSS。
 */

import type { Hono } from 'hono';
import type { Env } from '../types';
import { HOME_JS_MIN } from '../templates/home-script.min';
import { cachedAsset } from '../cache';
import { IMMUTABLE_CACHE } from '../respond';

export function registerStaticRoutes(app: Hono<{ Bindings: Env }>): void {

  // 首页脚本外置：内容哈希换 URL + immutable，避免每次请求都重新下载内联 JS
  app.get('/static/home.js', (c) =>
    cachedAsset(c, async () =>
      new Response(HOME_JS_MIN, {
        headers: {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': IMMUTABLE_CACHE,
          'X-Content-Type-Options': 'nosniff',
        },
      }),
    ),
  );
}
