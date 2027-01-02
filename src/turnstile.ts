import type { Env } from './types';
import { HttpError, MESSAGES, getClientIp } from './utils';
import { isAdminAuthedRequest } from './auth';

export const turnstileSiteKey = (env: Env): string => env.TURNSTILE_SITE_KEY?.trim() ?? '';

export const turnstileConfigured = (env: Env): boolean =>
  Boolean(env.TURNSTILE_SITE_KEY?.trim() && env.TURNSTILE_SECRET?.trim());

export async function assertTurnstile(
  env: Env,
  enabled: boolean,
  request: Request,
  token?: string,
): Promise<void> {
  if (!enabled || !turnstileConfigured(env)) return;
  if (await isAdminAuthedRequest(env, request)) return;
  const value = token?.trim() || (request.headers.get('x-turnstile-token') ?? '').trim();
  if (!value) throw new HttpError(403, MESSAGES.turnstileRequired);
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET!.trim());
  form.append('response', value);
  const ip = getClientIp(request.headers);
  if (ip) form.append('remoteip', ip);
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  const data = (await res?.json().catch(() => null)) as { success?: boolean } | null;
  if (!data?.success) throw new HttpError(403, MESSAGES.turnstileFailed);
}
