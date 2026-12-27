# 服务器部署

对应 `compose.prod.yaml` + `.env.production.example`。本地开发继续用 `compose.yaml`，两套编排文件互不影响。

## 已有生产站点的日常更新

在 GitHub Actions 的镜像发布流程全部成功后，使用以下命令更新已运行的站点。示例目录为 `/www/modelshot`。使用固定 SHA 时，先把应用和配套镜像一起切到本次发布的标签。

```sh
cd /www/modelshot && sh scripts/deploy-update.sh
```

| 场景 | 在部署目录运行 |
| --- | --- |
| 日常拉取和更新 | `sh scripts/deploy-update.sh` |
| 图像工具也需要更新，或修改了工具服务配置 | `sh scripts/deploy-update.sh --tools` |
| 已提前拉齐全部目标镜像，使用本机现有标签 | `sh scripts/deploy-update.sh --local` |
| 本机镜像已拉齐，同时更新工具服务 | `sh scripts/deploy-update.sh --local --tools` |

### 首次切换到新版脚本

1. 保留服务器原有的项目名、环境变量、镜像仓库和数据卷。备份部署文件及数据库，记录上一次成功发布的完整提交 SHA。确认没有需要长时间运行的生成或渲染任务。
2. 将 `scripts/deploy-update.sh`、`compose.prod.yaml` 同步到原目录，保留服务器已有的定制配置。同机渲染还要同步 `docker/animation-render/seccomp.json` 和 `docker/animation-render/LICENSE.seccomp`。新版编排带有渲染沙箱版本标签，首次更新会让 Compose 重新应用规则。独立渲染机按[视频验收说明](./video-studio-acceptance.md)单独处理。
3. 保留现有 `.env.production`。确认 `MODELSHOT_IMAGE` 指向发布仓库，启用专用导出时 `CREATION_EXPORT_IMAGE` 必须来自同一次发布。用 `docker compose --env-file .env.production -f compose.prod.yaml config -q` 检查配置。请使用支持 `config --environment`、`ps --format`、`run --pull never` 与 `up --wait` 的 Compose 版本。
4. 运行日常更新命令。第一次退出的仍是旧版 Worker，语言 Worker 最多可能等 210 秒。后续更新才使用新的清理流程。不要同时运行两次更新，也不要附加整站 `--force-recreate`。

脚本检查 PostgreSQL、Redis 和对象存储是否健康。它只拉取一次共享应用镜像，再按配置拉取专用导出和同机渲染镜像。仅配置远程渲染地址时跳过同机渲染。已运行且复用应用镜像的导入 Worker 仍会跟随更新。独立部署导出 Worker 时，请在独立主机配置专用导出镜像，主站留空。

镜像缺失、拉取失败、专用导出镜像与 Web 的 `NEXT_DEPLOYMENT_ID` 缺失或不一致时，脚本在迁移前停止。迁移失败时不替换容器。迁移成功后先更新 Worker 与选中的服务，最后切换 Web。更新依赖新旧版本短时兼容的数据库迁移。脚本不重新创建数据库、Redis、对象存储或初始化存储桶。只有镜像或配置变化的服务才需要替换。

### 视频制作的用户扣费

在「模型配置 → 动画模型（SVG / HTML）」按每百万 Token 填写未缓存输入、缓存输入、输出的**美元单价**。升级后旧配置的三个数值保留并按美元解释，缺省结算汇率为每美元 7 元，缺省扣费倍率为 1。上线前逐个核对旧配置的单位及余额门槛。Web 和生成 Worker 应使用同一版计费代码。此次单位调整无需数据库迁移或额外环境变量。

单次模型调用按实际 Token 计算美元金额，乘以结算汇率、每元 10 积分和扣费倍率，最后向上取整。以单价 8、4、40 为例，输入 2 万（含命中缓存 1 万）、输出 1 千合计 0.16 美元。汇率设为 7 时，倍率 1 扣 12 积分，倍率 0.1 扣 2 积分。倍率 0 时模型免费。配音、素材和 MP4 导出按各自配置计费。

历史扣费和已产生的待结算结果保留原价。升级前同意的旧报价或汇率、倍率变更会触发重新确认，确认后才按新价继续调用。下方 New API 配置仅用于核算平台成本。

### 管理台视频成本

「视频生成记录 → 查看明细」按本次生成的版本展示人民币成本。只在管理员打开或刷新明细时核对 New API 消费日志。无需改动 New API，也不会重新调用生成模型、调整用户积分或查询用户的对话内容。

首次部署同步新版 `compose.prod.yaml`，在服务器已有的 `.env.production` 中加入以下设置。把示例值换成当前 New API 实例的配置。访问令牌只交给 Web 服务，不要放到前端、仓库或聊天中。

```dotenv
NEW_API_BILLING_URL=https://gateway.example.com
NEW_API_BILLING_USER_ID=
NEW_API_BILLING_ACCESS_TOKEN=
NEW_API_BILLING_TOKEN_NAME=
NEW_API_BILLING_CNY_PER_USD=
```

