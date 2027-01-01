import type { Hono } from 'hono';
import type { Env } from '../types';
import { getConfig, updateConfig } from '../config';
import { deleteFileRow, getFileById, getStorageUsed, listFiles } from '../db';
import { isAdminAuthed, login, logout } from '../auth';
import { runMaintenance } from '../maintenance';
import { ADMIN_PAGE_SIZE, fileKey, thumbKey, toInt } from '../utils';
import { turnstileConfigured } from '../turnstile';
import { adminLoginPage, adminPanel, adminSettingsPage } from '../templates/pages';
import { fileFilters, noStore } from '../respond';
import { storageFor } from '../storage';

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
    return c.html(adminPanel(files, total, page, filters, { used, limit: config.maxTotalStorage }, config.wallpaperUrl));
  });

  app.get('/admin/settings', async (c) => {
    noStore(c);
    const config = await getConfig(c.env);
    if (!(await isAdminAuthed(c, c.env))) return c.html(adminLoginPage(undefined, config.wallpaperUrl));
    const used = await getStorageUsed(c.env.DB).catch(() => 0);
    return c.html(
      adminSettingsPage(
        { config, used, turnstileReady: turnstileConfigured(c.env) },
        c.req.query('saved') === '1',
      ),
    );
  });

  app.post('/admin/settings', async (c) => {
    if (!(await isAdminAuthed(c, c.env))) return c.redirect('/admin', 303);
    const body = await c.req.parseBody();
    const mb = (v: unknown) =>
      typeof v === 'string' && v.trim() !== '' ? Math.round(Number(v) * 1024 * 1024) : undefined;
    const patch: Record<string, unknown> = {
      openUpload: body['openUpload'] === '1',
      turnstileEnabled: body['turnstileEnabled'] === '1',
      wallpaperUrl: typeof body['wallpaperUrl'] === 'string' ? body['wallpaperUrl'] : '',
    };
    const maxSize = mb(body['maxFileSizeMb']);
    const maxTotal = mb(body['maxTotalStorageMb']);
    const days = toInt(body['defaultExpireDays'], 0);
    if (maxSize !== undefined && Number.isFinite(maxSize)) patch.maxFileSize = maxSize;
    if (maxTotal !== undefined && Number.isFinite(maxTotal)) patch.maxTotalStorage = maxTotal;
    if (days > 0) patch.defaultExpireDays = days;
    await updateConfig(c.env, patch);
    return c.redirect('/admin/settings?saved=1', 303);
  });

  app.post('/admin/login', async (c) => {
    const body = await c.req.parseBody();
    const result = await login(c, c.env, typeof body['password'] === 'string' ? body['password'] : '');
    if (result.success) return c.redirect('/admin', 303);
    noStore(c);
    const config = await getConfig(c.env).catch(() => ({ wallpaperUrl: '' }));
    return c.html(adminLoginPage(result.error, config.wallpaperUrl), result.status);
  });

  app.on(['GET', 'POST'], '/admin/logout', async (c) => {
    await logout(c, c.env);
    return c.redirect('/', 303);
  });

  app.post('/admin/delete/:id', async (c) => {
    if (!(await isAdminAuthed(c, c.env))) return c.redirect('/admin', 303);
    const id = Number(c.req.param('id'));
    if (Number.isInteger(id)) {
      const file = await getFileById(c.env.DB, id);
      if (file) {
        if (!file.isText) {
          const keys = [fileKey(file.code)];
          if (file.hasThumb) keys.push(thumbKey(file.code));
          try {
            await storageFor(c.env, file.storage).delete(keys);
          } catch {
          }
        }
        await deleteFileRow(c.env.DB, id);
      }
    }
    return c.redirect('/admin', 303);
  });

  app.post('/admin/cleanup', async (c) => {
    if (!(await isAdminAuthed(c, c.env))) return c.redirect('/admin', 303);
    await runMaintenance(c.env);
    return c.redirect('/admin', 303);
  });

}
