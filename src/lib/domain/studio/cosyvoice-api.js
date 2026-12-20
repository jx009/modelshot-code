import {AppError,readBytes} from "../../http.js";
import {COSY_MODELS} from "../../studio/cosyvoice.js";
import {cosyDelivery} from "./cosyvoice-prosody.js";

const unavailable=()=>new AppError("PERSONAL_VOICE_PROVIDER",502);
const invalid=()=>new AppError("VOICE_RESULT_INVALID",502);
const mp3Limit=8*1024*1024;

function endpoint({workspace}) {
  if (!/^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/.test(workspace || "")) throw unavailable();
  return "https://"+workspace+".cn-beijing.maas.aliyuncs.com/api/v1/services/audio/tts/";
}

function headers({apiKey}) {
  if (!apiKey) throw unavailable();
  return {"Content-Type":"application/json",Authorization:"Bearer "+apiKey};
}

// A transport failure after create_voice is ambiguous. Only a definitive
// refusal may release the reservation. Never replay the original recording.
async function enrollment(config,input,fetcher=fetch) {
  let response,body;
  try {
    response=await fetcher(endpoint(config)+"customization",{
      method:"POST",headers:headers(config),redirect:"error",cache:"no-store",
      signal:AbortSignal.timeout(input.action==="create_voice"?50000:12000),
      body:JSON.stringify({model:"voice-enrollment",input}),
    });
    body=JSON.parse((await readBytes(response,512*1024)).toString());
  } catch {throw unavailable();}
  if (!response.ok || body?.code) {
    const code=body?.code;
    const err=code==="Throttling.AllocationQuota" ? new AppError("PERSONAL_VOICE_FULL",409) :
      ["Audio.AudioShortError","Audio.AudioSilentError","Audio.AudioRateError","Audio.DecoderError"].includes(code)
        ? new AppError("PERSONAL_VOICE_AUDIO",422) : unavailable();
    err.refused=response.status>=400 && response.status<500 && response.status!==408;
    err.missing=err.refused && code==="BadRequest.ResourceNotExist";
    throw err;
  }
  if (!body?.output || typeof body.output!=="object" || Array.isArray(body.output)) throw unavailable();
  return body.output;
}

export async function createCosyVoice(config,prefix,clip,fetcher) {
  const result=await enrollment(config,{action:"create_voice",target_model:config.model,prefix,
    audio:"data:audio/wav;base64,"+clip.audio,max_prompt_audio_length:20,language_hints:[clip.language===1?"en":"zh"]},fetcher);
  const speaker=result?.voice_id;
  if (!matchesVoice(speaker,config.model,prefix)) throw unavailable();
  return speaker;
}

function matchesVoice(id,model,prefix) {
  return typeof id==="string" && id.startsWith(model+"-"+prefix+"-") && /^[a-zA-Z0-9._-]{1,200}$/.test(id);
}

export async function listCosyVoices(config,prefix,page=0,fetcher) {
  const output=await enrollment(config,{action:"list_voice",...(prefix?{prefix}:{}),page_index:page,page_size:100},fetcher);
  if (!Array.isArray(output?.voice_list)) throw unavailable();
  return output.voice_list;
}

export async function recoverCosyVoice(config,model,prefix,fetcher) {
  const list=await listCosyVoices(config,prefix,0,fetcher);
  const found=list.filter(v=>matchesVoice(v.voice_id,model,prefix) && (!v.target_model || v.target_model===model));
  if (found.length>1) throw unavailable();
  return found[0]?.voice_id;
}

export async function queryCosyVoice(config,model,speaker,fetcher) {
  const output=await enrollment(config,{action:"query_voice",voice_id:speaker},fetcher);
  if (!output || output.target_model!==model || (output.voice_id && output.voice_id!==speaker)) throw unavailable();
  if (output.status==="OK") return "ready";
  if (output.status==="DEPLOYING") return "training";
  if (["UNDEPLOYED","FAILED","DISABLED"].includes(output.status)) return "failed";
  throw unavailable();
}

