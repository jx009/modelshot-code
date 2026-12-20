import {describe,expect,it,vi} from "vitest";
import {filmSpec,editorPlan} from "../../src/lib/video/film-spec.js";
import {shotCaptions} from "../../src/lib/video/animation-director.js";
import {prepareManuscript,intactManuscript,spokenSeconds} from "../../src/lib/video/manuscript.js";
import {applyToolCalls,MANIFEST,projectMode,readPlan} from "../../src/lib/domain/studio/animation-project.js";
import {animationTools} from "../../src/lib/domain/studio/animation-tools.js";
import {bindManuscript,manuscriptContext,manuscriptDirection,planAdaptation,reopenManuscript} from "../../src/lib/domain/studio/manuscript-plan.js";
import {animationCatalog,createAnimationSession,controlAnimation,narrateAnimation,postAnimationMessage,stepAnimationSession} from "../../src/lib/domain/studio/animation-agent.js";
import {editableShots} from "../../src/lib/video/shot-plan.js";
import {applySuggestions} from "../../src/lib/video/script-editor.js";

const fake=vi.hoisted(()=>({db:{},provider:vi.fn(),debit:vi.fn(),sound:vi.fn(),config:vi.fn()}));
vi.mock("../../src/lib/prisma.js",()=>({prisma:fake.db}));
vi.mock("../../src/lib/domain/studio/providers.js",()=>({
  studioConfig:fake.config,imageClient:()=>({chat:{completions:{create:fake.provider}}})
}));
vi.mock("../../src/lib/domain/studio/animation-sound.js",()=>({
  validateSound:vi.fn(),preflightSpeech:vi.fn(),speak:fake.sound,animationVoiceLibrary:vi.fn()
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
  const save=({data})=>{Object.assign(run,data,{updatedAt:new Date(run.updatedAt.getTime()+1)});return {count:1};};
  Object.assign(db,{
    $transaction:fn=>fn(db),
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
    const step=async(name,args)=>{
      fake.provider.mockResolvedValueOnce({id:name,usage:{prompt_tokens:800,completion_tokens:100},
        choices:[{finish_reason:"tool_calls",message:{tool_calls:[{id:name+run.eventSequence,function:{name,arguments:JSON.stringify(args)}}]}}]});
      await stepAnimationSession("author",{...cursor(),workerRevision:run.updatedAt.getTime()});
      return fake.provider.mock.calls.at(-1)?.[0];
    };
    const answer=async data=>postAnimationMessage("author",{...cursor(),revision:run.updatedAt.getTime(),...data});
    return {db,project,run,files,step,answer,input,sessionId,sound};
  }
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
    await postAnimationMessage("author",{runId:"r",sessionId:"p",steps:5,revision:run.updatedAt.getTime(),text:"确认",approve:true,script:data.rows});
    expect(run.status).toBe("running");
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
