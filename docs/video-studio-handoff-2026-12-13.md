# 来塔绘梦视频创作系统 · 开发交接

2026 年 12 月 13 日 · 适用仓库 `jx009/modelshot-code` · 交接基线 `main` / `8ed1390`

> **产品负责人尚未验收。** 上一轮将代码覆盖范围当成了完成度。当前有三个明确的交付缺口。普通用户选默认配音会被拦住，公开模板数量为零，工作台把配置挤在 Agent 对话区。接手后先解决这三项，再依照 V01–V12 验收。此前文档中与实测冲突的“完成”描述不能作为放行依据。

## 01　先拿对代码

| 位置 | 当前事实 |
|---|---|
| 仓库与基线 | `https://github.com/jx009/modelshot-code`，完整 SHA `8ed139014bc0f968e472bdaff5c3130f91b16a3e`。上次推送已核对远端，本次没有新增提交。 |
| 原工作区 | `C:\jxProject\modelshot-code`，分支 `main`。交接前有 4 个已修改文件和 2 个未跟踪文件，均与语音有关，见第 04 节。 |
| 线上 | `https://letaidraw.cn/zh`。产品负责人已部署，浏览器可见新版访客界面。未核实生产各容器的镜像 SHA、数据库迁移记录、语音供应商、CI 结果。 |
| 离线交接包 | `START-HERE.html` 可离线打开，文档源在 `docs/video-studio-handoff-2026-12-13.md`。`voice-wip.patch` 收齐 6 个本地改动，`evidence/` 留存截图。包内不含完整仓库、模型权重、登录凭据、生产环境文件或数据库。 |

**直接使用原电脑**　先看 `git status -sb`、`git diff` 和两个未跟踪的 Python 文件。工作区已包含补丁的全部内容，不要重复应用。`tmp/agent-recovery-01a26bfa/` 下的恢复副本早于最终提交，不要覆盖 `animation-agent.js`。

**在另一台电脑接手**　先取得上述仓库。以下命令仅适用于干净的交接基线，先核对 `git rev-parse HEAD`。将示例中的补丁路径换为解压后的实际位置。如果检查失败，请先对照差异，不要强制覆盖。若 `main` 已向前推进，先在交接 SHA 上恢复改动，再与新提交合并。

```sh
git status -sb
git rev-parse HEAD
git switch -c codex/video-studio-handoff 8ed139014bc0f968e472bdaff5c3130f91b16a3e
git apply --check /path/to/voice-wip.patch
git apply /path/to/voice-wip.patch
git status --short
```

补丁 SHA-256 为 `fa0e8a0d5b577e6d2e6625d73e20ece07d9412edf68ac9a877088d76fb646aa3`。已对原工作区未改动的 Git 索引执行 `git apply --check --cached`。四个变更 Python 文件通过 AST 语法解析。该检查没有启动服务，也没有证明能合成音频。仅运行 `git diff` 导出工作区会漏掉两个新文件。

## 02　先看用户遇到的故障

| 优先级 | 复现路径和证据 | 可确认的事实 | 完成标准 |
|---|---|---|---|
| P0 · 生成阻断 | 登录后进入 HTML 视频，保持 AI 默认音色，输入中文讲解需求并点击开始。见图 05。 | 用户截图显示“没有可用的已验证旁白”。这条前端分支会在发送创建请求前返回。尚未拿到该账号的模型目录或后台配置。 | 普通账号不填任何语音参数，真实录出中文旁白。不可用时能直接进入音色选择、上传或明确选择无人声，保留文稿，不自动收费或静默降级。 |
| P0 · 作品库为空 | 首页点视频，下滚并刷新，再到工作台点模板库。见图 04 和访客截图。 | 访客多次请求 `GET /api/animation/templates` 均为 HTTP 200，`items.length === 0`。墙、快速上手和列表共用该目录。数据库为空、未上架、版本过期或缺封面仍需逐项排查。 | 新部署可看到合规的动态作品，有六类入口和可复制工程。网络错误、无记录、运营撤下分别处理。 |
| P0 · 设置占满对话 | 新建页向下滚动，展开配音、音乐选择，再查看审稿界面。对照图 01、06。 | 新建页和审稿卡都直接挂载整套 `DirectorSound`。下方输入区固定占空间，表单、消息及审核互相挤压。 | 配置从独立侧栏展开，聊天只保留消息、决策摘要和输入。开关侧栏不丢参数、不重启播放、不改变计费授权。 |
| P1 · 控件与布局 | 对比图 02、03、04。打开时长菜单并滚动页面。 | 视频仍使用普通长列表。图片的比例面板有分组、图形网格和选中态。访客实测从图片切至视频，标题在 1440 宽上移 23px，在 390 宽上移 29px。 | 保持标题、导航、输入外壳对齐。弹层滚动时跟随或关闭，不能悬在下一分区。中文、英文、深浅主题均验。 |
| P1 · 小屏 | 390 × 844，工作台与时间轴。 | 页面未出现整体横向溢出，但静音、独听实际按钮约 17 × 19px，配置可视区有限。 | 增大触控热区，建议至少 40 × 40px。软键盘、长文稿、横竖屏均可找到提交和返回入口。 |

