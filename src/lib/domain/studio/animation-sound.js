import {inspectMediaBytes} from "./media-inspect.js";
import {validLoop} from "../../video/music-region.js";
import {checkMediaNode,nodeStatus} from "./video-node-status.js";
import {recordingWindow} from "../../video/audio-plan.js";
import {sentenceTiming} from "../../video/speech-timing.js";
import {speechCredits} from "../../video/speech-selection.js";
import {eligibleSpeech,compatibleBackup,withSpeechSlot,planSpeechCapacity,supplierCost} from "./speech-capacity.js";
import {bundledMusic} from "../../video/audio-library.js";
import { createHash } from "node:crypto";
import { prisma } from "../../prisma.js";
import { AppError } from "../../http.js";
import { channelCapability, voiceChannelReady } from "../../studio/model-channels.js";
import { generatedSpeech } from "../../video/animation-director.js";
import { objectStorage } from "../../infra/storage/s3.js";
import { ownedAsset } from "../assets/service.js";
import { activeTrack } from "./music-library.js";
import { resolveStudioConfig } from "./providers.js";
import {readSpeechProof} from "./speech-preview.js";
import { currentProofs, speechPublished, visibleVoices,proofUrl } from "./speech-proof.js";
import {synthesizeSpeech,voiceBase} from "./voice.js";
import { nativeNarration, narrationChannel, validateNarration } from "./animation-voice.js";
import { ANIMATION_MEDIA_BYTES } from "./animation-templates.js";
import { plannedScoreBytes } from "../../video/animation-score.js";

