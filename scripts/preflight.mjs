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
const S3_KEYS = ['S3_ENDPOINT', 'S3_BUCKET', 'S3_REGION', 'S3_ACCESS_KEY_ID', 'S3_ACCESS_KEY_SECRET'];
const s3Present = S3_KEYS.filter((k) => names.includes(k));
if (s3Present.length === S3_KEYS.length) {
  console.log('[preflight] S3 五项 Secret 齐备：上传下载走 S3 预签名直传与直链');
} else if (s3Present.length > 0) {
  warn(`S3 Secret 不齐（已有 ${s3Present.join(', ')}）：回退 R2 绑定分片上传与 Worker 流式下载`);
} else {
  console.log('[preflight] 未配置 S3 Secret：使用 R2 绑定上传与下载');
}
console.log('[preflight] 部署后访问 /api/health 查看存储后端与运行状态');
