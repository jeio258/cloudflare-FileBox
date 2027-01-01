import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { Env } from './types';
import { getConfig } from './config';
import { ensureSchema } from './db';
import { runMaintenance } from './maintenance';
import { errorPage } from './templates/pages';
import { registerPageRoutes } from './routes/pages';
import { registerStaticRoutes } from './routes/static';
import { registerApiRoutes } from './routes/api';
import { registerAdminRoutes } from './routes/admin';
import { withResponseHeaders } from './respond';
import { MESSAGES, publicMessage, statusOf } from './utils';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

const app = new Hono<{ Bindings: Env }>();

app.use('*', cors({ origin: 'self', allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'] }));

app.use('*', async (c, next) => {
  await next();
  c.res = withResponseHeaders(c.res, { apiPath: c.req.path.startsWith('/api/'), env: c.env });
});

app.use('*', async (c, next) => {
  await ensureSchema(c.env.DB);
  await next();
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
  const isApi = c.req.path.startsWith('/api/') && !c.req.path.startsWith('/api/download') && !c.req.path.startsWith('/api/stream');
  if (isApi) {
    return withResponseHeaders(c.json({ error: publicMessage(err, MESSAGES.internal) }, status), {
      apiPath: true,
      varyOrigin: true,
      env: c.env,
    });
  }
  return withResponseHeaders(
    c.html(errorPage(publicMessage(err, MESSAGES.operationFailed), '', ''), status),
    { varyOrigin: true, env: c.env },
  );
});

registerStaticRoutes(app);
registerPageRoutes(app);
registerApiRoutes(app);
registerAdminRoutes(app);

app.all('/api/*', (c) => c.json({ error: 'Not Found' }, 404));

app.all('*', async (c) => {
  const config = await getConfig(c.env).catch(() => ({ wallpaperUrl: '' }));
  return c.html(errorPage('页面不存在', '请检查地址是否正确', config.wallpaperUrl), 404);
});

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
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
