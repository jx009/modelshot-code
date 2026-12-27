import { FEATURE_LINKS } from "./feature-links";
import { videoTools } from "./video-tools";

export const guideTools = [
  ...FEATURE_LINKS.map(item=>({value:"/features/"+item.slug,label:item.zh[0]})),
  ...videoTools.map(tool=>({value:"/tools/"+tool.slug,label:tool.zh[0]})),
];
export const builtinGuides = [
  ["article-to-script","/tools/article-to-video",
    ["长文章怎样改成一条讲解视频？","把结论、案例和限制条件留在稿子里，再决定哪些段落可以压缩。",
      "## 先选一句必须讲清楚的话\n以一篇通勤调查为例。先写下观众看完应该知道什么，比如“换乘时间长的人更在意线路是否直达”。再挑一段有代表性的采访和一组能支持它的数据。",
      "## 把创作要求和文章分开\n选择总结改编，将全文放入原稿。创作要求里写“面向每天坐地铁的上班族，用采访开场，保留调查时间和样本量”。原文里的图片标记和参考链接可以先移到备注里。",
      "## 用原文核对旁白\n先听开头是否直接进入主题，再检查结论前面的前提。比如只调查了一个城市，就把城市名说出来。发现遗漏时，在对应段落要求补回那条材料，最后确认分镜。"],
    ["How to turn a long article into narration","Keep the conclusion, a concrete example and its limitations when condensing a source.",
      "## Decide what viewers should remember\nTake a commuting survey. Write down the main finding about transfers, then choose an interview and a statistic that support it.",
      "## Separate direction from the article\nChoose Summarize, paste the full article as the manuscript and put the audience, opening and required sample size in your brief.",
      "## Check the voiceover against the source\nIf the survey covered one city, name that city. Restore any missing qualifications in the relevant paragraph before approving scenes."]],
  ["verbatim-narration","/tools/script-to-video",
    ["怎样保留原稿的每一句旁白？","把定稿、画面说明和需要显示的标题分别处理，避免提示词被读出来。",
      "## 整理朗读稿\n把开场白和正文保留在原稿里。如果标题只出现在画面上，把标题和展示方式移到创作要求。例如“片头显示《一封信的旅程》，不朗读标题”。",
      "## 选择严格照稿\n把要求和原稿分别输入，选择自动时长。逐字稿上限为 7000 字符，原稿与语速还要满足单片 30 分钟的时长限制。超长时在章节末尾拆分，下一条视频从完整句开始。",
      "## 试听镜头交界处\n核对人名、缩写和数字。拖到切镜前两秒，听完下一句的开头。若有问题，先检查旁白文本，再确认时间线上是否有其他音轨重叠。"],
    ["How to keep narration word for word","Separate the approved text, visual directions and title cards.",
      "## Prepare a reading copy\nLeave the spoken introduction in the manuscript. Move display-only titles into the brief, for example “Show The Journey of a Letter without reading it aloud.”",
      "## Choose Verbatim\nSelect automatic timing. The manuscript must fit both 7,000 characters and a 30-minute film. Split longer material at a chapter break.",
      "## Listen across each cut\nCheck names, abbreviations and figures. Start two seconds before the cut and listen through the next phrase. Check for overlapping tracks."]],
  ["product-photo","/features/ai-product-images",
    ["一张商品图怎样规划成一套详情页？","用主图、卖点和细节三个画面，回答买家最常问的问题。",
      "## 先把产品拍清楚\n选一张轮廓完整、没有遮挡的照片。以帆布包为例，把提手和底部也拍进来。另附风格参考图时，说明哪些颜色和标志不能改。",
      "## 每屏解决一个问题\n第一屏用正面图交代外形，第二屏展示开口和内袋，第三屏给出经核实的尺寸。照片没拍到的内部结构需要补充参考图。",
      "## 单独修改有问题的那一屏\n检查商标、文字、缝线和比例。若第二屏的内袋不准确，保留其他画面，只重做细节图。"],
    ["Plan a product listing from one photo","Answer shoppers’ questions with a hero shot, a feature view and a detail panel.",
      "## Start with the whole product\nFor a tote bag, include the handles and base. Identify colours and logos that must remain unchanged.",
      "## Give each panel a job\nUse the front view to show shape. Follow with the opening and pocket, then verified measurements. Supply references for the interior.",
      "## Refine the weakest panel\nCheck logos, seams and proportions. If the pocket looks wrong, redo just that panel."]],
  ["lesson-slides","/features/ai-ppt",
    ["如何把一份讲义做成课堂 PPT？","从一道具体问题开始，为讲解、演示和练习分别留出页面。",
      "## 把听众写进要求\n例如“给刚接触几何的学生做六页课件，用一张纸的对折演示对称轴”。这样可以明确术语的难度和课堂活动。",
      "## 在大纲阶段分配页数\n第一页展示问题，第二页让学生预测。用两页演示折叠和展开，一页给出结论，最后一页换个图形让学生尝试。",
      "## 导出前逐页检查\n从教室后排的观看距离检查文字和线条。将答案和题目拆开，确认导出文件里的公式、字体和换行。"],
    ["Turn lecture notes into classroom slides","Reserve separate slides for a question, a demonstration and a short exercise.",
      "## State who the lesson is for\nAsk for six slides for beginners using folded paper to demonstrate a line of symmetry.",
      "## Review the outline first\nStart with the question, then a prediction. Show folding and unfolding over two slides. Give the conclusion and a new shape to try.",
      "## Check the exported deck\nReview type size, formulas and line breaks at classroom viewing distance. Keep answers separate from the questions."]],
].map(([slug,tool,zh,en])=>({slug,tool,zh,en}));
export function guideDefaults(locale,animation) {
  return builtinGuides.filter(item=>animation || !item.tool.startsWith("/tools/")).map(item=>{
    const [title,summary,...blocks]=item[locale];
    return {locale,slug:item.slug,tool:item.tool,title,summary,body:blocks.join("\n\n")};
  });
}
