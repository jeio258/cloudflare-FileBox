import type { Hono } from 'hono';
import type { Env } from '../types';
import { HOME_JS_MIN } from '../templates/home-script.min';
import { cachedAsset } from '../cache';
import { IMMUTABLE_CACHE } from '../respond';

export function registerStaticRoutes(app: Hono<{ Bindings: Env }>): void {
  app.get('/robots.txt', (c) =>
    cachedAsset(
      c,
      async () =>
        new Response('User-agent: *\nAllow: /\n', {
          headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'public, max-age=3600',
          },
        }),
    ),
  );
  app.get('/static/home.js', (c) =>
    cachedAsset(
      c,
      async () =>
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
