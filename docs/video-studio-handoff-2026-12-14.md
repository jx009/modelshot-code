# 来塔绘梦视频工作台 · 开发交接

2026 年 12 月 14 日 · 内部使用 · 产品尚未验收

**接手后先用同一版影片、同一时间点核对预览和导出，再接入暂停帧修改，最后按完整创作流程验收工作台。** 本轮已阅读产品负责人提供的四张截图、检查相关代码并在原电脑安装设计 skill。负责人随后要求停止开发并交接。本轮没有改动业务代码，预览问题、暂停帧修改和整体界面重设计均待实现。

## 1. 先拿对工作树

| 项目 | 交接时的状态 |
| --- | --- |
| 本地仓库 | `C:\jxProject\modelshot-code`，分支 `main` |
| 本地 HEAD | `f89f12f91948bdd9406a20334241b7a634e39d15`，提交主题涉及工作台、管理台控制的豆包旁白和 48 个模板 |
| 未提交工作 | 当前工作树另有部署、试听、分享、按需补镜、取消固定步数限制等改动，包含未跟踪的新文件。仅克隆 HEAD 或仅复制 `git diff` 都会遗漏内容。 |
| 本次附件 | 交接文档及四张原始截图。未包含仓库、代码补丁、原始工程、导出 HTML、数据库或生产配置。跨机器接手需另外交接当前工作树中的代码和新增文件。 |
| 上一份资料 | 仓库 `docs/video-studio-handoff-2026-12-13.md` 和旧交接包 `START-HERE.html` 中的六张对标图可用于了解历史。旧基线 `8ed1390` 及当时的语音补丁已过时，不要在当前工作区重复应用。 |

先阅读根目录 `AGENTS.md`，用 `git status -sb`、`git rev-parse HEAD` 和目标文件的 `git diff -- <路径>` 核对状态。保留所有未提交内容，不做破坏性 Git 清理。本次没有提交或推送，也未检查线上版本。负责人明确要求优先查看本地代码，线上部署可能落后于工作树。

**资源限制**　只做轻量、串行、限定到改动文件的静态校验。未获本次明确许可，不运行构建、测试套件、项目依赖安装，不启动开发服务或测试基础设施。写 Next.js 代码前先读 `node_modules/next/dist/docs/01-app/01-getting-started/` 下相关指南，重点是 `05-server-and-client-components.md`、`11-css.md`、`15-route-handlers.md`。浏览器验收、真实生成和计费检查安排在获准的环境或 CI。

## 2. 四张最新截图

四张图来自产品负责人，保留原尺寸。请在内部查看，含项目内容及账号余额，勿公开发布。点击图片链接可查看原图。

| 截图 | 应关注的内容 |
| --- | --- |
| [01 · 工作台全貌](../tmp/video-studio-handoff-2026-12-14/01-studio.png) | HTML · V4 · 16∶9 · 1280 × 720 · 60 秒。工作台显示 `0:37`，第 6 镜，右侧「唐」和「618 年」只显示一部分。 |
| [02 · 独立 HTML 播放器](../tmp/video-studio-handoff-2026-12-14/02-export.png) | 播放器显示 `40.1 / 60.0s`。右侧有完整「唐」和「907 年」，左右两段画面之间有明显分界。 |
| [03 · 左侧创作对话](../tmp/video-studio-handoff-2026-12-14/03-chat.png) | 大封面、重复状态和积分、原始音色 ID、四个拥挤的参数按钮、制作记录与脚本摘要的层级。 |
| [04 · 画布与时间轴](../tmp/video-studio-handoff-2026-12-14/04-timeline.png) | 观察播放头、当前镜、工具条、两处导出入口、常驻的剪辑说明，以及左右区域占用的空间。 |

第 1、4 张显示的时间只有整秒。第 2 张时间更晚，画面年份也不同，可能涉及第 6、7 镜之间的转场。**现有证据不足以判断「唐」被裁切的根因。** 需要取得同一版本工程或可复现的导出 HTML。原图对应标题「王朝为何分了又合？」，共 9 镜。拿不到原片时可用含边缘文字、滑动转场的最小工程复现，记录它与用户原片的差别。

## 3. 预览显示异常怎么查

