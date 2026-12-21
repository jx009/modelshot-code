"use client";

import {memo,useEffect,useRef,useState} from "react";
import {Check,Pause,Play,Search,Sparkles,X} from "lucide-react";
import {animationStyles} from "@/lib/video/animation-styles";
import {autoGroup,styleGroups,styleRules} from "@/lib/video/style-catalog";
import {styleArtwork} from "@/lib/video/style-art";
import {orderedStudies,studyDesign,studyFrames} from "./style-studies";
import {mountStudy} from "./style-player";
import Modal from "@/components/ui/Modal";
import "./style-picker.css";

const ruleById=new Map(styleRules.map(item=>[item.id,item]));
const label=(item,zh)=>zh?item.zh:item.en;
const motionLabel={
  trace:"Draw the path in sequence",scan:"Pan across the subject",spin:"Rotate around fixed axes",
  swing:"Pivot around an anchor",orbit:"Follow an elliptical orbit",transmit:"Follow the signal",
  rise:"Float upward",toss:"Pass the focus between characters",click:"Follow the pointer",
  blink:"Pulse the cursor",scale:"Scale to the rhythm",dial:"Sweep the pointer",stamp:"Land on the beat",
  pulse:"Emphasize a detail",walk:"Follow the character",pan:"Shift foreground layers",
  zoom:"Push into the scene",register:"Align the color plates",lift:"Lift the foreground"
};

// The static view is also a complete poster. No video requests, animation
// timers, iframe or work on invisible cards. Preview artwork never enters copy.
export const StyleStudy=memo(function StyleStudy({item,playing=false,expanded=false,wallRatio}) {
  const element=useRef(null);
  const control=useRef(null);
  const study=studyDesign(item.id);
  useEffect(()=>{
    const node=element.current;
    if (!node || !study) return;
    function mount() {
      if (!control.current) control.current=mountStudy(node,studyFrames(item,expanded,wallRatio),expanded);
    }
    let observer;
    if (!expanded && typeof IntersectionObserver==="function") {
      observer=new IntersectionObserver(([entry])=>{
        if (entry.isIntersecting) mount();
        else {
          control.current?.dispose();
          control.current=null;
        }
      },{rootMargin:wallRatio?"160px":"220px"});
      observer.observe(node);
    } else mount();
    return ()=>{
      observer?.disconnect();
      control.current?.dispose();
      control.current=null;
    };
  },[item,study,expanded,wallRatio]);
  useEffect(()=>{
    if (!expanded) return;
    if (playing) control.current?.play();
    else control.current?.pause();
  },[expanded,playing,item]);
  return <span aria-hidden="true" className="lt-study" data-style={item.id} data-playing={playing}
    style={{backgroundColor:item.paper,color:item.ink,aspectRatio:wallRatio?.replace(":","/")}}>
    {study?<span ref={element} className="lt-projection"/>:<b>{item.title || item.en}</b>}
    {expanded && study && <span className="lt-playhead" data-progress=""/>}
  </span>;
});

export function StylePreview({item,zh,onClose,onChoose,disabled=false}) {
  const t=(cn,en)=>zh?cn:en;
  const [paused,setPaused]=useState(false);
  const rule=ruleById.get(item.id);
  const description=!rule?item.brief:zh?rule.motion+"。"+rule.camera+"。":
    styleGroups.find(g=>g.id===rule.group)?.en+" · "+(motionLabel[styleArtwork(item.id,item)?.movement] || "Animate the subject");
  return <Modal label={label(item,zh)} className="lt-preview" onClose={onClose}>
    <div className="lt-preview-stage">
      <StyleStudy item={item} expanded playing={!paused}/>
      <button type="button" className="lt-close" aria-label={t("关闭","Close")} onClick={onClose}><X size={19}/></button>
      <button type="button" className="lt-play" aria-label={paused?t("播放","Play"):t("暂停","Pause")} onClick={()=>setPaused(!paused)}>
        {paused?<Play size={17}/>:<Pause size={17}/>}
      </button>
    </div>
    <div className="lt-preview-info">
      <h3>{label(item,zh)}</h3>
      <p>{description}</p>
      <button type="button" disabled={disabled} onClick={onChoose?()=>onChoose(item.id):onClose}>
        {onChoose?t("用这个风格","Use this style"):t("返回预览","Back to example")}
      </button>
    </div>
  </Modal>;
}

function filterChoices(styles,group,query) {
  const text=query.trim().toLowerCase();
  return styles.filter(s=>{
    const rule=ruleById.get(s.id);
    return (!group || group.id===(s.group || rule?.group)) &&
      (!text || [s.zh,s.en,rule?.component,rule?.motion,studyDesign(s.id)?.heading].join(" ").toLowerCase().includes(text));
  });
}

