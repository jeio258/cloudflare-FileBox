# Cloudflare FileBox

文件与文本临时分享服务，同一套代码同时适配 Cloudflare Workers / Pages 与 EdgeOne Makers 两个平台。后端采用控制面与对象存储数据面分离的结构：函数只处理鉴权、取件码、元数据与下载计数，文件字节优先通过 S3 兼容对象存储预签名直传直链，Cloudflare 环境可回退到 R2 绑定分片上传与流式下载。

## 架构

- 页面：`GET /`、`/r/:code`、`/admin`、`/admin/settings`
- 静态资源：样式构建期压缩后内联在 HTML；`/static/home.js` 带内容哈希并长期不可变缓存
- 平台适配：
  - Cloudflare Workers：`entries/workers.ts`，Data 使用 D1 绑定（`DB`），缓存使用 Cache API，Cron 每 30 分钟执行清理
  - Cloudflare Pages：`entries/pages.ts`，Data 使用 D1 绑定，清理在请求处理中触发（30 分钟锁）
  - EdgeOne Makers：`entries/edgeone.ts`，Data 通过 HTTPS 访问 D1（`CF_API_TOKEN`），清理在请求处理中触发（30 分钟锁），构建产物为 `cloud-functions/{index,[[default]]}.js`
- 数据库：`src/db.ts` 统一使用 `SqlDatabase` 接口，上传计划、文本取件页与文本落库使用单次 `batch` 合并往返；Cloudflare 通过 `src/d1-binding.ts` 包装原生 D1 绑定，EdgeOne 通过 `src/d1-http.ts` 调用 D1 HTTP `/query` 与 `/query/batch`
- 对象存储：
  - 配置 `S3_ENDPOINT`、`S3_BUCKET`、`S3_REGION`、`S3_ACCESS_KEY_ID`、`S3_ACCESS_KEY_SECRET` 时使用该 S3 兼容存储（按端点识别 OSS/R2），上传为预签名直传，下载与缩略图为 302 预签名直链
  - 未配置 S3 且存在 Cloudflare R2 绑定时使用 R2 绑定：分片通过 `PUT /api/uploads/:id/parts/:index` 上传，下载经签名会话 Cookie 重定向到 `/api/stream/:code` 流式输出（支持 Range）
- 上传：`POST /api/uploads/plan` 创建上传会话；不超过 8MiB 单次 PUT，超过 8MiB 分片；`POST /api/uploads/:id/complete` 校验并落库，`POST /api/uploads/:id/abort` 取消并清理
- 下载：页面使用原生链接 `<a href="/api/download/:code">`；`GET /api/download/:code` 原子计数一次；`HEAD` 只返回元数据不计数
- 缓存：Cloudflare 使用 Cache API（首页 300s，SWR 600s；静态资源不可变），无 Cache API 的环境退化为 `Cache-Control` 响应头；非文本取件页使用 `s-maxage=30` 边缘缓存，文本取件页不缓存；回源 HTML 启用 gzip 压缩

## 功能

- 文件上传：单文件上限后台可调，默认 300MB；超过 8MiB 自动分片直传
- 文本分享：最多 512KB，内容保存在 D1，取件页直接显示
- 取件码：5 位数字，支持自动生成与自定义
- 下载：浏览器原生下载到本地，支持 Range 与限次下载，一次点击只计一次
- 图片缩略图：浏览器生成 WebP 缩略图，服务端保存并读取
- 管理后台：文件列表、筛选、排序、删除、清理过期文件、系统设置、管理员登录
- 访问限制：上传、登录、查询失败限流；全站存储配额
- 人机校验：可选 Turnstile
- 有效期：分钟、小时、天、次数、永久；到期后无法访问并由维护任务清理

## 部署

需要 Node.js 20 或更高版本，先执行 `npm install`。

### Cloudflare Workers

```bash
npx wrangler d1 create filecodebox-db
npx wrangler r2 bucket create filecodebox-apac
npx wrangler secret put ADMIN_PASSWORD
npm run deploy
```

