import {afterEach,expect,it,vi} from "vitest";
import {lookupNewApiCosts} from "../../src/lib/domain/studio/new-api-costs.js";
import {videoCostCalls,videoCostReport} from "../../src/lib/domain/studio/video-costs.js";
import {POST} from "../../src/app/api/admin/video-records/costs/route.js";

const db=vi.hoisted(()=>({$transaction:vi.fn(),$executeRaw:vi.fn()}));
const auth=vi.hoisted(()=>({requireAdmin:vi.fn(),auditLog:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:db}));
vi.mock("@/lib/admin-auth",()=>auth);
vi.mock("@/lib/domain/identity/rate-limit",()=>({rateLimit:vi.fn()}));
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});

const env={NEW_API_BILLING_URL:"https://billing.example.test",NEW_API_BILLING_USER_ID:"8",
  NEW_API_BILLING_ACCESS_TOKEN:"mock-admin-access",NEW_API_BILLING_TOKEN_NAME:"film"};
const at=1777000000;
const event={id:"first",stage:"script",runId:"run",provider:"director",model:"llm",step:0,
  status:"succeeded",credits:1,respondedAt:new Date(at*1000),requestId:"resp_A",gatewayRequestId:"relay_A"};
const charge={channelName:"director",idempotencyKey:"run:0",inputTokens:100,cachedInputTokens:10,outputTokens:20};
const call=videoCostCalls([event],[charge],[])[0];
const old={...call,gatewayRequestId:null};
const row={type:2,id:700,token_name:"film",model_name:"llm",prompt_tokens:110,completion_tokens:20,quota:2500,
  created_at:at,other:JSON.stringify({admin_info:{request_id:"relay_A"},private:"should-not-leak"})};
const mockGateway=(rows,config={quota_per_unit:500000,usd_exchange_rate:7})=>vi.fn(async url=>{
  const page=Number(url.searchParams.get("p"));
  const data=url.pathname==="/api/status"?config:{total:rows.length,items:rows.slice((page-1)*100,page*100)};
  return Response.json({success:true,data});
});

it("matches the New API relay header in admin_info, regardless of the completion ID and token transformation",async()=>{
  const fetcher=mockGateway([{...row,prompt_tokens:1234}]);
  const result=await lookupNewApiCosts([call],env,fetcher);
  expect(result.matches.get("first")).toEqual({source:"gateway",quota:2500,quotaPerUnit:500000,cnyPerUsd:7});
  const [url,init]=fetcher.mock.calls[1];
  expect(url.pathname).toBe("/api/log/");
  expect(url.searchParams.get("token_name")).toBe("film");
  expect(url.searchParams.get("type")).toBe("2");
  expect(url.href).not.toContain(env.NEW_API_BILLING_ACCESS_TOKEN);
  expect(fetcher.mock.calls[0][1].headers).toEqual({});
  expect(init).toMatchObject({redirect:"error",cache:"no-store",headers:{"New-Api-User":"8",Authorization:"Bearer mock-admin-access"}});
  expect(videoCostReport([call],result)).toMatchObject({micros:35000,known:1,legacy:0});
});

it("keeps zero charges and respects a configured CNY conversion with the gateway's own quota unit",async()=>{
  const result=await lookupNewApiCosts([call],{...env,NEW_API_BILLING_CNY_PER_USD:"5.8"},
    mockGateway([{...row,quota:0}],{quota_per_unit:1000000,usd_exchange_rate:7}));
  expect(result.matches.get(call.id)).toMatchObject({quota:0,cnyPerUsd:5.8,quotaPerUnit:1000000});
  expect(videoCostReport([call],result)).toMatchObject({micros:0,known:1});
});

it("only estimates a legacy charge when channel, model, time, input including cache and output agree",async()=>{
  const logs=[row,{...row,id:701,token_name:"another"},{...row,id:702,model_name:"different"},
    {...row,id:703,created_at:at+50},{...row,id:704,prompt_tokens:100},{...row,id:705,completion_tokens:21}];
  const report=videoCostReport([old],await lookupNewApiCosts([old],env,mockGateway(logs)));
  expect(report).toMatchObject({micros:35000,legacy:1,rows:{first:{source:"legacy"}}});
  const unscoped=await lookupNewApiCosts([old],{...env,NEW_API_BILLING_TOKEN_NAME:""},mockGateway([row]));
  expect(unscoped.matches.size).toBe(0);
  expect(unscoped.status).toBe("legacyToken");
});

