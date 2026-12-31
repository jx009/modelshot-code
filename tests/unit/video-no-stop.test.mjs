import {describe,expect,it,vi} from "vitest";
import {approvedRecording,voiceStillOffered} from "../../src/lib/domain/studio/animation-sound.js";
import {autoResume,settledRecovery,systemStop} from "../../src/lib/domain/studio/auto-recovery.js";
import {reuseDrawings} from "../../src/lib/domain/studio/animation-cast.js";
import {checkScene} from "../../src/lib/domain/studio/animation-checks.js";
import {DRAWING_CHECKS,tidyTracks} from "../../src/lib/domain/studio/animation-visual-turn.js";
import {drawingProgram} from "../../src/lib/domain/studio/style-renderer.js";
import {resultTrace} from "../../src/lib/domain/studio/animation-agent-trace.js";
import {speechWarnings} from "../../src/lib/video/clip-sources.js";
import {animationMessage} from "../../src/components/animation/messages.js";

vi.mock("../../src/lib/prisma.js",()=>({prisma:{}}));
vi.mock("../../src/lib/infra/storage/s3.js",()=>({objectStorage:vi.fn()}));

const canvas=body=>`<svg viewBox="0 0 100 100">${body}</svg>`;
const move=(target,start=0,duration=1,extra={})=>({target,start,duration,from:{x:0},to:{x:10},...extra});
const shot=(body,tracks,css="")=>({html:canvas(body),css,tracks});
const problem=run=>{try {run();} catch (error) {return error.message;} return "";};

describe("a stop that is the platform's own is picked up again without the author",()=>{
  it("tells the platform's stops from the ones that wait for a person",()=>{
    for (const code of ["ANIMATION_MODEL_FAILED","ANIMATION_NO_PROGRESS","ANIMATION_RETRIES_EXHAUSTED","ANIMATION_INTERRUPTED","ANIMATION_MODEL_TIMEOUT",
      "ILLUSTRATION_FAILED","SPEECH_NETWORK_ERROR","ANIMATION_VOICE_MISSING","EMPTY_PROVIDER_RESULT",
      // Nothing the author does changes any of these either.
      "VOICE_PROVIDER_REJECTED","ANIMATION_VOICE_REJECTED","SPEECH_QUOTA","VOICE_NOT_CONFIGURED","VOICE_RESULT_TOO_LARGE"]) expect(systemStop(code)).toBe(true);
    // Money, a manual pause and a choice only the author can make still wait.
    for (const code of ["INSUFFICIENT_CREDITS","ANIMATION_VOICE_LONG","ANIMATION_LIBRARY_CHANGED","ILLUSTRATION_PRICE",null,undefined]) {
      expect(systemStop(code)).toBe(false);
      expect(autoResume({stalled:5},code)).toBeNull();
    }
  });
  it("starts the step again with a fresh budget, in the background, after a delay that grows",()=>{
    const now=1_000_000;
    let usage={stalled:5,stepAttempts:5,lostAttempts:3,rejections:2,retryAttempts:3,background:false};
    const delays=[];
    for (let round=1;round<=6;round++) {
      usage=autoResume({...usage,stalled:5,stepAttempts:5},"ANIMATION_NO_PROGRESS",now);
      expect(usage).toMatchObject({stalled:0,stepAttempts:0,lostAttempts:0,rejections:0,background:true,
        autoResume:{count:round,code:"ANIMATION_NO_PROGRESS",at:now}});
      expect(usage).not.toHaveProperty("retryAttempts");
      delays.push(usage.retryAt-now);
    }
    expect(delays.slice(0,3)).toEqual([5000,15000,30000]);
    expect(delays.every((delay,i)=>!i || delay>=delays[i-1])).toBe(true);
    expect(delays.at(-1)).toBeLessThanOrEqual(6*60*60*1000);
  });
  it("does not move a copy suggestion to the background, and forgets the streak once a result is saved",()=>{
    expect(autoResume({copyRequest:true,background:false},"ANIMATION_MODEL_FAILED").background).toBe(false);
    const resumed=autoResume({},"ANIMATION_MODEL_FAILED");
    expect(settledRecovery(resumed,false).autoResume).toMatchObject({count:1});
    expect(settledRecovery(resumed,true).autoResume).toBeUndefined();
  });
  it("redraws without the large reference after lost requests, and tries a failed picture again",()=>{
    const drawing=autoResume({visualRecovery:{index:3,turns:5,afterRead:true}},"ANIMATION_RETRIES_EXHAUSTED");
    expect(drawing.visualRecovery).toMatchObject({index:3,turns:0,afterRead:false,omitReference:true});
    const pictures=autoResume({artOrder:{failed:["s2"],attempts:{s2:1},spent:3}},"ILLUSTRATION_FAILED");
    expect(pictures.artOrder).toEqual({attempts:{s2:2},spent:3});
  });
  it("says in the message that the system goes on by itself",()=>{
    for (const code of ["ANIMATION_MODEL_FAILED","ANIMATION_NO_PROGRESS","ANIMATION_RETRIES_EXHAUSTED","ANIMATION_INTERRUPTED","ANIMATION_MODEL_TIMEOUT"]) {
      expect(animationMessage(code,true)).toMatch(/自动/);
      expect(animationMessage(code,true)).not.toMatch(/可以重试|手动继续|请稍后继续/);
      expect(animationMessage(code,false)).toMatch(/automatically|tried again/);
    }
  });
});

