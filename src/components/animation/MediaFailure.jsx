"use client";
import {animationMessage} from "./messages";

export default function MediaFailure({file,zh,open,retry,disabled}) {
  const t=(cn,en)=>zh?cn:en;
  const names={template:t("模板底图","Template art"),image:t("配图","Image"),layer:t("图片图层","Image layer"),music:t("背景音乐","Music"),score:t("原创乐谱","Score"),effects:t("音效","Effect"),voice:t("旁白","Voice"),speech:t("整轨旁白","Narration track")};
  const issues=file.mediaLocations || [];
  return <div role="alert" className="an-media-failure">
    <div><strong>{animationMessage(file.mediaError,zh)}</strong> <button type="button" disabled={disabled} onClick={retry}>{t("重新加载","Reload")}</button></div>
    <p>{t("当前预览不完整，分享、导出和应用候选已停用。重新加载不扣费。","Incomplete preview. Sharing, export and candidate approval are disabled. Reloading is free.")}</p>
    {!!issues.length && <div className="an-shot-tools">{issues.map((u,i)=>{
      const address=[u.index && t(`第 ${u.index} 镜`,`Shot ${u.index}`),u.panel && t(`片段 ${u.panel}`,`Segment ${u.panel}`),names[u.lane],u.event!=null?`#${u.event+1}`:null].filter(Boolean).join(' · ');
      const locked=file.locks?.includes(u.lane==='speech'?'voice':u.lane) || ['image','layer'].includes(u.lane) && file.scenes[u.index-1]?.locked;
      if (u.lane==='template') return <span key={i}>{address} · {t("请重试或联系平台恢复","Retry or contact support")}</span>;
      if (!open || locked) return <span key={i}>{address}{locked?t("（先解锁）"," (unlock first)"):''}</span>;
      return <button type="button" key={i} disabled={disabled} onClick={()=>open(u)}>{address} · {t("检查与替换","Inspect & replace")}</button>;
    })}</div>}
  </div>;
}
