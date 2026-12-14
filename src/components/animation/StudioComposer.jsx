"use client";

import { useState } from "react";
import { AtSign, Bot, ChevronDown, FolderOpen, LoaderCircle, Maximize, Minimize, Palette, Paperclip, ReceiptText, Send, Volume2 } from "lucide-react";
import { sendOnEnter } from "@/lib/video/composer-keys";
import { Choice } from "./DirectorControls";
import { Flyout } from "./AnimationWorkspace";

// Keep one set of choices and one authorization path for the quick selector
// and Setup. Shorten the trigger only; the list always shows the full names.
export function DirectorChoice({zh,models,director,disabled,change,compact=false}) {
  const title=zh?"导演模型":"Director";
  const name=director?.label;
  const short=name?.replace(/^OpenAI 兼容\s*·\s*/,"").replace(/\s*[（(]SVG\s*\/\s*HTML[）)]$/i,"");
  return <Choice zh={zh} className={compact?"vs-director-chip":""} icon={compact?Bot:undefined}
    aria-label={compact && name?`${title} · ${name}`:title} displayValue={compact?<>{short && <small>{zh?"模型":"Model"}</small>}{short || title}</>:undefined}
    value={director?.id || ""} disabled={disabled} onChange={e=>{if(e.target.value!==director?.id) change(e.target.value);}}>
    {!director && <option value="" disabled>{zh?"请选择导演模型":"Select a director"}</option>}
    {models.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
  </Choice>;
}

function Parameter({title,value,icon,open,active,popup,disabled}) {
  const description=value && value!==title?`${title} · ${value}`:title;
  return <button type="button" title={description} aria-label={description} disabled={disabled || !open}
    aria-expanded={open?active:undefined} aria-haspopup={popup} onClick={open}>
    {icon}<span>{value && value!==title && <small>{title}</small>}{value || title}</span>{open && <ChevronDown size={12}/>}
  </button>;
}

export function ComposerParameters({zh,ratio,directorProps,voice,style,swatch,active,onRatio,onVoice,onStyle,busy,styleDisabled,ratioDisabled}) {
  const t=(cn,en)=>zh?cn:en;
  const [w,h]=ratio.split(":").map(Number);
  const shape=w>0 && h>0?{width:Math.max(7,Math.round(15*w/Math.max(w,h))),height:Math.max(7,Math.round(15*h/Math.max(w,h)))}:undefined;
  return <div className="vs-parameters" role="group" aria-label={t("创作参数","Creative settings")}>
    <Parameter title={t("画幅","Aspect ratio")} value={ratio} icon={<i aria-hidden style={shape}/>} disabled={ratioDisabled} open={onRatio} popup={onRatio?"dialog":undefined}/>
    <DirectorChoice {...directorProps} compact/>
    {onVoice && <Parameter title={t("音色","Voice")} value={voice} icon={<Volume2 size={14}/>} active={active==="voice"} disabled={busy} open={onVoice}/>}
    {onStyle && <Parameter title={t("风格","Style")} value={style} active={active==="style"} disabled={styleDisabled} open={onStyle}
      icon={swatch?<i className="vs-style-sample" aria-hidden style={{backgroundColor:swatch}}/>:<Palette size={14}/>}/>}
  </div>;
}

export default function StudioComposer({zh,editor,parameters,children,scope,scopeLabel,scoped,assets,mention,usage,
  draft,limit,count,placeholder,change,recording,sending,canSubmit,submit}) {
  const t=(cn,en)=>zh?cn:en;
  const [expanded,expand]=useState(false);
  const grow=expanded?t("收起输入框","Collapse editor"):t("展开输入框","Expand editor");
  const library=t("素材库","Media library");
  const attach=t("添加素材","Add media");
  const toggleSize=()=>{
    expand(value=>!value);
    requestAnimationFrame(()=>editor.current?.focus({preventScroll:true}));
  };
  return <form className="vs-prompt" data-expanded={expanded} onSubmit={event=>{
    event.preventDefault();
    if(canSubmit) submit();
  }}>
    {parameters}
    <div className="an-composer vs-draft">
      {children}
      <textarea ref={editor} rows={2} maxLength={limit} value={draft} disabled={recording} placeholder={placeholder}
        aria-label={t("修改要求","Your request")} aria-keyshortcuts="Enter" onChange={event=>change(event.target.value)}
        onKeyDown={event=>{
          if (event.key==="Escape" && expanded && !event.nativeEvent.isComposing) {
            event.preventDefault(); event.stopPropagation(); expand(false); return;
          }
          sendOnEnter(event);
        }}/>
      <div className="vs-compose-actions" data-scoped={scoped}>
        {assets && (mention?<Flyout label={attach} icon={<Paperclip size={17}/>} up align="left">
          {mention}
          <button data-dismiss type="button" disabled={assets.disabled} onClick={assets.open}><FolderOpen size={16}/>{library}</button>
        </Flyout>:<button type="button" aria-label={library} title={library} disabled={assets.disabled} onClick={assets.open}><Paperclip size={17}/></button>)}
        {scope && <div className="vs-scope-menu"><Flyout label={scopeLabel} icon={<AtSign size={17}/>} up align="left">{scope}</Flyout></div>}
        <button type="button" title={grow} aria-label={grow} aria-expanded={expanded} onClick={toggleSize}>
          {expanded?<Minimize size={16}/>:<Maximize size={16}/>}
        </button>
        <span className="vs-copy-count" data-near={count>=1800} title={t("含素材引用","Includes references")}>{count}/2000</span>
        <div className="vs-compose-end">
          {usage && <button type="button" className="vs-usage" aria-expanded={usage.active} title={usage.label} aria-label={usage.label}
            onClick={usage.open} disabled={recording}><ReceiptText size={16}/></button>}
          <button type="submit" aria-label={t("发送","Send")} title={t("发送 · Enter，换行请按 Shift + Enter","Send · Enter, new line · Shift + Enter")} disabled={!canSubmit}>
            {sending?<LoaderCircle size={16} className="motion-safe:animate-spin"/>:<Send size={15}/>}<span>{t("发送","Send")}</span>
          </button>
        </div>
      </div>
    </div>
  </form>;
}
