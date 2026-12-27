"use client";

import {useMemo} from "react";
import {frameClock} from "@/lib/video/frame-reference";
import {speechSlices} from "@/lib/video/clip-sources";
import {Choice} from "./DirectorControls";
import TakePlayer from "./TakePlayer";

// The editor may be pointing at a different shot after a background run.
// Use the saved replacement targets in timeline order, never the playhead.
export function voiceCandidates(usage,file) {
  if (usage?.operation!=="revoice" || !usage.voiceTargets?.length || !file?.scenes) return [];
  const targets=new Set(usage.voiceTargets);
  return file.scenes.filter(s=>targets.has(s.shotId) && s.voiceId);
}

export default function ShotAudition({ref,scene,file,zh,shots,choose,onStart,original=false}) {
  const t=(cn,en)=>zh?cn:en;
  const shot=s=>t(`第 ${s.index} 镜`,`Shot ${s.index}`);
  const name=original?t("原版旁白","Original voice"):t("新版旁白","New voice");
  const title=`${shot(scene)} · ${name}`;
  // Match only this saved shot's voice events. Keep large URLs out of the
  // player's key so an incoming mix cannot interrupt an ongoing audition.
  const sources=useMemo(()=>{
    const urls=new Map(),slices=speechSlices(scene);
    for (const track of file.tracks || []) {
      if (!track.src) continue;
      if (file.speechAsset && track.kind==="speech") urls.set(file.speechAsset,track.src);
      if (track.kind==="voice" && track.shot===scene.index && slices[track.event]) {
        urls.set(slices[track.event].asset,track.src);
      }
    }
    return urls;
  },[scene,file.tracks,file.speechAsset]);
  return <section className="vs-shot-audition" aria-label={title}>
    <div className="vs-take-heading">
      {shots?.length>1 ? <Choice zh={zh} value={scene.shotId} aria-label={t("选择换声片段","Choose a revoiced shot")}
        displayValue={title} onChange={e=>choose(shots.find(s=>s.shotId===e.target.value))}>
        {shots.map(s=><option key={s.shotId} value={s.shotId}>{`${shot(s)} · ${s.narration || s.title}`}</option>)}
      </Choice> : <strong>{title}</strong>}
      <small>{frameClock(scene.start).split(".")[0]} · {t("免费回听","Free replay")}</small>
    </div>
    <p title={scene.narration}>{scene.narration || scene.title}</p>
    <TakePlayer key={scene.shotId} ref={ref} scene={{...scene,title}} file={file} zh={zh} sources={sources} onStart={onStart}
      label={t("只听本段","Play clip")}/>
  </section>;
}
