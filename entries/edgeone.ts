import app from '../src/index';
import type { Env } from '../src/types';
import { createSqlDatabase } from '../src/d1-http';
import { claimMaintenanceLock } from '../src/db';
import { runMaintenance } from '../src/maintenance';

const MAINTENANCE_INTERVAL_MS = 30 * 60 * 1000;
const MAINTENANCE_LOCK_KEY = 'maintenance_at';
let lastProbe = 0;

interface EdgeContext {
  request: Request;
  env?: Record<string, string | undefined>;
  waitUntil?: (promise: Promise<unknown>) => void;
  clientIp?: string;
}

function requestWithClientIp(request: Request, context: EdgeContext): Request {
  const headers = new Headers(request.headers);
  headers.delete('x-fcb-client-ip');
  const clientIp = context.clientIp?.trim();
  if (clientIp) headers.set('x-fcb-client-ip', clientIp);
  return new Request(request, { headers });
}

function buildEnv(context: EdgeContext): Env {
  const source = context.env ?? {};
  return {
    DB: createSqlDatabase(source.CF_API_TOKEN),
    ADMIN_PASSWORD: source.ADMIN_PASSWORD,
    TURNSTILE_SITE_KEY: source.TURNSTILE_SITE_KEY,
    TURNSTILE_SECRET: source.TURNSTILE_SECRET,
    S3_ENDPOINT: source.S3_ENDPOINT,
    S3_BUCKET: source.S3_BUCKET,
    S3_REGION: source.S3_REGION,
    S3_ACCESS_KEY_ID: source.S3_ACCESS_KEY_ID,
    S3_ACCESS_KEY_SECRET: source.S3_ACCESS_KEY_SECRET,
    CF_API_TOKEN: source.CF_API_TOKEN,
  };
}

async function maybeMaintain(env: Env): Promise<void> {
  const now = Date.now();
  if (now - lastProbe < MAINTENANCE_INTERVAL_MS) return;
  lastProbe = now;
  if (!(await claimMaintenanceLock(env.DB, MAINTENANCE_LOCK_KEY, MAINTENANCE_INTERVAL_MS))) return;
  const report = await runMaintenance(env);
  console.log(JSON.stringify({ event: 'request_cleanup', ...report }));
}

export async function onRequest(context: EdgeContext): Promise<Response> {
  const env = buildEnv(context);
  const response = await app.fetch(requestWithClientIp(context.request, context), env);
  const task = maybeMaintain(env).catch((error) => {
    console.error(JSON.stringify({ event: 'request_cleanup_error', error: String(error) }));
  });
  if (typeof context.waitUntil === 'function') context.waitUntil(task);
  else await task;
  return response;
}
