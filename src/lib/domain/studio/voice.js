import {validSlot,customSpeaker} from "./personal-voice-provider.js";
import {cosySpeech} from "./cosyvoice-api.js";
import {seedSpeech} from "./seed-audio.js";
import { isDoubaoChannel } from "../../studio/doubao-speech.js";
import { randomUUID, sign } from "node:crypto";
import { AppError, readBytes } from "../../http.js";
import { validVoiceOptions } from "../../studio/model-channels.js";

export const VOICE_MAX_BYTES = 8 * 1024 * 1024;
export const VOICE_TEXT_MAX = 400;
const rejected = () => new AppError("VOICE_PROVIDER_REJECTED",502);
function httpRejection(status) {
  const temporary=[408,425,429].includes(status) || (status>=500 && status<600);
  return new AppError("VOICE_PROVIDER_REJECTED",status>=400 && status<600 ? status : 502,temporary);
}
function speechTransportError(error,signal) {
  if (signal?.aborted || error instanceof TypeError || ["ECONNRESET","ETIMEDOUT","EAI_AGAIN"].includes(error.code)) {
    return new AppError("SPEECH_NETWORK_ERROR",503,true);
  }
  return error;
}
const invalid = () => new AppError("VOICE_RESULT_INVALID",502);
const unconfigured = () => new AppError("VOICE_NOT_CONFIGURED",503);

export function voiceBase(value) {
  if (!value) throw new AppError("SERVICE_NOT_CONFIGURED",503);
  return value.replace(/\/+$/, "").replace(/\/v1$/, "");
}

function looksLikeMp3(bytes) {
  if (bytes.length<4) return false;
  return bytes.toString("ascii",0,3)==="ID3" || (bytes[0]===0xff && (bytes[1]&0xe0)===0xe0);
}

// Only the fixed Google token endpoint receives this assertion. The credential
// is the encrypted service-account JSON configured on this speech channel.
async function googleToken(secret,signal,fetcher) {
  const url="https://oauth2.googleapis.com/token";
  const encode=value=>Buffer.from(JSON.stringify(value)).toString("base64url");
  const now=Math.floor(Date.now()/1000);
  let assertion;
  try {
    const {client_email,private_key,type}=JSON.parse(secret);
    if (!client_email || type!=="service_account") throw unconfigured();
    const claims={iss:client_email,scope:"https://www.googleapis.com/auth/cloud-platform",aud:url,iat:now,exp:now+900};
    const data=`${encode({alg:"RS256",typ:"JWT"})}.${encode(claims)}`;
    assertion=`${data}.${sign("RSA-SHA256",Buffer.from(data),private_key).toString("base64url")}`;
  } catch { throw unconfigured(); }
  const response=await fetcher(url,{method:"POST",redirect:"error",signal,body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion})});
  if (!response.ok) throw httpRejection(response.status);
  const result=await response.json();
  if (!result.access_token) throw rejected();
  return result.access_token;
}