describe("a drawing is told what is checked, and told everything at once",()=>{
  it("states every limit the editor enforces before the first drawing",()=>{
    for (const rule of ["40000","16000","1 to 80 tracks","exactly one #id or one .class","unique","inside the shot","same property of the same element"]) {
      expect(DRAWING_CHECKS).toContain(rule);
    }
  });
  it("names the limit that was missed instead of one sentence for five causes",()=>{
    const one=[move("#a")];
    expect(problem(()=>checkScene({html:canvas('<rect id="a"/>'+"<g></g>".repeat(6000)),css:"",tracks:one},2))).toMatch(/HTML has \d+ characters\. The limit is 40000/);
    expect(problem(()=>checkScene(shot('<rect id="a"/>',one,".a{fill:#123}".repeat(1400)),2))).toMatch(/CSS has \d+ characters\. The limit is 16000/);
    expect(problem(()=>checkScene(shot('<rect id="a"/>',[]),2))).toContain("no motion tracks");
    expect(problem(()=>checkScene(shot('<rect id="a"/>',Array.from({length:81},(_,i)=>move("#a",i/100,.005,{from:{x:i},to:{x:i+1}}))),2))).toContain("The limit is 80");
    // A child combinator is ordinary CSS and is no longer refused.
    expect(problem(()=>checkScene(shot('<g class="row"><rect id="a"/></g>',one,".row > rect{fill:#123456}"),2))).toBe("");
  });
  it("says exactly how a track target must be written, and lists every faulty track together",()=>{
    const body='<g class="weekend"><path id="line" class="line" d="M0 0L5 5"/></g><rect id="bar" width="4" height="4"/>';
    const message=problem(()=>checkScene(shot(body,[move(".weekend .line"),move("#missing"),move("#bar",0,5)]),2));
    expect(message).toContain("Track target .weekend .line must be exactly one #id or one .class");
    expect(message).toContain("Track target #missing is not in the HTML of this shot");
    expect(message).toContain("Track outside scene duration");
    expect(checkScene(shot(body,[move("#line"),move("#bar")]),2)).toBeDefined();
  });
  it("corrects a track written with several targets or two moves that run into each other, instead of rejecting it",()=>{
    const split=tidyTracks([move("#a, .b"),move("#c")]);
    expect(split.map(track=>track.target)).toEqual(["#a",".b","#c"]);
    const sequenced=tidyTracks([move("#a",0,2),move("#a",1,1,{from:{x:10},to:{x:20}}),move("#a",0,2,{from:{opacity:0},to:{opacity:1}})]);
    expect(sequenced[0]).toMatchObject({start:0,duration:1});
    expect(sequenced[1]).toMatchObject({start:1,duration:1});
    // A different property may run at the same time.
    expect(sequenced[2]).toMatchObject({start:0,duration:2});
    const body='<rect id="a" width="4" height="4"/>';
    expect(problem(()=>checkScene(shot(body,[move("#a",0,2),move("#a",1,1)]),2))).toContain("Overlapping x on #a");
    expect(problem(()=>checkScene(shot(body,tidyTracks([move("#a",0,2),move("#a",1,1)])),2))).toBe("");
    // What has no single obvious reading is left for the validator.
    const compound=[move(".weekend .line")];
    expect(tidyTracks(compound)).toEqual(compound);
    expect(tidyTracks(null)).toBeNull();
  });
  it("accepts a figure drawn as a group in the same shot, and names every missing figure in one message",()=>{
    const files=new Map([["scenes/1.json",JSON.stringify(shot('<defs><symbol id="cast-bird" viewBox="0 0 8 8"><circle r="1"/></symbol></defs><rect class="focus"/>',[move(".focus")]))]]);
    const local=canvas('<g id="cast-roof"><path d="M0 0L4 4"/></g><use class="focus" href="#cast-roof"/>');
    expect(()=>reuseDrawings(files,local,false,{index:2})).not.toThrow();
    const message=problem(()=>reuseDrawings(files,canvas('<use href="#cast-fort"/><use href="#cast-horse"/>'),false,{index:2}));
    expect(message).toContain("#cast-fort");
    expect(message).toContain("#cast-horse");
    expect(message).toContain("<symbol");
    expect(message).toContain("#cast-bird");
  });
  it("records what a rejected drawing was made of as counts only",()=>{
    const args={index:4,html:canvas('<defs><symbol id="cast-a" viewBox="0 0 1 1"/></defs><g id="cast-b"/><use href="#cast-a"/><use href="#cast-c"/>'),
      css:".secret{fill:red}",tracks:[move(".weekend .line"),move("#ok")]};
    const reply={message:{tool_calls:[{function:{name:"write_scene",arguments:JSON.stringify(args)}}]}};
    const trace=resultTrace({source:"worker",retry:0},reply,{names:[],results:[{content:JSON.stringify({ok:false,error:"No saved drawing named #cast-c."})}]},{});
    expect(trace.calls[0]).toMatchObject({name:"write_scene",shot:4,issue:"continuity",
      drawing:{html:args.html.length,css:args.css.length,tracks:2,compoundTargets:1,symbols:1,uses:2,castSymbols:1,castOther:1,castUses:2}});
    expect(JSON.stringify(trace)).not.toMatch(/secret|weekend/);
  });
});

