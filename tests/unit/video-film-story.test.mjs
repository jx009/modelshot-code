import {describe,expect,it} from "vitest";
import {filmSpec,editorPlan} from "../../src/lib/video/film-spec.js";
import {assignBeats,focusWindow,storyPlan,storyReview} from "../../src/lib/video/film-story.js";
import {animationTools} from "../../src/lib/domain/studio/animation-tools.js";
import {applyToolCalls,MANIFEST,projectMode,readPlan,reviewSamples,timeline,validatedPlan} from "../../src/lib/domain/studio/animation-project.js";
import {compileStage} from "../../src/lib/domain/studio/animation-stage.js";
import {actionClock} from "../../src/lib/video/storyboard-review.js";
import {directBrief} from "../../src/lib/video/animation-director.js";
import {MAX_FILM_SECONDS,planSeconds} from "../../src/lib/video/shot-plan.js";
import {lessonFilms} from "../../src/lib/video/lesson-films.js";
import {compileFilm} from "../../src/lib/video/film-art.js";
import {redraftFilm} from "../../src/lib/video/film-templates.js";
import {remixDefaults,remixProblem} from "../../src/lib/video/film-remix.js";
import {playbackScore,renderScore} from "../../src/lib/video/animation-score.js";

const outline={question:"房间为什么暗了？",thread:"桌上的纸船",takeaway:"云挡住了阳光。",
  beats:[
    {role:"question",point:"纸船变暗了",proof:"保持纸船和窗户不动，桌面亮斑变小。"},
    {role:"mechanism",point:"云移到窗前",proof:"沿同一束光回看云的影子。"},
    {role:"resolution",point:"云离开后纸船又亮了",proof:"保持窗户位置，恢复桌面的亮斑。"}
  ]};
const session={kind:"html",promptDuration:12,promptRatio:"16:9",direction:{continuous:true,flexible:true}};
const shot=(beat,durationSec=3,focusPhrase="纸船")=>({title:"船"+beat,beat,durationSec,focusPhrase,
  visualSummary:"画出"+focusPhrase,scriptText:"看看"+focusPhrase+"。",imagePlan:{sourceUrl:"private",subject:focusPhrase}});
function invoke(name,args,files=new Map(),overrides={}) {
  return applyToolCalls({...session,...overrides},{tool_calls:[{id:"step",function:{name,arguments:JSON.stringify(args)}}]},files,false);
}
function snapshot(plan) {
  return new Map([[MANIFEST,JSON.stringify(filmSpec(plan))]]);
}
const start=()=>invoke("write_story",outline,new Map(),{outlining:true});

