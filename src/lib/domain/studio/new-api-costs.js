import {readBytes} from "../../http.js";
import {needsConversion,needsGateway} from "./video-costs.js";

// Only the admin reconciliation endpoint imports this module. Never use a
// model URL, client input, or a redirect as the destination for admin auth.
const windowSeconds=12;
const pageSize=100;
const maxPages=6;
const positive=n=>Number.isFinite(n) && n>0;
const validId=id=>typeof id==="string" && /^[a-zA-Z0-9_.:-]{1,160}$/.test(id);

async function readGateway(url,headers,signal,fetcher) {
  const response=await fetcher(url,{headers,signal,redirect:"error",cache:"no-store"});
  if (!response.ok) throw new Error("billing unavailable");
  const body=JSON.parse((await readBytes(response,2*1024*1024)).toString("utf8"));
  if (!body?.success || !body.data) throw new Error("invalid billing response");
  return body.data;
}

function logEntry(log,tokenName) {
  if (log?.type!==2 || !Number.isSafeInteger(log.quota) || log.quota<0 ||
      !Number.isSafeInteger(log.created_at) || !Number.isSafeInteger(log.id) ||
      (tokenName && log.token_name!==tokenName)) return null;
  let other;
  try { other=typeof log.other==="string"?JSON.parse(log.other):log.other; } catch { /* Older logs may omit metadata. */ }
  const id=log.request_id || other?.admin_info?.request_id;
  return {id:log.id,request:validId(id)?id:null,quota:log.quota,at:log.created_at,
    model:log.model_name,input:log.prompt_tokens,output:log.completion_tokens};
}

// Correlate by relay identity first. A legacy match is only an estimate:
// require a dedicated token name, a complete window and a one-to-one match
// on model, time and BOTH token counts. Never assign one log to two calls.
function matchLogs(calls,logs,allowLegacy,units,rate) {
  const matches=new Map(),reserved=new Set(),requests=new Map();
  const quote=(row,source)=>({source,quota:row.quota,quotaPerUnit:units,cnyPerUsd:rate});
  for (const call of calls) {
    const id=call.gatewayRequestId || call.requestId;
    if (id) requests.set(id,(requests.get(id) || 0)+1);
  }
  for (const call of calls) {
    const id=call.gatewayRequestId || call.requestId;
    if (!id) continue;
    const rows=logs.filter(row=>row.request===id);
    for (const row of rows) reserved.add(row.id);
    if (rows.length===1 && requests.get(id)===1) matches.set(call.id,quote(rows[0],"gateway"));
  }
  if (!allowLegacy) return matches;
  const candidates=new Map(),counts=new Map();
  for (const call of calls) {
    if (call.gatewayRequestId || matches.has(call.id) || !call.tokens || !call.model) continue;
    const rows=logs.filter(row=>!reserved.has(row.id) && row.model===call.model &&
      Math.abs(row.at-call.at)<=windowSeconds && row.input===call.tokens.inputTokens+call.tokens.cachedInputTokens &&
      row.output===call.tokens.outputTokens);
    for (const row of rows) counts.set(row.id,(counts.get(row.id) || 0)+1);
    if (rows.length===1) candidates.set(call.id,rows[0]);
  }
  for (const [id,row] of candidates) if (counts.get(row.id)===1) matches.set(id,quote(row,"legacy"));
  return matches;
}

function windowsFor(calls) {
  const windows=[];
  for (const {at} of [...calls].sort((a,b)=>a.at-b.at)) {
    const last=windows.at(-1);
    if (!last || at-last.end>180 || at-last.start>1200) windows.push({start:at-windowSeconds,end:at+windowSeconds});
    else last.end=at+windowSeconds;
  }
  return windows;
}

export async function lookupNewApiCosts(calls,env=process.env,fetcher=fetch) {
  const override=Number(env.NEW_API_BILLING_CNY_PER_USD);
  const result={matches:new Map(),rate:positive(override)?override:null,status:"disabled"};
  const missing=calls.filter(needsGateway);
  if (!missing.length && (result.rate || !calls.some(needsConversion))) return {...result,status:"ready"};
  const used=new Set(calls.filter(c=>!needsGateway(c)).map(c=>c.gatewayRequestId || c.requestId).filter(Boolean));
  const origin=env.NEW_API_BILLING_URL?.trim(), user=env.NEW_API_BILLING_USER_ID?.trim();
  const token=env.NEW_API_BILLING_ACCESS_TOKEN?.trim(),tokenName=env.NEW_API_BILLING_TOKEN_NAME?.trim();
  if (!origin || !token || !/^[1-9]\d*$/.test(user || "")) return result;
  try {
    const base=new URL(origin);
    if (base.username || base.password || base.search || base.hash || base.pathname!=="/" ||
        !(base.protocol==="https:" || (base.protocol==="http:" && ["localhost","127.0.0.1","[::1]"].includes(base.hostname)))) return result;
    const signal=AbortSignal.timeout(5000);
    const config=await readGateway(new URL("/api/status",base),{},signal,fetcher);
    const units=Number(config.quota_per_unit);
    result.rate ??= positive(Number(config.usd_exchange_rate))?Number(config.usd_exchange_rate):null;
    if (!positive(units) || !result.rate) return {...result,status:"invalidRate"};
    const eligible=missing.filter(c=>Number.isSafeInteger(c.at) && c.at>0 &&
      (c.gatewayRequestId || c.requestId || (tokenName && c.tokens)));
    const logs=new Map();
    let pages=0,complete=true;
    const headers={Authorization:"Bearer "+token,"New-Api-User":user};
    for (const {start,end} of windowsFor(eligible)) {
      const url=new URL("/api/log/",base);
      url.search=new URLSearchParams({type:"2",start_timestamp:String(start),end_timestamp:String(end),
        page_size:String(pageSize),...(tokenName?{token_name:tokenName}:{})}).toString();
      const seen=new Set();
      let total;
      for (let page=1;;page++) {
        if (++pages>maxPages) {complete=false;break;}
        url.searchParams.set("p",String(page));
        const data=await readGateway(url,headers,signal,fetcher);
        if (!Array.isArray(data.items) || data.items.length>pageSize || !Number.isSafeInteger(data.total) || data.total<0) throw new Error("invalid log page");
        // A page can move when a new request arrives during reconciliation.
        // Incomplete results cannot establish a unique legacy match.
        total ??= data.total;
        if (data.total!==total || data.items.length!==Math.min(pageSize,total-seen.size)) complete=false;
        for (const item of data.items) {
          if (!Number.isSafeInteger(item?.id) || seen.has(item.id)) complete=false;
          seen.add(item?.id);
          const row=logEntry(item,tokenName);
          if (row && !used.has(row.request) && row.at>=start && row.at<=end) logs.set(row.id,row);
        }
        if (!complete || seen.size>=total) break;
      }
      if (!complete) break;
    }
    result.matches=matchLogs(eligible,[...logs.values()],complete && !!tokenName,units,result.rate);
    result.status=!complete?"limited":!tokenName && missing.some(c=>c.tokens && !c.gatewayRequestId && !result.matches.has(c.id))?"legacyToken":"ready";
  } catch {
    // No upstream error text, headers, credentials, or raw rows leave this function.
    result.status="unavailable";
  }
  return result;
}
