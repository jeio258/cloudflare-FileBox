/**
 * 业务 API 路由：上传（普通/文本/分片）、读取（文本/下载/信息/二维码）、
 * 批量取件码与缩略图。全部走 respond.ts 的统一出口。
 */

import type { Hono } from 'hono';
import type { Env } from '../types';
import { getConfig } from '../config';
import { readRequestBytes } from '../body';
import { getFileByCode } from '../db';
import { assertUploadAllowed } from '../auth';
import { assertLookupAllowed, displayFilename, readThumb, resolveShare, saveThumb } from '../files';
import { allocateCodeRun, chunkAbort, chunkComplete, chunkInit, chunkStatus, uploadText } from '../upload';
import { enforceRateFor } from '../rate';
import { MAX_THUMB_BYTES, MESSAGES, getClientIp, isValidCode, toInt } from '../utils';
import { generateQRCodeGIF } from '../qr';
import { cached } from '../cache';
import { html, json, text, baseUrlOf, codeOf, deferTask, isHead, pathParam, IMMUTABLE_CACHE } from '../respond';

export function registerApiRoutes(app: Hono<{ Bindings: Env }>): void {
  // 上传数据面（POST /api/upload、PUT /api/upload/chunk/:upload_id/:index）在入口分流，此处不再注册

  // 文本上传：成功后 303 到取件页（PRG，避免刷新重复提交）
  app.post(
    '/api/upload/text',
    html(async (c) => {
      const result = await uploadText(c.env, c.req.raw);
      return c.redirect(`/r/${result.code}`, 303);
    }),
  );

  // 分片控制面：对外字段保持 snake_case（线上已使用的契约），内部模型为 camelCase
  app.post(
    '/api/upload/chunk/init',
    json(async (c) => {
      const r = await chunkInit(c.env, c.req.raw);
      return c.json({ upload_id: r.uploadId, code: r.code, chunk_size: r.chunkSize, total_chunks: r.totalChunks });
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
      return c.text(await lookup.obj.text());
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
        // 达查看上限后按下游口径遮蔽标题，避免正文被拒读而标题仍泄露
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
      if (!(await getFileByCode(c.env.DB, code))) return c.text('File not found', 404);

      // 页面显示宽度 110px，116 对应 scale 4，足够清晰且体积减半以上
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
      // 取件码只有 1 万个，批量接口用更紧的独立配额，避免被用来耗尽码空间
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
      if (!obj) return new Response('Not Found', { status: 404 });
      return new Response(obj.body, {
        headers: { 'Content-Type': 'image/webp', 'Cache-Control': IMMUTABLE_CACHE, 'X-Content-Type-Options': 'nosniff' },
      });
    } catch (e) {
      console.error(JSON.stringify({ event: 'thumb_read_failed', error: String(e) }));
      return new Response('Internal Error', { status: 500 });
    }
  });
}