- 前三项用于读取日志。地址填 HTTPS 站点根地址，不带 `/v1`。管理员数字 ID 和个人访问令牌必须属于同一个 New API 管理员，具备读取 `GET /api/log/` 的权限。模型调用用的 `sk-...` 无法代替管理访问令牌。优先使用专门账号，通过反向代理仅开放所需的只读接口。
- `NEW_API_BILLING_TOKEN_NAME` 填视频专用模型令牌在 New API 中的**名称**。填入后只查该名称下的消费。需要核对旧视频时使用当时的名称，并确认没有重名令牌。留空时仅按请求 ID 核对。
- 换算方式为 `quota ÷ quota_per_unit × usd_exchange_rate`，两个换算参数来自 `GET /api/status`。若按自己的实际购入价折算，填写 `NEW_API_BILLING_CNY_PER_USD` 覆盖每美元对应的人民币金额。明细反映网关对该令牌记录的消费，无法由此得知网关背后的采购折扣。
- 执行日常更新脚本时迁移会给 `VideoOperation` 增加两个可空字段。首次按网关请求 ID 精确匹配后保存当笔额度和核对时的换算参数，不会随以后汇率变化重新定价。旧版缺少网关 ID 的记录仅在令牌名称、模型、响应时间前后 12 秒及输入输出用量唯一匹配时显示估算，不回写金额。
- 语音按本次生成的字符数计算。豆包合成 3.0 采用 29.4 元 / 20 万字，合成 2.0 及复刻 2.0 采用 28 元 / 10 万字。独立试听、复用片段、继承素材和本地 MP4 渲染不计入本版模型成本。部分缺失时显示已知小计和覆盖笔数。

上线后选一个已完成版本，将网关请求 ID、用量和成本与 New API 的消费日志核对。模型日志需在保留期内。网关未配置、响应超时或没有唯一匹配时，页面仍显示已保存的金额和配音估算。

### 管理台查看用户视频

「视频生成记录」中已完成的记录可点「播放视频」，在「查看明细」里也能播放。HTML / SVG 动画按该版本保存的文件在线还原，不依赖 7 天有效的 MP4 导出。普通视频播放已保存的 MP4。查看不调用模型，不扣用户积分，也不生成分享链接。未完成的版本和已被用户删除的文件无法播放。

需要管理员或超级管理员权限。每次打开写入一条 `READ_VIDEO` 审计，读取 MP4 文件按管理员、文件和小时合并写入 `READ_ASSET`。审计写入失败时不返回内容。无需数据库迁移或新增环境变量。

### 视频调度和诊断

日常更新脚本先执行迁移再更新服务。迁移 `20261219120000_video_agent_trace` 给 `VideoOperation` 添加可空的 `agentTrace` 字段。Web 和语言 Worker 需使用同一版本的 Prisma Client 和应用代码。旧记录的调度详情显示“未记录”，不会回填推测数据。无需新增环境变量。

在管理台「视频生成记录 → 查看明细 → 制作步骤及导出」展开「调度与工具」，可看到调度来源、距上次更新的间隔、重试次数、目标镜头、工具调用和校验分类。间隔包含主动等待、退避和排队，不能直接认定为后台离线。诊断字段不保存提示词、草稿、工具参数或原始上游错误。

工作台的「项目全程」包含从创建起的审核、暂停和跨版本等待，「本版耗时」按当前版本的制作记录计算。暂停后选择「继续制作」可在原版断点重新授权后台制作。选择「仅本页制作」时，隐藏页面后不再派发新步骤。

### 检查耗时和回退

脚本打印预检、镜像、迁移、Worker 与 Web 各阶段的耗时和累计秒数。可在更新前另开终端跟踪旧容器的日志，容器替换后旧日志可能不再可查。

```sh
cd /www/modelshot && docker compose --env-file .env.production -f compose.prod.yaml --profile office-import logs --tail=30 -f worker creation-worker creation-language creation-export
```

`*_DRAINING` 的 `waiting` 列出尚未结束的阶段，`*_DRAINED` 的 `elapsedMs` 记录单阶段用时，`*_STOPPED` 的 `durationMs` 记录总耗时。出现 `*_STOP_FAILED` 请检查对应阶段。导出 Worker 给在途任务 45 秒收尾，在 60 秒容器宽限期内预留 15 秒处理中止。语言 Worker 保留原来的 210 秒上限，避免为了提速立即打断付费调用。

更新完成后检查下方的 `/api/ready` 和各 Worker 心跳。没有容器健康检查的 Worker 还需确认出现 `*_READY`。如果必须回退，先核实数据库迁移向后兼容，再将 `.env.production` 中应用、专用导出、同机渲染、工具镜像的标签分别改为同一成功发布的 `sha-<完整提交SHA>`、`export-sha-<完整提交SHA>`、`animation-render-sha-<完整提交SHA>`、`tools-sha-<完整提交SHA>`，仅修改实际启用的项。恢复匹配的编排和沙箱配置，重新执行更新命令，涉及工具时加 `--tools`。脚本不会逆向执行数据库迁移。迁移不兼容时需要单独制定数据库恢复方案。

