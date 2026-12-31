import {expect,it} from "vitest";
import {recoveryStep} from "../../src/lib/domain/studio/owner-recovery.js";

const quote={model:"motion",terms:"current"};
const paused=(usage={},extra={})=>({status:"paused",eventSequence:5,lockedUntil:null,pendingEdit:null,errorCode:null,tokenUsage:{terms:"current",...usage},...extra});
const refusal=(run,shots=[])=>{try {recoveryStep(run,quote,shots);} catch (error) {return error.code;}};

it("continues a paused film with the quote it already accepted",()=>{
  expect(recoveryStep(paused({},{errorCode:"ANIMATION_NO_PROGRESS"}),quote,[])).toEqual({action:"resume",data:{terms:"current"},done:true});
  expect(recoveryStep(paused({},{errorCode:"INSUFFICIENT_CREDITS"}),quote,[])).toMatchObject({action:"resume",done:true});
});

it("accepts the current quote first when the channel was repriced",()=>{
  const step=recoveryStep(paused({terms:"old"},{errorCode:"ANIMATION_TERMS_CHANGED"}),quote,[]);
  expect(step).toEqual({action:"director",data:quote});
  expect(step.done).toBeUndefined();
});

it("settles a step that was answered but never paid before continuing",()=>{
  expect(recoveryStep(paused({pendingSettlement:{cost:3},terms:"old"}),quote,[])).toEqual({action:"settle",data:{}});
});

it("draws every missing shot for a finished partial fill and for a failed film",()=>{
  const fill={action:"fillShots",data:{...quote,shotIds:["s10","s11"]},done:true};
  expect(recoveryStep(paused({awaitingShots:true,operation:"fillShots"}),quote,["s10","s11"])).toEqual(fill);
  expect(recoveryStep({...paused(),status:"failed",errorCode:"ANIMATION_AGENT_REPORTED"},quote,["s10","s11"])).toEqual(fill);
  expect(refusal(paused({awaitingShots:true}))).toBe("ANIMATION_REVISION_STALE");
  expect(refusal({...paused(),status:"failed"})).toBe("ANIMATION_REVISION_STALE");
});

it("keeps a voice-only pass on its own director without a new quote",()=>{
  expect(recoveryStep(paused({operation:"revoice",terms:"old"}),quote,[])).toEqual({action:"resume",data:{},done:true});
});

it("retires a dead lease before anything else",()=>{
  expect(recoveryStep(paused({pendingSettlement:{cost:1}},{lockedUntil:new Date(1)}),quote,[])).toEqual({action:"resume",data:{}});
});

it("leaves the owner's own choices and live work alone",()=>{
  expect(refusal(paused({timing:{shot:2}}))).toBe("ANIMATION_VOICE_LONG");
  expect(refusal(paused({},{pendingEdit:{nonce:"n"}}))).toBe("ANIMATION_EDIT_PENDING");
  expect(refusal(paused({operation:"productionEdit"},{eventSequence:0}))).toBe("ANIMATION_EDIT_PENDING");
  expect(refusal(paused({},{lockedUntil:new Date(Date.now()+60000)}))).toBe("ANIMATION_RUN_BUSY");
  for (const status of ["running","waiting_input","completed","cancelled","superseded","candidate"]) {
    expect(refusal({...paused(),status})).toBe("ANIMATION_RUN_BUSY");
  }
});
