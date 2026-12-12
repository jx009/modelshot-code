import { createHash } from "node:crypto";
import { prisma } from "../../prisma.js";
import { AppError } from "../../http.js";
import { channelCapability, voiceChannelReady } from "../../studio/model-channels.js";
import { generatedSpeech } from "../../video/animation-director.js";
import { ownedAsset } from "../assets/service.js";
import { activeTrack } from "./music-library.js";
import { resolveStudioConfig } from "./providers.js";
import { synthesizeSpeech } from "./voice.js";
import { nativeNarration, narrationChannel, validateNarration } from "./animation-voice.js";
import { ANIMATION_MEDIA_BYTES } from "./animation-templates.js";
import { scoreBytes } from "../../video/animation-score.js";

// Library speech always requires an explicit choice and a current, fixed per-shot quote.
// It is never used to silently recover from a failed same-model request.
function voiceOffer(row) {
  const config = JSON.parse(row.config || "{}");
  if (channelCapability(row,config) !== "voice" || !voiceChannelReady({ ...config, kind:row.kind, apiKey:config.apiKeyEnc })) return null;
  const quote = createHash("sha256").update(JSON.stringify([row.name,row.updatedAt,row.creditCost,config.model,config.baseURL,config.voiceOptions.voices])).digest("hex");
  return { provider:row.name, label:row.displayName, cost:row.creditCost, quote, voices:config.voiceOptions.voices.map(({id,label}) => ({id,label})) };
}

export async function animationVoiceLibrary() {
  const tool = await prisma.studioToolConfig.findUnique({ where: { toolId: "tts" } });
  if (tool?.isEnabled === false) return [];
  const rows = await prisma.modelProvider.findMany({ where: { isActive:true }, select: {
    name:true, displayName:true, kind:true, creditCost:true, config:true, updatedAt:true,
  } });
  return rows.map(voiceOffer).filter(Boolean);
}

export function nativeRoster(channel) {
  const list = channel.animationVoices || [];
  const id = channel.animationAudioVoice;
  return id && !list.some(item => item.id === id) ? [{ id, label:id }, ...list] : list;
}

async function libraryChannel(voice) {
  // Resolve credentials from the exact same row used for the approved quote.
  const [tool,row] = await prisma.$transaction([
    prisma.studioToolConfig.findUnique({ where:{ toolId:"tts" } }),
    prisma.modelProvider.findFirst({ where:{ name:voice.provider, isActive:true } }),
  ], { isolationLevel:"RepeatableRead" });
  const offered = row && tool?.isEnabled !== false && voiceOffer(row);
  if (!offered || offered.cost !== voice.cost || offered.quote !== voice.quote || !offered.voices.some(item => item.id === voice.id)) {
    throw new AppError("ANIMATION_LIBRARY_CHANGED", 409);
  }
  const { voiceChannel } = resolveStudioConfig([row],tool ? [tool] : [],voice.provider,"voice","tts",{ pinned:true });
  if (!voiceChannel || voiceChannel.name !== voice.provider || voiceChannel.creditCost !== offered.cost) throw new AppError("ANIMATION_LIBRARY_CHANGED", 409);
  return voiceChannel;
}

export async function validateSound(userId, channel, sound, duration) {
  const { voice, music, trackId } = sound;
  if (generatedSpeech(sound) && (!process.env.STUDIO_TOOLS_URL || !process.env.STUDIO_TOOLS_KEY)) throw new AppError("MOTION_RENDER_UNAVAILABLE", 503);
  if (voice.mode === "native" && !nativeRoster(channel).some(v => v.id === voice.id)) throw new AppError("VOICE_UNSUPPORTED", 422);
  if (voice.mode === "library") await libraryChannel(voice);
  let bytes = sound.effects || music === "original" ? scoreBytes(duration) : 0;
  if (music === "library") bytes += (await activeTrack(trackId)).asset.bytes;
  for (const id of [music === "upload" && trackId, voice.mode === "upload" && voice.id].filter(Boolean)) {
    const asset = await ownedAsset(userId,id);
    if (asset.id !== id || asset.deletedAt || asset.contentType !== "audio/mpeg") throw new AppError("INVALID_SOURCE",422);
    bytes += asset.bytes;
  }
  if (bytes > ANIMATION_MEDIA_BYTES) throw new AppError("ANIMATION_MEDIA_LIMIT",413);
}

export async function speak(channel, scene, voice, chosen, delivery, callModel, timeout) {
  if (voice?.mode === "library") {
    const provider = await libraryChannel(voice);
    const bytes = await synthesizeSpeech(provider, { text:scene.narration, voice:voice.id, signal:AbortSignal.timeout(timeout) });
    await validateNarration(bytes, scene.duration);
    return { bytes, fixedCost:provider.creditCost, tokens:{ inputTokens:0, cachedInputTokens:0, outputTokens:0 } };
  }
  const id = voice?.mode === "native" ? voice.id : chosen;
  if (id && !nativeRoster(channel).some(v => v.id === id)) throw new AppError("ANIMATION_LIBRARY_CHANGED",409);
  return nativeNarration(narrationChannel(channel, id, delivery), scene, callModel, timeout);
}
