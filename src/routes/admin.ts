/**
 * 管理后台与自检路由：面板、设置、登录/登出、删除、清理、/api/init、/api/status。
 * 表单类操作一律 303 PRG 回面板，JSON 类走 respond 的 json 出口。
 */

import type { Hono } from 'hono';
import type { Env } from '../types';
import { getConfig, updateConfig } from '../config';
import { getFileById, getStorageUsed, initDB, listFiles } from '../db';
import { isAdminAuthed, isAdminPasswordConfigured, login, logout } from '../auth';
import { deleteStoredFile, purgeExpiredFiles } from '../files';
import { ADMIN_PAGE_SIZE, CHUNK_SIZE, toInt } from '../utils';
import { turnstileConfigured } from '../turnstile';
import { adminLoginPage, adminPanel, adminSettingsPage } from '../templates/pages';
import { fileFilters, json, noStore } from '../respond';
import { purgeEdge } from '../cache';

export function registerAdminRoutes(app: Hono<{ Bindings: Env }>): void {
  app.get('/admin', async (c) => {
    noStore(c);
    const config = await getConfig(c.env);
    if (!(await isAdminAuthed(c, c.env))) return c.html(adminLoginPage(undefined, config.wallpaperUrl));

    const filters = fileFilters(c);
    let page = Math.max(1, Math.floor(Number(c.req.query('page')) || 1));
    let { files, total } = await listFiles(c.env.DB, page, ADMIN_PAGE_SIZE, filters);
    const totalPages = Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE));
    if (page > totalPages) {
      page = totalPages;
      ({ files } = await listFiles(c.env.DB, page, ADMIN_PAGE_SIZE, filters));
    }
    const used = await getStorageUsed(c.env.DB).catch(() => 0);
    return c.html(
      adminPanel(files, total, page, filters, { used, limit: config.maxTotalStorage }, config.wallpaperUrl),
    );
  });

  app.get('/admin/settings', async (c) => {
    noStore(c);
    const authed = await isAdminAuthed(c, c.env);
    const config = await getConfig(c.env);
    if (!authed) return c.html(adminLoginPage(undefined, config.wallpaperUrl));
    const used = await getStorageUsed(c.env.DB).catch(() => 0);
    const saved = c.req.query('saved') === '1';
    return c.html(
      adminSettingsPage(
        { config, used, turnstileReady: turnstileConfigured(c.env) },
        saved,
      ),
    );
  });

  app.post('/admin/settings', async (c) => {
    if (!(await isAdminAuthed(c, c.env))) return c.redirect('/admin', 303);
    const body = await c.req.parseBody();
    const mb = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? Math.round(Number(v) * 1024 * 1024) : undefined);
    const patch: Record<string, unknown> = {
      openUpload: body['openUpload'] === '1',
      turnstileEnabled: body['turnstileEnabled'] === '1',
    };
    const maxSize = mb(body['maxFileSizeMb']);
    const maxTotal = mb(body['maxTotalStorageMb']);
    const days = toInt(body['defaultExpireDays'], 0);
    if (maxSize !== undefined && Number.isFinite(maxSize)) patch.maxFileSize = maxSize;
    if (maxTotal !== undefined && Number.isFinite(maxTotal)) patch.maxTotalStorage = maxTotal;
    if (days > 0) patch.defaultExpireDays = days;
    // 壁纸是可清空的字符串：始终提交，空串表示恢复默认随机图
    patch.wallpaperUrl = typeof body['wallpaperUrl'] === 'string' ? body['wallpaperUrl'] : '';
    await updateConfig(c.env, patch);
    // 首页被边缘缓存 30s，壁纸变动后立刻清掉，避免保存后仍看到旧背景
    await purgeEdge(c, ['/']).catch(() => {});
    return c.redirect('/admin/settings?saved=1', 303);
  });

  app.post('/admin/login', async (c) => {
    const body = await c.req.parseBody();
    const result = await login(c, c.env, typeof body['password'] === 'string' ? body['password'] : '');
    if (result.success) return c.redirect('/admin', 303);
    noStore(c);
    return c.html(adminLoginPage(result.error), result.status);
  });

  // 页面链接用 GET，API 客户端可用 POST
  app.on(['GET', 'POST'], '/admin/logout', async (c) => {
    await logout(c, c.env);
    return c.redirect('/', 303);
  });

  app.post('/admin/delete/:id', async (c) => {
    if (!(await isAdminAuthed(c, c.env))) return c.redirect('/admin', 303);

    const id = Number(c.req.param('id'));
    if (Number.isInteger(id)) {
      const file = await getFileById(c.env.DB, id);
      if (file) await deleteStoredFile(c.env, file);
    }
    return c.redirect('/admin', 303);
  });

  // 手动清理过期文件（与 Cron 的过期处理同一条路径）
  app.post('/admin/cleanup', async (c) => {
    if (!(await isAdminAuthed(c, c.env))) return c.redirect('/admin', 303);
    await purgeExpiredFiles(c.env);
    return c.redirect('/admin', 303);
  });

  app.get(
    '/api/init',
    json(async (c) => {
      if (!(await isAdminAuthed(c, c.env))) return c.json({ error: 'unauthorized' }, 401);
      await initDB(c.env.DB);
      return c.json({ ok: true });
    }),
  );

  app.get(
    '/api/status',
    json(async (c) => {
      const config = await getConfig(c.env);
      return c.json({
        ok: true,
        // Secret 与 D1 均无密码时为 false，便于部署后立即发现
        adminPasswordConfigured: await isAdminPasswordConfigured(c.env),
        maxFileSize: config.maxSize,
        defaultExpireDays: config.defaultExpireDays,
        openUpload: config.openUpload,
        maxTotalStorage: config.maxTotalStorage,
        turnstileEnabled: config.turnstileEnabled,
        turnstileConfigured: turnstileConfigured(c.env),
        chunkSize: CHUNK_SIZE,
      });
    }),
  );
}
