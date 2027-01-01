// Answers at the same checkpoint that could not be used, including the
// original request. Each further attempt changes approach, see visualTurn.
// Old runs only recorded rejected responses and transport retries separately.
export const STALL_THRESHOLD = 5;
// Count lost submissions separately from responses rejected by the validator.
// A missing shot can get two isolated requests after three failed attempts
// involving a disconnect. Never extend the limit for speech or planning.
export const LOST_LIMIT = 3;
const VISUAL_LOST_LIMIT = STALL_THRESHOLD - 1;
export const lostAttempts = usage => usage?.lostAttempts || 0;
export function stepAttempts(usage={}) {
  return usage.stepAttempts ?? (Math.max(usage.stalled || 0,usage.visualRecovery?.turns || 0,usage.capacityRepairs || 0)
    + (usage.retryAttempts ?? usage.busyAttempts ?? 0));
}

// A dropped connection and a reply without usable pictures spend the same
// budget at the first missing picture. Voice takes have their own policy.
export const ART_PLAN_LIMIT = 3;
export function artPlanAttempts(usage) {
  return usage?.artOrder && !usage.artOrder.directed && !usage.voicePending && !["board","rebuild"].includes(usage.writingStage)
    ? lostAttempts(usage)+stepAttempts(usage) : 0;
}

// Preserve both diagnostics, but never let alternating bad drawings and
// disconnects stack two retry budgets on the same missing shot. A successful
// first context lookup is a separate operation, not a failed drawing.
export function drawingFailures(usage) {
  const recovery=usage?.visualRecovery;
  const read=recovery?.context || recovery?.afterRead;
  return lostAttempts(usage)+Math.max(0,stepAttempts(usage)-(read?1:0));
}

// Only an actual upstream 524 on the first attempt after reading an earlier
// drawing qualifies. A stream error, even one labelled 524, is not an HTTP 524.
export function rebuildAfterRead(usage,dispatch,error) {
  const read=usage?.visualRecovery, failure=error?.detail;
  return dispatch.strategy==="focus" && read?.context===true && read.turns===1 && !read.omitReference &&
    read.index===dispatch.targets?.[0] && drawingFailures(usage)===0 &&
    error.code==="ANIMATION_MODEL_FAILED" && failure?.status===524 && failure.aborted===false &&
    !failure.streamOpened && !failure.receivedEvent;
}

// A new round resets turns. The marker belongs to this shot and round only.
const earlyRebuild=usage=>usage?.visualRecovery?.earlyRebuild && usage.visualRecovery.turns>0;

export function isolatedDrawingStrategy(usage) {
  if (!lostAttempts(usage)) return null;
  const failures=drawingFailures(usage);
  if (earlyRebuild(usage)) {
    if (failures>=STALL_THRESHOLD-1) return "minimal";
    return ["rebuild","compact","restage"][failures-1];
  }
  if (failures<LOST_LIMIT) return null;
  return failures===LOST_LIMIT?"rebuild":"compact";
}

// Backoff also covers local preflight and saving an existing receipt. Neither
// should consume a model attempt or lose an already returned result.
const delays = [5000, 15000, 30000];
// Delay on the durable queue, never by sleeping in a worker. A gateway that
// stays unavailable must not monopolize a worker or cause a hot request loop.
export function recoveryDelay(attempt) {
  return delays[attempt] ?? Math.min(6*60*60*1000,60000*2**Math.min(9,attempt-delays.length));
}

export function retryLocal(usage, now=Date.now(), pageLimit=delays.length) {
  const failures = usage.retryAttempts ?? usage.busyAttempts ?? 0;
  if (!Number.isSafeInteger(failures) || failures < 0 || (!usage.background && failures>=pageLimit)) return null;
  const retry = { ...usage, stepAttempts:stepAttempts(usage), retryAttempts: failures + 1, retryAt: now + recoveryDelay(failures) };
  delete retry.capacityWait;
  delete retry.leaseLane;
  return retry;
}

