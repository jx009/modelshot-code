import {afterEach,describe,expect,it,vi} from "vitest";
import {filmSpec,editorPlan} from "../../src/lib/video/film-spec.js";
import {shotCaptions} from "../../src/lib/video/animation-director.js";
import {prepareManuscript,intactManuscript,spokenSeconds} from "../../src/lib/video/manuscript.js";
import {applyToolCalls,MANIFEST,projectMode,publicUsage,readPlan,STALL_THRESHOLD} from "../../src/lib/domain/studio/animation-project.js";
import {animationTools} from "../../src/lib/domain/studio/animation-tools.js";
import {bindManuscript,manuscriptContext,manuscriptDirection,planAdaptation,reopenManuscript} from "../../src/lib/domain/studio/manuscript-plan.js";
import {animationCatalog,createAnimationSession,controlAnimation,narrateAnimation,postAnimationMessage,stepAnimationSession} from "../../src/lib/domain/studio/animation-agent.js";
import {illustrationChannels} from "../../src/lib/domain/studio/illustration-jobs.js";
import {artEstimate} from "../../src/lib/video/illustrations.js";
import {studioRequestId} from "../../src/lib/domain/studio/jobs.js";
import {imagePreview} from "../../src/lib/domain/assets/preview.js";
import {editableShots} from "../../src/lib/video/shot-plan.js";
import {applySuggestions,editParagraph} from "../../src/lib/video/script-editor.js";
import {brief as timed,copy as spokenLines,pictures,rules} from "../fixtures/timed-storyboard.mjs";

const fake=vi.hoisted(()=>({db:{},provider:vi.fn(),debit:vi.fn(),sound:vi.fn(),config:vi.fn()}));
vi.mock("../../src/lib/prisma.js",()=>({prisma:fake.db}));
vi.mock("../../src/lib/domain/studio/providers.js",()=>({
  capabilities:async()=>({tools:[{id:"generate",cost:3,available:true},{id:"edit",cost:4,available:true}]}),
  studioConfig:fake.config,imageClient:()=>({chat:{completions:{create:fake.provider}}})
}));
vi.mock("../../src/lib/domain/studio/animation-sound.js",()=>({
  validateSound:vi.fn(),preflightSpeech:vi.fn(),speak:fake.sound,animationVoiceLibrary:vi.fn(async()=>[{provider:"test",textLimit:180}])
}));
vi.mock("../../src/lib/domain/studio/animation-debit.js",()=>({debitAnimation:fake.debit}));
vi.mock("../../src/lib/domain/billing/ledger.js",()=>({lockUser:async()=>({id:"author"}),usageSummary:async()=>({credits:200})}));
vi.mock("../../src/lib/domain/studio/animation-render.js",()=>({rendererEnabled:()=>false,renderProject:vi.fn()}));
vi.mock("../../src/lib/domain/studio/animation-stock.js",()=>({searchPhotos:vi.fn()}));
vi.mock("../../src/lib/domain/studio/speech-review.js",()=>({reviewSpeech:vi.fn()}));
vi.mock("../../src/lib/domain/assets/preview.js",()=>({imagePreview:vi.fn()}));
vi.mock("../../src/lib/infra/storage/s3.js",()=>({objectStorage:()=>({put:vi.fn()})}));
vi.mock("../../src/lib/domain/studio/music-library.js",()=>({activeTrack:vi.fn()}));
vi.mock("../../src/lib/domain/studio/media-inspect.js",()=>({inspectMediaBytes:vi.fn()}));
vi.mock("../../src/lib/creation/access.js",()=>({assertCreationAccess:vi.fn(),getCreationEnv:vi.fn()}));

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
  it("does not reject a script for how much of a broad subject it covers",()=>{
    const files=draft("中国王朝历史更替",{mode:"guided",level:"expand"});
    const director={...session,direction:{...session.direction,subjectScope:{kind:"timeline",survey:true,dynasticSurvey:true}}};
    expect(call(files,[shot(1,"中国王朝的历史，今天只讲北宋税粮。")],false,director).problem || "").not.toContain("Scope mismatch");
    expect(call(files,[shot(1,"中国王朝从秦到汉。"),shot(1,"隋唐结束长期分裂。"),shot(1,"明朝之后是清朝。")],false,director).status).toBe("waiting_input");
  });
  it("rejects an unrelated anecdote and a changed date",()=>{
    const files=draft("秦汉更替\n1127 年的历史",{mode:"guided"});
    expect(call(files,[shot(1,"一袋税粮。"),shot(2,"1127 年的历史。")]).problem).toContain("key term");
    expect(call(files,[shot(1,"秦汉更替。"),shot(2,"1128 年的历史。")]).problem).toContain("number");
    expect(call(files,[shot(1,"秦汉更替。"),shot(2,"1127 年的历史。")]).status).toBe("waiting_input");
  });
});

describe("article to script",()=>{
  const project={...session,outlining:true,direction:{...session.direction,subjectScope:{kind:"source",adaptation:"auto"}},
    messages:[{role:"user",text:"请根据我的日记做个总结，整理成一篇完整的口播。"}]};
  const files=draft("作者做了 13 次观察。\n无关的开场白。\n其中 5 次下雨。",{mode:"guided",level:"auto"});
  const idea={role:"example",point:"记录天气",proof:"翻开我的日记",details:[{part:3,phrase:"5 次下雨"},{part:1,phrase:"13 次观察"}]};
  const argsFor=extra=>({question:"下雨多吗？",takeaway:"这只是我的观察。",thread:"我的日记",intent:"保留亲历和观察中的数字",
    treatment:"adapt",basis:"",beats:[idea],omissions:[{parts:[2],reason:"与本次观察无关"}],...extra});
  function outline(extra={}) {
    const args=argsFor(extra);
    return applyToolCalls(project,{tool_calls:[{id:"story",function:{name:"write_story",arguments:JSON.stringify(args)}}]},files,false);
  }
  it("grounds an abridged script in reordered passages and stages it across shots",()=>{
    const tool=animationTools("html","plan",false,false,true,project.direction.subjectScope,true)[0];
    expect(tool.function.parameters.properties.beats.items.required).toContain("details");
    expect(tool.function.parameters.required).toContain("treatment");
    expect(tool.function.parameters.properties.treatment.enum).toContain("verbatim");
    expect(animationTools("html","plan",false,false,true,{adaptation:"summary"},true)[0].function.parameters.properties.treatment.enum).not.toContain("verbatim");
    const staging=animationTools("html","plan",false,false,false,project.direction.subjectScope,true)[0];
    expect(staging.function.parameters.properties.scenes.items.required).toContain("beat");
    const result=outline();
    expect(result.problem).toBeUndefined();
    const saved=readPlan(result.changes,true);
    expect(saved.manuscript.citations).toEqual([[3,1]]);
    expect(saved.story.beats[0].line).toBeUndefined();
    expect(manuscriptContext(saved.manuscript,saved.story)).toContain("无关的开场白");
    expect(manuscriptDirection(saved,project.direction)).toContain("FULL narration");
    const rows=["我的 13 次观察里，","有 5 次下雨。"].map((scriptText,i)=>({...shot(i+1,scriptText),beat:1}));
    const staged=call(filesFor(saved),rows,false,{...project,outlining:false});
    expect(staged.problem).toBeUndefined();
    const plan=staged.question.plan;
    expect(plan.scenes.map(s=>s.sourceParts)).toEqual([[1],[3]]);
    const spec=filmSpec(plan,{portable:true});
    expect(spec.fullScript).toBe("我的 13 次观察里，有 5 次下雨。");
    expect(JSON.stringify(spec)).not.toContain("无关的开场白");
    expect(JSON.stringify(spec)).not.toContain("与本次观察无关");
    expect(call(filesFor(saved),[{...rows[0],scriptText:"临时换稿。"}]).problem).toContain("missing details");
    expect(call(filesFor(saved),[{...rows[0],scriptText:"我的13次观察里，有10次下雨。"}]).problem).toContain("numbers");
  });
  it("rejects missing passages, fabricated numbers, conflicting omissions and ungrounded short forms",()=>{
    const detail=(part,phrase)=>outline({beats:[{...idea,details:[{part,phrase}]}]});
    expect(detail(1,"10 次观察").problem).toContain("numbers");
    expect(detail(4,"下雨").problem).toContain("source passages");
    expect(outline({omissions:[]}).problem).toContain("Missing source passages 2");
    expect(outline({omissions:[{parts:[1],reason:"略"}]}).problem).toContain("already accounted");
    expect(outline({treatment:"digest",basis:"只要摘要"}).problem).toContain("basis");
    expect(outline({treatment:"verbatim",basis:"其中 5 次下雨。",beats:[],omissions:[]}).problem).toContain("basis");
  });
  it("routes an explicit model decision to real locked text, and restores auto on re-planning",()=>{
    const before=readPlan(files,true).manuscript;
    const args=argsFor({treatment:"verbatim",basis:"照着我的日记念",beats:[],omissions:[]});
    const decision=planAdaptation(before,args,project.direction,60,[{role:"user",text:"请照着我的日记念。"}]);
    expect(decision.story).toBeUndefined();
    expect(decision.manuscript.mode).toBe("exact");
    expect(reopenManuscript(decision.manuscript)).toEqual(before);
    const result=call(filesFor({draft:true,scenes:[],...decision}),[shot(1),shot(2),shot(3)]);
    expect(result.problem).toBeUndefined();
    expect(intactManuscript(result.question.plan.manuscript,result.question.plan.scenes)).toBe(true);
    expect(result.question.plan.scenes.every(s=>s.verbatim)).toBe(true);
    expect(()=>planAdaptation(before,args,{...project.direction,flexible:false},1,[{role:"user",text:args.basis}])).toThrow("cannot fit");
    const digest=planAdaptation(before,argsFor({treatment:"digest",basis:"只讲最重要的数字"}),project.direction,60,[{role:"user",text:"只讲最重要的数字"}]);
    expect(digest.manuscript.editorial.treatment).toBe("digest");
    expect(()=>planAdaptation({...before,level:"summary"},args,project.direction,60,[{role:"user",text:args.basis}])).toThrow("treatment");
    expect(planAdaptation(before,argsFor({treatment:"polish",beats:[],omissions:[]}),project.direction,60).manuscript.level).toBe("polish");
  });
  it("resumes a pre-upgrade summary with its original spoken wording",()=>{
    const {source}=prepareManuscript({mode:"guided",level:"summary",text:"原始日记。"});
    const story={beats:[{line:"当时只说了这一句。"}]};
    const bind=line=>bindManuscript({...source,citations:[[1]]},[{beat:1,narration:line}],false,project.direction,60,story);
    expect(()=>bind(story.beats[0].line)).not.toThrow();
    expect(()=>bind("改错了。")).toThrow("exact line");
  });
  it("normalizes thousands separators without joining neighboring numbers or English words",()=>{
    const {source}=prepareManuscript({mode:"guided",level:"summary",text:"调查人数分别是 100，200 和 1,000。"});
    const adapt=phrase=>planAdaptation(source,argsFor({beats:[{...idea,details:[{part:1,phrase}]}],omissions:[]}),project.direction,60);
    const {manuscript:cited,story}=adapt("Now here are 1000 replies.");
    const stage=lines=>bindManuscript(cited,lines.map(narration=>({beat:1,narration})),false,{flexible:true},60,story);
    expect(()=>stage(["Now here","are 1000 replies."])).not.toThrow();
    expect(()=>stage(["Nowhere are 1000 replies."])).toThrow("missing details");
    for (const line of ["100 人。","200 人。"]) {
      expect(()=>adapt(line)).not.toThrow();
    }
    for (const line of ["100200 人。","100% 的人。"]) {
      expect(()=>adapt(line)).toThrow("numbers");
    }
  });
  it("continues an unfinished idea without losing the source map or repeating an earlier line",()=>{
    const saved=readPlan(outline().changes,true);
    const retry={...project,outlining:false,direction:{...project.direction,retryBatch:true}};
    const first={...shot(1,"我的 13 次观察里，"),beat:1};
    const prefix=call(filesFor(saved),[first],true,retry);
    expect(prefix.problem).toBeUndefined();
    const draft=readPlan(prefix.changes,true);
    expect(draft.partial).toBe(true);
    expect(call(filesFor(draft),[first],false,retry).problem).toBeTruthy();
    const second={...shot(2,"有 5 次下雨。"),beat:1};
    const full=call(filesFor(draft),[second],false,retry);
    expect(full.problem).toBeUndefined();
    expect(full.question.plan.scenes.map(s=>s.sourceParts)).toEqual([[1],[3]]);
  });
});

// Exercise the same queue, lease and settlement path the studio uses with a
// single in-memory user, no actual providers, media, database or network.
async function reviewSession() {
  vi.clearAllMocks();
  const channel={name:"editor",kind:"openai",model:"script",studioCapability:"animation",scope:"public",apiKeyEnc:"fixture",
    apiKey:"fixture",baseURL:"https://example.invalid",animationMinBalance:1,animationMaxOutputTokens:2500,
    animationPricing:{inputTokensPer1M:5,cachedInputTokensPer1M:1,outputTokensPer1M:10}};
  const scenes=[{shotId:"s",title:"开场",description:"展开日记",narration:"最早的稿件。",duration:5,transition:"cut"}];
  const proposal={role:"assistant",kind:"script",id:"review",plan:{title:"日记",scenes,autoDuration:true}};
  const project={id:"p",kind:"html",promptRatio:"16:9",promptDuration:5,currentVersion:1,messages:[{role:"user",text:"讲一个故事"},proposal]};
  const run={id:"r",sessionId:"p",version:1,status:"waiting_input",eventSequence:4,updatedAt:new Date(1000),lockedUntil:null,
    transcript:[{role:"assistant",tool_calls:[{id:"pending",function:{name:"confirm_script",arguments:"{}"}}]}]};
  const files=filesFor({...proposal.plan,draft:true});
  const db=fake.db;
  const save=({data})=>{
    if (data.eventSequence?.increment) data={...data,eventSequence:run.eventSequence+data.eventSequence.increment};
    Object.assign(run,data,{updatedAt:new Date(run.updatedAt.getTime()+1)});
    return {count:1};
  };
  Object.assign(db,{
    $transaction:fn=>fn(db),
    $queryRaw:async()=>[],systemConfig:{findMany:async()=>[]},
    modelProvider:{findMany:async()=>[{name:channel.name,config:JSON.stringify(channel)}]},
    animationSession:{findFirst:async()=>project,update:vi.fn(({data})=>Object.assign(project,data))},
    animationRun:{findFirst:async()=>({...run}),findUnique:async()=>({status:run.status}),update:vi.fn(save),updateMany:vi.fn(save)},
    animationFile:{findMany:async()=>[...files].map(([path,content])=>({path,content})),createMany:vi.fn()},
    animationCharge:{findUnique:async()=>null,create:vi.fn()},
    videoOperation:{create:vi.fn(async()=>({id:"op"})),updateMany:vi.fn(async()=>({count:1})),update:vi.fn()}
  });
  fake.config.mockResolvedValue({animationChannel:channel});
  fake.debit.mockResolvedValue([]);
  const [{terms}]=await animationCatalog("author");
  run.tokenUsage={channel:channel.name,terms,credits:3,duration:5,flexible:true};
  const data={sessionId:"p",runId:"r",steps:4,revision:1000,text:"说得更直接",rows:editableShots([{...scenes[0],narration:"我已经改过这段稿子。"}])};
  return {db,project,run,data,files};
}

