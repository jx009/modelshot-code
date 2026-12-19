import {randomUUID} from "node:crypto";
import {AppError,readBytes} from "../../http.js";
import {isDoubaoChannel} from "../../studio/doubao-speech.js";
import {DEFAULT_VOICE_SAMPLE} from "../../video/speech-selection.js";

const unavailable=()=>new AppError("PERSONAL_VOICE_PROVIDER",502);
export const validSlot=value=>typeof value==="string" && /^S_[a-zA-Z0-9_-]{1,62}$/.test(value);
export const customPrefix="LTclone";
export const newSpeaker=()=>customPrefix+randomUUID().replaceAll("-","");
export const customSpeaker=value=>typeof value==="string" && value.startsWith(customPrefix) && /^[a-f0-9]{32}$/.test(value.slice(customPrefix.length));

// Only accept the recorder's fixed mono 16 kHz, 16-bit PCM format. Validate the
// actual sample count and signal before reserving a speaker.
export function checkRecording(encoded) {
  const b=Buffer.from(encoded,"base64"), size=b.length-44;
  const reject=()=>{throw new AppError("PERSONAL_VOICE_AUDIO",422);};
  if (size<320000 || size>704000 || size%2 || b.toString("base64")!==encoded ||
      b.toString("latin1",0,4)!=="RIFF" || b.readUInt32LE(4)!==size+36 ||
      b.toString("latin1",8,16)!=="WAVEfmt " || b.readUInt32LE(16)!==16 ||
      b.readUInt16LE(20)!==1 || b.readUInt16LE(22)!==1 || b.readUInt32LE(24)!==16000 ||
      b.readUInt32LE(28)!==32000 || b.readUInt16LE(32)!==2 || b.readUInt16LE(34)!==16 ||
      b.toString("latin1",36,40)!=="data" || b.readUInt32LE(40)!==size) reject();
  let active=0,clipped=0;
  for(let i=44;i<b.length;i+=2) {
    const value=Math.abs(b.readInt16LE(i));
    if (value>160) active++;
    if (value>=32760) clipped++;
  }
  if (active<16000 || clipped>size*.025) reject();
}

export async function voiceRequest(channel,speaker,recording,fetcher=fetch) {
  const custom=customSpeaker(speaker);
  if (!channel.apiKey || !isDoubaoChannel(channel) || channel.voiceOptions.appId || (!validSlot(speaker) && !custom)) throw unavailable();
  const base=channel.baseURL.replace(/\/+$/,"");
  const body=custom ? {speaker_id:"custom_speaker_id",custom_speaker_id:speaker} : {speaker_id:speaker};
  if (recording) {
    body.audio={data:recording.audio,format:"wav"};
    body.language=recording.language;
    body.extra_params={demo_text:recording.language===1?"Welcome. This is a sample of my narration.":DEFAULT_VOICE_SAMPLE};
  }
  const response=await fetcher(base+"/api/v3/tts/"+(recording?"voice_clone":"get_voice"),{
    method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(recording?55000:10000),
    headers:{"Content-Type":"application/json","X-Api-Key":channel.apiKey,"X-Api-Request-Id":randomUUID()},
    body:JSON.stringify(body),
  });
  if (recording && response.status>=400 && response.status<500 && response.status!==408) return {state:"failed"};
  if (!response.ok) throw unavailable();
  const data=JSON.parse((await readBytes(response,65536)).toString());
  const returned=custom && data.speaker_id==="custom_speaker_id" ? data.custom_speaker_id : data.speaker_id;
  if (returned!==speaker || (custom && data.custom_speaker_id!=null && data.custom_speaker_id!==speaker) ||
      ![0,1,2,3,4].includes(data.status)) throw unavailable();
  // New registrations return type 5. The 2.0 query API can also return ICL V2 (4).
  const match=data.speaker_status?.find(v=>v.model_type===5) ||
    (channel.voiceOptions.protocol==="volc" && data.speaker_status?.find(v=>v.model_type===4));
  const ready=[2,4].includes(data.status) && (!data.speaker_status?.length || !!match);
  return {unused:data.status===0 && !data.speaker_status?.length,state:ready?"ready":data.status===1?"training":"failed",demo:match?.demo_audio};
}

// A short-lived supplier URL may contain a private speaker ID. Stream only the
// audio through an authenticated endpoint, never redirect the browser to it.
export async function privateDemo(demo,fetcher=fetch) {
  if (!demo) throw unavailable();
  const url=new URL(demo);
  if (url.protocol!=="https:" || !url.hostname.endsWith(".bytespeech.com") || url.port || url.username || url.password) throw unavailable();
  const response=await fetcher(url,{redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw unavailable();
  const bytes=await readBytes(response,3*1024*1024);
  const wav=bytes.toString("latin1",0,4)==="RIFF" && bytes.toString("latin1",8,12)==="WAVE";
  const mp3=bytes.toString("latin1",0,3)==="ID3" || bytes[0]===255 && (bytes[1]&224)===224;
  if (!wav && !mp3) throw unavailable();
  return new Response(bytes,{headers:{"Content-Type":wav?"audio/wav":"audio/mpeg","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
