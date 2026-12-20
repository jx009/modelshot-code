import {beforeEach,describe,expect,it,vi} from "vitest";
import {POST} from "../../src/app/api/animation/export/route.js";
import {accountRecords} from "../../src/lib/domain/billing/account-records.js";
import {recordType,recordDetail} from "../../src/lib/billing-records.js";
import {animationCharge} from "../../src/lib/studio/animation-channels.js";
import {animationEstimate,publicAnimationPricing} from "../../src/lib/video/animation-styles.js";
import {animationCreditSummary} from "../../src/lib/domain/studio/animation-credits.js";
import {productionHistory,productionTotals} from "../../src/components/animation/production-time.js";
import {cancelExport,enqueueExport,exportQuote,publishExport} from "../../src/lib/domain/studio/animation-exports.js";

vi.mock("../../src/lib/require-user.js",()=>({requireUser:async()=>({id:"owner"})}));
vi.mock("../../src/lib/creation/access.js",()=>({getCreationEnv:async()=>({}),assertCreationAccess:()=>{}}));
vi.mock("../../src/lib/domain/identity/rate-limit.js",()=>({rateLimit:async()=>{}}));
vi.mock("../../src/lib/infra/storage/s3.js",()=>({objectStorage:()=>{throw new Error("Unexpected storage");}}));
const db=vi.hoisted(()=>({}));
vi.mock("../../src/lib/prisma.js",()=>({prisma:db}));
vi.mock("../../src/lib/domain/studio/animation-render.js",()=>({rendererEnabled:()=>true}));

const cursor={sessionId:"session",runId:"run",steps:8,price:4};
const key="export-idempotency-1";
const queue=(data=cursor,request=key)=>enqueueExport("owner",data,request);
let jobs,owner,config,lot,ledger;

beforeEach(()=>{
  jobs=[];ledger=[];
  owner={id:"owner",status:"active",credits:10};
  lot={id:"batch",remaining:10,reserved:0};
  config={isEnabled:true,creditCost:4};
  Object.assign(db,{
    $queryRaw:async()=>[],
    $transaction:async fn=>{
      const snapshot=structuredClone([jobs,owner,lot,ledger]);
      try {return await fn(db);}
      catch(error) {[jobs,owner,lot,ledger]=snapshot;throw error;}
    },
    serviceHeartbeat:{findUnique:async()=>({updatedAt:new Date()})},
    studioToolConfig:{findUnique:async()=>config},
    animationRun:{findFirst:async()=>({id:"run",files:[],tokenUsage:{}})},
    videoOperation:{
      findUnique:async({where})=>jobs.find(j=>j.id===where.id),
      findFirst:async({where})=>jobs.find(j=>j.runId===where.runId &&
        (where.status.in?.includes(j.status) || (j.status===where.status && j.saved && j.expiresAt>where.expiresAt.gt))),
      count:async()=>0,
      create:async({data})=>{
        const row={...data,attempt:0,run:{sessionId:"session",version:2,userId:"owner"}};
        jobs.push(row);
        return row;
      },
      updateMany:async({where,data})=>{
        const job=jobs.find(j=>j.id===where.id && j.run.userId===where.run.userId &&
          (where.attempt==null || j.attempt===where.attempt) && (where.status===j.status || where.status.in?.includes(j.status)));
        if (job) Object.assign(job,data);
        return {count:Number(!!job)};
      },
    },
    user:{findUnique:async()=>owner,updateMany:async({data})=>{owner.credits-=data.credits.decrement;return {count:1};}},
    creditLot:{
      aggregate:async({where})=>({_sum:where.frozen?{}:lot}),
      findMany:async()=>[lot],
      update:async({data})=>{
        for (const [k,v] of Object.entries(data)) lot[k]+=(v.increment || 0)-(v.decrement || 0);
      },
    },
    creditTransaction:{create:async({data})=>ledger.push(data)},
  });
});
const publish=job=>db.$transaction(tx=>publishExport(tx,job,12345,"hash"));
async function claim(){
  await queue();
  return {...Object.assign(jobs[0],{status:"running",attempt:1})};
}