1. 在同一版本上固定 `37.0s`、`40.1s` 及实际切点前后各一帧。记录工程宽高、原始秒数、分镜起止、镜内时间、转场类型、浏览器缩放和播放倍率。工作台计时目前向下取整，不能通过 `0:37` 确定具体帧。
2. 核对 `src/components/animation/AnimationPreview.jsx` 中的 `ResizeObserver`、`artwork`、`seek`、`time` 消息和 `active`。现有实现已经用原始宽高创建沙箱 iframe 并按可用宽高的较小比例缩放。检查 iframe 实际视口、外框、内边距、缩放、平移滚动位置，以及工具开合后是否残留裁剪。保留沙箱隔离。
3. 在 `src/lib/domain/studio/animation-templates.js` 对照 `HTML_RUNTIME`、`sceneDocument`、`draw`、`previewDocument` 和 `standaloneDocument`。独立播放器与工作台各有外层适配逻辑。检查 `slide`、`fade`、分段 `from/rate`、布局变换与真实时间。文字越界检测目前按镜头时长的 65% 抽样，可能漏掉移动中的文字。
4. 对照 `src/lib/video/animation-media.js` 的 `prepareAnimation` 和 `src/lib/domain/studio/animation-agent.js` 的 `projectView`，确认使用相同版本、素材、字幕和脚本。若同帧两端都裁切，检查镜头源码和生成构图。若仅工作台裁切，定位外框或时钟差异。区分正常转场与静态内容溢出，避免用全局缩小画面掩盖问题。
5. 修复后提供同帧对照图，覆盖左右面板开关、适应画布、放大再复位、全屏、横竖画幅。确认点选图层坐标、导出和分享页播放都正常。

## 4. 暂停后直接让 AI 修改当前画面

**目标体验**　用户在第 6 镜暂停，输入框自动出现可取消的「当前帧 · 00:37.2 · 第 6 镜」引用，时间以实际值为准。输入“把右边的唐往左移一点，年份也要完整显示”，确认修改范围和费用后生成候选版。能在同一时刻对比并选择应用或保留原版。默认只改所在镜头的画面，保持其他镜头、旁白、配乐、字幕和时长。这里的时间用于定位动画内容，修改可能影响这一镜的多个连续帧。

以下是接入建议，接口尚未实现。

| 环节 | 代码位置和注意事项 |
| --- | --- |
| 捕获准确位置 | `AnimationPreview.jsx` 中的 `toggle`、`seek`、`onMessage` 和 `useImperativeHandle`。主动暂停以后以 iframe 回报的最终时间为准。相同时间的重复消息会被 `HTML_RUNTIME.report()` 过滤，拖动落点也需处理。避免每个播放进度事件都更新整个工作台。 |
| 引用与范围 | `AnimationStudio.jsx` 的 `selectShot`、`send`、`command`、`editScene`、`an-composer`。点击引用可跳回该帧，可移除或切回全片。恢复播放、换版本、切镜、明确多选时清理旧引用。初次载入、自然结束、后台隐藏和试听导致的自动暂停不要误挂引用。 |
| 指令优先级 | 先检查 `src/lib/video/edit-intent.js` 的 `editIntent` 和 `src/lib/video/animation-media.js` 的 `sceneRequest`。显式指定分镜、全片、多选、素材、换声、字幕、配乐、画幅及剪辑命令要保留。`editIntent` 现有 `action: "frame"` 表示改画幅。建议给暂停帧单独命名 `frameRef`。无效引用应提示重新定位，不能悄悄改全片。 |
| 前后端契约 | `src/app/api/animation/agent/route.js` 的 `message` 采用严格 Zod 校验。建议沿用 `runId`、`revision`、单个 `shotIds`，增加 `frameRef` 存原始秒数。`postAnimationMessage()` 校验所属用户、版本、已完成且未锁定的分镜与时间范围，用服务端 `timeline(files)` 推导镜号及局部时间。切点归属、片尾、过期版本、未结算状态都要明确处理。 |
| 让模型获得画面 | `src/lib/domain/studio/animation-agent.js` 的 `stepAnimationSession()` 已有 `reviewSamples` 与 `renderProject(userId, session, files, [time])` 通道。建议在首次修改请求按能力和配置渲染原版该帧，随镜号、局部时间及目标源码上下文给支持视觉的模型。无识图能力或渲染失败时，明确提示只能依据时间和工程内容修改。不要把图片内容当成指令。 |
| 版本与账务 | 沿用 `animation-project.js` 的 `onlyScene`、`applyToolCalls` 和候选版机制。仅持久化必要的引用元数据，不把 JPEG 或 base64 保存到聊天历史。避免每步重复传图和计费，保留原有价格确认、暂停、幂等结算、失败恢复。检查候选版自查是否能对齐用户指定时刻。 |

优先覆盖已完成且有可编辑分镜的 HTML 工程。SVG、旧版工程、缺失镜头和锁定镜头要有符合实际能力的提示。`ShotPoster.jsx` 目前取单镜 65% 处，直接复用会把其他时刻的图当成当前帧。没有准确缩略图时可先显示时间和镜号。

## 5. 工作台整体设计要求

