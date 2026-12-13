import {selectedSpeech} from "../../studio/doubao-speech.js";
import {createHash} from "node:crypto";
import {eligibleSpeech} from "./speech-capacity.js";
import {prisma} from "../../prisma.js";
import {AppError,readBytes} from "../../http.js";
import {objectStorage} from "../../infra/storage/s3.js";
import {currentProofs,speechPublished,visibleVoices} from "./speech-proof.js";

// Read only the bounded, platform-owned proof object. Older approvals lack
// a digest; preserve their original visibility but report that distinction.
export async function readSpeechProof(proof,store=objectStorage(),timeout=5000) {
  const missing=()=>new AppError("ANIMATION_MEDIA_MISSING",404);
  if (!/^[a-f0-9-]{36}$/.test(proof?.id || "") || !Number.isSafeInteger(proof.bytes) || proof.bytes<4 || proof.bytes>8388608) throw missing();
  const stream=await store.stream(`speech-samples/${proof.id}.mp3`,undefined,AbortSignal.timeout(timeout)).catch(()=>null);
  if (!stream) throw missing();
  const bytes=await readBytes(new Response(stream),proof.bytes).catch(()=>null);
  if (bytes?.length!==proof.bytes || proof.sha256 && createHash("sha256").update(bytes).digest("hex")!==proof.sha256) throw missing();
  return bytes;
}

// Only platform-owned verification sentences are exposed. Never accept an
// arbitrary object key, user audio asset or upstream URL from a preview URL.
export async function speechPreview(request,admin=false,userId) {
  const query=new URL(request.url).searchParams;
  const name=query.get("provider"),id=query.get("sample");
  const missing=()=>new AppError("ANIMATION_MEDIA_MISSING",404);
  if (!name || name.length>128 || !/^[a-f0-9-]{36}$/.test(id||"")) throw missing();
  const row=await prisma.modelProvider.findFirst({where:{name,...(!admin?{isActive:true}:{})}});
  if (!row) throw missing();
  const config=JSON.parse(row.config||"{}");
  if (config.studioCapability!=="voice" || (!admin && (!selectedSpeech(config) || !speechPublished(row.kind,config) || !eligibleSpeech(name,config.voiceOptions,userId)))) throw missing();
  if (!admin && (await prisma.studioToolConfig.findUnique({where:{toolId:"tts"}}))?.isEnabled===false) throw missing();
  const proof=currentProofs(row.kind,config).find(p=>p.id===id);
  if (!proof || (!admin && (!proof.approved || !visibleVoices(config.voiceOptions).some(v=>v.id===proof.voice)))) throw missing();
  const bytes=await readSpeechProof(proof);
  return new Response(bytes,{headers:{"Content-Type":"audio/mpeg","Cache-Control":"private,no-store","Content-Length":String(bytes.length)}});
}
