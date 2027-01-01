# Cloudflare FileBox

文件与文本临时分享服务，运行在 Cloudflare Workers 或 Cloudflare Pages 上。页面与交互保留 Web UI，后端采用控制面与对象存储数据面分离的结构：Worker/Pages 只处理鉴权、取件码、元数据和下载计数，文件上传下载直接对接 OSS。

## 架构

- 页面：`GET /`、`/r/:code`、`/admin`、`/admin/settings`
- 静态资源：`/static/style.css`、`/static/home.js` 带内容哈希并长期不可变缓存；首页走边缘缓存（30s，SWR 300s）
- 控制面：Hono 路由运行在 Worker / Pages Functions
- 数据库：D1 保存文件记录、上传会话、分片、下载 token、配置与限流
- 对象存储：
  - 配齐 `OSS_BUCKET`、`OSS_REGION`、`OSS_ACCESS_KEY_ID`、`OSS_ACCESS_KEY_SECRET` 时固定使用阿里云 OSS
  - 未配置 OSS 时使用 R2
  - 不再做 R2/OSS 测速与自动切换
- 上传：
  - `POST /api/uploads/plan` 创建上传会话并返回预签名上传信息
  - 小文件单 PUT 直传 OSS；大文件按 8MiB 分片预签名直传，直接返回全部分片 URL
  - `POST /api/uploads/:id/complete` 完成并校验大小
  - R2 部署通过 Worker 分片接口上传
- 下载：
  - 页面只保留原生链接 `<a href="/api/download/:code">`
  - `GET /api/download/:code` 原子计数一次
  - OSS 返回 302 到带附件文件名的预签名直链
  - R2 返回 302 到带短期 token 的 `/api/stream/:code`，后续 Range/重试不重复计数
  - 无网页内下载、Blob 拼接或前端下载进度

## 功能

- 文件上传：单文件上限后台可调，默认 300MB；超过 8MiB 自动 OSS 分片直传
- 文本分享：最多 512KB，内容保存在 D1，取件页直接显示
- 取件码：5 位数字，支持自动生成与自定义
- 下载：浏览器原生下载到本地，支持 Range 与限次下载，一次点击只计一次
- 图片缩略图：浏览器生成 WebP 缩略图，服务端保存并读取
- 管理后台：文件列表、筛选、排序、删除、清理过期文件、系统设置、管理员登录
- 访问限制：上传、登录、查询失败限流；全站存储配额
- 人机校验：可选 Turnstile
- 有效期：分钟、小时、天、次数、永久；到期后无法访问并由维护任务清理

## 部署

需要 Node.js 18 或更高版本。

### Workers

```bash
npm install
npx wrangler d1 create filecodebox-db
npx wrangler r2 bucket create filecodebox-apac
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put OSS_BUCKET
npx wrangler secret put OSS_REGION
npx wrangler secret put OSS_ACCESS_KEY_ID
npx wrangler secret put OSS_ACCESS_KEY_SECRET
npm run deploy
```

`wrangler.jsonc` 中 `triggers.crons` 为 `*/30 * * * *`，每 30 分钟执行一次清理。

### Pages

```bash
npm install
npm run build:pages
npx wrangler pages deploy dist-pages --project-name cloudflare-filebox
```

Pages 没有独立 Cron，清理在请求处理中触发，每个部署实例最多 30 分钟执行一次，D1 中的 `maintenance_at` 锁保证多实例不重复执行。

OSS Bucket 需配置 CORS：来源为站点域名，方法包含 `GET/POST/PUT/HEAD/DELETE`，允许 Headers `*`，暴露 Headers `ETag`。RAM 子账号需具备 PutObject、GetObject、DeleteObject、ListObjects、分片相关权限。

## 环境变量

| 名称 | 必需 | 说明 |
|---|---|---|
| `ADMIN_PASSWORD` | 是 | 管理员密码 |
| `TURNSTILE_SITE_KEY` | 否 | Turnstile 站点键 |
| `TURNSTILE_SECRET` | 否 | Turnstile 密钥 |
| `OSS_BUCKET` | 条件必需 | OSS Bucket，与另三项齐备时启用 OSS |
| `OSS_REGION` | 条件必需 | OSS 地域，例如 `cn-guangzhou` |
| `OSS_ACCESS_KEY_ID` | 条件必需 | RAM 子账号 AccessKey ID |
| `OSS_ACCESS_KEY_SECRET` | 条件必需 | RAM 子账号 AccessKey Secret |
| `OSS_ENDPOINT` | 否 | 默认 `https://<bucket>.oss-<region>.aliyuncs.com` |
| `STORAGE_BACKEND` | 否 | 新上传使用哪个后端：`r2` / `oss`；不填时配齐 OSS 用 OSS，否则 R2 |

运行配置保存在 D1 的 `settings` 表，在管理后台系统设置页修改。

## 页面与接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/` | 首页 |
| GET | `/r/:code` | 取件页 |
| GET | `/qrcode/:code` | 二维码 GIF |
| GET | `/admin` | 管理后台 |
| GET / POST | `/admin/settings` | 系统设置 |
| POST | `/admin/login` | 登录 |
| GET / POST | `/admin/logout` | 登出 |
| POST | `/admin/delete/:id` | 删除文件 |
| POST | `/admin/cleanup` | 清理过期文件 |
| POST | `/api/uploads/plan` | 创建上传会话，返回 OSS 直传或分片信息 |
| PUT | `/api/uploads/:id/parts/:index` | R2 分片上传 |
| POST | `/api/uploads/:id/complete` | 完成上传 |
| POST | `/api/uploads/:id/abort` | 取消上传 |
| POST | `/api/text` | 上传文本，303 跳转到取件页 |
| GET / POST | `/api/thumb/:code` | 读取或上传缩略图 |
| GET / HEAD | `/api/download/:code` | 下载入口，一次点击计一次 |
| GET / HEAD | `/api/stream/:code` | R2 下载流，token 校验，不计数 |
| GET | `/api/health` | 运行状态 |
| GET | `/static/style.css` | 样式（带哈希长期缓存） |
| GET | `/static/home.js` | 上传交互脚本（带哈希长期缓存） |

## 数据表

- `files`：文件与文本记录
- `uploads`：上传会话
- `upload_parts`：R2 分片 ETag
- `download_tokens`：R2 下载 token
- `settings`：运行配置与维护锁
- `rate_limits`：限流计数

## 项目结构

```
entries/pages.ts        Pages 入口与请求触发清理
src/index.ts            Hono 应用与 Workers scheduled
src/routes/             页面、上传下载接口、管理后台
src/storage.ts          OSS/R2 存储适配
src/oss.ts              阿里云 OSS S3 兼容客户端
src/uploads.ts          上传会话与完成逻辑
src/download.ts         下载计数、302 与 R2 流
src/db.ts               D1 表结构与数据访问
src/maintenance.ts      过期文件、会话、token 清理
src/templates/          页面模板与交互脚本
```