**推荐先复现默认路径。** 使用普通账号，只输入下面一句。先审与自动模式都要走，保留项目号、版本、截图和经脱敏的错误码。不要在验收稿补写朝代清单或手工修片。

> 给我一个讲解中国历史朝代更替的视频。

访客已验证的范围包括图片、HTML 和 SVG 草稿分别保留，画幅、时长和风格带入，播放与暂停，第二镜跳到 20 秒，第三镜跳到 40 秒，倍速与时间轴高度切换，三首内置配乐播放、循环区间校验，以及访客登录弹窗返回。以上使用的是示例和访客路径。真实付费合成、登录后生成与扣费、后台配置、换声候选、渲染导出均未验证。没有依据判定生产服务器缺哪一个具体配置。

## 03　产品负责人最后一轮的设计要求

参考站 `https://svganimate.ai/zh/create` 的公开新建页已经实际打开过。公开页把创意输入和少量快捷参数放在上面，下面是按题材筛选的风格预览。用户提供的第 06 张图是进入项目后的编辑状态。验收要分这两个阶段。颜色、字体、品牌和组件视觉继续沿用来塔绘梦的图片产品。

| 状态 | 应该怎样使用 | 代码入口 |
|---|---|---|
| 首页视频 | 两种创作方式有预览，短参数行与主按钮同层。画幅按图片面板做比例图标网格，时长用自动、预设和自定义，风格显示小样，音色可试听。 | `src/components/video/AnimationLauncher.jsx`、`VideoModes.jsx`、`video-modes.css`、`src/components/discover/home.css` |
| 新建页 | 把输入需求作为首要动作，常用参数只显示摘要。未输入时给优质作品与风格选择，点击后能预览、套用或只用风格。上传与付费授权按需展开。 | `src/components/animation/AnimationHome.jsx` 第 170–249 行，`DirectionPicker.jsx`、`src/components/video/VideoDrafts.jsx` |
| 项目工作台 | 建议左侧窄工具条与可收起的配置面板，中间画布和下方时间轴，右侧独立 Agent 对话。素材、样式、声音、项目设置分区。对话底部保留模型、比例、音色和风格的快捷入口。 | `AnimationWorkspace.jsx`、`AnimationStudio.jsx` 第 898、924、966、1101 行，`animation.css`。`ScriptApproval` 在同文件第 70 行开始。 |
| 审稿与成片 | 审稿卡只留镜头数、时长、预计费用、关键异常及确认动作。点摘要打开同一个设置面板。成片换声保留单镜、多选、全片、补缺、试听和候选对比。 | `DirectorSound.jsx`、`VoiceCenter.jsx`、`DirectorBoard.jsx`、`AnimationMixer.jsx`、`ProductionCard.jsx` |
| 窄屏和弹层 | 窄屏用抽屉或分区切换，避免三栏同时缩窄。大屏侧栏可收起。检查焦点、Escape、外部点击、滚动锚点和输入法组合输入。 | `DirectorControls.jsx`、`director-controls.css`、`AnimationTimeline.jsx`、`LaneClip.jsx` |

**组件拆分建议**　保留 `VideoDrafts`、审稿编辑状态与现有命令处理。将参数值和回调提升到会话层，侧栏只读写同一份状态。让 `DirectorSound` 拆成旁白、音乐、音效、字幕四个独立面板。隐藏或卸载面板时停止试听，保留已选参数。`AnimationMixer` 内有本地撤销栈和未保存草稿，切换面板时防止意外重建。高级参数不应该重复出现在对话记录、弹层和侧栏三个地方。

