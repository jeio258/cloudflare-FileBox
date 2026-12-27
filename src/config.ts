import type { Env, RuntimeConfig } from './types';
import { getSettings, setSettings } from './db';
import {
  DEFAULT_EXPIRE_DAYS,
  DEFAULT_MAX_SIZE,
  MAX_CONFIG_EXPIRE_DAYS,
  MAX_CONFIG_SIZE,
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

const CONFIG_READ_KEYS = Object.values(CONFIG_KEYS).filter((key) => key !== CONFIG_KEYS.passwordHash);

const MAX_TOTAL_STORAGE = 10 * 1024 ** 4;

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
    return buildConfig({});
  }
  const value = buildConfig(settings);
  configCache = { at: now, value };
  return value;
}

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

function toBool(v: unknown): boolean {
  return v === true || v === 1 || v === '1' || v === 'true';
}

export async function updateConfig(env: Env, patch: Record<string, unknown>): Promise<RuntimeConfig> {
  const current = await getConfig(env);
  const entries: { key: string; value: string }[] = [];

  if (patch.maxFileSize !== undefined) {
    const value = toBoundedInt(patch.maxFileSize, current.maxSize, MAX_CONFIG_SIZE);
    entries.push({ key: CONFIG_KEYS.maxSize, value: String(value) });
  }
  if (patch.defaultExpireDays !== undefined) {
    const value = toBoundedInt(patch.defaultExpireDays, current.defaultExpireDays, MAX_CONFIG_EXPIRE_DAYS);
    entries.push({ key: CONFIG_KEYS.defaultExpireDays, value: String(value) });
  }
  if (patch.openUpload !== undefined) {
    entries.push({ key: CONFIG_KEYS.openUpload, value: toBool(patch.openUpload) ? '1' : '0' });
  }
  if (patch.maxTotalStorage !== undefined) {
    const raw = String(patch.maxTotalStorage ?? '').trim();
    if (raw === '' || raw === '0') {
      entries.push({ key: CONFIG_KEYS.maxTotalStorage, value: '0' });
    } else {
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
    if (raw === '') entries.push({ key: CONFIG_KEYS.wallpaperUrl, value: '' });
    else {
      const url = normalizeWallpaperUrl(raw);
      if (url) entries.push({ key: CONFIG_KEYS.wallpaperUrl, value: url });
    }
  }
  await setSettings(env.DB, entries);
  configCache = null;
  return getConfig(env);
}

export function configToApi(config: RuntimeConfig) {
  return {
    openUpload: config.openUpload ? '1' : '0',
    maxFileSize: String(config.maxSize),
    defaultExpireDays: String(config.defaultExpireDays),
    maxTotalStorage: String(config.maxTotalStorage),
    turnstileEnabled: config.turnstileEnabled ? '1' : '0',
    wallpaperUrl: config.wallpaperUrl,
  };
}
