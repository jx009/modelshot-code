import {describe,expect,it} from "vitest";
import {applyNarration,approveWriting,narrationResult,supplyManuscript,writingStart} from "../../src/lib/domain/studio/narration-workflow.js";
import {narrationTurn} from "../../src/lib/domain/studio/narration-direction.js";
import {exactRequest} from "../../src/lib/domain/studio/writing-brief.js";
import {directBrief} from "../../src/lib/video/animation-director.js";
import {editorPlan,filmSpec} from "../../src/lib/video/film-spec.js";
import {placeRecording} from "../../src/lib/video/film-pacing.js";
import {prepareManuscript} from "../../src/lib/video/manuscript.js";
import {planSeconds} from "../../src/lib/video/shot-plan.js";
import {board,brief,copy,pictures,rules} from "../fixtures/timed-storyboard.mjs";

const meta={title:"面团为什么会变大",intent:"讲清面团变大的原因",audience:"大众",voice:"自然",language:"zh-CN",genre:"tutorial"};
const sound={voice:{mode:"library",id:"v"},music:"original",effects:true,captions:"outline",tone:"auto"};
const context=extra=>({followups:[],sound,flexible:true,seconds:60,voiced:true,voiceInputs:62,ratio:"9:16",sessionId:"local",availableStyles:[],autoApprove:false,outputBudget:8000,...extra});
const text=copy.join("\n");
function begin(raw,manuscript,options) {
  const source=manuscript && prepareManuscript({mode:"guided",level:"auto",text:manuscript,locks:[],name:""}).source;
  return {draft:true,scenes:[],orientation:"portrait",writing:writingStart(raw,source,{seconds:60,flexible:true,manual:[],quick:false,research:false,style:"",limit:400,...options})};
}
const plan=(start,args,extra)=>applyNarration(start,"plan_narration",{...meta,kind:"source",storyboard:"visual",instructions:[],basis:"",beats:[],omissions:[],...args},context(extra));
const saved=result=>editorPlan(JSON.parse(result.changes.get("spec.json")));
function ask(start,extra) {
  const {messages:[system,user],tools}=narrationTurn(start,context(extra));
  return {system:system.content,data:JSON.parse(user.content),fields:tools[0].function.parameters.properties};
}
const exact={treatment:"verbatim",basis:"严格照原稿配音",controls:{duration:"50秒"},seconds:50};
const beats=pictures.map((_,i)=>({role:"evidence",point:"观点"+(i+1),proof:"画面"+(i+1),facts:[],cue:i+1}));