export function retryUsage(usage, now=Date.now(), strategy) {
  if (artPlanAttempts(usage)+1>=ART_PLAN_LIMIT) return null;
  if ((strategy || usage.visualRecovery) && drawingFailures(usage)+1>=STALL_THRESHOLD) return null;
  const lost=lostAttempts(usage)+1;
  // A fourth lost submission can only be the penultimate drawing, including
  // when a worker's lease expired during that exact turn.
  const penultimate=strategy==="rebuild" || (strategy==="restage" && earlyRebuild(usage));
  const limit=penultimate ? VISUAL_LOST_LIMIT : LOST_LIMIT;
  if (lost>limit) return null;
  return retryLocal({...usage,lostAttempts:lost},now,limit);
}

export function clearRetries(usage) {
  const next = {...usage};
  delete next.retryAttempts;
  delete next.retryAt;
  delete next.capacityWait;
  delete next.leaseLane;
  delete next.nextLane;
  delete next.busyAttempts;
  return next;
}

export function temporaryConnectionIssue(error) {
  return ["P1001","P1002","P1008","P1017","P2024","ECONNRESET","ETIMEDOUT","EAI_AGAIN"].includes(error?.code);
}

export function transientGenerationFailure(error, speech) {
  if (speech) {
    if (error.code === "VOICE_PROVIDER_REJECTED") return error.retryable === true;
    return ["SPEECH_BUSY","SPEECH_NETWORK_ERROR"].includes(error.code);
  }
  return ["ANIMATION_MODEL_TIMEOUT","ANIMATION_MODEL_FAILED","ANIMATION_MODEL_LIMITED","EMPTY_PROVIDER_RESULT"].includes(error.code);
}

// Deep reasoning can stay silent for minutes before the first output.
export const DIRECTOR_IDLE_MS = 10 * 60 * 1000;

// Long streams can outlive many leases. Only a silent connection expires.
// Await the last renewal before settling under the latest lease token.
// 一步里除主调用以外、同时发出去的调用（一起重画的其他截图）。send(row, signal) 发出一次调用。
// 续租的心跳只能有一个，由主调用带着，所以这些调用自己不续；主调用先回来以后，由 settle() 接着续，直到它们都有了结果。
// 每个调用各有各的结果：{row, reply} 或 {row, error}，一个没成不影响别的。
export function sideCalls(rows,send,renew) {
  const control=new AbortController();
  const calls=rows.map(row=>send(row,control.signal).then(reply=>({row,reply}),error=>({row,error})));
  return {
    // 主调用没成，这一步整个重来：其他的也不用等了。
    stop:()=>control.abort(),
    async settle() {
      // 租约续不上（任务被取消或被别处接走）：结果存不进去，也不必再等。
      let renewing=renew().catch(()=>control.abort());
      const beat=setInterval(()=>{ renewing=renewing.then(()=>control.signal.aborted || renew()).catch(()=>control.abort()); },60000);
      try { return await Promise.all(calls); }
      finally {
        clearInterval(beat);
        await renewing;
      }
    },
  };
}

export function directorWatch(renew,onGatewayId) {
  const controller = new AbortController();
  const idle = setTimeout(() => controller.abort(), DIRECTOR_IDLE_MS);
  let pending, finished=false;
  const progress=()=>{ if (!finished && !controller.signal.aborted) idle.refresh(); };
  const heartbeat = setInterval(() => {
    if (pending || controller.signal.aborted) return;
    pending = renew().catch(() => controller.abort()).finally(() => { pending = null; });
  }, 60000);
  return {
    signal: controller.signal,
    progress,
    // The SDK buffers a normal JSON response before returning it. Count
    // bytes during that read too. For SSE count parsed events, not pings.
    async fetch(url, options) {
      const response=await fetch(url,options);
      // A body can disconnect after a successful, metered request.
      onGatewayId?.(response.headers.get("x-oneapi-request-id"));
      progress();
      if (!response.ok || !response.body || response.headers.get("content-type")?.includes("text/event-stream")) return response;
      return new Response(response.body.pipeThrough(new TransformStream({
        transform(chunk,stream) { progress(); stream.enqueue(chunk); },
      })),response);
    },
    async finish() {
      finished=true;
      clearInterval(heartbeat);
      clearTimeout(idle);
      await pending;
    },
  };
}