describe("automatic writing across production steps",()=>{
  it.each(["adapt","verbatim"])("plans, writes and reopens the whole source for %s",async treatment=>{
    const {db,project,run,files,data}=await reviewSession();
    const text="我在山里住了 13 天。\n其中 5 天下雨。\n这只是我个人的记录。";
    const exact=treatment==="verbatim";
    const brief=exact?"请照稿念，不必替我总结。":"总结优化成口播，把来龙去脉讲清楚，不要照稿念。";
    const source=prepareManuscript({mode:"guided",level:"auto",text}).source;
    files.set(MANIFEST,JSON.stringify(filmSpec({draft:true,scenes:[],manuscript:source})));
    db.animationFile.createMany.mockImplementation(({data})=>data.forEach(row=>files.set(row.path,row.content)));
    project.messages=[{role:"user",text:brief}];
    run.status="running";
    run.transcript=[{role:"user",content:brief}];
    Object.assign(run.tokenUsage,{manuscriptChannel:"editor",storyPass:true,quotedSeconds:5});
    const respond=(name,args)=>fake.provider.mockResolvedValueOnce({id:name,usage:{prompt_tokens:800,completion_tokens:100},
      choices:[{finish_reason:"tool_calls",message:{tool_calls:[{id:name,function:{name,arguments:JSON.stringify(args)}}]}}]});
    respond("write_story",{treatment,intent:"还原观察中的经历和限定条件",basis:exact?"照稿念":"",omissions:[],
      question:"这段经历能说明什么？",takeaway:"只反映了这几天的天气。",thread:"一本日记",
      beats:exact?[]:[{role:"example",point:"住在山里的经历",proof:"划出日历上的下雨天",details:[{part:1,phrase:"13 天"},{part:2,phrase:"5 天下雨"}]},
        {role:"resolution",point:"局限性",proof:"镜头拉远，展示记录的范围",details:[{part:3,phrase:"个人的记录"}]}]});
    await stepAnimationSession("author",data);
    const planning=fake.provider.mock.calls[0][0];
    expect(planning.tools[0].function.name).toBe("write_story");
    expect(planning.messages.at(-1).content).toContain("我在山里住了");
    expect(planning.messages.at(-1).content).not.toContain("durationSec");
    expect(readPlan(files,true).manuscript.editorial.treatment).toBe(treatment);
    expect(run.status).toBe("running");
    respond("confirm_script",{title:"天气日记",style:"水墨",summary:"天气观察",scenes:exact?[shot(1),shot(2),shot(3)]:[
      {...shot(1,"我在山里一共住了 13 天，日记上记着有 5 天下雨。"),beat:1},
      {...shot(2,"这只是我个人的记录，不能代表山里一整年的天气。"),beat:2}]});
    await stepAnimationSession("author",{...data,steps:5});
    const writing=fake.provider.mock.calls[1][0];
    expect(writing.tools[0].function.name).toBe("confirm_script");
    expect(writing.messages.at(-1).content).toContain("我在山里住了");
    const plan=project.messages.at(-1).plan;
    expect(run.status).toBe("waiting_input");
    expect(plan.manuscript.text).toBe(text);
    expect(project.promptDuration).toBeGreaterThan(5);
    expect(intactManuscript(plan.manuscript,plan.scenes)).toBe(exact);
    expect(fake.provider).toHaveBeenCalledTimes(2);
    expect(db.animationCharge.create).toHaveBeenCalledTimes(2);
    await postAnimationMessage("author",{sessionId:"p",runId:"r",steps:6,revision:run.updatedAt.getTime(),text:"重新编排，保留数字"});
    const draft=readPlan(files,true);
    expect(draft.story).toBeUndefined();
    expect(draft.manuscript.editorial).toBeUndefined();
    expect(draft.manuscript).toMatchObject({text,level:"auto",mode:"guided"});
    expect(fake.sound).not.toHaveBeenCalled();
  });
});

