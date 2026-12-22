import { FEATURE_LINKS } from "./feature-links.js";

// 功能介绍页正文。只写产品里确实有的能力；模型效果、价格和名额会变，不要写成承诺。
// tool: 主按钮打开的工具；category: 展示哪一类公开作品，没有对应作品时为 null。
const CONTENT = {
  "ai-product-images": {
    tool: "/commerce", category: "commerce",
    zh: {
      title: "AI 电商主图生成 - 商品详情页套图在线制作",
      description: "上传一张商品原图，填写卖点，AI 先策划整套图片，再逐张生成主图、卖点图和细节图。支持淘宝、亚马逊和 Shopify，单张不满意可以单独重做。",
      heading: "AI 电商主图与详情页套图",
      intro: "上传一张商品原图，写清卖点和使用场景。来塔绘梦会先策划整套图片要讲什么，再逐张生成主图、卖点图和细节图。哪一张不满意，就只改哪一张。",
      action: "开始制作套图",
      uses: [["新品上架", "还没有安排拍摄时，先用商品原图做出一套主图和详情页。"], ["多平台铺货", "策划时选择淘宝、亚马逊或 Shopify，文案可选中文或英文。"], ["统一店铺风格", "附上一张风格参考图，让整套图保持同一种视觉方向。"]],
      steps: ["上传清晰、主体完整的商品原图，需要时再加一张风格参考图。", "填写商品名称和卖点，材质、尺寸、适用人群可以按需补充。", "查看 AI 给出的整套方案，修改每张图的标题、文案和画面。", "确认所需积分后生成，完成后下载图片，或到画布里继续修改。"],
      faq: [["一套最多可以做几张图？", "一个项目最多 10 张。每张图独立生成，可以只生成其中几张。"], ["商品外观会被改变吗？", "生成时会参考你上传的原图，但 AI 仍可能改动细节。上架前请对照原图检查外观、文字和尺寸。"], ["没有写卖点可以直接生成吗？", "可以先用商品名称开始。资料越具体，方案越准确；不确定的信息不要填写，避免出现在图片文案里。"]],
    },
    en: {
      title: "AI Product Images - Store Listing Sets from One Photo",
      description: "Upload one product photo and your selling points. AI plans the full set, then creates hero, benefit and detail images for Taobao, Amazon or Shopify. Redo any single image.",
      heading: "AI product images for online stores",
      intro: "Upload one product photo and describe its selling points. Letai Draw plans what the full set should say, then generates hero, benefit and detail images one by one. Only redo the ones you want to change.",
      action: "Create an image set",
      uses: [["New listings", "Build a first set of listing images before a photo shoot is arranged."], ["Several marketplaces", "Choose Taobao, Amazon or Shopify when planning, with Chinese or English copy."], ["A consistent look", "Add a style reference so the whole set follows one visual direction."]],
      steps: ["Upload a clear product photo, plus a style reference if you have one.", "Enter the product name and selling points. Add material, size or audience as needed.", "Review the plan and edit the title, copy and scene of each image.", "Check the credits required, generate, then download or keep editing on the canvas."],
      faq: [["How many images can one set include?", "Up to 10 per project. Each image is generated separately, so you can create only the ones you need."], ["Will my product look different?", "Your photo is used as the reference, but AI can still change details. Compare every image with the original before publishing."], ["Can I start without selling points?", "Yes, a product name is enough to begin. More detail gives a better plan. Leave out anything you are not sure about."]],
    },
  },
  "ai-poster": {
    tool: "/studio-v2", category: "poster",
    zh: {
      title: "AI 产品海报生成 - 在线制作营销海报",
      description: "用一段描述生成产品海报和活动主视觉，可以附参考图、选择横版或竖版比例，再用改字和局部修改调整细节。附公开海报作品和完整提示词。",
      heading: "AI 产品海报生成",
      intro: "写下产品、画面和想要的标题，就能得到一张完整的海报。生成后可以替换文字、修改局部，或者换一个比例再做一版，不用从头开始。",
      action: "开始做海报",
      uses: [["新品与促销海报", "突出产品主体，配合标题和光影，做出广告感的画面。"], ["活动主视觉", "先定一张主图，再按社交平台需要的比例延展。"], ["品牌风格尝试", "同一个产品换几种风格对比，再决定正式方向。"]],
      steps: ["描述产品、场景、光线和色调，标题文字用引号写明。", "需要保留产品外观时，附上产品图作为参考。", "选择比例和生成张数，对比几张结果后留下最合适的一张。", "放大检查文字，用改字或局部修改处理不准确的地方。"],
      faq: [["海报上的中文会不会出错？", "可能会，尤其是小字。生成后请放大检查，再用改字功能替换，或者去掉小字后自己排版。"], ["可以做横版和竖版吗？", "可以。常用的 1:1、3:4、9:16、16:9 等比例都能选择，可用的清晰度取决于所选模型。"], ["可以参考站内作品吗？", "可以。每张公开作品都有完整提示词，点“做同款”就能带入画布修改。"]],
    },
    en: {
      title: "AI Poster Maker for Products and Campaigns",
      description: "Create product posters and campaign visuals from a description. Add references, pick a ratio, then replace text and edit details. Public posters include full prompts.",
      heading: "AI product poster maker",
      intro: "Describe the product, the scene and the headline to get a complete poster. Then replace text, edit an area or try another ratio without starting over.",
      action: "Make a poster",
      uses: [["Launch and sale posters", "Keep the product in focus with a headline and advertising light."], ["Campaign visuals", "Settle on one key visual, then extend it to the ratios each channel needs."], ["Style exploration", "Compare several directions for the same product before you commit."]],
      steps: ["Describe the product, scene, light and colors. Put headline text in quotation marks.", "Add a product photo as a reference when its look must be preserved.", "Choose a ratio and number of images, then keep the strongest result.", "Zoom in on the text and fix mistakes with text replacement or local edits."],
      faq: [["Can text on the poster be wrong?", "Yes, small text in particular. Zoom in to check, then replace it, or leave small text out and typeset it yourself."], ["Are portrait and landscape supported?", "Yes. Ratios include 1:1, 3:4, 9:16 and 16:9. Available resolution depends on the model."], ["Can I start from a public work?", "Yes. Every public work shows its full prompt, and Remix loads it into your canvas."]],
    },
  },
  "ai-image-generator": {
    tool: "/studio-v2", category: "illustration",
    zh: {
      title: "AI 图片生成器 - 文字生成图片与在线改图",
      description: "输入文字描述生成图片，再在同一张画布里扩图、抠图、局部修改、智能消除和翻译图片文字。支持参考图和多种比例，历史版本都保留。",
      heading: "AI 图片生成与编辑",
      intro: "一句话生成图片只是开始。来塔绘梦把生成和修改放在同一张画布里，你可以从多个结果里挑一张，继续扩图、抠图或只改一个局部。",
      action: "打开画布",
      uses: [["文字生成图片", "描述主体、场景和风格，一次生成 1 到 4 张进行对比。"], ["参考图编辑", "上传已有图片，说明要保留和要改变的部分。"], ["修图与延展", "扩展画面、去掉杂物、抠出主体，或者翻译图片里的文字。"]],
      steps: ["写清主体、场景、光线和风格，也可以附上参考图。", "选择模型、比例和张数，确认所需积分后生成。", "把满意的结果留在画布上，选中后继续修改。", "每次修改都会保留之前的版本，随时可以回到上一版。"],
      faq: [["提示词不会写怎么办？", "可以从灵感作品开始。每张作品都公开完整提示词，替换主体或颜色就能得到自己的版本。"], ["支持哪些图片比例？", "支持 1:1、3:4、4:3、9:16、16:9、21:9 等比例，具体清晰度取决于所选模型。"], ["需要登录吗？", "浏览作品和提示词不需要登录；生成图片和保存项目需要登录。"]],
    },
    en: {
      title: "AI Image Generator and Online Editor",
      description: "Generate images from text, then expand, remove backgrounds, edit areas, erase objects and translate text on one canvas. Supports references and many ratios.",
      heading: "AI image generator and editor",
      intro: "Generating an image is only the start. Letai Draw keeps creation and editing on one canvas, so you can pick a result and expand it, cut it out or change a single area.",
      action: "Open the canvas",
      uses: [["Text to image", "Describe the subject, scene and style, and compare 1 to 4 results at a time."], ["Reference editing", "Upload an image and say what to keep and what to change."], ["Retouch and extend", "Expand the frame, remove objects, cut out the subject or translate text."]],
      steps: ["Describe the subject, scene, light and style. Add references if you like.", "Choose a model, ratio and count, check the credits, then generate.", "Keep the results you like on the canvas and select one to edit.", "Earlier versions stay on the canvas, so you can always go back."],
      faq: [["What if I am not good at prompts?", "Start from a public work. Each one shows its full prompt, so you can swap the subject or colors."], ["Which ratios are available?", "1:1, 3:4, 4:3, 9:16, 16:9, 21:9 and more. Resolution depends on the model."], ["Do I need an account?", "Not to browse works and prompts. Generating images and saving projects requires signing in."]],
    },
  },
  "ai-ppt": {
    tool: "/creation", category: null,
    zh: {
      title: "AI 生成 PPT - 输入主题一键制作幻灯片",
      description: "输入主题、受众和页数，AI 先给出 PPT 大纲供你确认，再逐页生成版式和配图。每一页都能编辑，完成后导出 PPTX。",
      heading: "AI 生成 PPT",
      intro: "写清主题、受众和页数，AI 会先给出大纲供你确认，再逐页生成幻灯片。版式和配图一起完成，生成后每一页仍然可以修改。",
      action: "开始做 PPT",
      uses: [["工作汇报", "把要点交给 AI 整理成结构，再补上你的数据。"], ["课程与培训", "按受众的基础安排章节，逐页调整讲解内容。"], ["产品与方案介绍", "用统一的版式和配图讲清产品、场景和计划。"]],
      steps: ["写下主题、受众、页数和希望的风格。", "检查大纲，调整章节顺序和重点。", "逐页生成后修改文字、图片和版式。", "导出 PPTX，在 PowerPoint 或 WPS 里继续使用。"],
      faq: [["导出后还能编辑吗？", "可以导出 PPTX 后继续修改。不同软件的字体和排版可能略有差异，演示前请打开检查一遍。"], ["内容里的数据准确吗？", "AI 可能写出不准确的数字或事实。请用自己的资料核对，重要数据最好由你提供。"], ["可以只改其中一页吗？", "可以。每一页都是独立的，修改一页不会影响其他页面。"]],
    },
    en: {
      title: "AI Presentation Maker - Slides from a Topic",
      description: "Enter a topic, audience and length. Review the AI outline, then get slides with layout and visuals page by page. Edit every slide and export PPTX.",
      heading: "AI presentation maker",
      intro: "Describe the topic, audience and length. AI drafts an outline for you to review, then builds the deck page by page with layout and visuals. Every slide stays editable.",
      action: "Make a deck",
      uses: [["Work reports", "Turn key points into a clear structure, then add your own data."], ["Courses and training", "Plan sections around your audience and adjust each page."], ["Product and proposal decks", "Explain a product or plan with consistent layout and visuals."]],
      steps: ["Write down the topic, audience, length and style.", "Review the outline and adjust the order and focus.", "Edit text, images and layout after each slide is generated.", "Export PPTX and continue in PowerPoint or WPS."],
      faq: [["Can I edit the exported file?", "Yes, export PPTX and keep editing. Fonts and layout can differ slightly between apps, so check before presenting."], ["Are the facts accurate?", "AI can write incorrect numbers or facts. Check them against your own sources and supply important data yourself."], ["Can I change just one slide?", "Yes. Slides are separate, so editing one does not affect the others."]],
    },
  },
};

export function getFeature(slug, locale) {
  const link = FEATURE_LINKS.find(item => item.slug === slug), content = CONTENT[slug];
  if (!link || !content) return null;
  const { tool, category } = content;
  return { slug, tool, category, ...content[locale === "en" ? "en" : "zh"] };
}