// Library speech always requires an explicit choice and a current, fixed per-shot quote.
// It is never used to silently recover from a failed same-model request.
function voiceOffer(row,userId) {
  const config = JSON.parse(row.config || "{}");
  if (channelCapability(row,config) !== "voice" || !eligibleSpeech(row.name,config.voiceOptions,userId) || !speechPublished(row.kind,config) || !voiceChannelReady({ ...config, kind:row.kind, apiKey:config.apiKeyEnc })) return null;
  const quote = createHash("sha256").update(JSON.stringify([row.name,row.updatedAt,row.creditCost,config.model,config.baseURL,config.voiceOptions])).digest("hex");
  const options=config.voiceOptions, proofs=currentProofs(row.kind,config);
  return { provider:row.name,label:row.displayName,cost:row.creditCost,meter:options.meter,quote,preferred:!!config.studioDefault,
    tier:options.tier || "standard",language:options.language || "zh-CN",region:options.region,scenarios:options.scenarios,
    speed:!!options.speed,textLimit:options.textLimit || 400,defaultVoice:options.defaultVoice || visibleVoices(options)[0].id,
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
  const candidates=new Map(rows.filter(row=>offers.some(o=>o.provider===row.name)).map(row=>{
    const cfg=JSON.parse(row.config);
    return [row.name,{name:row.name,model:cfg.model,creditCost:row.creditCost,voiceOptions:cfg.voiceOptions}];
  }));
  for (const offer of offers) {
    const primary=candidates.get(offer.provider);
    const standby=candidates.get(primary.voiceOptions.backup);
    if (!standby) continue;
    const alternative=offers.find(o=>o.provider===standby.name);
    for (const voice of offer.voices) if (compatibleBackup(primary,standby,voice.id)) {
      voice.backup={provider:standby.name,quote:alternative.quote,label:alternative.label};
    }
  }
  return offers.sort((a,b)=>Number(b.preferred)-Number(a.preferred));
}

export function nativeRoster(channel) {
  const list = channel.animationVoices || [];
  const id = channel.animationAudioVoice;
  return id && !list.some(item => item.id === id) ? [{ id, label:id }, ...list] : list;
}

async function libraryChannel(voice,userId,inspectSample=false) {
  // Resolve credentials from the exact same row used for the approved quote.
  const [tool,row] = await prisma.$transaction([
    prisma.studioToolConfig.findUnique({ where:{ toolId:"tts" } }),
    prisma.modelProvider.findFirst({ where:{ name:voice.provider, isActive:true } }),
  ], { isolationLevel:"RepeatableRead" });
  const offered = row && tool?.isEnabled !== false && voiceOffer(row,userId);
  if (!offered || offered.meter?.unit!==voice.meter?.unit || offered.meter?.rate!==voice.meter?.rate || offered.cost !== voice.cost || offered.quote !== voice.quote || !offered.voices.some(item => item.id === voice.id)) {
    throw new AppError("ANIMATION_LIBRARY_CHANGED", 409);
  }
  const { voiceChannel } = resolveStudioConfig([row],tool ? [tool] : [],voice.provider,"voice","tts",{ pinned:true });
  if (!voiceChannel || voiceChannel.name !== voice.provider || voiceChannel.creditCost !== offered.cost) throw new AppError("ANIMATION_LIBRARY_CHANGED", 409);
  if (inspectSample) {
    const config=JSON.parse(row.config);
    const sample=currentProofs(row.kind,config).find(p=>p.approved && p.voice===voice.id);
    await readSpeechProof(sample,undefined,2000);
    return {channel:voiceChannel,hashed:!!sample.sha256};
  }
  return voiceChannel;
}

async function speechNode(channel,voice) {
  if (channel.voiceOptions.protocol!=="kokoro") return "external";
  return nodeStatus(voiceBase(channel.baseURL),channel.apiKey,"ready",d=>d.engine==="kokoro" && d.format==="mp3" &&
    d.marks==="sentence" && Array.isArray(d.voices) && d.voices.includes(voice.id));
}

// Read only the selected sample during preflight, never every catalog entry.
// A paid vendor is never probed with a synthesized line in this read path.
export async function defaultSpeechReadiness(voice) {
  if (voice?.mode!=="library") return {status:"missing"};
  try {
    const {channel,hashed}=await libraryChannel(voice,undefined,true);
    return {status:await speechNode(channel,voice),hashed};
  } catch(error) {
    return {status:error.code==="ANIMATION_MEDIA_MISSING"?"sample_unavailable":"changed"};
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
  // Only the self-hosted protocol has this local capability endpoint. Never
  // probe a paid third-party provider by synthesizing a disposable line.
  if (channel.voiceOptions.protocol==="kokoro") {
    const state=await speechNode(channel,voice);
    if (!["ready","busy"].includes(state)) throw new AppError("SPEECH_NOT_READY",503);
  }
  let backup;
  if (voice.backup) {
    if (channel.voiceOptions.backup!==voice.backup.provider) throw new AppError("ANIMATION_LIBRARY_CHANGED",409);
    backup=await checkedChannel({...voice,...voice.backup},userId);
    if (!compatibleBackup(channel,backup,voice.id)) throw new AppError("ANIMATION_LIBRARY_CHANGED",409);
  }
  const day=new Date().toISOString().slice(0,10);
  const rows=await prisma.speechCapacity.findMany({where:{day,provider:{in:[channel.name,backup?.name].filter(Boolean)}}});
  const usage=name=>rows.find(row=>row.provider===name);
  const code=planSpeechCapacity(scenes,channel.voiceOptions,usage(channel.name),backup?.voiceOptions,usage(backup?.name));
  if (code) throw new AppError(code,code==="SPEECH_QUOTA"?429:422);
}

export async function validateSound(userId, channel, sound, duration,scenes) {
  const { voice, music, trackId } = sound;
  if (generatedSpeech(sound) && (!process.env.STUDIO_TOOLS_URL || !process.env.STUDIO_TOOLS_KEY)) throw new AppError("MOTION_RENDER_UNAVAILABLE", 503);
  if (voice.mode === "auto" || (voice.mode === "native" && (!channel?.animationAudioVoice || voice.id!==channel.animationAudioVoice))) throw new AppError("VOICE_UNSUPPORTED", 422);
  if (voice.mode === "library") await preflightSpeech(userId,voice,scenes || []);
  let bytes=plannedScoreBytes(sound,duration);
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

export async function speak(channel, scene, voice, chosen, delivery, callModel, timeout, allowance=0,userId,beforeSubmit) {
  if (voice?.mode === "library") {
    let provider=await libraryChannel(voice,userId);
    let requestId=null,bytes,marks,timing;
    const record=channel=>withSpeechSlot(channel,scene.narration,async()=>{
      return synthesizeSpeech(channel,{
        onMarks:value=>{marks=value;},onReceipt:id=>{requestId=id;},text:scene.narration,voice:voice.id,speed:voice.speed ?? 1,
        signal:AbortSignal.timeout(Math.min(timeout,(channel.voiceOptions.timeout||120)*1000)),
      });
    },undefined,()=>beforeSubmit?.(channel.name,channel.model));
    try {bytes=await record(provider);}
    catch (error) {
      // Only local pre-admission refusals are definite non-submissions. A
      // timeout, bad audio, changed quote or upstream error never fails over.
      const backup=voice.backup;
      if (!["SPEECH_BUSY","SPEECH_QUOTA"].includes(error.code) || !backup || provider.voiceOptions.backup!==backup.provider) throw error;
      const alternate=await libraryChannel({...voice,...backup},userId);
      if (!compatibleBackup(provider,alternate,voice.id)) throw new AppError("ANIMATION_LIBRARY_CHANGED",409);
      provider=alternate;
      bytes=await record(provider);
    }
    const duration=await validateNarration(bytes,scene.duration+allowance,undefined,info=>{timing=sentenceTiming(scene.narration,info.duration,marks,info.pauses);});
    const costUsd=supplierCost(provider.voiceOptions,scene.narration,duration);
    return { bytes,duration,timing,requestId,model:provider.model,speechProvider:provider.name,costUsd, fixedCost:speechCredits(voice,scene.narration,duration), tokens:{ inputTokens:0, cachedInputTokens:0, outputTokens:0 } };
  }
  const id = voice?.mode === "native" ? voice.id : chosen;
  if (!channel?.animationAudioVoice || (id && id!==channel.animationAudioVoice)) throw new AppError("ANIMATION_LIBRARY_CHANGED",409);
  await beforeSubmit?.(channel.name,channel.model);
  return nativeNarration(narrationChannel(channel, id, delivery), scene, callModel, timeout,undefined,allowance);
}