describe("a storyboard beside the manuscript",()=>{
  it("tells the planner which lines are pictures, and changes nothing for other input",()=>{
    const {system,data,fields}=ask(begin(brief,text));
    expect(data.storyboard.cues).toEqual(pictures.map((picture,i)=>({cue:i+1,time:board[i].match(/^.+?秒/u)[0],picture})));
    expect(data.requirements).toBe(rules);
    expect(data.blocks.map(block=>block.text).join("")).toBe(text);
    expect(system).toContain("The seconds are approximate");
    expect(system).toContain("auto by substance");
    expect(fields).toHaveProperty("storyboard");
    const plain=ask(begin("讲讲面团为什么会变大，50秒左右"));
    expect(plain.system).not.toContain("storyboard");
    expect(plain.data).not.toHaveProperty("storyboard");
    expect(plain.fields).not.toHaveProperty("storyboard");
    expect(plain.fields.beats.items.properties).not.toHaveProperty("cue");
  });
  it.each([
    ["in two fields",begin(brief,text),{}],
    ["with 50 seconds picked by hand",begin(brief,text,{flexible:false,seconds:50}),{flexible:false,seconds:50}],
    ["in one paste",begin(brief+"\n原稿：\n"+text),{},{kind:"mixed",instructions:[{block:1,text:rules+"\n"},{block:1,text:"原稿：\n"}]}]
  ])("reads only the manuscript, shows each picture on its line and lets the voice set the length %s",(_,start,extra,args)=>{
    const result=plan(start,{...exact,...args},extra);
    const {plan:film}=result.question,{storyboard}=film.writing.meta;
    expect(film.scenes.map(s=>s.narration).join("").trim()).toBe(text);
    expect(film.scenes.map(s=>s.description)).toEqual(pictures);
    expect(film.scenes.map(s=>s.storyCue.ids)).toEqual([[1],[2],[3],[4],[5],[6]]);
    expect(film.scenes.every(s=>s.authorVisual)).toBe(true);
    expect(storyboard).toMatchObject({natural:true,target:50});
    expect(film.autoDuration).toBe(true);
    expect(result.duration).toBeUndefined();
    expect(result.usagePatch.flexible).toBe(true);
    // Later turns get the film-wide rules, never a second copy of the times.
    expect(result.brief).toContain(board[0]);
    expect(result.guidance).not.toMatch(/\d+–\d+秒/u);
    // Recordings of other lengths move the cuts, and no take changes speed.
    const takes=[3.1,6,5.2,9.3,7.7,3.2];
    let total=planSeconds(film.scenes);
    film.scenes.forEach((scene,i)=>{
      const fit=placeRecording(film,scene,takes[i],total);
      expect(fit.tempo ?? 1).toBe(1);
      scene.duration+=fit.extend;
      total+=fit.delta;
      expect(scene.duration-takes[i]).toBeGreaterThanOrEqual(0);
      expect(scene.duration-takes[i]).toBeLessThan(.5);
    });
  });
  it("treats one shot per paragraph as a rule, never as a film of one shot",()=>{
    for (const text of ["每段对应一个镜头","每段原稿一镜","一段一镜","1 shot per paragraph"]) expect(directBrief(text).requestedShots).toBeUndefined();
    for (const [text,count] of [["一镜到底",1],["只用一个镜头",1],["每条视频6个镜头",6],["共8镜",8]]) expect(directBrief(text).requestedShots).toBe(count);
    const paste=text+"\n"+rules+"每段对应一个镜头。\n"+board.join("\n"),directions=[{block:7,text:rules+"每段对应一个镜头。\n"}];
    const start=begin(paste);
    const block=ask(start).data.blocks.find(row=>row.text.startsWith("竖版")).id;
    for (const count of [undefined,6]) {
      const film=plan(start,{...exact,kind:"mixed",instructions:directions.map(row=>({...row,block})),controls:{shots:"每段对应一个镜头"},count}).question.plan;
      expect(film.scenes.map(s=>s.narration).join("").trim()).toBe(text);
      expect(film.scenes.map(s=>s.description)).toEqual(pictures);
      expect(film.writing.meta.settings.count).toBe(count);
    }
  });
  it("asks for the author's own request only where the words are not already marked as spoken",()=>{
    // A model that followed both rules at once used to lose a paid step here.
    const paste=ask(begin(text+"\n"+rules+"\n"+board.join("\n"))).system;
    expect(paste).toContain("mixed for both. Quote the directions, and any request for the exact wording in basis");
    expect(paste).not.toContain("kind source and treatment verbatim with an empty basis");
    expect(()=>plan(begin(brief,text),{...exact,basis:""})).toThrow("positive request");
  });
  it("follows the planner where the words and pictures are unevenly spread",()=>{
    const film=blocks=>plan(begin(brief,copy.slice(0,3).join("\n")),{...exact,cues:blocks.map((block,i)=>({cue:i+1,block}))}).question.plan;
    const early=film([1,1,1,1,2,3]);
    expect(early.scenes.map(s=>s.storyCue.ids)).toEqual([[1,2,3,4],[5],[6]]);
    expect(early.scenes[0].description).toBe(pictures.slice(0,4).join("\n"));
    // Two pictures over one passage change between its sentences.
    const even=film([1,1,2,2,3,3]);
    expect(even.scenes.map(s=>s.storyCue.ids)).toEqual([[1,2],[3],[4],[5,6]]);
    for (const {scenes} of [early,even]) expect(scenes.map(s=>s.narration).join("").trim()).toBe(copy.slice(0,3).join("\n"));
  });
  it("keeps the lines and drops the marks when the manuscript repeats the times",()=>{
    const start=begin(brief,copy.map((line,i)=>board[i].match(/^.+?秒/u)[0]+"："+line).join("\n"));
    expect(start.writing.input.source.text).toBe(text);
  });
});

