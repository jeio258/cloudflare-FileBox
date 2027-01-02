import { Hono } from 'hono';
import type { Env } from './types';
import { getConfig } from './config';
import { errorPage } from './templates/pages';
import { registerPageRoutes } from './routes/pages';
import { registerStaticRoutes } from './routes/static';
import { registerApiRoutes } from './routes/api';
import { registerAdminRoutes } from './routes/admin';
import { maybeCompress, withResponseHeaders } from './respond';
import { MESSAGES, publicMessage, statusOf } from './utils';
import type { ContentfulStatusCode } from 'hono/utils/http-status';

function errorsAsHtml(path: string): boolean {
  return path === '/api/text' || path.startsWith('/api/text/') || path.startsWith('/api/download/') || path === '/api/download';
}

export const app = new Hono<{ Bindings: Env }>();


app.use('*', async (c, next) => {
  await next();
  const withHeaders = withResponseHeaders(c.res, { apiPath: c.req.path.startsWith('/api/'), env: c.env });
  c.res = await maybeCompress(c.req.raw, withHeaders);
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
  if (c.req.path.startsWith('/api/') && !errorsAsHtml(c.req.path)) {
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

export default app;