it("rejects ambiguous receipts, duplicated identities and a mismatched relay ID",async()=>{
  expect((await lookupNewApiCosts([old],env,mockGateway([row,{...row,id:701}]))).matches.size).toBe(0);
  expect((await lookupNewApiCosts([old,{...old,id:"second"}],env,mockGateway([row]))).matches.size).toBe(0);
  expect((await lookupNewApiCosts([call,{...call,id:"second"}],env,mockGateway([row]))).matches.size).toBe(0);
  expect((await lookupNewApiCosts([{...call,gatewayRequestId:"relay_B"}],env,mockGateway([row]))).matches.size).toBe(0);
  const result=await lookupNewApiCosts([call,{...old,id:"second"}],env,mockGateway([row]));
  expect([...result.matches.keys()]).toEqual(["first"]);
});

it("does not reuse an already pinned log for another legacy call",async()=>{
  const saved={...call,gatewayCost:{source:"gateway",quota:2500,quotaPerUnit:500000,cnyPerUsd:7}};
  const calls=[saved,{...old,id:"second"}];
  const result=await lookupNewApiCosts(calls,env,mockGateway([row]));
  expect(result.matches.size).toBe(0);
  expect(videoCostReport(calls,result)).toMatchObject({known:1,total:2,micros:35000});
});

it("handles multiple pages and limits log requests without guessing from an incomplete window",async()=>{
  const others=Array.from({length:650},(_,i)=>({...row,id:i,other:"{}",model_name:"another"}));
  const full=await lookupNewApiCosts([call],env,mockGateway([...others.slice(0,100),row]));
  expect(full.matches.get(call.id).source).toBe("gateway");
  const fetcher=mockGateway([row,...others]);
  const limited=await lookupNewApiCosts([old],env,fetcher);
  expect(limited.status).toBe("limited");
  expect(limited.matches.size).toBe(0);
  expect(fetcher).toHaveBeenCalledTimes(7);
});

it("does not estimate from a short final page or a page that repeats earlier entries",async()=>{
  const fetcher=async url=>url.pathname==="/api/status"?mockGateway([])(url):
    Response.json({success:true,data:{total:2,items:[row]}});
  const short=await lookupNewApiCosts([old],env,fetcher);
  expect(short.status).toBe("limited");
  expect(short.matches.size).toBe(0);
  const others=Array.from({length:99},(_,id)=>({...row,id,model_name:"another"}));
  const moved=await lookupNewApiCosts([old],env,mockGateway([row,...others,others[0]]));
  expect(moved.status).toBe("limited");
  expect(moved.matches.size).toBe(0);
});

it("does not send credentials to a URL path, insecure host or missing configuration",async()=>{
  const fetcher=vi.fn();
  for (const url of ["","https://example.test/v1","http://example.test","https://user@example.test"]) {
    const result=await lookupNewApiCosts([call],{...env,NEW_API_BILLING_URL:url},fetcher);
    expect(result.status).toBe("disabled");
  }
  expect(fetcher).not.toHaveBeenCalled();
});

it("preserves partial totals on timeout, and does not treat a missing price as zero",async()=>{
  const result=await lookupNewApiCosts([call],env,vi.fn().mockRejectedValue(new Error("private failure")));
  expect(result.status).toBe("unavailable");
  expect(JSON.stringify(result)).not.toContain("private");
  expect(videoCostReport([call],result)).toMatchObject({micros:null,known:0,total:1});
  expect(videoCostReport([call,{...call,id:"voice",stage:"voice",model:"doubao-seed-tts-3.0",units:66}],result))
    .toMatchObject({micros:9702,known:1,total:2});
});

