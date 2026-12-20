"use client";
import {useState} from "react";
import TakePlayer from "./TakePlayer";

export default function ReviewTakes({reviews,file,zh,confirm,disabled,replace}) {
  const t=(cn,en)=>zh?cn:en;
  const [heard,remember]=useState([]);
  function reviewReason({manual,audition,unavailable,tail,pauseIssue}) {
    if (manual) return t("手动指定的录音，请核对内容与首尾","Manually selected · check content and ends");
    if (tail) return t("请注意尾音","Check ending");
    if (pauseIssue) return t("请听一下英文缩写前后的停顿","Check the pause around the abbreviation");
    if (audition) return t("复用的试听，请核对整段","Reused audition · review the full take");
    if (unavailable) return t("自动核对暂不可用","Automatic check unavailable");
    return t("可能有漏字或错读","Possible omission or misreading");
  }
  return <div className="an-script-note" onPlayCapture={e=>{for (const node of e.currentTarget.querySelectorAll("audio")) if (node!==e.target) node.pause();}}>
    <strong>{t("交付前请核对人声","Check speech before delivery")}</strong>
    <p>{t("机器核对可能误判。请对照讲稿听完整段，再确认或换声。复听不扣费。","Automatic checks can be wrong. Listen to each take against the script and confirm or replace it. Replay is free.")}</p>
    {reviews.map(({index,scene,whole,...flags})=><section className="space-y-2" key={scene.shotId}>
      <b>{whole?t("整轨旁白","Full narration"):index} · {scene.title} · {reviewReason(flags)}</b>
      <p>{scene.narration}</p>
      <TakePlayer {...{file,scene,zh}} onListened={()=>remember(ids=>ids.includes(scene.shotId)?ids:[...ids,scene.shotId])}/>
      <div className="an-shot-tools">
        <button type="button" disabled={disabled || !heard.includes(scene.shotId)} onClick={()=>confirm(scene.shotId)}>{t("已听完，确认人声完整","Confirm complete take")}</button>
        {replace && !whole && <button type="button" disabled={disabled} onClick={()=>replace(index)}>{t("更换这段配音","Replace this take")}</button>}
      </div>
    </section>)}
  </div>;
}