describe("narration inside the storyboard",()=>{
  const labelled=`做一条产品视频，不要真人。\n\n【镜头1】0-5秒\n画面：杯子特写\n旁白：第一口冰水，你喝对了吗？\n\n【镜头2】5-9秒\n画面：手拿起杯子\n旁白：无\n\n【镜头3】9-15秒\n画面：产品全景\n旁白：慢一点，更好喝。`;
  it("speaks exactly the labelled lines and shows the silent picture with its neighbor",()=>{
    const start=begin(labelled);
    expect(ask(start).data.storyboard.narration).toEqual([{cue:1,text:"第一口冰水，你喝对了吗？"},{cue:3,text:"慢一点，更好喝。"}]);
    // An empty narration cell is about one shot, not a request for a silent film.
    const {usagePatch,question:{plan:film}}=plan(start,{treatment:"verbatim",controls:{noVoice:"旁白：无"}});
    expect(film.scenes.map(s=>s.narration.trim())).toEqual(["第一口冰水，你喝对了吗？","慢一点，更好喝。"]);
    expect(film.scenes.flatMap(s=>s.description.split("\n"))).toEqual(["杯子特写","手拿起杯子","产品全景"]);
    expect(usagePatch.sound.voice.mode).toBe("library");
    expect(film.writing.meta.brief).toBe("做一条产品视频，不要真人。");
  });
  it("reads a timed script without its time marks",()=>{
    const start=begin(copy.map((line,i)=>board[i].match(/^.+?秒/u)[0]+"："+line).join("\n"));
    const film=plan(start,{storyboard:"spoken",treatment:"verbatim"}).question.plan;
    expect(film.scenes.map(s=>s.narration).join("").trim()).toBe(text);
    expect(film.writing.meta.storyboard).toBeUndefined();
  });
});

it("keeps a long direction whole and says how long one may be",()=>{
  // An answer slightly over the limit used to lose its shots without a word,
  // so the author paid for the same directions twice.
  const start=begin(brief,text),film=approveWriting(plan(start,exact).question.plan);
  const board=ask(film);
  expect(board.system).toContain("animation 320, handoff 100, style 300, each visualDirection field and layout 240. A little more is fine");
  // Seconds guessed here would not match the voice recorded later.
  expect(board.system).toContain("spoken words each action goes with instead of seconds");
  const long="水滴先贴着外壁长大，随后画面暂停。".repeat(26).slice(0,430),wide="左侧杯内，右侧空气，最右边留白。".repeat(16).slice(0,250);
  const shots=pictures.map((_,i)=>({number:i+1,visualSummary:"概述",layout:wide,animation:long,handoff:"接到下一镜"}));
  const staged=saved(applyNarration(film,"stage_narration",{style:"纸上插画",visualDirection:{layout:wide},scenes:shots},context()));
  expect(staged.writing.stage).toBe("done");
  expect(staged.visualDirection.layout).toBe(wide);
  for (const scene of staged.scenes) expect(scene).toMatchObject({animation:long,layout:wide});
  const huge={style:"纸上插画",scenes:[{...shots[0],animation:long.repeat(3)}]};
  // The size is a target. Three times over is still kept in full.
  expect(saved(applyNarration(film,"stage_narration",huge,context())).scenes[0].animation).toBe(long.repeat(3));
  const runaway={style:"纸上插画",scenes:[{...shots[0],animation:long.repeat(5)}]};
  expect(()=>applyNarration(film,"stage_narration",runaway,context())).toThrow("Paragraph 1: animation has 2150 characters. Keep it under 2000.");
});

it("plays this site's real pages for a shot that walks through its own controls",()=>{
  const path="依次点亮“来塔绘梦 → HTML 视频（多镜头讲解）→ 添加原稿 → 智能创作”，演示放入科普原文。";
  const lines=copy.map((line,i)=>i===2?"打开来塔绘梦，选多镜头讲解，点添加原稿，把这篇科普文放进去。创作方式选智能创作。":line).join("\n");
  const staged=request=>{
    const film=approveWriting(plan(begin(request,lines),exact).question.plan);
    const shots=pictures.map((_,i)=>({number:i+1,visualSummary:"概述",animation:"动作",handoff:"接到下一镜"}));
    return saved(applyNarration(film,"stage_narration",{style:"纸上插画",scenes:shots},context({request})));
  };
  const request=[rules+"原文题名《面团为什么会变大？》。",...board.map((line,i)=>i===2?line.match(/^.+?秒/u)[0]+path:line)].join("\n");
  const film=staged(request);
  expect(film.scenes.map(scene=>scene.tour)).toEqual([undefined,undefined,
    {steps:["site","html","manuscript","source","writing","auto"],text:"面团为什么会变大？"},undefined,undefined,undefined]);
  // The drawing is still directed, and the recognised path survives a save.
  expect(film.scenes[2]).toMatchObject({animation:"动作",description:path});
  expect(editorPlan(JSON.parse(JSON.stringify(filmSpec(film)))).scenes[2].tour).toEqual(film.scenes[2].tour);
  // The author's own wish for a schematic wins.
  expect(staged(request.replace("中文科普。","中文科普。操作部分画成简化流程示意。")).scenes.some(scene=>scene.tour)).toBe(false);
});