### 用户截图索引

以下是交接包 `evidence/feedback/` 中的文件。截图仅供内部复现与设计对照，部分顶部账号和应用栏已裁去。不要作为公开案例或项目素材发布。

| 图号 | 文件 | 看什么 |
|---|---|---|
| 01 | `01-studio.jpg` | 现有工作台的左侧设置堆叠、中央画布和底部时间轴 |
| 02 | `02-duration.jpg` | 时长长列表挤占输入区 |
| 03 | `03-image-panel.jpg` | 站内图片比例面板的视觉基准 |
| 04 | `04-empty-home.jpg` | 滚动后的弹层、空白背景与审核提示 |
| 05 | `05-voice-block.jpg` | 默认音色不可用及无法开始创作的原始错误 |
| 06 | `06-reference.jpg` | 用户指定的参考编辑器，左侧素材面板、主画布、底部时间轴、右侧对话 |

访客实测截图在 `evidence/qa/`。先对照 `zh-1440-image.jpg`、`zh-1440-video.jpg`、`zh-1440-gallery.jpg`、`zh-1440-library.jpg`，再看 `zh-390-studio.jpg` 和 `zh-390-canvas.jpg`。旧方案的设计稿另在 `docs/assets/video-studio-review/`，优先按本节最新反馈理解布局。

## 04　未提交的开源语音原型

本轮只在以下六个文件里试做了语音引擎。尚未改动前端、Next.js 路由、数据库、管理台、生产 Compose 或线上配置。暂时不要把这个补丁直接发布到生产。接手人可以保留这条实现路线，也可以继续采用现有独立语音节点。

| 文件 | 状态 | 已写入的内容 |
|---|---|---|
| `Dockerfile.tools` | 修改 | 构建时将 `sherpa-onnx==1.12.30` 和 `numpy==1.26.4` 装入单独目录，调用 `voice_pack.py --install`。仍与图片工具共用一个镜像。 |
| `services/image-tools/voice_pack.py` | **未跟踪** | 下载并校验 Kokoro 多语言 INT8 包，定义 12 个声线 ID，生成固定样音和摘要，提供短时子进程入口。脚本尚未运行。 |
| `services/image-tools/app.py` | 修改 | 尝试在启动时读取 `pack.json`，沿用内部鉴权和 `MOTION_LOCK`，增加就绪、试听、合成路由。 |
| `services/speech/kokoro_engine.py` | **未跟踪** | 从独立服务提取模型加载、句子切分、逐句合成、句标和 MP3 编码，尝试兼容两代生成接口。 |
| `services/speech/app.py` | 修改 | 独立服务改为引用共享引擎，仍然依赖原来的独立挂载和准入配置。 |
| `Dockerfile.speech` | 修改 | 将共享引擎复制到 `speech` 构建目标，`review` 目标不变。 |

拟用包为 `kokoro-int8-multi-lang-v1_0`。候选普通话女声为 `zf_xiaobei`、`zf_xiaoni`、`zf_xiaoxiao`、`zf_xiaoyi`，男声为 `zm_yunjian`、`zm_yunxi`、`zm_yunxia`、`zm_yunyang`。英文候选为 `af_heart`、`af_bella`、`am_liam`、`am_michael`。这些是代码里的映射，尚无任何一条完成真实试音、人工评审或上架。项目里的 3 首 CC0 音乐和 12 个音效不能替代人声库。

| 草案内部路由 | 约定 | 尚缺的接入 |
|---|---|---|
| `GET /studio-voice/ready` | `engine`、`format`、`marks`、`voices`、`samples`、`revision`、`busy` | 应用侧按节点版本和白名单判断能力。不能用旧 `/capabilities` 代替。 |
| `GET /studio-voice/sample/{voice}` | 预制 MP3 | 应用服务端代理或审核时复制进现有样音存储，校验长度、摘要和对应模型版本。浏览器不得直连工具服务。 |
| `POST /studio-voice/v1/audio/speech` | 输入 `model=kokoro`、`voice`、`input`、`speed`、`response_format=mp3`。返回 MP3 和 `X-Speech-Marks` | 尚未连通动画目录、报价、合成准入、试听复用、正式录制与失败恢复。 |

