import app from '../src/index';
import type { Env } from '../src/types';
import { claimMaintenanceLock } from '../src/db';
import { runMaintenance } from '../src/maintenance';
import { cloudflareEnv, type CloudflareBindings, type CloudflareExecutionContext } from '../src/platform/cloudflare';

const INTERVAL_MS = 30 * 60 * 1000;
const LOCK_KEY = 'maintenance_at';
let lastProbe = 0;

async function claimMaintenance(env: Env): Promise<boolean> {
  const now = Date.now();
  if (now - lastProbe < INTERVAL_MS) return false;
  lastProbe = now;
  try {
    return await claimMaintenanceLock(env.DB, LOCK_KEY, INTERVAL_MS);
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, bindings: CloudflareBindings, ctx: CloudflareExecutionContext): Promise<Response> {
    const env = cloudflareEnv(bindings);
    const res = await app.fetch(request, env, ctx as never);
    ctx.waitUntil(
      (async () => {
        if (!(await claimMaintenance(env))) return;
        try {
          const report = await runMaintenance(env);
          console.log(JSON.stringify({ event: 'request_cleanup', ...report }));
        } catch (e) {
          console.error(JSON.stringify({ event: 'request_cleanup_error', error: String(e) }));
        }
      })(),
    );
    return res;
  },
};
