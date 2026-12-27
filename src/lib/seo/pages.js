// 固定页面的标题与描述，键为去掉语言前缀后的路径。index: false 表示登录后的个人页面，不进搜索结果。
export const PAGE_META = {
  "": {
    zh: ["来塔绘梦 - AI 视频制作、图片生成、电商套图与 PPT", "用来塔绘梦把文章和逐字稿制作成带配音的动画视频，预览教学、地图和数据动画模板。也可以生成 AI 图片、电商详情页与可编辑的 PPT。"],
    en: ["Letai Draw - AI Video Maker, Images, Product Visuals and Slides", "Turn articles and scripts into narrated videos. Preview animation templates, generate images and product visuals, and create editable slide decks."],
  },
  "/commerce": {
    zh: ["AI 电商套图制作 - 商品主图与详情页在线生成", "上传商品原图并填写卖点，AI 先策划整套图片，再逐张生成主图、卖点图和细节图。每张都能单独修改和重做，支持中文与英文文案。"],
    en: ["AI Product Image Sets for Online Stores", "Upload a product photo and your selling points. AI plans the full set, then generates hero, benefit and detail images one by one, each editable on its own."],
  },
  "/studio-v2": {
    zh: ["AI 图片生成与编辑画布 - 文生图、扩图、抠图", "在一张画布里完成 AI 生图和改图：文字生成图片、参考图编辑、扩图、局部修改、智能消除、抠图与图片翻译，历史版本都保留。"],
    en: ["AI Image Generator and Editing Canvas", "Generate and edit images on one canvas: text to image, reference editing, expand, local edits, erase, background removal and image translation."],
  },
  "/creation": {
    zh: ["AI PPT 生成 - 输入主题自动规划大纲与排版", "输入主题，AI 自动规划 PPT 大纲、版式和配图，生成后可以逐页编辑并导出 PPTX。"],
    en: ["AI Presentation Maker - From Topic to Slides", "Type a topic and AI plans the outline, layout and visuals. Edit the deck page by page and export it as PPTX."],
  },
  "/video": {
    zh: ["AI 视频制作 - 文字、文章与逐字稿生成动画视频", "输入创意或导入 PDF、Word、Markdown 稿件，选择严格照稿或总结改编，用 AI 编排分镜、旁白与字幕，制作科普动画、教学视频和产品演示。"],
    en: ["AI Video Maker - Turn Ideas into Motion", "Describe an idea, choose a style and create animations and videos with AI, then refine visuals, voiceover and music in the workspace."],
  },
  "/projects": { index: false, zh: ["我的项目", "查看和继续编辑你的创作项目。"], en: ["My projects", "Open and continue your projects."] },
  "/assets": { index: false, zh: ["我的素材", "管理你上传和生成的素材。"], en: ["My assets", "Manage your uploaded and generated assets."] },
  "/animation": { index: false, zh: ["动画创作", "打开视频工作台，继续创作动画。"], en: ["Animation", "Open the video workspace to continue your animation."] },
};
