import {createHash} from 'node:crypto';
import {AppError} from '../../http.js';
import {prisma} from '../../prisma.js';
import {DEFAULT_VIDEO_CONCURRENCY} from '../../video/concurrency.js';

// Stable account buckets, not random per request. Anonymous or system callers
// cannot resolve a restricted channel through a second, non-animation route.
export function eligibleSpeech(provider,options,userId) {
  const percentage=options?.rollout ?? 100;
  if (percentage===100) return true;
  if (!userId || !Number.isInteger(percentage) || percentage<1 || percentage>100) return false;
  return createHash('sha256').update(JSON.stringify(['speech',provider,userId])).digest().readUInt32BE(0)%100<percentage;
}

export function compatibleBackup(primary,backup,voiceId) {
  if (!primary || !backup || primary.name===backup.name || primary.creditCost!==backup.creditCost || primary.model!==backup.model) return false;
  const a=primary.voiceOptions,b=backup.voiceOptions;
  return !!a?.identity && a.identity===b?.identity && !!a.version && a.version===b.version &&
    !!a.region && a.region===b.region && !!a.dataScope && a.dataScope===b.dataScope &&
    a.meter?.unit===b.meter?.unit && a.meter?.rate===b.meter?.rate && a.language===b.language && a.protocol===b.protocol && !!a.speed===!!b.speed &&
    a.voices.some(v=>!v.hidden && v.id===voiceId) && b.voices.some(v=>!v.hidden && v.id===voiceId);
}

export function quotaDecision(options,usage,active,count) {
  if (active>=(options.concurrency ?? DEFAULT_VIDEO_CONCURRENCY)) return 'SPEECH_BUSY';
  if (options.dailyCharacters && (usage?.characters || 0)+count>options.dailyCharacters) return 'SPEECH_QUOTA';
  if (options.dailyRequests && (usage?.requests || 0)+1>options.dailyRequests) return 'SPEECH_QUOTA';
  return null;
}

// Lock only admission, never network I/O. An uncertain upstream outcome still
// consumes the daily guardrail. It does not imply a user credit charge.
export async function withSpeechSlot(channel,text,task,db=prisma,beforeSubmit) {
  const provider=channel.name,opts=channel.voiceOptions;
  if (!provider) throw new AppError('VOICE_NOT_CONFIGURED',503);
  const count=Array.from(text.trim()).length;
  if (!count || count>(opts.textLimit || 400)) throw new AppError('SPEECH_TEXT_LIMIT',422);
  const lease=await db.$transaction(async tx=>{
    const lock=`speech:${provider}`;
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${lock},0))::text`;
    const now=new Date(),day=now.toISOString().slice(0,10);
    await tx.speechLease.deleteMany({where:{provider,expiresAt:{lte:now}}});
    const active=await tx.speechLease.count({where:{provider}});
    const where={provider_day:{provider,day}};
    const usage=await tx.speechCapacity.findUnique({where});
    const code=quotaDecision(opts,usage,active,count);
    if (code) throw new AppError(code,429);
    await tx.speechCapacity.upsert({where,create:{provider,day,characters:count,requests:1},update:{characters:{increment:count},requests:{increment:1}}});
    const slot=await tx.speechLease.create({data:{provider,expiresAt:new Date(now.getTime()+180000)},select:{id:true}});
    return {...slot,day};
  });
  let submitted=false;
  const where={id:lease.id,provider};
  try {
    await beforeSubmit?.();
    submitted=true;
    return await task();
  } finally {
    if (submitted) await db.speechLease.deleteMany({where}).catch(()=>{});
    else await db.$transaction(async tx=>{
      // Only the caller that still owns the lease may roll back a definite
      // non-submission. Always decrement the original UTC accounting day.
      const removed=await tx.speechLease.deleteMany({where});
      if (removed.count===1) await tx.speechCapacity.update({where:{provider_day:{provider,day:lease.day}},
        data:{requests:{decrement:1},characters:{decrement:count}}});
    }).catch(()=>{});
  }
}

// Read-only preflight, not a quota reservation. Simulate the order in which
// the actual worker would request clips. A backup can only cover a line that
// the primary would reject locally. Runtime admission still takes the DB lock.
export function planSpeechCapacity(lines,primary,used,backup,backupUsed) {
  const state={...used},spare={...backupUsed};
  const admit=(opts,usage,n)=>{
    if (quotaDecision(opts,usage,0,n)) return false;
    usage.characters=(usage.characters || 0)+n;usage.requests=(usage.requests || 0)+1;
    return true;
  };
  for (const scene of lines) {
    const n=Array.from(scene.narration?.trim() || '').length;
    if (!n) continue;
    if (n>(primary.textLimit || 400)) return 'SPEECH_TEXT_LIMIT';
    if (admit(primary,state,n)) continue;
    if (!backup || n>(backup.textLimit || 400) || !admit(backup,spare,n)) return 'SPEECH_QUOTA';
  }
  return null;
}

export function supplierCost(options,text,seconds) {
  if (!Number.isFinite(options?.supplierUSD) || options.supplierUSD<0) return null;
  const quantity=options.supplierUnit==='minute'?seconds/60:options.supplierUnit==='thousandCharacters'?Array.from(text.trim()).length/1000:1;
  return Number.isFinite(quantity) && quantity>=0?quantity*options.supplierUSD:null;
}
