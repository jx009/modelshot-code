"use client";

import {useEffect,useId,useRef,useState} from "react";
import {ChevronDown,Mic,RefreshCw,Square,Trash2} from "lucide-react";
import {api,requestKey} from "@/lib/client-api";
import {voiceWave,asBase64} from "./record-voice";
import {SLOT_CONSENT,REFERENCE_CONSENT} from "@/lib/studio/voice-plans";
import {rateLabel} from "@/lib/video/speech-selection";
import "./personal-voices.css";

const endpoint="/api/animation/personal-voices";
const pending=v=>["submitting","training","sampling"].includes(v.state);

function release(session) {
  if (!session) return;
  clearInterval(session.timer);
  if (session.recorder?.state==="recording") session.recorder.stop();
  session.stream?.getTracks().forEach(track=>track.stop());
}

function Recorder({zh,save,busy,onListen,plans}) {
  const t=(cn,en)=>zh?cn:en;
  const [selected,choose]=useState(plans.reference?"reference":"slot");
  const choice=plans[selected]?selected:plans.reference?"reference":"slot";
  const plan=plans[choice],reference=choice==="reference";
  const terms=reference?plan.revision:plan.quote;
  const [confirmation,confirm]=useState(false);
  const confirming=confirmation===terms;
  const current=useRef(null);
  const nameInput=useRef(null),consentInput=useRef(null),fieldId=useId();
  const [status,setStatus]=useState("idle"),[elapsed,time]=useState(0),[clip,preview]=useState(null);
  const [label,name]=useState(""),[authorization,agree]=useState(false),[error,fail]=useState("");
  const consent=authorization===terms;
  const [attempted,setAttempted]=useState(false);
  const voiceName=label.trim();
  const nameError=!voiceName ? t("请填写音色名称。","Enter a voice name.") :
    /\p{C}/u.test(voiceName) ? t("音色名称含有不支持的字符，请重新输入。","Remove unsupported characters from the voice name.") : "";
  const showNameError=attempted && !!nameError,showConsentError=attempted && !consent;
  function saveRecording() {
    if (busy || !clip) return;
    if (nameError || !consent) {
      setAttempted(true);
      (nameError?nameInput:consentInput).current?.focus();
      return;
    }
    if (!reference && !confirming) {confirm(terms);return;}
    confirm(false);
    save(clip,voiceName,reference?{consent:REFERENCE_CONSENT,revision:plan.revision,credits:0}:
      {consent:SLOT_CONSENT,revision:plan.quote,credits:plan.credits});
  }
  useEffect(()=>{
    function cancel() {
      const session=current.current;
      current.current=null;
      if (session) release(session);
    }
    function hide() {
      if (document.hidden && current.current?.recorder?.state==="recording") release(current.current);
    }
    document.addEventListener("visibilitychange",hide);
    window.addEventListener("pagehide",cancel);
    return ()=>{cancel();window.removeEventListener("pagehide",cancel);document.removeEventListener("visibilitychange",hide);};
  },[]);
  useEffect(()=>()=>{if (clip) URL.revokeObjectURL(clip.url);},[clip]);
  async function record() {
    if (busy || current.current) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder || !window.OfflineAudioContext) {
      fail(t("请用支持麦克风录制的浏览器，通过 HTTPS 打开。","Open over HTTPS in a browser with microphone recording."));
      return;
    }
    fail("");preview(null);agree(false);confirm(false);setAttempted(false);time(0);setStatus("waiting");onListen?.();
    const session={};
    current.current=session;
    try {
      session.stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}});
      if (current.current!==session || document.hidden) {release(session);throw new Error("hidden");}
      const recorder=session.recorder=new MediaRecorder(session.stream);
      const parts=[];
      recorder.ondataavailable=event=>{if(event.data.size)parts.push(event.data);};
      recorder.onstop=async()=>{
        release(session);
        if (current.current!==session) return;
        setStatus("processing");
        try {
          const blob=await voiceWave(new Blob(parts,{type:recorder.mimeType}));
          if (current.current===session) preview({blob,url:URL.createObjectURL(blob),key:requestKey()});
        } catch {
          fail(t("请连续录满 10 秒，再停止录音。若仍失败，请更换浏览器。","Record at least 10 seconds. Try another browser if decoding fails."));
        } finally {
          if (current.current===session) {current.current=null;setStatus("idle");}
        }
      };
      recorder.start();
      const start=performance.now();
      setStatus("recording");
      session.timer=setInterval(()=>{
        const seconds=Math.floor((performance.now()-start)/1000);
        time(Math.min(seconds,20));
        if (seconds>=20) release(session);
      },200);
    } catch {
      release(session);
      if (current.current===session) {
        current.current=null;setStatus("idle");
        fail(t("未能使用麦克风，请检查浏览器权限及输入设备。","Check microphone permissions and your input device."));
      }
    }
  }
  return <div className="pv-record">
    <fieldset className="pv-plans" disabled={busy || status!=="idle"}>
      <legend>{t("选择配音方式","Choose a voice plan")}</legend>
      {["reference","slot"].filter(key=>plans[key]).map(key=>{
        const option=plans[key],free=key==="reference";
        return <label key={key} data-selected={choice===key}>
          <input type="radio" name={fieldId+"-plan"} checked={choice===key} onChange={()=>{
            choose(key);agree(false);confirm(false);setAttempted(false);
          }}/>
          <span><strong>{free?t("按分钟配音","Pay by minute"):t("专属音色","Dedicated voice")}</strong>
            <b>{free?t("免费保存","Free to save"):t(`复刻 ${option.credits} 积分`,`${option.credits} credits once`)}</b>
            <small>{free?t(`不占槽位。试配和配音按 ${option.rate} 积分 / 分钟计费，适合偶尔使用。`,
              `No slot needed. Samples and narration cost ${option.rate} credits per minute. Best for occasional use.`):
              t(`每个音色购买一次槽位，后续试配和配音按 ${rateLabel(option,true)} 收费，适合经常使用。`,
              `Buy one slot per voice. Samples and narration cost ${rateLabel(option,false)}. Best for frequent use.`)}</small>
          </span>
        </label>;
      })}
    </fieldset>
    <p>{reference?t("按变速前新生成的配音时长计费。同一版本累计后向上取整到 1 积分，单独试配单独结算。回听原录音免费。",
      "Billing uses original audio duration before speed changes. Each version and separate audition rounds up to a whole credit. Playing your recording is free."):
      t("确认复刻时扣费，失败退回积分。移除已复刻的音色不会返还积分或槽位。",
      "Charged on confirmation and refunded if cloning fails. Removing a completed voice does not return credits or the slot.")}</p>
    {!reference && plan.postpaid && <p>{t("请在复刻成功后 7 天内使用新音色生成一次配音，未使用的音色可能被清理。","Generate narration within 7 days of cloning. Unused voices may expire.")}</p>}
    {!clip && <><p>{t("找个安静的地方，自然读 10–20 秒，不要加音乐。","Read naturally for 10–20 seconds in a quiet room without music.")}</p>
      <blockquote>{t("清晨，我沿着河边的小路慢慢走。阳光穿过树叶，落在水面上。你听，远处传来了几声鸟鸣，新的一天开始了。","This morning, I took the long way home along the river. Sunshine slipped through the trees and danced across the water. Can you hear the birds in the distance? A new day is just beginning.")}</blockquote></>}
    {status==="recording"?<>
      <progress aria-label={t("录音时长","Recording time")} max="20" value={elapsed}/>
      <button type="button" className="pv-stop" onClick={()=>release(current.current)}><Square size={12} fill="currentColor"/>{t("停止录音","Stop")} · {elapsed} / 20 s</button>
    </>:status!=="idle"?<span role="status">{status==="waiting"?t("等待麦克风权限…","Waiting for access…"):t("正在处理录音…","Preparing audio…")}</span>:<>
      {clip && <><audio controls preload="metadata" src={clip.url} onPlay={onListen} aria-label={t("本机回听","Local preview")}/>
        <input ref={nameInput} type="text" aria-label={t("音色名称","Voice name")} maxLength={28}
          aria-required="true" aria-invalid={showNameError} aria-describedby={showNameError?fieldId+"-name":undefined}
          placeholder={t("音色名称（必填），如「我的讲解声」","Voice name (required)")} value={label} onChange={e=>{name(e.target.value);confirm(false);}}/>
        {showNameError && <span id={fieldId+"-name"} className="pv-field-error" role="alert">{nameError}</span>}
        <label className="pv-consent"><input ref={consentInput} type="checkbox" checked={consent} onChange={e=>{agree(e.target.checked?terms:false);confirm(false);}}
          aria-required="true" aria-invalid={showConsentError} aria-describedby={showConsentError?fieldId+"-consent":undefined}/>
          {reference?t("我确认录音为本人声音，同意来塔绘梦加密保存录音，在我使用时参考录音配音。录音仅供我的账号使用。","This is my own voice. I authorize LetaiDraw to store the encrypted recording and use it for narration on my account."):
            t("我确认录音为本人声音，同意来塔绘梦复刻音色。音色仅供我的账号使用。","This is my own voice. I authorize LetaiDraw to clone my voice. Only my account can use this voice.")}</label>
        {showConsentError && <span id={fieldId+"-consent"} className="pv-field-error" role="alert">
          {t("请勾选上方授权，确认使用本人录音。","Check the box above to consent to using your recording.")}</span>}
        <details className="pv-processing">
          <summary>{t("录音处理说明","How your recording is processed")}</summary>
          <p>{reference?t("保存时录音仅存放在来塔绘梦。每次生成新配音时，会将录音和文稿发送给火山引擎处理。移除后会删除本站保存的参考录音。",
            "LetaiDraw stores the recording. Volcengine receives it and the script only when generating new audio. Removing the voice deletes the saved reference."):
            t("确认前录音仅保留在本机。确认后录音将交由火山引擎复刻并保留专属音色。","Your recording stays on this device until confirmation. Volcengine then creates and hosts the dedicated voice.")}</p>
        </details></>}
      {confirming && <p role="status">{t(`确定为「${voiceName}」购买一个专属槽位吗？本次扣除 ${plan.credits} 积分，后续配音另计。`,
        `Buy one dedicated slot for “${voiceName}” for ${plan.credits} credits? Narration is charged separately.`)}</p>}
      {confirming?<div className="pv-buttons">
        <button type="button" disabled={busy} onClick={()=>confirm(false)}>{t("取消","Cancel")}</button>
        <button type="button" disabled={busy} className="pv-save" onClick={saveRecording}>{t(`确认扣除 ${plan.credits} 积分`,`Pay ${plan.credits} credits`)}</button>
      </div>:<div className="pv-buttons">
        <button type="button" disabled={busy} onClick={record}><Mic size={14}/>{clip?t("重录","Retake"):t("开始录音","Record")}</button>
        {clip && <button className="pv-save" type="button" disabled={busy}
          onClick={saveRecording}>{busy?t("提交中…","Sending…"):reference?t("免费保存录音","Save recording free"):t("保存音色","Save voice")}</button>}
      </div>}
    </>}
    {error && <span role="alert">{error}</span>}
  </div>;
}

