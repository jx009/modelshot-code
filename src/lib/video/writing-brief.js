import {MANUSCRIPT_LIMIT,MIXED_INPUT_LIMIT} from "./manuscript.js";
import {readTimedScript} from "./timed-script.js";
import {readingCopy} from "./article-text.js";

export function sourceDraft(draft,text,notes=draft.prompt || "",name="",writing="auto") {
  return {prompt:notes,scriptNotes:notes,writing,lockedRanges:[],wordLocks:[],needsWritingChoice:false,scriptCleanup:null,manuscript:{
    mode:writing==="exact"?"exact":"guided",level:writing==="exact"?"rewrite":writing,text,name,locks:[]
  }};
}

// 撤销用的原文只留在本机草稿里，不随 manuscript 发给服务端。
export function importedDraft(draft,text,notes,name,writing) {
  if (writing!=="exact") return sourceDraft(draft,text,notes,name,writing);
  const copy=readingCopy(text);
  return {...sourceDraft(draft,copy.text,notes,name,writing),scriptCleanup:copy.cleanup};
}

// 移除原稿：创作要求回到输入框，被移除的原稿留一份可以恢复。截图清单不受影响。
export function previousManuscript(draft,manuscript) {
  return manuscript?.text?{manuscript,writing:draft.writing,writingChoice:draft.writingChoice,
    needsWritingChoice:draft.needsWritingChoice,lockedRanges:draft.lockedRanges,wordLocks:draft.wordLocks,scriptCleanup:draft.scriptCleanup}:null;
}

export function withoutManuscript(draft,manuscript) {
  return {removed:previousManuscript(draft,manuscript),writingChoice:null,needsWritingChoice:false,wordLocks:[],scriptCleanup:null,
    manuscript:null,writing:"auto",prompt:manuscript?draft.scriptNotes || "":draft.prompt,scriptNotes:"",lockedRanges:[]};
}

// Only a distinct lead-in may be split automatically. A whole document can
// be a production brief, an outline or a transcript, irrespective of length.
const scriptName="(?:旁白稿?|解说稿|口播稿|原稿|稿子|稿件|讲稿|文稿|正文|台词)";
const makeVideo="(?:请)?(?:根据|按照?|用)(?:以下的?|下面的?|我(?:提供)?的?|这份)?"+scriptName+"(?:来)?(?:制作|生成|做)(?:一个|一条)?视频";
const lead=new RegExp("^\\s*(?:"+[
  "(?:(?:以下|下面|这)(?:就)?是)?(?:我(?:提供)?的)?(?:完整的?)?"+scriptName+"(?:如下)?(?:[，,。]\\s*"+makeVideo+")?",
  makeVideo,"(?:here is |here's )?(?:my |the )?(?:script|narration|voiceover)"
].join("|")+")\\s*[:：]\\s*","iu");
export const productionBrief=text=>/^\s*(?:#{1,6}\s*)?(?:视频制作总?提示词|视频制作定位|视频制作要求|视频制作方案|production brief|video prompt)/iu.test(text);
const directions=/(?:视频制作总?提示词|视频制作定位|请你扮演|制作要求|分镜脚本|视频大纲|视频比例|视频时长|请设计|帮我(?:写|做|生成|制作|改编|总结)|(?:请|需要|帮我)(?:把|将)?.{0,20}(?:润色|总结|改写|精简|改编|扩写)|(?:production brief|video prompt|please (?:write|create|summarize|adapt)))/iu;
const spoken=/^\s*(?:大家好|各位(?:观众|朋友|同学|小伙伴)|朋友们好|小伙伴们好|哈[喽啰罗]|欢迎(?:来|收看|回到)|今天(?:我们|咱们|我来|教大家)|(?:hi|hello|hey)\b|welcome (?:back|to)\b)/iu;
export function classifyWriting(text,notes="",name="") {
  const prefix=text.match(lead)?.[0] || "";
  const copy=text.slice(prefix.length);
  if (!copy.trim() || productionBrief(copy) || readTimedScript(copy) || directions.test(notes) ||
      (!prefix && directions.test(copy.slice(0,500)))) return {mode:"auto"};
  if (prefix || spoken.test(copy) || /(?:口播稿|逐字稿|旁白稿|讲稿|voiceover|transcript)|\.(?:srt|vtt)$/iu.test(name) ||
      /(?:逐字照稿|逐字照读|不要改稿|原文朗读|一字不改|\bverbatim\b)/iu.test(notes)) {
    return {mode:"exact",text:copy,notes:[notes,prefix.trim()].filter(Boolean).join("\n")};
  }
  if (/^(?:\s*(?:#{1,6} |[-*] |\d+[.)、] ))/mu.test(text) || notes.trim()) return {mode:"auto"};
  return {mode:"auto",unsure:text.length>=160 && /[。？！.!?]/u.test(text)};
}

export function incomingScript(draft,text,notes="",name="") {
  const choice=draft.writingChoice;
  const guess=classifyWriting(text,notes,name);
  const mode=choice || guess.mode;
  const split=mode==="exact" && guess.text && guess.notes.length<=4000;
  return {...importedDraft(draft,split?guess.text:text,split?guess.notes:notes,name,mode),
    needsWritingChoice:!choice && !!guess.unsure};
}

export function pastedScript(draft,text,notes="") {
  if (!text || draft.writingChoice==="auto" || text.length>MIXED_INPUT_LIMIT) return null;
  const patch=incomingScript(draft,text,notes);
  return patch.writing==="exact" || (patch.needsWritingChoice && text.length<=MANUSCRIPT_LIMIT)?patch:null;
}

// Leave the browser in charge of selection, undo and IME. Guard against
// maxlength silently clipping a long paste. The server reads the whole text.
export function pasteBrief(event,report,zh) {
  const {value,selectionStart,selectionEnd}=event.currentTarget;
  const pasted=event.clipboardData.getData("text/plain");
  if (value.length-(selectionEnd-selectionStart)+pasted.length<=MIXED_INPUT_LIMIT) return;
  event.preventDefault();
  report(zh?`要求和原稿合计超过 ${MIXED_INPUT_LIMIT} 字符，请分篇提交。本次粘贴未写入。`:`Over ${MIXED_INPUT_LIMIT} characters. Split the text before pasting. Nothing was inserted.`);
}