describe("MP4 quote, queue and delivery",()=>{
  it("does not allow the old synchronous POST to bypass the queue or price confirmation",async()=>{
    const send=body=>POST(new Request("https://example.test/api/animation/export",{
      method:"POST",headers:{"content-type":"application/json","Idempotency-Key":key},body:JSON.stringify(body)
    }));
    expect((await send(cursor)).status).toBe(400);
    expect((await send({...cursor,queue:true,price:undefined})).status).toBe(400);
    expect((await send({...cursor,queue:true,price:0})).status).toBe(409);
    expect(jobs).toHaveLength(0);
    expect((await send({...cursor,queue:true})).status).toBe(202);
    expect(jobs[0]).toMatchObject({billingRate:4,credits:0});
  });
  it("requires the current quote, rejects a forged free price or disabled export",async()=>{
    await expect(queue({...cursor,price:0})).rejects.toMatchObject({code:"ANIMATION_EXPORT_PRICE_CHANGED"});
    await expect(queue({...cursor,price:undefined})).rejects.toMatchObject({code:"ANIMATION_EXPORT_PRICE_CHANGED"});
    config.isEnabled=false;
    await expect(queue()).rejects.toMatchObject({code:"ANIMATION_EXPORT_DISABLED"});
    expect(jobs).toHaveLength(0);
    config=null;
    expect(await exportQuote()).toEqual({price:1,enabled:true});
  });
  it("deduplicates keys and different tabs before any charge",async()=>{
    const first=await queue();
    expect(first.credits).toBe(0);
    expect((await queue()).id).toBe(first.id);
    expect((await queue(cursor,key+"2")).id).toBe(first.id);
    expect(jobs).toHaveLength(1);
    expect(ledger).toEqual([]);
    await expect(queue({...cursor,runId:"other"})).rejects.toMatchObject({code:"IDEMPOTENCY_CONFLICT"});
  });
  it("pins a quote and bills the winning attempt only, including a lost acknowledgement",async()=>{
    const job=await claim();
    config.creditCost=99;
    expect(await publish({...job,attempt:0})).toBe(0);
    expect(await publish(job)).toBe(1);
    expect(await publish(job)).toBe(0);
    expect((await queue(cursor,key+"2")).status).toBe("succeeded");
    expect(jobs).toHaveLength(1);
    expect(ledger).toEqual([expect.objectContaining({amount:-4,userId:"owner",businessKey:"animation:mp4:"+job.id})]);
    expect(owner.credits).toBe(6);
    expect(lot).toMatchObject({remaining:6,reserved:0});
    jobs[0].expiresAt=new Date(0);
    await expect(queue(cursor,key+"3")).rejects.toMatchObject({code:"ANIMATION_EXPORT_PRICE_CHANGED"});
  });
  it("accounts for holds before rendering and rolls back if the balance changes before publication",async()=>{
    lot.reserved=7;
    await expect(queue()).rejects.toMatchObject({code:"INSUFFICIENT_CREDITS"});
    lot.reserved=0;
    const job=await claim();
    owner.credits=lot.remaining=1;
    await expect(publish(job)).rejects.toMatchObject({code:"INSUFFICIENT_CREDITS"});
    expect(jobs[0]).toMatchObject({status:"running",credits:0});
    expect(ledger).toEqual([]);
    expect(lot.reserved).toBe(0);
  });
  it.each(["failed","cancelled"])("never charges a %s job",async status=>{
    const job=await claim();
    if (status==="cancelled") await cancelExport(owner.id,job.id);
    else jobs[0].status=status;
    expect(await publish(job)).toBe(0);
    expect(ledger).toEqual([]);
    expect(owner.credits).toBe(10);
  });
  it("labels the entry in the account ledger without exposing the private key",async()=>{
    const {transactions}=await accountRecords("owner",{tab:"usage"},{$queryRaw:async()=>[
      {type:"consume",amount:-4,businessKey:"animation:mp4:opaque-id"}
    ]});
    expect(recordType(transactions[0],"zh")).toBe("视频制作");
    expect(recordDetail(transactions[0],"zh")).toContain("导出 MP4");
    expect(transactions[0]).not.toHaveProperty("businessKey");
  });
  it("supports an explicit zero price",async()=>{
    config.creditCost=0;
    await queue({...cursor,price:0});
    jobs[0].status="running";
    expect(await publish(jobs[0])).toBe(1);
    expect(ledger).toEqual([]);
  });
});

