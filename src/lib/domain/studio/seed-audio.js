import {AppError,readBytes} from "../../http.js";
import {SEED_AUDIO_MODEL} from "../../studio/voice-plans.js";
import {checkRecording} from "./personal-voice-provider.js";

const endpoint="https://ark.cn-beijing.volces.com/api/v3/contents/generations";
const invalid=()=>new AppError("VOICE_RESULT_INVALID",502);

// Never expose a signed download URL to the player or forward the Ark key to TOS.
async function download(address,signal,fetcher) {
  let url;
  try {url=new URL(address);} catch {throw invalid();}
  if (url.protocol!=="https:" || url.port || url.username || url.password ||
      !/^[a-z0-9-]+\.tos(?:-s3)?-cn-beijing\.volces\.com$/.test(url.hostname)) throw invalid();
  // A transient download failure only retries the same artifact, never synthesis.
  for (let attempt=0;attempt<3;attempt++) {
    try {
      const response=await fetcher(url,{signal,cache:"no-store",redirect:"error"});
      if (response.ok) {
        const bytes=await readBytes(response,8*1024*1024);
        if (bytes.length<4 || !(bytes.toString("latin1",0,3)==="ID3" || (bytes[0]===255 && (bytes[1]&224)===224))) throw invalid();
        return bytes;
      }
      await response.body?.cancel().catch(()=>{});
      if (response.status<500 && ![408,429].includes(response.status)) throw invalid();
    } catch (error) {
      if (error instanceof AppError || signal?.aborted) throw invalid();
    }
    if (attempt<2) await new Promise(resolve=>setTimeout(resolve,300*(attempt+1)));
  }
  throw invalid();
}

export async function seedSpeech(channel,{voice,text,speed=1,signal,onReceipt,onBillingMs},fetcher=fetch) {
  if (channel.model!==SEED_AUDIO_MODEL || !channel.apiKey || !channel.personalVoice ||
      channel.personalVoice.id!==voice || !text?.trim() || Array.from(text).length>400 ||
      !Number.isFinite(speed) || speed<.75 || speed>1.25) throw new AppError("VOICE_UNSUPPORTED",422);
  const audio=await channel.personalVoice.recording();
  checkRecording(audio);
  const prompt="单人旁白，始终使用 @音频1 中说话人的音色和口音。只录制清晰、干净的人声，无配乐、环境声或音效。以自然、连贯的讲解语气，按原文标点和语义断句。仅朗读下列台词，逐字保留原稿，不读参考录音内容。\n旁白（@音频1）：“"+text.trim()+"”";
  let response;
  try {
    response=await fetcher(endpoint,{method:"POST",redirect:"error",cache:"no-store",signal,
      headers:{"Authorization":"Bearer "+channel.apiKey,"Content-Type":"application/json"},
      body:JSON.stringify({model:channel.model,content:[
        {type:"text",text:prompt},{type:"audio_url",role:"reference_audio",audio_url:{url:"data:audio/wav;base64,"+audio}},
      ],output_format:"mp3",audio_config:{sample_rate:24000,speech_rate:Math.round((speed-1)*100)}})});
  } catch {throw new AppError("SPEECH_NETWORK_ERROR",503,true);}
  if (!response.ok) {
    await response.body?.cancel().catch(()=>{});
    throw new AppError("VOICE_PROVIDER_REJECTED",response.status,[408,429].includes(response.status) || response.status>=500);
  }
  let result;
  try {result=JSON.parse((await readBytes(response,128*1024)).toString());} catch {throw invalid();}
  const ms=result?.usage?.duration_ms;
  if (result?.error || result?.content?.audios?.length!==1 || result.output_format!=="mp3" ||
      !Number.isSafeInteger(ms) || ms<=0 || ms>360000) throw invalid();
  if (/^[\w-]{1,160}$/.test(result.id || "")) onReceipt?.(result.id);
  onBillingMs?.(ms);
  return download(result.content.audios[0]?.url,signal,fetcher);
}
