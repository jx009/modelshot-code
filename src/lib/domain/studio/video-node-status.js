import {readBytes} from "../../http.js";

// Private, fixed metadata endpoints only. No network calls at import time, no
// customer media or model requests, and no raw response in logs or UI.
export async function nodeStatus(base,key,resource,check,fetcher=fetch) {
  if (!base || !key) return 'missing';
  try {
    const url=new URL(resource,base.endsWith('/')?base:`${base}/`);
    const response=await fetcher(url,{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(2500),headers:{Authorization:`Bearer ${key}`}});
    if (!response.ok || !response.headers.get('content-type')?.startsWith('application/json')) {
      await response.body?.cancel();return 'offline';
    }
    const data=JSON.parse((await readBytes(response,16384)).toString('utf8'));
    if (!check(data)) return 'outdated';
    return data.busy?'busy':'ready';
  } catch {return 'offline';}
}
export const checkRenderNode=()=>nodeStatus(process.env.ANIMATION_RENDER_URL,process.env.ANIMATION_RENDER_KEY,'/ready',
  r=>r.mix===3 && r.review===2 && r.frames===true && r.indexedAudio===true);
export const checkMediaNode=()=>nodeStatus(process.env.STUDIO_TOOLS_URL,process.env.STUDIO_TOOLS_KEY,'capabilities',
  r=>r.speechInspection===2 && r.musicMaster===2 && r.audioWaveform===1);
export const checkReviewNode=()=>nodeStatus(process.env.SPEECH_REVIEW_URL,process.env.SPEECH_REVIEW_KEY,'/ready',
  r=>r.engine==='faster-whisper' && r.marks==='word');
