import {includePersonalVoices,bindPersonal} from "./personal-voices.js";
import {referenceOffers,referenceChannel} from "./voice-plans.js";
import {REFERENCE_PROVIDER} from "../../studio/voice-plans.js";
import {displacedPause} from "./cosyvoice-prosody.js";
import {cosyModel} from "../../studio/cosyvoice.js";
import {selectedSpeech} from "../../studio/doubao-speech.js";
import {inspectMediaBytes} from "./media-inspect.js";
import {validLoop} from "../../video/music-region.js";
import {checkMediaNode} from "./video-node-status.js";
import {recordingWindow} from "../../video/audio-plan.js";
import {sentenceTiming} from "../../video/speech-timing.js";
import {speechCredits} from "../../video/speech-selection.js";
import {eligibleSpeech,withSpeechSlot,planSpeechCapacity,supplierCost} from "./speech-capacity.js";
import {bundledMusic} from "../../video/audio-library.js";
import { createHash } from "node:crypto";
import { prisma } from "../../prisma.js";
import { AppError } from "../../http.js";
import { channelCapability, voiceChannelReady, VOICE_KINDS } from "../../studio/model-channels.js";
import { generatedSpeech } from "../../video/animation-director.js";
import { objectStorage } from "../../infra/storage/s3.js";
import { ownedAsset } from "../assets/service.js";
import { activeTrack } from "./music-library.js";
import { resolveStudioConfig } from "./providers.js";
import {readSpeechProof} from "./speech-preview.js";
import { currentProofs, speechPublished, visibleVoices,proofUrl } from "./speech-proof.js";
import {synthesizeSpeech,VOICE_TEXT_MAX} from "./voice.js";
import { validateNarration } from "./animation-voice.js";
import { ANIMATION_MEDIA_BYTES } from "./animation-templates.js";

// Library speech always requires an explicit choice and a current, fixed per-shot quote.
// It is never used to silently recover from a failed same-model request.
function voiceOffer(row,userId) {
  const config = JSON.parse(row.config || "{}");
  if (!selectedSpeech(config) || channelCapability(row,config) !== "voice" || !eligibleSpeech(row.name,config.voiceOptions,userId) || !speechPublished(row.kind,config) || !voiceChannelReady({ ...config, kind:row.kind, apiKey:config.apiKeyEnc })) return null;
  const quote = createHash("sha256").update(JSON.stringify([row.name,row.updatedAt,row.creditCost,config.model,config.baseURL,config.voiceOptions])).digest("hex");
  const options=config.voiceOptions, proofs=currentProofs(row.kind,config);
  return { provider:row.name,label:"旁白",managed:true,cost:row.creditCost,meter:options.meter,quote,preferred:!!config.studioDefault,
    tier:options.tier || "standard",language:options.language || "zh-CN",region:options.region,scenarios:options.scenarios,
    speed:!!options.speed,textLimit:options.textLimit || 400,defaultVoice:options.defaultVoice || visibleVoices(options)[0].id,englishVoice:options.englishVoice || undefined,
    voices:visibleVoices(options).map(({id,label,traits})=>({id,label,traits,sample:proofUrl(row.name,proofs.find(p=>p.approved && p.voice===id))})) };
}

export async function animationVoiceLibrary(userId) {
  const tool = await prisma.studioToolConfig.findUnique({ where: { toolId: "tts" } });
  if (tool?.isEnabled === false) return [];
  const rows = await prisma.modelProvider.findMany({ where: { isActive:true }, orderBy:[{priority:"asc"},{name:"asc"}], select: {
    name:true, displayName:true, kind:true, creditCost:true, config:true, updatedAt:true,
  } });
  const published=rows.map(row=>voiceOffer(row,userId)).filter(Boolean);
  const quotas=published.length?await prisma.speechCapacity.findMany({where:{day:new Date().toISOString().slice(0,10),provider:{in:published.map(o=>o.provider)}}}):[];
  const offers=published.filter(offer=>{
    const used=quotas.find(row=>row.provider===offer.provider);
    if (!used) return true;
    const options=JSON.parse(rows.find(row=>row.name===offer.provider).config).voiceOptions;
    return (!options.dailyRequests || used.requests<options.dailyRequests) && (!options.dailyCharacters || used.characters<options.dailyCharacters);
  });
  for (const offer of offers) {
    const row=rows.find(item=>item.name===offer.provider);
    await includePersonalVoices(offer,userId,JSON.parse(row.config).voiceOptions);
  }
  // A private channel is never a candidate for default narration.
  return offers.concat(await referenceOffers(userId));
}

export async function personalChannel(userId) {
  if (!userId) return null;
  const [tool,rows]=await prisma.$transaction([
    prisma.studioToolConfig.findUnique({where:{toolId:"tts"}}),
    prisma.modelProvider.findMany({where:{kind:{in:VOICE_KINDS},isActive:true},
      select:{name:true,kind:true,config:true,displayName:true,creditCost:true,updatedAt:true}}),
  ],{isolationLevel:"RepeatableRead"});
  if (tool?.isEnabled===false) return null;
  const row=rows.find(item=>voiceOffer(item,userId));
  if (!row || JSON.parse(row.config).voiceOptions.appId) return null;
  const {voiceChannel}=resolveStudioConfig([row],tool?[tool]:[],row.name,"voice","tts",{pinned:true});
  // Keep hidden catalog entries out of the private inventory as well.
  return voiceChannel && {...voiceChannel,voiceOptions:JSON.parse(row.config).voiceOptions,updatedAt:row.updatedAt};
}

