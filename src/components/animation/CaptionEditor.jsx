"use client";

import {useState} from "react";
import {ChevronDown, Crosshair, Lock, LockOpen, Merge, Plus, RotateCcw, Scissors, Trash2, Type} from "lucide-react";
import { shotCaptions } from "@/lib/video/animation-director";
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
  const timed=!scene.subtitles && scene.voiceTiming;
  const cueLimit=cues.length>=48;
  const totalChars=cues.reduce((sum,c)=>sum+c.text.length,0);
  const canAdd=!cueLimit && (!cues.length || cues.at(-1).end<scene.duration);
  return <div className="vt-captions">
    <div className="vt-section-title">
      <h4>{t("本镜字幕","Shot captions")} <small>{t(`${cues.length} 句`,`${cues.length} cues`)}</small></h4>
      <button type="button" className="vt-lock" aria-pressed={!!locked} onClick={()=>patch({captionsLocked:!locked,...(!locked?{subtitles:cues}:{})})}>
        {locked?<Lock size={14}/>:<LockOpen size={14}/>}{locked?t("已锁定","Locked"):t("锁定","Lock")}
      </button>
    </div>
    <p>{mode==="off"?t("画面字幕已关闭，仍可编辑并导出 SRT。","Hidden in video. You can still edit and export SRT."):
      timed && timed.kind!=="sentence"?t("根据录音停顿估算时间，修改字幕不会重新配音。","Timing is estimated from pauses. Edits keep your audio."):
      t("只改字幕，不会重新配音。","Caption edits keep the existing narration.")}</p>
    <fieldset disabled={locked} className="vt-cue-list">
      <details className="vt-type">
        <summary className="vt-fold"><Type size={15}/><span>{t("字体与位置","Font & placement")}</span><small>{single?t(`第 ${which+1} 句`,`Cue ${which+1}`):t("本镜","Shot")}</small><ChevronDown size={15}/></summary>
        <div className="vt-stack">
          <div className="vt-field"><span>{t("样式作用范围","Style scope")}</span>
            <Choice zh={zh} aria-label={t("样式作用范围","Style scope")} value={single?which:-1} onChange={e=>choose(Number(e.target.value))}>
              <option value={-1}>{t("本镜默认样式","Shot default")}</option>
              {cues.map((c,i)=><option key={i} value={i}>{i+1} · {c.text}</option>)}
            </Choice>
          </div>
          {single && <button type="button" className="vt-link" onClick={()=>update(which,{style:undefined})}>{t("此句跟随本镜样式","Use shot style for this cue")}</button>}
          <div className="vt-type-sample" aria-hidden="true">
            <span style={{fontFamily:style.font,color:style.color,background:style.background,bottom:`${style.bottom}%`,transform:`translateY(${style.bottom}%)`,fontSize:`${style.size*.48}px`,WebkitTextStroke:`${style.stroke*.48}px #000`,paintOrder:"stroke fill"}}>
              {cues[single?which:0]?.text || t("字幕示例","Caption sample")}
            </span>
          </div>
          <div className="vt-type-inputs">
            <div><span>{t("字体","Font")}</span>
              <Choice zh={zh} aria-label={t("字体","Font")} value={style.font} onChange={e=>updateStyle({font:e.target.value})}>
                {[["system-ui","系统","System"],["sans-serif","黑体","Sans"],["serif","宋体","Serif"],["monospace","等宽","Mono"]].map(([id,cn,en])=><option key={id} value={id}>{t(cn,en)}</option>)}
              </Choice>
            </div>
            <div><span>{t("底色","Background")}</span>
              <Choice zh={zh} aria-label={t("底色","Background")} value={style.background} onChange={e=>updateStyle({background:e.target.value})}>
                {[["transparent","透明","Clear"],["#000000aa","半透明","Shade"],["#000000","黑色","Black"],["#ffffffcc","白色","White"]].map(([id,cn,en])=><option key={id} value={id}>{t(cn,en)}</option>)}
              </Choice>
            </div>
            <label>{t("字色","Color")}<input type="color" value={style.color} onChange={e=>updateStyle({color:e.target.value})}/></label>
          </div>
          {[["size","字号","Size",16,80],["bottom","距底部","Bottom",2,86],["stroke","描边","Stroke",0,5]].map(([id,cn,en,min,max])=>
            <label className="vt-slider" key={id}>{t(cn,en)}<input type="range" min={min} max={max} value={style[id]} onChange={e=>updateStyle({[id]:Number(e.target.value)})}/><output>{style[id]}{id==="bottom"?"%":""}</output></label>)}
          <div className="vt-actions"><button type="button" onClick={()=>applyAll(style)}>{t("应用样式到所有未锁定镜头","Apply style to unlocked shots")}</button></div>
        </div>
      </details>
      {!cues.length && <p className="vt-empty">{t("这一镜还没有字幕。","No captions in this shot.")}</p>}
      {cues.map((cue,i)=>{
        const text=Array.from(cue.text),half=Math.ceil(text.length/2),mid=Math.round((cue.start+cue.end)*500)/1000;
        const invalidTime=cue.start<0 || cue.end<=cue.start || cue.end>scene.duration+.001 || (i>0 && cue.start<cues[i-1].end);
        return <section key={i} className="vt-cue" data-selected={i===which} data-invalid={invalidTime || !cue.text.trim()}>
          <div className="vt-section-title">
            <strong>{t(`第 ${i+1} 句`,`Cue ${i+1}`)}</strong>
            <button type="button" className="vt-link" disabled={invalidTime} onClick={()=>seek(cue.start)}><Crosshair size={14}/>{t("定位","Locate")}</button>
          </div>
          <textarea data-lane={`caption-${i}`} rows={2} aria-label={t(`字幕 ${i+1}`,`Caption ${i+1}`)} value={cue.text} maxLength={400} onChange={e=>update(i,{text:e.target.value})}/>
          <div className="vt-times">{["start","end"].map(k=>{
            const label=k==="start"?t("开始","Start"):t("结束","End");
            return <label key={k}>{label}<input aria-label={`${i+1} ${label}`} type="number" value={cue[k]} step={.01} min={0} max={scene.duration} onChange={e=>update(i,{[k]:Number(e.target.value)})}/>s</label>;
          })}</div>
          {invalidTime && <p role="alert">{t(`请检查时间顺序和重叠，范围为 0–${scene.duration} 秒。`,`Check overlaps and timing within 0–${scene.duration}s.`)}</p>}
          {!cue.text.trim() && <p role="alert">{t("请填写字幕。","Enter a caption.")}</p>}
          <div className="vt-cue-tools">
            <button type="button" disabled={cueLimit || text.length<2 || mid<=cue.start || mid>=cue.end} onClick={()=>replace(i,1,{...cue,end:mid,text:text.slice(0,half).join("")},{...cue,start:mid,text:text.slice(half).join("")})}><Scissors size={14}/>{t("断句","Split")}</button>
            {cues[i+1] && <button type="button" disabled={cue.text.length+cues[i+1].text.length>=400} onClick={()=>replace(i,2,{...cue,text:`${cue.text} ${cues[i+1].text}`,end:cues[i+1].end})}><Merge size={14}/>{t("合并下句","Join next")}</button>}
            <button type="button" className="vt-remove" aria-label={t(`移除第 ${i+1} 句`,`Remove cue ${i+1}`)} onClick={()=>replace(i,1)}><Trash2 size={15}/></button>
          </div>
        </section>;
      })}
      {totalChars>800 && <p role="alert">{t(`本镜字幕最多 800 字，已超出 ${totalChars-800} 字。`,`Shot captions exceed 800 characters by ${totalChars-800}.`)}</p>}
      <div className="vt-actions">
        {canAdd && <button type="button" onClick={()=>replace(cues.length,0,{text:"",start:cues.at(-1)?.end||0,end:scene.duration})}><Plus size={14}/>{t("添加字幕","Add cue")}</button>}
        <button type="button" disabled={!scene.subtitles && !scene.captionStyle} onClick={()=>{choose(-1);patch({subtitles:null,captionStyle:null});}}><RotateCcw size={14}/>{t("恢复跟随旁白","Follow narration")}</button>
      </div>
    </fieldset>
  </div>;
}
