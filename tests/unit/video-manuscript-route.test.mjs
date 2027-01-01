import {beforeEach,expect,it,vi} from "vitest";
import {GET,POST} from "../../src/app/api/animation/manuscript/route.js";
import {AppError} from "../../src/lib/http.js";

const mock=vi.hoisted(()=>({vision:vi.fn(),call:vi.fn(),access:vi.fn(),limit:vi.fn(),config:vi.fn()}));
vi.mock("@/lib/require-user",()=>({requireUser:async()=>({id:"author"})}));
vi.mock("@/lib/creation/access",()=>({getCreationEnv:async()=>({}),assertCreationAccess:mock.access}));
vi.mock("@/lib/domain/identity/rate-limit",()=>({rateLimit:mock.limit}));
vi.mock("@/lib/domain/studio/providers",()=>({studioConfig:mock.config,vision:mock.vision}));
vi.mock("@/lib/domain/studio/language",()=>({languageCall:mock.call}));
const key="request-0000000001";
const body={text:"开始。保留原句。继续。",method:"rewrite",cost:2,consent:true,locks:[[3,8]]};
const send=(patch={},signal)=>POST(new Request("https://example.test/api/animation/manuscript",{
  method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":key},body:JSON.stringify({...body,...patch}),signal
}));
beforeEach(()=>{
  vi.resetAllMocks();
  mock.config.mockResolvedValue({chatModel:"mock",visionApiKey:"mock",plannerCreditCost:2});
  mock.call.mockImplementation(async (_id,_purpose,_input,_key,config,invoke)=>({...await invoke(),languageCost:config.plannerCreditCost}));
});

it("quotes without generating, uses the same price and joins the original locked words on the server",async()=>{
  const price=await GET();
  expect(await price.json()).toEqual({cost:2});
  expect(price.headers.get("cache-control")).toContain("no-store");
  expect(mock.call).not.toHaveBeenCalled();
  mock.vision.mockResolvedValue(JSON.stringify({edits:["现在开始。","接着讲。"]}));
  const response=await send();
  expect(await response.json()).toEqual({text:"现在开始。保留原句。接着讲。",locks:[[5,10]],languageCost:2});
  expect(mock.access).toHaveBeenCalledWith({},{kind:"animation",runs:true});
  expect(mock.call.mock.calls[0].slice(0,4)).toEqual(["author","manuscript-edit",body,key]);
  const request=mock.vision.mock.calls[0][1];
  expect(JSON.parse(request.messages[0].text)).toEqual({gaps:["开始。","继续。"],locked:["保留原句。"]});
  expect(request.instruction).toMatch(/Polish/);
});

it("uses the whole manuscript and permits condensation in summary mode",async()=>{
  const text="讲解内容。".repeat(1350);
  mock.vision.mockResolvedValue(JSON.stringify({edits:["总结。"]}));
  const response=await send({method:"summary",text,locks:[]});
  expect((await response.json()).text).toBe("总结。");
  const request=mock.vision.mock.calls[0][1];
  expect(request.messageLimit).toBeGreaterThanOrEqual(request.messages[0].text.length);
  expect(request.instruction).toMatch(/summary/);
});

it.each([{cost:1},{consent:false},{locks:[[0,12]]},{locks:[[0,body.text.length]]},{locks:[[1,5],[3,9]]},{locks:[[0,1]],text:"🌱开头"},
  {text:"字".repeat(7001)},{screens:[{}]}])("refuses invalid edits or changed prices before charging (case %#)",async patch=>{
  const result=await send(patch);
  expect(result.status).toBe(patch.cost===1?409:400);
  expect(mock.call).not.toHaveBeenCalled();
  expect(mock.vision).not.toHaveBeenCalled();
});

it.each(["plain text",'{"edits":["缺字段"]}','{"edits":["", "删掉了第一段"]}',JSON.stringify({edits:["字".repeat(7001),"好"]})])("fails on malformed or truncated edits (case %#)",async answer=>{
  mock.vision.mockResolvedValue(answer);
  const response=await send();
  expect(response.status).toBe(502);
  expect((await response.json()).code).toBe("INVALID_MANUSCRIPT_EDIT");
});

it("enforces creation access for both operations",async()=>{
  mock.access.mockImplementation(()=>{throw new AppError("FORBIDDEN",403);});
  expect((await GET()).status).toBe(403);
  expect((await send()).status).toBe(403);
  expect(mock.call).not.toHaveBeenCalled();
});

it("discards a model result that arrives after cancellation",async()=>{
  const controller=new AbortController();
  mock.vision.mockImplementation(async (_,options)=>{
    controller.abort();
    expect(options.signal.aborted).toBe(true);
    return JSON.stringify({edits:["开头。","结束。"]});
  });
  const result=await send({},controller.signal);
  expect((await result.json()).code).toBe("REQUEST_CANCELLED");
});