// Whether the chosen voice can still be recorded. A new film must match the
// current offer exactly. A film already in production only needs its voice to
// still be on offer: an administrator's later edit to the price, the limits or
// any other setting of the voice service applies to new films, and this one
// is finished, and billed, as it was approved.
export function voiceStillOffered(voice,offered,approved=false) {
  if (!offered) return false;
  if (!voice.id?.startsWith("pv:") && !offered.voices.some(item=>item.id===voice.id)) return false;
  if (approved) return true;
  return offered.meter?.unit===voice.meter?.unit && offered.meter?.rate===voice.meter?.rate && offered.cost===voice.cost && offered.quote===voice.quote;
}

// What a recording for an approved film may use. The line and its speed were
// accepted with the script, so a text limit lowered or a speed control turned
// off afterwards does not apply to it. When the service itself refused the
// approved speed, the next attempt records at normal speed and the shot
// follows the recording.
export function approvedRecording(options,voice,plainSpeed=false) {
  const wanted=voice.speed ?? 1;
  const speed=plainSpeed && !options.speed ? 1 : wanted;
  return {speed,options:{...options,textLimit:Math.max(options.textLimit || VOICE_TEXT_MAX,VOICE_TEXT_MAX),speed:!!options.speed || speed!==1}};
}

async function libraryChannel(voice,userId,inspectSample=false,approved=false) {
  if (voice.backup) throw new AppError("ANIMATION_LIBRARY_CHANGED",409);
  if (cosyModel(voice.provider)) throw new AppError("ANIMATION_LIBRARY_CHANGED",409);
  if (voice.provider===REFERENCE_PROVIDER) {
    const channel=await referenceChannel(voice,userId);
    return inspectSample?{channel,hashed:false}:channel;
  }
  // Resolve credentials from the exact same row used for the approved quote.
  const [tool,row] = await prisma.$transaction([
    prisma.studioToolConfig.findUnique({ where:{ toolId:"tts" } }),
    prisma.modelProvider.findFirst({ where:{ name:voice.provider, isActive:true } }),
  ], { isolationLevel:"RepeatableRead" });
  const offered = row && tool?.isEnabled !== false && voiceOffer(row,userId);
  const personal=voice.id?.startsWith("pv:");
  if (!voiceStillOffered(voice,offered,approved)) {
    throw new AppError("ANIMATION_LIBRARY_CHANGED", 409);
  }
  const { voiceChannel } = resolveStudioConfig([row],tool ? [tool] : [],voice.provider,"voice","tts",{ pinned:true });
  if (!voiceChannel || voiceChannel.name !== voice.provider || voiceChannel.creditCost !== offered.cost) throw new AppError("ANIMATION_LIBRARY_CHANGED", 409);
  if (personal) {
    const channel=await bindPersonal(voiceChannel,userId,voice.id,JSON.parse(row.config).voiceOptions);
    return inspectSample?{channel,hashed:false}:channel;
  }
  if (inspectSample) {
    const config=JSON.parse(row.config);
    const sample=currentProofs(row.kind,config).find(p=>p.approved && p.voice===voice.id);
    await readSpeechProof(sample,undefined,2000);
    return {channel:voiceChannel,hashed:!!sample.sha256};
  }
  return voiceChannel;
}

// Read only the selected sample during preflight, never every catalog entry.
// A paid vendor is never probed with a synthesized line in this read path.
export async function defaultSpeechReadiness(voice) {
  if (voice?.mode!=="library") return {status:"missing"};
  try {
    const {hashed}=await libraryChannel(voice,undefined,true);
    return {status:"external",hashed};
  } catch(error) {
    return {status:["ANIMATION_MEDIA_MISSING","SPEECH_SAMPLE_UNAVAILABLE"].includes(error.code)?"sample_unavailable":"changed"};
  }
}

async function checkedChannel(voice,userId) {
  try {return (await libraryChannel(voice,userId,true)).channel;}
  catch (error) {
    if (error.code==="ANIMATION_MEDIA_MISSING") throw new AppError("SPEECH_SAMPLE_UNAVAILABLE",503);
    throw error;
  }
}

export async function preflightSpeech(userId,voice,scenes) {
  if (voice?.mode!=="library") return;
  const channel=await checkedChannel(voice,userId);
  if (voice.speed && voice.speed!==1 && !channel.voiceOptions.speed) throw new AppError("VOICE_UNSUPPORTED",422);
  if (await checkMediaNode()!=="ready") throw new AppError("MOTION_RENDER_UNAVAILABLE",503);
  const day=new Date().toISOString().slice(0,10);
  const rows=await prisma.speechCapacity.findMany({where:{day,provider:channel.name}});
  const code=planSpeechCapacity(scenes,channel.voiceOptions,rows[0]);
  if (code) throw new AppError(code,code==="SPEECH_QUOTA"?429:422);
}

