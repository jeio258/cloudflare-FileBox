import type { Env } from './types';
import { ensureSchemaSafe } from './db';
import { getConfig } from './config';
import {
  buildDownloadResponse,
  rangeNotSatisfiableResponse,
  resolveShare,
} from './files';
import { chunkPut, uploadFile } from './upload';
import { MESSAGES, fileKey, getClientIp, publicMessage, statusOf } from './utils';
import {
  deferTask,
  htmlResponse,
  jsonResponse,
  withResponseHeaders,
} from './respond';
import { errorPage } from './templates/pages';

function withBaseline(res: Response): Response {
  return withResponseHeaders(res, { apiPath: true, varyOrigin: true });
}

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

export async function handleUploadDataPlane(request: Request, env: Env): Promise<Response> {
  try {
    await ensureSchemaSafe(env.DB);
    return withBaseline(jsonResponse(await uploadFile(env, request)));
  } catch (e) {
    const status = statusOf(e, 500);
    return withBaseline(jsonResponse({ error: publicMessage(e, MESSAGES.internal) }, status));
  }
}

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

    const objPromise = request.headers.get('range')
      ? undefined
      : env.FILE_STORE.get(fileKey(code)).catch(() => null);
    const lookup = await resolveShare(env, code, {
      objPromise,
      count: true,
      isHead,
      clientIp: getClientIp(request.headers),
      rangeHeader: request.headers.get('range'),
      ifRange: request.headers.get('if-range'),
      continuation: new URL(request.url).searchParams.get('cont') === '1',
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
