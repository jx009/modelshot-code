"use client";

import {useState} from "react";
import {styleBrief} from "@/lib/video/animation-styles";
import AnimationStyles from "./AnimationStyles";

export default function StyleRevision({initial="",initialId="",zh,styles=[],selected,scenes,disabled,close,apply,onStyle}) {
  const t=(cn,en)=>zh?cn:en;
  const [style,choose]=useState(initialId),[custom,describe]=useState(initial);
  // A scope chosen before the user paused or picked a different shot must
  // not silently turn that new reference into a full-film revision.
  const targetKey=selected.map(shot=>shot.shotId).join(":");
  const [override,setOverride]=useState(null);
  const scope=override?.targetKey===targetKey?override.scope:selected.length?"selected":"all";
  const change=value=>setOverride({targetKey,scope:value});
  const pick=styles.find(s=>s.id===style);
  const targets=scope==="selected"?selected:scenes;
  const locked=targets.filter(s=>s.locked);
  const instruction=pick?styleBrief(pick):custom.trim();
  return <section className="vs-fields vs-style">
    <div className="vt-scope" role="group" aria-label={t("修改范围","Edit scope")}>
      <button type="button" aria-pressed={scope==="selected"} disabled={!selected.length} onClick={()=>change("selected")}>{t("已选镜头","Selected shots")} · {selected.length}</button>
      <button type="button" aria-pressed={scope==="all"} onClick={()=>change("all")}>{t("全片","Full film")} · {scenes.length}</button>
    </div>
    <p>{t("只修改画面表现，保留原讲稿、字幕、音乐、音效和镜头时长。","Change visuals only. Keep the script, captions, music, effects and timing.")}</p>
    <AnimationStyles revision zh={zh} styles={styles} value={style || (custom?"custom":"")} onChange={value=>{choose(value);describe("");onStyle?.(value);}}/>
    <textarea value={custom} rows={2} maxLength={360} aria-label={t("自定义风格","Custom style")} placeholder={t("或写下自己的风格、品牌色和角色约束…","Or describe a style, brand palette or character constraints…")} onChange={e=>{describe(e.target.value);choose("");onStyle?.(e.target.value.trim()?"custom":"");}}/>
    {!!locked.length && <p role="alert">{t("请先解锁或取消选择：","Unlock or deselect: ")}{locked.map(s=>s.index).join(", ")}</p>}
    <footer><button type="button" onClick={close}>{t("取消","Cancel")}</button>
      <button type="button" className="an-primary-action" disabled={disabled || !!locked.length || !targets.length} onClick={()=>apply(targets,t(`仅调整画面风格：${instruction||"根据主题重新设计"}。不要改动原文案。`,`Change only the visual style: ${instruction||"design a fresh look for this subject"}. Preserve the original copy.`),style?{style}:{direction:custom.trim() || undefined})}>{t("查看影响与费用","Review scope and price")}</button>
    </footer>
  </section>;
}