### 镜像构建与发布

应用的两个架构在不同 CI 运行器上并行构建，Next.js 编译缓存按架构、依赖锁文件和配置隔离。专用导出镜像独立缓存 Chromium、字体和 Skia，从本次 amd64 应用镜像取得代码、公开素材及 Prisma Client，并检查版本。工具、渲染及语音复核镜像在主分支推送时按构建输入和 UTC 周次查找可复用的镜像。工具镜像额外检查双架构和工作流签名。手动发布及版本标签会走构建流程，仍可利用普通构建层缓存。

主分支和版本发布会等所有配套构建及已启用的静态资源上传成功，再按摘要发布配套标签，最后发布应用标签。镜像仓库更新多个标签存在时间差，请等工作流整体成功后再部署。单独修改文档或测试不会触发主分支镜像发布。

## 图片请求超时与结果核对

同步生图、扩图和局部编辑的 Worker 等待上限为 600 秒，OpenAI 图片 SDK 和兼容网关传输层采用相同上限，禁用付费请求的自动重试。语言请求仍保留 150 秒 SDK 上限。原先任务调度层会把 Studio 的等待上限覆盖成 150 秒，慢速图片请求会提前中断；更新时需同时更新 Web 与 Worker 镜像。上游网关仍可能有自己的更短超时，上调本站上限无法修复对方的 504 或断连。

`reconciling` 表示结果未确认，不表示图片生成成功。同步图片接口目前没有任务 ID 查询恢复能力，因此不会盲目重发付费 POST；15 分钟核对期内积分保持预留，仍无已保存结果则失败并释放预留（需要 Worker 正常运行）。`PROVIDER_TIMEOUT` 记录本站超时，HTTP 状态或底层网络错误会以脱敏信息保留在任务与执行记录中，后续核对不会再覆盖成统一错误。截图中的“请求 ID”是本站请求标识，不能代替模型服务的任务 ID。

## 文件

| 文件 | 作用 |
| --- | --- |
| `compose.prod.yaml` | 生产编排：PostgreSQL、Redis、MinIO、对象分割工具、一次性迁移、Web、Worker 和运维工具 |
| `.env.production.example` | 变量模板，复制成 `.env.production` 后填写，不进版本库 |
| `docker/create-bucket.mjs` | 创建私有 bucket 的一次性脚本，用镜像里已有的 `@aws-sdk` |
| `Dockerfile.tools` | 构建私有图像工具镜像，内置物体分割与抠图模型 |

## 前置

服务器需要 Docker Engine 24+ 和 Compose v2，至少 2 核 4G、20G 可用磁盘；镜像构建阶段要能拉取 npm 包。不需要在服务器上装 Node。

## 1. 准备代码与变量

```bash
git clone <仓库地址> modelshot && cd modelshot
cp .env.production.example .env.production

# 五个密码各自独立生成；数据库和存储密码只用 hex，因为会被拼进连接串
openssl rand -hex 24   # POSTGRES_PASSWORD
openssl rand -hex 24   # STORAGE_ROOT_PASSWORD
openssl rand -hex 32   # NEXTAUTH_SECRET
openssl rand -hex 32   # ENCRYPTION_KEY
openssl rand -hex 32   # STUDIO_TOOLS_KEY
```

`ENCRYPTION_KEY` 必须是 64 位小写 hex，长度不对 `/api/ready` 会一直 503。

模板里**必须改**的包括下面项目：

| 变量 | 不改会怎样 |
| --- | --- |
| `PUBLIC_URL` | 主站公开地址，映射到 `NEXTAUTH_URL`。API 来源校验允许该地址及对应的 www 地址，协议和端口必须一致；其他入口需加入 `ALLOWED_ORIGINS`，否则写入请求返回 `CROSS_ORIGIN_REQUEST`。不要保留示例域名。 |
| `ALLOWED_ORIGINS` | 额外允许的站点 origin，逗号分隔，例如 `https://acm.letaidraw.com`。仅允许完整 HTTP(S) origin，不支持通配符、路径或任意子域名。 |
| `SMTP_HOST` + `SMTP_FROM` | 注册强制要求 6 位邮箱验证码，验证码只能走 SMTP 发送。不配就无法注册账号 → 无法创建 root → 后台进不去。`SMTP_PORT=587` 表示 STARTTLS，用 465 才是隐式 TLS（`secure` 由端口自动判断）。内网 relay 允许匿名投递时可留空 `SMTP_USER` / `SMTP_PASS`。 |
| `BIND_ADDR` | 默认 `127.0.0.1` 只允许宿主机访问，必须在前面挂 Nginx/Caddy。不打算装反代就改 `0.0.0.0`。 |
| `TRUST_PROXY` | 只有前面确实挂着会覆盖 `X-Forwarded-For` 的反代时才留 `true`。否则客户端可以伪造这个头，`clientAddress()` 会采信，限流和审计记录里的 IP 全是假的。裸跑公网请改 `false`。 |
| `STUDIO_TOOLS_KEY` | Web、Worker 与私有图像工具容器之间的认证密钥。缺失时 Compose 会拒绝启动，物体移动也不会再退化为复制矩形像素。 |

