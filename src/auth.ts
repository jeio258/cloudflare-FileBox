/**
 * 管理员认证。
 *
 * 密码来源（优先级）：env.ADMIN_PASSWORD（Secret）→ D1 admin_password_hash（部署不丢）→ 均无则拒绝登录。
 * 会话 token 存 fc_state，与配置分离；登出/改密都会清空 token 使旧会话立即失效。
 */

import type { Context } from 'hono';
import { deleteCookie, setCookie } from 'hono/cookie';
import type { Env, RuntimeConfig } from './types';
import {
  ADMIN_MIN_PASSWORD_LEN,
  ADMIN_TOKEN_KEY,
  ADMIN_TOKEN_MAX_AGE,
  HttpError,
  MESSAGES,
  RATE_LIMITS,
  getClientIp,
  hashPassword,
  timingSafeCompare,
} from './utils';
import { getSetting, getState, setSetting, setState } from './db';
import { allowRate } from './rate';
import { CONFIG_KEYS } from './config';

type Ctx = Context<{ Bindings: Env }>;

export type LoginResult =
  | { success: true; token: string }
  | { success: false; error: string; status: 401 | 429 };

/** 管理会话状态：token + 过期时间统一存 fc_state.admin_token（JSON） */
interface AdminTokenState {
  token: string;
  expiresAt: number;
}

function encodeAdminToken(token: string): string {
  const state: AdminTokenState = { token, expiresAt: Date.now() + ADMIN_TOKEN_MAX_AGE * 1000 };
  return JSON.stringify(state);
}

function decodeAdminToken(raw: string): AdminTokenState | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<AdminTokenState>;
    if (typeof value.token !== 'string' || !value.token || !Number.isFinite(value.expiresAt)) return null;
    return { token: value.token, expiresAt: value.expiresAt as number };
  } catch {
    return null;
  }
}

/** 按密码值缓存哈希，避免每次登录重复 PBKDF2，同时避免密码轮换后命中旧值 */
let cachedSecretHash: { password: string; hash: string } | null = null;

/**
 * 解析当前全部有效密码哈希：env Secret 与 D1 哈希任一匹配即可登录。
 * 这样后台/API 改密后 D1 新密码立即生效，同时 Secret 仍可用于恢复（D1 异常也不致 500）。
 */
async function resolvePasswordHashes(env: Env): Promise<string[]> {
  const hashes: string[] = [];
  if (env.ADMIN_PASSWORD) {
    if (cachedSecretHash?.password !== env.ADMIN_PASSWORD) {
      cachedSecretHash = { password: env.ADMIN_PASSWORD, hash: await hashPassword(env.ADMIN_PASSWORD) };
    }
    hashes.push(cachedSecretHash.hash);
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

/** 是否已具备可登录的密码（供 /api/status 自检与部署排障） */
export async function isAdminPasswordConfigured(env: Env): Promise<boolean> {
  return (await resolvePasswordHashes(env).catch(() => [])).length > 0;
}

/** 收集请求中的管理员 token 候选：Cookie 中所有非空值 + Authorization（Bearer 或裸 token） */
function adminTokenCandidates(request: Request): string[] {
  const candidates: string[] = [];
  const cookie = request.headers.get('cookie') ?? '';
  for (const part of cookie.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() !== ADMIN_TOKEN_KEY) continue;
    const raw = part.slice(eq + 1).trim();
    if (!raw) continue;
    try {
      const decoded = decodeURIComponent(raw).trim();
      if (decoded) candidates.push(decoded);
    } catch {
      candidates.push(raw);
    }
  }
  const auth = (request.headers.get('authorization') ?? '').trim();
  if (auth) {
    const bearer = auth.replace(/^Bearer\s+/i, '').trim();
    if (bearer) candidates.push(bearer);
  }
  return candidates;
}

/** 仅凭 Request 判断管理员会话（数据面与 Hono 路由共用，行为一致） */
export async function isAdminAuthedRequest(env: Env, request: Request): Promise<boolean> {
  const candidates = adminTokenCandidates(request);
  if (!candidates.length) return false;
  try {
    const state = decodeAdminToken((await getState(env.DB, ADMIN_TOKEN_KEY)) ?? '');
    if (!state || state.expiresAt <= Date.now()) return false;
    return candidates.some((token) => timingSafeCompare(token, state.token));
  } catch {
    return false;
  }
}

/** Cookie 或 Bearer token 是否有效 */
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
  await setState(env.DB, ADMIN_TOKEN_KEY, encodeAdminToken(token));
  setCookie(c, ADMIN_TOKEN_KEY, token, {
    httpOnly: true,
    secure: true,
    // Lax：POST 登录跳转与移动端内嵌浏览器/旧 WebView 兼容，同时阻止跨站 POST
    sameSite: 'Lax',
    maxAge: ADMIN_TOKEN_MAX_AGE,
    path: '/',
  });
  return { success: true, token };
}

export async function logout(c: Ctx, env: Env): Promise<void> {
  deleteCookie(c, ADMIN_TOKEN_KEY, { path: '/' });
  // 清 DB token，防已泄露 token 继续可用
  await setState(env.DB, ADMIN_TOKEN_KEY, '').catch(() => {});
}

/**
 * 修改密码：写入 D1 哈希（部署不丢）并轮换会话。
 * 已存在密码时校验当前密码；完全无密码时要求已是管理员（Secret 或已有会话）。
 */
export async function changePassword(
  c: Ctx,
  env: Env,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  if (!newPassword || newPassword.length < ADMIN_MIN_PASSWORD_LEN) {
    throw new HttpError(422, MESSAGES.passwordTooShort(ADMIN_MIN_PASSWORD_LEN));
  }

  const hashes = await resolvePasswordHashes(env);
  if (hashes.length) {
    if (!(await verifyPassword(currentPassword, hashes))) {
      throw new HttpError(401, MESSAGES.currentPasswordWrong);
    }
  } else if (!(await isAdminAuthed(c, env))) {
    throw new HttpError(401, MESSAGES.passwordNotSet);
  }

  await setSetting(env.DB, CONFIG_KEYS.passwordHash, await hashPassword(newPassword));
  await setState(env.DB, ADMIN_TOKEN_KEY, '').catch(() => {});
  deleteCookie(c, ADMIN_TOKEN_KEY, { path: '/' });
}

/** 游客上传关闭时（open_upload=0）要求管理员身份 */
export async function assertUploadAllowed(env: Env, config: RuntimeConfig, request: Request): Promise<void> {
  if (config.openUpload) return;
  if (await isAdminAuthedRequest(env, request)) return;
  throw new HttpError(401, MESSAGES.uploadDisabled);
}
