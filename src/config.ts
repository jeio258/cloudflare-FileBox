/**
 * 运行配置：D1 设置（后台可改，部署不丢） > 内置默认。
 * 不再读取 wrangler 变量，避免"改了变量却没生效/后台改了又被部署覆盖"的双重来源。
 */

import type { Env, RuntimeConfig } from './types';
import { getSettings, setSetting } from './db';
import {
  DEFAULT_EXPIRE_DAYS,
  DEFAULT_MAX_SIZE,
  MAX_CONFIG_EXPIRE_DAYS,
  MAX_CONFIG_SIZE,
  toBoundedInt,
} from './utils';

/** 配置项存储键（唯一映射处） */
export const CONFIG_KEYS = {
  maxSize: 'max_file_size',
  defaultExpireDays: 'default_expire_days',
  openUpload: 'open_upload',
  maxTotalStorage: 'max_total_storage',
  turnstileEnabled: 'turnstile_enabled',
  wallpaperUrl: 'wallpaper_url',
  /** D1 侧密码哈希：Secret 缺失时兜底 */
  passwordHash: 'admin_password_hash',
} as const;

const CONFIG_READ_KEYS = [
  CONFIG_KEYS.maxSize,
  CONFIG_KEYS.defaultExpireDays,
  CONFIG_KEYS.openUpload,
  CONFIG_KEYS.maxTotalStorage,
  CONFIG_KEYS.turnstileEnabled,
  CONFIG_KEYS.wallpaperUrl,
];

/** 总占用上限的硬上限（10TB），防误配成天文数字 */
const MAX_TOTAL_STORAGE = 10 * 1024 ** 4;

/** 配置 isolate 短缓存：上传/下载等热路径免每次查 D1；写入设置时立即失效 */
const CONFIG_TTL_MS = 5000;
let configCache: { at: number; value: RuntimeConfig } | null = null;

function buildConfig(settings: Record<string, string>): RuntimeConfig {
  return {
    maxSize: toBoundedInt(settings[CONFIG_KEYS.maxSize], DEFAULT_MAX_SIZE, MAX_CONFIG_SIZE),
    defaultExpireDays: toBoundedInt(
      settings[CONFIG_KEYS.defaultExpireDays],
      DEFAULT_EXPIRE_DAYS,
      MAX_CONFIG_EXPIRE_DAYS,
    ),
    openUpload: (settings[CONFIG_KEYS.openUpload] ?? '1') !== '0',
    maxTotalStorage: Math.min(toBoundedInt(settings[CONFIG_KEYS.maxTotalStorage], 0, MAX_TOTAL_STORAGE), MAX_TOTAL_STORAGE),
    turnstileEnabled: (settings[CONFIG_KEYS.turnstileEnabled] ?? '0') === '1',
    wallpaperUrl: normalizeWallpaperUrl(settings[CONFIG_KEYS.wallpaperUrl] ?? ''),
  };
}

export async function getConfig(env: Env): Promise<RuntimeConfig> {
  const now = Date.now();
  if (configCache && now - configCache.at < CONFIG_TTL_MS) return configCache.value;

  let settings: Record<string, string>;
  try {
    settings = await getSettings(env.DB, CONFIG_READ_KEYS);
  } catch {
    // D1 异常时回落默认值，但不缓存，避免故障被放大 5 秒
    return buildConfig({});
  }
  const value = buildConfig(settings);
  configCache = { at: now, value };
  return value;
}

/**
 * 壁纸 URL 归一化：只接受 http/https，超长或非法返回空串（回退默认随机图）。
 * 输出会直接嵌进 <style> 的 url("...") 里，故把引号、括号、反斜杠、尖括号等危险字符百分号编码。
 */
export function normalizeWallpaperUrl(raw: string): string {
  const input = raw.trim();
  if (!input || input.length > 500) return '';
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return '';
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
  return url.href.replace(/["'()\\<>\s]/g, (ch) => '%' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
}

/** 管理端更新：字段名 → 存储键的唯一换算处，含范围夹取 */
export async function updateConfig(env: Env, patch: Record<string, unknown>): Promise<RuntimeConfig> {
  const current = await getConfig(env);
  const writes: Promise<void>[] = [];

  if (patch.maxFileSize !== undefined) {
    const value = toBoundedInt(patch.maxFileSize, current.maxSize, MAX_CONFIG_SIZE);
    writes.push(setSetting(env.DB, CONFIG_KEYS.maxSize, String(value)));
  }
  if (patch.defaultExpireDays !== undefined) {
    const value = toBoundedInt(patch.defaultExpireDays, current.defaultExpireDays, MAX_CONFIG_EXPIRE_DAYS);
    writes.push(setSetting(env.DB, CONFIG_KEYS.defaultExpireDays, String(value)));
  }
  if (patch.openUpload !== undefined) {
    const open = patch.openUpload === true || patch.openUpload === '1' || patch.openUpload === 'true';
    writes.push(setSetting(env.DB, CONFIG_KEYS.openUpload, open ? '1' : '0'));
  }
  if (patch.maxTotalStorage !== undefined) {
    const raw = Number(patch.maxTotalStorage);
    const value = Number.isFinite(raw) && raw > 0 ? Math.min(Math.floor(raw), MAX_TOTAL_STORAGE) : 0;
    writes.push(setSetting(env.DB, CONFIG_KEYS.maxTotalStorage, String(value)));
  }
  if (patch.turnstileEnabled !== undefined) {
    const on = patch.turnstileEnabled === true || patch.turnstileEnabled === '1' || patch.turnstileEnabled === 'true';
    writes.push(setSetting(env.DB, CONFIG_KEYS.turnstileEnabled, on ? '1' : '0'));
  }
  if (patch.wallpaperUrl !== undefined) {
    const raw = String(patch.wallpaperUrl ?? '').trim();
    // 清空 = 恢复默认随机图；非法值忽略，保持当前值（与其它数值项一致）
    if (raw === '') writes.push(setSetting(env.DB, CONFIG_KEYS.wallpaperUrl, ''));
    else {
      const url = normalizeWallpaperUrl(raw);
      if (url) writes.push(setSetting(env.DB, CONFIG_KEYS.wallpaperUrl, url));
    }
  }
  await Promise.all(writes);
  configCache = null;
  return getConfig(env);
}

/** 兼容 API 输出形状（历史字段为字符串） */
export function configToApi(config: RuntimeConfig) {
  return {
    openUpload: config.openUpload ? '1' : '0',
    maxFileSize: String(config.maxSize),
    defaultExpireDays: String(config.defaultExpireDays),
    maxTotalStorage: String(config.maxTotalStorage),
    turnstileEnabled: config.turnstileEnabled ? '1' : '0',
  };
}
