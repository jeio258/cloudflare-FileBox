# 更新日志

## 2.6.4

- 对齐 EdgeOne Makers Git 自动部署：控制台构建命令使用 `npm run build:edgeone`，输出目录 `public`（含 `robots.txt`），Node.js `22.11.0`；`cloud-functions/` 入库使平台在构建前识别 Node 函数构建器，由云函数接管首页、API 与取件页路由。
- EdgeOne 与 Cloudflare Pages 统一提供 `/robots.txt`（带边缘缓存）。

## 2.6.3

- 减少 D1 跨区往返：`POST /api/uploads/plan` 将配额读取、限流计数、取件码占用判断、过期清理与会话写入合并为单次 D1 batch（原 4 次串行操作）。
- 文本取件页将文件/配置读取与查看次数自增合并为单次 D1 batch，同时保持预取与 HEAD 不计数。
- 文本落库将过期清理与插入合并为单次 D1 batch。
- 云端站点与 EdgeOne 站点共用同一套实现并同步部署。

## 2.6.2

- 移除应用内手动 gzip 压缩（与 Cloudflare 边缘缓存的编码协商冲突，导致缓存命中时响应体为压缩字节被当作文本渲染）。
- EdgeOne 未命中响应不压缩属于平台行为（平台在缓存命中时自动返回 br），移除后不影响该行为；Cloudflare 由边缘自动压缩。

## 2.6.1

- 首页边缘缓存由 `s-maxage=30` 提升到 `max-age=300`、`stale-while-revalidate=600`，提高边缘命中率。
- 非文本取件页改为可边缘缓存：`public, max-age=0, s-maxage=30, stale-while-revalidate=60`（文本取件页保持不缓存以保证查看计数准确）。
- HTML 响应在回源未命中时启用 gzip 压缩（带 `Vary: Accept-Encoding`），缩小首包体积。
- 实例内运行配置缓存由 5 秒延长到 60 秒，减少回源时 D1 查询次数。
- 二维码编码模块改为按需动态加载，降低函数冷启动初始化开销。

## 2.6.0

- 恢复双平台部署支持：同一套代码同时适配 Cloudflare Workers / Pages 与 EdgeOne Makers。
- 新增 D1 绑定适配层（`src/d1-binding.ts`），Cloudflare 直接使用 D1 绑定，EdgeOne 继续通过 HTTP 接口访问 D1。
- 恢复 Cloudflare R2 绑定回退：未配置 S3 兼容存储时，使用 R2 绑定分片直传（`PUT /api/uploads/:id/parts/:index`）与签名会话流式下载（`GET /api/stream/:code`），配置 S3 时仍走预签名直传与 302 直链。
- 恢复 Cloudflare Cache API 边缘缓存（支持时使用，不支持时退化为 `Cache-Control` 响应头）与 `waitUntil` 后台任务。
- 新增 Cloudflare Workers 入口（`entries/workers.ts`，含 30 分钟 Cron 清理）、Pages 入口（`entries/pages.ts`，请求触发清理）、`wrangler.jsonc`、`scripts/build-pages.mjs`、`scripts/preflight.mjs` 及对应 npm 脚本。
- 保留 2.5.1 全部修复与 EdgeOne 部署能力。

## 2.5.1

- 修复 S3 删除对象时未正确计算/携带 MD5 校验导致删除失败的问题。
- 配置读取失败改为 fail-closed，避免异常配置下放行请求。
- 维护任务改为可靠执行，确保定时与触发清理生效。
- 客户端 IP 仅采信可信来源，避免伪造 IP 绕过限流。
- 预取与 HEAD 请求不再消耗文本下载/访问次数。
- 缩略图上传纳入上传策略校验。
- 上游请求增加超时控制，避免长时间挂起。
- 移除无效的 CORS 中间件。
- 补全 CSP 响应头策略。
- 合并 D1 往返查询，减少数据库请求次数。
- 对 LIKE 查询输入进行转义。
- 调整移动端输入框与点击热区。
- 修复缩略图生成与写入竞态。
- 移除未使用的 devDependency `playwright`，开启 TypeScript `noUnusedLocals` / `noUnusedParameters` 检查。

## 2.5.0