describe("an open brief is always drawn by the illustrator",()=>{
  const template={id:"news",renderer:"news"};
  it("offers a fixed drawing program only to a fixed template",()=>{
    const scene={index:1,duration:4,description:"两组数字的对照"};
    expect(drawingProgram(template,{direction:{}},scene)).toBeNull();
    expect(drawingProgram(template,{},scene)).toBeNull();
  });
});

describe("only a recording the review heard as different is marked",()=>{
  const plan=review=>({scenes:[{shotId:"s",duration:2,narration:"山河往事。",voiceId:"a",voiceDuration:2,voiceReview:review}]});
  it("does not hand a review service failure or a reused audition take to the author",()=>{
    expect(speechWarnings(plan({status:"unavailable"}),{})).toEqual([]);
    expect(speechWarnings(plan({status:"review",reason:"audition"}),{})).toEqual([]);
    expect(speechWarnings(plan({status:"review"}),{})).toHaveLength(1);
    expect(speechWarnings(plan({status:"ok",pauseIssue:true}),{})).toHaveLength(1);
  });
});

describe("a film in production is not stopped by a later edit to the voice service",()=>{
  const voice={mode:"library",provider:"studio",id:"warm",cost:2,meter:{unit:"clip",rate:2},quote:"approved",speed:1.1};
  const offer=(change={})=>({provider:"studio",cost:2,meter:{unit:"clip",rate:2},quote:"approved",voices:[{id:"warm"},{id:"calm"}],...change});
  it("needs an exact match for a new film, and only the voice itself for a film already approved",()=>{
    expect(voiceStillOffered(voice,offer())).toBe(true);
    // Any saved edit changes the quote. That stops a new film from starting on stale terms.
    for (const change of [{quote:"edited"},{cost:3},{meter:{unit:"clip",rate:3}}]) {
      expect(voiceStillOffered(voice,offer(change))).toBe(false);
      expect(voiceStillOffered(voice,offer(change),true)).toBe(true);
    }
    // A voice that is gone cannot be recorded by anyone.
    expect(voiceStillOffered(voice,offer({voices:[{id:"calm"}]}),true)).toBe(false);
    expect(voiceStillOffered(voice,null,true)).toBe(false);
    // The author's own voice is checked against their account instead of the public list.
    expect(voiceStillOffered({...voice,id:"pv:"+"a".repeat(40)},offer({quote:"edited"}),true)).toBe(true);
  });
  it("records the approved line at the approved speed after the limit was lowered or the speed control turned off",()=>{
    const take=approvedRecording({textLimit:120,speed:false,voices:[{id:"warm"}]},voice);
    expect(take.speed).toBe(1.1);
    expect(take.options).toMatchObject({textLimit:400,speed:true,voices:[{id:"warm"}]});
    // A higher limit is never lowered, and an unchanged service is left as it is.
    expect(approvedRecording({textLimit:600,speed:true},voice).options).toMatchObject({textLimit:600,speed:true});
    expect(approvedRecording({speed:false},{...voice,speed:1})).toMatchObject({speed:1,options:{textLimit:400,speed:false}});
  });
  it("falls back to normal speed only after the service refused, and only where the control is off",()=>{
    expect(approvedRecording({speed:false},voice,true)).toMatchObject({speed:1,options:{speed:false}});
    expect(approvedRecording({speed:true},voice,true)).toMatchObject({speed:1.1,options:{speed:true}});
  });
});