function move(event) {
  const items=Array.from(event.currentTarget.querySelectorAll("button[data-preset]"));
  const index=items.indexOf(event.target);
  if (index<0) return;
  const columns=getComputedStyle(event.currentTarget).gridTemplateColumns.split(" ").length;
  const next={ArrowUp:index-columns,ArrowDown:index+columns,ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:items.length-1}[event.key];
  if (!Number.isInteger(next)) return;
  event.preventDefault();
  items[Math.min(items.length-1,Math.max(0,next))]?.focus();
}

export default function AnimationStyles({value,onChange,zh,styles=animationStyles,disabled=false,compact=false,
  gallery=false,allowGroup=false,approval=false,revision=false,kind="html",headerAction}) {
  const t=(cn,en)=>zh?cn:en;
  const [category,setCategory]=useState(()=>autoGroup(value)?.id || "");
  const [query,setQuery]=useState("");
  const [preview,setPreview]=useState(null);
  const groups=styleGroups.filter(g=>styles.some(s=>(s.group || ruleById.get(s.id)?.group)===g.id));
  const filters=[{id:"",zh:"全部",en:"All"},...groups];
  const group=groups.find(g=>g.id===category);
  const candidates=filterChoices(styles,group,query);
  // Reserve every card's position up front. StyleStudy mounts the actual SVG
  // only near the viewport, so scrolling never needs a "show all" step.
  const items=gallery && !group && !query.trim()?orderedStudies(candidates):candidates;
  const active=items.find(s=>s.id===preview);
  const title=t("视觉风格","Visual style");
  const auto=approval?t("沿用原案","Keep original"):revision?t("重新设计","Redesign"):t("AI 自动选","Auto style");
  function choose(id) {setPreview(null);onChange(id);}
  function browse(id) {setCategory(id);setQuery("");}
  function autoButton(id,text) {
    return <button type="button" className="lt-auto" aria-pressed={value===id} disabled={disabled} onClick={()=>choose(id)}>
      <Sparkles size={14}/>{text}{value===id && <Check size={13}/>}
    </button>;
  }
  return <div className="lt-picker" data-layout={gallery?"gallery":compact?"compact":"inspector"}>
    <div className="lt-style-tools">
      <div className="lt-style-line">
        {gallery?<h2>{kind==="svg"?t("动画模板","Animation templates"):t("视频模板","Video templates")}
          <small>{items.length===styles.length?styles.length:items.length+" / "+styles.length}</small>
        </h2>:<strong>{title}</strong>}
        {autoButton("",auto)}
        {headerAction}
      </div>
      {!!groups.length && <div className="lt-filters">
        <div className="lt-groups" role="group" aria-label={t("影片类型","Film type")}>
          {filters.map(g=><button type="button" key={g.id} disabled={disabled}
            aria-pressed={(group?.id || "")===g.id} onClick={()=>browse(g.id)}>{label(g,zh)}</button>)}
        </div>
        <select className="lt-category" aria-label={t("按影片类型筛选","Filter by film type")} disabled={disabled} value={group?.id || ""} onChange={event=>browse(event.target.value)}>
          {filters.map(g=><option key={g.id} value={g.id}>{g.id?label(g,zh):t("全部类型","All types")}</option>)}
        </select>
        <label className="lt-search"><Search size={15}/>
          <input type="search" aria-label={gallery?t("搜索模板","Search templates"):t("搜索风格","Search styles")} value={query}
            placeholder={gallery?t("搜索模板","Find a template"):t("搜索风格","Find a style")} onChange={e=>setQuery(e.target.value)}/>
        </label>
      </div>}
      {group && allowGroup && !query.trim() && <div className="lt-choose-group">
        {autoButton("auto:"+group.id,zh?"AI 在「"+group.zh+"」中挑选":"Auto · "+group.en)}
      </div>}
    </div>
    <div className="an-styles lt-style-grid" role={gallery?"group":"radiogroup"} aria-label={title} onKeyDown={move}>
      {items.map(item=>{
        const checked=value===item.id;
        const name=label(item,zh);
        return <button type="button" key={item.id} data-preset={item.id} disabled={disabled}
          role={gallery?undefined:"radio"} aria-checked={gallery?undefined:checked} aria-pressed={gallery?checked:undefined}
          aria-label={name} title={zh?ruleById.get(item.id)?.motion:name}
          onClick={()=>{if (gallery) setPreview(item.id); else choose(item.id);}}>
          <StyleStudy item={item}/>
          <span className="lt-study-label">{name}{checked?<Check size={15}/>:gallery?<Play size={13}/>:null}</span>
        </button>;
      })}
    </div>
    {!styles.length?<p className="lt-empty">{t("当前模型没有可用模板。","No templates available for this model.")}</p>:!items.length && <p className="lt-empty">{t("没有匹配的风格。","No matching styles. ")}
      <button type="button" onClick={()=>browse("")}>{t("查看全部","Show all")}</button></p>}
    {active && <StylePreview item={active} zh={zh} onClose={()=>setPreview(null)} onChoose={choose} disabled={disabled}/>}
  </div>;
}