### 接通前的技术风险

1. **服务边界。** 已提交的独立节点使用 `/ready` 和 `/v1/audio/speech`。原型在工具服务上多一层 `/studio-voice`。`animation-sound.js` 的 `speechNode` 使用相对路径 `ready`，`voice.js` 使用根地址拼接。若继续原型，应在服务端固定内部地址和认证，隔离管理台可编辑的外部地址。严禁把 `STUDIO_TOOLS_KEY` 放进浏览器、普通供应商表单或用户可见报表。
2. **资源与发布。** 当前草案在 tools 构建阶段下载权重并生成 12 条样音，任一步失败都可能连带阻断图片工具镜像。每段重新加载模型，会与媒体检测共用串行锁。应对比独立节点与可选内置包，测 amd64、arm64 构建、内存峰值、冷启动、九段串行时间和长文本。`STUDIO_VOICES_DISABLED` 目前只在 Python 中读取，`compose.prod.yaml` 未传给 `tools`。即使运行时关闭，也不会跳过镜像构建阶段。
3. **超时。** 试听合成请求约 35 秒，工具端子进程允许最多 100 秒，另有排队等待。统一预算并保留回执。请求已发送但结果未知时禁止盲重试。核对同一账号并发取回只扣一次。
4. **分发与质量。** 核验压缩包目录、SHA-256、`model.int8.onnx`、词典、中文数字规则、eSpeak 数据及各项许可证。明确权重和音色的再分发范围。自动解码有声只说明文件可用，不能代替中英文人工听审。别把“打包成功”写成“审核通过”。
5. **实际可用性。** 历史发布版 `animationVoiceLibrary` 只读取已启用并满足条件的数据库通道。原型没有写入 `ModelProvider`，也没有新增内置目录适配。即使把这 6 个文件全部部署，默认音色仍可能为空。

## 05　最快的故障定位路径

### A　为什么默认音色挡住创建

1. 从已授权普通账号的工作台查看 `GET /api/animation/agent?catalog=1` 的 `models`、`voices`、`backgroundReady`。只留脱敏后的数量、语言、价格、能力标志和错误码。核对所选导演 `audioInspection`、`nativeVoice` 和审核过的原生声线。
2. 检查 `/zh/admin/studio-tools` 的 TTS 开关以及 `/zh/admin/providers` 的语音通道。现有表单在 `src/app/[locale]/admin/providers/_SpeechFields.jsx`，实测和审核入口在 `src/app/api/admin/providers/speech/route.js`。用户报告“设置不了”，尚未查明是入口、角色权限、保存校验、节点或审核流程哪一环。用有权账号实走一次并记录失败步骤。
3. 查 `src/lib/domain/studio/animation-sound.js` 中 `voiceOffer`、`animationVoiceLibrary`、`libraryChannel`、`preflightSpeech` 和 `speak`。检查发布指纹、可见音色、默认 ID、灰度和配额。`speech-proof.js` 要求全部可见音色均有当前有效的审核记录，`speech-preview.js` 还要能读到样音对象。
4. `src/lib/video/speech-selection.js` 的 `chooseSpeech` 找不到匹配语言的库音色时会保留 `auto`，`speechReady` 拒绝 `auto`。`AnimationHome.jsx` 第 72、119 行因此阻止创建，`animation-sound.js` 第 145 行起也会拒绝未解析的自动选项。直接删除前端校验仍然无法生成有声片。另查已验证的原生音色能否作为明确展示并确认的选项，不能自动换成另一个付费说话人。
5. 建议提供独立的「音色库」管理入口，能发现开源声线、批量导入、免费试听预制样音、选择中英文默认、审核发布、停用和诊断。把当前不可用的具体原因显示给管理员。用户侧在新建、审稿、成片都能浏览和试听同一目录。自动模式的客户端选声与 `createAnimationSession` 的 `recommended` 服务端复核须一致。
6. 音色服务不可用时，界面应提供清晰的恢复选项。可以先实现经用户明确确认的“仅做画面和字幕，稍后配音”。如果要新增“仅生成分镜，等待音色”，需单独处理审稿状态与后续授权，不能对有声需求直接写 `waived=true`。

### B　为什么首页和模板库同时为空

