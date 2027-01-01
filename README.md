# Cloudflare FileBox

文件与文本临时分享服务，运行在 Cloudflare Workers 或 Cloudflare Pages 上。文件内容存放在 R2 或阿里云 OSS（S3 兼容端点），记录存放在 D1，不需要服务器。会话登记对象始终存放在 R2。

本项目基于 [FileCodeBox](https://github.com/vastsa/FileCodeBox) 的使用方式重新实现，并保留对其 v2.1.0 接口的兼容。

## 功能

- 文件上传：单文件上限可在后台调整，默认 300MB。超过 8MiB 的文件自动分片上传，中断后可续传；OSS 模式下使用预签名直传与分片预签名直传。
- 文本分享：最多 512KB，取件页直接显示内容。
- 取件码：5 位数字，可自动生成或自定义；多文件上传时自动分配连号取件码。
- 下载：点击下载按钮直接跳转下载链路，由浏览器原生下载；支持断点续传与下载次数上限；OSS 模式下非 Range 下载返回 302 到预签名直链，带 Range 仍经 Worker 流式返回。
- 取件码输入：支持点击取件码复制、整段粘贴到任意格，以及自定义取件码的部分粘贴。
- 有效期：按天、小时、分钟或下载次数设置，到期后自动清理。
- 图片缩略图：浏览器端生成，取件页显示预览。
- 管理后台：文件列表、筛选、排序、删除、清理过期文件、系统设置、修改密码。
- 访问限制：上传每个 IP 每分钟 10 次，登录每个 IP 每分钟 5 次，取件码查询失败每个 IP 每分钟 5 次。全站存储总量可设上限。
- 人机校验：可选接入 Cloudflare Turnstile。
- 存储后端：R2 与阿里云 OSS 可同时启用，后台按最近探测延迟/成功率与传输结果自动选择较快后端；单个文件记录实际所在后端。OSS 需要 `OSS_BUCKET`、`OSS_REGION`、`OSS_ACCESS_KEY_ID`、`OSS_ACCESS_KEY_SECRET` 四项，默认端点 `https://<bucket>.oss-<region>.aliyuncs.com`，可用 `OSS_ENDPOINT` 覆盖。

## 部署

需要 Node.js 18 或更高版本。

### 方式一：Workers

1. 创建资源：

```bash
wrangler r2 bucket create filecodebox
wrangler d1 create filecodebox-db
```

2. 在 `wrangler.jsonc` 中填入 D1 的 `database_id`。使用 OSS 时还需创建 OSS Bucket 并配置 Bucket CORS，创建 RAM 子账号并授予该 Bucket 的 OSS 权限。
3. 设置管理员密码：

```bash
wrangler secret put ADMIN_PASSWORD
```

4. 设置 OSS 环境变量（可选，四项齐备后与 R2 同时启用，后台自动选择）：

```bash
npx wrangler secret put OSS_BUCKET
npx wrangler secret put OSS_REGION
npx wrangler secret put OSS_ACCESS_KEY_ID
npx wrangler secret put OSS_ACCESS_KEY_SECRET
```

5. 部署：

```bash
npm install
npm run deploy
```

数据表在第一次请求时自动创建。`wrangler.jsonc` 中的 `triggers.crons` 为 `*/30 * * * *`，每 30 分钟执行一次清理。

### 方式二：Pages

1. 创建 D1 和 R2，然后构建：

```bash
npm install
npm run build:pages
```

2. 创建 Pages 项目：

```bash
npx wrangler pages project create cloudflare-filebox --production-branch master
```

也可以在控制台连接 GitHub 仓库，构建设置如下：

| 设置 | 值 |
|---|---|
| 构建命令 | `npm run build:pages` |
| 输出目录 | `dist-pages` |

3. 在项目的 Bindings 中添加：

| 名称 | 类型 | 值 |
|---|---|---|
| `DB` | D1 | `filecodebox-db` |
| `FILE_STORE` | R2 | `filecodebox` |
| `ADMIN_PASSWORD` | Secret | 管理员密码 |
| `OSS_BUCKET` | Secret | OSS Bucket 名称 |
| `OSS_REGION` | Secret | OSS 地域，如 `cn-guangzhou` |
| `OSS_ACCESS_KEY_ID` | Secret | RAM 子账号 AccessKey ID |
| `OSS_ACCESS_KEY_SECRET` | Secret | RAM 子账号 AccessKey Secret |
| `OSS_ENDPOINT` | Secret | 可选，默认 `https://<bucket>.oss-<region>.aliyuncs.com` |

4. 部署：

```bash
npm run deploy:pages
```

Pages 没有定时任务，清理工作在请求处理过程中执行，每个实例最多 30 分钟执行一次。

部署后访问 `/api/status` 查看运行状态。

## 配置

运行配置保存在 D1 中，在管理后台的系统设置页修改：

| 配置 | 说明 |
|---|---|
| 单文件上限 | 默认 300MB |
| 默认有效期 | 默认 7 天 |
| 全站总占用上限 | 0 表示不限制，超出后拒绝上传 |
| 自定义壁纸 | 图片地址，留空使用默认背景 |
| 允许游客上传 | 关闭后仅管理员可上传 |
| 人机校验 | 需要先配置 Turnstile 的两个环境变量 |

环境变量：

| 名称 | 必需 | 说明 |
|---|---|---|
| `ADMIN_PASSWORD` | 是 | 管理员密码，建议用 Secret 设置 |
| `TURNSTILE_SITE_KEY` | 否 | Turnstile 站点键 |
| `TURNSTILE_SECRET` | 否 | Turnstile 密钥 |
| `ORPHAN_SESSION_GRACE_MS` | 否 | 未完成分片上传的保留时长，默认 6 小时 |
| `OSS_BUCKET` | 条件必需 | OSS Bucket；与另三项齐备时启用 OSS |
| `OSS_REGION` | 条件必需 | OSS 地域，如 `cn-guangzhou` |
| `OSS_ACCESS_KEY_ID` | 条件必需 | RAM 子账号 AccessKey ID |
| `OSS_ACCESS_KEY_SECRET` | 条件必需 | RAM 子账号 AccessKey Secret |
| `OSS_ENDPOINT` | 否 | S3 兼容端点，默认 `https://<bucket>.oss-<region>.aliyuncs.com` |

四项 OSS 必需变量齐备时同时启用 OSS 与 R2，后台自动选择较快/可用后端并支持上传失败自动回退；OSS 直传需要 Bucket CORS（暴露 `ETag`）与 RAM 子账号 OSS 权限；会话登记对象仍存放在 R2。

管理员密码也可以在登录后通过 `POST /api/admin/password` 修改，修改后的密码保存在 D1。登录时两个密码任一匹配即可。

## 接口

### 页面

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/` | 首页，上传与取件 |
| GET | `/r/:code` | 取件页 |
| GET | `/admin` | 管理后台 |
| GET / POST | `/admin/settings` | 系统设置 |
| POST | `/admin/login` | 登录 |
| GET / POST | `/admin/logout` | 登出 |
| POST | `/admin/delete/:id` | 删除文件 |
| POST | `/admin/cleanup` | 清理过期文件 |

### 页面调用的接口

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/upload` | 上传文件，必须带 `Content-Length` |
| POST | `/api/upload/text` | 上传文本，表单提交，成功后跳转到取件页 |
| POST | `/api/upload/url` | 获取 OSS 预签名直传地址 |
| POST | `/api/upload/finalize` | 登记预签名直传完成的文件 |
| POST | `/api/upload/chunk/init` | 开始分片上传 |
| PUT | `/api/upload/chunk/:upload_id/:index` | 上传单个分片，分片序号从 0 开始 |
| GET | `/api/upload/chunk/:upload_id/:index/url` | 获取 OSS 分片预签名直传地址 |
| POST | `/api/upload/chunk/:upload_id/:index/etag` | 提交 OSS 分片 ETag |
| GET | `/api/upload/chunk/status/:upload_id` | 查询已上传的分片 |
| POST | `/api/upload/chunk/complete/:upload_id` | 合并分片 |
| POST | `/api/upload/chunk/abort/:upload_id` | 取消分片上传 |
| GET | `/api/download/:code` | 下载文件，支持 `Range`；OSS 模式下非 Range 请求返回 302 到预签名直链 |
| GET | `/api/text/:code` | 获取文本内容 |
| GET | `/api/info/:code` | 文件信息 |
| GET | `/api/codes/:count` | 分配连号取件码，`count` 为 1 到 20 |
| GET / POST | `/api/thumb/:code` | 读取或上传缩略图 |
| GET | `/api/status` | 运行状态 |

上传时可带 `expire_style`（`day`、`hour`、`minute`、`count`、`forever`）、`expire_value`、`max_downloads` 和 `code` 参数。

### 兼容 FileCodeBox 的接口

成功返回 `{ code: 200, msg, detail }`，失败返回 `{ code, msg }`。

```bash
# 上传文件
curl -X POST "https://你的域名/api/share/file/?expire_style=day&expire_value=1" \
  -H "X-Filename: example.txt" --data-binary @example.txt

# 上传文本
curl -X POST "https://你的域名/api/share/text/" \
  -F "text=内容" -F "expire_style=day" -F "expire_value=1"

# 查询
curl "https://你的域名/api/share/select/?code=12345"

# 下载
curl -L "https://你的域名/api/share/download?code=12345" -O

# 登录，返回 token
curl -X POST "https://你的域名/api/admin/login" \
  -H "Content-Type: application/json" -d '{"password":"密码"}'
```

管理接口需要 `Authorization: Bearer <token>`：

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/admin/dashboard` | 统计 |
| GET | `/api/admin/file/list` | 文件列表，参数 `page`、`size`、`keyword`、`date_from`、`date_to`、`sort` |
| DELETE | `/api/admin/file/delete?id=` | 删除文件 |
| GET | `/api/admin/config/get` | 读取配置 |
| PATCH | `/api/admin/config/update` | 修改配置 |
| POST | `/api/admin/password` | 修改密码，参数 `current_password`、`new_password` |

## 项目结构

```
src/
  index.ts        入口，路由装配与定时任务
  dataplane.ts    下载与上传的入口处理
  upload.ts       上传
  files.ts        下载、取件、删除与清理
  db.ts           D1 读写
  store.ts       存储门面（R2 / OSS 统一接口）与会话登记对象读写
  oss.ts         阿里云 OSS S3 兼容客户端与 SigV4 预签名
  auth.ts         管理员登录与会话
  config.ts       运行配置
  expire.ts       有效期解析
  maintenance.ts  定时清理
  routes/         页面与接口路由
  templates/      页面模板、样式与前端脚本
entries/pages.ts  Pages 入口
scripts/          构建与测试脚本
```

## 测试

```bash
node scripts/smoke.mjs https://你的域名      # 接口检查
BASE_URL=https://你的域名 node scripts/browser-test.mjs   # 浏览器端到端测试
```

## 许可

MIT License
