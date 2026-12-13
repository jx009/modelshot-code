import {createHash} from "node:crypto";

// Server-created records only. A label, price or default change does not alter
// speech. A new key, endpoint, model, language, version or speaker invalidates it.
export function speechFingerprint(kind,cfg,voice) {
  const o=cfg.voiceOptions || {};
  return createHash("sha256").update(JSON.stringify([kind,cfg.apiKeyEnc,cfg.model,cfg.baseURL,
    o.protocol||"compatible",o.appId||"",o.language||"",o.version||"",!!o.speed,voice])).digest("hex");
}
export function currentProofs(kind,cfg) {
  return (cfg.speechProofs || []).filter(p=>cfg.voiceOptions?.voices?.some(v=>v.id===p.voice) && p.fingerprint===speechFingerprint(kind,cfg,p.voice));
}
export function visibleVoices(options) {
  return (options?.voices || []).filter(voice=>!voice.hidden);
}
export function defaultSpeakers(options) {
  const visible=visibleVoices(options);
  const primary=options?.defaultVoice || visible[0]?.id;
  return [...new Set([primary,options?.englishVoice].filter(Boolean))];
}
export function validSpeechDefaults(options) {
  const visible=visibleVoices(options);
  return visible.length>0 && defaultSpeakers(options).every(id=>visible.some(v=>v.id===id));
}
export function speechPublished(kind,cfg) {
  const proofs=currentProofs(kind,cfg);
  const visible=visibleVoices(cfg.voiceOptions);
  return validSpeechDefaults(cfg.voiceOptions) && visible.every(v=>proofs.some(p=>p.voice===v.id && p.approved));
}
export function proofUrl(name,proof,admin=false) {
  const params=new URLSearchParams({provider:name,sample:proof.id});
  return `${admin ? "/api/admin/providers/speech" : "/api/animation/voices"}?${params}`;
}

// Fixed-price Studio tools use the same proof identity as the animation
// library. A queued job cannot be fulfilled by a later model or voice roster
// merely because the provider's public name and price are unchanged.
export function studioVoiceRevision(row,cfg) {
  if (!cfg.voiceOptions) return undefined;
  const entries=visibleVoices(cfg.voiceOptions).map(v=>[v.id,speechFingerprint(row.kind,cfg,v.id)]);
  return createHash('sha256').update(JSON.stringify([row.name,row.updatedAt,row.creditCost,entries,cfg.voiceOptions.textLimit || 400,
    cfg.voiceOptions.region,cfg.voiceOptions.dataScope,cfg.voiceOptions.identity])).digest('hex');
}
