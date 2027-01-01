#!/usr/bin/env node
import { execFileSync } from 'node:child_process';

const warn = (msg) => console.warn(`\x1b[33m[preflight] ${msg}\x1b[0m`);

let secrets = '';
try {
  secrets = execFileSync('npx', ['wrangler', 'secret', 'list'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
} catch (e) {
  warn(`无法读取 Secret 列表（${e.message?.split('\n')[0] ?? 'unknown'}），跳过检查`);
  process.exit(0);
}

let names = [];
try {
  names = JSON.parse(secrets).map((s) => s.name);
} catch {
  names = secrets.split('\n').map((l) => l.trim()).filter(Boolean);
}

if (!names.includes('ADMIN_PASSWORD')) {
  warn('未检测到 Secret ADMIN_PASSWORD：');
  warn('  · 若已在 D1 通过 /api/admin/password 设置过密码，可忽略（D1 哈希兜底）');
  warn('  · 否则部署后仍无法登录；部署后访问 /api/status 查看 adminPasswordConfigured');
  warn('  · 设置方式：npx wrangler secret put ADMIN_PASSWORD');
} else {
  console.log('[preflight] Secret ADMIN_PASSWORD 已配置');
}

const OSS_KEYS = ['OSS_BUCKET', 'OSS_REGION', 'OSS_ACCESS_KEY_ID', 'OSS_ACCESS_KEY_SECRET'];
const ossPresent = OSS_KEYS.filter((k) => names.includes(k));
if (ossPresent.length === OSS_KEYS.length) {
  console.log('[preflight] OSS 四项 Secret 齐备，已启用阿里云 OSS 直传（需配置 Bucket CORS 与 RAM 权限）');
} else if (ossPresent.length > 0) {
  warn(`OSS Secret 不齐（已有 ${ossPresent.join(', ')}），四项齐备才会启用 OSS，当前使用 R2`);
} else {
  console.log('[preflight] 当前存储后端：R2');
}

console.log('[preflight] 提示：部署后访问 /api/status 可查看 storage 与 adminPasswordConfigured；可编辑配置请用管理端（存 D1）');
