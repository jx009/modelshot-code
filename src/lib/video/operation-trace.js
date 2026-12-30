// A project version, an operation, a provider submission and a debit are
// different units. Interleave their timestamps without adding the charges twice.
export function videoTrace({events=[],attempts=[],transactions=[],jobs=[],charges=[]}) {
  const rows=[];
  function add(at,kind,id,detail) {
    if (at && Number.isFinite(Date.parse(at))) rows.push({at,kind,id,...detail});
  }
  for (const e of events) {
    const meta={stage:e.stage,provider:e.provider,step:e.step,shots:e.shots?.length?e.shots:e.shot?[e.shot]:[]};
    if (e.agentTrace?.strategy==="illustrations") {
      meta.firstPicture=e.agentTrace.firstPicture;
      meta.lastPicture=e.agentTrace.lastPicture;
    }
    if (e.submittedAt) add(e.submittedAt,'dispatch',e.id,meta);
    if (e.respondedAt) add(e.respondedAt,'response',e.id,{...meta,request:e.requestId});
    add(e.endedAt || e.createdAt,'operation',e.id,{...meta,status:e.status,request:e.requestId,error:e.errorCode});
  }
  for (const job of jobs) {
    const meta={stage:job.tool,provider:job.provider,request:job.requestId};
    add(job.createTime,'job',job.id,meta);
    if (job.reservedAt) add(job.reservedAt,'reserve',job.id,{stage:job.tool,amount:job.holdAmount,channel:job.holdChannel});
    if (['succeeded','cancelled','failed'].includes(job.status)) add(job.updateTime,'outcome',job.id,{...meta,status:job.status,error:job.errorCode});
  }
  for (const a of attempts) {
    const meta={provider:a.provider,parent:a.tryOnId};
    add(a.startedAt,'attempt',a.id,{...meta,attempt:a.fence});
    if (a.endedAt) add(a.endedAt,'outcome',a.id,{...meta,request:a.requestId,status:a.state,error:a.errorCode});
  }
  for (const c of charges) add(c.createdAt,'settlement',c.id,{provider:c.channelName,parent:c.idempotencyKey});
  for (const t of transactions) add(t.createdAt,'ledger',t.id,{status:t.type,amount:t.amount,channel:t.channel,parent:t.sourceTransactionId || t.tryOnId});
  return rows.sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
}

export function dispatchLabel(record) {
  // A missing timestamp on a historical call is not proof of non-submission.
  if (record.kind==='video' || !record.dispatched && (record.calls || record.untimed)) return null;
  return `${record.dispatched}${record.untimed?'+':''}`;
}

// Use only timestamped, submitted generation operations. Exports and
// zero-cost asset reuse can happen long after a film was finished.
export function productionStats(events) {
  const calls=events.filter(e=>["script","research","voice","visual","review"].includes(e.stage) &&
    Number.isFinite(Date.parse(e.submittedAt))).sort((a,b)=>Date.parse(a.submittedAt)-Date.parse(b.submittedAt));
  if (!calls.length) return null;
  let end=0,gap=null,saved=0,retries=0,checks=0;
  for (const entry of calls) {
    const start=Date.parse(entry.submittedAt);
    if (end && start-end>(gap?.ms || 0)) gap={from:end,to:start,ms:start-end};
    const finish=Date.parse(entry.endedAt || entry.respondedAt);
    end=finish>=start?Math.max(end,finish):0;
    if (entry.stage==="visual" && entry.saved) saved++;
    if (entry.agentTrace?.retry) retries++;
    if (entry.agentTrace?.issue) checks++;
  }
  return {requests:calls.length,visual:calls.filter(e=>e.stage==="visual").length,saved,gap,
    retries,checks,recorded:calls.filter(e=>e.agentTrace).length};
}
