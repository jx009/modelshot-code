import {describe,expect,it} from "vitest";
import {filmSpec,editorPlan,OLD_TIMELINE} from "../../src/lib/video/film-spec.js";
import {shotCaptions} from "../../src/lib/video/animation-director.js";
import {paceReusedTakes} from "../../src/lib/video/film-pacing.js";
import {applyToolCalls,MANIFEST,projectMode,readPlan,timeline,scenePath,checkProject} from "../../src/lib/domain/studio/animation-project.js";
import {sceneDocument} from "../../src/lib/domain/studio/animation-templates.js";

const session={kind:"html",promptDuration:5.125,promptRatio:"9:16",direction:{continuous:true}};
const call=(name,args)=>({id:name,function:{name,arguments:JSON.stringify(args)}});
const run=(files,name,args,onlyScene)=>applyToolCalls(session,{tool_calls:[call(name,args)]},files,false,false,onlyScene);
const proposal={
  title:"轨迹",summary:"跟随一颗小球",purpose:"观察位移",language:"zh-CN",style:"蓝色轨道",
  audioPlan:{voiceover:true,voice:"unapproved",music:true,bpm:84},
  visualDirection:{styleName:"夜空",colors:{background:"#072438",text:"#f0ffff",accent:"#ff7329"}},
  acceptanceChecklist:["切点位置一致"],
  scenes:[
    {title:"起点",durationSec:2.125,scriptText:"从这里，向右。",visualSummary:"小球出发",layout:"左侧",animation:"向右移动",
      voiceId:"foreign",imagePlan:{sourceUrl:"https://example.invalid/private"},acceptance:["先出现轨道"]},
    {title:"下一程",durationSec:3,scriptText:"再向上。",visualSummary:"小球上升",layout:"中间",animation:"向上移动",acceptance:["落在终点"]}
  ]
};
const propose=()=>run(new Map(),"confirm_script",proposal).question.plan;
const filesFor=plan=>new Map([[MANIFEST,JSON.stringify(filmSpec(plan))]]);
const stage={html:'<svg viewBox="0 0 100 100"><circle id="ball" r="6"/></svg>',css:"",
  initial:[{target:"#ball",values:{x:1,y:8,opacity:.9}}],
  chapters:[{index:1,moves:[{target:"#ball",phrase:2,to:{x:34}}]},
    {index:2,moves:[{target:"#ball",start:.2,duration:2,to:{y:4}}]}]};