`wrangler.jsonc` 已配置 D1 绑定 `DB`、R2 绑定 `FILE_STORE` 与每 30 分钟的清理 Cron。需要预签名直传时再配置 5 项 `S3_*` Secret；否则使用 R2 绑定回退链路。

### Cloudflare Pages

```bash
npm run build:pages
npx wrangler pages deploy dist-pages --project-name cloudflare-filebox
```

Pages 项目同样绑定 D1 `DB` 与 R2 `FILE_STORE`，清理在请求处理中触发。

### EdgeOne Makers

Git 自动部署（Production 关联 `master`）控制台配置：框架预设 `Hono`、根目录 `./`、安装命令 `npm install`、构建命令 `npm run build:edgeone`、输出目录 `public`、Node.js `22.11.0`。`cloud-functions/` 已提交入库，平台在运行构建命令前据此启用 Node 函数构建器；`npm run build:edgeone` 生成云函数入口与 `public/robots.txt`。

```bash
npm run build:edgeone
makers login --site global
makers link -n cloudflare-filebox --mode create_upload --skip-env-sync
makers env set ADMIN_PASSWORD <密码>
makers env set CF_API_TOKEN <Cloudflare API Token，需要 D1 读写权限>
makers env set S3_ENDPOINT <S3 兼容端点>
makers env set S3_BUCKET <Bucket 名称>
makers env set S3_REGION <签名地域>
makers env set S3_ACCESS_KEY_ID <Access Key ID>
makers env set S3_ACCESS_KEY_SECRET <Access Key Secret>
makers deploy --platform skill-unknown --json
```

使用预签名直传时，Bucket 需配置 CORS：来源为站点域名，方法包含 `GET/POST/PUT/HEAD/DELETE`，允许 Headers `*`，暴露 Headers `ETag`。RAM 子账号或 R2 API 令牌需具备 PutObject、GetObject、DeleteObject、ListObjects 与分片相关权限。

D1 中需要存在 `files`、`uploads`、`settings`、`rate_limits` 四张表，字段与 `src/db.ts` 中的行映射一致。

## 环境变量

| 名称 | 必需 | 说明 |
|---|---|---|
| `ADMIN_PASSWORD` | 是 | 管理员密码 |
| `TURNSTILE_SITE_KEY` | 否 | Turnstile 站点键 |
| `TURNSTILE_SECRET` | 否 | Turnstile 密钥 |
| `S3_ENDPOINT` | 条件必需 | S3 兼容端点，如 `https://<bucket>.oss-<region>.aliyuncs.com` 或 `https://<account>.r2.cloudflarestorage.com` |
| `S3_BUCKET` | 条件必需 | Bucket 名称 |
| `S3_REGION` | 条件必需 | 签名地域，OSS 如 `cn-guangzhou`，R2 填 `auto` |
| `S3_ACCESS_KEY_ID` | 条件必需 | Access Key ID |
| `S3_ACCESS_KEY_SECRET` | 条件必需 | Access Key Secret |
| `CF_API_TOKEN` | EdgeOne 必需 | Cloudflare API Token，用于访问 D1 HTTP 接口 |

Cloudflare 部署使用 D1 绑定，不需要 `CF_API_TOKEN`；未配置 S3 时使用 R2 绑定。EdgeOne 部署必须配置 `CF_API_TOKEN` 与 5 项 `S3_*`。运行配置保存在 D1 的 `settings` 表，在管理后台系统设置页修改。

## 接口约定

- 错误响应：`/api/*` 返回 JSON `{"error": "<消息>"}` 并带相应状态码；`/api/download` 与 `/api/text` 面向浏览器导航，返回 HTML 错误页
- `POST /api/uploads/plan` 请求体：`{ name, size, mime, expire_style, expire_value, max_downloads, code?, turnstile? }`
  - 响应：预签名模式为 `{ uploadId, code, storage, mode, partSize, totalParts, uploadUrl }` 或 `{ ..., mode: 'multipart', parts: [{ partNumber, url }] }`；R2 绑定回退模式为 `{ ..., mode: 'multipart' }` 且不含 `parts`
