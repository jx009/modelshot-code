import {beforeEach,expect,it,vi} from "vitest";
import {originalVideoInput} from "../../src/app/api/admin/video-records/original-input.js";
import {GET} from "../../src/app/api/admin/video-records/route.js";

const mock=vi.hoisted(()=>({admin:vi.fn(),read:vi.fn(),transaction:vi.fn(),empty:vi.fn(async()=>[])}));
vi.mock("@/lib/admin-auth",()=>({requireAdmin:mock.admin}));
vi.mock("@/lib/domain/identity/rate-limit",()=>({rateLimit:vi.fn()}));
vi.mock("@/lib/domain/studio/video-readiness",()=>({videoReadiness:vi.fn()}));
vi.mock("@/lib/domain/studio/video-admin",()=>({auditVideoAction:vi.fn()}));
vi.mock("@/lib/prisma",()=>({prisma:{$transaction:mock.transaction}}));
const item={id:"run2",kind:"html",project:"project",owner:"owner",version:2};
const find={findMany:mock.empty};
const db={$queryRaw:mock.read,generationAttempt:find,videoOperation:find,animationCharge:find,creditTransaction:find};
const request=path=>new Request("https://example.test/api/admin/video-records"+path);
beforeEach(()=>{
  vi.clearAllMocks();
  mock.admin.mockResolvedValue({user:{id:"admin",role:"admin"}});
  mock.transaction.mockImplementation(fn=>fn(db));
});

it("denies non-admin access before looking up inputs and keeps list responses metadata-only",async()=>{
  mock.admin.mockResolvedValueOnce({response:new Response(null,{status:403})});
  expect((await GET(request("?detail=run2"))).status).toBe(403);
  expect(mock.transaction).not.toHaveBeenCalled();
  mock.read.mockResolvedValueOnce([item]);
  const list=await GET(request(""));
  expect((await list.json()).originalInput).toBeUndefined();
  expect(mock.read).toHaveBeenCalledTimes(1);
});
it("reports only saved shots for this version and leaves copied shots pending until the redraw is saved",async()=>{
  const board={count:5,saved:[1,2,3,5],lines:4,spoken:3,whole:false,music:null};
  mock.read.mockResolvedValueOnce([
    {...item,board:{...board,onlyScene:[2,3],revised:[2],deferredVisuals:[5]}},
    {...item,id:"single",board:{...board,operation:"shot",onlyScene:1,written:false}},
    {...item,id:"redrawn",board:{...board,operation:"shot",onlyScene:1,written:true}},
    {...item,id:"none",board:{...board,saved:null}},
    {...item,id:"draft",board:null},
  ]);
  const {items}=await (await GET(request(""))).json();
  expect(items.map(row=>row.summary?.visuals)).toEqual([2,3,4,0,undefined]);
  expect(items[0].summary).toEqual({count:5,visuals:2,lines:4,spoken:3,whole:false,music:null});
  expect(JSON.stringify(items)).not.toMatch(/"board"|"saved"|"onlyScene"|"deferredVisuals"/);
  expect(mock.read).toHaveBeenCalledTimes(1);
  const query=mock.read.mock.calls[0].find(part=>part?.values?.includes?.("spec.json"));
  expect(query.values).toContain("timeline.json");
  expect(query.text).toContain("WITH ORDINALITY");
  expect(query.text).not.toContain("z.content ~");
});
it("reads the first owner-scoped draft for an admin without leaking private fields, caches or model context",async()=>{
  const raw="  请逐字保留：\n一篇文章。  ";
  const production={writing:{input:{raw,flexible:true,seconds:600,manual:["music"]},meta:{brief:"edited"}},secret:"private"};
  mock.read.mockResolvedValueOnce([item]).mockResolvedValueOnce([{manifest:JSON.stringify({production}),first:"edited"}]).mockResolvedValueOnce([]);
  const response=await GET(request("?detail=run2"));
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  const data=await response.json();
  expect(data.originalInput).toMatchObject({prompt:raw,flexible:true,seconds:600,manuscript:null});
  expect(JSON.stringify(data)).not.toMatch(/private|manual|edited/);
  const [sql,...args]=mock.read.mock.calls[1];
  expect(sql.join("")).toMatch(/r\.version=1/);
  expect(args).toEqual(["spec.json","timeline.json","project","owner"]);
});
it("handles separate fields, legacy records and unavailable input without mistaking generated content for user text",async()=>{
  const read=row=>{mock.read.mockResolvedValueOnce([row]);return originalVideoInput(db,item);};
  const input={raw:"精简",source:{name:"原稿.md",text:"第一行\n第二行"},seconds:60,flexible:false};
  expect(await read({manifest:JSON.stringify({production:{writing:{input}}})})).toMatchObject({prompt:"精简",name:"原稿.md",manuscript:input.source.text,flexible:false,seconds:60});
  expect(await read({first:"最初要求",manifest:JSON.stringify({manuscript:{original:"原稿",text:"修订"}})})).toMatchObject({origin:"history",prompt:"最初要求",manuscript:"原稿"});
  expect(await read({first:"智能创作",manifest:"invalid"})).toBeNull();
  expect(await read({first:"提炼后的要求",manifest:JSON.stringify({production:{writing:{stage:"done"}},fullScript:"成稿"})})).toBeNull();
  mock.read.mockResolvedValueOnce([{prompt:"画面要求"}]);
  expect(await originalVideoInput(db,{...item,kind:"video"})).toEqual({prompt:"画面要求",origin:"job"});
});