describe("a storyboard without a manuscript",()=>{
  const story={kind:"topic",treatment:"create",question:"面团为什么会变大？",takeaway:"酵母会呼气。",thread:"一团面",beats};
  it("asks once for a missing manuscript, then reads what the author sends",()=>{
    const start=begin(brief),args={...meta,kind:"topic",storyboard:"visual",instructions:[],treatment:"verbatim",basis:"严格照原稿配音",beats:[],omissions:[]};
    const reply={message:{tool_calls:[{id:"a",function:{name:"plan_narration",arguments:JSON.stringify(args)}}]}};
    const answer=(draft,extra)=>narrationResult(draft,narrationTurn(draft,context(extra)),reply,context(extra),JSON.parse);
    const first=answer(start);
    expect(first).toMatchObject({status:"waiting_input",question:{kind:"question",wants:"manuscript",options:["按分镜写旁白"]}});
    expect(first.changes.size).toBe(0);
    const declined=answer(start,{clarifications:[{question:first.question.text,answer:"按分镜写旁白"}]});
    expect(declined).toMatchObject({status:"running",problem:expect.stringContaining("treatment create")});
    // The reply is the manuscript. No model has to find it among directions.
    for (const reply of [text,"原稿如下：\n"+text,"这是我的稿子："+text]) {
      const supplied=supplyManuscript(start,reply),{data}=ask(supplied);
      expect(data).toMatchObject({preSeparated:true,requirements:rules});
      expect(data.blocks.map(block=>block.text).join("")).toBe(text);
      expect(data.storyboard.cues.map(cue=>cue.picture)).toEqual(pictures);
      const film=plan(supplied,exact).question.plan;
      expect(film.scenes.map(s=>s.narration).join("").trim()).toBe(text);
      expect(film.scenes.map(s=>s.description)).toEqual(pictures);
    }
  });
  it("reads a manuscript it asked for word for word, whatever the planner prefers",()=>{
    const supplied=supplyManuscript(begin(brief),text),{system,fields,data}=ask(supplied);
    expect(fields.treatment.enum).toEqual(["verbatim"]);
    expect(system).toContain("to be read word for word");
    expect(data).not.toHaveProperty("exactWording");
    // A small model once chose to rewrite here, with its own beats.
    const film=plan(supplied,{treatment:"adapt",beats}).question.plan;
    expect(film.manuscript).toMatchObject({mode:"exact",editorial:{treatment:"verbatim"}});
    expect(film.scenes.map(s=>s.narration).join("").trim()).toBe(text);
    expect(film.scenes.map(s=>s.description)).toEqual(pictures);
    // The author can still change their mind on the approval page.
    const followups=["改得口语一点"],later=ask(supplied,{followups});
    expect(later.fields.treatment.enum).toContain("polish");
    const facts=beats.map((beat,i)=>({...beat,facts:[{blocks:[i+1],meaning:"要点",kind:"fact"}]}));
    const next=saved(plan(supplied,{treatment:"adapt",question:"面团为什么会变大？",takeaway:"酵母放出气体",thread:"从揉面到出炉",beats:facts},{followups}));
    expect(next.writing).toMatchObject({stage:"write",meta:{method:"adapt"}});
  });
  it("points the planner at an explicit request to read the manuscript as written",()=>{
    const {data,system}=ask(begin(brief,text));
    expect(exactRequest(brief)).toBe(data.exactWording);
    expect(brief).toContain(data.exactWording);
    expect(system).toContain("exactWording is the author's own request");
    const free=ask(begin(brief.replace(data.exactWording,"意思对就行"),text));
    expect(free.data).not.toHaveProperty("exactWording");
    expect(free.system).not.toContain("exactWording");
    for (const line of ["严格依原稿配音字幕","照着稿子念就行","一字不改地念出来","不要改我的文案","Read my script exactly."]) expect(exactRequest("语速自然，"+line)).toBe(line);
    for (const line of ["不要照着稿子念","不用严格按原稿念，意思对就行","按照原稿的意思改写成口播","严格按照原稿生成视频","不要修改原文的事实","字幕逐字出现","Do not read it verbatim."]) expect(exactRequest(line)).toBeUndefined();
  });
  it.each(["你帮我写吧","没有原稿，你按分镜写一段就行，语气轻松一点，面向第一次揉面的人，不要太专业，也不要太长，谢谢","一团面，放着放着怎么就变大了？"])("lets the planner judge a reply that may not be the manuscript: %s",reply=>{
    const {data}=ask(supplyManuscript(begin(brief),reply));
    expect(data.preSeparated).toBe(false);
    expect(data.blocks[0].text.startsWith(reply.slice(0,8))).toBe(true);
    expect(data.blocks.filter(block=>block.cue).map(block=>block.text.trim())).toEqual(board);
  });
  it("writes to the pictures, and never reads the pictures or times aloud",()=>{
    const draft=saved(plan(begin("做一条竖版视频",brief),story));
    const {data,system}=ask(draft);
    expect(data.storyboard).toEqual(pictures.map((picture,i)=>({beat:i+1,picture,seconds:[4,8,11,12,9,6][i]})));
    expect(data.wantedSeconds).toBe(50);
    expect(JSON.stringify(data)).not.toContain(board[1]);
    expect(system).toContain("Never pad or trim");
    const write=lines=>applyNarration(draft,"write_narration",{paragraphs:lines.map((line,i)=>({beat:i+1,text:line}))},context());
    expect(()=>write([pictures[0],...copy.slice(1)])).toThrow("reads the storyboard aloud");
    expect(()=>write(["0–4秒，看这团面。",...copy.slice(1)])).toThrow("reads the storyboard aloud");
    // A slogan may be on screen and spoken.
    const next=saved(write([...copy.slice(0,5),"记住一句话，酵母会呼气。"]));
    const film=applyNarration(next,"review_narration",{changes:[],checks:[],note:"通顺"},context()).question.plan;
    expect(film.scenes.map(s=>s.description)).toEqual(pictures);
    expect(film.autoDuration).toBe(true);
  });
  it("does not take a length or a setting from a single picture",()=>{
    const {meta:kept}=saved(plan(begin(brief),{...story,controls:{duration:"9:16、50秒"},seconds:9})).writing;
    expect(kept.settings).toEqual({});
    expect(kept.storyboard).toMatchObject({natural:true,target:50});
  });
  it("uses the storyboard as the clock when the film has no voice",()=>{
    const silent=rules.replace("严格照原稿配音，不要朗读分镜说明。","不要配音，不要字幕。")+"\n"+board.join("\n");
    const result=plan(begin(silent),{...story,controls:{noVoice:"不要配音",noCaptions:"不要字幕"}});
    expect(result.usagePatch).toMatchObject({flexible:false,storyPass:false,nativeVoice:false});
    expect(result.duration).toBe(50);
    expect(result.brief).toContain(board[5]);
    expect(result.guidance).toBeUndefined();
    const captioned=saved(plan(begin(silent),{...story,controls:{noVoice:"不要配音"}}));
    const options=context({voiced:false,flexible:false,seconds:50});
    const next=saved(applyNarration(captioned,"write_narration",{paragraphs:copy.map((line,i)=>({beat:i+1,text:line}))},options));
    const film=applyNarration(next,"review_narration",{changes:[],checks:[],note:"通顺"},options).question.plan;
    expect(planSeconds(film.scenes)).toBeCloseTo(50);
    expect(film.scenes[2].duration).toBeGreaterThan(film.scenes[0].duration);
  });
  it("keeps the ordinary route when the planner finds no storyboard",()=>{
    const film=saved(plan(begin(brief),{...story,storyboard:"none",beats:beats.map(({cue,...beat})=>({...beat,point:beat.point+cue}))}));
    expect(film.writing.meta.storyboard).toBeUndefined();
  });
});
