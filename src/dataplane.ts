/**
 * 传输数据面：下载与上传直接从入口分流，不进入 Hono 路由与全局中间件。
 * 与 Hono 路径保持同一套语义（Range / 计数 / 错误页 / 安全头 / 错误 JSON），字节流不经过框架层。
 */

import type { Env } from './types';
import { ensureSchemaSafe } from './db';
import { getConfig } from './config';
import {
  buildDownloadResponse,
  rangeNotSatisfiableResponse,
  resolveShare,
} from './files';
import { chunkPut, uploadFile } from './upload';
import { MESSAGES, getClientIp, publicMessage, statusOf } from './utils';
import { applyBaselineHeaders, deferTask } from './respond';
import { errorPage } from './templates/pages';

/** 统一补齐安全头与 API no-store；流式响应头可写时直接改，不再重建 Response */
function withBaseline(res: Response): Response {
  const apply = (headers: Headers) => {
    applyBaselineHeaders(headers);
    headers.set('Vary', 'Origin');
    if (!headers.has('Cache-Control')) headers.set('Cache-Control', 'no-store');
  };
  try {
    apply(res.headers);
    return res;
  } catch {
    const headers = new Headers(res.headers);
    apply(headers);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  }
}

function htmlResponse(html: string, status: number): Response {
  return new Response(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

/** 匹配 /api/download/:code（单段路径）；不匹配返回 null 交给 Hono */
export function matchDownloadCode(url: URL): string | null {
  const prefix = '/api/download/';
  if (!url.pathname.startsWith(prefix)) return null;
  const rest = url.pathname.slice(prefix.length);
  if (!rest || rest.includes('/')) return null;
  try {
    return decodeURIComponent(rest).trim();
  } catch {
    return rest.trim();
  }
}

/** 匹配 PUT /api/upload/chunk/:upload_id/:index（两段完整路径；非法序号交给 chunkPut 统一回 422）；不匹配交给 Hono */
export function matchChunkPut(url: URL): { uploadId: string; index: number } | null {
  const prefix = '/api/upload/chunk/';
  if (!url.pathname.startsWith(prefix)) return null;
  const segs = url.pathname.slice(prefix.length).split('/');
  if (segs.length !== 2 || !segs[0] || !segs[1]) return null;
  const decode = (v: string) => {
    try {
      return decodeURIComponent(v);
    } catch {
      return v;
    }
  };
  const rawIndex = decode(segs[1]);
  return { uploadId: decode(segs[0]), index: /^\d+$/.test(rawIndex) ? Number(rawIndex) : NaN };
}

/** 上传数据面：POST /api/upload（普通上传） */
export async function handleUploadDataPlane(request: Request, env: Env): Promise<Response> {
  try {
    await ensureSchemaSafe(env.DB);
    return withBaseline(jsonResponse(await uploadFile(env, request)));
  } catch (e) {
    const status = statusOf(e, 500);
    return withBaseline(jsonResponse({ error: publicMessage(e, MESSAGES.internal) }, status));
  }
}

/** 上传数据面：PUT /api/upload/chunk/:upload_id/:index（单分片） */
export async function handleChunkPutDataPlane(
  request: Request,
  env: Env,
  uploadId: string,
  index: number,
): Promise<Response> {
  try {
    await ensureSchemaSafe(env.DB);
    return withBaseline(jsonResponse(await chunkPut(env, request, uploadId, index)));
  } catch (e) {
    const status = statusOf(e, 500);
    return withBaseline(jsonResponse({ error: publicMessage(e, MESSAGES.internal) }, status));
  }
}

export async function handleDownloadDataPlane(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  code: string,
): Promise<Response> {
  const isHead = request.method === 'HEAD';

  try {
    await ensureSchemaSafe(env.DB);

    const lookup = await resolveShare(env, code, {
      count: true,
      isHead,
      clientIp: getClientIp(request.headers),
      rangeHeader: request.headers.get('range'),
      ifRange: request.headers.get('if-range'),
      defer: (task) => {
        void deferTask(ctx, task);
      },
    });

    if (lookup.status === 'rangeNotSatisfiable') {
      return withBaseline(rangeNotSatisfiableResponse(lookup.file.size));
    }

    if (lookup.status === 'notFound' || lookup.status === 'maxExceeded') {
      const wallpaperUrl = await getConfig(env)
        .then((c) => c.wallpaperUrl)
        .catch(() => '');
      if (lookup.status === 'notFound') {
        return withBaseline(htmlResponse(errorPage(MESSAGES.notFound, '该文件可能已被清理', wallpaperUrl), 404));
      }
      return withBaseline(htmlResponse(errorPage(MESSAGES.maxExceeded, '该文件的下载次数已用完', wallpaperUrl), 403));
    }

    return withBaseline(buildDownloadResponse(lookup.file, lookup.obj, isHead, lookup.range));
  } catch (e) {
    const status = statusOf(e, 500);
    return withBaseline(htmlResponse(errorPage(publicMessage(e, '操作失败'), ''), status));
  }
}
