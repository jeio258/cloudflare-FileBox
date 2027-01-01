import type { Hono } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { Env } from '../types';
import {
  abortUpload,
  completeUpload,
  planUpload,
  saveThumb,
  thumbResponse,
  uploadR2Part,
  uploadText,
} from '../uploads';
import { downloadResponse, streamResponse } from '../download';
import { getConfig } from '../config';
import { errorPage } from '../templates/pages';
import { jsonResponse, pathParam } from '../respond';
import { HttpError, MESSAGES, getClientIp, publicMessage, statusOf } from '../utils';
import { turnstileConfigured } from '../turnstile';
import { allowRate } from '../rate';
import { primaryStorageKind } from '../storage';

export function registerApiRoutes(app: Hono<{ Bindings: Env }>): void {
  app.post('/api/uploads/plan', async (c) => c.json(await planUpload(c.env, c.req.raw)));

  app.post('/api/uploads/:id/complete', async (c) => {
    const id = pathParam(c, 'id');
    return c.json(await completeUpload(c.env, id, c.req.raw));
  });

  app.post('/api/uploads/:id/abort', async (c) => c.json(await abortUpload(c.env, pathParam(c, 'id'))));

  app.put('/api/uploads/:id/parts/:index', async (c) => {
    const index = Number(pathParam(c, 'index'));
    if (!Number.isInteger(index)) throw new HttpError(422, MESSAGES.uploadPartInvalid);
    return c.json(await uploadR2Part(c.env, pathParam(c, 'id'), index, c.req.raw));
  });

  app.post('/api/text', async (c) => {
    try {
      const result = await uploadText(c.env, c.req.raw);
      return c.redirect(`/r/${encodeURIComponent(result.code)}`, 303);
    } catch (e) {
      const config = await getConfig(c.env).catch(() => ({ wallpaperUrl: '' }));
      const status = statusOf(e, 500);
      return c.html(errorPage('操作失败', publicMessage(e, MESSAGES.operationFailed), config.wallpaperUrl), status as ContentfulStatusCode);
    }
  });

  app.post('/api/thumb/:code', async (c) => {
    const code = pathParam(c, 'code');
    return c.json(await saveThumb(c.env, code, c.req.raw));
  });

  app.get('/api/thumb/:code', async (c) => {
    const res = await thumbResponse(c.env, pathParam(c, 'code'));
    if (!res) return c.json({ error: MESSAGES.notFound }, 404);
    return res;
  });

  app.on(['GET', 'HEAD'], '/api/download/:code', async (c) => {
    return downloadResponse(c.env, c.req.raw, pathParam(c, 'code'));
  });

  app.on(['GET', 'HEAD'], '/api/stream/:code', async (c) => {
    return streamResponse(c.env, c.req.raw, pathParam(c, 'code'));
  });

  app.get('/api/health', async (c) => {
    const config = await getConfig(c.env);
    const check = c.req.query('rate') === '1';
    if (check) {
      const ok = await allowRate(c.env.DB, 'lookup', getClientIp(c.req.raw.headers) || 'unknown');
      return jsonResponse({ ok, rate: ok });
    }
    return jsonResponse({
      ok: true,
      storage: primaryStorageKind(c.env),
      maxFileSize: config.maxSize,
      defaultExpireDays: config.defaultExpireDays,
      openUpload: config.openUpload,
      turnstileConfigured: turnstileConfigured(c.env),
    });
  });
}

