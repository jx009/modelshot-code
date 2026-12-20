import {SEED_AUDIO_MODEL} from "../../studio/voice-plans.js";

// Amounts use millionths of a yuan. Keep sub-cent speech clips intact until
// after aggregation. Doubao packages and Beijing CosyVoice standard rates.
const speechMicros=new Map([
  ["doubao-seed-tts-3.0",147], // 29.4 CNY / 200,000 characters
  ["seed-tts-2.0",280],       // 28 CNY / 100,000 characters
  ["seed-icl-2.0",280],
  ["cosyvoice-v3.5-plus",150],
  ["cosyvoice-v3.5-flash",80],
]);
const money=n=>Number.isFinite(n) && n>=0;
const costable=event=>!["export","reuse"].includes(event.stage) &&
  (event.submittedAt || !["not_submitted","cancelled","queued","rejected"].includes(event.status));

export function videoCostCalls(events,charges,jobs) {
  const chargesByStep=new Map(charges.map(c=>[c.idempotencyKey,c]));
  const calls=[];
  for (const e of events) {
    if (!costable(e)) continue;
    // A failed try may share a step number with the later settled attempt.
    const charge=e.step!=null && e.credits!=null && chargesByStep.get(e.runId+":"+e.step);
    if (charge) chargesByStep.delete(charge.idempotencyKey);
    const tokens=charge && charge.channelName===e.provider && e.stage!=="voice" ?
      {inputTokens:charge.inputTokens,cachedInputTokens:charge.cachedInputTokens,outputTokens:charge.outputTokens}:null;
    calls.push({id:e.id,stage:e.stage,model:e.model,provider:e.provider,units:e.units,tokens,audioMs:e.audioMs,
      requestId:e.requestId,gatewayRequestId:e.gatewayRequestId,gatewayCost:e.gatewayCost,
      at:Math.floor(new Date(e.respondedAt || e.endedAt || e.createdAt).getTime()/1000),
      pending:e.status==="running",usd:e.costUsd});
  }
  // Some older versions only have settlements. They prove a call occurred,
  // but lack the model or request identity needed to price it.
  for (const charge of chargesByStep.values()) {
    calls.push({id:"charge-"+charge.idempotencyKey,stage:"unknown",provider:charge.channelName});
  }
  // One entry per linked job, not per poll or per generation attempt.
  for (const j of jobs) {
    if (j.tool==="motion-render" || ["queued","cancelled","rejected"].includes(j.status) && j.costUsd==null) continue;
    calls.push({id:j.id,stage:j.tool,model:j.model,provider:j.provider,units:j.status==="succeeded"?j.characters:null,
      job:true,requestId:j.requestId,at:Math.floor(new Date(j.updateTime).getTime()/1000),
      pending:["running","reconciling"].includes(j.status),usd:j.costUsd});
  }
  return calls;
}

const isSpeech=call=>call.stage==="voice" || call.stage==="tts";
export const needsGateway=call=>!isSpeech(call) && call.stage!=="unknown" && !call.pending && !call.gatewayCost && !money(call.usd);
export const needsConversion=call=>!call.gatewayCost && call.usd>0 &&
  !(isSpeech(call) && speechMicros.has(call.model?.trim().toLowerCase()) && call.units>0);

function price(call,billing) {
  if (call.pending) return {source:"pending"};
  if (isSpeech(call) && call.model===SEED_AUDIO_MODEL && call.audioMs>0) {
    return {source:"reference",micros:Math.round(call.audioMs*1e6/60000),perMinute:1};
  }
  const unit=isSpeech(call) && speechMicros.get(call.model?.trim().toLowerCase());
  if (unit && Number.isSafeInteger(call.units) && call.units>0) {
    return {source:"speech",micros:call.units*unit,characters:call.units,perTenThousand:unit/100};
  }
  const quote=call.gatewayCost || billing.matches?.get(call.id);
  if (quote && money(quote.quota) && quote.quotaPerUnit>0 && quote.cnyPerUsd>0) {
    const usd=quote.quota/quote.quotaPerUnit;
    return {source:quote.source,usd,rate:quote.cnyPerUsd,micros:Math.round(usd*quote.cnyPerUsd*1e6)};
  }
  if (money(call.usd)) return {source:"recorded",usd:call.usd,rate:billing.rate,
    ...(billing.rate>0 || call.usd===0?{micros:Math.round(call.usd*(billing.rate || 0)*1e6)}:{})};
  return {source:"unknown"};
}

export function videoCostReport(calls,billing={},truncated=false) {
  const rows={},groups=new Map();
  let micros=0,known=0,pending=0,legacy=0;
  for (const call of calls) {
    const cost=price(call,billing),speech=isSpeech(call);
    rows[call.id]={...cost,tokens:call.tokens};
    const key=JSON.stringify([call.provider,call.model,speech]);
    if (!groups.has(key)) groups.set(key,{model:call.model,provider:call.provider,speech,known:0,count:0,micros:0,characters:0});
    const group=groups.get(key);
    group.count++;
    if (cost.source==="pending") pending++;
    if (cost.source==="legacy") legacy++;
    if (cost.characters) group.characters+=cost.characters;
    if (Number.isSafeInteger(cost.micros)) {
      group.micros+=cost.micros;
      group.known++;
      micros+=cost.micros;
      known++;
    }
  }
  return {rows,groups:[...groups.values()],known,total:calls.length,micros:known?micros:null,
    pending,legacy,truncated,status:billing.status};
}
