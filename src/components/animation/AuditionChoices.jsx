"use client";
import StudioAudio from "./StudioAudio";
import {useState,useEffect} from "react";
import {api} from "@/lib/client-api";
import {auditionPlan} from "@/lib/video/audition-plan";

export function useAuditions({sessionId,run,voice,targets,correction,enabled,script,revoicePlan}) {
  const [matchState,setMatches]=useState(null),[scan,scanAgain]=useState(0);
  const matchRequest=enabled && voice?.mode==="library"?JSON.stringify({sessionId,runId:run.id,steps:run.steps,revision:run.revision,voice,script,
    ...(correction?{correction:{shotId:correction.shotId,text:correction.text}}:{})}):null;
  useEffect(()=>{
    if (!matchRequest) return;
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      api("/api/animation/agent?action=auditionMatches",{method:"POST",body:JSON.parse(matchRequest),signal:controller.signal,timeoutMs:12000})
        .then(({items})=>{
          if (!controller.signal.aborted) setMatches(prev=>{
            // A refresh may return an equivalent historical key or a replacement
            // recording. Consent is scoped to the actual take, not just the shot.
            const selected=prev?.key!==matchRequest?[]:prev.selected.filter(shotId=>{
              const prior=prev.items.find(item=>item.shotId===shotId);
              return prior && items.some(item=>item.shotId===shotId && item.id===prior.id && item.audioMs===prior.audioMs);
            });
            return {key:matchRequest,scan,items,selected};
          });
        }).catch(()=>{if (!controller.signal.aborted) setMatches({key:matchRequest,scan,error:true,items:[],selected:[]});});
    },250);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[matchRequest,scan]);
  const matching=matchRequest && matchState?.key===matchRequest && matchState.scan===scan?matchState:null;
  const checking=!!matchRequest && !matching;
  return {...auditionPlan(voice,targets,matching?.items || [],matching?.selected || [],revoicePlan),checking,matching,setMatches,refreshMatches:()=>scanAgain(n=>n+1)};
}

export function AuditionChoices({checking,matching,setMatches,choices,refreshMatches,disabled,zh}) {
  const t=(cn,en)=>zh?cn:en;
  return <div onPlayCapture={event=>{for (const audio of event.currentTarget.querySelectorAll("audio")) if (audio!==event.target) audio.pause();}}>
        {checking && <small role="status">{t("正在核对可复用的试听…","Checking saved auditions…")}</small>}
        {matching?.error && <button type="button" className="text-primary" onClick={()=>refreshMatches()}>{t("无法核对试听，点击重试","Cannot check saved takes. Retry")}</button>}
        {!!choices.length && <fieldset className="an-reuse-auditions" disabled={disabled}>
          <legend>{t("复用已结算试听 · 不重复收费","Reuse settled auditions · free")}</legend>
          <p>{t("仅列出整镜文稿、音色和配置完全一致的录音。复用后请听完整段再应用。","Only complete, matching recordings are listed. Review them before applying.")}</p>
          {choices.map(c=><div key={c.shotId}>
            <label><input type="checkbox" disabled={!c.tempo} checked={!!c.tempo && matching.selected.includes(c.shotId)} onChange={e=>{
              const checked=e.target.checked;
              setMatches(old=>({...old,selected:checked?[...old.selected,c.shotId]:old.selected.filter(id=>id!==c.shotId)}));
            }}/>{t(`第 ${c.index} 镜`,`Shot ${c.index}`)} · {(c.audioMs/1000).toFixed(2)}s · {c.tempo?`${c.tempo}×`:t("超出调速范围","Too long to fit")}
              {c.extend<0?t(` · 画面缩短 ${-c.extend} 秒`,` · Shorten by ${-c.extend}s`):
                c.extend>0 && t(` · 画面延长 ${c.extend} 秒`,` · Extend by ${c.extend}s`)}</label>
            <StudioAudio zh={zh} duration={c.audioMs/1000} src={`/api/assets/${encodeURIComponent(c.id)}`} label={t(`第 ${c.index} 镜完整试听`,`Full sample for shot ${c.index}`)}/>
          </div>)}
        </fieldset>}
  </div>;
}
