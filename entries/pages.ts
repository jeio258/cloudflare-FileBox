/**
 * Pages 入口：Pages 只有 fetch，没有 Cron。
 * 定时清理由本入口内置（请求触发 + D1 原子抢锁，最多 30 分钟一次），
 * 不新增部署单元；与 Workers cron 共用同一个 runMaintenance，幂等。
 */
import type { Env } from '../src/types';
import app from '../src/index';
import { runMaintenance } from '../src/maintenance';
import { claimMaintenanceLock } from '../src/db';

const INTERVAL_MS = 30 * 60 * 1000;
const LOCK_KEY = 'maintenance_at';
/** 本 isolate 上次探查时间：30 分钟内不再打 D1，避免每请求两条写语句 */
let lastProbe = 0;

/** 原子抢锁：把 maintenance_at 从"旧值"改成"现在"成功的那一个请求才执行清理 */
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