describe("Editorial planning and multi-turn storyboards",()=>{
  it("uses a separate planning tool only on request and never exposes drafts for production",()=>{
    const names=enabled=>animationTools("html","plan",false,false,enabled).map(t=>t.function.name);
    expect(names(false)).not.toContain("write_story");
    expect(names(true)).not.toContain("confirm_script");
    expect(invoke("write_story",outline).problem).toMatch(/unavailable/i);
    const result=start();
    expect(result.status).toBe("running");
    expect(result.question).toBeUndefined();
    expect(result.planned).toBe(true);
    expect(timeline(result.changes)).toEqual([]);
    expect(projectMode(session,result.changes)).toBe("plan");
    expect(readPlan(result.changes,true).story).toEqual(outline);
    expect(invoke("write_story",outline,new Map(),{outlining:true,direction:{requestedShots:1}}).changes.size).toBe(0);
    expect(directBrief("一镜到底，讲解光影").requestedShots).toBe(1);
    expect(directBrief("讲解光影").requestedShots).toBeUndefined();
    expect(directBrief("共七个镜头").requestedShots).toBe(7);
    expect(directBrief("第1镜开灯，第2镜关灯").requestedShots).toBeUndefined();
    expect(directBrief("不要限制在120秒，不要固定为7个分镜").requested).toBeNull();
    expect(directBrief("不要限制在120秒，不要固定为7个分镜").requestedShots).toBeUndefined();
  });

  it("appends new shots across disk snapshots and preserves the first batch identity",()=>{
    const story={...outline,beats:outline.beats.map(b=>({...b,line:"草拟的口播。"}))};
    const notes=invoke("write_story",story,new Map(),{outlining:true});
    expect(readPlan(notes.changes,true).story.beats[0].line).toBe("草拟的口播。");
    const first=invoke("confirm_script",{title:"光和影",style:"水彩",more:true,scenes:[shot(1),shot(2)]},notes.changes);
    expect(first.planned).toBe(true);
    const draft=readPlan(first.changes,true);
    draft.scenes[0].shotId="saved";
    const files=snapshot(draft);
    expect(timeline(files)).toEqual([]);
    expect(readPlan(files,true).partial).toBe(true);
    expect(invoke("confirm_script",{more:true,scenes:[]},files).changes.size).toBe(0);
    const retry=invoke("confirm_script",{more:true,scenes:[shot(2)]},files,{direction:{...session.direction,outputBudget:8000}});
    expect(retry.problem).toMatch(/small/);
    const result=invoke("confirm_script",{style:"ignore",more:false,scenes:[shot(2,2.125,"云"),shot(3)]},files);
    expect(result.status).toBe("waiting_input");
    const plan=result.question.plan;
    expect(plan).toMatchObject({title:"光和影",style:"水彩",story:outline,autoDuration:true});
    expect(plan.scenes.map(s=>s.beat)).toEqual([1,2,2,3]);
    expect(planSeconds(plan.scenes)).toBe(11.125);
    expect(plan.scenes[0].shotId).toBe("saved");
    expect(plan.scenes[0].imagePlan.sourceUrl).toBe("");
    expect(plan.partial).toBeUndefined();
    expect(plan.story.beats[0].line).toBeUndefined();
    expect(timeline(snapshot(plan))).toHaveLength(4);
    const portable=filmSpec(plan,{portable:true});
    expect(portable.story).toEqual(outline);
    expect(portable.scenes[2]).toMatchObject({beat:2,focusPhrase:"云"});
    expect(editorPlan(portable).scenes[2].beat).toBe(2);
    expect(JSON.stringify(portable)).not.toContain("private");
  });

  it("enforces the requested duration across batches, and reserves space for uncovered ideas",()=>{
    const fixed={direction:{continuous:true,flexible:false}};
    const first=invoke("confirm_script",{more:true,scenes:[shot(1,4)]},start().changes,fixed);
    const last=duration=>invoke("confirm_script",{scenes:[shot(2,4),shot(3,duration)]},first.changes,fixed);
    expect(last(3).problem).toMatch(/12s/);
    expect(last(4).question.plan.scenes).toHaveLength(3);
    const full=invoke("confirm_script",{more:true,scenes:[shot(1,11.5)]},start().changes,fixed);
    expect(full.changes.size).toBe(0);
    expect(full.problem).toMatch(/remaining/);
  });

  it("allows one beat to span shots, rejecting missing or out-of-order ideas",()=>{
    for (const beats of [[1,3],[2,3],[1,2,1],[1,2],[1,2,3,4]]) {
      expect(()=>assignBeats(beats.map(beat=>({beat})),outline)).toThrow();
    }
    expect(()=>assignBeats([{beat:1},{beat:1}],outline,true)).not.toThrow();
    expect(()=>storyPlan({...outline,beats:[outline.beats[0],outline.beats[0]]})).toThrow();
    expect(()=>storyPlan({...outline,beats:[{...outline.beats[0],proof:""}]})).toThrow();
    expect(storyPlan({...outline,html:"bad",beats:outline.beats.map(b=>({...b,asset:"private"}))})).toEqual(outline);
  });

  it("uses both sides of a caption boundary and samples the proof within a four-frame review",()=>{
    const cues=[{start:.3,end:.9,text:"云挡"},{start:.9,end:1.5,text:"住阳光"}];
    const scene={duration:3,phraseCaptions:true,focusPhrase:"挡住",narration:"云挡住阳光",subtitles:cues,beat:2};
    const focus={phrase:1,start:.3,end:1.5};
    expect(focusWindow(scene,cues)).toEqual(focus);
    expect(actionClock(scene).focus).toEqual(focus);
    const stage={html:'<svg viewBox="0 0 100 100"><circle id="sun" r="8"/></svg>',
      chapters:[{index:1,moves:[{target:"#sun",onFocus:true,to:{x:50}}]}]};
    const [part]=compileStage(stage,[{...scene,index:1}],null,{width:1280});
    expect(part.tracks[0]).toMatchObject({start:.3,duration:1.2});
    expect(()=>compileStage(stage,[{...scene,index:1,focusPhrase:"别的词"}],null,{width:1280})).toThrow(/onFocus/);
    const samples=reviewSamples(session,snapshot({story:outline,scenes:[{duration:3,beat:1},scene,{duration:3,beat:3}]}),4);
    expect(samples.some(s=>s.index===2 && s.time>=3.3 && s.time<=4.5)).toBe(true);
    expect(samples.some(s=>s.index===1 && s.time>=2.9)).toBe(true);
  });

  it("does not count the actors a shared stage keeps still against the move limit",()=>{
    const ids=Array.from({length:90},(_,i)=>"a"+i);
    const html='<svg viewBox="0 0 100 100">'+ids.map(id=>`<circle id="${id}" r="1"/>`).join("")+"</svg>";
    const scenes=[1,2].map(index=>({index,duration:3,narration:"看看纸船。"}));
    const stage={html,initial:ids.slice(0,80).map(id=>({target:"#"+id,values:{opacity:0}})),
      chapters:scenes.map(({index})=>({index,moves:ids.slice(80).map(id=>({target:"#"+id,start:0,duration:1,to:{x:index*10}}))}))};
    const parts=compileStage(stage,scenes,null,{width:1280});
    expect(parts).toHaveLength(2);
    expect(parts.map(part=>part.tracks.length)).toEqual([90,90]);
    const busy=Array.from({length:81},(_,i)=>({target:"#a"+i,start:0,duration:1,to:{x:5}}));
    expect(()=>compileStage({...stage,chapters:[{index:1,moves:busy}]},scenes,null,{width:1280})).toThrow(/1–80/);
    expect(()=>compileStage({html:stage.html,chapters:[{index:1,moves:busy.slice(0,80).map(move=>({...move,start:.5}))}]},scenes,null,{width:1280})).not.toThrow();
  });

  it("surfaces generic lines, repeated copy and unlinked numbers as advice",()=>{
    const scenes=["大家好，今天来看纸船。","亮度提高了百分之十，约 10%。","亮度提高了百分之十，约 10%。","感谢观看！"].map(narration=>({narration}));
    expect(storyReview(scenes,outline,true).map(r=>r.code)).toEqual(["opening","closing","reprise","claims","uncued"]);
    expect(storyReview(scenes,null,true)).toEqual([]);
    expect(storyReview(scenes,outline,false).some(r=>r.code==="claims")).toBe(false);
  });
});