`DATABASE_URL`、`REDIS_URL`、`S3_*` 不在模板里：它们由 `POSTGRES_*` / `STORAGE_*` 在编排文件里推导，避免同一份密码写两处导致对不上。

### 还没买域名时先跑起来

没有域名时，`PUBLIC_URL` 填浏览器实际访问的完整 origin（含端口），用公网 IP 即可：

```ini
PUBLIC_URL=http://服务器公网IP:3000
TRUST_PROXY=false
BIND_ADDR=0.0.0.0
```

改 `BIND_ADDR=0.0.0.0` 之后记得放通云服务器安全组的 3000 端口，否则外网访问不到。

这个组合能正常注册、登录、上传和生成，但有三个代价：**没有 HTTPS**（登录密码明文传输，仅适合上线前自测）、**Google 登录用不了**（Google 要求重定向地址是 HTTPS）、**支付回调不可用**（`PAYMENTS_ENABLED` 本来就是 0）。建议同时限制安全组只放通你自己的 IP。

买到域名并配好 TLS 之后，改成下面三行再重启容器即可，不需要重新构建镜像：

```ini
PUBLIC_URL=https://你的域名
TRUST_PROXY=true
BIND_ADDR=127.0.0.1
```

换地址会让已有登录会话失效，需要重新登录，这是预期行为。

不想买域名又要立刻上 HTTPS，可以用 Caddy 加 `sslip.io` / `nip.io` 这类把 IP 编码进主机名的通配 DNS，Caddy 能自动签发 Let's Encrypt 证书。但这依赖第三方 DNS 服务、有速率限制，只当临时方案，不要用于正式运营。注意 `PUBLIC_URL` 需要跟着写成 `https://<编码后的IP>.sslip.io`。

## 2. 启动

必须带 `--env-file`，Compose 的变量替换读的是它，不是项目里的 `.env`：

```bash
docker compose --env-file .env.production -f compose.prod.yaml up -d --build
docker compose --env-file .env.production -f compose.prod.yaml ps
```

MinIO 使用固定 manifest digest，并通过 `STORAGE_IMAGE` 允许切换 registry 镜像源。默认使用可匿名拉取的 GHCR 备份源；如部署环境使用公司镜像代理，可以在 `.env.production` 中覆盖该变量，但应继续固定同一个 digest。

想省参数可以在服务器 shell 里导出：

```bash
export COMPOSE_FILE=compose.prod.yaml COMPOSE_ENV_FILES=.env.production
```

本文档后续命令都省略了 `-f compose.prod.yaml --env-file .env.production`；没导出上面两个变量的话请自行补上，漏了 `--env-file` 会拿不到数据库和存储密码。

启动顺序由依赖条件保证：`migrate` 等待 PostgreSQL 健康后应用迁移，`storage-init` 等待存储健康后建 bucket；`web` 和 `worker` 等待这两个一次性任务成功及 Redis 健康后启动。`tools` 只需容器启动，模型加载与 Web/Worker 并行进行；本地工具仍需能力接口就绪后才能使用，云端任务不因本地模型冷启动而被阻塞。`migrate` 不会在每个 Web 副本里自动运行，也不会用 `db push` 顶替正式迁移。包含多模型通道和 Studio 工具计费的版本会自动执行 `202609270001_provider_channels` 与 `202609270002_studio_pricing`，无需手工改表。

主分支的 GitHub Actions 会在同一 Docker Hub 仓库发布多组标签。应用镜像使用 `latest`，图像工具使用 `tools-latest`，专用导出使用 `export-latest`，同机渲染使用 `animation-render-latest`。下面是基础配置示例。

```ini
MODELSHOT_IMAGE=jx009/modelshot:latest
MODELSHOT_TOOLS_IMAGE=jx009/modelshot:tools-latest
```

`tools` 只在 Compose 私有网络监听 8090，不应映射到公网。第一次自行构建会下载并写入 U2Net 抠图权重，因此比普通 Web 镜像慢；运行时不下载模型。物体移动和局部修改的圈选由配置好的火山智能视觉 EntitySegment API 完成。

本地工具服务只用 rembg 处理一键抠图，不再负责物体分割。在“模型配置 → 工具专用模型”新增火山智能视觉 EntitySegment，填写 AK/SK；“工具配置”可为物体移动和局部修改指定该通道。不要反复对整套服务执行 `--force-recreate`，这会重置抠图模型加载。若先前启动被依赖检查中断，在数据库、Redis、存储和迁移已成功的前提下，用以下命令恢复应用容器：

```bash
docker compose --env-file .env.production -f compose.prod.yaml up -d --no-build --no-deps web worker creation-worker creation-language
docker compose --env-file .env.production -f compose.prod.yaml ps
```