describe("video production credit history",()=>{
  it("converts USD to CNY and credits with the multiplier before rounding once per settled call",()=>{
    const rates={inputTokensPer1M:8,cachedInputTokensPer1M:4,outputTokensPer1M:40};
    const usage={inputTokens:10000,cachedInputTokens:10000,outputTokens:1000};
    expect(animationCharge(rates,usage)).toBe(12);
    expect(animationCharge({...rates,multiplier:0.1},usage)).toBe(2);
    expect(animationCharge({...rates,multiplier:0.1,cnyPerUsd:6.25},usage)).toBe(1);
    expect(animationCharge({...rates,multiplier:0},usage)).toBe(0);
    expect(animationCharge({...rates,cnyPerUsd:7.2,multiplier:1.5},usage)).toBe(18);
    expect(animationCharge(rates,{...usage,outputTokens:22000})).toBe(70);
    expect(animationCharge(rates,{...usage,outputTokens:22001})).toBe(71);
    expect(animationCharge({...rates,outputTokensPer1M:0.7,multiplier:0.1},{inputTokens:0,cachedInputTokens:0,outputTokens:10000000})).toBe(49);
    expect(animationCharge(rates,{inputTokens:0,cachedInputTokens:0,outputTokens:0})).toBe(0);
  });

  it("quotes the same credits in the public catalog and the server estimate",()=>{
    const channel={animationPricing:{inputTokensPer1M:8,cachedInputTokensPer1M:4,outputTokensPer1M:40,multiplier:0.1},animationMaxOutputTokens:4000};
    const pricing=publicAnimationPricing(channel);
    expect(pricing).toEqual({inputTokensPer1M:56,cachedInputTokensPer1M:28,outputTokensPer1M:280,estimatePerCall:[1,2]});
    expect(animationEstimate(channel,3)).toEqual([4,14]);
    expect(animationEstimate({...channel,animationPricing:pricing},3)).toEqual(animationEstimate(channel,3));
    const free={...channel,animationPricing:{...channel.animationPricing,multiplier:0}};
    expect(animationEstimate(free,3)).toEqual([0,0]);
  });

  it("recognizes old steps, reversals, auditions and linked media without renaming other tasks",async()=>{
    const rows=[
      {type:"consume",amount:-1,businessKey:"animation:old-run:4"},
      {type:"refund",amount:1,businessKey:"refund:animation:old-run:4"},
      {type:"consume",amount:-2,businessKey:"animation:sample:private-id"},
      {type:"consume",amount:-5,tryOnId:"speech"},
      {type:"consume",amount:-7,tryOnId:"photo"},
      {type:"consume",amount:-1,businessKey:"other:1"},
    ];
    const {transactions}=await accountRecords("owner",{tab:"usage"},{
      $queryRaw:async()=>rows,
      tryOn:{findMany:async()=>[{id:"speech",snapshot:{tool:"tts",animationRunId:"old-run"}},{id:"photo",snapshot:{}}]},
    });
    expect(transactions.map(row=>recordType(row,"zh"))).toEqual(["视频制作","视频制作 · 退款","视频制作","视频制作","生图","历史任务"]);
    expect(transactions.map(row=>row.amount)).toEqual([-1,1,-2,-5,-7,-1]);
    expect(recordDetail(transactions[2],"zh")).toContain("音色试听");
    expect(recordDetail(transactions[3],"zh")).toContain("单独配音");
    expect(recordType(transactions[1],"en")).toBe("Video production · Refund");
    expect(JSON.stringify(transactions)).not.toMatch(/businessKey|tryOnId|old-run|private-id/);
  });

  it("paginates usage history after grouping and shows separate voice batches for the same project",async()=>{
    const rows=Array.from({length:29},(_,i)=>({id:"entry-"+i,type:"grant",channel:"credits",amount:2n}));
    const batch={type:"consume",channel:"credits",amount:-8n,paidSteps:8,voiceOnly:true,projectName:"  TCP   三次握手  "};
    rows.push({...batch,id:"latest",businessKey:"animation:private-run:7",version:4},
      {...batch,id:"prior",businessKey:"animation:other-run:7",version:3},
      {type:"refund",amount:1n,channel:"credits",businessKey:"refund:animation:other-run:3",id:"return"});
    const ledger={$queryRaw:vi.fn(async(sql,user,take,skip,owner)=>{
      expect([user,owner]).toEqual(["owner","owner"]);
      expect(sql.join("?")).toMatch(/sum\(amount\)[\s\S]+GROUP BY "runId"[\s\S]+LIMIT \? OFFSET \?/i);
      return rows.slice(skip,skip+take);
    })};
    const page=number=>accountRecords("owner",{tab:"usage",page:number},ledger);
    const first=await page(1),second=await page(2);
    expect(first.transactions).toHaveLength(30);
    expect(first.pagination.usage.hasMore).toBe(true);
    expect(second.pagination.usage.hasMore).toBe(false);
    const history=[first.transactions.at(-1),...second.transactions];
    expect(history.map(row=>row.amount)).toEqual([-8,-8,1]);
    expect(history[0].production).toEqual({version:4,title:"TCP 三次握手",steps:8,voiceOnly:true});
    expect(history.map(row=>recordDetail(row,"zh"))).toEqual(["V4 · 配音 8 次","V3 · 配音 8 次","制作步骤 · 积分已退回"]);
    expect(JSON.stringify(history)).not.toMatch(/businessKey|private-run|other-run|tryOnId|tokenUsage/);
  });

  it("reconciles versions, refunds, out-of-order steps, linked media and a single export",async()=>{
    db.animationRun.findMany=vi.fn().mockResolvedValue([
      {version:1,eventSequence:2,charges:[
        {idempotencyKey:"first:1",creditsCharged:2,refundedAt:new Date()},
        {idempotencyKey:"first:0",creditsCharged:3},
      ]},
      {version:2,eventSequence:0,charges:[]},
      {version:3,eventSequence:2,charges:[
        {idempotencyKey:"latest:0",creditsCharged:1},
        {idempotencyKey:"latest:1",creditsCharged:4,refundedAt:new Date()},
      ]},
    ]);
    db.$queryRaw=async()=>[{version:1,tool:"tts",credits:2},{version:3,tool:"animation-mp4",credits:4}];
    const result=await animationCreditSummary("owner","project",3);
    expect(db.animationRun.findMany.mock.calls[0][0].where).toEqual({sessionId:"project",userId:"owner",session:{userId:"owner"}});
    expect(result).toEqual({version:3,versionSteps:2,versionGross:5,steps:[3,0,1,0],versionCredits:5,projectCredits:10});
    expect(JSON.stringify(result)).not.toMatch(/idempotencyKey|first|latest|costUsd|provider/);
    const run={version:3,steps:2,status:"completed",usage:{credits:1,pendingCost:9}};
    expect(productionTotals(run,result)).toEqual({versionCredits:5,projectCredits:10});
    expect(productionTotals({...run,version:4},result)).toBeNull();
    const event=(id,tools)=>({id,role:"assistant",tools});
    const chat=[event("template"),{role:"user"},event("a",["write_scene"]),event("b",["complete"]),
      {role:"user"},event("c",["library_voice"]),event("d",["write_scene"])];
    const logs=productionHistory(chat,run,result).groups.filter(item=>item.events);
    expect(logs.map(log=>log.credits)).toEqual([3,1]);
    const live={...run,steps:3,status:"running",usage:{credits:7,pendingCost:9}};
    expect(productionTotals(live,result)).toEqual({versionCredits:7,projectCredits:12});
    const updated=productionHistory([...chat,{...event("e",["write_scene"]),stepCredits:2}],live,result);
    expect(updated.groups.at(-1).credits).toBe(3);
    expect(productionHistory(chat,run,{...result,steps:[3,0,null,0]}).groups.at(-1).credits).toBeNull();
    expect(productionHistory(chat.slice(-1),run,result).groups.at(-1).credits).toBeNull();
    await expect(animationCreditSummary("owner","project",4)).rejects.toMatchObject({code:"ANIMATION_RUN_NOT_FOUND"});
  });
});
