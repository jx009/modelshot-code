import {describe,expect,it} from "vitest";
import {filmSpec,editorPlan} from "../../src/lib/video/film-spec.js";
import {shotCaptions} from "../../src/lib/video/animation-director.js";
import {prepareManuscript,intactManuscript} from "../../src/lib/video/manuscript.js";
import {applyToolCalls,MANIFEST,projectMode,readPlan} from "../../src/lib/domain/studio/animation-project.js";
import {animationTools} from "../../src/lib/domain/studio/animation-tools.js";
import {manuscriptDirection} from "../../src/lib/domain/studio/manuscript-plan.js";

const session={kind:"html",version:1,promptDuration:60,promptRatio:"16:9",direction:{continuous:true,flexible:true,voiced:true,voiceInputs:62,outputBudget:8192}};
const filesFor=plan=>new Map([[MANIFEST,JSON.stringify(filmSpec(plan))]]);
function draft(text,extra={}) {
  const {source}=prepareManuscript({mode:"exact",text,locks:[],level:"rewrite",name:"private.txt",...extra});
  return filesFor({draft:true,manuscript:source,scenes:[]});
}
function call(files,scenes,more=false,project=session) {
  const args={title:"原稿",summary:"全片",style:"水墨",scenes,more};
  return applyToolCalls(project,{tool_calls:[{id:"c",function:{name:"confirm_script",arguments:JSON.stringify(args)}}]},files,false);
}
const shot=(sourcePart,scriptText="不应覆盖原稿")=>({title:"第"+sourcePart+"镜",visualSummary:"镜头向前推进",scriptText,sourcePart,durationSec:1});

describe("manuscript directing contract",()=>{
  it("only requests source fields on the manuscript tool",()=>{
    const required=source=>animationTools("html","plan",false,false,false,undefined,source)[0].function.parameters.properties.scenes.items.required;
    expect(required(true)).toContain("sourcePart");
    expect(required(false)).not.toContain("sourcePart");
  });
  it("saves a prefix, continues at the next source range, and keeps text and captions exact",()=>{
    const text="  序章，第一站。\r\n\r\n第二站？\n尾声！";
    const files=draft(text);
    expect(call(files,[shot(1)],true).problem).toContain("small");
    const first=call(files,[shot(1)],true,{...session,direction:{...session.direction,retryBatch:true}});
    expect(first.problem).toBeUndefined();
    expect(first.planned).toBe(true);
    const prefix=readPlan(first.changes,true);
    prefix.scenes[0].shotId="first";
    const next=filesFor(prefix);
    expect(projectMode(session,next)).toBe("plan");
    expect(manuscriptDirection(prefix,session.direction)).toContain("part 2");
    expect(call(next,[shot(1),shot(2)]).problem).toBeTruthy();
    const result=call(next,[shot(2),shot(3)]);
    expect(result.problem).toBeUndefined();
    const plan=result.question.plan;
    expect(plan.scenes[0].shotId).toBe("first");
    expect(intactManuscript(plan.manuscript,plan.scenes)).toBe(true);
    const spec=filmSpec(plan);
    expect(spec.fullScript).toBe(text);
    expect(spec.scenes.map(s=>s.scriptText).join("")).toBe(text);
    expect(editorPlan(spec).manuscript.text).toBe(text);
    expect(shotCaptions(plan.scenes[0],1080).map(c=>c.text).join("")).toBe("序章，第一站。");
    expect(call(filesFor(plan),[shot(1,"替换")]).problem).toContain("Preserve");
  });
  it("retains intentional repeated lines and English whitespace",()=>{
    const original="Wait.  \nWait.  \nWait.";
    const plan=call(draft(original),[shot(1),shot(2),shot(3)]).question.plan;
    expect(filmSpec(plan,{portable:true}).fullScript).toBe(original);
  });
  it("rejects a missing, repeated, reversed or unnumbered source part",()=>{
    const files=draft("秦汉。\n隋唐。\n明清。");
    for (const scenes of [[shot(1)],[shot(1),shot(3)],[shot(1),shot(1)],[shot(2),shot(1)],[shot(undefined)]]) {
      const result=call(files,scenes);
      expect(result.question).toBeUndefined();
      expect(result.changes.size).toBe(0);
      expect(result.problem).toBeTruthy();
    }
  });
  it("accepts outline expansion while preserving locked lines and private input",()=>{
    const files=draft("秦汉的演变\n隋唐的统一\n明清交替",{mode:"guided",level:"expand",locks:[2]});
    const result=call(files,[shot(1,"秦汉更替，"),shot(1,"讲讲制度的变化。"),shot(2,"更改"),shot(3,"最后看明清两代。")]);
    expect(result.problem).toBeUndefined();
    const plan=result.question.plan;
    expect(plan.scenes[2].narration).toBe("隋唐的统一\n");
    expect(plan.scenes.map(row=>row.sourcePart)).toEqual([1,1,2,3]);
    const exported=JSON.stringify(filmSpec(plan,{portable:true}));
    expect(exported).not.toContain("private.txt");
    expect(exported).not.toContain("秦汉的演变");
  });
  it("checks an overview across dynasties even when the script uses a topical term",()=>{
    const files=draft("中国王朝历史更替",{mode:"guided",level:"expand"});
    const director={...session,direction:{...session.direction,subjectScope:{kind:"timeline",survey:true,dynasticSurvey:true}}};
    expect(call(files,[shot(1,"中国王朝的历史，今天只讲北宋税粮。")],false,director).problem).toContain("Scope mismatch");
    expect(call(files,[shot(1,"中国王朝从秦到汉。"),shot(1,"隋唐结束长期分裂。"),shot(1,"明朝之后是清朝。")],false,director).status).toBe("waiting_input");
  });
  it("rejects an unrelated anecdote and a changed date",()=>{
    const files=draft("秦汉更替\n1127 年的历史",{mode:"guided"});
    expect(call(files,[shot(1,"一袋税粮。"),shot(2,"1127 年的历史。")]).problem).toContain("key term");
    expect(call(files,[shot(1,"秦汉更替。"),shot(2,"1128 年的历史。")]).problem).toContain("number");
    expect(call(files,[shot(1,"秦汉更替。"),shot(2,"1127 年的历史。")]).status).toBe("waiting_input");
  });
});
