import app from '../src/index';
import { cloudflareEnv, type CloudflareBindings, type CloudflareExecutionContext } from '../src/platform/cloudflare';
import { runMaintenance } from '../src/maintenance';

export default {
  async fetch(request: Request, bindings: CloudflareBindings, ctx: CloudflareExecutionContext): Promise<Response> {
    const env = cloudflareEnv(bindings);
    return app.fetch(request, env, ctx as never);
  },

  async scheduled(_controller: unknown, bindings: CloudflareBindings, ctx: CloudflareExecutionContext): Promise<void> {
    const env = cloudflareEnv(bindings);
    ctx.waitUntil(
      (async () => {
        try {
          const report = await runMaintenance(env);
          console.log(JSON.stringify({ event: 'scheduled_cleanup', ...report }));
        } catch (e) {
          console.error(JSON.stringify({ event: 'scheduled_cleanup_error', error: String(e) }));
        }
      })(),
    );
  },
};
