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
import { MESSAGES, fileKey, formatFileSize, getClientIp } from '../utils';
import { codeOf, compat, compatFail, compatOk, deferTask, fileFilters, type Ctx } from '../respond';
import { purgeEdge } from '../cache';
import { readObjectText, storeForBackend } from '../store';

type CompatHandler = (c: Ctx) => Response | Promise<Response>;
type CompatMethod = 'get' | 'post' | 'delete' | 'patch';

const api = new Hono<{ Bindings: Env }>();
const adminApi = new Hono<{ Bindings: Env }>();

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

register(api, 'post', '/admin/login', compat(async (c) => {
  const body = await c.req.json<{ password?: string }>().catch(() => null);
  const password = body?.password ?? '';
  if (!password) return compatFail(c, 422, MESSAGES.passwordRequired);

  const result = await login(c, c.env, password);
  if (!result.success) return compatFail(c, result.status, result.error);
  return compatOk(c, { token: result.token, token_type: 'Bearer' });
}));

register(api, 'post', '/share/text', compat(async (c) => compatOk(c, { code: (await uploadText(c.env, c.req.raw)).code })));

register(api, 'post', '/share/file', compat(async (c) => {
  const result = await uploadFile(c.env, c.req.raw);
  return compatOk(c, { code: result.code, name: result.filename });
}));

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
  if (count && file.isText) text = await readObjectText(obj);
  else await obj.body?.cancel().catch(() => {});
  return compatOk(c, {
    code: file.code,
    name: displayFilename(file),
    size: file.size,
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
    allowOssRedirect: true,
    defer: (task) => {
      void deferTask(c, task);
    },
  });
  if (lookup.status === 'rangeNotSatisfiable') return rangeNotSatisfiableResponse(lookup.file.size);
  if (lookup.status === 'notFound') return compatFail(c, 404, MESSAGES.notFound);
  if (lookup.status === 'maxExceeded') return compatFail(c, 403, MESSAGES.maxExceeded);
  if (!isHead && !lookup.range && lookup.file.storage === 'oss' && lookup.obj.body === null) {
    const direct = await storeForBackend(c.env, 'oss').presignGet(fileKey(lookup.file.code), {
      filename: lookup.file.filename,
    });
    if (direct) {
      return new Response(null, { status: 302, headers: { Location: direct, 'Cache-Control': 'no-store' } });
    }
  }
  return buildDownloadResponse(lookup.file, lookup.obj, isHead, lookup.range);
}), { head: true });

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