export async function validateSound(userId, sound, duration,scenes) {
  const { voice, music, trackId } = sound;
  if (generatedSpeech(sound) && (!process.env.STUDIO_TOOLS_URL || !process.env.STUDIO_TOOLS_KEY)) throw new AppError("MOTION_RENDER_UNAVAILABLE", 503);
  if (!["library","off","upload"].includes(voice.mode)) throw new AppError("VOICE_UNSUPPORTED", 422);
  if (voice.mode === "library") await preflightSpeech(userId,voice,scenes || []);
  // Music and synthesized effects are transmitted as note events.
  let bytes=0;
  if (music === "library") {
    const track=bundledMusic(trackId) || await activeTrack(trackId);
    if (track.category==="effect" || !validLoop(sound.region,track.duration)) throw new AppError("ANIMATION_MUSIC_RANGE",422);
    bytes+=track.bytes ?? track.asset.bytes;
  }
  for (const id of [music === "upload" && trackId, voice.mode === "upload" && voice.id].filter(Boolean)) {
    const asset = await ownedAsset(userId,id);
    if (asset.id !== id || asset.deletedAt || asset.contentType !== "audio/mpeg") throw new AppError("INVALID_SOURCE",422);
    if (id===trackId && music==="upload") {
      if (asset.bytes>ANIMATION_MEDIA_BYTES) throw new AppError("ANIMATION_MEDIA_LIMIT",413);
      const info=await inspectMediaBytes(await objectStorage().get(asset.objectKey),"mp3",{waveform:true});
      if (info.type!=="audio" || !validLoop(sound.region,info.duration)) throw new AppError("ANIMATION_MUSIC_RANGE",422);
      sound.trackSeconds=info.duration;
    }
    if (id===voice.id && voice.mode==="upload") {
      if (asset.bytes>ANIMATION_MEDIA_BYTES) throw new AppError("ANIMATION_MEDIA_LIMIT",413);
      const seconds=await validateNarration(await objectStorage().get(asset.objectKey),1800);
      const fit=recordingWindow(seconds,duration,voice.fit);
      if (!fit || fit.extend) throw new AppError("ANIMATION_VOICE_LONG",422);
      // The request supplies a choice, never the authoritative recording clock.
      voice.seconds=seconds;
    }
    bytes += asset.bytes;
  }
  if (bytes > ANIMATION_MEDIA_BYTES) throw new AppError("ANIMATION_MEDIA_LIMIT",413);
}

// production: set for a film whose script and voice were already approved.
export async function speak(scene,voice,timeout,allowance,userId,beforeSubmit,production) {
  if (voice?.mode!=="library") throw new AppError("ANIMATION_LIBRARY_CHANGED",409);
  const listed=await libraryChannel(voice,userId,false,!!production);
  const take=production?approvedRecording(listed.voiceOptions,voice,production.plainSpeed):{speed:voice.speed ?? 1,options:listed.voiceOptions};
  const provider=production?{...listed,voiceOptions:take.options}:listed;
  const model=provider.personalVoice && provider.voiceOptions.protocol==="volc"?"seed-icl-2.0":provider.model;
  let requestId=null,marks,timing,billedCharacters,billedMs,words,pauseIssue=false;
  const bytes=await withSpeechSlot(provider,scene.narration,()=>synthesizeSpeech(provider,{
    onWords:value=>{words=value;},
    onBillingMs:value=>{billedMs=value;},
    onMarks:value=>{marks=value;},onReceipt:id=>{requestId=id;},onUsage:n=>{billedCharacters=n;},text:scene.narration,voice:voice.id,speed:take.speed,
    signal:AbortSignal.timeout(Math.min(timeout,(provider.voiceOptions.timeout||120)*1000)),
  }),undefined,async()=>{
    // Admission can queue: verify the selected channel and signed quote again
    // before recording a paid dispatch. No retry on a second model.
    await libraryChannel(voice,userId,false,!!production);
    await beforeSubmit?.(provider.name,model);
  });
  const duration=await validateNarration(bytes,scene.duration+allowance,undefined,info=>{
    timing=sentenceTiming(scene.narration,info.duration,marks,info.pauses);
    if (words) pauseIssue=displacedPause(scene.narration.trim(),words,info.duration,info.pauses);
  });
  const costUsd=supplierCost(provider.voiceOptions,scene.narration,duration);
  if (provider.voiceOptions.protocol==="cosyvoice" && !billedCharacters) {
    billedCharacters=Array.from(scene.narration.trim()).reduce((n,c)=>n+(/\p{Script=Han}/u.test(c)?2:1),0);
  }
  return {bytes,duration,timing,pauseIssue,requestId,model,speechProvider:provider.name,costUsd,billedCharacters,billedMs,speed:take.speed,
    fixedCost:speechCredits(voice,scene.narration,billedMs?billedMs/1000:duration),tokens:{inputTokens:0,cachedInputTokens:0,outputTokens:0}};
}