- 契约级重构：统一配置、类型、请求体解析与存储接口，删除 `src/storage.ts`、`src/cache.ts`、`src/jwt.ts` 及所有不再使用的工具函数与消息常量。
- 存储层收敛为单一 S3 客户端 `src/s3.ts`：上传全部预签名直传，下载与缩略图统一 302 预签名直链；移除未配置存储时的分支与重复适配接口。
- 上传完成严格校验分片：分片号必须在 `1..totalParts` 内、不重复且完整覆盖；移除旧的非预签名分片分支与相关前端代码。
- 管理员认证只读取 `ADMIN_PASSWORD` 环境变量，移除 D1 密码哈希读取路径与未使用配置键。
- 修复：下载先完成预签名再计数；缩略图并发写入不再误删已成功对象；维护任务在文件记录所属存储与当前配置不一致时仍能清理记录；维护触发优先使用运行时 `waitUntil`。
- 接口约定收敛：上传/文本有效期字段统一为 `expire_style`、`expire_value`、`max_downloads`；错误响应按 JSON（`/api/*`）与 HTML（`/api/download`、`/api/text`）两类路径统一处理；移除 `/api/health?rate=1`。
- 文案与结构与文档同步更新，版本号更新为 2.5.0。

## 2.4.0

- 部署平台迁移至 EdgeOne Makers：入口为 Node.js 20 云函数 `onRequest`，构建产出 `cloud-functions/index.js` 与 `cloud-functions/[[default]].js`，附带 `edgeone.json`。
- 数据层改为通过 HTTPS 访问 Cloudflare D1（`/query`、`/query/batch`），新增 `src/d1-http.ts`；移除 D1 绑定与 R2 绑定后备路径。
- 存储层只保留 S3 兼容客户端：上传全部走预签名直传（单文件或 8MiB 分片），下载与缩略图统一 302 到预签名直链；删除 Worker 侧分片上传接口、`/api/stream` 会话 Cookie 与 `download_tokens` 相关会话逻辑、`upload_parts` 相关读写。
- 缓存层改为输出 `Cache-Control` 头，移除 Cloudflare Cache API 依赖；请求体读取改用 `arrayBuffer()` 并校验长度上限。
- 删除 `wrangler.jsonc`、Cloudflare Pages 入口与构建脚本、`src/jwt.ts` 及未使用的工具函数。
- 阿里云 OSS Bucket `fileboxs` 的 CORS 新增 EdgeOne 站点来源。

## 2.3.0

- 下载会话改为 HMAC-SHA256 签名的短期 JWT Cookie：`/api/download/:code` 计数一次后签发会话，`/api/stream/:code` 与 Range 重试复用会话不再重复计数；删除 `download_tokens` 表与相关读写。
- 上传完成改为原子提交：文件记录插入以会话存在为条件，与删除分片、删除会话放在同一 batch；会话已被取消或清理时不会写入文件记录。
- 过期上传清理改为先原子认领会话（`DELETE ... RETURNING`）再中止分片，取消上传同样先认领，避免清理与完成上传互相竞争。
- 借鉴开源项目 workHMZ/r2filebox 的上传与下载内核设计（签名下载会话、原子完成、清理认领），后端其余部分与 WebUI 保持本项目原有结构。

## 2.2.4

- 前端展示恢复为 1.2.0 的效果：卡片淡入上移 420ms、玻璃模糊（含小屏 12px）、页面背景色渐变、圆角与间距、移动端断点与取件码格样式。
- 移除上传进度条、上传状态文字、已上传字节/总量与速率显示；上传仅保留按钮文字「上传中…」与完成后的跳转/批量链接。
- 移除导航顶部进度条、页面淡入淡出与切页淡出效果，以及 `content-visibility`、`touch-action` 等移动端覆盖样式。
- 恢复文本取件页「复制全文」脚本。

## 2.2.3

- 页面缓存：`/r` 与 `/r/:code`（非文本）改为浏览器私有缓存，重复打开不再回源；后台页与设置页允许 5 秒私有缓存，写操作后重定向带时间戳强制刷新。
- 链接预取：使用 Speculation Rules 对站内链接预取（排除 `/api/*`、退出、删除、清理），并为不支持该 API 的浏览器提供 hover 预取回退。
- 取件页查询合并：文件记录与运行配置合并为一次 D1 batch，减少一次往返。
- 修复内联预取脚本中的正则转义导致的语法错误。

## 2.2.2

- 后台页与设置页改为 D1 单次 batch 批量查询：配置、会话、文件列表、总数与已用空间合并为一次往返，切换后台不再串行等待多次查询。
- 页面切换即时反馈：点击站内链接或提交表单时顶部显示进度条，当前页淡出，新页面到达后淡入。
- 恢复轻量入场动画：卡片淡入上移并带轻微延迟；`prefers-reduced-motion` 下自动关闭。

## 2.2.1

