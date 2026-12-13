"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Music4, Upload, Trash2, ArrowUp, ArrowDown, LoaderCircle } from "lucide-react";
import {Choice,useDecision} from "@/components/animation/DirectorControls";
import LoopPicker from "@/components/animation/LoopPicker";
import {musicBeds,accents} from "@/lib/video/audio-library";
import { useAdminReason } from "@/hooks/useAdminReason";

const EXTENSIONS = ["mp3", "wav", "m4a", "aac", "flac", "ogg"];
const errorCopy = {
  MUSIC_RIGHTS_REQUIRED:"请补齐作者、来源、许可证，并确认可商用和再分发。",
  VIDEO_MEDIA_FORMAT_INVALID: "仅支持 MP3、WAV、M4A、AAC、FLAC、OGG 音频。",
  VIDEO_MEDIA_INVALID: "音频无法读取，请换一个文件。",
  MOTION_RENDER_UNAVAILABLE: "音视频工具服务未就绪，暂时无法读取音频时长。",
  PAYLOAD_TOO_LARGE: "单首音乐不能超过 32 MB。",
};
async function read(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(errorCopy[data.code] || data.error || data.code || "操作失败，请重试。");
  return data;
}
const minutes = seconds => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;

// 分镜成片的平台曲库：上传可商用背景音乐，用户在分镜表中选择。
function TrackCues({track,save,busy}) {
  const [cues,set]=useState(()=>({scene:track.scene || "",bpm:track.bpm || null,preview:track.preview || 0,sync:track.sync || 0,region:track.region || null}));
  const [name,rename]=useState(track.name),[mood,tag]=useState(track.mood || "");
  const effect=track.category==="effect";
  const valid=name.trim() && (cues.bpm==null || Number.isInteger(cues.bpm) && cues.bpm>=30 && cues.bpm<=300) && cues.sync>=0 && cues.preview>=0 && Math.max(cues.sync,cues.preview)<track.duration;
  return <details className="text-xs"><summary>编辑名称、场景与节奏</summary>
    <div className="grid gap-2 p-2">
      <label>名称 <input value={name} onChange={e=>rename(e.target.value)} maxLength={60}/></label>
      <label>情绪 <input value={mood} onChange={e=>tag(e.target.value)} maxLength={20}/></label>
      <label>适用场景 <input value={cues.scene} maxLength={60} onChange={e=>set({...cues,scene:e.target.value})}/></label>
      {!effect && <label>节奏 BPM（可留空）<input type="number" min={30} max={300} value={cues.bpm ?? ""} onChange={e=>set({...cues,bpm:e.target.value?Number(e.target.value):null})}/></label>}
      <label>{effect?"动作重音点":"推荐试听起点"}（秒）<input type="number" step={.01} min={0} max={track.duration} value={effect?cues.sync:cues.preview} onChange={e=>set({...cues,[effect?"sync":"preview"]:Number(e.target.value)})}/></label>
      {!effect && track.duration>=.5 && <>
        <LoopPicker src={`/api/admin/music?preview=${encodeURIComponent(track.id)}`} duration={track.duration} initial={cues.region} zh admin disabled={!!busy} apply={region=>set({...cues,region})}/>
        <small>{cues.region?`待保存循环：${cues.region.from}–${cues.region.to}s。已创建的工程不受影响。`:"未指定推荐循环点。"}</small>
      </>}
      <button className="text-primary" type="button" disabled={!valid || busy} onClick={()=>save(track,{name,mood,cues})}>保存曲目信息</button>
    </div>
  </details>;
}

