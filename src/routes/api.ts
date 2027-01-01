import type { Hono } from 'hono';
import type { Env } from '../types';
import { getConfig } from '../config';
import { readRequestBytes } from '../body';
import { getFileByCode } from '../db';
import { assertUploadAllowed } from '../auth';
import { assertLookupAllowed, displayFilename, readThumb, resolveShare, saveThumb } from '../files';
import {
  allocateCodeRun,
  chunkAbort,
  chunkComplete,
  chunkInit,
  chunkStatus,
  finalizePresignedUpload,
  issuePartUrl,
  issueUploadUrl,
  savePresignedPart,
  uploadText,
} from '../upload';
import { enforceRateFor } from '../rate';
import { MAX_THUMB_BYTES, MESSAGES, getClientIp, isValidCode, toInt } from '../utils';
import { generateQRCodeGIF } from '../qr';
import { cached } from '../cache';
import { readObjectText } from '../store';
import { html, json, text, baseUrlOf, codeOf, deferTask, isHead, pathParam, IMMUTABLE_CACHE } from '../respond';

export function registerApiRoutes(app: Hono<{ Bindings: Env }>): void {

  app.post(
    '/api/upload/text',
    html(async (c) => {
      const result = await uploadText(c.env, c.req.raw);
      return c.redirect(`/r/${result.code}`, 303);
    }),
  );

  app.post('/api/upload/url', json(async (c) => c.json(await issueUploadUrl(c.env, c.req.raw))));
  app.post('/api/upload/finalize', json(async (c) => c.json(await finalizePresignedUpload(c.env, c.req.raw))));
  app.get(
    '/api/upload/chunk/:upload_id/:index/url',
    json(async (c) => c.json(await issuePartUrl(c.env, pathParam(c, 'upload_id'), toInt(pathParam(c, 'index'), -1)))),
  );
  app.post(
    '/api/upload/chunk/:upload_id/:index/etag',
    json(async (c) =>
      c.json(
        await savePresignedPart(
          c.env,
          pathParam(c, 'upload_id'),
          toInt(pathParam(c, 'index'), -1),
          c.req.header('X-Part-Etag') ?? '',
        ),
      ),
    ),
  );

  app.post(
    '/api/upload/chunk/init',
    json(async (c) => {
      const r = await chunkInit(c.env, c.req.raw);
      return c.json({ upload_id: r.uploadId, code: r.code, chunk_size: r.chunkSize, total_chunks: r.totalChunks, storage: r.storage });
    }),
  );
  app.get(
    '/api/upload/chunk/status/:upload_id',
    json(async (c) => {
      const r = await chunkStatus(c.env, pathParam(c, 'upload_id'));
      return c.json({
        upload_id: r.uploadId,
        code: r.code,
        chunk_size: r.chunkSize,
        total_chunks: r.totalChunks,
        received: r.received,
        storage: r.storage,
      });
    }),
  );
  app.post(
    '/api/upload/chunk/complete/:upload_id',
    json(async (c) => c.json(await chunkComplete(c.env, pathParam(c, 'upload_id')))),
  );
  app.post(
    '/api/upload/chunk/abort/:upload_id',
    json(async (c) => c.json(await chunkAbort(c.env, pathParam(c, 'upload_id')))),
  );

  app.get(
    '/api/text/:code',
    text(async (c) => {
      const head = isHead(c);
      const lookup = await resolveShare(c.env, codeOf(c), {
        count: true,
        isHead: head,
        textOnly: true,
        clientIp: getClientIp(c.req.raw.headers),
        defer: (task) => {
          void deferTask(c, task);
        },
      });
      if (lookup.status === 'notFound') return c.text('Not found', 404);
      if (lookup.status === 'maxExceeded') return c.text('Max downloads exceeded', 403);
      if (lookup.status === 'rangeNotSatisfiable') return c.text('Range Not Satisfiable', 416);
      if (head) {
        await lookup.obj.body?.cancel().catch(() => {});
        return c.body(null, 200);
      }
      return c.text(await readObjectText(lookup.obj));
    }),
  );

  app.get(
    '/api/info/:code',
    json(async (c) => {
      const file = await getFileByCode(c.env.DB, codeOf(c));
      if (!file) {
        await assertLookupAllowed(c.env, getClientIp(c.req.raw.headers));
        return c.json({ error: 'not found' }, 404);
      }
      return c.json({
        filename: displayFilename(file),
        size: file.size,
        download_count: file.downloadCount,
        max_downloads: file.maxDownloads,
        expire_at: file.expireAt,
      });
    }),
  );

  app.get('/qrcode/:code', (c) =>
    cached(c, 86400, async () => {
      const code = pathParam(c, 'code');
      if (!isValidCode(code)) return c.text('Invalid code', 400);
      if (!(await getFileByCode(c.env.DB, code))) {
        try {
          await assertLookupAllowed(c.env, getClientIp(c.req.raw.headers));
        } catch {
          return c.text('Too Many Requests', 429);
        }
        return c.text('File not found', 404);
      }

      const gif = generateQRCodeGIF(`${baseUrlOf(c)}/r/${code}`, 116);
      return new Response(gif as unknown as BodyInit, {
        headers: { 'Content-Type': 'image/gif' },
      });
    }),
  );

  app.get(
    '/api/codes/:count',
    json(async (c) => {
      await assertUploadAllowed(c.env, await getConfig(c.env), c.req.raw);
      await enforceRateFor(c, 'codes');
      return c.json({ codes: await allocateCodeRun(c.env, toInt(pathParam(c, 'count'), 0)) });
    }),
  );

  app.post(
    '/api/thumb/:code',
    json(async (c) => {
      const data = await readRequestBytes(c.req.raw, MAX_THUMB_BYTES, MESSAGES.thumbTooLarge);
      await saveThumb(c.env, pathParam(c, 'code'), data);
      return c.json({ ok: true });
    }),
  );

  app.get('/api/thumb/:code', async (c) => {
    try {
      const obj = await readThumb(c.env, pathParam(c, 'code'));
      if (!obj) {
        try {
          await assertLookupAllowed(c.env, getClientIp(c.req.raw.headers));
        } catch {
          return new Response('Too Many Requests', { status: 429 });
        }
        return new Response('Not Found', { status: 404 });
      }
      return new Response(obj.body, {
        headers: { 'Content-Type': 'image/webp', 'Cache-Control': IMMUTABLE_CACHE, 'X-Content-Type-Options': 'nosniff' },
      });
    } catch (e) {
      console.error(JSON.stringify({ event: 'thumb_read_failed', error: String(e) }));
      return new Response('Internal Error', { status: 500 });
    }
  });
}
