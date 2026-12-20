import {describe,expect,it} from "vitest";
import {directBrief} from "../../src/lib/video/animation-director.js";
import {checkCoverage,editorialScope,scriptOutline} from "../../src/lib/video/film-scope.js";
import {storyInstruction} from "../../src/lib/video/film-story.js";
import {editorPlan,filmSpec} from "../../src/lib/video/film-spec.js";
import {templateStructure} from "../../src/lib/video/template-structure.js";
import {repairDecision} from "../../src/lib/video/storyboard-review.js";
import {animationMessage} from "../../src/components/animation/messages.js";
import {animationTools} from "../../src/lib/domain/studio/animation-tools.js";
import {applyToolCalls,MANIFEST,readPlan,timeline} from "../../src/lib/domain/studio/animation-project.js";

const prompt="生成一段讲解中国王朝历史更替的知识讲解视频";
const author=text=>({role:"user",text});
const scope=(...texts)=>editorialScope(texts.map(author));
const tax=[
  "江南农户交出的税粮仍然归宋廷。",
  "北宋时开封和杭州同属一朝。",
  "靖康之变让开封的朝廷瓦解。",
  "金军没有立刻接管杭州的官署。",
  "赵构在应天府即位。",
  "杭州后来成了临安。",
  "北宋灭亡后宋金长期并立。",
  "两地官员分别征收田税。",
  "如果换了任官的一方，税粮归属也会改变。"
];
const arc=[
  "周王室衰微，诸侯争雄。秦统一六国。",
  "汉朝延续秦制，东汉末年地方势力壮大，三国鼎立。",
  "南北分立后，隋朝重新统一。",
  "唐末之后再度分裂，后来北宋与辽并立。",
  "元朝完成统一，此后经历明清两代。"
];
const coverage=["秦","三国","隋朝","北宋","明清"];
const outline=(lines,labels=coverage)=>({
  question:"中国历代王朝如何更替？",thread:"分分合合的时间轴",takeaway:"王朝既有前后更替也有同时并立。",coverage:labels,
  beats:lines.map((line,i)=>({role:"turn",point:"阶段"+i,proof:"沿时间轴画出"+line,line}))
});
const shots=lines=>lines.map((line,i)=>({title:"镜头"+i,scriptText:line,visualSummary:"画出"+line,beat:i+1,durationSec:10}));
function call(name,args,files=new Map(),subjectScope=scope(prompt)) {
  const session={kind:"html",promptRatio:"16:9",promptDuration:60,outlining:name==="write_story",
    direction:{continuous:true,flexible:true,subjectScope}};
  return applyToolCalls(session,{tool_calls:[{id:"step",function:{name,arguments:JSON.stringify(args)}}]},files,false);
}
const save=plan=>new Map([[MANIFEST,JSON.stringify(filmSpec(plan))]]);