“工具配置 → 图层拆分 → 专用模型”也可选择同一个火山 EntitySegment 通道，无需重复配置 AK/SK。火山按实际识别结果输出透明图层，并保留未分配的像素；各层按原位置叠放，原图保留为隐藏图层。此方式保留原图可见内容，不会生成被遮挡部分；需要生成式拆层时仍可绑定 Qwen Layered。未指定通道时优先使用已设置的默认拆层模型，其次使用已启用的火山通道。

物体移动的新任务输出完整合成图：先修复旧位置及周边阴影区域，再把原物体合成到新位置。前端在结果预览加载成功前保留原图，完成后自动放到画布并选中；下载和对话缩略图均指向完整结果。原图作为隐藏图层保留，支持撤销。预览加载失败时可“重试加载”，不会重新请求模型或重复扣费。实际背景修补效果仍须用部署环境配置的编辑模型验收。

画布及对话使用私有 WebP 预览（`/api/assets/:id?preview=1280` 或 `320`），下载、导出和模型输入仍使用原始图片。排查等待时间时，分割接口的 `Server-Timing` 区分准备、模型调用及存储；图片预览接口区分鉴权及预览生成；任务结果的 `timings.modelMs`、`timings.persistMs` 区分工具执行与结果存储。

修改 Compose 后应同步服务器的 `compose.prod.yaml`，单独 `pull` 镜像不会更新编排文件。持续 unhealthy 时查看 tools 日志和健康检查输出，不应把真实加载失败当成冷启动延迟。

创作功能还需要常驻 `creation-worker`（调度）和 `creation-language`（语言模型调用）。它们已加入生产编排，并由更新脚本与 `web`、`worker` 同步更新；四个服务必须使用同版本应用镜像。仅启动普通 `worker` 不会消费创作队列，root 也会看到灰色入口。更新旧部署时，先同步新的 `compose.prod.yaml` 和 `scripts/deploy-update.sh`，再执行更新脚本。

启动后用 `docker compose logs --tail=100 creation-worker creation-language` 检查 `CREATION_WORKER_READY` 和 `CREATION_LANGUAGE_WORKER_READY`，同时检查是否出现心跳、数据库或 Redis 错误。页面能力接口要求 90 秒内的新鲜心跳及匹配的流水线版本，Worker 每 30 秒更新一次。管理员还须配置可用的语言/规划模型及 API 密钥；仅有生图模型不足以启用海报、演示文稿等创作。服务正常后刷新首页。

#### 视频关页续跑与自动重试

Web 和 `creation-language` 使用相同版本，保持 `ANIMATION_BACKGROUND_DISABLED=false`。新建视频默认勾选关页后继续制作并计费。后台按版本读取 `AnimationRun`，一次只推进一步。心跳 `animation-language-v1` 暂时中断时仍保留排队权限，打开的页面可以接管，关页后等待 Worker 恢复。旧项目保留原授权，暂停后可在本轮制作设置中更改。审稿、主动暂停、积分暂停线和待结算都会阻止后续调用。

导演请求持续返回数据时没有固定总时长限制。连续 5 分钟无进展才中断该次请求。网络中断、上游暂时不可用、限流或配音通道繁忙时，同一步最多再试三次，分别至少等待 5、15、30 秒。重试进度保存在现有 `tokenUsage` 中。鉴权失败、余额不足、报价变化或返回结果缺少用量时暂停处理。同一步只结算一次用户积分，上游已接收但回包丢失的请求仍可能产生供应商成本。

在预发布环境确认审稿后关闭所有项目页，检查 `creation-language` 日志中的 `ANIMATION_STEP_CLAIMED` 带有 `source=worker` 且步数递增。模拟断线后核对 `ANIMATION_RETRY_SCHEDULED` 保留相同步数，等待期间其他项目仍能推进。检查手动暂停后不会自动发起下一步，重新打开工程时保留已保存的分镜和录音。

#### 视频 MP4 导出

视频工作台的 MP4 需要同一版本的 Web、`creation-export` 和 `animation-render` 镜像。先更新渲染器与导出 Worker，再更新 Web。旧版导出 Worker 不能与新版共同领取任务。确认管理台的视频就绪检查中队列在线，心跳为 `animation-mp4-worker-v6`。仅部署渲染器时无法提交 MP4。若同机尚未启用导出 Worker，可把 `CREATION_EXPORT_IMAGE` 设为与 `MODELSHOT_IMAGE` 相同的值，只启用影片导出时无需开启办公渲染开关。使用独立 Worker 时在该主机更新。此次 MP4 计费使用现有表，无需手工改库。

管理员在「工具配置」的「视频导出 MP4」中设置单价和启用状态，默认每次 1 积分，0 为免费。用户提交时核价并检查余额，文件成功入库时按确认价结算。排队期间不冻结积分，若此时余额不足则不发布、也不扣费。失败和取消不计费。相同版本的成功文件保留 7 天，可重复下载。管理员主动补偿重试仍由平台承担费用。其他导出格式均免费。

同机 `ANIMATION_RENDER_CPUS` 默认 1.0，独立节点默认 2.0，单位是 CPU 核数。降低上限会增加渲染时间，需在预发布环境确认长片仍能在时限内完成。渲染日志中的 `ANIMATION_MIX_MISMATCH` 包含失败类型和毫秒时间，逐镜人声还带镜号。私网代理需透传 `X-Film-Shot`。

