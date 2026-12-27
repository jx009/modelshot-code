"use client";

import {matchingTime,versionChanges} from "@/lib/video/version-changes";
import {useEffect,useRef,useState} from "react";
import {X} from "lucide-react";
import MediaFailure from "./MediaFailure";
import Modal from "@/components/ui/Modal";
import {api} from "@/lib/client-api";
import {prepareAnimation} from "@/lib/video/animation-media";
import AnimationPreview from "./AnimationPreview";
import ShotAudition from "./ShotAudition";
import {Choice} from "./DirectorControls";

export default function VersionViewer({session,versions,initial,zh,close,restore,latest,activeVersion,initialTime=0,auditionId}) {
  const t=(cn,en)=>zh?cn:en;
  const [version,setVersion]=useState(initial),[result,setResult]=useState(null),[attempt,retry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    const {signal}=controller;
    const show=file=>{if (!signal.aborted) setResult({version,file,attempt});};
    api(`/api/animation/files?compact=1&sessionId=${encodeURIComponent(session.id)}&version=${version}`,{signal})
      .then(data=>prepareAnimation(data,data,signal,auditionId && version===initial?show:null).catch(error=>{
        signal.throwIfAborted();
        return {...data,content:null,mediaError:error.code || 'ANIMATION_MEDIA_MISSING',mediaLocations:error.locations};
      }))
      .then(show)
      .catch(()=>{if(!signal.aborted)setResult({version,attempt,error:true});});
    return ()=>controller.abort();
  },[session.id,version,attempt,auditionId,initial]);
  const [older,append]=useState([]),[more,setMore]=useState(versions.length===50),[loading,load]=useState(false),[failure,fail]=useState(false);
  const list=[...new Set([...versions,...older])];
  async function earlier() {
    load(true);fail(false);
    try {
      const data=await api(`/api/animation/agent?sessionId=${encodeURIComponent(session.id)}&before=${list.at(-1)}`);
      append(rows=>[...rows,...data.versions]);setMore(data.more);
    } catch {fail(true);} finally {load(false);}
  }
  const current=result?.version===version && result.attempt===attempt ? result : null;
  const file=current?.file;
  const player=useRef(null),take=useRef(null);
  const [view,compare]=useState(null);
  const canCompare=file?.preview && !file.mediaError && latest?.preview && !latest.mediaError && activeVersion!==version;
  const active=canCompare && view?.version===version && view.latest;
  const visible=active?latest:file;
  const shot=auditionId && version===initial ? visible?.scenes?.find(s=>s.shotId===auditionId) : null;
  const changes=canCompare?versionChanges(file,latest):[];
  const labels={frame:t("画幅","Frame"),visual:t("画面","Visual"),timing:t("编排","Timing"),voice:t("旁白","Speech"),copy:t("文稿","Script"),mix:t("混音","Mix"),captions:t("字幕","Captions"),added:t("新增","Added"),removed:t("删除","Removed")};
  function flip() {
    const time=matchingTime(visible,active?file:latest,player.current?.time() || 0);
    compare({version,latest:!active,time});
  }
  const title=t("历史版本","Version history");
  const actions={compose:t("分镜与混剪","Board & mix"),legacyCopy:t("旧工程升级","Legacy copy"),nativeBackfill:t("原生补录","Native voice backfill"),track:t("轨道调整","Track edit"),split:t("拆分镜头","Split"),merge:t("合并镜头","Merge"),restyle:t("更换风格","Restyle"),fillShots:t("补生成画面","Filled visuals"),productionEdit:t("制作中修订","Revision during production"),vector:t("矢量动效","Vector motion"),vectorCopy:t("矢量副本","Vector copy"),reframe:t("画幅调整","Reframe"),restore:t("恢复历史","Restored"),mix:t("素材与混音","Media & mix"),arrange:t("调整分镜","Rearranged"),revoice:t("更换音色","New voice"),shot:t("局部修改","Shot edit"),revision:t("全片修改","Revision")};
  return <Modal label={title} onClose={close} className="an-version-dialog">
    <header><strong>{title}</strong>
      <Choice zh={zh} aria-label={title} value={version} onChange={e=>{compare(null);setVersion(Number(e.target.value));}}>{list.map(v=><option key={v} value={v}>V{v}</option>)}</Choice>
      {more && <button disabled={loading} type="button" onClick={earlier}>{failure?t("重试","Retry"):t("更早版本","Load earlier")}</button>}
      {file && <small>{actions[file.operation]} · {new Date(file.createdAt).toLocaleString()} · {file.ratio} · {file.duration}s · {file.channel} · {file.credits ?? "—"} {t("积分","credits")}</small>}
      <button type="button" className="ml-auto" onClick={close} aria-label={t("关闭","Close")}><X size={18}/></button>
    </header>
    {canCompare && <div className="an-compare-strip">
      <button type="button" onClick={flip}>{active?`B · V${activeVersion} → A · V${version}`:`A · V${version} → B · V${activeVersion}`} · {t("对齐切换","Match cut")}</button>
      {!changes.length && <span>{t("画面、轨道和文稿一致","No content changes")}</span>}
      {changes.map((change,i)=>{
        const index=active?change.at:change.old;
        return <button key={i} type="button" disabled={!index} onClick={()=>player.current?.seek(visible.scenes[index-1].start)}>{change.at || change.old || t("全片","Film")} · {labels[change.kind]}</button>;
      })}
    </div>}
    {shot && (shot.voiceId || visible.speechAsset ?
      <ShotAudition key={`voice-${visible.id}`} ref={take} scene={shot} file={visible} zh={zh} original={!active}
        onStart={()=>player.current?.seek(shot.start)}/> :
      <p className="px-4 py-2 text-xs text-secondary-text">{t(`原版第 ${shot.index} 镜没有旁白`,`No narration in original shot ${shot.index}`)}</p>)}
    {file?.mediaError && <MediaFailure {...{file,zh}} retry={()=>retry(n=>n+1)}/>}
    {visible?.preview ? <AnimationPreview ref={player} key={visible.id} {...visible} loadingAudio={!!visible.preparing} savedMix={visible} autoPlay={false} onStart={()=>take.current?.pause()}
      initialTime={view?.version===version?view.time:shot?.start ?? (canCompare?matchingTime(latest,file,initialTime):0)} zh={zh} svg={session.kind==="svg"}/> : <p className="m-auto" role="status">{current?.error ? <button onClick={()=>retry(n=>n+1)}>{t("加载失败，点击重试","Load failed. Retry")}</button> : t("加载版本…","Loading version…")}</p>}
    <footer><button type="button" onClick={close}>{t("返回当前版本","Back to current version")}</button>
      {restore && file && !active && version!==activeVersion && <button type="button" className="an-primary-action" onClick={()=>restore(version)}>{file.mediaError?t(`创建 V${version} 修复副本（素材仍需替换）`,`Copy V${version} to repair missing media`):t(`用 V${version} 创建新版`,`Restore V${version} as a new version`)}</button>}
    </footer>
  </Modal>;
}