function Manager({zh,refresh,library,onPick,onListen}) {
  const t=(cn,en)=>zh?cn:en;
  const [data,show]=useState(null),[busy,wait]=useState(false),[error,fail]=useState("");
  const [removing,confirm]=useState(null),[revision,reset]=useState(0);
  const lock=useRef(false),attempts=useRef(0);
  const ready=(library || []).flatMap(p=>p.voices.filter(v=>v.personal).map(v=>({...v,p,key:p.provider+":"+v.id})));
  const training=data?.voices.find(pending);
  const loaded=useRef(false);
  useEffect(()=>{
    if (!data || loaded.current || !library) return;
    loaded.current=true;
    if (data.voices.some(v=>v.state==="ready" && !ready.some(r=>r.id===v.id))) refresh?.();
  },[data,library,ready,refresh]);
  async function update(action) {
    if (lock.current) return;
    lock.current=true;wait(true);fail("");
    try {
      const result=action?await api(endpoint,{method:"POST",body:action,timeoutMs:80000}):null;
      const list=result?.voices?result:await api(endpoint);
      show(list);confirm(null);
      if (action?.action==="enroll") {reset(n=>n+1);attempts.current=0;}
      if (action?.action==="remove" || list.voices.some(v=>v.state==="ready" && !ready.some(r=>r.id===v.id))) refresh?.();
    } catch (e) {
      if (action?.action==="remove") {
        // A partial removal already disables new synthesis. Reflect that
        // immediately here and in the surrounding picker, even on timeout.
        const latest=await api(endpoint).catch(()=>null);
        if (latest) {show(latest);confirm(null);}
        refresh?.();
      }
      const messages={
        INSUFFICIENT_CREDITS:t("积分不足，未购买槽位。可充值或选择按分钟配音。","Insufficient credits. Top up or choose pay by minute."),
        PERSONAL_VOICE_LIMIT:t("已达到参考录音上限，请先移除不再使用的录音。","Remove a recording to save another one."),
        PERSONAL_VOICE_PROVIDER:t("暂时无法连接音色服务，请稍后刷新。","The voice service is unavailable. Try again later."),
        PERSONAL_VOICE_CHANGED:t("音色方案已更新，本次未扣费。请刷新后重新确认价格和授权。","The plan changed. No charge was made. Refresh and review the price and consent."),
        PERSONAL_VOICE_SAMPLE:t("音色已创建，试听样音暂未完成。请刷新重试，无需重录。","Your voice was created. Refresh to retry the sample without recording again."),
        PERSONAL_VOICE_AUDIO:t("录音太轻、过载或时长不合适，请重新录制。","Audio is quiet, clipped or too short. Record again."),
        PERSONAL_VOICE_FULL:t("暂无可用音色名额，请联系管理员。","No voice slots available."),
        PERSONAL_VOICE_DISABLED:t("当前未开通音色复刻。","Voice cloning is unavailable."),
        PERSONAL_VOICE_BUSY:t("已有音色在处理中，请稍后刷新查看。","A voice is processing. Refresh for details."),
        RATE_LIMITED:t("操作次数已达上限，请稍后再试。","Limit reached. Try again later."),
      };
      fail(messages[e.code] || t("暂时无法确认状态，请刷新后查看。","Could not confirm status. Refresh to check."));
    } finally {lock.current=false;wait(false);}
  }
  useEffect(()=>{
    const controller=new AbortController();
    api(endpoint,{signal:controller.signal}).then(list=>{
      if (!controller.signal.aborted) show(list);
    }).catch(()=>{
      if (!controller.signal.aborted) fail(zh?"音色加载失败，请重试。":"Could not load voices.");
    });
    return ()=>controller.abort();
  },[zh]);
  useEffect(()=>{
    if (!training || busy || error || removing || attempts.current>=20) return;
    const timer=setInterval(()=>{
      if (!document.hidden) {attempts.current++;void update({action:"check",id:training.id});}
    },6000);
    return ()=>clearInterval(timer);
  });
  const labels={ready:t("可使用","Ready"),failed:t("创建失败","Failed"),inactive:t("通道不可用","Unavailable"),
    sampling:t("正在生成试听样音","Preparing sample"),deleting:t("云端删除未完成，请重试移除","Cloud deletion pending. Retry removal.")};
  const notes={disabled:t("尚未开通音色复刻，请联系管理员。仍可上传现成的旁白。","Voice cloning is not enabled. You can still upload narration."),
    full:t("暂无空闲音色名额，已创建的音色仍可使用。","All slots are taken. Existing voices are still available."),
    personalLimit:t("按分钟配音的录音已存满。移除一条旧录音后，可以免费保存新录音。","Recording limit reached. Remove an old recording to save another for free."),
    busy:t("音色正在生成，可以先关闭，稍后再来查看。","Your voice is processing. You can return later.")};
  return <div className="pv-body">
    {data?.voices.map(v=>{
      const choice=ready.find(r=>r.id===v.id);
      return <div className="pv-entry" key={v.id}>
        <div className="pv-row"><span><strong>{v.label}</strong><small>{v.cloudRemoval && v.state==="inactive"?t("旧音色已停用，请重新录制。已生成的视频不受影响。","Retired voice. Record again for new narration. Existing videos are unaffected."):
          v.refunded?t("复刻失败，积分已退回","Cloning failed. Credits refunded."):
          v.pending?t("正在核对复刻结果","Checking the cloning result"):
          v.state==="ready" && choice?t(v.reference?"按分钟配音":"专属音色",v.reference?"Pay by minute":"Dedicated voice")+" · "+rateLabel(choice.p,zh):
          v.state==="ready"?t("暂不可选，请刷新音色库","Refresh to check availability"):labels[v.state] || t("处理中","Processing")}</small></span>
          {choice && v.state==="ready" && <button type="button" disabled={busy} onClick={()=>onPick(choice)}>{t("选择","Select")}</button>}
          <button type="button" disabled={busy || pending(v) || v.pending} aria-label={t("移除","Remove")+" "+v.label} onClick={()=>confirm(v.id)}><Trash2 size={14}/></button>
        </div>
        {removing===v.id && <><p>{v.reference?t("确定删除保存的参考录音吗？已生成的旁白会保留。","Delete the saved recording? Existing narration will remain."):
          v.cloudRemoval?t("确定永久删除云端音色和来塔绘梦保存的试听样音吗？已生成的旁白会保留，后续无法再用它配音。","Permanently delete this voice from the cloud and its preview from LetaiDraw? Existing narration stays, but you cannot generate new lines."):
          t("从我的账号移除？已合成的旁白会保留。此操作不删除服务商端的数据。","Remove from this account? Generated narration and provider data will remain.")}</p>
          <div className="pv-buttons"><button type="button" disabled={busy} onClick={()=>confirm(null)}>{t("取消","Cancel")}</button>
            <button type="button" disabled={busy} onClick={()=>update({action:"remove",id:v.id})}>{t("确认移除","Remove")}</button></div></>}
      </div>;
    })}
    {data?.voices.some(v=>v.state==="failed") && <p>{t("创建失败的音色无法用于配音。请在安静环境重新录制，名额不足时请联系管理员。","Failed voices cannot be used. Record in a quiet place or contact the administrator if no slots are left.")}</p>}
    {data?.reason && <p role="status">{notes[data.reason]}</p>}
    {(data?.plans?.reference || data?.plans?.slot) && <Recorder key={revision} plans={data.plans} {...{zh,busy,onListen}} save={async(clip,label,terms)=>{
      try {await update({action:"enroll",label,...terms,language:zh?0:1,key:clip.key,audio:await asBase64(clip.blob)});}
      catch {fail(t("无法读取录音，请重新录制。","Please record again."));}
    }}/>}
    {!data && !error && <small role="status">{t("正在读取音色…","Loading…")}</small>}
    {error && <span role="alert">{error}</span>}
    {(error || training || data?.voices.length>0) && <button type="button" className="pv-refresh" disabled={busy}
      onClick={()=>{attempts.current=0;void update(training?{action:"check",id:training.id}:null);}}><RefreshCw size={13}/>{t("刷新状态","Refresh")}</button>}
  </div>;
}

export default function PersonalVoices(props) {
  const [open,toggle]=useState(false);
  return <div className="pv-panel">
    <button className="pv-toggle" type="button" aria-expanded={open} onClick={()=>toggle(!open)}>
      <Mic size={15}/><strong>{props.zh?"我的音色":"My voices"}</strong>
      <small>{props.zh?"录制与复刻":"Record & clone"}</small><ChevronDown size={14}/>
    </button>
    {open && <Manager {...props} onPick={choice=>{props.onPick(choice);toggle(false);}}/>}
  </div>;
}