describe("server-directed narration before visual production",()=>{
  afterEach(()=>vi.useRealTimers());
  const order="帮我基于这篇文章，做一个视频，需要你对这篇文章进行总结，优化后做出来哈，而不是原封不动按照原文：\n\n";
  const article="大家好，我是小 Love。去年开始写观察日记。\n记录了 13 天，有 5 天下雨。\n雨后等了 30 秒，窗外一片静音。这只是我的个人观察。";
  const raw=order+article;
  const planning={kind:"mixed",instructions:[{block:1,text:order}],treatment:"adapt",basis:"",
    title:"一本日记能说明什么",intent:"用第一人称讲清这次观察的局限",audience:"普通读者",voice:"有现场感的第一人称",
    language:"zh-CN",genre:"memoir",question:"山里总是下雨吗？",thread:"日记里的记录",takeaway:"短期观察不能预测长期天气。",omissions:[],
    beats:[{role:"example",point:"日记和天气",proof:"翻到有雨滴的日历页",facts:[
      {blocks:[2],kind:"experience",meaning:"小 Love 去年开始记录"},
      {blocks:[3],kind:"example",meaning:"13 天有 5 天下雨"}]},
      {role:"resolution",point:"样本范围",proof:"拉远到整年的日历",facts:[
        {blocks:[4],kind:"qualification",meaning:"雨后观察是个人经历"}]}]};
  const paragraphs=[{beat:1,text:"我是小 Love，去年开始记日记。13 天里，5 天下雨。"},
    {beat:2,text:"看来这里经常下雨。"}];
  const review={changes:[{beat:2,paragraphs:["雨后四周安静下来。","这只是我那几天看到的，说明不了一整年的天气。"],reason:"保留个人观察的边界"}],
    checks:[{facts:[1],paragraph:1,excerpt:"去年开始记日记"},{facts:[2],paragraph:1,excerpt:"13 天里，5 天下雨"},
      {facts:[3],paragraph:3,excerpt:"只是我那几天看到的"}],note:"保留日记数字，收窄了结论。"};
  const art=number=>({number,visualSummary:"日记翻到第"+number+"页",animation:"雨点依次落下",handoff:"保持日历位置",composition:"timeline",scriptText:"篡改原话",duration:99});
  async function start(prompt=raw,options={}) {
    const {db,project,run,files}=await reviewSession();
    fake.provider.mockReset();
    db.animationFile.createMany.mockImplementation(({data})=>data.forEach(row=>files.set(row.path,row.content)));
    let created=false;
    db.animationRun.findFirst=async()=>created?{...run}:null;
    db.animationSession.create=async({data})=>Object.assign(project,data);
    db.animationRun.create=async({data})=>{created=true;return Object.assign(run,data,{eventSequence:0,status:"running"});};
    const sound={voice:{mode:"off"},effects:true,captions:"outline",music:"original",tone:"auto"};
    const input={kind:"html",duration:60,ratio:"16:9",prompt,model:"editor",terms:run.tokenUsage.terms,flexible:true,
      sound,autoApprove:true,storyPass:true,background:true,writing:{consent:true,manual:[]},...options};
    const {sessionId}=await createAnimationSession("author",input,"first");
    const cursor=()=>({sessionId,runId:run.id,steps:run.eventSequence});
    const step=async(name,args,finish_reason="tool_calls")=>{
      const message=name?{tool_calls:[{id:name+run.eventSequence,function:{name,arguments:JSON.stringify(args)}}]}:{content:args};
      fake.provider.mockResolvedValueOnce({id:name,usage:{prompt_tokens:800,completion_tokens:100},
        choices:[{finish_reason,message}]});
      await stepAnimationSession("author",{...cursor(),workerRevision:run.updatedAt.getTime()});
      return fake.provider.mock.calls.at(-1)?.[0];
    };
    const answer=async data=>postAnimationMessage("author",{...cursor(),revision:run.updatedAt.getTime(),...data});
    return {db,project,run,files,step,answer,input,sessionId,sound};
  }
  it.each([
    ["auto:lesson","ruler","ruler"],["auto:map","ruler","night-map"],["nodes","cursor","nodes"],["","cursor","cursor"]
  ])("keeps the %s style through writing, approval and resumed storyboards",async(style,templateId,expected)=>{
    const {run,db,files,step,answer,sound,project}=await start(raw,{style});
    const call=await step("plan_narration",{...planning,templateId});
    if (style.startsWith("auto:")) {
      expect(call.messages[0].content).toContain(expected+"=");
      expect(call.messages[0].content).not.toContain("cursor=");
    }
    const snapshot=readPlan(files,true).styleTemplate;
    expect(snapshot?.id).toBe(expected);
    await step("write_narration",{paragraphs,more:false});
    await step("review_narration",review);
    const plan=project.messages.at(-1).plan;
    expect(plan.styleTemplate).toEqual(snapshot);
    const script=editableShots(plan.scenes);
    await answer({text:"确认脚本",approve:true,sound,script});
    const one=await step("stage_narration",{style:"换成全白",visualDirection:{colors:{background:"#ffffff"}},scenes:[art(1)]});
    expect(one.messages[0].content).toContain(snapshot.motion);
    const two=await step("stage_narration",{scenes:[art(2),art(3)]});
    expect(two.messages[0].content).toContain(snapshot.anchor);
    const result=readPlan(files);
    expect(result.visualDirection.colors.background).toBe(snapshot.palette.paper);
    expect(result.styleTemplate).toEqual(snapshot);
    expect(result.scenes.map(s=>s.narration)).toEqual(script.map(s=>s.narration));
    expect(run.status).toBe("running");
    expect(db.animationCharge.create).toHaveBeenCalledTimes(5);
  });
  it("resumes each paid checkpoint, repairs an incomplete review and stages only approved speech",async()=>{
    const {db,project,run,files,step,answer,input,sessionId,sound}=await start();
    expect(await createAnimationSession("author",input,"first")).toEqual({sessionId});
    await expect(createAnimationSession("author",{...input,prompt:raw+"!"},"first")).rejects.toMatchObject({code:"IDEMPOTENCY_CONFLICT"});
    expect(JSON.stringify(run.transcript)).not.toContain("观察日记");
    const plan=await step("plan_narration",planning);
    expect(JSON.parse(plan.messages[1].content).blocks.map(b=>b.text).join("")).toBe(raw);
    expect(readPlan(files,true).manuscript?.text,project.messages.at(-1).problem).toBe(article);
    expect(run.tokenUsage).toMatchObject({autoApprove:false,researchPending:false,flexible:true,background:true,writingStage:"write"});
    expect(project.messages[0].text).toBe(order.trim());
    const first=await step("write_narration",{paragraphs:paragraphs.slice(0,1),more:true});
    expect(first.tools[0].function.name).toBe("write_narration");
    expect(JSON.stringify(first.tools)).not.toMatch(/visualSummary|durationSec/);
    expect(readPlan(files).scenes).toEqual([]);
    const second=await step("write_narration",{paragraphs:paragraphs.slice(1),more:false});
    expect(JSON.parse(second.messages[1].content).firstNew).toBe(2);
    expect(run.tokenUsage.writingStage).toBe("review");
    const fresh=await step("review_narration",{...review,checks:review.checks.slice(0,2)});
    expect(fresh.messages.map(m=>m.role)).toEqual(["system","user"]);
    expect(fresh.messages[1].content).toContain("观察日记");
    expect(run.tokenUsage.writingProblem).toContain("missing facts");
    expect(readPlan(files,true).writing.paragraphs).toEqual(paragraphs);
    const retry=await step("review_narration",review);
    expect(retry.messages[0].content).toContain("missing facts");
    expect(run.status,project.messages.at(-1).problem).toBe("waiting_input");
    const proposal=project.messages.at(-1).plan;
    expect(proposal.writing.review.checked).toBe(3);
    expect(proposal.scenes).toHaveLength(3);
    const script=editableShots(proposal.scenes);
    script[1].description="雨水顺着屋檐滑下来";
    script[1].handoff="镜头随水滴落到下一页";
    script[2].narration="这只是我的个人经历。";
    script[2].duration=spokenSeconds(script[2].narration);
    await answer({text:"确认脚本",approve:true,sound,script});
    expect(run.tokenUsage).toMatchObject({writingStage:"board",voicePending:false,flexible:true});
    const direction=await step("stage_narration",{style:"水墨",scenes:[art(1)]});
    expect(direction.messages[1].content).toContain("这只是我的个人经历。");
    expect(JSON.stringify(direction.messages)).not.toContain("观察日记");
    expect(readPlan(files).writing.next).toBe(2);
    const finish=await step("stage_narration",{scenes:[art(2),art(3)]});
    expect(JSON.parse(finish.messages[1].content).next).toBe(2);
    const complete=readPlan(files);
    expect(complete.scenes.map(s=>[s.shotId,s.narration,s.duration])).toEqual(script.map(s=>[s.shotId,s.narration,s.duration]));
    expect(complete.scenes[1].description).toBe(script[1].description);
    expect(complete.scenes[1].handoff).toBe(script[1].handoff);
    expect(complete.story).toBeUndefined();
    expect(complete.writing.stage).toBe("done");
    expect(JSON.stringify(filmSpec(complete,{portable:true}))).not.toMatch(/观察日记|instructions|writing|sourceParts/);
    expect(db.animationCharge.create).toHaveBeenCalledTimes(7);
    expect(fake.sound).not.toHaveBeenCalled();
  });
  const voiced={voice:{mode:"library",provider:"test",id:"speaker",cost:2,quote:"offer"},effects:true,captions:"outline",music:"original",tone:"auto"};
  it.each(["matched","text fallback","wrong tool fallback","exact"])("approves a screenshot script (%s) and begins storyboarding before recording",async mode=>{
    const id="asset_calendar_00001";
    fake.db.asset={findMany:async()=>[{id,width:1280,height:720}],findFirst:async()=>({id})};
    fake.db.assetReference={createMany:vi.fn()};
    imagePreview.mockResolvedValue(Buffer.from("local-preview"));
    const screens={consent:true,items:[{id,name:"calendar.png"}]};
    const matched=mode==="matched" || mode==="exact";
    const manuscript=mode==="exact"?{mode:"exact",level:"rewrite",name:"",text:article,locks:[],ranges:[],consent:true}:undefined;
    const {step,run,project,files,answer,db}=await start(manuscript?"按原文配图":raw,{screens,sound:voiced,autoApprove:false,manuscript});
    await step("describe_screens",{screens:[{image:1,kind:"interface",device:"desktop",page:"日历",summary:"日记",
      controls:[{label:"记录",role:"button",box:[200,300,100,60]}]}]});
    await step("plan_narration",planning);
    if (!manuscript) {
      await step("write_narration",{paragraphs});
      await step("review_narration",review);
    }
    expect(run.tokenUsage.writingStage).toBe("match");
    if (matched) await step("assign_screens",{shots:[{paragraph:1,steps:[{image:1,control:1,action:"click"}]}]});
    else {
      for (let i=0;i<2;i++) await step(null,"无法匹配截图。","stop");
      if (mode==="text fallback") await step(null,"无法匹配截图。","stop");
      else await step("describe_screens",{screens:[]});
    }
    expect(run).toMatchObject({status:"waiting_input",tokenUsage:{writingStage:"approval"}});
    const question=project.messages.at(-1);
    expect(question).toMatchObject({kind:"script",tools:["assign_screens"]});
    const pending=run.transcript.at(-1).tool_calls?.[0];
    expect(question.plan.scenes[0].replay.steps[0].image).toBe(id);
    const script=editableShots(question.plan.scenes);
    const box=[.1,.2,.3,.1];
    if (manuscript) expect(script.map(s=>s.narration).join("")).toBe(article);
    if (matched) script[0].replay={boxes:[box]};
    const approval={text:"确认脚本，开始制作",approve:true,sound:voiced,script,voiceAmount:script.length*2};
    const charges=db.animationCharge.create.mock.calls.length;
    await answer(approval);
    if (matched) expect(run.transcript.at(-1)).toMatchObject({role:"tool",tool_call_id:pending.id});
    else expect(run.transcript.at(-1)).toEqual({role:"user",content:approval.text});
    expect(run).toMatchObject({status:"running",tokenUsage:{writingStage:"board",voicePending:false,voiceLead:true}});
    expect(db.animationCharge.create).toHaveBeenCalledTimes(charges);
    await expect(answer(approval)).rejects.toMatchObject({code:"ANIMATION_RUN_BUSY"});
    const next=await step("stage_narration",{style:"水墨",scenes:script.map((_,i)=>art(i+1))});
    expect(next.tools[0].function.name).toBe("stage_narration");
    expect(readPlan(files).scenes[0].replay.steps[0]).toMatchObject(matched?{image:id,action:"click",box}:{image:id});
    if (manuscript) expect(readPlan(files).scenes.map(s=>s.narration).join("")).toBe(article);
    expect(run.tokenUsage).toMatchObject({writingStage:"done",voicePending:true});
    expect(fake.sound).not.toHaveBeenCalled();
  });
  it("rejects an ordinary script without an outstanding approval call",async()=>{
    const {run,data:{rows,...request},db}=await reviewSession();
    run.transcript=[];
    await expect(postAnimationMessage("author",{...request,approve:true,script:rows})).rejects.toMatchObject({code:"ANIMATION_RUN_BUSY"});
    expect(run.status).toBe("waiting_input");
    expect(db.animationFile.createMany).not.toHaveBeenCalled();
  });
  const instruction="标题可选，正文不要有任何更改：";
  const verbatim={...planning,instructions:[{block:1,text:instruction}],basis:"正文不要有任何更改",treatment:"verbatim",beats:[]};
  it("picks an exhausted old run up again by itself and then recovers its full long manuscript",async()=>{
    const original=("这是一行完整的文章，结尾保留原来的问号？\n").repeat(142);
    const {step,run,project,answer,files,sessionId}=await start(instruction+original,{duration:600,sound:voiced});
    Object.assign(run.tokenUsage,{stalled:10,planDraft:JSON.stringify(verbatim),writingProblem:"Ask the author to adjust the voice or duration. Never shorten a verbatim manuscript."});
    const cursor={runId:run.id,sessionId,steps:run.eventSequence};
    await stepAnimationSession("author",{...cursor,workerRevision:run.updatedAt.getTime()});
    // Nothing is handed to the author. The step is scheduled again with a
    // fresh budget, and no request is sent before that time.
    expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{stalled:0,background:true,autoResume:{count:1,code:"ANIMATION_NO_PROGRESS"}}});
    expect(run.tokenUsage.retryAt).toBeGreaterThan(Date.now());
    expect(fake.provider).not.toHaveBeenCalled();
    run.tokenUsage.retryAt=0;
    await step("plan_narration",{});
    expect(run.status,run.tokenUsage.writingProblem).toBe("waiting_input");
    const question=project.messages.at(-1);
    expect(question.kind).toBe("script");
    expect(question.plan.scenes.map(s=>s.narration).join("")).toBe(original);
    expect(question.plan.scenes.length).toBeLessThanOrEqual(62);
    expect(project.promptDuration).toBeGreaterThan(600);
    expect(run.tokenUsage.stalled).toBe(0);
    expect(question.plan.scenes.every(s=>s.narration.length<=180)).toBe(true);
    await answer({text:"确认全文",approve:true,sound:voiced,script:editableShots(question.plan.scenes)});
    expect(readPlan(files).scenes.map(s=>s.narration).join("")).toBe(original);
    expect(run.tokenUsage.writingStage).toBe("board");
  });
  it("asks once for a real fixed-time conflict at no cost, then honors an explicit switch to automatic",async()=>{
    const original="这是全文，不可删减。".repeat(60);
    const {step,run,project,answer,files,db}=await start(instruction+original,{flexible:false,duration:60,sound:voiced});
    await step("plan_narration",verbatim);
    const question=project.messages.at(-1);
    expect(question).toMatchObject({kind:"question",resolutions:["verbatimAuto","condense"]});
    expect(question.text).toContain("60 秒");
    expect(run.status).toBe("waiting_input");
    expect(run.tokenUsage.credits).toBe(0);
    expect(db.videoOperation.update.mock.calls.at(-1)[0].data.agentTrace).toMatchObject({constraint:"duration",next:"clarify",noCharge:true});
    expect(db.animationCharge.create.mock.calls.at(-1)[0].data.creditsCharged).toBe(0);
    await answer({text:question.options[0]});
    expect(readPlan(files,true).writing.input).toMatchObject({autoTiming:true,keepWords:true,flexible:true,raw:instruction+original});
    await step("plan_narration",verbatim);
    expect(project.messages.at(-1).plan.scenes.map(s=>s.narration).join("")).toBe(original);
    expect(project.promptDuration).toBeGreaterThan(60);
  });
  it("reads the manuscript as written once the author chose to keep every word, whatever treatment the planner returns",async()=>{
    const original="这是全文，不可删减。".repeat(60);
    const {step,run,project,answer}=await start(instruction+original,{flexible:false,duration:60,sound:voiced});
    await step("plan_narration",verbatim);
    await answer({text:project.messages.at(-1).options[0]});
    const calls=fake.provider.mock.calls.length;
    // The choice is a fact. A planner that answers "adapt" is not sent back,
    // and nothing is rewritten.
    await step("plan_narration",{...verbatim,treatment:"adapt",basis:""});
    expect(fake.provider).toHaveBeenCalledTimes(calls+1);
    expect(run.tokenUsage.writingProblem).toBeFalsy();
    expect(project.messages.at(-1).kind).toBe("script");
    expect(project.messages.at(-1).plan.scenes.map(s=>s.narration).join("")).toBe(original);
  });
  it("keeps an over-time verbatim script private until adaptation is expressly chosen",async()=>{
    const original="甲".repeat(7000);
    const {step,run,project,answer,files}=await start(instruction+original,{duration:1800,sound:voiced});
    await step("plan_narration",{...verbatim,title:""});
    const question=project.messages.at(-1);
    expect(question).toMatchObject({kind:"question",resolutions:["condense"]});
    expect(question.text).toContain("1800 秒");
    expect(fake.provider).toHaveBeenCalledOnce();
    expect(JSON.stringify(question)).not.toContain(original);
    expect(run.tokenUsage).toMatchObject({credits:0,stalled:0});
    await answer({text:question.options[0]});
    expect(readPlan(files,true).writing.input).toMatchObject({raw:instruction+original,condense:true});
  });
  it("asks about an oversized mixed source at first identification and never retries without an answer",async()=>{
    const raw=instruction+"文".repeat(7001);
    const {step,run,sessionId,files,db,project}=await start(raw,{duration:1800});
    await step("plan_narration",verbatim);
    expect(run.status).toBe("waiting_input");
    expect(project.messages.at(-1).text).toContain("7000 字符");
    expect(readPlan(files,true).writing.input.raw).toBe(raw);
    expect(db.videoOperation.update.mock.calls[0][0].data.agentTrace).toMatchObject({constraint:"length",next:"clarify",noCharge:true});
    await stepAnimationSession("author",{runId:run.id,sessionId,steps:run.eventSequence,workerRevision:run.updatedAt.getTime()});
    expect(fake.provider).toHaveBeenCalledOnce();
  });
  it("restarts a legacy draft with 22 failed checks by itself, with a fresh budget",async()=>{
    const {step,run,sessionId}=await start(raw,{flexible:false,duration:60,sound:voiced});
    await step("plan_narration",planning);
    delete run.tokenUsage.capacityRepairs;
    delete run.tokenUsage.stepAttempts;
    Object.assign(run.tokenUsage,{stalled:22,writingProblem:"Shorten the draft at natural speed to fit the author's fixed duration."});
    const cursor={runId:run.id,sessionId,steps:run.eventSequence};
    await stepAnimationSession("author",{...cursor,workerRevision:run.updatedAt.getTime()});
    expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{stalled:0,autoResume:{count:1,code:"ANIMATION_NO_PROGRESS"}}});
    expect(fake.provider).toHaveBeenCalledOnce();
    run.tokenUsage.retryAt=0;
    const request=await step("write_narration",{paragraphs:[{beat:1,text:"字".repeat(310)}]});
    expect(JSON.parse(request.messages[1].content)).toMatchObject({firstNew:1,nextBeat:1});
    // Copy that runs past the chosen length makes the film longer at once.
    // It is not sent back to be squeezed.
    expect(run.tokenUsage).toMatchObject({stalled:0,capacityRepairs:0,flexible:true});
    expect(run.tokenUsage.retryAt).toBeFalsy();
  });
  it("keeps trying after repeated invalid planning replies, without debits or a question to the author, including legacy scripts",async()=>{
    for (const legacy of [true,false]) {
      const {step,run,project}=await start("做一期观察日记",legacy?{writing:undefined,storyPass:false}:{});
      for (let i=0;i<STALL_THRESHOLD;i++) await step(legacy?"confirm_script":"plan_narration",{});
      expect(fake.provider).toHaveBeenCalledTimes(STALL_THRESHOLD);
      // A reply the system cannot use is the system's problem. The step is
      // scheduled again with a fresh budget and nobody is asked to retry.
      expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{credits:0,stalled:0,autoResume:{count:1,code:"ANIMATION_NO_PROGRESS"}}});
      expect(run.tokenUsage.retryAt).toBeGreaterThan(Date.now());
      expect(project.messages.some(row=>row.kind==="question")).toBe(false);
    }
  });
  it("keeps a first idea that overfills a one-minute draft and lets the film run longer",async()=>{
    const {step,run,files,project}=await start(raw,{flexible:false,duration:60,sound:voiced});
    await step("plan_narration",planning);
    await step("write_narration",{paragraphs:[{beat:1,text:"雨".repeat(235)}],more:true});
    // The words are kept. The film follows them instead of a rewrite round.
    expect(readPlan(files,true).writing.paragraphs.map(p=>p.text).join("")).toBe("雨".repeat(235));
    expect(run.tokenUsage).toMatchObject({capacityRepairs:0,flexible:true,stalled:0});
    expect(readPlan(files,true).writing.extended).toBe(60);
    await step("write_narration",{paragraphs:[{beat:2,text:paragraphs[1].text}]});
    expect(run.tokenUsage.writingStage).toBe("review");
    expect(project.messages.at(-1).kind).not.toBe("question");
  });
  it("lets a draft that still cannot fit the chosen length run longer, instead of failing until the author is asked",async()=>{
    const {step,run,files,db}=await start(raw,{flexible:false,duration:60,sound:voiced});
    await step("plan_narration",planning);
    const long={paragraphs:[{beat:1,text:"长".repeat(280)}],more:true};
    // The copy is kept as written on the first reply. No round is spent
    // asking the writer to shorten it first.
    await step("write_narration",long);
    expect(run).toMatchObject({status:"running",tokenUsage:{flexible:true,capacityRepairs:0,stalled:0}});
    const saved=readPlan(files,true).writing;
    expect(saved.extended).toBe(60);
    expect(saved.paragraphs.every(p=>p.beat===1)).toBe(true);
    expect(saved.paragraphs.map(p=>p.text).join("")).toBe("长".repeat(280));
    expect(db.videoOperation.update.mock.calls.at(-1)[0].data.agentTrace).toMatchObject({extended:true,shape:{paragraphs:1,numbered:1,first:1}});
    expect(fake.provider).toHaveBeenCalledTimes(2); // One plan, one writing call.
    expect(run.tokenUsage.retryAt).toBeFalsy();
  });
  it("protects a positive exact instruction and restarts from the complete paste on a rewrite",async()=>{
    const prefix="按原稿逐字念：\n";
    const original="  第一行。\n第二行。  ";
    const {project,step,answer,run,files}=await start(prefix+original);
    await step("plan_narration",{...planning,instructions:[{block:1,text:prefix}],basis:"逐字念",treatment:"verbatim",beats:[]});
    const plan=project.messages.at(-1).plan;
    expect(run.status,project.messages.at(-1).problem).toBe("waiting_input");
    expect(plan.scenes.map(s=>s.narration).join("")).toBe(original);
    const script=editableShots(plan.scenes);
    script[0].narration="替换";
    await expect(answer({approve:true,script,text:"确认"})).rejects.toMatchObject({code:"ANIMATION_MANUSCRIPT_CHANGED"});
    await answer({text:"改成保留经历的口播稿"});
    expect(readPlan(files,true).writing.input.raw).toBe(prefix+original);
    expect(run.tokenUsage.writingStage).toBe("plan");
  });
  it("can expand a reviewed draft as a separate paid edit, then stage the accepted new paragraph",async()=>{
    const {step,project,run,files,db,answer,sessionId,sound}=await start();
    await step("plan_narration",planning);
    await step("write_narration",{paragraphs,more:false});
    await step("review_narration",review);
    const question=project.messages.at(-1);
    const rows=editableShots(question.plan.scenes);
    await controlAnimation("author",{rows,sessionId,runId:run.id,steps:run.eventSequence,revision:run.updatedAt.getTime(),
      text:"补上日记原文里没说的细节",restoreDetails:true},"suggest");
    const response=await step("suggest_copy",{intent:"restore",changes:[{number:1,text:rows[0].narration,reason:"补充时间",
      part:3,detail:"30 秒",after:[{text:"雨停后，我又等了 30 秒。",part:3,detail:"30 秒"}]}]});
    expect(response.messages[1].content).toContain("雨后等了 30 秒");
    expect(run.status).toBe("waiting_input");
    const edited=project.messages.at(-1);
    expect(edited.id).toBe(question.id);
    const accepted=applySuggestions(rows,edited.copyReview.changes,true);
    expect(accepted).toHaveLength(4);
    await answer({approve:true,text:"确认",sound,script:accepted});
    expect(readPlan(files).scenes[1].narration).toBe("雨停后，我又等了 30 秒。");
    expect(run.tokenUsage).toMatchObject({writingStage:"board",flexible:true});
    expect(db.animationCharge.create).toHaveBeenCalledTimes(4);
  });
  it("preserves manual timing and sound while applying the other confirmed directions",async()=>{
    const text="请做 20 秒的动画，不要配乐和音效："+article;
    const {step,run,project}=await start(text,{duration:40,flexible:false,writing:{consent:true,manual:["music"]}});
    await step("plan_narration",{...planning,instructions:[{block:1,text:"请做 20 秒的动画，不要配乐和音效："}],
      controls:{duration:"20 秒",noMusic:"不要配乐和音效",noEffects:"不要配乐和音效"},seconds:20,
      beats:planning.beats.map(b=>({...b,facts:b.facts.map(f=>({...f,blocks:f.blocks.map(n=>n-1)}))}))});
    expect(run.tokenUsage.sound).toMatchObject({effects:false,music:"original"});
    expect(project.promptDuration).toBe(40);
    await step("write_narration",{paragraphs,more:false});
    await step("review_narration",review);
    const board=project.messages.at(-1).plan;
    expect(board.autoDuration).toBe(false);
    expect(board.scenes.reduce((sum,row)=>sum+row.duration,0)).toBeCloseTo(40);
  });
  it("restores an omitted source example during independent review and verifies its numbers",async()=>{
    const {step,project,run}=await start(raw+"\n我还留了 42 张照片。");
    await step("plan_narration",{...planning,omissions:[{blocks:[5],reason:"暂略次要例证"}]});
    await step("write_narration",{paragraphs,more:false});
    const restored=value=>({...review,changes:[{beat:2,reason:"补回照片和局限",
      paragraphs:["我还留了 "+value+" 张照片。","这只是我那几天看到的。"]}],
      restored:[{part:4,paragraph:2,excerpt:value+" 张照片"}]});
    await step("review_narration",restored(99));
    expect(run.tokenUsage.writingProblem).toMatch(/unsupported numbers/);
    await step("review_narration",restored(42));
    const plan=project.messages.at(-1).plan;
    expect(plan.scenes[1]).toMatchObject({narration:"我还留了 42 张照片。",sourceParts:[4]});
    expect(plan.manuscript.editorial.omissions).toEqual([]);
    expect(plan.writing.input).toBeUndefined();
  });
  it("keeps a whole draft when the closing paragraph recalls an earlier figure, then verifies the additional source",async()=>{
    const {step,project,run,files,db}=await start();
    await step("plan_narration",planning);
    const closing="这 13 天有 5 天下雨，也只是我自己的观察。";
    const draft=[paragraphs[0],{beat:2,text:closing}];
    await step("write_narration",{paragraphs:draft,more:false});
    expect(run.tokenUsage.writingStage).toBe("review");
    expect(readPlan(files,true).writing.paragraphs).toEqual(draft);
    expect(readPlan(files).scenes).toEqual([]);
    const checked={...review,changes:[],checks:[...review.checks.slice(0,2),{facts:[3],paragraph:2,excerpt:"我自己的观察"}],
      restored:[{part:2,paragraph:2,excerpt:"13 天有 5 天下雨"}]};
    const request=await step("review_narration",checked);
    expect(JSON.parse(request.messages[1].content).figureChecks).toEqual([
      {paragraph:2,beat:2,figures:["13","5"],candidateParts:[2]}]);
    expect(run.status,run.tokenUsage.writingProblem).toBe("waiting_input");
    expect(project.messages.at(-1).plan.scenes[1].sourceParts).toEqual([3,2]);
    expect(db.animationCharge.create).toHaveBeenCalledTimes(3);
    expect(fake.sound).not.toHaveBeenCalled();
  });
  it("normalizes equivalent Chinese counts and percentages without borrowing a percentage as a plain number",async()=>{
    const {step,project,run}=await start(raw.replace("13 天，有 5 天下雨","十三天，有五天下雨，湿度百分之九十").replace("30 秒","一百秒"));
    await step("plan_narration",planning);
    expect(run.tokenUsage.writingStage,run.tokenUsage.writingProblem).toBe("write");
    const rows=[{beat:1,text:paragraphs[0].text+"湿度是 90% 。"},{beat:2,text:"雨后我等了 100 秒。这只是我自己的观察。"}];
    await step("write_narration",{paragraphs:rows,more:false});
    const checks=[...review.checks.slice(0,2),{paragraph:2,excerpt:"我自己的观察",facts:[3]}];
    const request=await step("review_narration",{...review,checks,changes:[{beat:1,reason:"试改",paragraphs:[rows[0].text.replace("90%","90")]}]});
    expect(JSON.parse(request.messages[1].content).figureChecks || []).toEqual([]);
    expect(run.tokenUsage.writingProblem).toMatch(/unsupported numbers/);
    await step("review_narration",{...review,checks,changes:[]});
    expect(run.status,run.tokenUsage.writingProblem).toBe("waiting_input");
    expect(project.messages.at(-1).plan.scenes.map(s=>s.narration)).toEqual(rows.map(r=>r.text));
  });
  it("reminds the editor of an unsupported figure once, then goes ahead with the editor's answer",async()=>{
    const {step,run,project,files,db}=await start();
    await step("plan_narration",planning);
    const draft=[paragraphs[0],{beat:2,text:"我等了 9876 秒，只是我那几天看到的。"}];
    await step("write_narration",{paragraphs:draft,more:false});
    expect(run.tokenUsage.writingStage).toBe("review");
    const wrong={...review,changes:[],checks:[...review.checks.slice(0,2),{facts:[3],paragraph:2,excerpt:"只是我那几天看到的"}]};
    const initial=await step("review_narration",wrong);
    expect(JSON.parse(initial.messages[1].content).figureChecks).toEqual([{paragraph:2,beat:2,figures:["9876"],candidateParts:[]}]);
    expect(run.tokenUsage.writingProblem).toMatch(/paragraph 2/i);
    expect(readPlan(files,true).writing.reviewDraft).toMatchObject({rounds:1,pendingFacts:[3]});
    expect(readPlan(files,true).writing.paragraphs).toEqual(draft);
    expect(readPlan(files).scenes).toEqual([]);
    const trace=db.videoOperation.update.mock.calls.at(-1)[0].data.agentTrace;
    expect(trace).toMatchObject({issue:"script_numbers",calls:[{name:"review_narration"}]});
    expect(publicUsage(run.tokenUsage)).toMatchObject({writingStage:"review",writingIssue:"script_numbers"});
    expect(JSON.stringify([trace,publicUsage(run.tokenUsage),filmSpec(readPlan(files,true),{portable:true})])).not.toContain("9876");
    // The reminder named the paragraph and the figure. The editor's next
    // reply settles it, and the script goes to the author without another round.
    const second=await step("review_narration",{paragraphs:review.changes[0].paragraphs,reason:"去掉原文没有的数字",
      checks:[{facts:[3],excerpt:"只是我那几天看到的"}]});
    expect(second.messages[0].content).toContain("9876");
    expect(run.status,run.tokenUsage.writingProblem).toBe("waiting_input");
    expect(publicUsage(run.tokenUsage).writingIssue).toBeUndefined();
    expect(project.messages.at(-1).plan.scenes[0].narration).toBe(paragraphs[0].text);
    expect(JSON.stringify(project.messages.at(-1).plan)).not.toContain("9876");
    expect(project.messages.at(-1).plan.writing.review.open).toBeUndefined();
    expect(fake.provider.mock.calls.map(([req])=>req.tools[0].function.name)).toEqual([
      "plan_narration","write_narration","review_narration","review_narration"]);
    expect(fake.sound).not.toHaveBeenCalled();
  });
  it("does not hold the script back when the editor keeps a figure the comparison could not match",async()=>{
    const {step,run,project}=await start();
    await step("plan_narration",planning);
    await step("write_narration",{paragraphs:[paragraphs[0],{beat:2,text:"我等了 9876 秒，只是我那几天看到的。"}],more:false});
    const kept={...review,changes:[],checks:[...review.checks.slice(0,2),{facts:[3],paragraph:2,excerpt:"只是我那几天看到的"}]};
    await step("review_narration",kept);
    expect(run.status).toBe("running");
    await step("review_narration",{checks:[{facts:[3],excerpt:"只是我那几天看到的"}]});
    // Two review requests at most. What is still open is kept as a count for
    // the production record and never put in front of the author.
    expect(run.status).toBe("waiting_input");
    const card=project.messages.at(-1);
    expect(card.kind).toBe("script");
    expect(card.plan.writing.review.open).toMatchObject({figures:1});
    expect(card.text).not.toMatch(/9876|unsupported|figure/i);
    expect(fake.provider).toHaveBeenCalledTimes(4);
  });
  it("saves corrected copy and checked evidence and requests only the missing checks",async()=>{
    const {step,run,files,project}=await start();
    await step("plan_narration",planning);
    await step("write_narration",{paragraphs,more:false});
    const partial={...review,checks:review.checks.slice(0,2)};
    await step("review_narration",partial);
    expect(readPlan(files,true).writing.paragraphs).toEqual(paragraphs);
    expect(readPlan(files).scenes).toEqual([]);
    expect(run.tokenUsage.stalled).toBe(0);
    expect(readPlan(files,true).writing.reviewDraft).toMatchObject({rounds:1,pendingFacts:[3]});
    const request=await step("review_narration",{checks:[{facts:[3],excerpt:review.checks[2].excerpt}]});
    const context=JSON.parse(request.messages[1].content);
    expect(context.pendingFacts).toEqual([3]);
    expect(context.paragraphs).toEqual(review.changes[0].paragraphs);
    expect(context.source.map(part=>part.part)).toEqual([3]);
    expect(run.status,run.tokenUsage.writingProblem).toBe("waiting_input");
    const plan=project.messages.at(-1).plan;
    expect(plan.scenes[2].sourceParts).toEqual([3]);
    expect(plan.writing.review).toMatchObject({checked:3,changes:[{beat:2}]});
    expect(plan.writing.reviewDraft).toBeUndefined();
  });
  it("invalidates previous checks when the reviewer replaces the checked words",async()=>{
    const {step,run,project}=await start();
    await step("plan_narration",planning);
    await step("write_narration",{paragraphs,more:false});
    await step("review_narration",{...review,checks:[review.checks[0],review.checks[2]]});
    expect(run.status).toBe("running");
    await step("review_narration",{paragraphs:["13 天里，5 天下雨。"],reason:"改开头",checks:[{facts:[2],excerpt:"13 天里，5 天下雨"}]});
    // The old check of fact 1 no longer counts for the rewritten words. It is
    // recorded as open, and the editor's second reply still decides.
    expect(run.status).toBe("waiting_input");
    expect(project.messages.at(-1).plan.writing.review.open).toEqual({figures:0,facts:1});
  });
  it("keeps the valid prefix of a broken batch and recovers without asking the author to resume",async()=>{
    const {step,run,files,db}=await start();
    await step("plan_narration",planning);
    await step("write_narration",{paragraphs:[paragraphs[0],{beat:3,text:"错误的编号"}],more:false});
    expect(readPlan(files,true).writing.paragraphs).toEqual([paragraphs[0]]);
    for (let i=0;i<2;i++) {
      const replay=await step("write_narration",{paragraphs:[paragraphs[0]],more:false});
      expect(JSON.parse(replay.messages[1].content)).toMatchObject({firstNew:2,nextBeat:2});
      expect(run).toMatchObject({status:"running",tokenUsage:{background:true,stalled:i+1}});
    }
    const request=await step("write_narration",{text:paragraphs[1].text});
    expect(request.messages[0].content).toContain("one paragraph");
    expect(request.tools).toHaveLength(1);
    expect(request.tools[0].function.parameters.required).toEqual(["text"]);
    expect(run.tokenUsage).toMatchObject({writingStage:"review",stalled:0,background:true});
    expect(readPlan(files,true).writing.paragraphs).toEqual(paragraphs);
    await step("review_narration",review);
    expect(run.status).toBe("waiting_input");
    expect(db.animationCharge.create).toHaveBeenCalledTimes(6);
  });
  it("splits a long spoken idea once without losing words or repeating a replayed batch",async()=>{
    const {step,run,files}=await start();
    await step("plan_narration",planning);
    const long={beat:1,text:paragraphs[0].text+"每次落雨，我都记下云的样子和当时的心情。".repeat(23)};
    await step("write_narration",{paragraphs:[long],more:true});
    const saved=readPlan(files,true).writing.paragraphs;
    expect(saved.length).toBeGreaterThan(1);
    expect(saved.every(row=>row.text.length<=400)).toBe(true);
    expect(saved.map(row=>row.text).join("")).toBe(long.text);
    await step("write_narration",{paragraphs:[long],more:true});
    expect(run.tokenUsage.stalled).toBe(1);
    expect(readPlan(files,true).writing.paragraphs).toEqual(saved);
    await step("write_narration",{paragraphs:[long,paragraphs[1]],more:false});
    expect(readPlan(files,true).writing.paragraphs).toEqual([...saved,paragraphs[1]]);
    expect(run.tokenUsage.writingStage).toBe("review");
  });
  it("recovers a seven-idea article without a manual restart, including a cross-reference and shifted quote",async()=>{
    const ideas=["种下豆子","第一次浇水","根须冒出来","嫩芽顶开土","出现真叶","藤蔓攀架","回看生长日记"];
    const lines=ideas.map((idea,i)=>i===0?"我种下了 12 颗豆子。":idea+"，我把变化记进了日记。");
    const {step,run,project,db}=await start(order+lines.join("\n"));
    const beats=ideas.map((point,i)=>({role:i===6?"resolution":"example",point,proof:"展示"+point,
      facts:[{blocks:[i+2],kind:"experience",meaning:lines[i]}]}));
    await step("plan_narration",{...planning,beats});
    const rows=lines.map((text,i)=>({beat:i+1,text}));
    rows[6].text+="这十二颗豆子让我有机会看清每次变化。";
    await step("write_narration",{paragraphs:rows,more:false});
    expect(run.tokenUsage.writingStage).toBe("review");
    const checks=lines.map((excerpt,i)=>({facts:[i+1],paragraph:i+1,excerpt}));
    const restored=[{part:1,paragraph:6,excerpt:"这十二颗豆子"}];
    await step("review_narration",{changes:[],checks,restored,note:"核对生长日记"});
    expect(run.status,run.tokenUsage.writingProblem).toBe("waiting_input");
    const scenes=project.messages.at(-1).plan.scenes;
    expect(scenes.map(row=>row.narration)).toEqual(rows.map(row=>row.text));
    expect(scenes[6].sourceParts).toEqual([7,1]);
    expect(scenes[5].sourceParts).toEqual([6]);
    expect(db.animationCharge.create).toHaveBeenCalledTimes(3);
  });
  it("keeps a good plan when the optional first draft is malformed",async()=>{
    const {step,run,files}=await start("讲解下雨的原理",{storyPass:false});
    await step("plan_narration",{...planning,kind:"topic",instructions:[],treatment:"create",quick:[paragraphs[1]],
      beats:planning.beats.map(beat=>({...beat,facts:[]}))});
    expect(run.tokenUsage).toMatchObject({writingStage:"write",stalled:0,background:true});
    expect(readPlan(files,true).story.beats).toHaveLength(2);
    await step("write_narration",{paragraphs,more:false});
    expect(run.tokenUsage.writingStage).toBe("review");
  });
  it("fixes one bad plan link without re-planning or exposing the rejected draft",async()=>{
    const {step,run,files}=await start();
    const wrong=structuredClone(planning);
    wrong.beats[0].facts[1].blocks=[2];
    await step("plan_narration",wrong);
    expect(run.tokenUsage.writingStage).toBe("plan");
    expect(publicUsage(run.tokenUsage)).not.toHaveProperty("planDraft");
    expect(run.tokenUsage.credits).toBe(0);
    const request=await step("plan_narration",{replaceBeat:{number:1,beat:planning.beats[0]}});
    expect(JSON.parse(request.messages[1].content).previousPlan).toEqual(wrong);
    expect(run.tokenUsage).toMatchObject({planDraft:null,writingStage:"write",credits:1});
    expect(readPlan(files,true).writing.facts).toHaveLength(3);
    expect(readPlan(files,true).manuscript.text).toBe(article);
  });
  it("breaks up a length-limited plan and refuses to promote it until every block is accounted for",async()=>{
    const {step,run,files}=await start();
    await step("plan_narration",planning,"length");
    const req=await step("plan_narration",{...planning,beats:planning.beats.slice(0,1),more:true});
    expect(req.messages[0].content).toMatch(/more=true/);
    expect(run.tokenUsage).toMatchObject({writingStage:"plan",credits:1,background:true});
    const draft=readPlan(files,true);
    expect(draft.writing.pendingBlocks).toEqual([4]);
    expect(JSON.stringify(filmSpec(draft,{portable:true}))).not.toContain("观察日记");
    const next=await step("plan_narration",{appendBeats:[],more:false});
    expect(JSON.parse(next.messages[1].content).pendingBlocks).toEqual([4]);
    expect(run.tokenUsage.writingStage).toBe("plan");
    expect(readPlan(files,true).writing.outline).toBe(draft.writing.outline);
    await step("plan_narration",{appendBeats:planning.beats.slice(1)});
    expect(run.tokenUsage).toMatchObject({writingStage:"write",credits:2,background:true});
    expect(readPlan(files,true).writing.facts.map(f=>f.meaning)).toEqual(planning.beats.flatMap(b=>b.facts.map(f=>f.meaning)));
    expect(readPlan(files,true).writing.outline).toBeUndefined();
  });
  it("reaches delivery on the worker after bad copy, evidence, board and drawing calls with only the required script approval",async()=>{
    const {db,step,run,files,answer,project,sound,sessionId}=await start();
    await step("plan_narration",planning);
    await step("write_narration",{paragraphs:[paragraphs[0]],more:true});
    await step("write_narration",{paragraphs:[paragraphs[0]],more:true});
    await step("write_narration",{text:paragraphs[1].text});
    await step("review_narration",{...review,checks:review.checks.slice(0,2)});
    await step("review_narration",{checks:[{facts:[3],excerpt:"只是我那几天看到的"}]});
    expect(run.status,run.tokenUsage.writingProblem).toBe("waiting_input");
    const script=editableShots(project.messages.at(-1).plan.scenes);
    const voice={mode:"library",provider:"test",id:"speaker",cost:2,quote:"offer"};
    await answer({approve:true,text:"确认口播",script,sound:{...sound,voice},voiceAmount:6});
    const before=run.tokenUsage.credits;
    for (let i=0;i<STALL_THRESHOLD;i++) await step("stage_narration",{scenes:[art(2)]});
    expect(run).toMatchObject({status:"running",tokenUsage:{writingStage:"done",background:true,voicePending:true,credits:before}});
    expect(readPlan(files).writing.directFrom).toBe(1);
    expect(files.has("scenes/1.json")).toBe(false);
    db.asset={create:vi.fn()};
    db.assetReference={createMany:vi.fn()};
    for (let i=0;i<3;i++) {
      fake.sound.mockResolvedValueOnce({bytes:Buffer.from("fixture"),duration:3+i,fixedCost:2,speechProvider:voice.provider,
        tokens:{inputTokens:0,cachedInputTokens:0,outputTokens:0}});
      await stepAnimationSession("author",{sessionId,runId:run.id,steps:run.eventSequence,workerRevision:run.updatedAt.getTime()});
    }
    expect(fake.sound.mock.calls.map(([scene])=>scene.narration)).toEqual(script.map(row=>row.narration));
    const saved=files.get(MANIFEST);
    await step("write_film",{chapters:[]},"length");
    await step("write_scene",{index:1,html:"<div>日记</div>",css:"",tracks:[]});
    for (let i=1;i<=3;i++) {
      expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{background:true}});
      await step("write_scene",{index:i,html:'<svg viewBox="0 0 100 100"><circle id="drop" cx="30" cy="20" r="5"/><text>日记</text></svg>',
        css:"",tracks:[{target:"#drop",start:0,duration:2,from:{y:0},to:{y:20+i}}],score:[]});
      expect(files.has("scenes/"+i+".json"),project.messages.at(-1).problem).toBe(true);
    }
    expect(run).toMatchObject({status:"completed",tokenUsage:{credits:before+6+3}});
    expect(files.get(MANIFEST)).toBe(saved);
    expect(db.asset.create).toHaveBeenCalledTimes(3);
    expect(project.messages.filter(m=>m.kind==="script")).toHaveLength(1);
  });
  it("saves an unfinished storyboard through retries and binds a single shot to the next approved line",async()=>{
    const {step,run,project,files,answer,sound}=await start();
    await step("plan_narration",planning);
    await step("write_narration",{paragraphs,more:false});
    await step("review_narration",review);
    const script=editableShots(project.messages.at(-1).plan.scenes);
    await answer({text:"确认脚本",approve:true,sound,script});
    await step("stage_narration",{style:"水墨",scenes:[art(1),{...art(2),animation:""},art(3)]});
    expect(readPlan(files).writing.next).toBe(2);
    for (let i=0;i<2;i++) await step("stage_narration",{scenes:[art(3)]});
    expect(run).toMatchObject({status:"running",tokenUsage:{background:true,voicePending:false,stalled:2}});
    const next=await step("stage_narration",{visualSummary:"片片雨滴落下",animation:"展开日记",handoff:"翻到下一页"});
    expect(next.tools[0].function.parameters.required).toEqual(["visualSummary","animation","handoff"]);
    expect(readPlan(files).writing.next).toBe(3);
    await step("stage_narration",{scenes:[art(1),art(2),art(3)]});
    const saved=readPlan(files);
    expect(saved.writing.stage).toBe("done");
    expect(saved.scenes.map(row=>row.description)).toEqual([art(1).visualSummary,"片片雨滴落下",art(3).visualSummary]);
    expect(saved.scenes.map(row=>row.narration)).toEqual(script.map(row=>row.narration));
    expect(fake.sound).not.toHaveBeenCalled();
  });
  it("keeps the saved idea through five replays and picks the step up again by itself",async()=>{
    vi.useFakeTimers();
    const {step,run,files,db,sessionId,project,answer}=await start();
    await step("plan_narration",planning);
    await step("write_narration",{paragraphs:[paragraphs[0]],more:true});
    const size=run.transcript.length;
    for (let i=0;i<STALL_THRESHOLD;i++) {
      const req=await step("write_narration",{paragraphs:[paragraphs[0]],more:true});
      if (i<STALL_THRESHOLD-1) expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{background:true,stalled:i+1,credits:2}});
      if (i>=2) expect(JSON.parse(req.messages[1].content)).toMatchObject({idea:{beat:2},facts:[{id:3}]});
    }
    expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{stalled:0,autoResume:{count:1,code:"ANIMATION_NO_PROGRESS"}}});
    expect(project.messages.some(row=>row.kind==="question")).toBe(false);
    // Nothing is sent before the scheduled time.
    await stepAnimationSession("author",{sessionId,runId:run.id,steps:run.eventSequence,workerRevision:run.updatedAt.getTime()});
    expect(fake.provider).toHaveBeenCalledTimes(STALL_THRESHOLD+2);
    expect(readPlan(files,true).writing.paragraphs).toEqual([paragraphs[0]]);
    expect(run.transcript.length).toBe(size);
    expect(db.animationCharge.create.mock.calls.slice(2).every(([{data}])=>data.creditsCharged===0 && data.outputTokens===100)).toBe(true);
    await vi.advanceTimersByTimeAsync(run.tokenUsage.retryAt-Date.now()+1);
    await step("write_narration",{paragraphs:[paragraphs[1]]});
    expect(run.tokenUsage.autoResume).toBeUndefined();
    expect(run.tokenUsage).toMatchObject({writingStage:"review",stalled:0,background:true});
    expect(run.tokenUsage.retryAt).toBeUndefined();
    expect(readPlan(files,true).writing.paragraphs).toEqual(paragraphs);
    await step("review_narration",review);
    expect(run).toMatchObject({status:"waiting_input",tokenUsage:{credits:4}});
    expect(project.messages.at(-1).plan.writing.review.checked).toBe(3);
  });
  it("retries length-limited responses in smaller batches without using provider fragments",async()=>{
    const {step,run,files}=await start();
    await step("plan_narration",planning);
    for (let i=0;i<2;i++) await step("write_narration",{paragraphs,more:false},"length");
    expect(readPlan(files,true).writing.paragraphs).toEqual([]);
    expect(run).toMatchObject({status:"running",tokenUsage:{background:true,stalled:2}});
    const next=await step("write_narration",{paragraphs:[paragraphs[0]],more:true});
    expect(next.messages[0].content).toContain("one paragraph");
    expect(run.tokenUsage.stalled).toBe(0);
    await step("write_narration",{paragraphs:[paragraphs[1]],more:false},"content_filter");
    // A reply the provider cut off is retried by the system, not by the author.
    expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{autoResume:{count:1,code:"ANIMATION_MODEL_FAILED"}}});
    expect(readPlan(files,true).writing.paragraphs).toEqual([paragraphs[0]]);
  });
  it("does not override a manual pause or a credit limit during automatic repair",async()=>{
    const {step,run,files,sessionId,db}=await start(raw,{pauseAt:3});
    await step("plan_narration",planning);
    await step("write_narration",{paragraphs:[paragraphs[0]],more:true});
    await step("write_narration",{paragraphs:[paragraphs[0]],more:true});
    expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{credits:2}});
    await step("write_narration",{text:paragraphs[1].text});
    expect(run).toMatchObject({status:"paused",errorCode:null,tokenUsage:{credits:3}});
    const cursor=()=>({runId:run.id,sessionId,steps:run.eventSequence,revision:run.updatedAt.getTime()});
    await controlAnimation("author",{...cursor(),terms:run.tokenUsage.terms,background:true},"resume");
    await step("review_narration",{changes:[],checks:[]});
    await controlAnimation("author",cursor(),"pause");
    expect(run.status).toBe("paused");
    expect(readPlan(files,true).writing.paragraphs).toEqual(paragraphs);
    expect(db.animationCharge.create).toHaveBeenCalledTimes(5);
    // The first review reply is kept as the single reminder round, so it is
    // paid for like any other saved step.
    expect(run.tokenUsage.credits).toBe(4);
  });
  it("continues an incomplete first batch without repeating its text and accepts a missing final more flag",async()=>{
    const {step,run,files}=await start();
    await step("plan_narration",planning);
    await step("write_narration",{paragraphs:paragraphs.slice(0,1),more:false});
    expect(readPlan(files,true).writing.paragraphs).toEqual(paragraphs.slice(0,1));
    const request=await step("write_narration",{paragraphs});
    expect(JSON.parse(request.messages[1].content).firstNew).toBe(2);
    expect(run.tokenUsage.writingStage).toBe("review");
    expect(readPlan(files,true).writing.paragraphs).toEqual(paragraphs);
  });
  it("moves a complete repeated draft to review even if the writer keeps asking for another batch",async()=>{
    const {step,run,files,project}=await start();
    await step("plan_narration",planning);
    await step("write_narration",{paragraphs,more:true});
    await step("write_narration",{paragraphs,more:true});
    expect(run.tokenUsage.writingStage).toBe("review");
    expect(readPlan(files,true).writing.paragraphs).toEqual(paragraphs);
    const note="复核个人经历和观察的边界。".repeat(30);
    await step("review_narration",{...review,note,changes:[{...review.changes[0],reason:note}]});
    expect(run.status,run.tokenUsage.writingProblem).toBe("waiting_input");
    expect(project.messages.at(-1).plan.writing.review.checked).toBe(3);
  });
  it("does not force ordinary narrative phrasing into new numeric claims",async()=>{
    const {step,run}=await start();
    await step("plan_narration",planning);
    const rows=[paragraphs[0],{beat:2,text:"有一天，我整理了一两天的日记。这只是我那几天看到的。"}];
    await step("write_narration",{paragraphs:rows,more:false});
    const request=await step("review_narration",{...review,changes:[],checks:[...review.checks.slice(0,2),
      {facts:[3],paragraph:2,excerpt:"只是我那几天看到的"}]});
    expect(JSON.parse(request.messages[1].content).figureChecks).toBeUndefined();
    expect(run.status).toBe("waiting_input");
  });
  it("can resume an old misclassified pause on the same channel without re-planning or clearing approved controls",async()=>{
    const {step,run,sessionId,files,db}=await start();
    await step("plan_narration",planning);
    Object.assign(run,{status:"paused",errorCode:"ANIMATION_ART_REVIEW",pausedAt:new Date()});
    Object.assign(run.tokenUsage,{background:false,writingProblem:"Check figures against cited blocks. Do not introduce unsupported numbers or percentages."});
    expect(publicUsage(run.tokenUsage)).toMatchObject({writingStage:"write",writingIssue:"script_numbers"});
    await controlAnimation("author",{runId:run.id,sessionId,steps:run.eventSequence,revision:run.updatedAt.getTime(),terms:run.tokenUsage.terms,background:true},"resume");
    const request=await step("write_narration",{paragraphs,more:false});
    expect(request.tools[0].function.name).toBe("write_narration");
    expect(readPlan(files,true).writing.paragraphs).toEqual(paragraphs);
    expect(run.tokenUsage).toMatchObject({writingStage:"review",background:true,autoApprove:false});
    expect(db.animationCharge.create).toHaveBeenCalledTimes(2);
  });
  it("carries a reviewed script through speech into illustrated production at the density approved in the studio",async()=>{
    const {step,run,project,files,sound,answer,db,sessionId}=await start(raw,{autoApprove:false,illustration:{style:"wash",density:"rich"}});
    await step("plan_narration",planning);
    await step("write_narration",{paragraphs,more:false});
    await step("review_narration",review);
    expect(run.status).toBe("waiting_input");
    const script=editableShots(project.messages.at(-1).plan.scenes);
    const {offer}=await illustrationChannels("author","16:9");
    const voice={mode:"library",provider:"test",id:"speaker",cost:2,quote:"offer"};
    const {max,count}=artEstimate(script,{density:"economy"},offer);
    await answer({approve:true,text:"按这份稿子制作",sound:{...sound,voice},script,voiceAmount:6,
      artApproval:{terms:offer.terms,density:"economy",max}});
    expect(run.tokenUsage.artOrder).toMatchObject({max,count,density:"economy"});
    expect(run.tokenUsage).toMatchObject({voicePending:true,boardApproved:true,writingStage:"done"});
    expect(readPlan(files).writing.stage).toBe("done");
    expect(fake.provider).toHaveBeenCalledTimes(3);
    const advance=()=>stepAnimationSession("author",{sessionId,runId:run.id,steps:run.eventSequence,workerRevision:+run.updatedAt});
    db.asset={create:vi.fn()};
    db.assetReference={createMany:vi.fn()};
    for(const row of script) {
      fake.sound.mockResolvedValueOnce({bytes:Buffer.from("fixture"),duration:row.duration,fixedCost:2,speechProvider:voice.provider,
        tokens:{inputTokens:0,cachedInputTokens:0,outputTokens:0}});
      await advance();
    }
    expect(run).toMatchObject({status:"running",tokenUsage:{voicePending:false,writingStage:"done"}});
    const takes=readPlan(files).scenes.map(s=>s.voiceId);
    expect(takes.every(Boolean)).toBe(true);
    const shots=Array.from({length:count},(_,i)=>({number:i+1,picture:"日历第"+(i+1)+"页",move:"in"}));
    const direction=await step("plan_illustrations",{cast:"",place:"",shots});
    expect(direction.tools.map(t=>t.function.name)).toEqual(["plan_illustrations"]);
    expect(run.tokenUsage.artOrder.directed).toBe(true);
    db.tryOn={findMany:vi.fn(async()=>shots.map(({number})=>({status:"succeeded",creditCost:3,
      requestId:studioRequestId("author","film-art-"+run.id+"-art"+number+"-0"),resultData:{assets:[{id:"asset"+number}]}})))};
    await advance();
    expect(run.status).toBe("completed");
    const final=readPlan(files);
    expect(final.illustration).toMatchObject({density:"economy",style:"wash"});
    expect(final.scenes.map(s=>s.voiceId)).toEqual(takes);
    expect(final.scenes.map(s=>s.narration)).toEqual(script.map(s=>s.narration));
    expect(final.scenes.every(s=>s.panels.length && s.imageId)).toBe(true);
    expect(fake.sound).toHaveBeenCalledTimes(script.length);
    expect(fake.provider).toHaveBeenCalledTimes(4);
  });
  async function approvedIllustration(sound=voiced,reference) {
    const original=Array.from({length:12},(_,i)=>"第"+(i+1)+"次观察，河岸边的水位发生了变化。我们沿着河道记录水流经过石块的方向。").join("\n");
    const state=await start(instruction+original,{autoApprove:false,sound,reference,illustration:{style:"ink",density:"standard"}});
    const {step,run,project,answer,sessionId}=state;
    await step("plan_narration",{...verbatim,title:"河流观测",intent:"在河岸连续观察",genre:"explainer"});
    const script=editableShots(project.messages.at(-1).plan.scenes);
    expect(script).toHaveLength(12);
    script[0].description="剖面近景，水从两石之间穿过";
    const {offer}=await illustrationChannels("author","16:9");
    const {max}=artEstimate(script,run.tokenUsage.illustration,offer);
    await answer({approve:true,text:"确认制作",sound,script,artApproval:{terms:offer.terms,max}});
    const advance=()=>stepAnimationSession("author",{sessionId,runId:run.id,steps:run.eventSequence,workerRevision:+run.updatedAt});
    return {...state,script,original,advance};
  }
  it("records a twelve-part illustrated manuscript immediately, without staging the HTML animation first",async()=>{
    vi.useFakeTimers();
    const {advance,files,db,run,original,script,step}=await approvedIllustration();
    db.asset={create:vi.fn()};
    db.assetReference={createMany:vi.fn()};
    fake.sound.mockResolvedValueOnce({bytes:Buffer.from("fixture"),duration:script[0].duration,fixedCost:2,speechProvider:"test",
      tokens:{inputTokens:0,cachedInputTokens:0,outputTokens:0}});
    await advance();
    expect(db.videoOperation.create.mock.calls.map(([{data}])=>data.stage)).toEqual(["script","voice"]);
    expect(fake.provider).toHaveBeenCalledTimes(1);
    expect(fake.sound).toHaveBeenCalledTimes(1);
    expect(readPlan(files).scenes.map(s=>s.narration).join("")).toBe(original);
    expect(run.tokenUsage.speechProgress).toMatchObject({ready:1,requested:12});
    for (const row of script.slice(1)) {
      fake.sound.mockResolvedValueOnce({bytes:Buffer.from("fixture"),duration:row.duration,fixedCost:2,speechProvider:"test",
        tokens:{inputTokens:0,cachedInputTokens:0,outputTokens:0}});
      await advance();
    }
    const voices=readPlan(files).scenes.map(s=>s.voiceId);
    expect(new Set(voices).size).toBe(12);
    expect(fake.provider).toHaveBeenCalledTimes(1);
    const {count,max}=run.tokenUsage.artOrder;
    const pictures=Array.from({length:count},(_,i)=>({number:i+1,picture:"河岸第"+(i+1)+"处观察点",move:"in"}));
    for (let index=0;index<count;index+=6) {
      const shots=pictures.slice(index,index+6);
      const request=await step("plan_illustrations",{shots});
      expect(request.tools.map(t=>t.function.name)).toEqual(["plan_illustrations"]);
      const {requested,brief}=JSON.parse(request.messages[1].content);
      expect(requested.map(r=>r.number)).toEqual(shots.map(s=>s.number));
      expect(brief).toBe(instruction);
      expect(request.messages[1].content).not.toContain(JSON.stringify(original).slice(1,-1));
    }
    expect(run.tokenUsage.artOrder.directed).toBe(true);
    db.$queryRaw=async strings=>strings.join("").includes("DISTINCT ON")?[...files].map(([path,content])=>({path,content})):[];
    const jobs=pictures.map(({number})=>({status:"succeeded",creditCost:3,requestId:studioRequestId("author","film-art-"+run.id+"-art"+number+"-0"),
      resultData:{assets:[{id:"river-"+number}]}}));
    db.tryOn={findMany:vi.fn(async({where})=>jobs.filter(j=>where.requestId.in.includes(j.requestId)))};
    for (let i=0;i<count;i+=3) {
      if (run.tokenUsage.retryAt) await vi.advanceTimersByTimeAsync(run.tokenUsage.retryAt-Date.now());
      await advance();
    }
    expect(run.status,run.errorCode).toBe("completed");
    const finished=readPlan(files);
    expect(finished.scenes.map(s=>s.narration).join("")).toBe(original);
    expect(finished.scenes.map(s=>s.voiceId)).toEqual(voices);
    expect(finished.scenes.flatMap(s=>s.panels.map(p=>p.imageId))).toEqual(pictures.map(s=>"river-"+s.number));
    expect(finished.scenes.every((_,i)=>files.has("scenes/"+(i+1)+".json"))).toBe(true);
    expect(run.tokenUsage.artProgress).toEqual({done:count,total:count,spent:count*3});
    expect(run.tokenUsage.artProgress.spent).toBeLessThanOrEqual(max);
    expect(fake.sound).toHaveBeenCalledTimes(12);
    expect(fake.provider).toHaveBeenCalledTimes(1+Math.ceil(count/6));
  });
  it("moves an old paused illustrated storyboard to speech without rebilling or replacing its approved script and budget",async()=>{
    const {advance,files,run,sessionId,original,db}=await approvedIllustration();
    const plan=readPlan(files);
    plan.writing.stage="board";
    plan.writing.next=2;
    files.set(MANIFEST,JSON.stringify(filmSpec(plan)));
    Object.assign(run,{status:"paused",errorCode:"ANIMATION_RETRIES_EXHAUSTED",pausedAt:new Date()});
    Object.assign(run.tokenUsage,{background:false,boardApproved:false,writingStage:"board",voicePending:false,
      manuscriptChannel:"editor",lostAttempts:4});
    const order=structuredClone(run.tokenUsage.artOrder);
    await controlAnimation("author",{runId:run.id,sessionId,steps:run.eventSequence,revision:+run.updatedAt,background:true},"resume");
    await advance();
    expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{artOrder:order,voicePending:true,writingStage:"done",boardApproved:true,credits:1}});
    expect(readPlan(files).writing.stage).toBe("done");
    expect(readPlan(files).writing.next).toBeUndefined();
    expect(readPlan(files).scenes.map(s=>s.narration).join("")).toBe(original);
    expect(fake.provider).toHaveBeenCalledTimes(1);
    expect(db.animationCharge.create).toHaveBeenCalledTimes(1);
    expect(fake.sound).not.toHaveBeenCalled();
  });
  it("shrinks interrupted illustration requests, keeps visual notes and continues at the first missing picture",async()=>{
    vi.useFakeTimers();
    const {step,run,advance,db}=await approvedIllustration({...voiced,voice:{mode:"off"}});
    const pictures=()=>JSON.parse(fake.provider.mock.calls.at(-1)[0].messages[1].content);
    for (const size of [6,3]) {
      fake.provider.mockRejectedValueOnce({status:504});
      await advance();
      expect(pictures().requested).toHaveLength(size);
      expect(pictures().requested[0].beats[0]).toMatchObject({visual:"剖面近景，水从两石之间穿过",authorNote:true});
      expect(run.tokenUsage.artOrder.shots).toEqual([]);
      expect(run.tokenUsage.credits).toBe(1);
      expect(run.tokenUsage.retryAt).toBeGreaterThan(Date.now());
      await vi.advanceTimersByTimeAsync(run.tokenUsage.retryAt-Date.now());
    }
    const shot=number=>({number,picture:"河道不同位置的水流"+number});
    await step("plan_illustrations",{place:"河湾",shots:[shot(1)]});
    expect(pictures().requested.map(r=>r.number)).toEqual([1]);
    expect(run.tokenUsage.lostAttempts).toBe(0);
    expect(run.tokenUsage.retryAt).toBeUndefined();
    expect(run.tokenUsage.credits).toBe(2);
    await step("plan_illustrations",{shots:[shot(2),shot(3),shot(5)]});
    expect(pictures().requested).toHaveLength(3);
    expect(pictures().requested[0].number).toBe(2);
    expect(pictures().continuity.place).toBe("河湾");
    expect(run.tokenUsage.artOrder.shots.map(s=>s.number)).toEqual([1,2,3]);
    await step("plan_illustrations",{shots:[shot(4)]});
    expect(pictures().requested[0].number).toBe(4);
    expect(run.tokenUsage.artOrder.directed).toBe(false);
    expect(db.videoOperation.create.mock.calls.at(-1)[0].data.agentTrace).toMatchObject({strategy:"illustrations",firstPicture:4,retry:0});
    expect(fake.sound).not.toHaveBeenCalled();
  });
  it("counts lost and unusable illustration replies together, then goes on by itself with one picture and no duplicate charge",async()=>{
    vi.useFakeTimers();
    const {step,run,advance,sessionId,db}=await approvedIllustration({...voiced,voice:{mode:"off"}});
    const images=vi.fn();
    db.tryOn={findMany:images};
    await step("plan_illustrations",{shots:[]},"length");
    fake.provider.mockRejectedValueOnce({status:504});
    await advance();
    await vi.advanceTimersByTimeAsync(run.tokenUsage.retryAt-Date.now());
    await step("plan_illustrations",{shots:[{number:2,picture:"missing first"}]});
    expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{credits:1,artOrder:{shots:[],spent:0,focusNext:true},
      autoResume:{count:1,code:"ANIMATION_RETRIES_EXHAUSTED"}}});
    // No request goes out before the scheduled time, and nobody is asked.
    await advance();
    expect(fake.provider).toHaveBeenCalledTimes(4);
    expect(images).not.toHaveBeenCalled();
    expect(db.animationCharge.create.mock.calls.map(([{data}])=>data.creditsCharged)).toEqual([1,0,0]);
    expect(db.videoOperation.update.mock.calls.at(-1)[0].data).toMatchObject({status:"failed",saved:false,credits:0,errorCode:"ILLUSTRATION_PLAN_INCOMPLETE"});
    await vi.advanceTimersByTimeAsync(run.tokenUsage.retryAt-Date.now()+1);
    const request=await step("plan_illustrations",{shots:[{number:1,picture:"河水绕过石块"}]});
    expect(JSON.parse(request.messages[1].content).requested.map(r=>r.number)).toEqual([1]);
    expect(run).toMatchObject({status:"running",tokenUsage:{credits:2,stepAttempts:0,lostAttempts:0}});
    expect(run.tokenUsage.artOrder.focusNext).toBeUndefined();
    expect(images).not.toHaveBeenCalled();
  });
  it("schedules another try after three lost illustration calls, without opening any image order",async()=>{
    vi.useFakeTimers();
    const {run,db,advance}=await approvedIllustration({...voiced,voice:{mode:"off"}});
    db.tryOn={findMany:vi.fn()};
    for (let i=0;i<3;i++) {
      fake.provider.mockRejectedValueOnce({status:504});
      await advance();
      if (i<2 && run.tokenUsage.retryAt) await vi.advanceTimersByTimeAsync(run.tokenUsage.retryAt-Date.now());
    }
    await advance();
    // The third loss used up this round. The next one is scheduled with a
    // fresh budget and the film keeps running.
    expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{credits:1,lostAttempts:0,autoResume:{count:1,code:"ANIMATION_RETRIES_EXHAUSTED"}}});
    expect(run.tokenUsage.retryAt).toBeGreaterThan(Date.now());
    expect(fake.provider).toHaveBeenCalledTimes(4);
    expect(db.animationCharge.create).toHaveBeenCalledTimes(1);
    expect(db.tryOn.findMany).not.toHaveBeenCalled();
  });
  it("passes a consented preview only to the first illustration batch, separately from permission to send the original",async()=>{
    const reference={id:"ref-asset",role:"subject",consent:true};
    fake.db.asset={findFirst:vi.fn(async()=>({id:reference.id}))};
    fake.db.assetReference={createMany:vi.fn()};
    imagePreview.mockResolvedValue(Buffer.from("local-preview"));
    const {step,run,project}=await approvedIllustration({...voiced,voice:{mode:"off"}},reference);
    const first=await step("plan_illustrations",{cast:"戴帽子的观察员",shots:[{number:1,picture:"观察员走向河滩"}]});
    expect(first.messages.at(-1).content[1].image_url.url).toMatch(/^data:image\/webp;base64,/);
    expect(run.tokenUsage.reference).toBeUndefined();
    expect(run.tokenUsage.artOrder.supplied).toBeNull();
    const second=await step("plan_illustrations",{shots:[{number:2,picture:"观察员记录水位"}]});
    expect(JSON.stringify([second.messages,run,project])).not.toContain("data:image");
    expect(JSON.parse(second.messages[1].content).continuity.cast).toBe("戴帽子的观察员");
  });
  it("holds recording through a rejected storyboard and uses the approved wording once",async()=>{
    const {step,run,project,files,sound,answer,db,sessionId}=await start();
    await step("plan_narration",planning);
    await step("write_narration",{paragraphs,more:false});
    await step("review_narration",review);
    const script=editableShots(project.messages.at(-1).plan.scenes);
    script[0].narration="那是去年，我第一次独自进山。";
    script[0].duration=spokenSeconds(script[0].narration);
    const voice={mode:"library",provider:"test",id:"speaker",cost:2,quote:"offer"};
    const approval={approve:true,text:"按改好的稿子做",sound:{...sound,voice},script,voiceAmount:6};
    await expect(answer({...approval,voiceAmount:5})).rejects.toMatchObject({code:"ANIMATION_LIBRARY_CHANGED"});
    await answer(approval);
    expect(run.tokenUsage).toMatchObject({voiceLead:true,voicePending:false,writingStage:"board"});
    await step("stage_narration",{style:"水墨",scenes:[art(2)]});
    expect(run.tokenUsage).toMatchObject({voicePending:false,writingStage:"board"});
    await step("stage_narration",{style:"水墨",scenes:[art(1),art(2),art(3)]});
    expect(run.tokenUsage).toMatchObject({voicePending:true,writingStage:"done"});
    expect(fake.sound).not.toHaveBeenCalled();
    db.asset={create:vi.fn()};
    db.assetReference={createMany:vi.fn()};
    fake.sound.mockResolvedValueOnce({bytes:Buffer.from("fixture"),duration:4,fixedCost:2,speechProvider:voice.provider,
      tokens:{inputTokens:0,cachedInputTokens:0,outputTokens:0}});
    await stepAnimationSession("author",{sessionId,runId:run.id,steps:run.eventSequence,workerRevision:run.updatedAt.getTime()});
    expect(fake.sound).toHaveBeenCalledOnce();
    expect(fake.sound.mock.calls[0][0].narration).toBe(script[0].narration);
    expect(readPlan(files).scenes[0].voiceId).toBeTruthy();
    expect(db.animationCharge.create).toHaveBeenCalledTimes(6);
  });
  it("honors the pause limit between planning and writing and resumes from the saved step",async()=>{
    const {run,step,sessionId,db}=await start(raw,{pauseAt:1});
    await step("plan_narration",planning);
    expect(run.status).toBe("paused");
    expect(run.tokenUsage.writingStage).toBe("write");
    await controlAnimation("author",{runId:run.id,sessionId,steps:1,revision:run.updatedAt.getTime(),terms:run.tokenUsage.terms,background:true},"resume");
    const turn=await step("write_narration",{paragraphs,more:false});
    expect(turn.tools[0].function.name).toBe("write_narration");
    expect(db.animationCharge.create).toHaveBeenCalledTimes(2);
    expect(run.tokenUsage.writingStage).toBe("review");
  });
  it("keeps source and author decisions private when resuming on a changed channel",async()=>{
    const {run,sessionId}=await start();
    run.tokenUsage.manuscriptChannel="old";
    await stepAnimationSession("author",{sessionId,runId:run.id,steps:0,workerRevision:run.updatedAt.getTime()});
    expect(run.errorCode).toBe("ANIMATION_REFERENCE_BOUND");
    expect(fake.provider).not.toHaveBeenCalled();
  });
  it("uses an explicit clarification as context and never treats a direction in the source as a setting",async()=>{
    const {step,run,answer}=await start();
    await step("ask_user_question",{question:"要保留个人经历吗？",options:["保留","省略"]});
    await answer({text:"保留"});
    const attempt=await step("plan_narration",{...planning,controls:{duration:"30 秒"},seconds:30});
    expect(JSON.parse(attempt.messages[1].content).clarifications).toEqual([{question:"要保留个人经历吗？",options:["保留","省略"],answer:"保留"}]);
    expect(run.tokenUsage.writingProblem).toContain("duration directive");
    expect(run.tokenUsage.flexible).toBe(true);
    await step("plan_narration",planning);
    expect(run.tokenUsage.writingStage).toBe("write");
  });
  it("keeps full auto for a topic but waits for approval on an article",async()=>{
    const {step,run,project,files}=await start("讲解下雨的原理",{storyPass:false});
    await step("plan_narration",{...planning,kind:"topic",instructions:[],treatment:"create",quick:paragraphs,
      beats:planning.beats.map(beat=>({...beat,facts:[]}))});
    expect(run.tokenUsage.writingStage).toBe("review");
    await step("review_narration",{...review,checks:[]});
    expect(project.messages.at(-1).autoApproved).toBe(true);
    expect(run.tokenUsage).toMatchObject({writingStage:"board",autoApprove:false,voicePending:false});
    await step("stage_narration",{style:"剪纸",scenes:[art(1),art(2),art(3)]});
    expect(readPlan(files).writing.stage).toBe("done");
  });
  it("accepts valid JSON on the third attempt and starts a fresh budget for subsequent steps",async()=>{
    vi.useFakeTimers();
    const {step,run,project,files,sessionId}=await start("以雨天为主题做一个短故事");
    await step("plan_narration",{...planning,kind:"topic",instructions:[],treatment:"create",
      beats:planning.beats.map(beat=>({...beat,facts:[]}))});
    await step("write_narration",{paragraphs:[{beat:"1",text:paragraphs[0].text}],more:true});
    const submit=async content=>{
      fake.provider.mockResolvedValueOnce({usage:{prompt_tokens:800,completion_tokens:100},choices:[{finish_reason:"stop",message:{content}}]});
      await stepAnimationSession("author",{sessionId,runId:run.id,steps:run.eventSequence,workerRevision:run.updatedAt.getTime()});
    };
    for (const value of ["处理中","{}"]) {
      await submit(value);
      expect(run).toMatchObject({status:"running",errorCode:null,tokenUsage:{background:true,credits:2,writingStage:"write"}});
      if (run.tokenUsage.retryAt) await vi.advanceTimersByTimeAsync(run.tokenUsage.retryAt-Date.now());
    }
    await submit(JSON.stringify({text:paragraphs[1].text}));
    expect(run.tokenUsage.writingStage).toBe("review");
    await submit(JSON.stringify({...review,checks:[]}));
    expect(run.tokenUsage.writingStage).toBe("board");
    await step("stage_narration",{style:"水墨",scenes:[art(1),art(2),art(3)]});
    const chapters=readPlan(files).scenes.map((s,i)=>({index:i+1,moves:[{target:"#rain",start:0,duration:s.duration,to:{y:(i+1)*10}}]}));
    await step("write_film",{html:'<svg viewBox="0 0 100 100"><circle id="rain" cx="20" cy="20" r="8"/><text>雨</text></svg>',css:"",chapters});
    expect(run,project.messages.at(-1).problem).toMatchObject({status:"completed",tokenUsage:{credits:6}});
    expect(project.messages.filter(m=>m.role==="user")).toHaveLength(1);
    expect(project.messages.filter(m=>m.kind==="script").map(m=>m.autoApproved)).toEqual([true]);
    expect([1,2,3].every(i=>files.has("scenes/"+i+".json"))).toBe(true);
  });

  const words=spokenLines.join("\n");
  const cueReading={...planning,storyboard:"visual",instructions:[],treatment:"verbatim",basis:"严格照原稿配音",beats:[]};
  it("films a timed storyboard with its pictures on the right lines and its length from the recording",async()=>{
    const spoken={voice:{mode:"auto"},effects:true,captions:"outline",music:"original",tone:"auto"};
    const {step,run,project,files,answer,db,sessionId}=await start(timed,{duration:50,flexible:false,autoApprove:false,sound:spoken,
      manuscript:{mode:"guided",level:"auto",text:words,name:"",locks:[],ranges:[],consent:true}});
    await step("plan_narration",{...cueReading,kind:"source"});
    const {plan}=project.messages.at(-1);
    expect(run.status,project.messages.at(-1).problem).toBe("waiting_input");
    expect(plan.scenes.map(s=>s.description)).toEqual(pictures);
    expect(plan.autoDuration).toBe(true);
    const voice={mode:"library",provider:"test",id:"speaker",cost:2,quote:"offer"};
    await answer({approve:true,text:"确认脚本",sound:{...spoken,voice},script:editableShots(plan.scenes),voiceAmount:12});
    expect(run.tokenUsage).toMatchObject({flexible:true,writingStage:"board"});
    const board=await step("stage_narration",{style:"纸艺",scenes:[1,2,3,4,5,6].map(art)});
    expect(JSON.parse(board.messages[1].content).paragraphs.map(p=>[p.hint,p.authorNote])).toEqual(pictures.map(text=>[text,true]));
    const staged=readPlan(files).scenes;
    expect(staged.map(s=>s.description)).toEqual(pictures);
    expect(staged[0].animation).toBe("雨点依次落下");
    db.asset={create:vi.fn()};
    db.assetReference={createMany:vi.fn()};
    fake.sound.mockResolvedValueOnce({bytes:Buffer.from("fixture"),duration:3.1,fixedCost:2,speechProvider:"test",tokens:{inputTokens:0,cachedInputTokens:0,outputTokens:0}});
    await stepAnimationSession("author",{sessionId,runId:run.id,steps:run.eventSequence,workerRevision:run.updatedAt.getTime()});
    const [first,...rest]=readPlan(files).scenes;
    expect(fake.sound.mock.calls[0][0].narration.trim()).toBe(spokenLines[0]);
    // Planned for 4 seconds, spoken in 3.1. The cut follows the voice.
    expect(first).toMatchObject({voiceDuration:3.1});
    expect(first.duration).toBeGreaterThanOrEqual(3.1);
    expect(first.duration).toBeLessThan(3.6);
    expect(first.voiceTempo ?? 1).toBe(1);
    expect(rest.map(s=>s.duration)).toEqual(staged.slice(1).map(s=>s.duration));
  });
  it.each([["reads the manuscript sent as the answer",words],["writes the narration when asked to","按分镜写旁白"]])("asks for a manuscript that is missing beside its storyboard, then %s",async(_,reply)=>{
    const {step,run,project,files,answer}=await start(timed,{autoApprove:false});
    await step("plan_narration",{...cueReading,kind:"topic"});
    expect(run.status).toBe("waiting_input");
    expect(project.messages.at(-1)).toMatchObject({kind:"question",options:["按分镜写旁白"]});
    await answer({text:reply});
    expect(run.status).toBe("running");
    const beats=pictures.map((_,i)=>({role:"evidence",point:"观点"+(i+1),proof:"画面"+(i+1),facts:[],cue:i+1}));
    const retry=await step("plan_narration",reply===words?{...cueReading,kind:"source"}:{...cueReading,kind:"topic",treatment:"create",basis:"",beats});
    const {blocks,clarifications,followups}=JSON.parse(retry.messages[1].content);
    if (reply===words) {
      // It is part of the input now, not another direction.
      expect(blocks.map(block=>block.text).join("")).toBe(words);
      expect([clarifications,followups].flat().filter(Boolean)).toEqual([]);
      expect(project.messages.at(-1).plan.scenes.map(s=>s.narration).join("").trim()).toBe(words);
      expect(project.messages.at(-1).plan.scenes.map(s=>s.description)).toEqual(pictures);
    } else {
      expect(clarifications[0].answer).toBe(reply);
      expect(readPlan(files,true).writing).toMatchObject({stage:"write",meta:{method:"create"}});
    }
  });
  it("keeps the author's picture with its words when a paragraph is split or redrawn before approval",async()=>{
    const {step,project,files,answer,sound}=await start(timed,{autoApprove:false});
    await step("plan_narration",{...cueReading,kind:"topic",treatment:"create",basis:"",beats:pictures.map((_,i)=>({role:"evidence",point:"观点"+(i+1),proof:"画面"+(i+1),facts:[],cue:i+1}))});
    await step("write_narration",{paragraphs:spokenLines.map((text,i)=>({beat:i+1,text})),more:false});
    await step("review_narration",{changes:[],checks:[],note:"通顺"});
    const rows=editableShots(project.messages.at(-1).plan.scenes);
    rows[0]={...rows[0],description:"改成面团的侧面特写。"};
    const script=editParagraph(rows,3,"split",{id:"split",label:"补充段落",automatic:true,originals:new Map(rows.map(row=>[row.shotId,row]))});
    await answer({approve:true,text:"确认",sound,script});
    const approved=readPlan(files).scenes;
    expect(approved.map(s=>s.storyCue)).toEqual([undefined,{ids:[2]},{ids:[3]},{ids:[4],part:1,of:2},{ids:[4],part:2,of:2},{ids:[5]},{ids:[6]}]);
    expect(approved.map(s=>!!s.authorVisual)).toEqual([true,true,true,false,false,true,true]);
    const board=await step("stage_narration",{style:"纸艺",scenes:[1,2,3,4,5,6,7].map(art)});
    expect(JSON.parse(board.messages[1].content).paragraphs.slice(3,5)).toMatchObject([1,2].map(part=>({hint:pictures[3],authorNote:true,part,of:2})));
    // Each half shows its own share of the picture. The rest stay as written.
    expect(readPlan(files).scenes.map(s=>s.description)).toEqual(["改成面团的侧面特写。",pictures[1],pictures[2],"日记翻到第4页","日记翻到第5页",pictures[4],pictures[5]]);
  });
});

