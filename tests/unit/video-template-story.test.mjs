import {describe,expect,it} from "vitest";
import {baseEdition,filmTemplates,recipeDraft,redraftFilm} from "../../src/lib/video/film-templates.js";
import {compileFilm,filmPreview} from "../../src/lib/video/film-art.js";
import {filmSpec,editorPlan,SPEC_FILE} from "../../src/lib/video/film-spec.js";
import {assignBeats,storyPlan} from "../../src/lib/video/film-story.js";
import {directBrief} from "../../src/lib/video/animation-director.js";
import {templateFocus,syncTemplateAction} from "../../src/lib/video/template-motion.js";
import {changeChart,remixDefaults} from "../../src/lib/video/film-remix.js";
import {changeVariables,variableDefaults} from "../../src/lib/video/film-variables.js";
import {checkProject,readPlan,scenePath,timedTemplateFiles} from "../../src/lib/domain/studio/animation-project.js";

const find=id=>filmTemplates.find(item=>item.id===id);
const videos=filmTemplates.filter(item=>item.kind==="html");

describe("Template storyboards",()=>{
  it.each(videos)("binds both languages of $id to the same spec in previews and copies",item=>{
    for (const zh of [true,false]) {
      const options=remixDefaults(item,zh);
      const {plan,parts}=compileFilm(item,zh,options);
      const preview=filmPreview(baseEdition(item),zh,{},options);
      const spec=filmSpec(plan,{portable:true});
      expect(preview.story).toEqual(spec.story);
      expect(JSON.parse(preview.sources[SPEC_FILE]).story).toEqual(spec.story);
      expect(storyPlan(spec.story)).toEqual(spec.story);
      expect(spec.story.beats).toHaveLength(options.shots.length);
      expect(spec.purpose).toBe(spec.story.takeaway);
      expect(spec.audioPlan.voiceover).toBe(false);
      expect(spec.production).toBeUndefined();
      expect(spec.scenes.map(s=>s.scriptText)).toEqual(options.shots.map(s=>s.narration));
      expect(editorPlan(filmSpec(plan)).story).toEqual(spec.story);
      expect(()=>assignBeats(plan.scenes,plan.story)).not.toThrow();
      for (const [i,s] of spec.scenes.entries()) {
        expect(s.beat).toBe(i+1);
        expect(s.scriptText).toContain(s.focusPhrase);
        expect(s.animation).toContain(s.focusPhrase);
        expect(s.intent).toBeTruthy();
        if (i<spec.scenes.length-1) expect(s.handoff).toBeTruthy();
        expect(s.acceptance).toContain(spec.story.beats[i].proof);
        expect(s.visualSummary).toBe(spec.story.beats[i].proof);
        expect(templateFocus(plan.scenes[i])).toBeTruthy();
      }
      const files=new Map([[SPEC_FILE,JSON.stringify(filmSpec(plan))]]);
      parts.forEach((p,i)=>files.set(scenePath(i+1),JSON.stringify(p)));
      expect(()=>checkProject({kind:"html",promptDuration:options.duration},files)).not.toThrow();
      expect(Object.keys(recipeDraft(item,zh,true)).sort()).toEqual(["direction","style"]);
    }
  });

  it("leaves standalone loops unvoiced and outside the storyboard format",()=>{
    for (const item of filmTemplates.filter(item=>item.kind==="svg")) {
      const preview=filmPreview(item,true);
      expect(preview.svg).toBe(true);
      expect(preview.story).toBeUndefined();
      expect(preview.sources).toBeUndefined();
      expect(preview.scenes).toEqual([]);
    }
  });

  it.each([
    ["song",{year:"1908",names:["甲","乙","丙"],event:"同期对照"},"1908"],
    ["fraction",{parts:12,take:8},"2/3"],
    ["fraction",{parts:5,take:2},"2/5"],
    ["rain",{lines:["好！","好！","好！"],weather:"snow"},"好！"],
    ["waves",{product:"Studio",benefit:"Focus"},"Focus"],
    ["rings",{values:[100,0,28],source:"Walk"},"28%"],
    ["gauge",{values:[83,0,50],source:"Build"},"50%"],
    ["ranked",{values:[35,35,0],source:"Survey"},"35%"],
  ])("uses the current %s variables in the script and the plan",(id,changes,expected)=>{
    const item=find(id);
    for (const zh of [true,false]) {
      const variant={...variableDefaults(id,zh),...changes};
      const draft=changeVariables(remixDefaults(item,zh),variant,zh);
      const {plan}=compileFilm(item,zh,draft);
      expect(JSON.stringify(plan.story)).toContain(expected);
      expect(plan.scenes.every(s=>s.focusPhrase && s.narration.includes(s.focusPhrase))).toBe(true);
      if (id==="song") expect(JSON.stringify(plan.story)).not.toMatch(/1050|北宋|Western Xia/);
      if (id==="ranked") expect(plan.story.takeaway).toContain(zh?"并列":"tie");
      const transfer=redraftFilm(item,zh,draft);
      expect(transfer.material.text).toContain(plan.story.question);
      if (changes.source) expect(transfer.material.text).toContain(changes.source);
      expect(transfer.template).toBeNull();
      expect(transfer.manualDuration).toBe(false);
    }
  });

  it("handles zero spread, tied maxima and manual copy without inheriting a finding",()=>{
    const item=find("pulse");
    for (const zh of [true,false]) {
      const base=remixDefaults(item,zh);
      const chart={values:Array(12).fill(9),unit:"kg",source:"Inventory"};
      const draft=changeChart(base,chart,zh);
      const {plan}=compileFilm(item,zh,draft);
      expect(plan.story.takeaway).toContain("0 kg");
      expect(plan.story.beats[1].proof).toContain("12");
      expect(JSON.stringify(plan.story)).not.toMatch(/237|千瓦时|evening/);
      draft.shots[0].narration="An entirely new question";
      const custom=compileFilm(item,zh,{...draft,story:plan.story});
      expect(custom.plan.story).toBeUndefined();
      expect(custom.scenes.every(s=>!s.beat && !s.focusPhrase)).toBe(true);
      expect(custom.scenes[0].narration).toBe(draft.shots[0].narration);
      expect(redraftFilm(item,zh,draft).material.text).not.toContain(plan.story.question);
    }
  });

  it("keeps numbers in titles out of the automatic duration and cut parser",()=>{
    const item=find("stick-timer"),draft=remixDefaults(item,true);
    draft.title="两分钟学会 7 个分镜";
    const brief=redraftFilm(item,true,draft);
    expect(brief.material.text.split("\n")[0]).toBe(draft.title);
    expect(directBrief(brief.prompt).requested).toBeNull();
    expect(directBrief(brief.prompt).requestedShots).toBeUndefined();
    expect(brief.shots).toBeUndefined();
  });

  it("detaches the old argument after a structural edit but preserves timing-only edits",()=>{
    const {plan}=compileFilm(find("fraction"));
    const [a,b,c]=plan.scenes;
    for (const scenes of [[b,a,c],[a,c],[a,a,b,c],[a,{...b,narration:"New script"},c]]) {
      const spec=filmSpec({...plan,scenes});
      expect(spec.story).toBeUndefined();
      expect(spec.scenes.every(row=>!row.beat && !row.focusPhrase && !row.handoff)).toBe(true);
      expect(spec.production.templateStory).toBeUndefined();
    }
    expect(filmSpec({...plan,scenes:[{...a,duration:7.3},b,c]}).story).toEqual(plan.story);
  });

  it("moves the authored action with a measured cue and keeps the camera and manual timing",()=>{
    const item=find("market");
    const {plan,parts}=compileFilm(item,true);
    const files=new Map([[SPEC_FILE,JSON.stringify(filmSpec(plan))]]);
    parts.forEach((p,i)=>files.set(scenePath(i+1),JSON.stringify(p)));
    const recorded=readPlan(files);
    const scene=recorded.scenes[0],length=scene.duration;
    const before=parts[0].tracks.find(t=>t.target===".door");
    Object.assign(scene,{voiceId:"take",voiceDuration:length*.55,voiceTiming:{
      kind:"sentence",marks:[[5,.08],[Array.from(scene.narration).length,1]]}});
    const updated=new Map([...files,...timedTemplateFiles(files,recorded)]);
    const part=JSON.parse(updated.get(scenePath(1)));
    const after=part.tracks.find(t=>t.target===".door");
    expect(after.start).toBeLessThan(before.start);
    expect(after.duration).toBe(before.duration);
    expect(part.tracks.find(t=>t.target===".plate")).toEqual(parts[0].tracks.find(t=>t.target===".plate"));
    expect(()=>checkProject({kind:"html",promptDuration:item.duration},updated)).not.toThrow();
    const manual=structuredClone(parts[0]);
    syncTemplateAction(item.id,{...scene,manualMotion:true},manual);
    expect(manual).toEqual(parts[0]);
    syncTemplateAction(item.id,{...scene,focusPhrase:"missing"},manual);
    expect(manual).toEqual(parts[0]);
  });
});
