import {beforeEach,expect,it,vi} from "vitest";
import {auditVideoAction} from "../../src/lib/domain/studio/video-admin.js";
import {AppError} from "../../src/lib/http.js";

const mock=vi.hoisted(()=>({audited:vi.fn(),recover:vi.fn(),log:vi.fn(),find:vi.fn()}));
vi.mock("../../src/lib/prisma.js",()=>({prisma:{adminAuditLog:{create:mock.log}}}));
vi.mock("../../src/lib/domain/identity/admin-operation.js",()=>({auditedOperation:mock.audited}));
vi.mock("../../src/lib/domain/billing/ledger.js",()=>({lockUser:vi.fn()}));
vi.mock("../../src/lib/domain/studio/animation-exports.js",()=>({queueEnabled:vi.fn()}));
vi.mock("../../src/lib/domain/studio/animation-agent.js",()=>({recoverForOwner:mock.recover}));

const input={action:"resume",id:"run",runId:"run",reason:"ticket 42",confirm:true};
const row=(extra={})=>({userId:"owner",version:3,status:"paused",errorCode:"INSUFFICIENT_CREDITS",session:{currentVersion:3},...extra});
const order=[];
beforeEach(()=>{
  vi.clearAllMocks();
  order.length=0;
  mock.find.mockResolvedValue(row());
  mock.log.mockResolvedValue({});
  // Stand in for the audit transaction: run the check, then "commit".
  mock.audited.mockImplementation(async(admin,key,action,body,mutate)=>{
    const result=await mutate({animationRun:{findUnique:mock.find}});
    order.push(["audit",action,result.audit]);
    return {ok:true};
  });
  mock.recover.mockImplementation(async id=>{order.push(["recover",id]);return {userId:"owner",version:3,did:["resume"]};});
});

it("records who restarted which film before the owner's controls run",async()=>{
  expect(await auditVideoAction("root","key-1234567890123456",input)).toEqual({ok:true,version:3,did:["resume"]});
  expect(mock.audited.mock.calls[0].slice(0,4)).toEqual(["root","key-1234567890123456","RESUME_VIDEO_RUN",input]);
  expect(mock.audited.mock.calls[0][6]).toBe("root");
  expect(order).toEqual([
    ["audit","RESUME_VIDEO_RUN",{runId:"run",userId:"owner",version:3,status:"paused",errorCode:"INSUFFICIENT_CREDITS"}],
    ["recover","run"],
  ]);
  expect(mock.log).not.toHaveBeenCalled();
});

it("does not restart the film again when the same request is replayed",async()=>{
  mock.audited.mockResolvedValueOnce({ok:true,replayed:true});
  expect(await auditVideoAction("root","key-1234567890123456",input)).toEqual({ok:true,replayed:true});
  expect(mock.recover).not.toHaveBeenCalled();
});

it("refuses an old version, a missing film and live work without logging or touching it",async()=>{
  for (const [found,code] of [[row({version:2}),"ANIMATION_REVISION_STALE"],[null,"ANIMATION_RUN_NOT_FOUND"],
    [row({status:"running"}),"ANIMATION_RUN_BUSY"],[row({status:"completed"}),"ANIMATION_RUN_BUSY"]]) {
    mock.find.mockResolvedValueOnce(found);
    await expect(auditVideoAction("root","key-1234567890123456",input)).rejects.toMatchObject({code});
  }
  expect(order).toEqual([]);
  expect(mock.recover).not.toHaveBeenCalled();
  expect(mock.log).not.toHaveBeenCalled();
});

it("notes why a recorded restart did not go through and reports the reason",async()=>{
  mock.recover.mockRejectedValueOnce(new AppError("INSUFFICIENT_CREDITS",402));
  await expect(auditVideoAction("root","key-1234567890123456",input)).rejects.toMatchObject({code:"INSUFFICIENT_CREDITS"});
  expect(mock.log).toHaveBeenCalledWith({data:{adminId:"root",action:"RESUME_VIDEO_RUN_REFUSED",
    businessKey:"operation:root:key-1234567890123456:refused",detail:JSON.stringify({runId:"run",code:"INSUFFICIENT_CREDITS"})}});
});
