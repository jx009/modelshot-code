import {createHash} from 'node:crypto';
import {AppError} from '../../http.js';
import {verifyHeldTake} from './audition-history.js';
import {alignCorrection} from '../../video/voice-correction.js';
import {DEFAULT_VOICE_SAMPLE} from '../../video/speech-selection.js';
import {reuseTempo} from '../../video/audition-plan.js';
import {revoiceFit} from '../../video/film-pacing.js';
import {millis,planSeconds} from '../../video/shot-plan.js';

// Keep the digest used by the existing audition endpoints. In particular,
// JSONB does not preserve the order of voice fields. Build this identity from
// the same validated voice input on both requests, not from a stored run.
export function auditionIdentity(userId,voice,text) {
  const digest=createHash('sha256').update(JSON.stringify([voice,text])).digest('hex');
  const id=createHash('sha256').update(JSON.stringify(['audition',userId,digest])).digest('hex').slice(0,32);
  return {digest,id};
}
// Zod emits speed immediately after id. Preserve both historical encodings
// at 1× without relaxing a quote, a fallback policy or any other voice field.
function identities(userId,voice,text) {
  if (voice.speed!==undefined && voice.speed!==1) return [auditionIdentity(userId,voice,text)];
  const plain={...voice};delete plain.speed;
  const normal=Object.fromEntries(Object.entries(plain).flatMap(pair=>pair[0]==='id'?[pair,['speed',1]]:[pair]));
  return [plain,normal].map(v=>auditionIdentity(userId,v,text));
}

// New equivalent requests always claim the same key, even across workers.
// Older paid, pending or uncertain attempts keep their original key.
export async function resolveAudition(db,userId,voice,text) {
  // Keep demo receipts distinct from old locale-only keys and literal shot text.
  const candidates=identities(userId,voice,text || {demo:DEFAULT_VOICE_SAMPLE});
  if (candidates.length===1) return candidates[0];
  const ids=candidates.map(item=>item.id);
  const rows=await db.speechAudition.findMany({where:{userId,id:{in:ids}},select:{id:true,status:true}});
  const saved=await db.asset.findMany({where:{userId,id:{in:ids},kind:'tts'},select:{id:true}});
  const find=items=>candidates.find(c=>items.some(r=>r.id===c.id));
  return find(saved) || find(rows.filter(r=>r.status!=='rejected')) || candidates[0];
}

function verifiedTiming(timing,text) {
  if (!timing || !['sentence','pause'].includes(timing.kind)) return null;
  const {marks}=timing;
  if (!Array.isArray(marks) || !marks.length || marks.length>24 || !marks.every((pair,i)=>
    Array.isArray(pair) && pair.length===2 && Number.isSafeInteger(pair[0]) && Number.isFinite(pair[1]) &&
    pair[0]>(i?marks[i-1][0]:0) && pair[1]>(i?marks[i-1][1]:0)) ||
    marks.at(-1)[0]!==Array.from(text.trim()).length || marks.at(-1)[1]!==1) return null;
  return {kind:timing.kind,marks};
}
const mismatch=()=>new AppError('ANIMATION_SAMPLE_CHANGED',409);

// A reuse is not another debit. Compare the independent original receipt to
// its own ledger entry, never to the production run's total. Zero-cost takes
// legitimately have no consume row.
export async function settledAuditions(db,userId,ids) {
  if (!ids.length) return [];
  const receipts=await db.speechAudition.findMany({where:{userId,status:'succeeded',id:{in:ids}},
    select:{id:true,digest:true,voice:true,provider:true,audioMs:true,timing:true,credits:true}});
  if (!receipts.length) return [];
  const businessKey=id=>`animation:sample:${id}`;
  const ledger=await db.creditTransaction.findMany({where:{userId,channel:'credits',businessKey:{in:receipts.map(r=>businessKey(r.id))}},
    select:{businessKey:true,amount:true,type:true}});
  return receipts.filter(r=>{
    const tx=ledger.find(t=>t.businessKey===businessKey(r.id));
    return r.credits===0?!tx:Number.isSafeInteger(r.credits) && r.credits>0 && tx?.type==='consume' && tx.amount===-r.credits;
  });
}