function decode(value) {
  if (!value || typeof value!=="string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw invalid();
  return Buffer.from(value,"base64");
}

// Only bind timings to a matching transcript. The provider may normalize
// dates and numbers; in that case keep the local, decoded pause fallback.
function sentenceMarks(input,words) {
  const normalize=value=>value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const times=new Map();
  let spoken="",last=0;
  for (const item of words) {
    if (typeof item?.word!=="string" || !Number.isFinite(item.endTime) || item.endTime<last || item.endTime>120) return;
    spoken+=normalize(item.word);
    last=item.endTime;
    times.set(spoken.length,Math.round(last*1000));
  }
  if (!spoken || spoken!==normalize(input)) return;
  const marks=[],chars=Array.from(input);
  let position=0;
  for (const [i,char] of chars.entries()) {
    position+=normalize(char).length;
    const end=times.get(position);
    if (marks.length<23 && /[。！？!?；;.]/u.test(char) && position<spoken.length && end>(marks.at(-1)?.[1] || 0)) marks.push([i+1,end]);
  }
  marks.push([chars.length,Math.round(last*1000)]);
  return marks;
}

// JSONL framing is independent of HTTP chunks. A partial MP3 must not be
// billed as a complete clip even when its first few frames are decodable.
function volcAudio(data,v3,input,onMarks) {
  const parts=[],words=[];
  let completed=false,ready=!v3,bytes=0;
  for (const line of data.split(/\r?\n/)) {
    const text=line.trim().replace(/^data:\s*/, "");
    if (!text || text.startsWith(":")) continue;
    if (completed) throw invalid();
    const event=JSON.parse(text);
    let audio,alignment;
    if (v3) {
      if (event.event==="error") throw rejected();
      if (!ready && event.event==="ready") { ready=true; continue; }
      if (!ready) throw invalid();
      if (event.event==="final") {
        if (event.reason!=="TTS_STREAM_FINAL_REASON_CLOSED" || event.is_final!==true) throw invalid();
        completed=true;
        continue;
      }
      if (event.event==="audio" && event.audio) audio=event.audio;
      else if (event.event==="alignment") alignment=event.words;
      else throw invalid();
    } else {
      if (event.code===20000000) { completed=true; continue; }
      if (event.code!==0) throw rejected();
      audio=event.data;
      alignment=event.sentence?.words;
    }
    if (Array.isArray(alignment) && words.length+alignment.length<=2048) words.push(...alignment);
    if (audio) {
      const part=decode(audio);
      bytes+=part.length;
      if (bytes>VOICE_MAX_BYTES) throw new AppError("VOICE_RESULT_TOO_LARGE",502);
      parts.push(part);
    }
  }
  if (!completed || !bytes) throw invalid();
  if (onMarks && words.length) {
    const marks=sentenceMarks(input,words);
    if (marks) onMarks(marks);
  }
  return Buffer.concat(parts,bytes);
}

export async function synthesizeSpeech(channel,{text,voice,signal,speed=1,onReceipt,onMarks,onUsage,onWords,onBillingMs},{fetcher=fetch}={}) {
  if (channel?.voiceOptions?.protocol==="seed-audio") {
    return seedSpeech(channel,{text,voice,signal,speed,onReceipt,onBillingMs},fetcher);
  }
  if (channel?.voiceOptions?.protocol==="cosyvoice") {
    const input=String(text || "").trim();
    return cosySpeech(channel,{text:input,voice,signal,speed,onReceipt,onUsage,onWords:words=>{
      onWords?.(words);
      const marks=sentenceMarks(input,words);
      if (marks) onMarks?.(marks);
    }},fetcher);
  }
  if (!channel?.apiKey || !channel.model || !channel.baseURL || !validVoiceOptions(channel.voiceOptions)) throw unconfigured();
  const input=String(text || "").trim(), opts=channel.voiceOptions;
  if (!input || Array.from(input).length>Math.min(opts.textLimit || VOICE_TEXT_MAX,VOICE_TEXT_MAX)) throw new AppError("VOICEOVER_TEXT_REQUIRED",422);
  // A private binding is produced server-side after account and quote checks.
  const personal=channel.personalVoice;
  if (personal) {
    if (!isDoubaoChannel(channel) || personal.id!==voice || (!validSlot(personal.speaker) && !customSpeaker(personal.speaker))) throw unconfigured();
    voice=personal.speaker;
  }
  if ((!personal && !opts.voices.some(item=>item.id===voice)) || !Number.isFinite(speed) || speed<.75 || speed>1.25 || (speed!==1 && !opts.speed)) throw new AppError("VOICE_UNSUPPORTED",422);
  const base=voiceBase(channel.baseURL), headers={"Content-Type":"application/json"};
  let body,url;
  if (opts.protocol==="google") {
    if (!/^https:\/\/(?:(?:us|eu|[a-z0-9-]+)-)?texttospeech\.googleapis\.com$/.test(base)) throw unconfigured();
    try { headers.Authorization=`Bearer ${await googleToken(channel.apiKey,signal,fetcher)}`; }
    catch (error) { throw speechTransportError(error,signal); }
    url=`${base}/v1/text:synthesize`;
    body={input:{text:input},voice:{languageCode:opts.language || "cmn-CN",name:voice},audioConfig:{audioEncoding:"MP3",...(speed!==1?{speakingRate:speed}:{})}};
  } else if (opts.protocol==="volc3") {
    if (!isDoubaoChannel(channel)) throw unconfigured();
    url=`${base}/api/v3/text-to-speech/${encodeURIComponent(voice)}/streaming`;
    headers["X-Api-Key"]=channel.apiKey;
    headers["X-Request-Id"]=randomUUID();
    body={text:input,model_id:channel.model,enable_inline_tag:false,enable_subtitle:true,
      output_format:{format:"mp3",sample_rate:24000,bit_rate:160000},
      voice_settings:{speed,fidelity_boost:true,...(personal?{similarity_boost:true}:{})}};
  } else if (opts.protocol==="volc") {
    if (!isDoubaoChannel(channel)) throw unconfigured();
    url=`${base}/api/v3/tts/unidirectional`;
    if (opts.appId) {
      headers["X-Api-App-Id"]=opts.appId;
      headers["X-Api-Access-Key"]=channel.apiKey;
    } else headers["X-Api-Key"]=channel.apiKey;
    headers["X-Api-Resource-Id"]=personal?"seed-icl-2.0":channel.model;
    headers["X-Api-Request-Id"]=randomUUID();
    body={user:{uid:"film-studio"},req_params:{text:input,speaker:voice,...(personal?{model:"seed-tts-2.0-standard"}:{}),audio_params:{format:"mp3",sample_rate:24000,enable_subtitle:true,...(speed!==1?{speech_rate:Math.round((speed-1)*100)}:{})}}};
  } else if (!opts.protocol || opts.protocol==="compatible") {
    headers.Authorization=`Bearer ${channel.apiKey}`;
    url=`${base}/v1/audio/speech`;
    body={model:channel.model,input,voice,response_format:"mp3",...(speed!==1?{speed}:{})};
  } else throw unconfigured();
  let response;
  try {
    response=await fetcher(url,{method:"POST",redirect:"manual",signal,headers,body:JSON.stringify(body)});
  } catch (error) {
    throw speechTransportError(error,signal);
  }
  const upstream=response.headers.get("x-request-id") || response.headers.get("x-tt-logid") || headers["X-Request-Id"] || headers["X-Api-Request-Id"];
  if (upstream && /^[a-zA-Z0-9_.:-]{1,160}$/.test(upstream)) onReceipt?.(upstream);
  if (!response.ok) throw httpRejection(response.status);
  const doubao=opts.protocol==="volc" || opts.protocol==="volc3";
  const encoded=doubao || opts.protocol==="google";
  const limit=encoded?VOICE_MAX_BYTES*1.6:VOICE_MAX_BYTES;
  if (Number(response.headers.get("content-length"))>limit) throw new AppError("VOICE_RESULT_TOO_LARGE",502);
  let bytes;
  try {
    const data=await readBytes(response,limit).catch(error=>{throw speechTransportError(error,signal);});
    bytes=opts.protocol==="google" ? decode(JSON.parse(data.toString()).audioContent) : doubao ? volcAudio(data.toString(),opts.protocol==="volc3",input,onMarks) : data;
  } catch(error) {
    if (error.code==="PAYLOAD_TOO_LARGE") throw new AppError("VOICE_RESULT_TOO_LARGE",502);
    if (error instanceof AppError) throw error;
    throw invalid();
  }
  if (bytes.length>VOICE_MAX_BYTES) throw new AppError("VOICE_RESULT_TOO_LARGE",502);
  if (!looksLikeMp3(bytes)) throw invalid();
  return bytes;
}