export async function deleteCosyVoice(config,speaker,fetcher) {
  try {await enrollment(config,{action:"delete_voice",voice_id:speaker},fetcher);}
  catch (error) {if (!error.missing) throw error;}
}

// HTTP SSE contains base64 audio deltas. Accept a complete stream only,
// even when the first packets alone would constitute a playable MP3.
export async function cosySpeech(config,{text,voice,speed=1,signal,onReceipt,onWords,onUsage},fetcher=fetch) {
  const personal=config.personalVoice;
  if (!COSY_MODELS.includes(config.model) || !personal || personal.id!==voice ||
      !personal.speaker?.startsWith(config.model+"-") || !text || Array.from(text).length>400 ||
      !Number.isFinite(speed) || speed<.75 || speed>1.25) throw new AppError("VOICE_UNSUPPORTED",422);
  let response;
  try {
    response=await fetcher(endpoint(config)+"SpeechSynthesizer",{
      method:"POST",redirect:"error",cache:"no-store",signal,
      headers:{...headers(config),"X-DashScope-SSE":"enable"},
      body:JSON.stringify({model:config.model,input:{...cosyDelivery(text),voice:personal.speaker,format:"mp3",sample_rate:24000,
        rate:speed,word_timestamp_enabled:true}}),
    });
  } catch {throw new AppError("SPEECH_NETWORK_ERROR",503,true);}
  if (!response.ok) {
    await response.body?.cancel().catch(()=>{});
    throw new AppError("VOICE_PROVIDER_REJECTED",response.status,[408,425,429].includes(response.status) || response.status>=500);
  }
  let stream;
  try {stream=(await readBytes(response,mp3Limit*2)).toString();}
  catch (error) {
    if (error.code==="PAYLOAD_TOO_LARGE") throw invalid();
    throw new AppError("SPEECH_NETWORK_ERROR",503,true);
  }
  let done=false,size=0,requestId,characters;
  const chunks=[],words=new Map();
  for (const line of stream.split(/\r?\n/)) {
    if (!line.startsWith("data:")) continue;
    const packet=line.slice(5).trim();
    if (!packet || packet==="[DONE]") continue;
    let event;
    try {event=JSON.parse(packet);} catch {throw invalid();}
    if (event.code || !event.output || done) throw invalid();
    if (event.request_id && requestId && event.request_id!==requestId) throw invalid();
    if (event.request_id) requestId=event.request_id;
    const {audio,finish_reason,sentence}=event.output;
    if (audio?.data) {
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(audio.data)) throw invalid();
      const part=Buffer.from(audio.data,"base64");
      size+=part.length;
      if (size>mp3Limit) throw invalid();
      chunks.push(part);
    }
    for (const w of Array.isArray(sentence?.words)?sentence.words:[]) {
      if (typeof w?.text==="string" && Number.isFinite(w.end_time)) {
        words.set([sentence.index,w.begin_index ?? w.begin_time].join(":"),{
          word:w.text,beginTime:Number.isFinite(w.begin_time)?w.begin_time/1000:undefined,endTime:w.end_time/1000,
        });
      }
    }
    if (finish_reason==="stop") {
      done=true;
      // Interim sentence usage is cumulative and may cover only part of the text.
      if (Number.isSafeInteger(event.usage?.characters) && event.usage.characters>0) characters=event.usage.characters;
    }
  }
  const bytes=Buffer.concat(chunks);
  if (!done || bytes.length<4 || (bytes.toString("ascii",0,3)!=="ID3" && !(bytes[0]===255 && (bytes[1]&224)===224))) throw invalid();
  if (/^[\w-]{1,160}$/.test(requestId||"")) onReceipt?.(requestId);
  if (characters) onUsage?.(characters);
  if (words.size) onWords?.([...words.values()]);
  return bytes;
}