- `src/lib/video/film-templates.js` 有 24 套配方，18 套 HTML、6 套 SVG，8 个分类。`film-art.js` 负责预览与工程生成。`src/lib/domain/studio/film-catalog.js` 对无记录或版本不一致的配方返回默认未上架状态，公开目录只保留同版、已审核、已上架且中英封面有效的条目。
- 检查 `/zh/admin/film-templates` 的每项版本、封面状态、授权与展示位置。`film-posters.js` 通过独立渲染服务截取中英文实际画面。`src/app/api/admin/film-templates/route.js` 发布前还会校验两张对象和配方依赖。优先核实渲染节点、存储、审核与上架记录。
- `DiscoverHome.jsx` 从同一接口加载，`HeroWall.jsx` 在作品列表为空时没有视频格子，`FilmGallery.jsx` 和工作台模板库也受影响。即使有作品，也要核验 `wall`、`starter`、`featured` 和类别，不能只看总数。
- 建议把运营案例与可直接使用的自有基础配方分开管理。先确认权利并生成可交付的随版样片与封面，提供新安装的初始化或发布流程。运营明确撤下的作品不得被默认回填。`copyFilmTemplate` 在 `animation-agent.js` 第 399–430 行有独立的事务校验，任何新目录方案都要同时处理详情、同款复制、版本和署名，避免只修展示。
- 回归现有 `tests/unit/video-studio-upgrade.test.mjs` 和 `video-studio-remix.test.mjs`。两者已对空目录、撤下、版本与封面设有约束。新增内置作品时区分来源并补测试，不要删除旧保护。

## 06　已有实现与必须保护的关系

| 模块 | 真实数据流和可复用能力 |
|---|---|
| 动画工程 | `src/app/api/animation/agent/route.js` → `src/lib/domain/studio/animation-agent.js` → `AnimationSession`、`AnimationRun`、`AnimationFile`。HTML 使用 `timeline.json` 和 `scenes/N.json`，SVG 使用 `animation.svg` 和 `score.json`。历史 HTML 兼容读取。 |
| 导演和任务 | `stepAnimationSession` 由前台和语言 Worker 共用，版本、步序、租约和后台授权共同控制推进。脚本审核、局部重绘、换声候选、暂停和待结算已有实现。切换界面不能形成第二条制作循环。 |
| 声音与积分 | `voiceStep` → `speak` → 媒体检测、对象存储 → `commitReceipt` → `settleStep` → `chargeStep`。按 `runId:eventSequence` 幂等结算，关联 `CreditLot`、`CreditTransaction`、`AnimationCharge`。`SpeechAudition` 独立结算，复用记零积分 `VideoOperation`，不另扣费。 |
| 普通视频 | `StudioDocument`、`CreationRun`、`CreationStep`、`TryOn`、`GenerationAttempt`、`CreditReservation` 为另一条链路。后台统一查，不能把一段旁白或一次尝试算成一部新视频。 |
| 编辑与交付 | `AnimationDraft` 保存未应用的编辑。按 `shotId` 局部修改和重排。`audio-plan.js`、`animation-media.js`、`animation-templates.js` 和 `src/workers/animation-audio.mjs` 共同决定站内、离线、分享与 MP4 的声音时间。 |
| 运营 | `/zh/admin/video-records` 提供上线配置检查、项目版本、调用、独立试听、净扣费与冲正记录。`/zh/admin/music` 管理曲库。新音色入口要接 `AdminNav.js` 与 `AdminModules.jsx`，权限仍由服务端校验。 |

## 07　建议开发顺序与验收