- `PUT /api/uploads/:id/parts/:index`：R2 绑定分片上传，响应 `{ ok, index, etag }`
- `POST /api/uploads/:id/complete`：`mode=multipart` 时请求体为 `{ parts: [{ partNumber, etag }] }`，需覆盖 `1..totalParts` 且不重复；响应 `{ code, filename, size }`
- `GET /api/download/:code`：预签名直链 302，或 R2 绑定回退 302 到 `/api/stream/:code` 并下发签名会话 Cookie；文本文件直接返回内容
- `GET|HEAD /api/stream/:code`：R2 绑定流式下载，校验签名会话 Cookie，支持 Range，不重复计数
- `GET /api/thumb/:code`：302 预签名直链或绑定流式输出；缩略图上传为 `POST`，请求体为 WEBP 字节
- `GET /api/health`：`{ ok, storage, maxFileSize, defaultExpireDays, openUpload, turnstileConfigured }`

## 页面与接口

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/` | 首页 |
| GET | `/r`、`/r/:code` | 取件页 |
| GET | `/qrcode/:code` | 二维码 GIF |
| GET | `/admin` | 管理后台 |
| GET / POST | `/admin/settings` | 系统设置 |
| POST | `/admin/login` | 登录 |
| GET / POST | `/admin/logout` | 登出 |
| POST | `/admin/delete/:id` | 删除文件 |
| POST | `/admin/cleanup` | 清理过期文件 |
| POST | `/api/uploads/plan` | 创建上传会话并返回上传信息 |
| PUT | `/api/uploads/:id/parts/:index` | R2 绑定分片上传 |
| POST | `/api/uploads/:id/complete` | 完成上传 |
| POST | `/api/uploads/:id/abort` | 取消上传 |
| POST | `/api/text` | 上传文本，303 跳转到取件页 |
| GET / POST | `/api/thumb/:code` | 读取或上传缩略图 |
| GET / HEAD | `/api/download/:code` | 下载入口，一次点击计一次 |
| GET / HEAD | `/api/stream/:code` | R2 绑定流式下载，签名会话校验 |
| GET | `/api/health` | 运行状态 |
| GET | `/static/home.js` | 上传交互脚本（带哈希长期缓存） |

## 数据表

- `files`：文件与文本记录
- `uploads`：上传会话
- `settings`：运行配置、管理员会话、下载会话密钥与维护锁
- `rate_limits`：限流计数

## 项目结构

```
entries/edgeone.ts       EdgeOne 云函数入口（onRequest）
entries/workers.ts       Cloudflare Workers 入口（fetch + scheduled）
entries/pages.ts         Cloudflare Pages 入口（fetch）
cloud-functions/         EdgeOne 构建产物：index.js 与 [[default]].js
dist-pages/              Cloudflare Pages 构建产物：_worker.js 与 _routes.json
edgeone.json             EdgeOne 运行配置
wrangler.jsonc           Cloudflare 运行配置
src/index.ts             Hono 应用、错误处理与路由注册
src/types.ts             领域类型、SQL、绑定与运行时配置类型
src/utils.ts             常量、错误与消息、校验与格式化
src/body.ts              请求体大小校验与 JSON 读取
src/d1-binding.ts        D1 绑定适配（Cloudflare）
src/d1-http.ts           D1 HTTP 客户端（EdgeOne）
src/platform/cloudflare.ts Cloudflare 绑定到 Env 的适配
src/jwt.ts               下载会话 JWT 签名与校验
src/db.ts                D1 数据访问
src/config.ts            运行配置读写与缓存
src/auth.ts              管理员会话与上传开关
src/rate.ts              限流策略
src/turnstile.ts         Turnstile 校验
src/s3.ts                S3 兼容客户端
src/sigv4.ts             SigV4 签名与预签名
src/storage.ts           存储解析：S3 预签名与 R2 绑定回退
src/cache.ts             Cache API 缓存与响应头回退
src/uploads.ts           上传会话、分片、完成、缩略图与文本
src/download.ts          下载计数、302 直链与流式回退
src/maintenance.ts       过期文件、会话与限流清理
src/respond.ts           响应头、CSP 与缓存工具
src/routes/              页面、上传下载接口、管理后台、静态资源
src/templates/           页面模板、样式与交互脚本
scripts/                 构建脚本
```