describe("a quoted retake on a finished film",()=>{
  it.each(["narration","verbatim","both"])("keeps a single voice target from quote to recording for %s",async mode=>{
    const visual=mode==="both",strict=mode==="verbatim";
    const {db,project,run,files}=await reviewSession();
    const source=prepareManuscript({mode:"exact",text:"第一段。\n第二段。"}).source;
    const scenes=["第一段。\n","第二段。"].map((narration,i)=>({
      shotId:"s"+i,title:"镜头"+i,narration,duration:3,description:"展开书本",transition:"cut",
      ...(strict?{verbatim:true,sourcePart:i+1}:{}),
      ...(i?{voiceId:"old",voiceDuration:2,subtitles:[{text:"第二段。",start:0,end:2}]}:{})
    }));
    const part=JSON.stringify({html:'<div class="book">Book</div>',css:"",tracks:[
      {target:".book",start:0,duration:2,from:{opacity:0},to:{opacity:1}}]});
    files.set(MANIFEST,JSON.stringify(filmSpec({scenes,autoDuration:true,...(strict?{manuscript:source}:{})})));
    files.set("scenes/1.json",part);
    files.set("scenes/2.json",part);
    project.promptDuration=6;
    run.status="completed";
    run.tokenUsage.waived=true;
    db.asset={create:vi.fn()};
    db.assetReference={createMany:vi.fn()};
    db.animationSession.updateMany=({data})=>{Object.assign(project,data);return {count:1};};
    db.animationRun.create=({data})=>Object.assign(run,data,{id:"r2",eventSequence:0,pendingEdit:null});
    db.animationFile.createMany.mockImplementation(({data})=>data.forEach(row=>files.set(row.path,row.content)));
    const voice={mode:"library",provider:"test",id:"speaker",cost:2,quote:"offer"};
    const terms=run.tokenUsage.terms;
    const original={title:"镜头1",narration:"第二段。",transition:"cut",composition:"auto"};
    const edit={sessionId:"p",runId:"r",steps:4,nonce:"n",shotId:"s1",base:"展开书本",original,
      description:visual?"翻到最后一页":"展开书本",narration:"这是最后一句话。",...(strict?{reviseSource:true}:{}),
      retake:{visual,voice,model:"editor",revision:1000,terms}};
    const record={sessionId:"p",runId:"r",steps:4,revision:1000,voice,targets:["s1"],amount:2,
      correction:{shotId:"s1",text:edit.narration,cues:null,style:null,confirmed:true}};
    if (mode==="narration") {
      await expect(narrateAnimation("author",{...record,targets:["s0","s1"]})).rejects.toMatchObject({code:"ANIMATION_EDIT_CONFLICT"});
      await expect(narrateAnimation("author",{...record,amount:4})).rejects.toMatchObject({code:"ANIMATION_LIBRARY_CHANGED"});
      await narrateAnimation("author",record);
      expect(run.tokenUsage.operation).toBe("revoice");
      expect(run.status).toBe("running");
    } else {
      if (strict) {
        await expect(narrateAnimation("author",record)).rejects.toMatchObject({code:"ANIMATION_MANUSCRIPT_CHANGED"});
        await expect(controlAnimation("author",{...edit,reviseSource:false},"stageEdit")).rejects.toMatchObject({code:"ANIMATION_REVISION_STALE"});
      }
      await controlAnimation("author",edit,"stageEdit");
      await controlAnimation("author",edit,"stageEdit");
      expect(run.pendingEdit.shotId).toBe("s1");
      await controlAnimation("author",{sessionId:"p",runId:"r",steps:4,nonce:"n",revision:run.updatedAt.getTime(),apply:true},"resolveEdit");
      expect(run.status).toBe("paused");
      expect(run.tokenUsage.voiceLead).toBe(visual);
      if (visual) {
        expect(run.tokenUsage.onlyScene).toEqual([2]);
        expect(run.transcript[0].content).toContain("revised narration");
      } else expect(readPlan(files).manuscript).toMatchObject({original:source.text,text:"第一段。\n这是最后一句话。"});
      const resume={sessionId:"p",runId:"r2",steps:0,revision:run.updatedAt.getTime(),terms,revisionApproved:true};
      await expect(controlAnimation("author",{...resume,amount:4},"resume")).rejects.toMatchObject({code:"ANIMATION_LIBRARY_CHANGED"});
      await controlAnimation("author",{...resume,amount:2},"resume");
    }
    expect(run.tokenUsage).toMatchObject({voiceTargets:["s1"],voicePending:true,waived:false});
    expect(fake.sound).not.toHaveBeenCalled();
    expect(fake.debit).not.toHaveBeenCalled();
    fake.sound.mockResolvedValue({bytes:Buffer.from("sample"),duration:4,fixedCost:2,speechProvider:voice.provider,
      tokens:{inputTokens:0,cachedInputTokens:0,outputTokens:0}});
    await stepAnimationSession("author",{sessionId:"p",runId:"r2",steps:0});
    expect(fake.sound).toHaveBeenCalledOnce();
    expect(fake.sound.mock.calls[0][0]).toMatchObject({shotId:"s1",narration:edit.narration});
    expect(fake.provider).not.toHaveBeenCalled();
    expect(db.animationCharge.create).toHaveBeenCalledOnce();
    expect(run.status).toBe(visual?"running":strict?"completed":"candidate");
    expect(run.tokenUsage.voicePending).toBe(false);
    const plan=readPlan(files);
    expect(plan.scenes[0].voiceId).toBeUndefined();
    expect(plan.scenes[0].duration).toBe(3);
    expect(plan.scenes[1].duration).toBeGreaterThanOrEqual(4);
    expect(plan.scenes[1].voiceId).toBe(db.asset.create.mock.calls[0][0].data.id);
    expect(shotCaptions(plan.scenes[1],1080).map(c=>c.text).join("")).toBe(edit.narration);
    expect(files.get("scenes/1.json")).toBe(part);
  });
});
describe("script suggestions on the production queue",()=>{
  it("never forwards a manuscript to a different channel on resume",async()=>{
    const {db,project,run,data}=await reviewSession();
    project.messages.at(-1).plan.manuscript=prepareManuscript({mode:"guided",level:"summary",text:"已有文章。"}).source;
    run.tokenUsage.manuscriptChannel="other";
    await controlAnimation("author",{...data,restoreDetails:true},"suggest");
    await stepAnimationSession("author",data);
    expect(run.errorCode).toBe("ANIMATION_REFERENCE_BOUND");
    expect(fake.provider).not.toHaveBeenCalled();
    expect(db.animationCharge.create).not.toHaveBeenCalled();
  });
  it("sends the original article only to its authorized director and reviews restored evidence once",async()=>{
    const {db,project,run,data}=await reviewSession();
    const {source}=prepareManuscript({mode:"guided",level:"summary",text:"这是我的日记。\n昨天在广场上放风筝，忽然下雨。"});
    const plan=project.messages.at(-1).plan;
    plan.manuscript=source;
    plan.scenes[0].sourceParts=[1];
    run.tokenUsage.manuscriptChannel="editor";
    const reply={intent:"restore",changes:[{number:1,part:2,detail:"放风筝",text:"昨天在广场上放风筝时，忽然下雨了。",reason:"补回当时的情境"}]};
    fake.provider.mockResolvedValue({id:"result",usage:{prompt_tokens:800,completion_tokens:100},
      choices:[{finish_reason:"tool_calls",message:{tool_calls:[{id:"copy",function:{name:"suggest_copy",arguments:JSON.stringify(reply)}}]}}]});
    await controlAnimation("author",{...data,restoreDetails:true},"suggest");
    expect(JSON.stringify(run.tokenUsage.copyRequest)).not.toContain("放风筝");
    await stepAnimationSession("author",data);
    expect(fake.provider).toHaveBeenCalledOnce();
    const sent=fake.provider.mock.calls[0][0];
    expect(sent.messages[1].content).toContain("放风筝");
    expect(sent.messages.at(-1).content).toContain('"timing":"auto"');
    expect(project.messages.at(-1).copyReview.changes[0]).toMatchObject({sourcePart:2,detail:"放风筝"});
    expect(run.status).toBe("waiting_input");
    expect(db.animationCharge.create).toHaveBeenCalledOnce();
    expect(fake.sound).not.toHaveBeenCalled();
  });
  it.each([1,2])("settles exactly once and waits for approval even for a response targeting paragraph %i",async number=>{
    const {db,project,run,data}=await reviewSession();
    const reply={changes:[{number,text:"我改过了。",reason:"精简"}]};
    fake.provider.mockResolvedValue({id:"result",usage:{prompt_tokens:800,completion_tokens:100},
      choices:[{finish_reason:"tool_calls",message:{tool_calls:[{id:"copy",function:{name:"suggest_copy",arguments:JSON.stringify(reply)}}]}}]});
    await controlAnimation("author",data,"suggest");
    expect(run.status).toBe("running");
    await expect(controlAnimation("author",data,"suggest")).rejects.toMatchObject({code:"ANIMATION_RUN_BUSY"});
    await stepAnimationSession("author",data);
    expect(fake.provider).toHaveBeenCalledOnce();
    expect(fake.provider.mock.calls[0][0].tools.map(t=>t.function.name)).toEqual(["suggest_copy"]);
    expect(run.status).toBe("waiting_input");
    expect(run.tokenUsage.copyRequest).toBeUndefined();
    expect(run.transcript.at(-1).tool_calls[0].id).toBe("pending");
    expect(project.messages.at(-1)).toMatchObject({id:"review",kind:"script",copyReview:{rows:data.rows,invalid:number!==1}});
    expect(project.messages.at(-1).copyReview.changes.length).toBe(number===1?1:0);
    expect(project.messages.at(-1).plan.scenes[0].narration).toBe("最早的稿件。");
    expect(db.animationFile.createMany).not.toHaveBeenCalled();
    expect(db.animationCharge.create).toHaveBeenCalledOnce();
    expect(fake.sound).not.toHaveBeenCalled();
    await expect(stepAnimationSession("author",data)).rejects.toMatchObject({code:"ANIMATION_RUN_BUSY"});
    expect(fake.provider).toHaveBeenCalledOnce();
    // Until now only the open page advanced this run. Approval hands it to the server.
    expect(run.tokenUsage.background).not.toBe(true);
    await postAnimationMessage("author",{runId:"r",sessionId:"p",steps:5,revision:run.updatedAt.getTime(),text:"确认",approve:true,script:data.rows});
    expect(run.status).toBe("running");
    expect(run.tokenUsage.background).toBe(true);
    expect(project.messages.at(-2).copyReview).toBeUndefined();
    expect(project.messages.at(-2).plan.scenes[0].narration).toBe(data.rows[0].narration);
    expect(run.transcript.at(-1).tool_call_id).toBe("pending");
  });
  it("can abandon a paused suggestion without starting production or losing the draft",async()=>{
    const {project,run,data}=await reviewSession();
    await controlAnimation("author",data,"suggest");
    await controlAnimation("author",data,"pause");
    await controlAnimation("author",{...data,revision:run.updatedAt.getTime()},"returnToScript");
    expect(project.messages.at(-1).copyReview).toMatchObject({cancelled:true,rows:data.rows});
    expect(run.status).toBe("waiting_input");
    expect(fake.provider).not.toHaveBeenCalled();
    expect(fake.debit).not.toHaveBeenCalled();
  });
});