PDF 解析依赖随镜像构建安装。`npm run build` 自动复制对应版本的 PDF.js Worker、许可与中文字符映射到 `public/pdfjs/`。使用独立静态资源代理时，保留同源 `/pdfjs/` 路径，让 `.mjs` 以 JavaScript 类型返回。无需部署文档转换服务。

演示文稿与海报导出（PPTX、PDF、PNG/JPEG）由 `creation-export` 服务完成，它需要 GitHub Action 发布的专用导出镜像 `export-latest`（以同一版本的应用镜像为基础，加入 Chromium、Skia 与 Noto 中文字体）。单机部署时在 `.env.production` 中设置 `CREATION_EXPORT_IMAGE`、三个 `CREATION_EXPORT_*_RUNTIME=true` 与对应的 `CREATION_*_EXPORT_ENABLED=true`，然后执行 `sh scripts/deploy-update.sh`，脚本会把导出服务和应用一起更新。没有这个服务时导出按钮显示“当前暂不接受此格式的新导出”。

root 只绕过创作开放权限，不能绕过服务就绪条件。另有独立导出主机时仍使用 `compose.creation-export.yaml` 部署；不要为了点亮入口给普通语言容器设置 `CREATION_REFERENCE_ISOLATED=true`，Office 参考附件需要专门的隔离部署。

图像工具默认同时处理 2 个请求（`TOOLS_CONCURRENCY=2`，上限 4）。8 核单机先保持默认值，压测 CPU、内存和抠图 P95 耗时后再逐步调到 3 或 4；超过并发槽的请求最多等待 20 秒，之后返回 429。调高此值不能增加外部图像生成供应商的额度。

## 3. 首次初始化

```bash
# 默认供应商（幂等，可重复执行）
docker compose --profile tools run --rm seed
```

浏览器注册第一个账号，然后提权为 root：

```bash
docker compose --profile tools run --rm admin you@example.com --role=root
```

`make-admin.js` 随镜像发布（Dockerfile 里连同 `scripts/ops.mjs` 一起复制），所以拉镜像部署时服务器上不需要源码。提权命令的参数会作为 CMD 透传给镜像的 `entrypoint`，直接跑即可。

如果镜像还不包含该脚本（`Cannot find module '/app/scripts/make-admin.js'`），说明用的是旧镜像，可以先用数据库直接改角色的等价写法：

```bash
docker compose --env-file .env.production -f compose.prod.yaml exec -T postgres \
  psql -U modelshot -d modelshot -c "UPDATE \"User\" SET role='root' WHERE email='you@example.com';"
```

**不要**给 admin 服务挂载 `./scripts/make-admin.js`：宿主机路径不存在时 Docker 会创建一个同名空目录，反过来把镜像里的文件遮住。

## 4. 反向代理与 HTTPS

美国源站、香港入口的增量静态资源发布见 [香港部署说明](./hong-kong-static-deployment.md)。该流程保留旧资源，香港同步成功后才推进正式镜像标签。

Web 默认只绑 `127.0.0.1:3000`，由宿主机 Nginx/Caddy 终止 TLS 再转发。反代要透传 `Host`、`X-Forwarded-For`、`X-Forwarded-Proto`，并把 `PUBLIC_URL` 设为对外域名、`TRUST_PROXY=true`。不想装反代就把 `BIND_ADDR` 改成 `0.0.0.0`，但这样没有 TLS，登录 Cookie 和支付回调都不安全，不建议长期这么跑。

不要在 `PUBLIC_URL` 里带结尾斜杠或容器端口。

### 同时开放多个访问域名

`PUBLIC_URL=https://letaidraw.cn` 时，`https://www.letaidraw.cn` 自动通过本站 API 来源校验；反过来设置也支持。协议和端口保持一致，不自动允许其他子域名。若美国域名也用作用户入口，配置：

```ini
PUBLIC_URL=https://letaidraw.cn
ALLOWED_ORIGINS=https://acm.letaidraw.com
```

更新到包含此修复的镜像后，修改环境变量需重新创建 Web 容器：

```bash
docker compose --env-file .env.production -f compose.prod.yaml up -d --no-deps --force-recreate web
```

每个域名都需正确配置 DNS、TLS 和 Nginx `server_name`，通过各自域名访问本站相对路径 API。该配置不添加浏览器跨域 CORS 授权，不信任客户端提交的 Host/转发头作为白名单，也不共享各域名的登录 Cookie。Google OAuth 回调仍使用主站配置，需单独按登录提供商要求配置。

## 5. 验证

```bash
curl -s http://127.0.0.1:3000/api/health    # Web 存活
curl -s http://127.0.0.1:3000/api/ready     # 配置、数据库、Redis、私有存储、Worker 心跳
docker compose exec -T tools python -c "import json,os,urllib.request; r=urllib.request.Request('http://127.0.0.1:8090/capabilities',headers={'Authorization':'Bearer '+os.environ['STUDIO_TOOLS_KEY']}); print(json.load(urllib.request.urlopen(r)))"
```