export default function MusicLibrarySettings() {
  const reason = useAdminReason();
  const [ask,dialog]=useDecision(true);
  const [category,choose]=useState("music"),[progress,setProgress]=useState("");
  const [rights,setRights]=useState({author:"",source:"",license:"",attribution:"",commercial:false,redistribution:false});
  const valid=rights.author.trim() && rights.source.trim() && rights.license.trim() && rights.commercial && rights.redistribution;
  const [tracks, setTracks] = useState(null), [canManage, setCanManage] = useState(false);
  const [busy, setBusy] = useState(""), [error, setError] = useState("");
  const [name, setName] = useState(""), [mood, setMood] = useState("");
  const input = useRef(null);
  const apply = useCallback(data => { setTracks(data.tracks); setCanManage(data.canManage); }, []);
  const load = useCallback(async () => apply(await read(await fetch("/api/admin/music", { cache: "no-store" }))), [apply]);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/music", { cache: "no-store", signal: controller.signal }).then(read).then(apply).catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [apply]);

  async function upload(files) {
    if (!valid || busy || !files.length) return;
    if (files.length>20) return setError("每批最多 20 个文件。");
    if (!await ask(`将按同一授权信息逐个转码 ${files.length} 个文件，检查重复、长度和音量。导入后需试听并手动上架。`,"确认导入音频","开始导入")) return;
    setBusy("upload");setError("");
    let imported=0,duplicates=0;
    const failures=[];
    try {
      for (const [i,file] of files.entries()) {
        setProgress(`处理 ${i+1}/${files.length} · ${file.name}`);
        try {
          const extension=file.name.split(".").at(-1).toLowerCase();
          if (!EXTENSIONS.includes(extension)) throw new Error(errorCopy.VIDEO_MEDIA_FORMAT_INVALID);
          if (file.size>32*1024*1024) throw new Error(errorCopy.PAYLOAD_TOO_LARGE);
          const operation=await reason.ask();
          if (!operation) break;
          const title=(files.length===1 && name.trim()) || file.name.replace(/\.[^.]+$/,"").slice(0,60);
          const query=new URLSearchParams({name:title,mood:mood.trim(),extension,category,reason:operation.reason});
          const result=await read(await fetch(`/api/admin/music?${query}`,{method:"POST",headers:{"Content-Type":"application/octet-stream","Idempotency-Key":operation.key,"X-Audio-Rights":encodeURIComponent(JSON.stringify(rights))},body:file}));
          if (result.duplicate) duplicates++; else imported++;
        } catch(err) {failures.push(`${file.name}：${err.message}`);}
      }
      setProgress(`已导入 ${imported} · 跳过重复 ${duplicates} · 失败 ${failures.length}`);
      setError(failures.join("；"));setName("");await load();
    } catch(err) {setError(err.message);} finally {setBusy("");}
  }
  async function change(track, values, method = "PATCH") {
    if (method==="DELETE" && !await ask(`移除「${track.name}」？引用它的历史工程可能需要重新选择音频。`,"删除音频","确认移除")) return;
    if (values.isActive && !await ask(`确认已完整试听「${track.name}」且授权覆盖商用和再分发？`,"发布音频","确认上架")) return;
    const operation = await reason.ask();
    if (!operation) return;
    setBusy(track.id); setError("");
    try {
      await read(await fetch("/api/admin/music", { method, headers: { "Content-Type": "application/json", "Idempotency-Key": operation.key }, body: JSON.stringify({ id: track.id, ...values, reason: operation.reason }) }));
      await load();
    } catch (err) { setError(err.message); }
    finally { setBusy(""); }
  }
  const move = (index, offset) => {
    const other = tracks[index + offset];
    if (other) void change(tracks[index], { sortOrder: other.sortOrder + (offset < 0 ? -1 : 1) });
  };

  return <div className="max-w-4xl space-y-6">
    {reason.dialog}{dialog}
    <div><h1 className="flex items-center gap-3 text-xl font-semibold"><Music4 size={23} />音乐与音效</h1><p className="mt-2 text-sm text-secondary-text">上传可商用的背景音乐，用户在「分镜成片」中选用。请只上传已取得授权或免版权的音乐。</p></div>
    {error && <p role="alert" className="text-sm text-error">{error}</p>}
    <details className="rounded-xl border border-divider p-4 text-sm"><summary>内置开放授权音频 · {musicBeds.length} 首音乐 / {accents.length} 个音效</summary>
      {[...musicBeds,...accents].map(item=><div className="mt-3 flex flex-wrap items-center justify-between gap-2" key={item.id}><span>{item.zh} · {item.author||"Soundza"} · CC0 · {item.duration}s</span><audio className="h-8" controls preload="none" src={item.src}/></div>)}
    </details>
    {progress && <p role="status" className="text-xs">{progress}</p>}
    {canManage && <div className="rounded-2xl border border-divider bg-bg-card p-5 space-y-4">
      <Choice aria-label="音频类型" value={category} onChange={e=>choose(e.target.value)}><option value="music">背景音乐</option><option value="effect">镜头音效</option></Choice>
      <div className="grid gap-3 sm:grid-cols-2">
        {[["author","作者",100],["source","来源 / 授权记录",350],["license","许可证与版本",120],["attribution","署名文字（无要求可留空）",250]].map(([key,label,max])=><label key={key} className="text-xs">{label}
          <input maxLength={max} value={rights[key]} onChange={e=>setRights({...rights,[key]:e.target.value})} className="mt-1 block w-full rounded-lg border border-divider bg-bg-page p-2"/></label>)}
        <label className="text-xs"><input type="checkbox" checked={rights.commercial} onChange={e=>setRights({...rights,commercial:e.target.checked})}/> 允许商用与编辑</label>
        <label className="text-xs"><input type="checkbox" checked={rights.redistribution} onChange={e=>setRights({...rights,redistribution:e.target.checked})}/> 允许随成片和离线工程再分发</label>
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_180px_auto] items-end">
        <label className="block space-y-1 text-xs text-secondary-text"><span>曲目名称（留空使用文件名）</span><input value={name} maxLength={60} onChange={event => setName(event.target.value)} className="w-full rounded-[10px] border border-divider bg-bg-page px-3 py-2 text-sm text-primary-text" placeholder="例如：轻快清晨" /></label>
        <label className="block space-y-1 text-xs text-secondary-text"><span>风格标签（可选）</span><input value={mood} maxLength={20} onChange={event => setMood(event.target.value)} className="w-full rounded-[10px] border border-divider bg-bg-page px-3 py-2 text-sm text-primary-text" placeholder="欢快 / 温暖 / 科技" /></label>
        <button type="button" disabled={Boolean(busy) || !valid} onClick={() => input.current?.click()} className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-primary-btn-text disabled:opacity-50">{busy === "upload" ? <LoaderCircle size={15} className="animate-spin" /> : <Upload size={15} />}批量上传</button>
      </div>
      <p className="text-xs text-secondary-text">支持 MP3、WAV、M4A、AAC、FLAC、OGG，每批最多 20 个文件，单个不超过 32 MB、音乐 10 分钟、音效 120 秒。批量导入使用文件名。</p>
      <input ref={input} hidden multiple type="file" accept=".mp3,.wav,.m4a,.aac,.flac,.ogg,audio/*" onChange={event => { void upload(Array.from(event.target.files || [])); event.target.value = ""; }} />
    </div>}
    {!tracks ? <p className="text-secondary-text" role="status">正在加载曲库…</p> : !tracks.length ? <p className="text-sm text-secondary-text">曲库还是空的，上传第一首背景音乐吧。</p> : <ul className="space-y-2" aria-label="曲目列表" onPlayCapture={e=>{for (const audio of e.currentTarget.querySelectorAll("audio")) if (audio!==e.target) audio.pause();}}>{tracks.map((track, index) => <li key={track.id} className={`flex flex-wrap items-center gap-3 rounded-xl border border-divider bg-bg-card p-3 ${track.isActive ? "" : "opacity-60"}`}>
      <div className="min-w-[180px] flex-1"><p className="text-sm font-medium text-primary-text">{track.name}{track.mood && <span className="ml-2 rounded-full border border-divider px-2 py-0.5 text-xs text-secondary-text">{track.mood}</span>}</p><p className="mt-1 text-xs text-secondary-text">{minutes(track.duration)}{track.isActive ? "" : " · 已下架"}</p></div>
      <details className="text-xs"><summary>{track.category==="effect"?"音效":"配乐"} · 来源与波形</summary>
        <p className="max-w-xs break-all">{track.rights?[track.rights.author,track.rights.source,track.rights.license,track.rights.attribution].filter(Boolean).join(" · "):"旧记录未登记授权"}</p>
        {Number.isFinite(track.analysis?.truePeak)?<div className="text-xs">
          <p>综合响度 {Number.isFinite(track.analysis.lufs)?`${track.analysis.lufs} LUFS`:"未测得（短音效或低于门限）"} · 真峰值 {track.analysis.truePeak} dBTP</p>
          {track.analysis.truePeak>=0 && <p className="text-amber-600">真峰值达到或超过 0 dBTP，请检查失真并考虑重新提交母带。</p>}
        </div>:<small>旧版素材无响度记录，请人工复听。</small>}
        {track.analysis?.peaks && <svg viewBox="0 0 192 40" className="h-10 w-48 text-primary" aria-label="解码峰值"><path stroke="currentColor" d={track.analysis.peaks.map((h,i)=>`M${2*i} ${20-h/5}v${2*h/5}`).join("")}/></svg>}
        {canManage && valid && <button type="button" disabled={!!busy} onClick={async()=>{if(await ask(`用上方授权信息更新「${track.name}」？`))change(track,{rights});}}>应用上方授权信息</button>}
      </details>
      {canManage && <TrackCues key={JSON.stringify([track.id,track.name,track.mood,track.analysis])} track={track} save={change} busy={!!busy}/>}
      <audio controls preload="none" src={`/api/admin/music?preview=${encodeURIComponent(track.id)}`} className="h-8 max-w-[260px]" />
      {canManage && <div className="flex items-center gap-1">
        <button type="button" aria-label="上移" disabled={Boolean(busy) || index === 0} onClick={() => move(index, -1)} className="rounded-lg border border-divider p-1.5 disabled:opacity-40"><ArrowUp size={14} /></button>
        <button type="button" aria-label="下移" disabled={Boolean(busy) || index === tracks.length - 1} onClick={() => move(index, 1)} className="rounded-lg border border-divider p-1.5 disabled:opacity-40"><ArrowDown size={14} /></button>
        <button type="button" disabled={Boolean(busy)} onClick={() => change(track, { isActive: !track.isActive })} className="rounded-lg border border-divider px-3 py-1.5 text-xs">{track.isActive ? "下架" : "上架"}</button>
        <button type="button" aria-label="删除曲目" disabled={Boolean(busy)} onClick={() => change(track, {}, "DELETE")} className="rounded-lg border border-divider p-1.5 text-error"><Trash2 size={14} /></button>
      </div>}
    </li>)}</ul>}
  </div>;
}
