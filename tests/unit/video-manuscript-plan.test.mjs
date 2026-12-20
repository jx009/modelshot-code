import {describe,expect,it,vi} from "vitest";
import {filmSpec,editorPlan} from "../../src/lib/video/film-spec.js";
import {shotCaptions} from "../../src/lib/video/animation-director.js";
import {prepareManuscript,intactManuscript} from "../../src/lib/video/manuscript.js";
import {applyToolCalls,MANIFEST,projectMode,readPlan} from "../../src/lib/domain/studio/animation-project.js";
import {animationTools} from "../../src/lib/domain/studio/animation-tools.js";
import {bindManuscript,manuscriptDirection,summarySource} from "../../src/lib/domain/studio/manuscript-plan.js";
import {animationCatalog,controlAnimation,narrateAnimation,postAnimationMessage,stepAnimationSession} from "../../src/lib/domain/studio/animation-agent.js";
import {editableShots} from "../../src/lib/video/shot-plan.js";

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
  const project={...session,outlining:true,direction:{...session.direction,subjectScope:{kind:"source",summary:true}}};
  const files=draft("作者做了 13 次观察。\n无关的开场白。\n其中 5 次下雨。",{mode:"guided",level:"summary"});
  function outline(line="我的 13 次观察里，有 5 次下雨。",sourceParts=[3,1]) {
    const args={question:"下雨多吗？",takeaway:"这只是我的观察。",thread:"我的日记",beats:[{role:"example",point:"记录天气",proof:"翻开我的日记",sourceParts,line}]};
    return applyToolCalls(project,{tool_calls:[{id:"story",function:{name:"write_story",arguments:JSON.stringify(args)}}]},files,false);
  }
  it("grounds an abridged script in reordered passages and stages it across shots",()=>{
    const tool=animationTools("html","plan",false,false,true,project.direction.subjectScope,true)[0];
    expect(tool.function.parameters.properties.beats.items.required).toContain("sourceParts");
    const staging=animationTools("html","plan",false,false,false,project.direction.subjectScope,true)[0];
    expect(staging.function.parameters.properties.scenes.items.required).toContain("beat");
    const result=outline();
    expect(result.problem).toBeUndefined();
    const saved=readPlan(result.changes,true);
    expect(saved.manuscript.citations).toEqual([[3,1]]);
    const rows=["我的 13 次观察里，","有 5 次下雨。"].map((scriptText,i)=>({...shot(i+1,scriptText),beat:1}));
    const staged=call(filesFor(saved),rows,false,{...project,outlining:false});
    expect(staged.problem).toBeUndefined();
    const plan=staged.question.plan;
    expect(plan.scenes[1].sourceParts).toEqual([3,1]);
    const spec=filmSpec(plan,{portable:true});
    expect(spec.fullScript).toBe("我的 13 次观察里，有 5 次下雨。");
    expect(JSON.stringify(spec)).not.toContain("无关的开场白");
    expect(call(filesFor(saved),[{...rows[0],scriptText:"临时换稿。"}]).problem).toBeTruthy();
  });
  it("rejects fabricated numbers and out-of-range supporting passages",()=>{
    expect(outline("有 10 次下雨。").problem).toContain("numbers");
    expect(outline(undefined,[4]).problem).toContain("sourceParts");
  });
  it("normalizes thousands separators without joining neighboring numbers or English words",()=>{
    const {source}=prepareManuscript({mode:"guided",level:"summary",text:"调查人数分别是 100，200 和 1,000。"});
    const line="Now here are 1000 replies.";
    const story={beats:[{line,sourceParts:[1]}]};
    const cited=summarySource(source,story,story,{flexible:true},60);
    const stage=lines=>bindManuscript(cited,lines.map(narration=>({beat:1,narration})),false,{flexible:true},60,story);
    expect(()=>stage(["Now here","are 1000 replies."])).not.toThrow();
    expect(()=>stage(["Nowhere are 1000 replies."])).toThrow("exact line");
    for (const line of ["100 人。","200 人。"]) {
      const reordered={beats:[{line,sourceParts:[1]}]};
      expect(()=>summarySource(source,reordered,reordered,{flexible:true},60)).not.toThrow();
    }
    for (const line of ["100200 人。","100% 的人。"]) {
      const invalid={beats:[{line,sourceParts:[1]}]};
      expect(()=>summarySource(source,invalid,invalid,{flexible:true},60)).toThrow("numbers");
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
    expect(full.question.plan.scenes.map(s=>s.sourceParts)).toEqual([[3,1],[3,1]]);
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
