import { Hono } from 'hono';
import { cors } from 'hono/cors';

import type { Env } from './types';
import { ensureSchemaSafe } from './db';
import { getConfig } from './config';
import { runMaintenance } from './maintenance';
import { errorPage } from './templates/pages';
import { registerStaticRoutes } from './routes/static';
import { registerPageRoutes } from './routes/pages';
import { registerApiRoutes } from './routes/api';
import { registerAdminRoutes } from './routes/admin';
import compatApi from './routes/compat';
import { deferTask, withResponseHeaders } from './respond';
import { probeStorage } from './store';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { MESSAGES, publicMessage, statusOf } from './utils';
import {
  handleChunkPutDataPlane,
  handleDownloadDataPlane,
  handleUploadDataPlane,
  matchChunkPut,
  matchDownloadCode,
} from './dataplane';

const app = new Hono<{ Bindings: Env }>();

app.use('*', cors({ origin: 'self', allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'] }));

app.use('*', async (c, next) => {
  await next();

  c.res = withResponseHeaders(c.res, { apiPath: c.req.path.startsWith('/api/'), env: c.env });
});

app.use('*', async (c, next) => {
  await ensureSchemaSafe(c.env.DB);
  await next();
  void deferTask(c, probeStorage(c.env).catch(() => {}));
});

app.onError((err, c) => {
  console.error(
    JSON.stringify({
      event: 'unhandled_error',
      method: c.req.method,
      path: c.req.path,
      error: String(err),
    }),
  );
  const status = statusOf(err, 500) as ContentfulStatusCode;
  const isApi = c.req.path.startsWith('/api/');
  const res = isApi
    ? c.json({ error: publicMessage(err, MESSAGES.internal) }, status)
    : c.html(errorPage(publicMessage(err, MESSAGES.operationFailed), '', ''), status);
  return withResponseHeaders(res, { apiPath: isApi, varyOrigin: true, env: c.env });
});

registerStaticRoutes(app);
registerPageRoutes(app);
registerApiRoutes(app);
registerAdminRoutes(app);

app.route('/api', compatApi);
app.all('/api/*', (c) => c.json({ code: 404, msg: 'Not Found' }, 404));

app.all('*', async (c) => {
  const { wallpaperUrl } = await getConfig(c.env).catch(() => ({ wallpaperUrl: '' }));
  return c.html(errorPage('页面不存在', '请检查地址是否正确', wallpaperUrl), 404);
});

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'GET' || request.method === 'HEAD') {
      const code = matchDownloadCode(url);
      if (code !== null) return handleDownloadDataPlane(request, env, ctx, code);
    }
    if (request.method === 'POST' && url.pathname === '/api/upload') {
      return handleUploadDataPlane(request, env);
    }
    if (request.method === 'PUT') {
      const chunk = matchChunkPut(url);
      if (chunk) return handleChunkPutDataPlane(request, env, chunk.uploadId, chunk.index);
    }
    return app.fetch(request, env, ctx);
  },

  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      (async () => {
        try {
          const report = await runMaintenance(env);
          console.log(JSON.stringify({ event: 'scheduled_cleanup', ...report }));
        } catch (e) {
          console.error(JSON.stringify({ event: 'scheduled_cleanup_error', error: String(e) }));
        }
      })(),
    );
  },
};
