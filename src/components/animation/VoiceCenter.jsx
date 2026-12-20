"use client";
import StudioAudio from "./StudioAudio";
import PersonalVoices from "./PersonalVoices";
import {voiceOptions} from "./VoicePicker";

import {voiceSuggestion} from "@/lib/video/film-remix";
import {narrationFits} from "@/lib/video/animation-director";
import {canExtendVoice} from "@/lib/video/film-pacing";
import {auditionLines} from "@/lib/video/speech-timing";
import AuditionHistory from "./AuditionHistory";
import TakePlayer from "./TakePlayer";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {Bookmark, X} from "lucide-react";
import Modal from "@/components/ui/Modal";
import {api,requestKey} from "@/lib/client-api";
import {Choice,useDecision} from "./DirectorControls";
import {AuditionChoices,useAuditions} from "./AuditionChoices";
import {chooseSpeech,speechCredits,rateLabel,offerTerms,speechQuote} from "@/lib/video/speech-selection";
import {soundtrack} from "@/lib/video/animation-media";
import {animationMessage} from "./messages";
import {serverProduction} from "../video/animation-creation";

function CompareVoice({file,scene,sample,zh,line}) {
  const t=(cn,en)=>zh?cn:en;
  const [mix,withMix]=useState(false), [issue,fail]=useState(false);
  const bus=useRef(null),frame=useRef(null),candidate=useRef(null);
  const origin=(scene?.start||0)+(line?.start||0);
  const bed=useMemo(()=>(file.tracks || []).filter(track=>["music","score","effects"].includes(track.kind)),[file.tracks]);
  useEffect(()=>{
    const node=candidate.current;
    function hide() {
      if (document.hidden) {node?.pause();bus.current?.sync(0,false);}
    }
    document.addEventListener("visibilitychange",hide);
    return ()=>{
      document.removeEventListener("visibilitychange",hide);cancelAnimationFrame(frame.current);node?.pause();
      bus.current?.close();bus.current=null;
    };
  },[file,sample,scene?.shotId,origin,mix]);
  const sync=useCallback((time,playing,speed=1)=>{
    if (!mix) return;
    try {
      if (!bus.current && playing) {
        bus.current=soundtrack(bed,()=>fail(true));
        bus.current.unlock().catch(()=>fail(true));
      }
      bus.current?.sync(origin+time,playing,speed);
    } catch {fail(true);}
  },[mix,bed,origin]);
  function take(id,name) {
    if (!id) return null;
    function stop() {cancelAnimationFrame(frame.current);frame.current=null;bus.current?.sync(0,false);}
    function start(event) {
      if (!mix) return;
      const node=event.currentTarget;
      cancelAnimationFrame(frame.current);
      function tick() {
        if (node.paused || node.ended || !node.isConnected || document.hidden) return;
        sync(node.currentTime,!node.seeking && node.readyState>=2,node.playbackRate);
        frame.current=requestAnimationFrame(tick);
      }
      tick();
    }
    return <div className="vs-candidate-audio"><strong>{name}</strong><StudioAudio zh={zh} label={name} audioRef={candidate} src={`/api/assets/${encodeURIComponent(id)}`}
      onPlaying={start} onWaiting={stop} onPause={stop} onEnded={stop} onError={()=>{stop();fail(true);}}/></div>;
  }
  return <>
    {bed.length>0 && <div className="an-shot-tools">
      <button type="button" aria-pressed={!mix} onClick={()=>withMix(false)}>{t("只听人声","Voice only")}</button>
      <button type="button" aria-pressed={mix} onClick={()=>withMix(true)}>{t("带配乐试听","With music")}</button>
    </div>}
    <div key={`${scene?.shotId}-${origin}-${mix}-${sample || ""}`}>
      {scene && (scene.voiceId || file.speechAsset) && <div>{t("原声","Original")}<TakePlayer {...{file,scene,zh}} range={line} onSync={sync}/></div>}
      {take(sample,t("候选 · 免费重播","Candidate · free replay"))}
    </div>
    {issue && <p role="alert">{t("配乐试听暂不可用。","Music preview unavailable.")}</p>}
  </>;
}

const tags=value=>String(value || "").split(/[,，、;；/|]+/u).map(text=>text.trim()).filter(Boolean);

