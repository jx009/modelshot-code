import { randomUUID, sign } from "node:crypto";
import { AppError, readBytes } from "../../http.js";
import { validVoiceOptions } from "../../studio/model-channels.js";

export const VOICE_MAX_BYTES = 8 * 1024 * 1024;
export const VOICE_TEXT_MAX = 400;
const rejected = () => new AppError("VOICE_PROVIDER_REJECTED",502);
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
  if (!response.ok) throw rejected();
  const result=await response.json();
  if (!result.access_token) throw rejected();
  return result.access_token;
}

function decode(value) {
  if (!value || typeof value!=="string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw invalid();
  return Buffer.from(value,"base64");
}

// V3 HTTP streams complete JSON events separated by newlines, not one MP3 per
// network chunk. Reject a truncated stream even if its first frame is playable.
function volcAudio(data) {
  const parts=[];
  let completed=false;
  for (const line of data.split(/\r?\n/)) {
    const text=line.trim().replace(/^data:\s*/,"");
    if (!text || text.startsWith(":")) continue;
    if (completed) throw invalid();
    const event=JSON.parse(text);
    if (event.code===20000000) { completed=true; continue; }
    if (event.code!==0) throw rejected();
    if (event.data) parts.push(decode(event.data));
  }
  if (!completed || !parts.length) throw invalid();
  return Buffer.concat(parts);
}

export async function synthesizeSpeech(channel,{text,voice,signal,speed=1,onReceipt,onMarks},{fetcher=fetch}={}) {
  if (!channel?.apiKey || !channel.model || !channel.baseURL || !validVoiceOptions(channel.voiceOptions)) throw unconfigured();
  const input=String(text || "").trim(), opts=channel.voiceOptions;
  if (!input || Array.from(input).length>Math.min(opts.textLimit || VOICE_TEXT_MAX,VOICE_TEXT_MAX)) throw new AppError("VOICEOVER_TEXT_REQUIRED",422);
  if (!opts.voices.some(item=>item.id===voice) || !Number.isFinite(speed) || speed<.75 || speed>1.25 || (speed!==1 && !opts.speed)) throw new AppError("VOICE_UNSUPPORTED",422);
  const base=voiceBase(channel.baseURL), headers={"Content-Type":"application/json"};
  let body,url;
  if (opts.protocol==="google") {
    if (!/^https:\/\/(?:(?:us|eu|[a-z0-9-]+)-)?texttospeech\.googleapis\.com$/.test(base)) throw unconfigured();
    headers.Authorization=`Bearer ${await googleToken(channel.apiKey,signal,fetcher)}`;
    url=`${base}/v1/text:synthesize`;
    body={input:{text:input},voice:{languageCode:opts.language || "cmn-CN",name:voice},audioConfig:{audioEncoding:"MP3",...(speed!==1?{speakingRate:speed}:{})}};
  } else if (opts.protocol==="volc") {
    if (base!=="https://openspeech.bytedance.com") throw unconfigured();
    url=`${base}/api/v3/tts/unidirectional`;
    if (opts.appId) {
      headers["X-Api-App-Id"]=opts.appId;
      headers["X-Api-Access-Key"]=channel.apiKey;
    } else headers["X-Api-Key"]=channel.apiKey;
    headers["X-Api-Resource-Id"]=channel.model;
    headers["X-Api-Request-Id"]=randomUUID();
    body={user:{uid:"film-studio"},req_params:{text:input,speaker:voice,audio_params:{format:"mp3",sample_rate:24000,...(speed!==1?{speech_rate:Math.round((speed-1)*100)}:{})}}};
  } else {
    headers.Authorization=`Bearer ${channel.apiKey}`;
    url=`${base}/v1/audio/speech`;
    body={model:channel.model,input,voice,response_format:"mp3",...(speed!==1?{speed}:{})};
  }
  const response=await fetcher(url,{method:"POST",redirect:"manual",signal,headers,body:JSON.stringify(body)});
  const upstream=response.headers.get("x-request-id") || response.headers.get("x-tt-logid") || headers["X-Api-Request-Id"];
  if (upstream && /^[a-zA-Z0-9_.:-]{1,160}$/.test(upstream)) onReceipt?.(upstream);
  if (!response.ok) throw new AppError("VOICE_PROVIDER_REJECTED",response.status>=400 && response.status<600 ? response.status : 502);
  const encoded=["google","volc"].includes(opts.protocol);
  const limit=encoded?VOICE_MAX_BYTES*1.6:VOICE_MAX_BYTES;
  if (Number(response.headers.get("content-length"))>limit) throw new AppError("VOICE_RESULT_TOO_LARGE",502);
  let bytes;
  try {
    const data=await readBytes(response,limit);
    bytes=opts.protocol==="google" ? decode(JSON.parse(data.toString()).audioContent) : opts.protocol==="volc" ? volcAudio(data.toString()) : data;
  } catch(error) {
    if (error.code==="PAYLOAD_TOO_LARGE") throw new AppError("VOICE_RESULT_TOO_LARGE",502);
    if (error instanceof AppError) throw error;
    throw invalid();
  }
  if (bytes.length>VOICE_MAX_BYTES) throw new AppError("VOICE_RESULT_TOO_LARGE",502);
  if (!looksLikeMp3(bytes)) throw invalid();
  if (opts.protocol==="kokoro" && onMarks) {
    const marks=response.headers.get("x-speech-marks");
    if (marks && marks.length<=2048) {
      try {onMarks(JSON.parse(marks));} catch { /* optional metadata; PCM remains authoritative */ }
    }
  }
  return bytes;
}