- 移动端首屏：样式改为构建期压缩后内联，首页 HTML 减少约 3.6KB；首页脚本在 `<head>` 中预加载并提升优先级。
- 移动端渲染：第二张卡片启用 `content-visibility: auto` 延迟渲染；按钮与输入控件加 `touch-action: manipulation`，去除点击高亮与文字缩放。
- 构建：`build:client` 同时生成压缩样式 `src/templates/style.min.ts`。

## 2.2.0

- 统一对象存储配置为一套 `S3_*` 变量：`S3_ENDPOINT`、`S3_BUCKET`、`S3_REGION`、`S3_ACCESS_KEY_ID`、`S3_ACCESS_KEY_SECRET`，OSS 与 R2 共用同一套 S3 客户端。
- 按端点自动识别后端：`*.r2.cloudflarestorage.com` 视为 R2，其余视为 OSS；`S3_REGION` 为 `auto` 时按 R2 签名，否则按 `oss-<region>` 签名。
- 删除 `OSS_*`、`R2_*`、`STORAGE_BACKEND` 变量与 `src/oss.ts`，签名与客户端分别收敛到 `src/sigv4.ts`、`src/s3.ts`。
- 未配置 `S3_*` 时自动回退 R2 绑定分片上传与 Worker 流式下载。

## 2.1.0

- R2 支持 S3 预签名直传与直链下载：单文件 PUT 直传、8MiB 分片 PUT 直传、下载 302 到带附件文件名的预签名直链，不再经 Worker 转发字节。
- 新增 `R2_ACCESS_KEY_ID`、`R2_SECRET_ACCESS_KEY`（可选 `R2_ENDPOINT`）；未配置时 R2 自动回退 Worker 分片上传与 token 流式下载。
- R2 分片上传在 Worker 回退路径下改为流式转发，不再整片缓冲。
- OSS 与 R2 共用 `src/sigv4.ts` 签名实现；CSP 自动放行 R2 S3 端点。

## 2.0.2

- 移动端页面加载：样式改为内联进 HTML，不再有阻塞渲染的外部 CSS 请求；外部图标从 50KB 降为 3.6KB；移动端/省流/慢网不加载默认随机壁纸（省约 260KB），自定义壁纸不受影响。
- 移动端上传：并发通道按网络环境自适应（慢网 1 / 移动端 2 / 桌面 3，按实测速度在 1–4 间增减）；单请求增加 30 秒停滞检测，停滞自动中断并重试，总超时放宽到 300 秒；移动端失败重试次数提高到 4 次。
- 移动端下载：R2 下载 token 有效期从 15 分钟延长到 6 小时，断点续传与重试不易失效。

## 2.0.1

- 页面加载：首页恢复边缘缓存（`public, max-age=30, s-maxage=30, stale-while-revalidate=300`），不再每次请求回源读 D1。
- 静态资源：`/static/style.css` 与 `/static/home.js` 按内容哈希外链，长期不可变缓存；HTML 只内联首屏底色等关键样式。
- 取件码分配脚本保持内联，首页与取件页立即生效；上传交互脚本改为延迟加载的外部哈希资源。
- 建表检查：首次成功后写入边缘标记，后续冷实例不再重复跑建表语句。
- `/r/:code` 并行读取配置与文件记录。
- 新增 `STORAGE_BACKEND` 环境变量（`r2` / `oss`），可不删 OSS 密钥直接指定新上传后端；不填时配齐 OSS 用 OSS，否则 R2。

## 2.0.0

- 后端整体重构：删除旧数据面、旧路由、兼容接口、存储自动选择与测速、旧分片与会话实现。
- 新存储层：OSS 配齐时固定使用 OSS，未配置时使用 R2；文件数据面不再经过 Worker 回源。
- 新上传链路：上传会话 + OSS 预签名单文件/分片直传，大文件直接返回全部分片 URL；R2 使用 Worker 分片接口。
- 新下载链路：`/api/download/:code` 原子计数一次；OSS 直接 302 到带附件文件名的 OSS 直链，R2 302 到短期 token 流并按 Range 续传，不重复计数。
- 页面下载统一为浏览器原生下载，移除网页内下载、Blob 保存、移动端分段下载与下载进度。
- 新 D1 表结构：`files`、`uploads`、`upload_parts`、`download_tokens`、`settings`、`rate_limits`。
- 文本内容存入 D1，取件页首屏直接渲染；缩略图保存到当前主存储。
- 保留现有 Web UI 页面与功能：首页、取件页、文本展示、管理后台、系统设置、取件码、有效期、限次、限流、Turnstile、二维码。

## 1.4.2

