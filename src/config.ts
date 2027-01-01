import type { Env, RuntimeConfig } from './types';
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
  passwordHash: 'admin_password_hash',
} as const;

export const CONFIG_READ_KEYS = Object.values(CONFIG_KEYS).filter((key) => key !== CONFIG_KEYS.passwordHash);
const CONFIG_TTL_MS = 5000;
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
    maxTotalStorage: Math.min(
      toBoundedInt(settings[CONFIG_KEYS.maxTotalStorage], 0, MAX_TOTAL_STORAGE),
      MAX_TOTAL_STORAGE,
    ),
    turnstileEnabled: (settings[CONFIG_KEYS.turnstileEnabled] ?? '0') === '1',
    wallpaperUrl: normalizeWallpaperUrl(settings[CONFIG_KEYS.wallpaperUrl] ?? ''),
  };
}

export async function getConfig(env: Env): Promise<RuntimeConfig> {
  const now = Date.now();
  if (configCache && now - configCache.at < CONFIG_TTL_MS) return configCache.value;
  let settings: Record<string, string> = {};
  try {
    settings = await getSettings(env.DB, CONFIG_READ_KEYS);
  } catch {
  }
  const value = configFromSettings(settings);
  configCache = { at: now, value };
  return value;
}

export async function updateConfig(env: Env, patch: Record<string, unknown>): Promise<RuntimeConfig> {
  const current = await getConfig(env);
  const entries: { key: string; value: string }[] = [];
  const toBool = (v: unknown) => v === true || v === 1 || v === '1' || v === 'true';

  if (patch.maxFileSize !== undefined) {
    entries.push({
      key: CONFIG_KEYS.maxSize,
      value: String(toBoundedInt(patch.maxFileSize, current.maxSize, MAX_CONFIG_SIZE)),
    });
  }
  if (patch.defaultExpireDays !== undefined) {
    entries.push({
      key: CONFIG_KEYS.defaultExpireDays,
      value: String(toBoundedInt(patch.defaultExpireDays, current.defaultExpireDays, MAX_CONFIG_EXPIRE_DAYS)),
    });
  }
  if (patch.openUpload !== undefined) {
    entries.push({ key: CONFIG_KEYS.openUpload, value: toBool(patch.openUpload) ? '1' : '0' });
  }
  if (patch.maxTotalStorage !== undefined) {
    const raw = String(patch.maxTotalStorage ?? '').trim();
    if (raw === '' || raw === '0') entries.push({ key: CONFIG_KEYS.maxTotalStorage, value: '0' });
    else {
      const n = Number(raw);
      if (Number.isFinite(n) && n > 0) {
        entries.push({ key: CONFIG_KEYS.maxTotalStorage, value: String(Math.min(Math.floor(n), MAX_TOTAL_STORAGE)) });
      }
    }
  }
  if (patch.turnstileEnabled !== undefined) {
    entries.push({ key: CONFIG_KEYS.turnstileEnabled, value: toBool(patch.turnstileEnabled) ? '1' : '0' });
  }
  if (patch.wallpaperUrl !== undefined) {
    const raw = String(patch.wallpaperUrl ?? '').trim();
    entries.push({ key: CONFIG_KEYS.wallpaperUrl, value: raw ? normalizeWallpaperUrl(raw) : '' });
  }
  await setSettings(env.DB, entries);
  configCache = null;
  return getConfig(env);
}

export function clearConfigCache(): void {
  configCache = null;
}