describe("spec.json lifecycle",()=>{
  it("keeps the draft isolated from production and validates the director's data",()=>{
    const plan=propose(),files=filesFor({...plan,draft:true});
    expect(MANIFEST).toBe("spec.json");
    expect(projectMode(session,files)).toBe("plan");
    expect(timeline(files)).toEqual([]);
    expect(run(files,"write_film",stage).changes.size).toBe(0);
    expect(readPlan(files,true).scenes).toHaveLength(2);
    const spec=JSON.parse(files.get(MANIFEST));
    expect(spec).toMatchObject({version:"html-video-spec-v1",orientation:"portrait",status:"draft",
      fullScript:"从这里，向右。再向上。",audioPlan:{voiceover:false,voice:"",music:false,bpm:84}});
    expect(spec.production).not.toHaveProperty("voiceover");
    expect(spec.production).not.toHaveProperty("arrangement");
    expect(spec.audioPlan).toMatchObject(plan.arrangement);
    expect(filmSpec(editorPlan(spec))).toEqual(spec);
    expect(spec.scenes[0]).toMatchObject({durationSec:2.125,animation:"向右移动",imagePlan:{sourceUrl:""}});
    expect(files.get(MANIFEST)).not.toContain("foreign");
    expect(spec.scenes[0]).not.toHaveProperty("duration");
    expect(spec.scenes[0]).not.toHaveProperty("narration");
  });

  it("prefers the new manifest and regenerates the script after editing and reordering",()=>{
    const old={scenes:[{shotId:"legacy",title:"Old",duration:5.125}]};
    const files=new Map([[OLD_TIMELINE,JSON.stringify(old)]]);
    expect(readPlan(files)).toEqual(old);
    files.set(MANIFEST,filesFor(propose()).get(MANIFEST));
    const plan=readPlan(files);
    plan.scenes.reverse();
    Object.assign(plan.scenes[0],{duration:2.939,narration:"先向上。",voiceId:"paid-take",locked:true});
    const spec=filmSpec(plan);
    expect(spec.fullScript).toBe("先向上。从这里，向右。");
    expect(spec.scenes[0]).toMatchObject({id:"s2",durationSec:2.939});
    expect(editorPlan(spec).scenes[0]).toMatchObject({voiceId:"paid-take",locked:true,duration:2.939});
    expect(JSON.stringify(filmSpec(plan,{portable:true}))).not.toContain("paid-take");
  });

  it("uses exact speech cuts and reconciles rounded Chinese phrase lengths on the final cue",()=>{
    const lengths=[11.256,11.640,9.480,14.448,13.896,15.480,10.416];
    const scenes=lengths.map((voiceDuration,i)=>({voiceDuration,duration:10,voiceId:String(i),phraseTiming:"characters",
      narration:[4,12,4,9,6].map(n=>"甲".repeat(n)).join("，")+"。"}));
    expect(paceReusedTakes({scenes,speechGapMs:10})).toBe(86.676);
    const sizes=shotCaptions(scenes[0],1280).map(c=>Math.round((c.end-c.start)*1000));
    expect(sizes).toEqual([1286,3859,1286,2894,1931]);
    const cues=[{start:0,end:1,text:"人工字幕"}];
    expect(shotCaptions({...scenes[0],subtitles:cues},1280)).toBe(cues);
  });
});

describe("shared illustration program",()=>{
  it("compiles identical, seekable chapters in one call or after resuming",()=>{
    const files=filesFor(propose());
    const batch=run(files,"write_film",stage);
    const first=run(files,"write_film",{...stage,chapters:stage.chapters.slice(0,1)});
    const next=run(new Map([...files,...first.changes]),"write_film",{chapters:stage.chapters.slice(1)});
    expect(batch.changes.size).toBe(2);
    expect(new Map([...first.changes,...next.changes])).toEqual(batch.changes);
    const ready=new Map([...files,...batch.changes]);
    checkProject(session,ready);
    const [a,b]=timeline(ready).map(s=>({...s,...JSON.parse(ready.get(scenePath(s.index)))}));
    expect(a.tracks[0]).toMatchObject({start:1.275,from:{x:1},to:{x:34}});
    expect(b.tracks[0]).toMatchObject({from:{y:8},to:{y:4}});
    expect(b.tracks[1]).toMatchObject({from:{x:34,opacity:.9},to:{x:34,opacity:.9}});
    const doc=sceneDocument([a,b],720,1280,5.125);
    expect(doc).not.toContain("切点位置一致");
    expect(doc).not.toContain("从这里");
  });

  it("writes no partial batch if a chapter is invalid, restricted or locked",()=>{
    const plan=propose(),files=filesFor(plan);
    expect(run(files,"write_film",stage,1).changes.size).toBe(0);
    expect(run(files,"write_film",{...stage,html:"<script>bad()</script>"}).changes.size).toBe(0);
    expect(run(files,"write_film",{...stage,chapters:[stage.chapters[0],{index:2,moves:[
      {target:"#ball",start:0,duration:1,to:{x:34}}]}]}).changes.size).toBe(0);
    expect(run(files,"write_film",{...stage,chapters:[stage.chapters[0],{index:2,moves:[
      {target:"#ball",start:0,duration:4,to:{y:4}}]}]}).changes.size).toBe(0);
    plan.scenes[1].locked=true;
    expect(run(filesFor(plan),"write_film",stage).changes.size).toBe(0);
  });
});