1. **先复现并记录现状。** 固定普通账号和有管理权限的测试账号，核对目录、站点开关、部署 SHA 和服务就绪状态。保留图片态、视频态、新建页、成片页及后台的同尺寸截图。先给出三处具体阻断原因和一张新布局稿。
2. **跑通一条有声生成。** 选定语音部署方式，验证一个中文默认和一个英文默认可试听、核价、合成、保存、复听及导出。复测已付试听、重试、余额不足和音色下架。再扩到其余候选声线。保留真实费用与失败记录。
3. **建立模板供给。** 从一个已核权模板跑通双语封面、发布、首页、详情、做同款、只用风格和撤下，再覆盖六类入口、24 个模板。不能用图片平移充当动态作品。
4. **按图 03、06 重构交互。** 新建与编辑分开设计，先做统一的侧栏状态与参数面板，再迁移声音、素材、模型和风格，最后收紧聊天区域。检查 `1440 / 1280 / 1024 / 390`、中英、深浅色、键盘、触屏和弱网。打开设置不应使时间轴跳回 0 或让用户丢稿。
5. **按原方案做 V01–V12。** 历史题只用第 02 节原句，目标约 60 秒，九镜是示例，不能硬编码。验证完整旁白、字幕同步、朝代先后与并存、镜头差异。只改第七镜后对比其他画面、声音和账单，再做单镜及全片换声、旧版恢复、离线 HTML、分享和 MP4。历史、科普、产品、SVG 各独立生成至少 3 次，保留全部样本。5 名新用户至少 4 人独立完成关键操作。具体证据格式见验收手册。

### 环境与发布注意事项

- 项目 `AGENTS.md` 限制本机默认只做改动文件的轻量静态检查，串行执行。未经当次明确许可不构建、不启动服务或测试设施、不安装依赖、不运行测试套件。写 Next.js 代码前先看 `node_modules/next/dist/docs/` 对应指南。高资源验证放在获准的 CI 或独立环境。
- 上一版含 14 个迁移，最后两个为 `20261213130000_reusable_auditions` 和 `20261213140000_audio_shelf`。本轮语音草案没有新增迁移。生产库实际应用情况未知。`scripts/deploy-update.sh --tools` 会执行迁移并更新 tools，交接时没有调用部署脚本。
- 主站使用 `compose.prod.yaml` 与 `.env.production`。已提交的独立服务示例见 `compose.video-nodes.yaml`、`compose.creation-export.yaml`、`services/speech/README.md`、`services/speech-review/README.md`。不要在小型 Web 主机上直接试跑模型或渲染。私有服务走内网，密钥由部署环境注入。
- 对照 `video-node-status.js` 核实媒体 `speechInspection=2`、`musicMaster=2`、`audioWaveform=1`，渲染 `mix=3`、`review=2`、`indexedAudio=true`、`frames=true`。检查语言心跳 `animation-language-v1` 和导出心跳 `animation-mp4-worker-v5`。媒体就绪不代表音色已经上架。
- `main` 推送会触发镜像工作流，CI 另行触发。建议在开发分支上核实打包和数据库兼容性，再按本次发布授权处理。生产付费调用、发布、补偿和用户数据操作需明确授权与范围，脱敏后留证。

## 08　资料与交付清单

| 文件 | 用途 |
|---|---|
| `docs/video-studio-product-review-2026-12-13.md` 及 `output/pdf/video-studio-product-review-2026-12-13.pdf` | 原 17 页产品目标与验收标准。以最新用户反馈补充、修正布局要求。 |
| `docs/video-studio-implementation-2026-12-13.md` | 各轮技术实施记录，第 1–2 节可快速理解系统，第 5 节含迁移顺序。它记录开发历史，不能证明线上状态。 |
| `docs/video-studio-acceptance.md` | 验收清单、部署条件与脱敏证据说明。 |
| `tests/unit/video-studio-*.test.*`、`tests/integration/video-studio-accounting.test.mjs` | 组件、编辑、语音、积分和队列回归用例。执行结果待确认。 |
| `tests/deployment/video-assets.mjs`、`video-mix-smoke.mjs`、`video-studio-evidence.mjs` | 在独立环境校验素材、混音和真实交付文件。检查工具不能替代人工观看和听辨。 |
| `public/video/` | 13 个 Fluent 插画、3 首 CC0 配乐、12 个 CC0 音效及来源和校验清单。使用时继续核对单项授权。 |

### 可直接转发给下一位开发者

> 请先读交接文档并对照图 01、03、05、06。基线为 `8ed1390`，原工作区另有 6 个语音原型文件，换机器请使用交接包内的补丁。当前三项优先工作是让普通用户能用真实默认旁白开始创作并让管理员能管理音色，解决首页和工作台没有可用作品的问题，把配置从 Agent 对话移入可折叠侧栏。保留现有账务、版本、授权与恢复机制。每项交付请附真实用户路径、前后截图、样片或脱敏账单，并标明哪些未验证。不要把示例播放当作真实生成验收。
