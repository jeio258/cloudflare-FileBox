/**
 * FileCodeBox 兼容 API（v2.1.0），挂载在 /api。
 * 响应统一 `{ code, msg, detail }`；本文件只做路由与格式转换，业务逻辑来自领域模块。
 * 文档: https://fcb-docs.aiuo.net/api/
 */

import { Hono } from 'hono';
import type { Env } from '../types';
import { configToApi, getConfig, updateConfig } from '../config';
import { getDashboardStats, getFileById, listFiles } from '../db';
import { changePassword, isAdminAuthed, login } from '../auth';
import { buildDownloadResponse, deleteStoredFile, resolveShare } from '../files';
import { uploadFile, uploadText } from '../upload';
import { MESSAGES, formatFileSize, getClientIp } from '../utils';
import { codeOf, compat, compatFail, compatOk, type Ctx } from '../respond';

const api = new Hono<{ Bindings: Env }>();

/** 达查看上限的文本：标题遮蔽，避免正文被拒读而标题仍泄露 */
const displayName = (file: { isText: boolean; maxDownloads: number; downloadCount: number; filename: string }) =>
  file.isText && file.maxDownloads >= 0 && file.downloadCount >= file.maxDownloads ? '***' : file.filename;

/** 兼容带/不带尾斜杠两种写法 */
function register(
  method: 'get' | 'post',
  path: string,
  handler: (c: Ctx) => Response | Promise<Response>,
): void {
  api[method](path, handler);
  api[method](`${path}/`, handler);
}

// ===================== 认证（公开） =====================

api.post('/admin/login', async (c) => {
  const body = await c.req.json<{ password?: string }>().catch(() => null);
  const password = body?.password ?? '';
  if (!password) return compatFail(c, 422, '密码不能为空');

  const result = await login(c, c.env, password);
  if (!result.success) return compatFail(c, result.status, result.error);
  return compatOk(c, { token: result.token, token_type: 'Bearer' });
});

// ===================== 分享 =====================

register(
  'post',
  '/share/text',
  compat(async (c) => compatOk(c, { code: (await uploadText(c.env, c.req.raw)).code })),
);

register(
  'post',
  '/share/file',
  compat(async (c) => {
    const result = await uploadFile(c.env, c.req.raw);
    return compatOk(c, { code: result.code, name: result.filename });
  }),
);

/** GET 计入查看次数，POST 仅查询 */
async function selectHandler(c: Ctx, count: boolean): Promise<Response> {
  const lookup = await resolveShare(c.env, codeOf(c), {
    count,
    isHead: false,
    clientIp: getClientIp(c.req.raw.headers),
  });
  if (lookup.status === 'notFound') return compatFail(c, 404, MESSAGES.notFound);
  if (lookup.status === 'maxExceeded') return compatFail(c, 403, MESSAGES.maxExceeded);
  if (lookup.status === 'rangeNotSatisfiable') return compatFail(c, 416, MESSAGES.rangeNotSatisfiable);

  const { file, obj } = lookup;
  return compatOk(c, {
    code: file.code,
    name: displayName(file),
    size: file.size,
    // POST 只查状态，绝不顺带读出正文（否则 max_downloads 被绕过）
    text: count && file.isText ? await obj.text() : undefined,
  });
}

register('get', '/share/select', compat((c) => selectHandler(c, true)));
register('post', '/share/select', compat((c) => selectHandler(c, false)));

register(
  'get',
  '/share/download',
  compat(async (c) => {
    const isHead = c.req.method === 'HEAD';
    const lookup = await resolveShare(c.env, codeOf(c), {
      count: true,
      isHead,
      rangeHeader: c.req.header('range'),
      ifRange: c.req.header('if-range'),
    });
    if (lookup.status === 'rangeNotSatisfiable') {
      return new Response(null, {
        status: 416,
        headers: { 'Content-Range': `bytes */${lookup.file.size}`, 'Accept-Ranges': 'bytes' },
      });
    }
    if (lookup.status === 'notFound') return compatFail(c, 404, MESSAGES.notFound);
    if (lookup.status === 'maxExceeded') return compatFail(c, 403, MESSAGES.maxExceeded);
    return buildDownloadResponse(lookup.file, lookup.obj, isHead, lookup.range);
  }),
);

// ===================== 管理（受保护） =====================

const adminApi = new Hono<{ Bindings: Env }>();

adminApi.use('*', async (c, next) => {
  if (!(await isAdminAuthed(c, c.env))) return compatFail(c, 401, '未授权');
  await next();
});

adminApi.get('/dashboard', async (c) => {
  const s = await getDashboardStats(c.env.DB);
  return compatOk(c, {
    totalFiles: s.totalFiles,
    storageUsed: formatFileSize(s.totalSize),
    todayCount: s.todayCount,
    todaySize: formatFileSize(s.todaySize),
    yesterdayCount: s.yesterdayCount,
    yesterdaySize: formatFileSize(s.yesterdaySize),
  });
});

adminApi.get('/file/list', async (c) => {
  const page = Math.max(1, Number(c.req.query('page')) || 1);
  const size = Math.min(100, Math.max(1, Number(c.req.query('size')) || 10));
  const { files, total } = await listFiles(c.env.DB, page, size, {
    keyword: c.req.query('keyword') ?? '',
    dateFrom: c.req.query('date_from') ?? '',
    dateTo: c.req.query('date_to') ?? '',
    sort: c.req.query('sort') ?? 'newest',
  });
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
});

adminApi.delete('/file/delete', async (c) => {
  const id = Number(c.req.query('id'));
  if (!Number.isInteger(id)) return compatFail(c, 422, '缺少文件 ID');

  const file = await getFileById(c.env.DB, id);
  if (!file) return compatFail(c, 404, '文件不存在');
  await deleteStoredFile(c.env, file);
  return compatOk(c, { id });
});

adminApi.get('/config/get', async (c) => compatOk(c, configToApi(await getConfig(c.env))));

adminApi.patch('/config/update', async (c) => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => null);
  if (!body) return compatFail(c, 422, MESSAGES.bodyRequired);
  return compatOk(c, configToApi(await updateConfig(c.env, body)));
});

adminApi.post(
  '/password',
  compat(async (c) => {
    const body = await c.req.json<{ current_password?: string; new_password?: string }>().catch(() => null);
    if (!body) return compatFail(c, 422, MESSAGES.bodyRequired);
    await changePassword(c, c.env, body.current_password ?? '', body.new_password ?? '');
    return compatOk(c, { changed: true });
  }),
);

api.route('/admin', adminApi);

export default api;
