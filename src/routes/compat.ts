/**
 * FileCodeBox 兼容 API（v2.1.0），挂载在 /api。
 * 成功响应 `{ code: 200, msg, detail }`，失败响应 `{ code: status, msg }`；
 * 本文件只做路由与格式转换，业务逻辑全部来自领域模块。
 * 所有路径统一兼容带/不带尾斜杠；GET 下载与共享语义一致，HEAD 不计数。
 * 文档: https://fcb-docs.aiuo.net/api/
 */

import { Hono } from 'hono';
import type { Env } from '../types';
import { configToApi, getConfig, updateConfig } from '../config';
import { getDashboardStats, getFileById, listFiles } from '../db';
import { changePassword, isAdminAuthed, login } from '../auth';
import {
  buildDownloadResponse,
  deleteStoredFile,
  displayFilename,
  rangeNotSatisfiableResponse,
  resolveShare,
} from '../files';
import { uploadFile, uploadText } from '../upload';
import { MESSAGES, formatFileSize, getClientIp } from '../utils';
import { codeOf, compat, compatFail, compatOk, deferTask, fileFilters, type Ctx } from '../respond';
import { purgeEdge } from '../cache';

type CompatHandler = (c: Ctx) => Response | Promise<Response>;
type CompatMethod = 'get' | 'post' | 'delete' | 'patch';

const api = new Hono<{ Bindings: Env }>();
const adminApi = new Hono<{ Bindings: Env }>();

/** 兼容带/不带尾斜杠；GET 可按需挂 HEAD（handler 内自行判断 isHead，避免 HEAD 误计数） */
function register(
  target: Hono<{ Bindings: Env }>,
  method: CompatMethod,
  path: string,
  handler: CompatHandler,
  opts: { head?: boolean } = {},
): void {
  const paths = [path, `${path}/`];
  for (const p of paths) {
    if (method === 'get') {
      target.get(p, handler);
      if (opts.head) target.on('HEAD', p, handler);
    } else if (method === 'post') {
      target.post(p, handler);
    } else if (method === 'delete') {
      target.delete(p, handler);
    } else {
      target.patch(p, handler);
    }
  }
}

// ===================== 认证（公开） =====================

register(api, 'post', '/admin/login', compat(async (c) => {
  const body = await c.req.json<{ password?: string }>().catch(() => null);
  const password = body?.password ?? '';
  if (!password) return compatFail(c, 422, MESSAGES.passwordRequired);

  const result = await login(c, c.env, password);
  if (!result.success) return compatFail(c, result.status, result.error);
  return compatOk(c, { token: result.token, token_type: 'Bearer' });
}));

// ===================== 分享 =====================

register(api, 'post', '/share/text', compat(async (c) => compatOk(c, { code: (await uploadText(c.env, c.req.raw)).code })));

register(api, 'post', '/share/file', compat(async (c) => {
  const result = await uploadFile(c.env, c.req.raw);
  return compatOk(c, { code: result.code, name: result.filename });
}));

/** GET 计入查看次数，POST 仅查询；GET 返回文本正文但受计数与上限约束 */
async function selectHandler(c: Ctx, count: boolean): Promise<Response> {
  const lookup = await resolveShare(c.env, codeOf(c), {
    count,
    isHead: c.req.method === 'HEAD',
    clientIp: getClientIp(c.req.raw.headers),
  });
  if (lookup.status === 'notFound') return compatFail(c, 404, MESSAGES.notFound);
  if (lookup.status === 'maxExceeded') return compatFail(c, 403, MESSAGES.maxExceeded);
  if (lookup.status === 'rangeNotSatisfiable') return compatFail(c, 416, MESSAGES.rangeNotSatisfiable);

  const { file, obj } = lookup;
  let text: string | undefined;
  if (count && file.isText) text = await obj.text();
  else await obj.body?.cancel().catch(() => {});
  return compatOk(c, {
    code: file.code,
    name: displayFilename(file),
    size: file.size,
    // POST 只查状态，绝不顺带读出正文（否则 max_downloads 被绕过）
    text,
  });
}

