import type { Hono } from 'hono';
import type { Env } from '../types';
import { HOME_JS_MIN } from '../templates/home-script.min';
import { STYLE } from '../templates/style';
import { cachedAsset } from '../cache';
import { IMMUTABLE_CACHE } from '../respond';

export function registerStaticRoutes(app: Hono<{ Bindings: Env }>): void {
  app.get('/static/style.css', (c) =>
    cachedAsset(c, async () =>
      new Response(STYLE, {
        headers: {
          'Content-Type': 'text/css; charset=utf-8',
          'Cache-Control': IMMUTABLE_CACHE,
          'X-Content-Type-Options': 'nosniff',
        },
      }),
    ),
  );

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
