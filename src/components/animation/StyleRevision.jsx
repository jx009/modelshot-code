"use client";

import {useState} from "react";
import Modal from "@/components/ui/Modal";
import {styleBrief} from "@/lib/video/animation-styles";
import AnimationStyles from "./AnimationStyles";

export default function StyleRevision({initial="",zh,styles,selected,scenes,close,apply}) {
  const t=(cn,en)=>zh?cn:en;
  const [style,choose]=useState(""),[custom,describe]=useState(initial);
  const [scope,change]=useState(selected.length?"selected":"all");
  const pick=styles.find(s=>s.id===style);
  const targets=scope==="selected"?selected:scenes;
  const locked=targets.filter(s=>s.locked);
  const title=t("调整画面风格","Change visual direction");
  const instruction=pick?styleBrief(pick):custom.trim();
  return <Modal className="an-style-dialog" label={title} onClose={close}>
    <header><h2>{title}</h2><button onClick={close} type="button">{t("关闭","Close")}</button></header>
    <p>{t("只修改画面表现，保留原讲稿、字幕、音乐、音效和镜头时长。","Change visuals only. Keep the script, captions, music, effects and timing.")}</p>
    <AnimationStyles zh={zh} styles={styles} value={custom?"custom":style} onChange={value=>{choose(value);describe("");}}/>
    <textarea value={custom} rows={2} maxLength={360} aria-label={t("自定义风格","Custom style")} placeholder={t("或写下自己的风格、品牌色和角色约束…","Or describe a style, brand palette or character constraints…")} onChange={e=>{describe(e.target.value);choose("");}}/>
    <div className="an-shot-tools">
      <button type="button" aria-pressed={scope==="selected"} disabled={!selected.length} onClick={()=>change("selected")}>{t("已选镜头","Selected shots")} · {selected.length}</button>
      <button type="button" aria-pressed={scope==="all"} onClick={()=>change("all")}>{t("全片","Full film")} · {scenes.length}</button>
    </div>
    {!!locked.length && <p role="alert">{t("请先解锁或取消选择：","Unlock or deselect: ")}{locked.map(s=>s.index).join(", ")}</p>}
    <footer><button type="button" onClick={close}>{t("取消","Cancel")}</button>
      <button type="button" className="an-primary-action" disabled={!!locked.length || !targets.length} onClick={()=>apply(targets,t(`仅调整画面风格：${instruction||"根据主题重新设计"}。不要改动原文案。`,`Change only the visual style: ${instruction||"design a fresh look for this subject"}. Preserve the original copy.`))}>{t("查看影响与费用","Review scope and price")}</button>
    </footer>
  </Modal>;
}