// Read-only shortlist. Never return storage paths, speaker configuration,
// supplied text or a sample belonging to a different account. A fragment or
// the default demonstration line does not authorize a full shot replacement.
export async function findAuditions(db,userId,voice,lines) {
  const eligible=lines.filter(s=>s.narration?.trim() && Array.from(s.narration.trim()).length<=120)
    .flatMap(s=>identities(userId,voice,s.narration.trim()).map(key=>({...key,shotId:s.shotId})));
  if (!eligible.length) return [];
  const ids=[...new Set(eligible.map(s=>s.id))];
  const receipts=await settledAuditions(db,userId,ids);
  if (!receipts.length) return [];
  const assets=await db.asset.findMany({where:{userId,id:{in:ids},kind:'tts',contentType:'audio/mpeg',status:'active',deletedAt:null},
    select:{id:true,objectKey:true,bytes:true,checksum:true}});
  return eligible.flatMap(item=>{
    const receipt=receipts.find(r=>r.id===item.id && r.digest===item.digest && r.voice===voice.id);
    const asset=assets.find(a=>a.id===item.id);
    if (!receipt || !asset?.objectKey.startsWith(`${userId}/animation/${item.digest}-`) ||
        ![voice.provider,voice.backup?.provider].includes(receipt.provider) || !Number.isSafeInteger(receipt.audioMs) || receipt.audioMs<=0) return [];
    return [{shotId:item.shotId,id:item.id,audioMs:receipt.audioMs,provider:receipt.provider,timing:receipt.timing,asset,digest:item.digest}];
  });
}
export async function auditionMatches(db,userId,voice,lines) {
  const matches=await findAuditions(db,userId,voice,lines);
  return matches.filter((m,i)=>matches.findIndex(x=>x.shotId===m.shotId)===i)
    .map(({shotId,id,audioMs})=>({shotId,id,audioMs}));
}

export async function applyAuditions(db,store,userId,voice,targets,reuse,revoicePlan) {
  if (!reuse?.length) return [];
  const selected=new Map(reuse.map(r=>[r.shotId,r]));
  if (selected.size!==reuse.length) throw mismatch();
  const requested=targets.filter(s=>selected.has(s.shotId));
  if (requested.length!==reuse.length) throw mismatch();
  const matches=await findAuditions(db,userId,voice,requested);
  const checked=new Set(),records=[];
  let total=revoicePlan?.autoDuration?planSeconds(revoicePlan.scenes):0;
  for (const shot of requested) {
    const choice=selected.get(shot.shotId);
    const match=matches.find(m=>m.shotId===shot.shotId && m.id===choice.id && m.audioMs===choice.audioMs);
    if (!match) throw mismatch();
    // Recompute from the settled receipt. Never reinterpret an already
    // confirmed speed or trust a client-supplied duration change.
    const fit=choice.tempo===1 && total>0 && revoiceFit(revoicePlan,shot,match.audioMs/1000,total);
    const tempo=fit?1:reuseTempo(match.audioMs,shot.duration);
    if (!tempo || choice.tempo!==tempo) throw mismatch();
    if (!checked.has(match.id)) {
      await verifyHeldTake({userId,digest:match.digest,receipt:match.asset},store);
      checked.add(match.id);
    }
    if (fit) {
      shot.duration=millis(shot.duration+fit.extend);
      total=millis(total+fit.delta);
    }
    Object.assign(shot,{voiceId:match.id,voiceTempo:tempo,voiceDuration:match.audioMs/1000/tempo,
      speaker:{id:voice.id,provider:match.provider,speed:voice.speed || 1},voiceReview:{status:'review',reason:'audition'}});
    delete shot.followVoice;
    if (match.timing?.pauseIssue===true) shot.voiceReview.pauseIssue=true;
    const timing=verifiedTiming(match.timing,shot.narration);
    if (timing) shot.voiceTiming=timing;
    else delete shot.voiceTiming;
    alignCorrection(shot);
    records.push({shotId:shot.shotId,assetId:match.id,provider:match.provider,audioMs:match.audioMs});
  }
  return records;
}

export async function lockAuditionAssets(tx,userId,records) {
  if (!records.length) return;
  const ids=[...new Set(records.map(r=>r.assetId))];
  // Deletion uses the same owner lock. All audio I/O occurs before locking.
  await tx.$queryRaw`SELECT id FROM "User" WHERE id=${userId} FOR UPDATE`;
  const live=await tx.asset.count({where:{id:{in:ids},userId,status:'active',deletedAt:null,kind:'tts',contentType:'audio/mpeg'}});
  if (live!==ids.length) throw mismatch();
}
export async function recordReuse(tx,runId,records,indices,voice) {
  if (!records.length) return;
  await tx.videoOperation.createMany({data:records.map((row,i)=>({runId,stage:'reuse',status:'succeeded',saved:true,
    auditionId:row.assetId,shot:indices[i],shots:[indices[i]],provider:row.provider,voice:voice.id,audioMs:row.audioMs,credits:0,endedAt:new Date()}))});
}