register(api, 'get', '/share/select', compat((c) => selectHandler(c, true)));
register(api, 'post', '/share/select', compat((c) => selectHandler(c, false)));

register(api, 'get', '/share/download', compat(async (c) => {
  const isHead = c.req.method === 'HEAD';
  const lookup = await resolveShare(c.env, codeOf(c), {
    count: true,
    isHead,
    clientIp: getClientIp(c.req.raw.headers),
    rangeHeader: c.req.header('range'),
    ifRange: c.req.header('if-range'),
    continuation: c.req.query('cont') === '1',
    defer: (task) => {
      void deferTask(c, task);
    },
  });
  if (lookup.status === 'rangeNotSatisfiable') return rangeNotSatisfiableResponse(lookup.file.size);
  if (lookup.status === 'notFound') return compatFail(c, 404, MESSAGES.notFound);
  if (lookup.status === 'maxExceeded') return compatFail(c, 403, MESSAGES.maxExceeded);
  return buildDownloadResponse(lookup.file, lookup.obj, isHead, lookup.range);
}), { head: true });

// ===================== 管理（受保护） =====================

adminApi.use('*', async (c, next) => {
  if (!(await isAdminAuthed(c, c.env))) return compatFail(c, 401, MESSAGES.unauthorized);
  await next();
});

register(adminApi, 'get', '/dashboard', compat(async (c) => {
  const s = await getDashboardStats(c.env.DB);
  return compatOk(c, {
    totalFiles: s.totalFiles,
    storageUsed: formatFileSize(s.totalSize),
    todayCount: s.todayCount,
    todaySize: formatFileSize(s.todaySize),
    yesterdayCount: s.yesterdayCount,
    yesterdaySize: formatFileSize(s.yesterdaySize),
  });
}));

register(adminApi, 'get', '/file/list', compat(async (c) => {
  const page = Math.max(1, Number(c.req.query('page')) || 1);
  const size = Math.min(100, Math.max(1, Number(c.req.query('size')) || 10));
  const { files, total } = await listFiles(c.env.DB, page, size, fileFilters(c));
  return compatOk(c, {
    page,
    size,
    total,
    data: files.map((f) => ({
      id: f.id,
      name: f.filename,
      size: f.size,
      code: f.code,
      download_count: f.downloadCount,
      expire_at: f.expireAt,
      created_at: f.createdAt,
    })),
  });
}));

register(adminApi, 'delete', '/file/delete', compat(async (c) => {
  const id = Number(c.req.query('id'));
  if (!Number.isInteger(id)) return compatFail(c, 422, MESSAGES.missingFileId);

  const file = await getFileById(c.env.DB, id);
  if (!file) return compatFail(c, 404, MESSAGES.fileMissing);
  await deleteStoredFile(c.env, file);
  return compatOk(c, { id });
}));

register(adminApi, 'get', '/config/get', compat(async (c) => compatOk(c, configToApi(await getConfig(c.env)))));

register(adminApi, 'patch', '/config/update', compat(async (c) => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => null);
  if (!body) return compatFail(c, 422, MESSAGES.bodyRequired);
  const config = await updateConfig(c.env, body);
  await purgeEdge(c, ['/']).catch(() => {});
  return compatOk(c, configToApi(config));
}));

register(adminApi, 'post', '/password', compat(async (c) => {
  const body = await c.req.json<{ current_password?: string; new_password?: string }>().catch(() => null);
  if (!body) return compatFail(c, 422, MESSAGES.bodyRequired);
  await changePassword(c, c.env, body.current_password ?? '', body.new_password ?? '');
  return compatOk(c, { changed: true });
}));

api.route('/admin', adminApi);

export default api;
