/**
 * FileCodeBox Worker 入口：中间件、惰性建表、路由装配与 Cron。
 * 页面/业务/管理路由见 routes/{pages,api,admin,static}.ts，兼容 API 见 routes/compat.ts。
 */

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
import { applyBaselineHeaders } from './respond';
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

// ===================== 中间件 =====================

app.use('*', cors({ origin: 'self', allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'] }));

app.use('*', async (c, next) => {
  await next();

  const applyHeaders = (headers: Headers) => {
    applyBaselineHeaders(headers);
    // 私密内容与状态接口默认不缓存；已带 Cache-Control 的响应（如 immutable 缩略图）保留自身策略
    if (c.req.path.startsWith('/api/') && !headers.has('Cache-Control')) {
      headers.set('Cache-Control', 'no-store');
    }
  };

  // 可写时直接改响应头，不重建 Response：重建会把流式响应体再包一层，
  // 下载等流式响应会被多一层转发。只有 immutable 头（c.html()/c.json()）才重建。
  try {
    applyHeaders(c.res.headers);
  } catch {
    const headers = new Headers(c.res.headers);
    applyHeaders(headers);
    c.res = new Response(c.res.body, { status: c.res.status, statusText: c.res.statusText, headers });
  }
});

app.use('*', async (c, next) => {
  // 建表失败不阻断请求：后续查询会暴露具体错误，避免整站 500
  await ensureSchemaSafe(c.env.DB);
  await next();
});

// 未捕获异常统一兜底：记录日志，返回安全头齐全的安全响应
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
  let res: Response;
  if (c.req.path.startsWith('/api/')) {
    res = c.json({ error: publicMessage(err, MESSAGES.internal) }, status);
    if (!res.headers.has('Cache-Control')) res.headers.set('Cache-Control', 'no-store');
  } else {
    res = c.html(errorPage(publicMessage(err, MESSAGES.operationFailed), '', ''), status);
  }
  try {
    applyBaselineHeaders(res.headers);
    res.headers.set('Vary', 'Origin');
    return res;
  } catch {
    const headers = new Headers(res.headers);
    applyBaselineHeaders(headers);
    headers.set('Vary', 'Origin');
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  }
});

// ===================== 路由装配 =====================

// 装配顺序即匹配优先级：静态 → 页面 → 业务 API → 管理/自检 → 兼容 API → 兜底
registerStaticRoutes(app);
registerPageRoutes(app);
registerApiRoutes(app);
registerAdminRoutes(app);

// 兼容 API 必须晚于 Web 路由注册，未知 /api/* 返回 404 而不是落到首页
app.route('/api', compatApi);
app.all('/api/*', (c) => c.json({ code: 404, msg: 'Not Found' }, 404));

// 全站兜底必须最后注册，否则会抢在兼容 API 之前吃掉 /api/* 请求
// 未知路径返回真正的 404（不再回首页冒充正常页面）
app.all('*', async (c) => {
  const { wallpaperUrl } = await getConfig(c.env).catch(() => ({ wallpaperUrl: '' }));
  return c.html(errorPage('页面不存在', '请检查地址是否正确', wallpaperUrl), 404);
});

// ===================== 入口 =====================

export default {
  /** 入口：传输数据面（下载 / 普通上传 / 分片 PUT）直接从入口分流，不进 Hono 路由与全局中间件；其余交给 Hono */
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

  /** Cron：幂等建表 + 过期/孤儿/限流/分片任务/无主码清理 */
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
