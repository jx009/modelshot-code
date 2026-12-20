import {MANUSCRIPT_LIMIT} from "./manuscript.js";

// Offer editable paste boundaries only. Neither a heading, wording in the
// request nor the size of a paste selects an editorial treatment.
const request = /(?:请(?:帮我)?|帮我|给我|需要你|做(?:一[个段条])?.{0,6}视频|生成|制作|提炼|总结|浓缩|概括|改编成|照稿|照着.{0,4}念|逐字|润色|扩写|please|summari[sz]e|make (?:me )?a video|verbatim|turn .{0,28} into)/iu;
const directionLine=/^(?:[-*·•]|\d+[.、)])?\s*(?:要求|目标|主题|受众|面向|时长|长度|视频时长|风格|画风|语气|语速|语调|语言|字幕|配音|旁白|配乐|背景音乐|节奏|画面|比例|画幅|格式|分镜|镜头数|重点|开头要|结尾要|请|需要|注意|不要|希望|保留|用.{0,10}(?:风格|语气)|\d+\s*(?:秒|分钟|分半钟)|duration\b|audience\b|tone\b|style\b|format\b|please\b)/iu;
export function splitBrief(value) {
  const head=value.slice(0,4001);
  const marked=/(?:^|\r?\n|[。；;，, \t])[ \t]*(?:以下是|下面是)?(原文|正文|文章(?:内容)?|原稿|口播稿|稿件|文稿|脚本|大纲|提纲|source|article|script|outline)[ \t]*[:：][ \t]*(?:\r?\n)?/iu.exec(head);
  function split(index,end,marker="") {
    const notes=value.slice(0,index).trim(), text=value.slice(end);
    if (notes.length>4000 || !text.trim()) return;
    if (!marker && (!request.test(notes) || directionLine.test(text.trimStart()))) return;
    return {notes,text,...(/^(大纲|提纲|outline)$/iu.test(marker)?{outline:true}:{})};
  }
  if (marked) {
    const parsed=split(marked.index,marked.index+marked[0].length,marked[1]);
    if (parsed) return parsed;
  }
  const boundary=/[:：][ \t]*\r?\n[ \t]*\r?\n/u.exec(head);
  if (boundary && boundary.index>0 && !directionLine.test(value.slice(boundary.index+boundary[0].length).trimStart())) {
    const parsed=split(boundary.index,boundary.index+boundary[0].length,"separator");
    if (parsed) return parsed;
  }
  if (!/^(?:请|帮我|麻烦|我想|我希望|给我|需要|根据|基于|把|使用|做|用|生成|制作|将|总结|提炼|以下|下面|直接|严格|逐字|please|summari[sz]e|make|create|turn|use|adapt)/iu.test(head.trimStart())) return;
  // Keep a multiline brief together. A single newline without a source
  // cue is too ambiguous to treat an ordinary prompt as an article.
  for (const hit of head.matchAll(/[:：][ \t]*(?:\r?\n[ \t]*)+|(?:\r?\n[ \t]*){2,}|(?<=(?:原文|文章|稿子|如下|正文|原稿|视频|总结|改编|script|article|video))[:：][ \t]*|\r?\n/giu)) {
    if (hit.index>800) break;
    const lead=head.slice(0,hit.index);
    if ((/^\r?\n$/u.test(hit[0]) || /(?:视频|video)$/iu.test(lead)) && !/(?:文稿|稿件|文章|原文|稿子|总结|照稿|逐字|改编|扩写|润色|如下|article|script|summari[sz]e)/iu.test(lead)) continue;
    const parsed=split(hit.index,hit.index+hit[0].length);
    if (parsed) return parsed;
  }
}

export function sourceDraft(draft,text,notes=draft.prompt || "",name="",writing="auto") {
  return {prompt:notes,scriptNotes:notes,writing,lockedRanges:[],manuscript:{
    mode:writing==="exact"?"exact":"guided",level:writing==="exact"?"rewrite":writing,text,name,locks:[]
  }};
}
export function importBrief(value,draft,pasted="") {
  const parsed=splitBrief(value);
  if (parsed) return sourceDraft(draft,parsed.text,parsed.notes || (parsed.outline?value.slice(0,value.indexOf(parsed.text)).trim():""));
  const previous=draft.prompt?.trim();
  if (previous && pasted && value===draft.prompt+pasted && (request.test(previous) || directionLine.test(previous)) &&
      !directionLine.test(pasted.trimStart()) && (pasted.length>=60 || /[\r\n]/.test(pasted) || /[:：]$/.test(previous))) {
    return sourceDraft(draft,pasted,previous);
  }
  if (value.length>4000 || (pasted && value===pasted && pasted.length>=260 && !request.test(pasted.slice(0,24)) && /[。！？\n.]/u.test(pasted))) {
    return sourceDraft(draft,value,"");
  }
}
export function pasteBrief(event,draft,edit,report,zh) {
  const {value,selectionStart,selectionEnd}=event.currentTarget;
  const pasted=event.clipboardData.getData("text/plain");
  if (!pasted) return;
  const patch=importBrief(value.slice(0,selectionStart)+pasted+value.slice(selectionEnd),draft,pasted);
  if (!patch) return;
  event.preventDefault();
  if (draft.manuscript?.text) return report(zh?"已保留原稿，请在正文区域粘贴。":"Previous text preserved. Paste into the script area.");
  if (patch.manuscript.text.length>MANUSCRIPT_LIMIT) return report(zh?"原文超过 12,000 字，请分篇导入，未截断内容。":"Source exceeds 12,000 characters. Import in parts.");
  edit(patch);
}
