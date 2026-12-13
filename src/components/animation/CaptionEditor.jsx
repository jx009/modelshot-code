"use client";

import {useState} from "react";
import { shotCaptions, validCaptions } from "@/lib/video/animation-director";
import { Choice } from "./DirectorControls";

const defaultStyle={font:"system-ui",size:32,color:"#ffffff",background:"transparent",bottom:6,stroke:1};
export default function CaptionEditor({scene,width,zh,patch,applyAll,seek,mode}) {
  const t=(cn,en)=>zh?cn:en;
  const cues=shotCaptions(scene,width);
  const [which,choose]=useState(-1);
  const single=!!cues[which];
  const style=cues[which]?.style || scene.captionStyle || {...defaultStyle,...(mode==="panel"?{background:"#000000aa"}:mode==="top"?{bottom:84}:{})};
  const updateStyle=change=>single?update(which,{style:{...style,...change}}):patch({captionStyle:{...style,...change}});
  const update=(i,changes)=>patch({subtitles:cues.map((c,j)=>i===j?{...c,...changes}:c)});
  const replace=(i,n,...items)=>{choose(-1);patch({subtitles:[...cues.slice(0,i),...items,...cues.slice(i+n)]});};
  const locked=scene.captionsLocked;
  return <div className="an-sub-editor">
    {!scene.subtitles && scene.voiceTiming && <p>{scene.voiceTiming.kind==="sentence"?t("按逐句合成时间对齐","Timed from synthesized sentences"):t("根据录音停顿估算，请核对断句","Estimated from pauses. Review the breaks.")}</p>}
    <div className="an-shot-tools"><b>{t("仅改字幕 · 不重录","Captions only · no re-recording")}</b>
      <label><input type="checkbox" checked={!!locked} onChange={e=>patch({captionsLocked:e.target.checked,...(e.target.checked?{subtitles:cues}:{})})}/>{t("锁定","Lock")}</label></div>
    {mode==="off" && <p>{t("已关闭画面字幕，可编辑后单独导出 SRT。","Captions are hidden. You can still export SRT.")}</p>}
    <fieldset disabled={locked} className="an-shot-fields">
      {cues.map((cue,i)=>{
        const half=Math.ceil(Array.from(cue.text).length/2),mid=Math.round((cue.start+cue.end)*500)/1000;
        return <div key={i}>
          <textarea data-lane={`caption-${i}`} rows={2} aria-label={t(`字幕 ${i+1}`,`Caption ${i+1}`)} value={cue.text} maxLength={400} onChange={e=>update(i,{text:e.target.value})}/>
          <div className="an-shot-tools">
            {["start","end"].map(k=><input key={k} aria-label={`${i+1} ${k==="start"?t("开始","Start"):t("结束","End")}`} type="number" value={cue[k]} step={.01} min={0} max={scene.duration} onChange={e=>update(i,{[k]:Number(e.target.value)})}/>)}
            <button type="button" onClick={()=>seek(cue.start)}>{t("定位","Seek")}</button>
            <button type="button" disabled={cues.length>=48 || cue.text.trim().length<2 || mid<=cue.start || mid>=cue.end} onClick={()=>replace(i,1,{...cue,end:mid,text:Array.from(cue.text).slice(0,half).join("")},{...cue,start:mid,text:Array.from(cue.text).slice(half).join("")})}>{t("断句","Split")}</button>
            {cues[i+1] && <button type="button" disabled={cue.text.length+cues[i+1].text.length>=400} onClick={()=>replace(i,2,{...cue,text:`${cue.text} ${cues[i+1].text}`,end:cues[i+1].end})}>{t("合并","Join")}</button>}
            <button type="button" onClick={()=>replace(i,1)}>{t("移除","Remove")}</button>
          </div>
        </div>;
      })}
      {!validCaptions(cues,scene.duration) && <strong role="alert">{t("请补齐文本并检查时间重叠或越界。","Check empty, overlapping or out-of-range cues.")}</strong>}
      <div className="an-shot-tools">
        {(!cues.length || cues.at(-1).end<scene.duration) && cues.length<48 && <button type="button" onClick={()=>replace(cues.length,0,{text:"",start:cues.at(-1)?.end||0,end:scene.duration})}>+ {t("添加字幕","Add cue")}</button>}
        <button type="button" onClick={()=>{choose(-1);patch({subtitles:null,captionStyle:null});}}>{t("恢复跟随旁白","Follow narration")}</button>
      </div>
      <details><summary>{t("字体、位置与底色","Font, placement & background")}</summary>
        <Choice zh={zh} aria-label={t("样式作用范围","Style scope")} value={single?which:-1} onChange={e=>choose(Number(e.target.value))}>
          <option value={-1}>{t("本镜默认样式","Shot default")}</option>
          {cues.map((c,i)=><option key={i} value={i}>{i+1} · {c.text}</option>)}
        </Choice>
        {single && <button type="button" className="text-primary" onClick={()=>update(which,{style:undefined})}>{t("此句跟随本镜样式","Use shot style for this cue")}</button>}
        <div className="an-shot-tools">
          <Choice zh={zh} aria-label={t("字体","Font")} value={style.font} onChange={e=>updateStyle({font:e.target.value})}>
            {[["system-ui","系统","System"],["sans-serif","黑体","Sans"],["serif","宋体","Serif"],["monospace","等宽","Mono"]].map(([id,cn,en])=><option key={id} value={id}>{t(cn,en)}</option>)}
          </Choice>
          <input type="color" aria-label={t("文字颜色","Text color")} value={style.color} onChange={e=>updateStyle({color:e.target.value})}/>
          <Choice zh={zh} aria-label={t("底色","Background")} value={style.background} onChange={e=>updateStyle({background:e.target.value})}>
            {[["transparent","透明","Clear"],["#000000aa","半透明","Shade"],["#000000","黑色","Black"],["#ffffffcc","白色","White"]].map(([id,cn,en])=><option key={id} value={id}>{t(cn,en)}</option>)}
          </Choice>
        </div>
        {[["size","字号","Size",16,80],["bottom","距底部 %","Bottom %",2,86],["stroke","描边","Stroke",0,5]].map(([id,cn,en,min,max])=><label key={id}>{t(cn,en)} · {style[id]}<input type="range" min={min} max={max} value={style[id]} onChange={e=>updateStyle({[id]:Number(e.target.value)})}/></label>)}
        <button type="button" className="text-primary" onClick={()=>applyAll(style)}>{t("应用样式到所有未锁定镜头","Apply style to unlocked shots")}</button>
      </details>
    </fieldset>
  </div>;
}