describe("Scope follows the author's request",()=>{
  it.each(["plan_narration","write_narration","review_narration","stage_narration"])("keeps %s rejections out of visual checks",name=>{
    const failed={status:"running",changes:new Map(),problem:"validation",names:[name]};
    expect(repairDecision({},failed)).toEqual({rejections:0});
    expect(repairDecision({rejections:1},failed)).toEqual({rejections:0});
    expect(repairDecision({rejections:1},{...failed,names:["write_scene"]}).pause).toBe("ANIMATION_ART_REVIEW");
    expect(repairDecision({rejections:1},{...failed,names:["confirm_script"]}).pause).toBe("ANIMATION_PLAN_REVIEW");
  });
  it("explains previously misclassified pauses without suggesting a model change",()=>{
    const usage={writingStage:"write",writingIssue:"script_numbers"};
    const old=animationMessage("ANIMATION_ART_REVIEW",true,usage);
    expect(old).toMatch(/数字/);
    expect(old).not.toMatch(/动效|更换导演/);
    expect(animationMessage("ANIMATION_PLAN_REVIEW",true,{writingStage:"board"})).toMatch(/分镜/);
    expect(animationMessage("ANIMATION_PLAN_REVIEW",true,{writingStage:"board"})).not.toMatch(/两次|动效/);
    expect(animationMessage("ANIMATION_ART_REVIEW",true)).toMatch(/动效/);
    expect(animationMessage("ANIMATION_PLAN_REVIEW",false,{writingStage:"review"})).toMatch(/review/i);
  });
  it("recognizes broad history across wording, duration, language and shot count",()=>{
    for (const request of [prompt,"20秒一镜到底，给我讲中国历史朝代更替","中国历代王朝更替，不要只讲宋朝","An overview of Chinese dynasties"]) {
      expect(scope(request)).toMatchObject({kind:"timeline",survey:true,dynasticSurvey:true});
      const instructions=storyInstruction(request,directBrief(request),20);
      expect(instructions).toContain("dynastic succession across eras");
      expect(instructions).not.toMatch(/one dated turning point|one recurring case|same case|choose the scope/i);
    }
  });

  it("respects requested intervals, examples, questions, comparisons and later edits",()=>{
    expect(scope(prompt,"颜色改成水墨风").dynasticSurvey).toBe(true);
    expect(scope(prompt,"只讲靖康之变")).toEqual({kind:"focus"});
    expect(scope("以一袋税粮为例讲中国王朝更替").kind).toBe("focus");
    expect(scope("中国王朝为什么更替？").kind).toBe("focus");
    expect(scope("比较汉朝和唐朝").kind).toBe("compare");
    expect(scope("Overview of renewable energy")).toMatchObject({kind:"overview",survey:true});
    expect(scope(prompt,"从宋到清讲一遍")).toMatchObject({kind:"timeline",dynasticSurvey:false});
    for (const request of ["从宋到清的中国王朝更替","中国明清王朝更替","罗马历史演变","Chinese dynasties from Song to Qing","逐字照读中国王朝更替的文稿"]) {
      expect(scope(request).dynasticSurvey).not.toBe(true);
    }
    expect(editorialScope([author(prompt),{role:"assistant",text:"只讲宋金"},{...author("只看开封"),scene:2}])).toEqual(scope(prompt));
    expect(editorialScope([author(prompt)],true).survey).toBeFalsy();
    for (const zh of [true,false]) expect(templateStructure({genre:"history"},zh).direction).not.toMatch(/具体时间点|a specific date/);
  });

  it("only requests coverage metadata for surveys and keeps the shared tools immutable",()=>{
    const fields=(text,outlining)=>animationTools("html","plan",false,false,outlining,scope(text))[0].function.parameters;
    expect(fields(prompt,true).required).toContain("coverage");
    expect(fields(prompt,false).properties.coverage).toBeDefined();
    expect(fields(prompt,false).required).not.toContain("coverage");
    expect(fields("只讲靖康之变",true).properties.coverage).toBeUndefined();
  });

  it("does not accept one episode as a national survey even when relabeled",()=>{
    const wrong=outline(tax,["北宋","临安","宋金"]);
    const result=call("write_story",wrong);
    expect(result.problem).toMatch(/scope mismatch/i);
    expect(result.changes.size).toBe(0);
    expect(repairDecision({rejections:1},result).pause).toBe("ANIMATION_PLAN_REVIEW");
    expect(call("write_story",wrong,new Map(),scope(prompt,"只讲北宋灭亡后宋金并立")).planned).toBe(true);
    const padded=[...tax,"秦汉、隋唐、宋元明清。"];
    expect(call("confirm_script",{title:"中国王朝更替",coverage:["北宋","明清"],scenes:shots(padded)}).problem).toMatch(/scope mismatch/i);
    const disguised=shots(tax).map(s=>({...s,visualSummary:arc.join(""),intent:"秦汉到明清"}));
    expect(call("confirm_script",{coverage,scenes:disguised}).question).toBeUndefined();
  });

  it("checks the assembled script against the accepted outline, not replacement labels",()=>{
    const result=call("write_story",outline(arc));
    const draft=readPlan(result.changes,true);
    expect(draft.story.coverage).toEqual(coverage);
    const scenes=shots(arc);
    const batch=call("confirm_script",{more:true,scenes:scenes.slice(0,2)},save(draft));
    expect(batch.planned).toBe(true);
    const partial=save(readPlan(batch.changes,true));
    expect(timeline(partial)).toEqual([]);
    const missing=scenes.slice(2).map(s=>s.beat===3?{...s,scriptText:"分开的线重新汇合。"}:s);
    const rejected=call("confirm_script",{coverage:["秦","明清"],scenes:missing},partial);
    expect(rejected.problem).toContain("隋朝");
    expect(rejected.changes.size).toBe(0);
    const complete=call("confirm_script",{scenes:scenes.slice(2)},partial);
    expect(complete.status).toBe("waiting_input");
    expect(editorPlan(filmSpec(complete.question.plan,{portable:true})).story.coverage).toEqual(coverage);
  });

  it("allows direct, silent and continuous surveys, including legacy unapproved outlines",()=>{
    expect(call("confirm_script",{scenes:shots(arc)}).status).toBe("waiting_input");
    const legacy={draft:true,story:{...outline(tax),coverage:undefined},scenes:[]};
    expect(scriptOutline(legacy,scope(prompt))).toBeUndefined();
    expect(scriptOutline({...legacy,partial:true},scope(prompt))).toBe(legacy.story);
    expect(scriptOutline(legacy,scope("讲宋金并立"))).toBe(legacy.story);
    for (const scenes of [shots(arc),shots([arc.join("")]),shots(arc).map(s=>({...s,scriptText:""}))]) {
      expect(call("confirm_script",{coverage,scenes},save(legacy)).status).toBe("waiting_input");
    }
  });

  it("requires real body coverage beyond history without applying survey rules to a specific case",()=>{
    const energy=scope("可再生能源概览");
    expect(()=>checkCoverage(energy,["风能","光伏"],["风能推动叶轮","风能发电"])).toThrow(/光伏/);
    expect(()=>checkCoverage(energy,["风能","光伏"],["介绍发电","风能和光伏"])).toThrow(/spread/i);
    expect(checkCoverage(energy,["风能","光伏"],["风能推动叶轮","光伏把光能转化为电能"])).toEqual(["风能","光伏"]);
    expect(checkCoverage(scope("只讲风能"),null,["风能"])).toBeUndefined();
  });
});