describe("Film capacity and template handoff",()=>{
  it("does not constrain the number of shots to the old two-minute timeline",()=>{
    const scenes=Array.from({length:241},(_,i)=>({title:"Shot "+i,description:"Light",duration:.5}));
    if (MAX_FILM_SECONDS>120) expect(validatedPlan({scenes},60,{flexible:true}).scenes).toHaveLength(241);
    expect(()=>validatedPlan({scenes:[{...scenes[0],duration:MAX_FILM_SECONDS+.001}]},60,{flexible:true})).toThrow();
  });
  it.each(lessonFilms)("links the original $id artwork to its lesson only while the script matches",item=>{
    for (const zh of [true,false]) {
      const options=remixDefaults(item,zh);
      options.duration=Math.min(MAX_FILM_SECONDS,170.375);
      expect(remixProblem(item,options)).toBeNull();
      const {plan}=compileFilm(item,zh,options);
      expect(plan.story.beats).toHaveLength(plan.scenes.length);
      expect(plan.scenes.every((s,i)=>s.beat===i+1 && s.narration.includes(s.focusPhrase))).toBe(true);
      options.shots[0].narration="A different question";
      expect(compileFilm(item,zh,options).plan.story).toBeUndefined();
      const newBrief=redraftFilm(item,zh,options);
      expect(newBrief.manualDuration).toBe(false);
      expect(newBrief.material.text).toContain("A different question");
      expect(newBrief.shots).toBeUndefined();
    }
  });
  it("publishes only the playback fields of a score and preserves its audio",()=>{
    const note={sound:"keys",start:.25,duration:.25,note:52,endNote:53,gain:.2,seed:8,original:.5,skip:.1};
    const compact=playbackScore([{...note,asset:"private",text:"hidden"}],1);
    expect(compact).toEqual({duration:1,cues:[note]});
    expect(renderScore(compact.cues,1)).toEqual(renderScore([note],1));
    expect(()=>renderScore([{...note,start:-1}],1)).toThrow();
  });
});
