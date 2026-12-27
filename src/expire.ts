import type { ExpireInput, RuntimeConfig } from './types';
import { toInt } from './utils';

const DAY_MS = 86_400_000;
const MAX_EXPIRE_MS = 100 * 365 * DAY_MS;
const MAX_EXPIRE_VALUE = 1_000_000;

const pick = (src: Record<string, unknown>, ...names: string[]): string | number | undefined => {
  for (const name of names) {
    const v = src[name];
    if (typeof v === 'string' || typeof v === 'number') return v;
  }
  return undefined;
};

export function readExpireInput(src: Record<string, unknown>): ExpireInput {
  return {
    expireValue: pick(src, 'expire_value', 'expireValue'),
    expireDays: pick(src, 'expire_days', 'expireDays'),
    expireStyle: (() => {
      const v = pick(src, 'expire_style', 'expireStyle');
      return typeof v === 'string' ? v : undefined;
    })(),
    maxDownloads: pick(src, 'max_downloads', 'maxDownloads'),
  };
}

function byStyle(value: number, style: string): { expireAt: string; maxDownloads: number } {
  const now = Date.now();
  const at = (ms: number) => new Date(now + Math.min(Math.max(1, ms), MAX_EXPIRE_MS)).toISOString();
  switch (style) {
    case 'hour':
      return { expireAt: at(value * 3_600_000), maxDownloads: -1 };
    case 'minute':
      return { expireAt: at(value * 60_000), maxDownloads: -1 };
    case 'count':
      return { expireAt: at(30 * DAY_MS), maxDownloads: Math.min(value, MAX_EXPIRE_VALUE) };
    case 'forever':
      return { expireAt: at(MAX_EXPIRE_MS), maxDownloads: -1 };
    default:
      return { expireAt: at(value * DAY_MS), maxDownloads: -1 };
  }
}

export function resolveExpire(
  input: ExpireInput,
  config: RuntimeConfig,
): { expireAt: string; maxDownloads: number } {
  const raw = input.expireValue ?? input.expireDays;
  const parsed =
    raw === undefined || raw === null || raw === ''
      ? config.defaultExpireDays
      : toInt(raw, config.defaultExpireDays);
  const value = Math.min(MAX_EXPIRE_VALUE, Math.max(1, parsed || config.defaultExpireDays));

  const { expireAt, maxDownloads } = byStyle(value, String(input.expireStyle ?? 'day'));
  const explicitMax = toInt(input.maxDownloads, -1);
  return { expireAt, maxDownloads: explicitMax >= 0 ? explicitMax : maxDownloads };
}