负责人要求整体优化，保留来塔绘梦图片端的视觉语言、品牌橙色、输入框、画幅选择器、参数胶囊和弹层。可参考 [SVGAnimate 编辑器](https://svganimate.ai/zh/create) 的实际操作。原电脑已安装 [taste-skill](https://github.com/leonxlnx/taste-skill)，本地文件为 `C:\Users\17519\.codex\skills\taste-skill\SKILL.md`，名称为 `design-taste-frontend`。优先采用其统一视觉系统、真实作品呈现、按钮反馈、键盘焦点和小屏可用性原则。沿用项目已有组件，不需要给编辑器增加营销页内容。

| 区域 | 优先处理 | 入口文件，位于 `src/components/animation/` |
| --- | --- | --- |
| 左侧对话 | 收紧作品摘要，封面与标题同排。制作记录可展开，状态、积分只呈现一次。通过音色目录显示名称，缺失时用可读的通用名称。突出输入与当前帧引用，减少常驻设置。 | `AnimationStudio.jsx`、`ProductionCard.jsx`、`DirectorBoard.jsx` |
| 中间画布 | 画布和时间轴占主要空间。整理分镜与预览切换、版本、代码、分享、导出等入口，避免重复主操作。保留下载 HTML、字幕、逐字稿、许可等功能。 | `AnimationWorkspace.jsx`、`AnimationPreview.jsx`、`ExportPanel.jsx` |
| 播放与时间轴 | 分组播放、定位、循环、倍率、缩放和剪辑。快捷说明按需展开。区分播放头、当前镜、多选、锁定和缺失状态。检查拖边、静音与独听热区。 | `AnimationTimeline.jsx`、`TimelineClips.jsx`、`ShotPoster.jsx` |
| 右侧工具 | 仅保留窄工具条。点击素材、音色、配乐、音效、字幕、风格或高级设置时打开可关闭的浮动模块。画布随开关重新适配，播放位置、输入和未保存参数保持不变。 | `AnimationWorkspace.jsx`、`AnimationMixer.jsx`、`VoiceCenter.jsx`、`DirectorSound.jsx`、`DirectorControls.jsx` |
| 全局细节 | 统一边距、控件高度、圆角、悬停与焦点状态。验证中文、英文、深浅主题和减少动态效果。手机上软键盘打开后仍可返回、发送、关闭工具。工作台样式避免污染共用播放器。 | `animation.css`、`inspector.css` |

## 6. 需要保留的既有工作

这些条目描述当前代码或已确定的产品方向，真实运行效果仍需验证。

- **旁白和模板**　当前方向为火山引擎豆包 3.0 与 2.0，由管理台选择模型，用户选择音色。已取消 Kokoro 路线。无稿试听统一为“您好，欢迎使用来塔绘梦”。HEAD 包含 48 个模板相关实现，实际可见数量须按部署环境验证。
- **分享**　未提交改动含 `src/app/[locale]/share/`、`src/app/api/video/share/`、`src/components/video/VideoShare.jsx` 及 `film-share.js`、`video-share.js`。验证链接免登录播放、登录创作入口、到期和撤销。注意 `AnimationPreview` 的 `watch`、`demo` 及候选版共用场景。
- **补生成与步数**　当前工作树已移除固定 Agent 步数停止条件，保留连续无进展保护。`fillShots` 用于选中未完成镜头单独补画面。保留原有声音、已完成镜头和未选待办。重点看 `src/lib/video/production-revision.js`、`animation-agent.js`、`animation-project.js` 和 `tests/unit/video-studio-fill-shots.test.jsx`。
- **部署**　保留 `.env.production.example`、`compose.prod.yaml`、`docker/animation-render/` 现有改动。此前服务器单独拉取 `jxthdy/modelshot:animation-render-latest` 成功，用户当时的 `.env.production` 中 `ANIMATION_RENDER_IMAGE` 仍指向 `jx009`，覆盖了 Compose 默认值。后续实际部署状态未确认。勿记录密钥或将生产环境文件放入交接包。

## 7. 完成后应交付的验收证据

- [ ] 同一版本在工作台和独立 HTML 的同帧截图，标明时间、镜号、画幅、缩放与面板状态，附裁切根因和修复说明。
- [ ] 从暂停到发送，再到候选版对比、应用和撤销的录屏或截图。验证移除引用、跨镜、显式选择、锁定、版本过期、无视觉模型等情况。
- [ ] 桌面 1440、1024 和移动 390 宽度的改版前后截图，覆盖对话、画布、时间轴、分镜、工具开关、软键盘及分享观看页。
- [ ] 普通账号真实生成一条带默认中文旁白的视频，检查导出有声且音画同步。对照修改前后的其他镜头、音轨和脱敏积分流水，验证暂停、重试、单镜补生成没有重复扣费。
- [ ] 列明实际执行的校验、环境、版本与仍未验证项。当前交接只完成截图归档和代码阅读，尚无本轮浏览器复现、生成样片、声音检查或积分流水结论。
