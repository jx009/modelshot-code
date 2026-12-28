import {describe,expect,it} from "vitest";
import {LOST_LIMIT,STALL_THRESHOLD,retryLocal,retryUsage,stepAttempts} from "../../src/lib/domain/studio/animation-recovery.js";
import {fitDrawingTracks,visualCheckpoint,visualInstructions,visualTurn} from "../../src/lib/domain/studio/animation-visual-turn.js";
import {emergencyCaption,emergencyPlate,sameSubject} from "../../src/lib/domain/studio/drawing-review.js";
import {checkScene} from "../../src/lib/domain/studio/animation-checks.js";

const missing=[{index:2},{index:3}];
const art={index:2,html:'<svg viewBox="0 0 10 10"><g id="a"><circle r="2"/></g></svg>',css:"",tracks:[{target:"#a",start:0,duration:1,from:{x:0},to:{x:4}}]};
// What the run remembers after \`turns\` failed attempts at shot 2.
const after=(turns,recovery={})=>({stepAttempts:turns,visualRecovery:{index:2,turns,problem:"Scene 2 has an issue.",...recovery}});

describe("redraw ladder",()=>{
  it("allows five attempts at a step and three reconnections, counted apart",()=>{
    expect(STALL_THRESHOLD).toBe(5);
    expect(LOST_LIMIT).toBe(3);
    let usage={background:true,stepAttempts:4};
    for (let lost=1;lost<=LOST_LIMIT;lost++) {
      usage=retryUsage(usage,0);
      // A lost request never uses up a redraw.
      expect(usage).toMatchObject({stepAttempts:4,lostAttempts:lost,retryAttempts:lost});
    }
    expect(usage.retryAt).toBe(30000);
    expect(retryUsage(usage,0)).toBeNull();
    // Waiting on this server's own queue or database is not a lost request.
    expect(retryLocal({background:true,lostAttempts:LOST_LIMIT},0)).toMatchObject({lostAttempts:LOST_LIMIT,retryAttempts:1});
    // Runs started before the counters were split keep their old total.
    expect(stepAttempts({stalled:2,retryAttempts:1})).toBe(3);
  });

  it("never sends the same request twice for one shot",()=>{
    const draft={...art};
    const turns=[visualTurn(missing,{},16000),...[1,2,3,4].map(n=>visualTurn(missing,after(n,{draft}),16000))];
    expect(turns.map(turn=>turn.strategy)).toEqual(["batch","repair","fresh","restage","minimal"]);
    expect(turns.map(turn=>turn.attempt)).toEqual([1,2,3,4,5]);
    // Only the second attempt works on the rejected draft.
    expect(turns.map(turn=>!!turn.draft)).toEqual([false,true,false,false,false]);
    expect(turns.map(turn=>turn.tools.includes("repair_scene"))).toEqual([false,true,false,false,false]);
    // Retries concentrate on the one shot and do not look anything up.
    expect(turns.map(turn=>turn.indices)).toEqual([[2,3],[2],[2],[2],[2]]);
    expect(turns.slice(1).every(turn=>!turn.tools.includes("read_scene"))).toBe(true);
    const texts=turns.map(visualInstructions);
    expect(new Set(texts).size).toBe(5);
    expect(texts[1]).toContain("Prefer repair_scene");
    expect(texts[2]).toContain("Draw afresh");
    expect(texts[3]).toContain("Change the staging");
    expect(texts[4]).toContain("This is the last attempt");
    expect(texts[4]).not.toContain("Change the staging");
  });

  it("restarts the ladder at the informed repair after a manual resume",()=>{
    const resumed={stepAttempts:0,visualRecovery:{index:2,turns:0,draft:{...art},problem:"Scene 2 has an issue."}};
    expect(visualTurn(missing,resumed,16000)).toMatchObject({strategy:"repair",attempt:1,indices:[2]});
  });

  it("asks for a different picture after a copy instead of asking to reuse the cast",()=>{
    const copy={quality:{index:2,candidate:art,repeated:true,duplicateOf:1}};
    const text=visualInstructions(visualTurn(missing,after(1,copy),16000));
    expect(text).toContain("repeated the shapes and positions of shot 1");
    expect(text).toContain("Do not place cast symbols");
    expect(text).not.toContain("reuse the cast");
    // Other rejections still keep the established cast.
    expect(visualInstructions(visualTurn(missing,after(1),16000))).toContain("reuse the cast");
  });

  it("keeps a weak drawing for repair but never a copy",()=>{
    const turn=visualTurn(missing,{},16000);
    const rejected=issue=>visualCheckpoint(turn,{status:"running",problem:"Scene 2 has an issue.",visualIssue:issue},[],0).visualRecovery;
    expect(rejected({index:2,candidate:art,repeated:false})).toMatchObject({index:2,turns:1,draft:{index:2,html:art.html},quality:{candidate:art}});
    const copy=rejected({index:2,candidate:art,repeated:true,duplicateOf:1});
    expect(copy.draft).toBeUndefined();
    expect(copy.quality).toMatchObject({duplicateOf:1});
  });

  it("only squeezes a small overrun on a first attempt",()=>{
    const tracks=[{target:"#a",start:0,duration:1.2,from:{x:0},to:{x:4}}];
    expect(fitDrawingTracks(tracks,1,.25)[0].duration).toBeCloseTo(1);
    expect(fitDrawingTracks([{...tracks[0],duration:2}],1,.25)[0].duration).toBe(2);
    expect(fitDrawingTracks([{...tracks[0],duration:2}],1)[0].duration).toBe(1);
  });
});

describe("subject marks and stand-ins",()=>{
  it("compares the words of a subject mark, not its bytes",()=>{
    expect(sameSubject("物件2","物件2")).toBe(true);
    expect(sameSubject(" 一只 红色的，气球！ ","一只红色的气球")).toBe(true);
    expect(sameSubject("A Red Balloon","a red balloon.")).toBe(true);
    // A shortened copy still names the planned subject.
    expect(sameSubject("红色气球","一只红色气球缓缓升空")).toBe(true);
    expect(sameSubject("red balloon","A red balloon rising over the roofs")).toBe(true);
    expect(sameSubject("旧标注","物件2")).toBe(false);
    expect(sameSubject("a","a red balloon")).toBe(false);
    expect(sameSubject("","物件2")).toBe(false);
  });

  it("draws a wordless stand-in that passes the ordinary checks when on-screen words are off",()=>{
    const session={promptRatio:"9:16",direction:{noText:true},design:{color:"#3366cc"}};
    const shot={index:4,duration:3,narration:"旁白",title:"Shot 4"};
    expect(emergencyCaption(shot,session,null)).toBeNull();
    const plate=emergencyPlate(shot,session,{palette:{ink:"#111111",paper:"#fafafa",accent:"#ff0000"}});
    expect(plate.index).toBe(4);
    expect(plate.html).not.toMatch(/<text|旁白|Shot 4/);
    expect(plate.html).toContain("#3366cc");
    expect(plate.html).toContain("#fafafa");
    expect(()=>checkScene(plate,shot.duration,false,true)).not.toThrow();
    expect(Math.max(...plate.tracks.map(track=>track.start+track.duration))).toBeLessThanOrEqual(shot.duration);
  });
});