function useVoiceShelf(account,name) {
  const key=`animation-voices:${account}:${name}`;
  const [values,update]=useState(()=>{
    try {const list=JSON.parse(localStorage.getItem(key)); if (Array.isArray(list)) return list;} catch { /* session only */ }
    return [];
  });
  return [values,(id,remove=false)=>{
    const others=values.filter(value=>value!==id);
    const next=remove?others:[id,...others].slice(0,60);
    update(next);
    try {localStorage.setItem(key,JSON.stringify(next));} catch { /* session only */ }
  }];
}
export default function VoiceCenter({file,run,sessionId,zh,correction,current,preferredScope,openMedia,at,initialShots=[],initialVoice,catalog,close,submit,busy,refresh}) {
  const t=(cn,en)=>zh?cn:en;
  const [ask,decision]=useDecision(zh);
  const [saved,favorite]=useVoiceShelf(catalog?.account,"saved"),[recent,remember]=useVoiceShelf(catalog?.account,"recent");
  const options=voiceOptions(catalog?.voices,zh);
  const suggestion=voiceSuggestion(catalog?.voices,file.voiceSuggestion);
  const original=correction && file.scenes.find(s=>s.shotId===correction.shotId);
  const [chosen,select]=useState(()=>initialVoice || (suggestion?`${suggestion.provider}:${suggestion.id}`:null));
  const [speed,setSpeed]=useState(()=>{
    const prior=original?.speaker || (correction && run.usage.recording);
    return prior && initialVoice===`${prior.provider}:${prior.id}` && prior.speed>=.75 && prior.speed<=1.25 ? prior.speed : 1;
  });
  const [filter,setFilter]=useState("all"), [query,search]=useState("");
  const [userSelected,markSelected]=useState(!!initialVoice);
  const [facets,refine]=useState({language:"",trait:"",scene:""});
  const [badSamples,unavailable]=useState([]);
  const [processing,setProcessing]=useState(false),[error,setError]=useState("");
  const [samples,setSamples]=useState({});
  const requests=useRef(new Map()),panel=useRef(null);
  const recovery=run.status==="paused";
  const shots=correction?(original?[{...original,narration:correction.text,voiceTiming:undefined,voiceDuration:undefined,voiceOffset:0}]:[]):file.scenes.filter(s=>s.narration?.trim() && (!recovery || !s.voiceId && (!run.usage.voiceTargets || run.usage.voiceTargets.includes(s.shotId))));
  const [index,locate]=useState(current || shots[0]?.index);
  const scene=shots.find(s=>s.index===index) || shots[0];
  const [scope,changeScope]=useState(correction?"shot":recovery?"missing":preferredScope || "all");
  const [selected,check]=useState(()=>initialShots.filter(id=>shots.some(s=>s.shotId===id)));
  const targets=shots.filter(s=>scope==="all" || (scope==="missing" && !s.voiceId) || (scope==="shot" && s===scene) || (scope==="selection" && selected.includes(s.shotId)));
  const speaker=options.find(v=>!badSamples.includes(v.sample) && v.key===chosen && (!file.voiceSuggestion || chosen!==`${file.voiceSuggestion.provider}:${file.voiceSuggestion.id}` || suggestion || userSelected));
  const p=speaker?.p, voice=p && {mode:"library",id:speaker.id,provider:p.provider,...offerTerms(p),...(p.speed?{speed}:{})};
  const [whole,fullShot]=useState(false);
  const revoicePlan=!correction && (!recovery || run.usage?.operation==="revoice") ? file : null;
  const lookup=useAuditions({sessionId,run,voice,targets,correction,revoicePlan,enabled:!file.speechAsset && !file.locks?.includes("voice")});
  const {checking,matching,choices,reused,remaining,amount,refreshMatches}=lookup;
  const longLines=remaining.filter(s=>!narrationFits(s.narration,s.duration*(p?.speed?speed:1)));
  const overwrite=targets.filter(s=>s.voiceId).length;
  const overLimit=p && remaining.filter(s=>Array.from(s.narration.trim()).length>p.textLimit);
  const lines=auditionLines(scene);
  const [sentence,pick]=useState(()=>Math.max(0,lines.findIndex(c=>scene.start+c.end>at)));
  const line=whole?null:lines[sentence] || lines[0];
  const characters=Array.from((whole?scene?.narration:line?.text)?.trim() || "");
  const sampleLimit=Math.min(120,p?.textLimit || 120);
  const shortened=characters.length>sampleLimit;
  const text=characters.slice(0,sampleLimit).join("");
  const previewCost=speechCredits(voice,text);
  const sampleKey=JSON.stringify([voice,text]);
  const exact=text && text===scene?.narration?.trim()?matching?.items.find(m=>m.shotId===scene.shotId):null;
  const sample=exact?.id || samples[sampleKey];
  const disabled=busy || processing;
  const title=t("声音中心 · AI 配音","Sound center · Narration");
  const preferred=chooseSpeech({mode:"auto"},catalog?.voices,scene?.narration,zh);
  const suggested=options.find(v=>v.id===preferred.id && v.p.provider===preferred.provider);
  const availableOptions=options.filter(v=>!badSamples.includes(v.sample));
  const dimensions=[
    ["language",t("全部语言","All languages"),v=>[v.p.language]],
    ["trait",t("声音特征","Voice traits"),v=>tags(v.traits)],
    ["scene",t("适用场景","Scenarios"),v=>tags(v.p.scenarios)],
  ];
  function pickSpeaker(v) {markSelected(true);select(v.key);setSpeed(1);setError("");}
  const visible=availableOptions.filter(v=>dimensions.every(([key,,values])=>!facets[key] || values(v).includes(facets[key])) && (filter==="all" || v.p.tier===filter || filter==="recent" && recent.includes(v.key) || filter==="saved" && saved.includes(v.key)) &&
    [v.label,v.traits,v.p.language,v.p.scenarios].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  async function audition() {
    if (!voice || !text || disabled || !await ask(`${text}\n${t(`仅试听以上文稿，${speechQuote(voice,previewCost,true)}。已生成的试听可免费重播。`,`Audition this text for ${speechQuote(voice,previewCost,false)}. Replays are free.`)}`)) return;
    setProcessing(true);setError("");
    try {
      if (!requests.current.has(sampleKey)) requests.current.set(sampleKey,requestKey());
      const data=await api("/api/animation/agent?action=audition",{method:"POST",key:requests.current.get(sampleKey),timeoutMs:120000,
        body:{sound:{voice,tone:"auto",music:"off",effects:false,captions:"off"},zh,text}});
      setSamples(old=>({...old,[sampleKey]:data.id}));remember(chosen);refreshMatches();
    } catch(e) {setError(animationMessage(e.code,zh));} finally {setProcessing(false);}
  }
  async function generate() {
    if (checking || !speaker || !targets.length || disabled) return;
    const indices=targets.map(s=>s.index).join(", ");
    const price=speechQuote(voice,amount,zh);
    const message=correction?t(`仅第 ${indices} 镜，按以下新稿重录并对齐字幕，保留画面、配乐和其他镜头。\n${correction.text}\n${speaker.label} · ${rateLabel(voice,zh)}，${price}。原版保留，放弃候选不退已完成的费用。`,`Re-record shot ${indices} only and align captions. Keep artwork, music and other shots.\n${correction.text}\n${speaker.label} · ${rateLabel(voice,zh)}, ${price}. Original preserved; completed work remains billed.`):t(`第 ${indices} 镜，共 ${targets.length} 段，${speaker.label} · ${rateLabel(voice,zh)}，${price}。保留画面、配乐与手工字幕。${recovery?"只更新缺段音色，确认后仍处于暂停状态。":"已有声音保留在原版；放弃候选不退回已完成的服务费用。"}`,`Shots ${indices}: ${rateLabel(voice,zh)}. ${price}. Keep visuals, music and manual captions. ${recovery?"Change the missing clips only. The project stays paused.":"The original remains available. Completed work is billed even if discarded."}`);
    const impact=t(`替换已有录音 ${overwrite} 段，补录 ${targets.length-overwrite} 段。`,`Replace ${overwrite} existing takes and record ${targets.length-overwrite} missing takes.`);
    const timing=file.templatePacing && !correction && targets.length===file.scenes.length?
      t("整片首次配音将按录音长度调整各镜画面、字幕和配乐，保留原版。","The first full narration will time motion, captions and music to the recordings. The original stays available."):
      (revoicePlan || correction && !correction.cues) && remaining.some(s=>canExtendVoice(file,s))?
        t("自动时长会让画面跟随新配音，保留所选语速和手动留白。","Auto timing adjusts eligible shots to the new takes and keeps your selected speed and manual pauses."):
      longLines.length?t(`第 ${longLines.map(s=>s.index).join("、")} 镜可能超时。超长录音会先保存，再由你选择调速或顺延，不自动裁剪。`,`Shots ${longLines.map(s=>s.index).join(", ")} may run long. Choose timing after recording. No automatic trimming.`):"";
    const reuseText=choices.filter(c=>reused.some(r=>r.shotId===c.shotId)).map(c=>
      c.extend<0?t(`第 ${c.index} 镜（原速，画面缩短 ${-c.extend} 秒）`,`Shot ${c.index} (1×, shorten by ${-c.extend}s)`):
      c.extend?t(`第 ${c.index} 镜（原速，画面延长 ${c.extend} 秒）`,`Shot ${c.index} (1×, extend by ${c.extend}s)`):`${c.index} (${c.tempo}×)`).join(", ");
    const reuseNote=reused.length?t(`复用整镜试听：${reuseText}，0 积分。需要新合成 ${remaining.length} 段，${price}。复用失败时停止，不自动转为付费合成。`,`Reuse full samples: ${reuseText} for free. ${remaining.length} new takes for ${price}. No paid fallback if reuse fails.`):"";
    const notice=!recovery && matching?.error?t("试听记录暂时无法核对，此次将按新录音计费。","Sample lookup failed. This request will be billed as new recordings."):!recovery && choices.length && !reused.length?t("未选中复用，此次将重新合成并计费。","Reuse not selected. All selected takes will be synthesized and billed."):"";
    const summary=recovery && reused.length?t(`仅处理第 ${indices} 镜缺失的旁白。所有已录声音保留，不自动继续收费。全部补齐后返回待确认或暂停的工程。`,`Only fill missing narration in shots ${indices}. Keep all existing takes. No automatic resume. Return to the project to review or continue.`):reused.length?t(`为第 ${indices} 镜创建候选版。保留画面、配乐和原版。${correction?`同步更正讲稿与字幕：${correction.text}`:""}`,`Create a candidate for shots ${indices}. Keep artwork, score and original. ${correction?`Update script and captions: ${correction.text}`:""}`):message;
    const offer=!recovery && remaining.length>0 && serverProduction(catalog);
    const minuteNote=remaining.length && voice.meter?.unit==="minutes"?t(`${rateLabel(voice,true)}。按变速前新生成的人声时长累计，向上取整到 1 积分。回听和复用不收费。`,
      `${rateLabel(voice,false)}. Original generated audio duration is totaled before rounding up to whole credits. Replays and reuse are free.`):"";
    const choice=await ask([summary,minuteNote,impact,reuseNote,notice,timing].filter(Boolean).join("\n"),title,
      offer?t("关页后继续制作并计费","Continue and bill in background"):undefined,
      undefined,offer?t("仅本页制作","Run in this tab"):undefined);
    if (!choice) return;
    remember(chosen);
    const ok=await submit(recovery?"replaceVoice":"narrate",{voice,amount,...(reused.length?{reuse:reused}:{}),...(correction?{correction:{...correction,confirmed:true}}:{}),revision:run.revision,...(!recovery?{targets:targets.map(s=>s.shotId),background:offer && choice===true}:{})});
    if (ok) close(); else setError(t("尚未应用，请检查音色、余额或版本。","Not applied. Check voice availability, credits or version."));
  }
  return <Modal label={title} className="an-voice-dialog" onClose={()=>{if(!disabled) close();}}>
    {decision}
    <header><h2>{title}</h2><button type="button" disabled={disabled} aria-label={t("关闭","Close")} onClick={close}><X size={18}/></button></header>
    <div className="an-voice-columns" ref={panel} onPlayCapture={e=>{for(const a of panel.current.querySelectorAll("audio")) if(a!==e.target)a.pause();}}>
      <section>
        {file.voiceSuggestion && !userSelected && <p role="status">{suggestion?t(`模板建议：${suggestion.label}。按当前报价确认后才录制。`,`Suggested voice: ${suggestion.label}. Recording requires confirmation at the current price.`):t("原建议音色已不可用，请重新试听选择。","The suggested voice has changed. Please choose a replacement.")}</p>}
        <PersonalVoices onListen={()=>panel.current.querySelectorAll("audio").forEach(a=>{if(!a.closest(".pv-panel"))a.pause();})} {...{zh,refresh}} library={catalog?.voices} onPick={v=>{pickSpeaker(v);search("");setFilter("all");refine({language:"",trait:"",scene:""});}}/>
        <AuditionHistory onRedeem={refreshMatches} zh={zh} disabled={disabled}/>
        <input type="search" aria-label={t("查找音色","Search voices")} placeholder={t("语言、场景或音色","Language, scene or voice")} value={query} onChange={e=>search(e.target.value)}/>
        <div className="an-shot-tools">{[["all","全部","All"],["saved","收藏","Saved"],["recent","最近","Recent"]].map(([id,cn,en])=><button type="button" key={id} aria-pressed={filter===id} onClick={()=>setFilter(id)}>{t(cn,en)}</button>)}</div>
        <div className="an-shot-tools">
          {dimensions.map(([key,label,values])=>{
            const items=[...new Set(options.flatMap(values).filter(Boolean))];
            return items.length>0 && <Choice key={key} zh={zh} aria-label={label} disabled={disabled} value={facets[key]} onChange={e=>refine({...facets,[key]:e.target.value})}>
              <option value="">{label}</option>{items.map(item=><option key={item} value={item}>{item}</option>)}
            </Choice>;
          })}
          <button type="button" className="text-primary" onClick={()=>{search("");setFilter("all");refine({language:"",trait:"",scene:""});}}>{t("清空筛选","Clear filters")}</button>
          {suggested && !badSamples.includes(suggested.sample) && <button type="button" disabled={disabled} onClick={()=>{pickSpeaker(suggested);search("");setFilter("all");refine({language:"",trait:"",scene:""});}}>{t("按本镜语言推荐","Suggested for this language")} · {suggested.label} · {rateLabel(suggested.p,zh)}</button>}
        </div>
        {badSamples.length>0 && <p role="alert">{t("部分样音无法播放，已暂时隐藏。可刷新重试，不会自动替换选择。","Unavailable samples are hidden. Refresh to retry. No voice was substituted.")}</p>}
        <div className="an-voice-list">{visible.map(v=><article key={v.key} data-active={v===speaker}>
          <button type="button" aria-pressed={v===speaker} disabled={disabled} onClick={()=>pickSpeaker(v)}><b>{v.label}</b><span>{v.p.language} · {rateLabel(v.p,zh)}</span><small>{[v.traits,v.p.scenarios].filter(Boolean).join(" · ")}</small></button>
          <button type="button" className="an-voice-star" aria-label={t("收藏","Save")} aria-pressed={saved.includes(v.key)} onClick={()=>favorite(v.key,saved.includes(v.key))}><Bookmark size={15} fill={saved.includes(v.key)?"currentColor":"none"}/></button>
          {badSamples.includes(v.sample)?<small role="status">{t("样音暂不可用，请刷新后重试","Sample unavailable. Refresh to retry.")}</small>:<StudioAudio zh={zh} src={v.sample} onError={()=>{if (!v.personal) unavailable(old=>old.includes(v.sample)?old:[...old,v.sample]);}} label={`${v.label} · ${v.p.meter?.unit==="minutes"?t("原始录音 · 免费回听","Original recording · free replay"):t("免费样音","Free sample")}`}/>}
        </article>)}</div>
        {!visible.length && <p>{t("没有匹配的已验证音色。","No matching verified voices.")}</p>}
        <button type="button" className="text-primary" disabled={disabled} onClick={()=>{unavailable([]);refresh();}}>{t("刷新音色和价格","Refresh offers")}</button>
      </section>
      <section>
        {correction && <div className="an-script-note">
          <b>{t("修正本镜朗读与字幕","Correct narration and captions")}</b>
          <p>{t("原稿：","Before: ")}{original?.narration}</p><p>{t("新稿：","After: ")}{correction.text}</p>
          <p>{t("新稿试听按句，原声播放整镜。","Samples use the new line. Original playback covers the entire shot.")}</p>
        </div>}
        <Choice zh={zh} disabled={!!correction} aria-label={t("试听镜头","Compare shot")} value={scene?.index || ""} onChange={e=>{locate(Number(e.target.value));pick(0);fullShot(false);}}>{shots.map(s=><option value={s.index} key={s.shotId}>{s.index} · {s.title}</option>)}</Choice>
        {lines.length>1 && <div className="an-shot-tools">
          <button type="button" aria-pressed={!whole} onClick={()=>fullShot(false)}>{t("按句试听","Sentence")}</button>
          <button type="button" aria-pressed={whole} disabled={Array.from(scene.narration.trim()).length>sampleLimit} onClick={()=>fullShot(true)}>{t("整镜试听","Whole shot")}</button>
        </div>}
        {!whole && lines.length>1 && <Choice zh={zh} aria-label={t("当前句","Current sentence")} value={sentence} onChange={e=>pick(Number(e.target.value))}>
          {lines.map((c,i)=><option value={i} key={i}>{i+1} · {c.text}</option>)}
        </Choice>}
        {shortened && <p role="status">{t(`本句共 ${characters.length} 字，仅用前 ${sampleLimit} 字试听。原声仍播放整句，生成不会截掉后文。`,`This sentence has ${characters.length} characters. Sample uses the first ${sampleLimit}. Original playback and production keep the entire line.`)}</p>}
        <p>{text || t("当前工程没有解说词。","This project has no narration text.")}</p>
        {line && <small>{scene.voiceTiming?.kind==="sentence"?t("逐句时间","Sentence timing"):t("参考时间","Estimated timing")} · {line.start.toFixed(2)}–{line.end.toFixed(2)}s · {t("试听仅此句，生成按整镜。","Sample this line; replacements cover the shot.")}</small>}
        <CompareVoice {...{file,sample,zh}} scene={original || scene} line={correction?null:line}/>
        {!recovery && !correction && openMedia && <div className="an-shot-tools">{[["voice","上传录音与混音","Recordings & mix"],["music","背景音乐","Music"],["effects","音效","Effects"]].map(([lane,cn,en])=><button key={lane} type="button" disabled={disabled} onClick={()=>openMedia(scene?.index || current || 1,lane)}>{t(cn,en)}</button>)}</div>}
        {p?.speed && <label>{t("语速","Speed")} · {speed}× <input type="range" min={.75} max={1.25} step={.05} value={speed} onChange={e=>setSpeed(Number(e.target.value))}/></label>}
        {!sample && <button className="text-primary" type="button" disabled={!speaker || disabled || !text || checking} onClick={audition}>{whole?t("试听整镜文稿","Audition full shot"):t("用这句试听","Audition this line")} {speaker && `· ${speechQuote(voice,previewCost,zh)}`}</button>}
        <div className="an-shot-tools">{[["shot","本镜","Shot"],["selection","已选镜头","Selected"],["all","全片","All"],["missing","仅补缺失","Missing"]].filter(([id])=>correction?id==="shot":!recovery || id==="missing").map(([id,cn,en])=><button key={id} type="button" aria-pressed={scope===id} onClick={()=>changeScope(id)}>{t(cn,en)}</button>)}</div>
        {scope==="selection" && shots.map(s=><label key={s.shotId}><input type="checkbox" checked={selected.includes(s.shotId)} onChange={e=>check(e.target.checked?[...selected,s.shotId]:selected.filter(id=>id!==s.shotId))}/> {s.index} · {s.title}</label>)}
        <AuditionChoices {...lookup} {...{zh,disabled}}/>
        {!!longLines.length && <p>{t(`第 ${longLines.map(s=>s.index).join("、")} 镜可能超时。可先调语速或缩短文稿。`,`Shots ${longLines.map(s=>s.index).join(", ")} may overrun. Adjust speed or shorten the script first.`)}</p>}
        {!!overLimit?.length && <p role="alert">{t(`第 ${overLimit.map(s=>s.index).join("、")} 镜超过每段 ${p.textLimit} 字限制。请精简、拆分或更换音色。`,`Shots ${overLimit.map(s=>s.index).join(", ")} exceed ${p.textLimit} characters. Shorten, split or choose another voice.`)}</p>}
        {file.locks?.includes("voice") && <p role="alert">{t("人声轨已锁定，请先在时间轴解锁。","Unlock the voice track in the timeline first.")}</p>}
        {file.speechAsset && <p role="alert">{t("请先处理整轨录音，不能与逐镜配音重叠。","Remove full-track narration before adding clips.")}</p>}
        {error && <p role="alert">{error}</p>}
        {voice?.meter?.unit==="minutes" && <p>{rateLabel(voice,zh)} · {t("按变速前新配音的总时长结算，单独试配另计。","Based on the original duration of new recordings. Separate auditions are billed independently.")}</p>}
        {speaker && <p>{speaker.label} · {reused.length>0 && t(`复用 ${reused.length} 段 · 新录 `,`Reuse ${reused.length} · record `)}{remaining.length} {t("段","clips")} · {speechQuote(voice,amount,zh)} · {t("保留画面与配乐","Visuals and music kept")}</p>}
        <button type="button" className="an-primary-action" disabled={disabled || checking || !speaker || !targets.length || !!overLimit?.length || !!file.speechAsset || file.locks?.includes("voice")} onClick={generate}>{recovery?reused.length?t("复用试听并更新缺段","Use samples for missing takes"):t("替换剩余音色","Change remaining voice"):t("生成候选版","Produce candidate")}</button>
      </section>
    </div>
  </Modal>;
}