- 存储选择：OSS 可用且未失败时优先走 OSS 直传/直链，不再被 R2 的测速指标压过；OSS 失败后冷却 30 秒再重试。
- 移动端上传：初始并发提升为 3 路，分片加速阈值下调到 900KB/s，掉速缩减阈值下调到 200KB/s，避免低带宽手机被锁在单路。
- 移动端下载：R2 文件使用分段 Range 下载，1MiB 分片、3 路并发、单段 30 秒超时、最多 4 次重试，完成后按原文件名保存；OSS 文件和限次文件继续走直链/原生下载。
- 下载响应：R2 与 OSS 的 Content-Disposition 同时提供 ASCII 回退文件名与 UTF-8 文件名。

## 1.4.1

- 页面首屏：样式与首页脚本改为内联，移除外链样式和延迟脚本，移动端不再等待资源加载；移除卡片透明度动画与小屏背景模糊，消除白屏与跳转卡顿。
- 取件码输入：初始化脚本内联立即生效，整段粘贴和多字符输入会按格分配，不再堆在同一个格子里。
- OSS 下载：非 Range 下载在 302 前仅用 HEAD 校验对象，不再由 Worker 先完整拉取；预签名直链附带附件 Content-Disposition 与原始文件名。
- 上传：移除上传路径中的同步存储探测，不再因探测阻塞首包；缩略图改为后台 keepalive 上传，不阻塞页面跳转。
- 移除 `/static/style.css` 与 `/static/home.js` 静态路由，页面资源随 HTML 一并下发。

## 1.4.0

- 下载改为直接跳转下载链路、由浏览器原生下载，移除页面内并行分段与二次 Blob 保存。
- 取件码输入框支持整段粘贴（粘贴到任意格自动分配到各格，移动端输入回退同样生效），支持自定义取件码部分粘贴。
- 新增阿里云 OSS S3 兼容存储后端：`OSS_BUCKET`、`OSS_REGION`、`OSS_ACCESS_KEY_ID`、`OSS_ACCESS_KEY_SECRET` 四项齐备时与 R2 同时启用，默认端点 `https://<bucket>.oss-<region>.aliyuncs.com`，可选 `OSS_ENDPOINT` 覆盖；后台按探测延迟、错误率与实测传输速度自动选择较快后端，OSS 上传失败自动回退 R2，文件记录实际所在后端。
- 新增预签名直传接口 `POST /api/upload/url`、`POST /api/upload/finalize`、`GET /api/upload/chunk/:upload_id/:index/url`、`POST /api/upload/chunk/:upload_id/:index/etag`；`/api/status` 保持原字段。
- OSS 模式下非 Range 下载返回 302 到预签名直链，带 Range 仍经 Worker 流式返回；会话登记对象仍存放在 R2。
- OSS 直传需要 Bucket CORS 与 RAM 子账号 OSS 权限。
- 移除 `src/storage.ts`，新增 `src/oss.ts`、`src/store.ts`。

## 1.3.0

- 取件码由 4 位改为 5 位：自动生成、连号分配与页面自定义输入统一为 5 位。
- 文档与页面文案统一使用项目名 Cloudflare FileBox，README 按当前功能重写。

## 1.2.0

- 移动端加载：页面内联底色，样式文件到达前不再闪白屏；补齐刘海屏安全区与状态栏配色。
- 移动端稳定性：上传、分片初始化、合并和并行下载在 45 秒无进展时自动中断并重试；控制请求 30 秒超时。
- 移动端下载：并行下载的文件上限降为 48MB，避免占用过多内存。
- 移动端渲染：小屏降低卡片背景模糊强度。
- 上传速度：分片通道数按实测速度在 2 到 4 路之间自动增减；分片边接收边转存，不再整体收完后才转存。
- 下载速度：移动端超过 4MB 的文件即并行下载，每段 2MB，最多 4 路。
- 分片上传：同一实例内复用分片任务信息，每片少一次数据库读取。

## 1.1.0

- 上传：文件写入 R2 与写入 D1 并行执行，实际大小与声明不符时整体回滚；多文件批量取件码改为一次批量写入。
- 下载：无 Range 请求提前读取对象，与取件码查询并行；取件码不存在时二维码与缩略图接口按 IP 限流。
- 文本：取件页首屏直接返回正文；文本表单直接解析。
- 下载计数：一次下载只计一次，续传、重试、回退不再重复计数；限次文件仍按每次请求计数。
- 页面：样式改为带版本号的外部文件并长期缓存；图片缩略图上传不再阻塞跳转。
- 分片上传：按设备调整并发与重试，刷新或断网后可续传；并发合并互斥，分片长度严格校验。
- 移动端后台登录：表单跳转改为 303，会话 Cookie 改为 SameSite=Lax。
- 工程配置：`wrangler.jsonc` 项目名统一为 `cloudflare-filebox`。