it("sums the base speech packages by Unicode characters, with no per-clip cent rounding",()=>{
  const v={stage:"voice",model:"doubao-seed-tts-3.0",units:66,usd:100,provider:"voice"};
  const calls=[{...v,id:"voice3"},{...v,id:"voice2",model:"seed-tts-2.0",units:100000},
    {...v,id:"icl",model:"seed-icl-2.0",units:1},{...v,id:"extra",stage:"tts",units:200000}];
  const report=videoCostReport(calls);
  expect(report.rows.voice3.micros).toBe(9702);
  expect(report.rows.voice2.micros).toBe(28000000);
  expect(report.rows.icl.micros).toBe(280);
  expect(report.rows.extra.micros).toBe(29400000);
  expect(report.micros).toBe(57409982);
  expect(report.groups[0]).toMatchObject({count:2,characters:200066});
});

it("separates refunded user credits, unsubmitted attempts, reuse, local export and in-progress operations",()=>{
  const events=[event,{...event,id:"retry",status:"failed",credits:null},{...event,id:"busy",status:"running",step:1},
    {...event,id:"no",status:"not_submitted"},{...event,id:"export",stage:"export"},{...event,id:"reuse",stage:"reuse"}];
  const calls=videoCostCalls(events,[{...charge,refundedAt:new Date()}],[
    {id:"local",tool:"motion-render"},{id:"tts",status:"succeeded",tool:"tts",model:"seed-tts-2.0",characters:66}]);
  const report=videoCostReport(calls);
  expect(report).toMatchObject({total:4,pending:1,known:1,micros:18480});
  expect(report.rows.first.tokens.outputTokens).toBe(20);
  expect(report.rows.retry.tokens).toBeNull();
});

it("keeps unlinked historical settlements and failed speech without a receipt out of the known subtotal",()=>{
  const calls=videoCostCalls([],[charge],[{id:"failed",tool:"tts",status:"failed",model:"seed-tts-2.0",characters:80}]);
  expect(videoCostReport(calls)).toMatchObject({micros:null,total:2,known:0});
});

const request=body=>new Request("https://app.example.test/api/admin/video-records/costs",{method:"POST",
  headers:{"content-type":"application/json"},body:JSON.stringify(body)});
it("rejects non-admin requests and client-supplied billing parameters before any log lookup",async()=>{
  auth.requireAdmin.mockResolvedValueOnce({response:new Response(null,{status:403})}).mockResolvedValueOnce({user:{id:"admin"}});
  expect((await POST(request({id:"run"}))).status).toBe(403);
  expect((await POST(request({id:"run",url:"https://other.example.test"}))).status).toBe(400);
  expect(db.$transaction).not.toHaveBeenCalled();
});

it("pins only verified quotes once, reuses them offline and never returns raw logs or credentials",async()=>{
  for (const [key,value] of Object.entries({...env,NEW_API_BILLING_CNY_PER_USD:""})) vi.stubEnv(key,value);
  const fetcher=mockGateway([row]);
  vi.stubGlobal("fetch",fetcher);
  auth.requireAdmin.mockResolvedValue({user:{id:"admin"}});
  const events=[event];
  db.$transaction.mockImplementation(fn=>fn({animationRun:{findUnique:async()=>({userId:"user"})},
    videoOperation:{findMany:async()=>events},animationCharge:{findMany:async()=>[charge]},$queryRaw:async()=>[]}));
  db.$executeRaw.mockResolvedValue(1);
  const read=async()=>await (await POST(request({id:"run"}))).json();
  const report=await read();
  expect(report.micros).toBe(35000);
  expect(JSON.stringify(report)).not.toMatch(/should-not-leak|mock-admin-access|relay_A/);
  expect(auth.auditLog).toHaveBeenCalledWith("admin","VIDEO_GATEWAY_COST","user",{runId:"run",count:1});
  const [{quote}]=JSON.parse(db.$executeRaw.mock.calls[0][1]);
  events[0]={...event,gatewayCost:quote,costUsd:0.005};
  expect((await read()).micros).toBe(35000);
  expect(fetcher).toHaveBeenCalledTimes(2);
  events[0]={...event,gatewayRequestId:null};
  expect((await read()).legacy).toBe(1);
  expect(db.$executeRaw).toHaveBeenCalledTimes(1);
});
