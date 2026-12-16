"use client";

import { useMemo,useState,useRef } from "react";
import { X } from "lucide-react";
import Modal from "@/components/ui/Modal";
import { Choice,useDecision } from "./DirectorControls";
import { ANIMATION_RATIOS,canvasSize,previewDocument } from "@/lib/domain/studio/animation-templates";
import {fitVectorLoop,vectorTimingIssue,vectorScore,staggerVector} from "@/lib/video/vector-timing";
import {mixPlan} from "@/lib/video/audio-plan";
import {filmSeconds, MAX_SVG_SECONDS} from "@/lib/video/shot-plan";
import AnimationPreview from "./AnimationPreview";

const motion="animate,animateTransform,animateMotion,set";
const seconds=value=>/^[-+]?(?:\d*\.)?\d+(?:ms|s)?$/.test(value || "") ? parseFloat(value)/(value.endsWith("ms")?1000:1) : null;
function parse(source) {
  if (/<!/i.test(source)) return null;
  const doc=new DOMParser().parseFromString(source,"image/svg+xml");
  if (doc.querySelector("parsererror") || doc.documentElement.localName!=="svg") return null;
  return doc;
}
function configure(source,ratio,duration,base,changes) {
  const doc=parse(source);
  if (!doc) return null;
  const [width,height]=canvasSize(ratio);
  const root=doc.documentElement;
  root.setAttribute("width",width);root.setAttribute("height",height);
  root.setAttribute("preserveAspectRatio","xMidYMid meet");
  const nodes=shapes(doc),positions=new Map(nodes.map((node,i)=>[node,i]));
  const entries=[...doc.querySelectorAll(motion)].map((node,i)=>{
    const attrs=changes[i] || {};
    const length=seconds(node.getAttribute("dur")), start=seconds(node.getAttribute("begin")||"0s");
    const begin=attrs.begin ?? (start===null?null:start*duration/base);
    const dur=attrs.dur ?? (length===null?null:length*duration/base);
    if (begin!==null) node.setAttribute("begin",`${Number(begin.toFixed(4))}s`);
    if (dur!==null && node.localName!=="set") node.setAttribute("dur",`${Number(dur.toFixed(4))}s`);
    if (attrs.loop!==undefined) node.setAttribute("repeatCount",attrs.loop?"indefinite":"1");
    const parent=node.parentElement;
    if (attrs.trace && parent?.localName==="path") {
      parent.setAttribute("pathLength","1");parent.setAttribute("stroke-dasharray","1");
      const trace=doc.createElementNS(root.namespaceURI,"animate");
      trace.setAttribute("attributeName","stroke-dashoffset");trace.setAttribute("from","1");trace.setAttribute("to","0");
      trace.setAttribute("dur",`${dur || duration}s`);trace.setAttribute("begin",`${begin||0}s`);
      trace.setAttribute("fill","freeze");parent.appendChild(trace);
    }
    const owner=node.getAttribute("href") || node.getAttribute("xlink:href");
    const subject=owner?doc.getElementById(owner.slice(1)):parent;
    const parents=[];
    for (let ancestor=subject;ancestor;ancestor=ancestor.parentElement) if (positions.has(ancestor)) parents.push(positions.get(ancestor));
    return {begin,dur,parents,loop:node.getAttribute("repeatCount")==="indefinite",name:subject?.id || subject?.localName,attribute:node.getAttribute("attributeName") || node.localName,path:parent?.localName==="path"};
  });
  const targets=nodes.map((node,index)=>({index,name:node.id || node.localName,path:node.localName==="path",
    group:positions.get(node.parentElement?.closest("g")),container:node.localName==="g"}));
  return {entries,targets,source:new XMLSerializer().serializeToString(root),width,height};
}
function shapes(doc) {
  return [...doc.querySelectorAll("g,path,circle,ellipse,rect,line,polyline,polygon,text,use")]
    .filter(node=>!node.closest("defs,clipPath,mask,pattern,symbol,marker"));
}
function addMotion(svg,target,effect,duration) {
  const doc=parse(svg),node=shapes(doc)[target];
  if (!node) return null;
  const transform=effect==="rise";
  const animation=doc.createElementNS(doc.documentElement.namespaceURI,transform?"animateTransform":"animate");
  const trace=effect==="trace";
  if (trace) {
    if (node.localName!=="path") return null;
    node.setAttribute("pathLength","1");node.setAttribute("stroke-dasharray","1");
    if (!node.getAttribute("stroke") || node.getAttribute("stroke")==="none") node.setAttribute("stroke",node.getAttribute("fill") && node.getAttribute("fill")!=="none"?node.getAttribute("fill"):"#475569");
  }
  const attrs={attributeName:transform?"transform":trace?"stroke-dashoffset":"opacity",begin:"0s",fill:"freeze",dur:`${duration}s`,
    ...(transform?{type:"translate",additive:"sum",values:"0 32;0 0;0 32"}:trace?{from:"1",to:"0"}:{values:"0.25;1;0.25"})};
  for (const [name,value] of Object.entries(attrs)) animation.setAttribute(name,value);
  node.appendChild(animation);
  const index=[...doc.querySelectorAll(motion)].indexOf(animation);
  return {source:new XMLSerializer().serializeToString(doc.documentElement),index};
}
export default function VectorEditor({file,session,run,zh,close,save,busy}) {
  const t=(cn,en)=>zh?cn:en;
  const [source,replace]=useState(file.sources["animation.svg"]),[changes,edit]=useState({});
  const [base,setBase]=useState(session.duration),[target,choose]=useState(0);
  const [past,remember]=useState([]),[future,redo]=useState([]);
  const [score,include]=useState(true),[local,restrict]=useState(false);
  const [ask,decision]=useDecision(zh),player=useRef(null);
  const [ratio,setRatio]=useState(session.ratio),[duration,setDuration]=useState(session.duration),[index,select]=useState(0);
  const [error,setError]=useState("");
  const result=useMemo(()=>configure(source,ratio,duration,base,changes),[source,ratio,duration,base,changes]);
  const scoped=result?.entries.flatMap((entry,i)=>!local || entry.parents.includes(target)?[i]:[]) || [];
  const slot=scoped.includes(index)?index:scoped[0];
  const entry=result?.entries[slot],shape=result?.targets[target];
  const issue=entry && vectorTimingIssue(entry,duration);
  const pageSize=12,page=Math.floor(target/pageSize);
  const visibleTargets=result?.targets.slice(page*pageSize,(page+1)*pageSize) || [];
  const soundtrack=useMemo(()=>{
    try {return mixPlan({},[],vectorScore(file.score,session.duration,duration,score),duration);}
    catch {return null;}
  },[file.score,session.duration,duration,score]);
  function state() {return {source,changes,base,index,target,ratio,duration,score,local};}
  function checkpoint() {remember(rows=>[...rows.slice(-19),state()]);redo([]);setError("");}
  function patch(change) {
    if (!entry) return;
    checkpoint();select(slot);edit(prev=>({...prev,[slot]:{...prev[slot],...change}}));
  }
  function chooseShape(i) {
    if (!result.targets[i]) return;
    choose(i);restrict(true);
    const first=result.entries.findIndex(item=>item.parents.includes(i));
    if (first>=0) select(first);
  }
  function resize(seconds) {
    if (!Number.isFinite(seconds)) return;
    const next=Math.min(MAX_SVG_SECONDS,Math.round(filmSeconds(seconds)));
    if (next===duration) return;
    checkpoint();
    edit(Object.fromEntries(Object.entries(changes).map(([i,c])=>[i,{...c,
      ...(c.dur!=null?{dur:c.dur*next/duration}:{}),...(c.begin!=null?{begin:c.begin*next/duration}:{})}])));
    setDuration(next);
  }
  function travel(forward) {
    const prev=(forward?future:past).at(-1);
    if (!prev) return;
    if (forward) {remember([...past,state()]);redo(future.slice(0,-1));}
    else {redo([...future,state()]);remember(past.slice(0,-1));}
    replace(prev.source);edit(prev.changes);setBase(prev.base);select(prev.index);choose(prev.target);setRatio(prev.ratio);setDuration(prev.duration);include(prev.score);restrict(prev.local);setError("");
  }
  async function leave() {
    if (busy) return;
    if (!past.length || await ask(t("放弃未保存的矢量修改？原版保持不变。","Discard pending vector edits? The original will be kept."))) close();
  }
  function install(next,slot=0) {
    if (!next || next.length>300000) return setError(t("动画内容过大，请减少节点。","Too many animation nodes."));
    checkpoint();
    replace(next);edit({});setBase(duration);select(slot);setError("");
  }
  function append(effect) {
    const created=addMotion(result.source,target,effect,duration);
    if (created) install(created.source,created.index);
  }
  function remove() {
    const doc=parse(result.source);
    doc.querySelectorAll(motion)[slot]?.remove();
    install(new XMLSerializer().serializeToString(doc.documentElement),Math.max(0,slot-1));
  }
  async function upload(file) {
    if (!file) return;
    if (file.size>300000) return setError(t("文件不得超过 300 KB","Use an SVG up to 300 KB"));
    const value=await file.text();
    if (!parse(value)) return setError(t("不是可用的独立 SVG 文件","Invalid SVG document"));
    // Never preview unvalidated uploaded markup. Approval is server-side.
    const response=await save({source:value,checkOnly:true,revision:run.revision,ratio,duration});
    if (!response) return setError(t("未通过 SVG 安全与动画校验","SVG animation validation failed"));
    install(value);choose(0);restrict(false);
  }
  const title=t("矢量动效","Vector motion");
  return <Modal label={title} className="an-version-dialog an-vector-edit" onClose={leave}>
    {decision}
    <header><b>{title}</b><Choice zh={zh} aria-label={t("画幅","Frame")} value={ratio} onChange={e=>{checkpoint();setRatio(e.target.value);}}>{ANIMATION_RATIOS.map(r=><option key={r}>{r}</option>)}</Choice>
      <label>{t("总长","Duration")} <input type="number" min={1} max={MAX_SVG_SECONDS} value={duration} onChange={e=>resize(Number(e.target.value))}/>s</label>
      <label>{t("替换 SVG","Replace SVG")} <input type="file" disabled={busy} accept="image/svg+xml,.svg" onChange={e=>upload(e.target.files?.[0])}/></label>
      <button type="button" className="ml-auto" disabled={busy} onClick={leave} aria-label={t("关闭","Close")}><X size={16}/></button>
    </header>
    <div className="an-shot-tools an-vector-actions">
      <button type="button" disabled={!past.length || busy} onClick={()=>travel(false)}>{t("撤销","Undo")}</button>
      <button type="button" disabled={!future.length || busy} onClick={()=>travel(true)}>{t("重做","Redo")}</button>
      {!!file.score?.length && <label><input type="checkbox" checked={score} onChange={e=>{checkpoint();include(e.target.checked);}}/> {t("保留配乐 · SVG 源文件仍无声","Keep score · SVG source remains silent")}</label>}
      <small>{t("点画面选图形，或在下方选择分组。","Pick a shape on the canvas or a group below.")}</small>
    </div>
    {result && <AnimationPreview ref={player} tracks={soundtrack || undefined} onVectorPick={chooseShape} key={JSON.stringify([source,ratio,duration,changes,score])} svg zh={zh} width={result.width} height={result.height} duration={duration} preview={previewDocument("svg",result.source,false,"",duration)}/>}
    <footer>
      {result?.targets.length>0 && <div className="an-shot-tools">
        <Choice zh={zh} aria-label={t("选择图形或分组","Choose shape or group")} value={target} onChange={e=>chooseShape(Number(e.target.value))}>
          {visibleTargets.map(v=><option key={v.index} value={v.index}>{v.index+1} · {v.name}</option>)}
        </Choice>
        {result.targets.length>pageSize && <><button type="button" disabled={!page} aria-label={t("上一组图形","Previous shapes")} onClick={()=>chooseShape((page-1)*pageSize)}>‹</button><small>{page+1}/{Math.ceil(result.targets.length/pageSize)}</small><button type="button" disabled={(page+1)*pageSize>=result.targets.length} aria-label={t("下一组图形","Next shapes")} onClick={()=>chooseShape((page+1)*pageSize)}>›</button></>}
        {shape?.group!=null && <button type="button" onClick={()=>chooseShape(shape.group)}>{t("选上级分组","Parent group")}</button>}
        <button type="button" aria-pressed={local} onClick={()=>restrict(v=>!v)}>{local?t("仅所选图形及子元素","Selection only"):t("全部动效","All motion")} · {scoped.length}</button>
        <button type="button" onClick={()=>append("fade")}>{t("添加呼吸","Add pulse")}</button>
        <button type="button" onClick={()=>append("rise")}>{t("添加浮动","Add float")}</button>
        {result.targets[target]?.path && <button type="button" onClick={()=>append("trace")}>{t("添加描边","Add trace")}</button>}
        {entry && <button type="button" onClick={remove}>{t("移除所选动效","Remove selected motion")}</button>}

      </div>}
      {!entry && !!result?.entries.length && <p>{t("本组没有动效，可添加或切回全部动效。","No motion on this selection. Add one or switch to all motion.")}</p>}
      {!result?.entries.length && <p>{t("选中图形添加动效，静态 SVG 不能直接作为成片保存。","Add motion to a shape before saving a static SVG.")}</p>}
      {entry && <><Choice zh={zh} aria-label={t("动画元素","Animated element")} value={slot} onChange={e=>select(Number(e.target.value))}>{scoped.map(i=><option key={i} value={i}>{i+1} · {result.entries[i].name} / {result.entries[i].attribute}</option>)}</Choice>
        {entry.begin!==null && <label>{t("入场时间","Start")} <input type="number" step={.1} min={-MAX_SVG_SECONDS} max={MAX_SVG_SECONDS} value={Number(entry.begin.toFixed(4))} onChange={e=>patch({begin:Number(e.target.value)})}/>s</label>}
        {entry.dur!==null && <label>{t("运动时长","Length")} <input type="number" min={.01} step={.1} max={MAX_SVG_SECONDS} value={Number(entry.dur.toFixed(4))} onChange={e=>patch({dur:Math.max(.01,Number(e.target.value))})}/>s</label>}
        <label><input type="checkbox" checked={entry.loop} onChange={e=>patch({loop:e.target.checked})}/> {t("循环","Loop")}</label>
        {entry.path && <label><input type="checkbox" checked={!!changes[slot]?.trace} onChange={e=>patch({trace:e.target.checked})}/>{t("路径描边","Trace path")}</label>}
      </>}
      {entry?.begin!=null && <button type="button" onClick={()=>player.current?.seek(Math.min(duration,Math.max(0,entry.begin)))}>{t("定位入场","Seek to start")}</button>}
      {issue && <p role="status">{({linked:t("此动作使用关联时钟，保留原计时。","Keeping linked timing."),outside:t("动作不在当前片长内。","This motion is outside the clip."),trim:t("动作会在片尾被截断。","This motion extends past the cut."),seam:t("循环周期与片长不匹配，衔接可能跳变。","The period does not divide the clip. Check the seam.")})[issue]}</p>}
      {entry?.dur && entry.begin!=null && <button type="button" onClick={()=>patch(fitVectorLoop(entry,duration))}>{t("匹配整圈周期","Fit whole cycles")}</button>}
      {scoped.length>1 && <button type="button" onClick={()=>{
        checkpoint();edit(staggerVector(result.entries,changes,scoped,duration));
      }}>{local?t("仅本组错峰入场","Stagger selection"):t("全部错峰入场","Stagger all")}</button>}
      <button type="button" disabled={!scoped.some(i=>changes[i])} onClick={()=>{checkpoint();edit(Object.fromEntries(Object.entries(changes).filter(([i])=>!scoped.includes(Number(i)))));}}>{t("还原所选节奏","Reset selected timing")}</button>
      {!soundtrack && <p role="alert">{t("缩短后乐谱过密，请增加时长或关闭配乐。","The retimed score is too dense. Extend the duration or turn it off.")}</p>}
      {error && <p role="alert">{error}</p>}
      <button className="an-primary-action" disabled={busy || !result?.entries.length || !soundtrack} onClick={async()=>{
        const ok=await save({source:result.source,ratio,duration,score,revision:run.revision});
        if (!ok) setError(t("保存未确认，请核对版本和动效后重试。","Save not confirmed. Check version and motion before retrying."));
      }}>{t("保存新版 · 0 积分","Save version · free")}</button>
    </footer>
  </Modal>;
}
