# cloudflare-FileBox

> 像取快递一样取文件 — Cloudflare Workers 重写版

基于 [FileCodeBox](https://github.com/vastsa/FileCodeBox) 的 Cloudflare Workers 移植版，无需服务器，免费部署在 Cloudflare 边缘网络。

## ✨ 功能

- 📤 **上传文件** — 拖拽/粘贴/多选；获取 4 位纯数字取件码，存入 R2（超过 8MiB 自动分片，即 8 * 1024 * 1024 字节；上限后台可调，默认 300MB）
- 🧩 **R2 原生分片** — 分片阈值与片大小均为 8MiB（8 * 1024 * 1024 字节）；上传并发按设备/网络自适应（慢网或省流固定 1 路；移动端从 2 路、桌面端从 3 路起步，按实测速度自动增减，上限 4 路），单片重试次数（慢网 5、移动 4、桌面 3）带等待在线 + jitter 退避；客户端把 upload_id 记入本地存储，刷新/断网重试后查 status 跳过已传片续传，进度 UI 200ms 节流；对外字段为 `upload_id/total_chunks`，status 返回 `chunk_size`
- 🔢 **批量连号** — 多文件时服务端分配连号取件码（独立限流 3 次/分）
- 🖼️ **图片缩略图** — 浏览器端生成 webp（≤128KB），取件页预览；每文件一次、删除/过期级联；不超过 60KB 时后台发送，不阻塞上传后的跳转
- 📝 **文本分享** — 粘贴文本即得取件码；正文随 `/r/:code` 首屏一次请求内返回，`/api/text/:code` 供程序调用
- 📥 **取件与下载** — 四格取件码填满自动提交；达上限后标题遮蔽 `***`；限下载次数文件走单请求并严格按请求原子计数（禁止用 Range 偏移绕过）；不限次数文件才启用并行 Range（总并发=慢网 2/移动 4/桌面 4；移动端超过 4MB 即启用、每段 2MB），并行续传/重试/回退带 `cont=1` 不重复计数，一次点击只计一次
- 🔐 **管理面板** — 列表/筛选/排序/删除/清理；统计已用与上限；系统设置页；密码 Secret 与 D1 哈希任一匹配均可登录，改密写入 D1 后立即生效，Secret 仍可作恢复通道
- ⚙️ **系统设置（存 D1）** — 单文件上限、默认有效期、全站总配额、自定义壁纸、游客上传、Turnstile；保存即生效，部署不覆盖
- 🚧 **配额与限流** — 全站存储配额（507）、上传 10 次/分、登录 5 次/分、失败查询 5 次/分
- ⏰ **自动过期** — 到期清理 R2（含缩略图）+ D1 + 取件码；Cron 每 30 分钟
- 🎨 **zinc 版式** — 中性配色 + 随机图背景（t.alcy.cc），深色模式；样式随页面内联减少首屏阻塞
- 🔌 **开放 API** — 兼容 FileCodeBox v2.1.0，免登录游客上传（可关闭）

## 🛡️ 安全特性

经过多轮代码审查加固，具备以下安全能力：

- **XSS 防护** — 所有用户输入经 `escapeHtml()` 转义
- **密码安全** — PBKDF2 10 万次迭代哈希 + 常数时间比较（防时序攻击）
- **登录限流** — 60 秒窗口内最多 5 次尝试（按客户端 IP）
- **取件码安全** — CSPRNG 生成 + 防碰撞检测 + 删除/过期后释放复用
- **SQL 注入防护** — 全部使用参数化查询
- **CSP 安全头** — 限制资源加载来源，降低 XSS 影响面
- **文件删除顺序** — R2 先删、DB 兜底（try/finally），避免孤儿文件

## 📦 部署方式

### 方式一：Wrangler CLI 部署（推荐本地开发）

#### 1. 准备工作

- [Cloudflare 账号](https://dash.cloudflare.com/sign-up)
- [Node.js 18+](https://nodejs.org/)

#### 2. 安装 Wrangler 并登录

```bash
npm install -g wrangler
wrangler login
```

#### 3. 克隆项目 & 安装依赖

```bash
git clone https://github.com/jeio258/cloudflare-FileBox.git
cd cloudflare-FileBox
npm install
```

#### 4. 创建云资源

```bash
# 创建 R2 存储桶
wrangler r2 bucket create filecodebox

# 创建 D1 数据库
wrangler d1 create filecodebox-db
# 返回类似: database_id = "def456..."  ← 记下来
```

#### 5. 配置 wrangler.jsonc

将上一步获得的 D1 ID 填入 `wrangler.jsonc`：

```jsonc
{
  "r2_buckets": [
    { "binding": "FILE_STORE", "bucket_name": "filecodebox" }
  ],
  "d1_databases": [
    { "binding": "DB", "database_name": "filecodebox-db", "database_id": "你的D1_ID" }
  ]
}
```

> 无需配置 `vars`：单文件上限、默认有效期、全站配额、游客上传、自定义壁纸、Turnstile 开关都在
> **后台 → 系统设置** 里调整（存 D1，保存即生效，部署不会覆盖）。运行配置只从 D1 读取；
> 环境变量只提供 Secret 与绑定：`ADMIN_PASSWORD`、`TURNSTILE_SITE_KEY`、`TURNSTILE_SECRET`、`ORPHAN_SESSION_GRACE_MS`（以及 `DB`、`FILE_STORE` 绑定）。

#### 6. 设置管理员密码（Secret，不写入配置）

```bash
wrangler secret put ADMIN_PASSWORD
# 输入你的管理员密码
```

> 首次登录需配置 `ADMIN_PASSWORD` Secret；登录后可通过受保护的 `POST /api/admin/password` 改密并写入 D1。登录校验 Secret 与 D1 哈希任一匹配即可，改密立即生效，Secret 保留作恢复通道。

#### 7. 部署

```bash
npm run deploy
```

表结构初始化：请求级惰性 `ensureSchema`（按 `SCHEMA_VERSION=7` 检查，版本一致时跳过建表），Cron / Pages 维护入口也会在版本不一致时执行幂等 `initDB`，首次部署后无需手动建表；也可用管理员身份访问 `/api/init`。
部署后访问 `/api/status` 确认生效配置与 `adminPasswordConfigured`。

---

### 方式二：Cloudflare Pages 部署

#### 1. 前置条件

- Cloudflare 账号
- Node.js 18+
- 已创建 D1 数据库与 R2 存储桶（可沿用 Workers 那套，也可新建）

#### 2. 安装并构建

```bash
npm install
npm run build:pages
```

构建产物：

```
dist-pages/
├── _worker.js     # 服务端代码（TypeScript 已打包）
└── _routes.json   # 路由清单
```

#### 3. 创建 Pages 项目

命令行：

```bash
npx wrangler pages project create cloudflare-filebox --production-branch master
```

或控制台：**Workers & Pages → 创建 → Pages → 连接到 Git**，填：

| 构建设置 | 值 |
|---|---|
| 构建命令 | `npm run build:pages` |
| 构建输出目录 | `dist-pages` |

#### 4. 绑定资源

Pages 项目 → **Settings → Bindings**，添加：

| Binding | 类型 | 值 |
|---|---|---|
| `DB` | D1 | `filecodebox-db` |
| `FILE_STORE` | R2 | `filecodebox` |
| `ADMIN_PASSWORD` | Secret | 你的管理员密码 |
| `TURNSTILE_SITE_KEY` | 变量/Secret（可选） | Turnstile 站点键 |
| `TURNSTILE_SECRET` | Secret（可选） | Turnstile 密钥 |
| `ORPHAN_SESSION_GRACE_MS` | 变量（可选） | 孤儿分片会话宽限期（毫秒，默认 21600000） |

> 绑定名必须是 `DB`、`FILE_STORE`、`ADMIN_PASSWORD`（Turnstile 需同时配置 `TURNSTILE_SITE_KEY` 与 `TURNSTILE_SECRET`，并在后台开启开关后生效；未配置时自动放行），不能改名。

#### 5. 部署

```bash
npm run deploy:pages
```

#### 6. 验证

```bash
curl https://<你的项目>.pages.dev/api/status
```

返回 `{"ok":true,"adminPasswordConfigured":true,...}` 即部署成功。

首次请求会惰性建表，Pages 维护入口也会按版本检查初始化，无需手动初始化。
定时清理（过期文件、孤儿对象、限流键、超时分片、孤儿分片会话 `session:` 登记对象、孤立 `fc_chunk_parts`、过期无主占用码）已内置在 Pages 入口中，不需要额外部署定时任务。

#### 7. 自定义域名

Pages 项目 → **Custom domains** → 添加域名（DNS 需托管在 Cloudflare）。

---

### 常见问题

#### Build token 过期

```
Failed: The build token selected for this build has been deleted or rolled
```

在 Cloudflare Dashboard → **Workers & Pages** → 你的项目 → **Settings** → **Builds** → 重新生成 Build token 并重试部署。

#### 绑定自定义域名

Pages 项目 → **Custom domains** → 添加你的域名（需 DNS 已托管在 Cloudflare）。

---

## 🔌 API 接口

项目提供两套 API：**Web UI 接口**（页面交互）和 **FileCodeBox 兼容 API**（程序调用）。

### FileCodeBox 兼容 API（v2.1.0）

兼容 [FileCodeBox API v2.1.0](https://fcb-docs.aiuo.net/api/)，挂载在 `/api`（示例路径均带 `/api` 前缀）。成功响应 `{ code, msg, detail }`；失败响应 `{ code, msg }`（不含 `detail`），HTTP 状态码与 `code` 一致。

#### 分享接口（默认免登录，可配置关闭）

```bash
# 上传文件
curl -X POST "https://你的域名/api/share/file/?expire_value=1&expire_style=day" \
  -H "X-Filename: example.txt" \
  --data-binary @example.txt

# 分享文本（表单）
curl -X POST "https://你的域名/api/share/text/" \
  -F "text=要分享的内容" -F "expire_value=1" -F "expire_style=day"

# 获取文件信息
curl "https://你的域名/api/share/select/?code=1234"

# 下载文件
curl "https://你的域名/api/share/download?code=1234"
```

**expire_style** 支持：`day` / `hour` / `minute` / `count`（限下载次数）/ `forever`

配置字段（`/api/admin/config/get` 与 `/api/admin/config/update` 读写一致）：`openUpload`（`"1"`/`"0"`）、`maxFileSize`（字节字符串）、`defaultExpireDays`（天数字符串）、`maxTotalStorage`（字节字符串，`"0"` 不限制）、`turnstileEnabled`（`"1"`/`"0"`，需同时配置 Turnstile 两个键且后台开关开启后生效，未配置时自动放行）、`wallpaperUrl`（壁纸 URL，空串恢复默认随机图，非 http/https 或超长会被忽略）。

#### 管理接口（需 Bearer token）

```bash
# 登录获取 token（兼容 API JSON 登录；Web 表单登录为 POST /admin/login）
curl -X POST "https://你的域名/api/admin/login" \
  -H "Content-Type: application/json" \
  -d '{"password":"你的密码"}'
# 成功返回 { code: 200, msg: "success", detail: { token: "xxx", token_type: "Bearer" } }
# 失败返回 { code: <status>, msg: "错误信息" }（不含 detail）

# 仪表盘
curl "https://你的域名/api/admin/dashboard" \
  -H "Authorization: Bearer <token>"

# 文件列表（分页 + 关键词搜索）
curl "https://你的域名/api/admin/file/list?page=1&size=10&keyword=xxx" \
  -H "Authorization: Bearer <token>"

# 删除文件
curl -X DELETE "https://你的域名/api/admin/file/delete?id=123" \
  -H "Authorization: Bearer <token>"

# 获取配置
curl "https://你的域名/api/admin/config/get" \
  -H "Authorization: Bearer <token>"

# 更新配置（PATCH）
curl -X PATCH "https://你的域名/api/admin/config/update" \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"openUpload":"1","maxFileSize":"314572800","defaultExpireDays":"7","maxTotalStorage":"1073741824","turnstileEnabled":"0","wallpaperUrl":"https://example.com/bg.jpg"}'

# 修改管理员密码（需管理员会话/Bearer token 与当前密码）
curl -X POST "https://你的域名/api/admin/password" \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"current_password":"当前密码","new_password":"新密码"}'
```

---

### Web UI 接口（页面交互）

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/` | 首页（上传 + 取件）|
| GET | `/r/:code` | 取件页（文件详情/文本查看）|
| GET | `/api/status` | 运行状态（公开：生效配置 + 密码是否就绪）|
| POST | `/api/upload` | 文件上传（XHR，返回 JSON `{code, filename, size}`）|
| POST | `/api/upload/text` | 文本上传（表单，成功后 303 重定向到 `/r/:code`，PRG）|
| POST | `/api/upload/chunk/init` | 分片上传初始化（JSON）|
| PUT | `/api/upload/chunk/:upload_id/:index` | 上传单个分片（原始字节）|
| GET | `/api/upload/chunk/status/:upload_id` | 已上传分片与 `chunk_size`（断点续传）|
| POST | `/api/upload/chunk/complete/:upload_id` | 合并分片并返回取件码（并发 complete 互斥，后到返回 409）|
| POST | `/api/upload/chunk/abort/:upload_id` | 取消并释放取件码 |
| GET | `/api/text/:code` | 获取文本内容 |
| GET | `/api/download/:code` | 下载文件（带 Content-Disposition）|
| GET | `/api/info/:code` | 文件信息（JSON）|
| GET | `/admin` | 管理面板（受保护）|
| POST | `/admin/login` | 浏览器登录（表单，303 PRG 重定向）|
| GET/POST | `/admin/logout` | 登出并清除会话（303 回首页）|
| POST | `/admin/delete/:id` | 删除文件（表单）|
| POST | `/admin/cleanup` | 手动清理过期文件 |
| GET | `/api/init` | 初始化数据库表（需管理员）|

> **注意**：`POST /admin/login` 是 Web 表单登录（303 PRG 重定向），程序调用的 JSON 登录走 `POST /api/admin/login`（返回 Bearer token）；两者共享同一密码与限流。

---

## 🧑‍💻 使用

| 页面 | 路径 | 说明 |
|------|------|------|
| 首页 | `/` | 上传文件 + 文本分享 + 取件码输入 |
| 取件 | `/r/1234` | 文件详情 / 文本查看 + 下载 |
| 管理 | `/admin` | 管理员登录 |

### Cron 定时清理

项目已内置 `scheduled` handler，在 wrangler.jsonc 的 `triggers.crons` 中配置：

```jsonc
"triggers": { "crons": ["*/30 * * * *"] }
```

维护项包括：过期文件（先删 R2 再删 D1/释放码，避免码复用误删新对象）、孤儿 R2 对象（含 `has_thumb` 状态核对的缩略图）、限流键、超时分片任务（D1 事务内收尾分片/无主码）、孤儿分片会话（R2 `session:` 登记对象，瞬态失败保留登记重试）、孤立分片记录（`fc_chunk_parts`）与过期无主占用码（`fc_used_codes`）清理。

## ⚙️ 环境变量

| 变量 | 默认值 | 说明 |
|------|--------|------|
| `ADMIN_PASSWORD` | - | 管理员密码（**Secret**，`wrangler secret put` 设置）；首次登录必须先配置 |
| `TURNSTILE_SITE_KEY` | - | Turnstile 站点键（前端渲染）；需与 `TURNSTILE_SECRET` 同时配置，并在后台开关开启后生效；未配置时自动放行 |
| `TURNSTILE_SECRET` | - | Turnstile 密钥（服务端校验）；与 `TURNSTILE_SITE_KEY` 成对配置 |
| `ORPHAN_SESSION_GRACE_MS` | `21600000`（6 小时） | 孤儿分片会话（R2 `session:` 登记对象）宽限期（毫秒） |

> Turnstile 需同时配置 `TURNSTILE_SITE_KEY` 与 `TURNSTILE_SECRET`，并在后台开启 Turnstile 开关后生效；未配置时自动放行，不影响上传。

### 配置优先级（重要）

```
D1 fc_settings（后台可改，部署不丢）  >  代码内置默认
```

- 运行配置（单文件上限 / 默认有效期 / 全站配额 / 自定义壁纸 / 游客开关 / Turnstile 开关）只从 D1 `fc_settings` 读取；仅 Secret 与绑定来自环境。
- `wrangler deploy` **会以 `wrangler.jsonc` 为唯一来源覆盖普通变量**，控制台手动添加的明文变量会被清除；只有 `wrangler secret put` 的 Secret 不受影响。
- 因此：`ADMIN_PASSWORD` 用 Secret；单文件上限 / 默认有效期 / 全站配额 / 自定义壁纸 / 游客开关 / Turnstile 全部在 **后台 → 系统设置** 修改（存 D1），部署不会回退。
- 密码流程：首次登录需配置 `ADMIN_PASSWORD` Secret；登录后可在后台或通过受保护的 `POST /api/admin/password` 改密并写入 D1（`admin_password_hash`）。登录校验 Secret 与 D1 哈希**任一匹配**即可，改密立即生效，Secret 保留作恢复通道（未配置任何密码时改密接口需已登录管理员会话）。
- 管理会话：Cookie 与 Bearer token 统一为 24 小时过期（状态存 D1 `fc_state.admin_token`），登出/改密立即失效。
- 部署后访问 `GET /api/status` 可立即确认 `adminPasswordConfigured` 与生效配置。

## 📁 项目结构

```
cloudflare-FileBox/
├── src/
│   ├── index.ts               # 入口：中间件、惰性建表、路由装配、Cron
│   ├── types.ts               # 领域模型 / DB 行 / Env
│   ├── utils.ts               # 常量、错误类型、限流策略表、文案表、纯函数
│   ├── db.ts                  # D1 数据层（行 ↔ 领域模型、事务化回收/计数/锁）
│   ├── storage.ts             # R2 存储层（multipart、分片 etag、会话登记）
│   ├── config.ts              # 运行配置（D1 设置 > 内置默认）
│   ├── expire.ts              # 过期策略（字段别名与换算唯一处）
│   ├── rate.ts                # 限流门面（桶名/上限/文案查表）
│   ├── auth.ts                # 认证：Secret/D1 双哈希、会话、上传门控
│   ├── turnstile.ts           # 可选人机校验
│   ├── body.ts                # 请求体长度预检与带上限流式读取
│   ├── files.ts               # 读取域：取件解析/下载响应/删除/缩略图/孤儿清理
│   ├── upload.ts              # 写入域：普通/文本/分片上传与超时回收
│   ├── maintenance.ts         # Cron 编排（唯一维护入口）
│   ├── dataplane.ts           # 入口传输数据面（下载/普通上传/分片 PUT 直通）
│   ├── cache.ts               # 边缘缓存清理与请求级缓存
│   ├── respond.ts             # 响应层：json/html/compat 三种出口 + 参数提取
│   ├── qr.ts                  # 二维码
│   ├── routes/
│   │   ├── static.ts          # 静态资源（构建压缩后的 home.js）
│   │   ├── pages.ts           # 页面（首页 / 取件落地 / 取件页）
│   │   ├── api.ts             # 业务 API（上传 / 读取 / 批量码 / 缩略图）
│   │   ├── admin.ts           # 管理面板 / 设置 / 自检
│   │   └── compat.ts          # FileCodeBox v2.1.0 兼容 API（挂载 /api）
│   └── templates/
│       ├── layout.ts          # HTML 布局
│       ├── style.ts           # zinc 设计系统 CSS（随机图背景）
│       ├── pages.ts           # 页面模板
│       ├── home-script.ts     # 首页上传/取件脚本（源码）
│       ├── home-script.min.ts # 首页脚本压缩产物（npm run build:client 生成）
│       ├── transfer.ts        # 传输进度/速度脚本片段
│       └── hash.ts            # 前端哈希/校验脚本
├── entries/
│   └── pages.ts               # Pages 入口
├── scripts/
│   ├── preflight.mjs          # 部署前检查（Secret 是否仍在）
│   ├── smoke.mjs              # 部署后冒烟（打真实域名，7 项）
│   ├── browser-test.mjs       # 无头浏览器端到端测试
│   ├── build-client.mjs       # 首页脚本压缩构建脚本
│   └── build-pages.mjs        # Pages 构建脚本
├── wrangler.jsonc
├── tsconfig.json
└── package.json
```

## 🏗️ 架构设计

- **分层单向依赖**：`utils` → `db`/`storage` → `config`/`expire` → `files`/`upload` → `auth` → `respond` → `routes/*` → `index`。路由只做参数与响应转换，业务逻辑单一实现
- **命名边界**：数据库行为 snake_case（仅 `db.ts` 内），对外一律 camelCase 领域模型；线缆字段维持既有契约
- **配置单一来源**：上限/有效期/配额/开关只存 D1 设置（后台可改），代码内置默认值兜底
- **上传实现**：上传入口数据面直出并立即开始读请求体，与配置/限流/校验/取码并行；缺/非法 `Content-Length` 返回 411，空体返回 422；`<= 8MiB` 单请求在内存缓冲后写 R2，更大的单请求流式直写 R2。文本表单已知 `Content-Length` 时直接交原生 `request.formData()` 解析，仅未知长度走 `src/body.ts` 限长读取；文件与文本的 R2 put 均与 D1 insert 并行落库，R2 返回大小与声明不一致或任一侧失败时整体回滚。JSON/缩略图/分片请求体同样带上限保护。前端对 `> 8MiB` 文件走 R2 原生 multipart 分片（分片阈值与片大小均为 8MiB = 8 * 1024 * 1024 字节，etag 存 D1）
- **响应与错误**：`respond.ts` 统一 json/html/compat 三种出口与响应头策略（Hono 中间件/onError/数据面共用 `applyResponseHeaders`/`withResponseHeaders`）；业务错误 `HttpError`，未知异常掩码并记录；数据面绕过框架但仍补齐基线安全头、`Vary: Origin` 与 API `no-store`
- **下载实现**：`/api/download/:code` 从入口数据面直出（不经 Hono 路由与全局中间件），无 Range 请求的 R2 读取与取件码查询并行，R2 流式返回 `ETag` / `Range` / `If-Range` 与 206；并行 Range 分段下载仅对 `> 8MiB 且 <= 128MiB` 且**不限次数（`max_downloads < 0`）** 的文件启用，桌面端 `<= 8MiB`、移动端 `<= 4MiB`、`> 128MiB`（移动端 48MB）或限次文件走原生单流。计数由 `countModeOf` 判定：限次文件每个数据请求原子 +1（忽略 `cont`）；不限次文件一次逻辑下载计一次，续传/重试/回退带 `cont=1` 跳过计数，Range 偏移 > 0 的外部续传仅在从未计过时原子补计一次；HEAD 不计数但上限已满返回 403。Range 越界返回 416，If-Range 探测与 HEAD 未消费流会取消。首段响应头未返回前失败自动回退原生下载并 abort 在飞段，响应头返回后仅提示手动重试
- **传输策略**：上传/下载共用 `TRANSFER_JS`（格式化/速率/网络档位/重试/节流）。分片上传并发按 慢网或省流=1、移动 2→4、桌面 3→4（按每片实测速度自动调整）；上传尝试次数为 慢网5、移动4、桌面3，失败时等待网络恢复在线并带 jitter 退避重试；上传进度 DOM 刷新节流为 200ms。下载并发按 2G/3G=2、移动=3、桌面=4（总并发=首段+并发工作池），单片/分段重试最多 3 次，`saveData` 走原生单流；传输 45 秒无进展自动中断重试，控制请求 30 秒超时。
- **页面资源**：页面内联底色避免样式到达前闪白屏；样式表由 `/static/style.css?v=<内容哈希>` 提供，浏览器 immutable 长缓存，内容变更自动换 URL；首页脚本源码在 `templates/home-script.ts`，由 `npm run build:client`（esbuild）压缩生成 `home-script.min.ts`；`dev`/`deploy`/`build:pages` 已自动前置该步骤，内容哈希变更自动换 `?v=` URL 并 immutable 缓存
- **测试**：`npm run smoke <域名>` 打真实地址 7 项，瞬时网络/网关错误自动重试（GET/HEAD 3 次、写请求 2 次），三类上传均使用 5 分钟短有效期；`scripts/browser-test.mjs` 端到端（幂等导航失败重试）
- **取件码复用机制**：`fc_used_codes.expires_at` 预约 TTL（批量预占 30 分钟、单上传/adopt 6 小时；schema v7）；`claimCode` 原子排斥 `fc_files`/`fc_chunk_uploads` 同码并可回收过期无主预约；删除文件/过期清理先删 R2 再事务删 D1+释放码，分片回收在 D1 事务内收尾码，避免码复用竞态；作业幂等。
- **下载计数**：`countModeOf` 单一判定；限次文件 `incrementDownload` 原子更新、每数据请求一次；不限次文件一次逻辑下载仅计一次（`cont=1` 跳过续传/重试/回退），HEAD 不计数。文本取件页与 `/api/text/:code` 复用同一计数判定
- **过期清理**：Cron 每 30 分钟清理过期文件、孤儿 R2 对象（含缩略图）、限流键、超时分片任务、孤儿分片会话（R2 `session:` 登记对象）、孤立分片记录 `fc_chunk_parts` 与过期无主占用码（`fc_used_codes`，仅 `expires_at` 到期且不在文件/在途分片任务中的码才删除）；Pages 入口内置同一维护逻辑（请求触发 + D1 抢锁）

## 🔧 技术栈

- **框架**: [Hono](https://hono.dev/)
- **数据库**: Cloudflare D1 (SQLite)
- **存储**: Cloudflare R2
- **运行时**: Cloudflare Workers / Cloudflare Pages
- **语言**: TypeScript（严格模式）

## 📄 许可

MIT License
