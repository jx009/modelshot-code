import {describe,it,expect} from 'vitest';
import {actionClock,approvedSources,proposalProblem,repairDecision,sourceNumbers,storyboardReview} from '../../src/lib/video/storyboard-review.js';
import {graphicSignature,sceneMotionIssue} from '../../src/lib/video/shot-composition.js';
import {checkScene} from '../../src/lib/domain/studio/animation-checks.js';
import {editableShots,cutScript,joinScript} from '../../src/lib/video/shot-plan.js';
import {validatedPlan,researchSources} from '../../src/lib/domain/studio/animation-project.js';

const scene={title:'目标',duration:6,description:'一条曲线逐渐展开',intent:'理解变化',handoff:'线条变成圆环',sources:[1,2],narration:'看这条线怎样变成圆环。',composition:'process'};
const art={html:'<h2 id="name">First</h2><svg><g id="group"><circle r="10"/></g></svg>',css:'h2{color:#abcdef}',tracks:[{target:'#name',from:{x:0},to:{x:80},start:.5,duration:3}]};

describe('V03 / V04 • director planning and meaningful motion',()=>{
  it('keeps the editable intent and carries only bounded platform reference indices',()=>{
    const plan=validatedPlan({scenes:[scene]},6,{sourceCount:1});
    expect(plan.scenes[0]).toMatchObject({sources:[1],intent:scene.intent,handoff:scene.handoff});
    expect(sourceNumbers([1,'2',0,3,1,55],3)).toEqual([1,3]);
    const [row]=editableShots(plan.scenes);
    expect(row.sources).toEqual([1]);
    expect(approvedSources({...row,sources:undefined,narration:'changed'},row,2).sources).toEqual([]);
    const [a,b]=cutScript(row,'new');
    expect(a.sources).toEqual([]);expect(b.sources).toEqual([]);
    expect(joinScript(a,b).handoff).toBe(scene.handoff);
    expect(researchSources([{type:'url_citation',url_citation:{url:'https://example.org/?gclid=abc&fbclid=123&year=1900'}}])[0].url).toBe('https://example.org/?year=1900');
  });
  it('does not enforce a fixed number of shots and only rejects repetition where requested',()=>{
    const board=Array.from({length:5},()=>scene);
    expect(storyboardReview(board).issues.map(i=>i.code)).toEqual(['framing','copy','art']);
    expect(proposalProblem(board,{varyShots:true})).toMatch(/composition/);
    expect(proposalProblem(board,{varyShots:false})).toBeNull();
    expect(proposalProblem([{...scene,narration:'Claim [1]'}],{})).toMatch(/citations/);
    expect(actionClock({...scene,voiceOffset:.4,voiceDuration:4,voiceTiming:{marks:[[4,.3],[8,1]]}})).toEqual({start:.4,beats:[1.6],settle:4.4});
  });
  it('inspects the actual motion target and distinguishes geometry from copy or palette changes',()=>{
    expect(sceneMotionIssue(art,6,checkScene(art,6,true,true))).toMatch(/only text/);
    const moved={...art,tracks:[{...art.tracks[0],target:'#group'}]};
    expect(sceneMotionIssue(moved,6,checkScene(moved,6,true,true))).toBeNull();
    const hidden={...moved,html:moved.html.replace('<g ','<g display="none" ')};
    expect(sceneMotionIssue(hidden,6,checkScene(hidden,6,true,true))).toMatch(/hidden/);
    expect(graphicSignature(moved)).toBe(graphicSignature({...moved,html:moved.html.replace('First','Second'),css:'h2{color:#223344}'}));
    expect(graphicSignature(moved)).not.toBe(graphicSignature({...moved,html:moved.html.replace('r="10"','r="50"')}));
  });
  it('bounds automatic corrections when the model cannot produce a usable tool result',()=>{
    const rejected={names:['confirm_script'],status:'running',changes:new Map(),problem:'invalid'};
    const state=repairDecision({},rejected);
    expect(state).toEqual({rejections:1});
    expect(repairDecision(state,{...rejected,problem:null})).toEqual(state);
    expect(repairDecision(state,rejected).pause).toBe('ANIMATION_PLAN_REVIEW');
    expect(repairDecision(state,{...rejected,changes:new Map([['shot','saved']])})).toEqual({rejections:0});
  });
});

it('keeps vector timing edits scoped and previews the same retimed score as the stored version',async()=>{
  const {vectorScore,fitVectorLoop,staggerVector,vectorTimingIssue}=await import('../../src/lib/video/vector-timing.js');
  const score=[{sound:'bell',note:60,start:1,duration:1,gain:.4}];
  expect(vectorScore(score,4,8)[0]).toMatchObject({start:2,duration:2});
  expect(vectorScore(score,4,8,false)).toEqual([]);
  expect(score[0].duration).toBe(1);
  const entries=[{begin:-.5,dur:2,loop:true},{begin:1,dur:3,loop:false},{begin:0,dur:1,loop:true},{begin:null,dur:1}];
  const updated=staggerVector(entries,{1:{dur:3}},[0,2,3],6);
  expect(updated).toEqual({0:{begin:0,dur:4,loop:false},1:{dur:3},2:{begin:2,dur:4,loop:false}});
  expect(vectorTimingIssue(entries[0],5)).toBe('seam');
  expect(vectorTimingIssue(entries[3],5)).toBe('linked');
  const fitted=fitVectorLoop(entries[0],5);
  expect(fitted.begin/fitted.dur).toBeCloseTo(-.25);
  expect(vectorTimingIssue(fitted,5)).toBeNull();
});
