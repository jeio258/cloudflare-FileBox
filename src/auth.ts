import type { Context } from 'hono';
import { deleteCookie, setCookie } from 'hono/cookie';
import type { Env, RuntimeConfig } from './types';
import {
  ADMIN_TOKEN_KEY,
  ADMIN_TOKEN_MAX_AGE,
  HttpError,
  MESSAGES,
  RATE_LIMITS,
  getClientIp,
  hashPassword,
  timingSafeCompare,
} from './utils';
import { getSetting, setSetting } from './db';
import { allowRate } from './rate';
import { CONFIG_KEYS } from './config';

type Ctx = Context<{ Bindings: Env }>;
export const SESSION_KEY = 'admin_session';

export type LoginResult =
  | { success: true }
  | { success: false; error: string; status: 401 | 429 };

let cachedEnvHash: { password: string; hash: string } | null = null;

async function resolvePasswordHashes(env: Env): Promise<string[]> {
  const hashes: string[] = [];
  if (env.ADMIN_PASSWORD) {
    if (cachedEnvHash?.password !== env.ADMIN_PASSWORD) {
      cachedEnvHash = { password: env.ADMIN_PASSWORD, hash: await hashPassword(env.ADMIN_PASSWORD) };
    }
    hashes.push(cachedEnvHash.hash);
  }
  const stored = await getSetting(env.DB, CONFIG_KEYS.passwordHash).catch(() => null);
  if (stored) hashes.push(stored);
  return [...new Set(hashes)];
}

async function verifyPassword(input: string, hashes: string[]): Promise<boolean> {
  if (!hashes.length) return false;
  const hash = await hashPassword(input);
  return hashes.some((expected) => timingSafeCompare(hash, expected));
}

export async function isAdminPasswordConfigured(env: Env): Promise<boolean> {
  return (await resolvePasswordHashes(env).catch(() => [])).length > 0;
}

function candidateTokens(request: Request): string[] {
  const out: string[] = [];
  const cookie = request.headers.get('cookie') ?? '';
  for (const part of cookie.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() !== ADMIN_TOKEN_KEY) continue;
    const raw = part.slice(eq + 1).trim();
    if (!raw) continue;
    try {
      out.push(decodeURIComponent(raw).trim());
    } catch {
      out.push(raw);
    }
  }
  const auth = (request.headers.get('authorization') ?? '').trim();
  if (auth) out.push(auth.replace(/^Bearer\s+/i, '').trim());
  return out.filter(Boolean);
}

export function adminSessionMatches(request: Request, raw: string | null): boolean {
  if (!raw) return false;
  const tokens = candidateTokens(request);
  if (!tokens.length) return false;
  try {
    const state = JSON.parse(raw) as { token?: string; expiresAt?: number };
    if (!state.token || !state.expiresAt || state.expiresAt <= Date.now()) return false;
    return tokens.some((token) => timingSafeCompare(token, state.token!));
  } catch {
    return false;
  }
}

export async function isAdminAuthedRequest(env: Env, request: Request): Promise<boolean> {
  if (!candidateTokens(request).length) return false;
  const raw = await getSetting(env.DB, SESSION_KEY).catch(() => null);
  return adminSessionMatches(request, raw);
}

export async function isAdminAuthed(c: Ctx, env: Env): Promise<boolean> {
  return isAdminAuthedRequest(env, c.req.raw);
}

export async function login(c: Ctx, env: Env, inputPassword: string): Promise<LoginResult> {
  const hashes = await resolvePasswordHashes(env);
  if (!hashes.length) return { success: false, error: MESSAGES.passwordUnconfigured, status: 401 };
  const ip = getClientIp(c.req.raw.headers) || 'unknown';
  if (!(await allowRate(env.DB, 'login', ip))) {
    return { success: false, error: RATE_LIMITS.login.message, status: 429 };
  }
  if (!(await verifyPassword(inputPassword, hashes))) {
    return { success: false, error: MESSAGES.passwordWrong, status: 401 };
  }
  const token = crypto.randomUUID();
  await setSetting(env.DB, SESSION_KEY, JSON.stringify({ token, expiresAt: Date.now() + ADMIN_TOKEN_MAX_AGE * 1000 }));
  setCookie(c, ADMIN_TOKEN_KEY, token, {
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
    maxAge: ADMIN_TOKEN_MAX_AGE,
    path: '/',
  });
  return { success: true };
}

export async function logout(c: Ctx, env: Env): Promise<void> {
  deleteCookie(c, ADMIN_TOKEN_KEY, { path: '/' });
  await setSetting(env.DB, SESSION_KEY, '').catch(() => {});
}

export async function assertUploadAllowed(env: Env, config: RuntimeConfig, request: Request): Promise<void> {
  if (config.openUpload) return;
  if (await isAdminAuthedRequest(env, request)) return;
  throw new HttpError(401, MESSAGES.uploadDisabled);
}
