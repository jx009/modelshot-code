"use client";

import { useRef, useState } from "react";
import { ArrowUpRight, FileUp } from "lucide-react";
import { useNavigationRouter } from "@/hooks/useNavigationRouter";
import { useVideoDrafts, useVideoMode } from "@/components/video/VideoDrafts";
import { sourceDraft } from "@/lib/video/writing-brief";
import { importManuscript, importError, manuscriptTypes } from "@/lib/video/manuscript-import";
import { MANUSCRIPT_LIMIT, MIXED_INPUT_LIMIT } from "@/lib/video/manuscript";
import s from "./library.module.css";

export default function StartVideo({ zh, styleId, kind = "html", writing = "auto", sample }) {
  const t = (cn,en) => zh ? cn : en;
  const router = useNavigationRouter(), drafts = useVideoDrafts(), { setMode } = useVideoMode();
  const [text, setText] = useState(""), [file, setFile] = useState("");
  const [error, setError] = useState(""), [reading, setReading] = useState(false);
  const [replace, setReplace] = useState(false);
  const editor = useRef(null);
  const source = writing !== "auto" || file;
  const limit = kind === "svg" ? 4000 : source ? MANUSCRIPT_LIMIT : MIXED_INPUT_LIMIT;
  function update(next, name = "") {
    setText(next); setFile(name); setError(""); setReplace(false);
  }
  async function upload(attachment) {
    if (!attachment) return;
    setReading(true);
    try { update(await importManuscript(attachment), attachment.name.slice(0, 100)); }
    catch (err) { setError(importError(err, zh)); }
    finally { setReading(false); }
  }
  function open(useText) {
    const draft = drafts.draft(kind);
    if (useText && text.length > limit) {
      setError(t("内容超出上限，请拆分后再继续。","Split the text before continuing.")); return;
    }
    const hasText = Boolean(draft.prompt || draft.manuscript?.text || draft.scriptNotes);
    if (useText && !replace && hasText) {
      setReplace(true); return;
    }
    const patch = styleId ? { style: styleId, direction: "" } : {};
    if (!useText && !hasText && writing !== "auto") Object.assign(patch, sourceDraft(draft, "", "", "", writing));
    if (useText) Object.assign(patch, source ? sourceDraft(draft, text, "", file, writing)
      : { prompt: text, manuscript: null, scriptNotes: "", writing: "auto", lockedRanges: [] });
    drafts.edit(kind, patch);
    setMode(kind);
    router.push("/video?mode=" + kind);
  }
  return <div className={s.start}>
    {sample && <div className={s.input}>
      <textarea ref={editor} aria-label={source ? t("视频原稿","Manuscript") : t("创作要求","Brief")}
        placeholder={source ? t("在这里粘贴原稿，或选择文档","Paste your script or choose a document") : t("写下你想做的内容","Describe your idea")}
        disabled={reading} rows={4} value={text} onChange={e => update(e.target.value, file)} />
      <div>
        {kind === "html" && <label><FileUp size={16}/>{reading ? t("读取中…","Reading…") : t("导入文档","Import")}
          <input type="file" className="sr-only" accept={manuscriptTypes} disabled={reading}
            onChange={e => { upload(e.target.files[0]); e.target.value = ""; }} /></label>}
        {!text && <button type="button" disabled={reading} onClick={() => {update(sample); editor.current?.focus();}}>{t("填入示例","Try example")}</button>}
        <small data-over={text.length > limit}>{text.length} / {limit}</small>
      </div>
    </div>}
    {text.length > limit && <p role="alert">{zh ? `超出 ${text.length-limit} 个字符，请精简或拆分后继续。` : `Over by ${text.length-limit} characters. Shorten or split your text to continue.`}</p>}
    {error && <p role="alert">{error}</p>}
    {replace && <p role="alert">{t("工作台里已有草稿。替换会清除原来的文字和锁定段落，保留已有素材与配音设置。","Replacing your draft clears the text and locked passages. Existing assets and voice settings stay in place.")}</p>}
    <div className={s.actions}>
      <button className={s.cta} type="button" disabled={reading || text.length > limit} onClick={() => open(Boolean(text.trim()))}>
        {replace ? t("替换草稿","Replace draft") : sample ? t("进入工作台","Open editor") : t("使用该风格","Use this style")}<ArrowUpRight size={18}/>
      </button>
      {replace && <button type="button" onClick={() => open(false)}>{t("保留原稿","Keep draft")}</button>}
    </div>
    <small>{t("进入工作台可继续编辑，确认制作前不扣积分。","Keep editing in the studio. No credits spent until you confirm.")}</small>
  </div>;
}
