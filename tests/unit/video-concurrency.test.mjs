import { beforeEach, expect, it, vi } from "vitest";
import { GET, PATCH } from "../../src/app/api/admin/video-concurrency/route.js";
import {
  videoLimits, videoLane, videoCapacity, claimVideoStep,
} from "../../src/lib/domain/studio/animation-capacity.js";
import { DEFAULT_VIDEO_LIMITS, effectiveVideoLimit } from "../../src/lib/video/concurrency.js";

const { auth, db } = vi.hoisted(() => ({ auth:vi.fn(), db:{} }));
vi.mock("@/lib/prisma", () => ({ prisma:db }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin:auth }));

const config = {total:6,script:2,visual:1,voice:4,perUser:3};
const actor = {id:"admin",role:"root",status:"active"};
const patch = (body,key="change-scheduler-0001") => PATCH(new Request("http://localhost/api/admin/video-concurrency",{
  method:"PATCH",headers:{"content-type":"application/json","idempotency-key":key},
  body:JSON.stringify({reason:"调整制作容量",...body}),
}));

let leases, records;
beforeEach(()=>{
  leases=[];
  records=new Map();
  const audits=new Map();
  auth.mockResolvedValue({user:actor});
  Object.assign(db,{
    $transaction:vi.fn(async fn=>fn(db)),
    $queryRaw:vi.fn(async parts=>parts.join("").includes("leaseLane")?leases:[]),
    user:{findUnique:vi.fn(async({where})=>where.id===actor.id?actor:where.id==="u"?{id:"u"}:null)},
    systemConfig:{
      findMany:vi.fn(async({where})=>where.key.in.filter(k=>records.has(k)).map(key=>({key,value:records.get(key)}))),
      upsert:vi.fn(async({create})=>records.set(create.key,create.value)),
      deleteMany:vi.fn(async({where})=>records.delete(where.key)),
    },
    adminAuditLog:{
      create:vi.fn(async({data})=>audits.set(data.businessKey,data)),
      findUnique:vi.fn(async({where})=>audits.get(where.businessKey)),
    },
    animationRun:{updateMany:vi.fn(async({where,data})=>{
      leases.push({id:where.id,userId:where.userId,lane:data.tokenUsage.leaseLane});
      return {count:1};
    })},
  });
});

it("returns only aggregate occupancy, with three slots per lane and per account",async()=>{
  leases=[{id:"private",userId:"private",lane:"voice"}];
  auth.mockResolvedValueOnce({user:{role:"admin"}});
  const response=await GET(new Request("http://localhost/api/admin/video-concurrency"));
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(await response.json()).toEqual({active:{total:1,script:0,visual:0,voice:1},canManage:false,
    config:{total:3,script:3,visual:3,voice:3,perUser:3}});
});

it("guards limits in the route and rechecks root privileges in the write transaction",async()=>{
  auth.mockResolvedValueOnce({response:new Response(null,{status:403})});
  expect((await patch({config})).status).toBe(403);
  expect(auth).toHaveBeenCalledWith(expect.anything(),"root");
  db.user.findUnique.mockResolvedValueOnce({...actor,role:"admin"});
  expect((await patch({config})).status).toBe(403);
  expect((await patch({id:"gone",videoConcurrency:1})).status).toBe(404);
  expect(db.systemConfig.upsert).not.toHaveBeenCalled();
  expect(db.adminAuditLog.create).not.toHaveBeenCalled();
});

it("rejects fractional, non-numeric, out of range and mixed requests before any writes",async()=>{
  for (const body of [
    {config:{...config,total:0}}, {config:{...config,total:33}}, {config:{...config,total:undefined}},
    {config:{...config,visual:0}}, {config:{...config,script:1.2}}, {config:{...config,perUser:33}},
    {config:{...config,voice:"5"}}, {config,reason:" "}, {config,id:"u",videoConcurrency:3}, {id:"u",videoConcurrency:-1},
  ]) expect((await patch(body)).status).toBe(400);
  expect(db.$transaction).not.toHaveBeenCalled();
});

