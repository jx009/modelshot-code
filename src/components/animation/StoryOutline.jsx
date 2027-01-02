"use client";

import {useId, useState} from "react";
import {ChevronDown, ListOrdered} from "lucide-react";
import BoardSection, {BoardField} from "./BoardSection";

export default function StoryOutline({brief, open, zh, title}) {
  const t = (cn, en) => zh ? cn : en;
  const {question, thread, takeaway, coverage, beats} = brief.story;
  const id = useId();
  const indices = beats.map((_, i) => i);
  // A saved draft can have several spoken paragraphs for one visual idea.
  const drafts = [];
  if (["write", "review"].includes(brief.writing?.stage)) {
    for (const {beat, text} of brief.writing.paragraphs || []) {
      (drafts[beat - 1] ??= []).push(text);
    }
  }
  // Keep the reader's place when a production progress update refreshes the plan.
  const [selection, setSelection] = useState(null);
  const expanded = selection ?? new Set(beats.length > 3 ? [0] : indices);
  const all = indices.every(i => expanded.has(i));
  const count = t(`${beats.length} 段`, `${beats.length} ${beats.length === 1 ? "beat" : "beats"}`);
  function toggle(i) {
    const next = new Set(expanded);
    if (next.has(i)) next.delete(i);
    else next.add(i);
    setSelection(next);
  }

  return <BoardSection icon={ListOrdered} title={t("内容编排", "Story")} meta={count} open={open || selection !== null} className="an-story">
    <div className="an-story-overview">
      {brief.partial && <p role="status">{t(`已保存 ${brief.scenes.length} 镜草稿`, `${brief.scenes.length} draft shots saved`)}</p>}
      <dl className="an-facts">
        {question !== title && <BoardField label={t("核心问题", "Key question")}>{question}</BoardField>}
        <BoardField label={t("叙事主线", "Throughline")}>{thread}</BoardField>
        {!!coverage?.length && <BoardField label={t("覆盖范围", "Coverage")}>
          <ul>{coverage.map((item, i) => <li key={i}>{item}</li>)}</ul>
        </BoardField>}
        <BoardField label={t("核心结论", "Takeaway")}>{takeaway}</BoardField>
      </dl>
    </div>
    <div className="an-outline">
      <div className="an-outline-tools">
        <h3>{t("段落大纲", "Outline")}</h3>
        {beats.length > 1 && <button type="button" aria-controls={id} onClick={() => setSelection(new Set(all ? [] : indices))}>
          {all ? t("收起全部", "Collapse all") : t("展开全部", "Expand all")}
        </button>}
      </div>
      <ol id={id}>
        {beats.map(({point, proof, line}, i) => {
          const visible = expanded.has(i);
          const target = `${id}-${i}`;
          return <li key={i}>
            <button type="button" aria-expanded={visible} aria-controls={target} onClick={() => toggle(i)}>
              <span className="an-beat-number">{String(i + 1).padStart(2, "0")}</span>
              <span>{point}</span>
              <ChevronDown size={15} aria-hidden/>
            </button>
            <div id={target} hidden={!visible}>
              <dl className="an-facts">
                <BoardField label={t("旁白草稿", "Voice draft")}>
                  {drafts[i]?.map((text, j) => <p key={j}>{text}</p>) || line}
                </BoardField>
                <BoardField label={t("画面说明", "Visuals")}>{proof}</BoardField>
              </dl>
            </div>
          </li>;
        })}
      </ol>
    </div>
  </BoardSection>;
}