`/api/ready` 会检查 60 秒内的 Worker 心跳，只启动 Web 不启动 Worker 时它会返回 503，这是预期行为。就绪失败不会返回内部连接信息。

## 日常运维

```bash
# 运维状态：队列积压、最老等待、Outbox 延迟、未知结果、长期预留、支付错误、Worker 心跳
docker compose --profile tools run --rm ops ops status
docker compose --profile tools run --rm ops ops reconcile   # 账务对账，失败退出码 1
docker compose --profile tools run --rm ops ops recover     # Redis 丢失或 Worker 中断后恢复调度
docker compose --profile tools run --rm ops ops cleanup     # 清理已标记删除且过期的对象
```

已有生产环境使用[日常更新脚本](#已有生产站点的日常更新)。需要可复现发布时固定成套镜像的提交 SHA 或摘要。

备份：`postgres-data`、`storage-data` 两个卷必须作为一套可恢复资源一起备份，并单独保管 `.env.production` 里的 `NEXTAUTH_SECRET` 和 `ENCRYPTION_KEY` —— 密钥丢了，已加密的供应商凭据无法还原。

停止与销毁：

```bash
docker compose --env-file .env.production -f compose.prod.yaml down      # 保留数据卷
docker compose --env-file .env.production -f compose.prod.yaml down -v   # 连数据一起删，谨慎
```

## 搜索引擎收录（SEO）

搜索引擎看到的主域名是 `https://letaidraw.cn`，定义在 `src/lib/seo/site.js`。它会写进静态页面，只在构建镜像时读取，运行时改环境变量无效。

| 构建参数 | 默认值 | 用途 |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | `https://letaidraw.cn` | 规范网址、语言标签、站点地图和分享图的域名，不带结尾斜杠 |
| `NEXT_PUBLIC_ICP_NUMBER` | 空 | 填写后在页脚显示 ICP 备案号，并链接到工信部备案网站 |

GitHub Actions 从仓库的 Variables 读取这两个同名变量，不设置就用默认值。

- 首页、图片作品页和功能页按 5 分钟周期重新验证，主站点地图按 1 小时周期重新验证。镜像构建时先使用内置作品，视频推广入口默认关闭。到期后有访问时会触发更新。后台修改创作开关也会使首页、视频入口和主站点地图缓存失效。
- **新增公开页面**：在 `src/lib/seo/pages.js` 写标题和描述，页面用 `routeMetadata` 输出，再加入 `src/app/sitemap.js`。登录后的个人页面设置 `index: false`。
- **功能介绍页**：入口在 `src/lib/seo/feature-links.js`，正文在 `src/lib/seo/features.js`。
- **不要在 `src/app/[locale]` 或 `(creative)` 下重新添加 `loading.js`**：它会让不存在的作品页和旧地址跳转都返回 200。

### 视频、教程与搜索分析

首次上线包含迁移 `20261227120000_search_publications`，新增教程、投稿、搜索访问和注册来源四张表。使用项目的 `scripts/deploy-update.sh` 时，脚本先运行迁移，再更新 Worker，最后更新 Web。独立部署的 `creation-export` 也要同步到这一版，确认没有旧 Worker 在清理文件后再通过第一条投稿。回滚到旧 Worker 前要保护已公开作品对应的对象，旧清理逻辑仍会删除超过原下载期限的 MP4。对象存储的生命周期规则也需要检查，避免自动删除保留中的文件。

- 中英文公开入口分别以 `/zh` 和 `/en` 开头。`/tools` 汇总创作工具，`/templates` 按首选公开动画通道展示内置模板，`/guides` 展示教程，`/watch` 展示公开视频。限制视频为管理员使用后，视频工具详情、模板、相关教程和公开视频不再向访客开放。
- 管理台在「交易与增长 → SEO 与内容」（`/zh/admin/seo`）。教程可保存草稿、立即发布、按管理员本地时间定时发布或下架。正文段落之间留空行，二级标题使用 `## `。网址短名与语言保存后固定。封面可从公开灵感库选择。
- 普通分享链接维持原有效期，不进入站点地图。创作者在 HTML 视频工作台打开「分享 → 投稿到视频广场」，页面自动关联当前版本有效的 MP4，创作者填写公开信息并确认授权。后台审核时先播放并停在合适画面，确认公开文字、画面和声音后再通过。投稿本身不触发渲染或扣费。待审文件仍按普通导出期限清理。
- 审核通过的 MP4 在公开期间保留，播放会用到对象存储和网站带宽。用户撤回或管理员下架后，后续媒体请求和详情页停止公开，超过下载期限的文件由导出 Worker 继续清理。搜索引擎缓存和已下载的副本可能仍然存在。限制视频入口只会暂停展示，不会撤销已通过的投稿。
- 搜索报表从上线起按最近 30 个 UTC 自然日统计。仅记录可识别的搜索来源和公开路径，排除查询参数和分享口令。注册归因限同一标签页 30 分钟内的新用户，付款按币种扣除退款。隐私设置、来源丢失或更换设备可能导致漏记。搜索词、点击率与排名来自管理员在浏览器里打开的 UTF-8 CSV，文件不会上传，暂未绑定第三方站长账户。

### 把 www 统一到 letaidraw.cn

现在两个地址都能打开同样的内容。页面里的规范网址已经指向 `letaidraw.cn`，但仍建议做 301。按下面的顺序操作，顺序错了会影响登录，或让海外访问无限跳转：

1. 在 Google 登录后台新增回调地址 `https://letaidraw.cn/api/auth/callback/google`，保留原来的 www 地址。
2. 检查支付后台，以及管理台里的支付公开地址（`PAYMENT_PUBLIC_URL`），需要时改为 `https://letaidraw.cn`。
3. 把 `.env.production` 的 `PUBLIC_URL` 改为 `https://letaidraw.cn`，重新创建 Web 和 Worker 容器。
4. 香港节点：把配置中每一处 `proxy_set_header Host www.letaidraw.cn;` 改为 `proxy_set_header Host letaidraw.cn;`。国内源站的 `server_name` 要包含 `letaidraw.cn`。**这一步必须先于第 5 步**，否则源站会把香港转发来的请求都当成 www，再次跳转。
5. 国内和香港两个节点都在 HTTPS 的 `server` 块里、所有 `location` 之前加入：

```nginx
set $to_apex "";
if ($host = www.letaidraw.cn) { set $to_apex 1; }
# 支付通知等 POST 请求不能跳转，接口和静态资源保持原样
if ($uri ~ ^/(api|_next)/) { set $to_apex ""; }
if ($to_apex) { return 301 https://letaidraw.cn$request_uri; }
```

6. 执行 `nginx -t` 后重载，再分别从国内和海外验证：

```bash
curl -sI https://www.letaidraw.cn/zh | grep -iE '^HTTP|^location'   # 期望 301，location 为 https://letaidraw.cn/zh
curl -sI https://letaidraw.cn/zh | grep -iE '^HTTP|^location'       # 期望 200，没有 location
```

登录 Cookie 按域名保存，原来在 www 登录的用户需要重新登录一次。

### 上线后

- 打开 `https://letaidraw.cn/robots.txt`，确认列出主站点地图 `https://letaidraw.cn/sitemap.xml` 与动态站点地图 `https://letaidraw.cn/published-sitemap.xml`。后者按请求列出已发布的教程与公开视频。若更换站点域名，提交时使用实际规范域名。
- 在 Google Search Console、百度搜索资源平台和 Bing 站长工具完成站点验证后，按各平台提供的入口提交地图。管理台不会代为提交。
- 验证一篇定时教程在公开前返回 404。用获准公开的测试作品核对审核前、发布后和撤回后的详情页、封面、视频分段请求及动态站点地图。
- 访问一个不存在的作品地址，例如 `/zh/explore/not-exist`，确认返回 404。

## 模特换装功能下线

模特换装（虚拟试穿）的页面、接口、后台预设和生成流程已经删除。网站和 Worker 必须在同一次发布里更新，不能只更新其中一个。

发布前先查有没有没跑完的旧任务。以下语句只读，不会修改数据：

```sql
-- 未结束的换装任务
SELECT id, status, "createdAt" FROM "TryOn"
WHERE status NOT IN ('succeeded', 'failed', 'cancelled')
  AND COALESCE("snapshot"->>'kind', '') NOT IN ('studio', 'language');

-- 还没投递的旧流程事件
SELECT kind, count(*) FROM "OutboxEvent"
WHERE "deliveredAt" IS NULL AND kind IN ('delivery', 'qa', 'export')
GROUP BY kind;
```

- **两条都没有结果**：可以直接发布。
- **有未结束的任务**：最好等它们跑完再发布。发布后才被处理的旧任务会以 `WORKFLOW_RETIRED` 结束，预扣的积分自动退回。
- **有旧流程事件**：发布后这类事件会在队列里报 `Unsupported queue payload`，不影响其他任务。

数据库表没有改动，`ModelPreset`、`ScenePreset`、`PromptTemplate`、`Draft`、`Project`、`GenerationQuote`、`BatchJob`、`ExportJob` 里的历史数据仍然保留。`ops cleanup` 仍会清理过期的旧导出文件。

## 已知限制

- Redis 未设密码，仅靠 Compose 内部网络隔离，端口不对宿主机开放。要求更高可自行加 `--requirepass` 并同步改 `REDIS_URL`。
- 支付（`PAYMENTS_ENABLED`）默认关闭，通过真实验收后再打开。
- 生成图片不带 C2PA 内容签名。原来的签名和自动 QA 只用于已删除的换装交付流程，已随之移除。

静态资源发布只面向香港节点，由 `HK_STATIC_DEPLOY_ENABLED` 控制，见 [香港静态资源发布](./hong-kong-static-deployment.md)。国内入口只做反向代理，静态资源仍由美国源站提供。