it("audits and deduplicates global edits and supports clearing just one user override",async()=>{
  expect((await patch({config})).ok).toBe(true);
  expect(await (await patch({config})).json()).toMatchObject({replayed:true});
  expect((await patch({config:{...config,visual:3}})).status).toBe(409);
  expect(db.systemConfig.upsert).toHaveBeenCalledTimes(1);
  const event=db.adminAuditLog.create.mock.calls[0][0].data;
  expect(JSON.parse(event.detail)).toMatchObject({before:DEFAULT_VIDEO_LIMITS,after:config});
  expect((await patch({id:"u",videoConcurrency:6},"change-scheduler-0002")).ok).toBe(true);
  expect(await videoLimits(db,["u","v"])).toEqual({config,overrides:new Map([["u",6]])});
  expect((await patch({id:"u",videoConcurrency:null},"change-scheduler-0003")).ok).toBe(true);
  expect(await videoLimits(db,["u"])).toEqual({config,overrides:new Map()});
  expect(JSON.parse(db.adminAuditLog.create.mock.calls.at(-1)[0].data.detail)).toMatchObject({userId:"u",before:6,after:null});
});

it("rechecks global, user and cursor limits on every claim, blocking stale and duplicate candidates",async()=>{
  await patch({config});
  const claim=(id,userId,lane)=>claimVideoStep(db,userId,{id,version:4,tokenUsage:{background:true}},lane,
    {id,eventSequence:2,updatedAt:new Date(1),status:"running",lockedUntil:null},new Date(100));
  expect(await claim("a","u","visual")).toBe("claimed");
  expect(await claim("a","u","visual")).toBe("waiting");
  expect(await claim("b","v","visual")).toBe("waiting");
  expect(await claim("c","u","voice")).toBe("claimed");
  expect(await claim("d","u","script")).toBe("claimed");
  expect(await claim("e","u","voice")).toBe("waiting");
  await patch({id:"u",videoConcurrency:4},"change-scheduler-0004");
  expect(await claim("e","u","voice")).toBe("claimed");
  expect(db.animationRun.updateMany).toHaveBeenCalledTimes(4);
  expect(db.animationRun.updateMany.mock.calls[0][0]).toMatchObject({
    where:{id:"a",eventSequence:2,userId:"u",lockedUntil:null,session:{currentVersion:4}},
    data:{tokenUsage:{leaseLane:"visual",background:true}},
  });
  expect(db.$queryRaw.mock.calls.some(([parts])=>parts.join("").includes("pg_advisory_xact_lock"))).toBe(true);
  const sql=db.$queryRaw.mock.calls.at(-1)[0].join("");
  expect(sql).toContain("'paused'");
  expect(sql).toContain('"lockedUntil" >');
  leases.length=0;
  expect(await claim("b","v","visual")).toBe("claimed");
});

it("keeps the default global ceiling at three even with free lanes and a high account override",()=>{
  const pool=videoCapacity(DEFAULT_VIDEO_LIMITS,[]);
  expect(effectiveVideoLimit(DEFAULT_VIDEO_LIMITS)).toBe(3);
  expect(effectiveVideoLimit({...config,total:32})).toBe(7);
  for (const lane of ["script","voice","visual"]) expect(pool.take({id:lane,userId:lane,lane})).toBe(true);
  expect(pool.full()).toBe(true);
  expect(pool.take({id:"next",userId:"another",lane:"voice"},32)).toBe(false);
});

it("accounts for paused, legacy and duplicate leases until they are released",()=>{
  const existing={id:"visual",userId:"x",lane:"visual"};
  const pool=videoCapacity({...DEFAULT_VIDEO_LIMITS,total:5},[existing,existing,{id:"old",userId:"z",lane:null}]);
  expect(pool.take({id:"v",userId:"u",lane:"visual"})).toBe(true);
  expect(pool.take({id:"w",userId:"u",lane:"visual"})).toBe(false);
  expect(pool.take({id:"s",userId:"u",lane:"script"})).toBe(true);
});

it("classifies voice, writing, review, edits and the first drawing independently",()=>{
  for (const writingStage of ["plan","write","review","board"]) expect(videoLane({writingStage,written:true})).toBe("script");
  expect(videoLane({copyRequest:{},boardApproved:true})).toBe("script");
  expect(videoLane({researchPending:true},"svg")).toBe("script");
  expect(videoLane({voicePending:true,writingStage:"done"})).toBe("voice");
  expect(videoLane({written:false,boardApproved:true})).toBe("visual");
  expect(videoLane({written:false,reusedShots:[]})).toBe("script");
  expect(videoLane({written:false,writingStage:"done"})).toBe("visual");
  expect(videoLane({reviewPending:true})).toBe("visual");
  expect(videoLane({operation:"productionEdit"})).toBe("visual");
  expect(videoLane({},"svg")).toBe("visual");
});
