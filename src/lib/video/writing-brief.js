import {MIXED_INPUT_LIMIT} from "./manuscript.js";

export function sourceDraft(draft,text,notes=draft.prompt || "",name="",writing="auto") {
  return {prompt:notes,scriptNotes:notes,writing,lockedRanges:[],manuscript:{
    mode:writing==="exact"?"exact":"guided",level:writing==="exact"?"rewrite":writing,text,name,locks:[]
  }};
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
