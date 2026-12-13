# 开源模板改编清单 · 2026-12-13

原有 24 项保留，本次新增 12 项 HTML、12 项独立 SVG。全新数据库预期共 48 项（30 HTML / 18 SVG），不是对任何线上环境的断言。下架、缺海报、未审核和旧版运营记录不回填。目录请求失败时保持失败提示，底色不冒充可用模板。

## 来源和变更

以下为固定提交；`src/lib/video/open-films.js` 逐项记录原文件链接、作品名或函数名、作者及许可。上游 LICENSE 原文位于 `public/video/open-films/<仓库名>.txt`。这些模板是本地改编，非原作者背书，也不是直接运行的上游页面。

| 代码上游（固定版本） | 许可证 | 本地 ID | 改编说明 |
| --- | --- | --- | --- |
| [nexu-io/html-video](https://github.com/nexu-io/html-video/tree/ae9a8cd3a7ec07daaf36d91e5f8ae020f971b631/templates) | Apache-2.0 | `reel glitch liquid` | 仅取 NOTICE 中列为原创且各自 YAML 标记 Apache-2.0 的 light-leak-cinema、glitch-title、liquid-bg-hero。胶片、错版字、四色光场改为本地矢量分镜。未使用目录中的第三方衍生项目。 |
| [2 Boys From Town](https://github.com/2boysfromtown/hyperframes-motion/tree/9cafc71ceb82db7d2c669ca02f14fb5ade254ac8/skills/hyperframes-motion/templates) | MIT | `soda lens tempo voyage` | 广告、产品发布、动态排版、品牌故事重排为三镜；重绘罐身、镜头和纸飞机，不包含原品牌与脚本。 |
| [React Video Editor](https://github.com/reactvideoeditor/hyperframes-templates/tree/089f6757fba78a9f816869d8b7ed8ef7989a81ba/templates) | MIT | `rings compare inbox gauge ranked` | 将图表、卡片组件改为完整三镜示例，站内数值轨道代替独立播放时钟。环形、仪表、排行可改百分比及来源；双折线为固定教学示意。 |
| [kmikeym](https://github.com/kmikeym/motion-backgrounds/tree/3692b3b3635837b2f865cd8d7b5d1d7f13fe6232/examples) | CC0-1.0 | `sunset aurora scanner starscape` | 透视地面、四色网格、蓝图和星空的 CSS 效果转为 SVG 图形、图案及 SMIL。 |
| [Animora contributors](https://github.com/itsrajverma/animora/blob/5866ed2193ef19b53986ecfb46164df88134cdbe/src/model/templates.ts) | MIT | `heartbeat chime dial daynight seal morph` | 心跳、铃铛、时钟、开关、描边和形变例程转为独立 SMIL，可改色、重定时。 |
| [Water (WaterTian)](https://github.com/WaterTian/svg-motion-cookbook/tree/c6e80da87bfcca69653fec66e1365f23f0e7e215/examples) | MIT | `ribbons reveal` | 沿用错峰和裁切的关键时点，重绘斜向色带和可编辑字标。 |

所有上游图片、音频、字体、跟踪脚本、外部依赖均未引入。三镜旁白为本地中英文稿，未合成或授权扣费。署名与许可从本地固定映射读取，随工程署名写入离线 HTML、SVG 说明及 MP4 的 comment 元数据。运营版仍需在管理台逐套核实。批量截帧只处理已接管且符合原条件的条目；接管单条仍会撤下基础版，审核发布后才恢复运营版。

## 待验收（不可用静态校验代替）

- 在获准环境串行执行 `video-studio-open-films`、`video-studio-foundation`、`video-studio-remix`、`video-studio-upgrade` 对应用例。浏览器中分别检查空库、单条撤回、运营封面失效、全撤回、网络错误。中英首页及工作台「开源改编」应能筛出同一批可用条目。桌面及移动检查滚动衔接、低动态偏好、暗亮主题、静态图和悬停动效。
- 选择 `soda` 编辑第 2 镜、`rings` 填 0/100/37 并改来源、`reveal` 填带 & 的字标并换色。相同配方预览、复制和导出对帧，核验字幕、乐谱、授权说明及独立工程。无意图生成旁白时不可扣费。
- 另用普通账号从空白开始做历史讲解，录制默认语音，核听中间与片尾、检查 MP4 和积分流水；模板复制不作为从零生成证据。另见 `video-studio-acceptance.md`。
