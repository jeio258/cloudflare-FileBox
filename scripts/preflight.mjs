#!/usr/bin/env node
import { execFileSync } from 'node:child_process';

const warn = (msg) => console.warn(`\x1b[33m[preflight] ${msg}\x1b[0m`);
let secrets = '';
try {
  secrets = execFileSync('npx', ['wrangler', 'secret', 'list'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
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
  warn('未检测到 Secret ADMIN_PASSWORD；未配置时管理后台无法登录');
} else {
  console.log('[preflight] Secret ADMIN_PASSWORD 已配置');
}
const OSS_KEYS = ['OSS_BUCKET', 'OSS_REGION', 'OSS_ACCESS_KEY_ID', 'OSS_ACCESS_KEY_SECRET'];
const ossPresent = OSS_KEYS.filter((k) => names.includes(k));
if (ossPresent.length === OSS_KEYS.length) {
  console.log('[preflight] OSS 四项 Secret 齐备：新上传与下载直连 OSS，R2 仅处理旧记录与无 OSS 部署');
} else if (ossPresent.length > 0) {
  warn(`OSS Secret 不齐（已有 ${ossPresent.join(', ')}）：当前使用 R2 存储`);
} else {
  console.log('[preflight] 当前存储后端：R2');
}
console.log('[preflight] 部署后访问 /api/health 查看存储后端与运行状态');
