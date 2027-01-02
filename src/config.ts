import type { ConfigPatch, Env, RuntimeConfig } from './types';
import { getSettings, setSettings } from './db';
import {
  DEFAULT_EXPIRE_DAYS,
  DEFAULT_MAX_SIZE,
  MAX_CONFIG_EXPIRE_DAYS,
  MAX_CONFIG_SIZE,
  MAX_TOTAL_STORAGE,
  toBoundedInt,
} from './utils';

export const CONFIG_KEYS = {
  maxSize: 'max_file_size',
  defaultExpireDays: 'default_expire_days',
  openUpload: 'open_upload',
  maxTotalStorage: 'max_total_storage',
  turnstileEnabled: 'turnstile_enabled',
  wallpaperUrl: 'wallpaper_url',
} as const;

export const CONFIG_READ_KEYS = Object.values(CONFIG_KEYS);

const CONFIG_TTL_MS = 60_000;
let configCache: { at: number; value: RuntimeConfig } | null = null;

function normalizeWallpaperUrl(raw: string): string {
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

export function configFromSettings(settings: Record<string, string>): RuntimeConfig {
  return {
    maxSize: toBoundedInt(settings[CONFIG_KEYS.maxSize], DEFAULT_MAX_SIZE, MAX_CONFIG_SIZE),
    defaultExpireDays: toBoundedInt(
      settings[CONFIG_KEYS.defaultExpireDays],
      DEFAULT_EXPIRE_DAYS,
      MAX_CONFIG_EXPIRE_DAYS,
    ),
    openUpload: (settings[CONFIG_KEYS.openUpload] ?? '1') !== '0',
    maxTotalStorage: toBoundedInt(settings[CONFIG_KEYS.maxTotalStorage], 0, MAX_TOTAL_STORAGE),
    turnstileEnabled: (settings[CONFIG_KEYS.turnstileEnabled] ?? '0') === '1',
    wallpaperUrl: normalizeWallpaperUrl(settings[CONFIG_KEYS.wallpaperUrl] ?? ''),
  };
}

export async function getConfig(env: Env): Promise<RuntimeConfig> {
  const now = Date.now();
  if (configCache && now - configCache.at < CONFIG_TTL_MS) return configCache.value;
  try {
    const settings = await getSettings(env.DB, CONFIG_READ_KEYS);
    const value = configFromSettings(settings);
    configCache = { at: now, value };
    return value;
  } catch (err) {
    if (configCache) return configCache.value;
    throw err;
  }
}

export async function updateConfig(env: Env, patch: ConfigPatch): Promise<RuntimeConfig> {
  const entries: { key: string; value: string }[] = [];
  if (patch.maxSize !== undefined && Number.isFinite(patch.maxSize)) {
    entries.push({
      key: CONFIG_KEYS.maxSize,
      value: String(Math.min(Math.max(1, Math.trunc(patch.maxSize)), MAX_CONFIG_SIZE)),
    });
  }
  if (patch.defaultExpireDays !== undefined && Number.isFinite(patch.defaultExpireDays)) {
    entries.push({
      key: CONFIG_KEYS.defaultExpireDays,
      value: String(Math.min(Math.max(1, Math.trunc(patch.defaultExpireDays)), MAX_CONFIG_EXPIRE_DAYS)),
    });
  }
  if (patch.openUpload !== undefined) {
    entries.push({ key: CONFIG_KEYS.openUpload, value: patch.openUpload ? '1' : '0' });
  }
  if (patch.maxTotalStorage !== undefined && Number.isFinite(patch.maxTotalStorage)) {
    const clamped = Math.min(Math.max(0, Math.trunc(patch.maxTotalStorage)), MAX_TOTAL_STORAGE);
    entries.push({ key: CONFIG_KEYS.maxTotalStorage, value: String(clamped) });
  }
  if (patch.turnstileEnabled !== undefined) {
    entries.push({ key: CONFIG_KEYS.turnstileEnabled, value: patch.turnstileEnabled ? '1' : '0' });
  }
  if (patch.wallpaperUrl !== undefined) {
    entries.push({ key: CONFIG_KEYS.wallpaperUrl, value: normalizeWallpaperUrl(patch.wallpaperUrl) });
  }
  await setSettings(env.DB, entries);
  configCache = null;
  return getConfig(env);
}
