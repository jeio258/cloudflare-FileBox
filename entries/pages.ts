import type { Env } from '../src/types';
import app from '../src/index';
import { runMaintenance } from '../src/maintenance';
import { claimMaintenanceLock, ensureSchema } from '../src/db';

const INTERVAL_MS = 30 * 60 * 1000;
const LOCK_KEY = 'maintenance_at';
let lastProbe = 0;

async function claimMaintenance(env: Env): Promise<boolean> {
  const now = Date.now();
  if (now - lastProbe < INTERVAL_MS) return false;
  lastProbe = now;
  try {
    await ensureSchema(env.DB);
    return await claimMaintenanceLock(env.DB, LOCK_KEY, INTERVAL_MS);
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const res = await app.fetch(request, env, ctx);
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
