import {describe,expect,it} from "vitest";
import {applyNarration,narrationResult,writingStart} from "../../src/lib/domain/studio/narration-workflow.js";
import {narrationTurn} from "../../src/lib/domain/studio/narration-direction.js";
import {missingFigures,supportedFigures} from "../../src/lib/domain/studio/narration-figures.js";
import {auditEvidence} from "../../src/lib/domain/studio/writing-brief.js";
import {resultTrace} from "../../src/lib/domain/studio/animation-agent-trace.js";

const order="帮我基于这篇文章，做一个视频，需要你对这篇文章进行总结，优化后做出来哈，而不是原封不动按照原文：\n\n";
const article="大家好，我是小 Love。去年开始写观察日记。\n记录了 13 天，有 5 天下雨。\n雨后等了一分钟，窗外一片静音。这只是我的个人观察。";
const raw=order+article;
const fact=(blocks,meaning,kind="example")=>({blocks,kind,meaning});
const planning={kind:"mixed",instructions:[{block:1,text:order}],treatment:"adapt",basis:"",
  title:"一本日记能说明什么",intent:"用第一人称讲清这次观察的局限",audience:"普通读者",voice:"有现场感的第一人称",
  language:"zh-CN",genre:"memoir",question:"山里总是下雨吗？",thread:"日记里的记录",takeaway:"短期观察不能预测长期天气。",omissions:[],
  beats:[{role:"example",point:"日记和天气",proof:"翻到有雨滴的日历页",facts:[fact([2],"小 Love 去年开始记录","experience"),fact([3],"13 天有 5 天下雨")]},
    {role:"evidence",point:"雨后的安静",proof:"窗外静下来",facts:[fact([4],"雨后等了 60 秒")]},
    {role:"resolution",point:"样本范围",proof:"拉远到整年的日历",facts:[fact([4],"雨后观察是个人经历","qualification")]}]};
const sound={voice:{mode:"library",id:"v"},music:"original",effects:true,captions:"outline",tone:"auto"};
const context=extra=>({followups:[],sound,flexible:true,seconds:60,voiced:true,voiceInputs:62,ratio:"16:9",sessionId:"local",availableStyles:[],
  autoApprove:false,outputBudget:8000,...extra});
const read=result=>JSON.parse(result.changes.get("spec.json"));
const start=options=>({draft:true,scenes:[],orientation:"landscape",writing:writingStart(raw,undefined,{seconds:60,flexible:true,manual:[],quick:false,research:false,style:"",limit:400,...options})});
const planned=(args=planning,extra)=>read(applyNarration(start(),"plan_narration",args,context(extra)));
const lines=["我是小 Love，去年开始记日记。13 天里，5 天下雨。","雨停以后我等了一分钟，窗外一点声音都没有。","这只是我那几天看到的，说明不了一整年的天气。"];
const written=(extra)=>read(applyNarration(planned(),"write_narration",{paragraphs:lines.map((text,i)=>({beat:i+1,text}))},context(extra)));
// One model reply, through the same door as production.
function reply(plan,name,args,extra) {
  const ctx=context(extra),turn=narrationTurn(plan,ctx);
  const message={tool_calls:[{id:"call",function:{name,arguments:JSON.stringify(args)}}]};
  return {turn,result:narrationResult(plan,turn,{message},ctx,JSON.parse)};
}
const fields=turn=>Object.keys(turn.tools[0].function.parameters.properties);
const checks=[{facts:[1],excerpt:"去年开始记日记"},{facts:[2],excerpt:"13 天里，5 天下雨"},{facts:[3],excerpt:"等了一分钟"},{facts:[4],excerpt:"只是我那几天看到的"}];

describe("figures stated another way",()=>{
  const unsupported=(copy,source)=>missingFigures(copy,value=>supportedFigures(source).has(value));
  it.each([["等了 60 秒","等了一分钟"],["共 4 种方法","一共有四种方法"],["第 4 个原因","第四个原因"],["有 30000 人","有 3 万人"],
    ["有 3 万人","有 30,000 人"],["占 30%","占三成"],["半小时后","30 分钟后"],["过了 12 个月","过了一年"],["约 1.5 倍","约 1.50 倍"]
  ])("accepts %s for %s",(copy,source)=>expect(unsupported(copy,source)).toEqual([]));
  it.each([["涨到 90","涨到 90%",["90"]],["1128 年","1127 年",["1128"]],["来了 60 人","等了一分钟",["60"]],["共 5 种","一共有四种",["5"]]
  ])("still refuses %s for %s",(copy,source,figures)=>expect(unsupported(copy,source)).toEqual(figures));
  it("lets a plan keep a fact whose figure the source spells out",()=>{
    expect(planned().writing.facts[2]).toMatchObject({beat:2,meaning:"雨后等了 60 秒"});
  });
  it("names every unsupported figure of a plan in one message",()=>{
    const beats=structuredClone(planning.beats);
    beats[0].facts[1].meaning="14 天有 5 天下雨";
    beats[1].facts[0].meaning="雨后等了 90 秒";
    expect(()=>applyNarration(start(),"plan_narration",{...planning,beats},context()))
      .toThrow(/unsupported numbers in beat 1, fact 2: 14; beat 2, fact 3: 90\./);
  });
});

describe("writing without bookkeeping",()=>{
  it("places paragraphs that arrive without a number when their idea is certain",()=>{
    const all=reply(planned(),"write_narration",{paragraphs:lines.map(text=>({text}))});
    expect(all.result.problem).toBeUndefined();
    expect(read(all.result).writing).toMatchObject({stage:"review",paragraphs:lines.map((text,i)=>({beat:i+1,text}))});
    const one=reply(planned(),"write_narration",{paragraphs:[{text:lines[0]}],more:true});
    expect(read(one.result).writing.paragraphs).toEqual([{beat:1,text:lines[0]}]);
    expect(one.result.shape).toEqual({paragraphs:1,numbered:0,first:undefined});
  });
  it("does not guess when unnumbered paragraphs could belong to several ideas",()=>{
    const {result}=reply(planned(),"write_narration",{paragraphs:[{text:lines[0]},{text:lines[1]}],more:true});
    expect(result.changes.size).toBe(0);
    expect(result).toMatchObject({fault:"order",usagePatch:{narrow:"write"}});
    expect(result.problem).toContain("idea 1 of 3 comes next");
  });
  it.each([["empty",{paragraphs:[]},"No new paragraph was received"],
    ["order",{paragraphs:[{beat:3,text:lines[2]}]},"numbered beat 3, but idea 1 of 3 comes next"]
  ])("says what a rejected batch contained: %s",(fault,args,message)=>{
    const {result}=reply(planned(),"write_narration",args);
    expect(result.fault).toBe(fault);
    expect(result.problem).toContain(message);
    const trace=resultTrace({source:"worker",retry:0},{message:{tool_calls:[{function:{name:"write_narration"}}]}},result,{});
    expect(trace).toMatchObject({issue:"script_paragraphs",fault,shape:{paragraphs:args.paragraphs.length}});
    expect(JSON.stringify(trace)).not.toContain("天气");
  });
  it("recognizes a replay of what is already saved",()=>{
    const saved=read(reply(planned(),"write_narration",{paragraphs:[{beat:1,text:lines[0]}],more:true}).result);
    const {result}=reply(saved,"write_narration",{paragraphs:[{beat:1,text:lines[0]}],more:true});
    expect(result).toMatchObject({fault:"replayed",usagePatch:{narrow:"write"}});
  });
  it("keeps writing one paragraph at a time once the batch format has failed, and returns to it nowhere in that stage",()=>{
    const plan=planned();
    // No failure is pending any more: the last single paragraph was accepted.
    const first=reply(plan,"write_narration",{text:lines[0]},{narrow:"write",stalled:0,problem:null});
    expect(fields(first.turn)).toEqual(["text","sources"]);
    expect(first.result.usagePatch.narrow).toBeUndefined();
    const second=reply(read(first.result),"write_narration",{text:lines[1]},{narrow:"write"});
    expect(fields(second.turn)).toEqual(["text","sources"]);
    const last=reply(read(second.result),"write_narration",{text:lines[2]},{narrow:"write"});
    expect(read(last.result).writing).toMatchObject({stage:"review",paragraphs:lines.map((text,i)=>({beat:i+1,text}))});
    // The next stage starts in its own normal format.
    expect(last.result.usagePatch.narrow).toBeNull();
    expect(fields(narrationTurn(plan,context()))).toEqual(["paragraphs","more"]);
  });
});

describe("review that keeps what is right",()=>{
  it("finds each quote in the idea of its fact, whatever paragraph number came with it",()=>{
    const {result}=reply(written(),"review_narration",{changes:[],checks:checks.map(row=>({...row,paragraph:3})),note:"核对完成"});
    expect(result.problem).toBeUndefined();
    expect(result.question).toMatchObject({kind:"script"});
  });
  it("gives a reason for every fact that stays pending",()=>{
    const facts=[{id:1,beat:1,parts:[1],meaning:"去年开始记录"},{id:2,beat:2,parts:[2],meaning:"雨后很安静"},{id:3,beat:2,parts:[2],meaning:"只是个人观察"}];
    const paragraphs=[{beat:1,text:"我是小 Love，去年开始记日记。"},{beat:2,text:"雨停以后，窗外一点声音都没有。"}];
    const audit=auditEvidence(facts,paragraphs,[{facts:[1],excerpt:"去年开始记日记"},{facts:[2],excerpt:"去年开始记日记"},{facts:[3],excerpt:"这句话稿子里没有"}]);
    expect(audit.pendingFacts).toEqual([2,3]);
    expect(audit.reasons.get(2)).toContain("spoken in another idea");
    expect(audit.reasons.get(3)).toContain("not in the narration of idea 2");
  });
  it("lists every open problem at once and saves what was verified",()=>{
    const draft=written();
    draft.writing.paragraphs[1].text="雨停以后我等了 90 秒，窗外一点声音都没有。";
    const {result}=reply(draft,"review_narration",{changes:[],checks:[checks[0],{facts:[4],excerpt:"稿子里没有这句"}],note:"核对"});
    expect(result.problem).toContain("Fix unsupported numbers in paragraph 2 (beat 2): 90");
    expect(result.problem).toContain("Restore the figures and qualifications of fact 3 in beat 2: 60");
    expect(result.problem).toContain("Restore and verify missing facts 2, 3, 4");
    expect(result.problem).toContain("Fact 2: no check was returned for it.");
    expect(result.problem).toContain("Fact 4: the excerpt is not in the narration of idea 3.");
    expect(read(result).writing.reviewDraft).toMatchObject({pendingFacts:[2,3,4],checks:[{facts:[1],paragraph:1}]});
    const trace=resultTrace({source:"worker",retry:0},{message:{tool_calls:[{function:{name:"review_narration"}}]}},result,{});
    expect(trace).toMatchObject({issue:"script_numbers",issues:["script_numbers","script_evidence"],shape:{checks:2,changes:0}});
  });
  it("asks for every pending idea in one request and completes from one reply",()=>{
    const first=reply(written(),"review_narration",{changes:[],checks:[checks[0],checks[1]],note:"核对"});
    const saved=read(first.result);
    expect(saved.writing.reviewDraft.pendingFacts).toEqual([3,4]);
    const ctx={problem:first.result.problem};
    const turn=narrationTurn(saved,context(ctx));
    expect(turn.focus).toEqual({reviewBeats:[2,3]});
    expect(fields(turn)).toEqual(["ideas"]);
    const data=JSON.parse(turn.messages[1].content);
    expect(data.ideas.map(idea=>({beat:idea.beat,pending:idea.pendingFacts,paragraphs:idea.paragraphs}))).toEqual([
      {beat:2,pending:[3],paragraphs:[lines[1]]},{beat:3,pending:[4],paragraphs:[lines[2]]}]);
    expect(turn.messages[0].content).toContain("Fact 3: no check was returned for it.");
    const {result}=reply(saved,"review_narration",{ideas:[{beat:2,checks:[{facts:[3],excerpt:"等了一分钟"}]},
      {beat:3,checks:[{facts:[4],excerpt:"只是我那几天看到的"}]}]},ctx);
    expect(result.problem).toBeUndefined();
    expect(result.question.plan.scenes.map(scene=>scene.narration)).toEqual(lines);
  });
  it("reminds the editor once, then takes the next reply as the decision",()=>{
    const first=reply(written(),"review_narration",{changes:[],checks:[checks[0],checks[1]],note:"核对"}).result;
    expect(first.problem).toContain("Restore and verify missing facts 3, 4");
    const saved=read(first);
    expect(saved.writing.reviewDraft.rounds).toBe(1);
    // One quote still cannot be found. The script goes ahead anyway, and the
    // open item is kept as a count for the production record only.
    const second=reply(saved,"review_narration",{ideas:[{beat:2,checks:[{facts:[3],excerpt:"稿子里没有这句"}]},
      {beat:3,checks:[{facts:[4],excerpt:"只是我那几天看到的"}]}]}).result;
    expect(second.problem).toBeUndefined();
    expect(second.question.kind).toBe("script");
    expect(second.question.plan.scenes.map(scene=>scene.narration)).toEqual(lines);
    expect(second.question.plan.writing.review.open).toEqual({figures:0,facts:1});
    expect(JSON.stringify(second.question.text)).not.toContain("3");
    expect(narrationTurn(saved,context({narrow:"review"})).focus).toEqual({reviewBeat:2});
    expect(narrationTurn(saved,context({stalled:2})).focus).toEqual({reviewBeat:2});
  });
  it("uses the editor's correction of a flagged figure after one reminder",()=>{
    const draft=written();
    draft.writing.paragraphs[1].text="雨停以后我等了 90 秒，窗外一点声音都没有。";
    const saved=read(reply(draft,"review_narration",{changes:[],checks:[checks[0],checks[1]],note:"核对"}).result);
    expect(saved.writing.reviewDraft.pendingFacts).toEqual([3,4]);
    const {result}=reply(saved,"review_narration",{ideas:[{beat:2,paragraphs:["雨停以后我等了一会儿，窗外一点声音都没有。"],reason:"去掉原文没有的数字",checks:[]},
      {beat:3,checks:[{facts:[4],excerpt:"稿子里没有这句"}]}]});
    // The editor was reminded once and removed the figure. That reply is the
    // decision, so the corrected line goes into the script.
    expect(result.problem).toBeUndefined();
    expect(result.question.plan.scenes[1].narration).toBe("雨停以后我等了一会儿，窗外一点声音都没有。");
    expect(result.question.plan.writing.review.open.figures).toBe(0);
  });
  it("leaves out only the edit that does not fit and says why",()=>{
    // An uploaded recording cannot grow, so the length is a hard limit here.
    const fixed={flexible:false,seconds:22,sound:{...sound,voice:{mode:"upload"}}};
    const {result}=reply(written(fixed),"review_narration",{changes:[
      {beat:1,paragraphs:["我是小 Love，去年开始记日记。13 天里，有 5 天下雨。"],reason:"更口语"},
      {beat:3,paragraphs:["这只是我那几天看到的，说明不了一整年的天气。"+"所以别把它当成结论。".repeat(12)],reason:"展开"}],
      checks:[{facts:[1],excerpt:"去年开始记日记"},{facts:[2],excerpt:"有 5 天下雨"},{facts:[3],excerpt:"等了一分钟"},{facts:[4],excerpt:"所以别把它当成结论"}],note:"核对"},fixed);
    expect(result.problem).toContain("Your edit of idea 3 was not saved");
    expect(result.problem).toContain("Restore and verify missing facts 4");
    const draft=read(result).writing.reviewDraft;
    expect(draft.paragraphs.map(p=>p.text)).toEqual(["我是小 Love，去年开始记日记。13 天里，有 5 天下雨。",lines[1],lines[2]]);
    expect(draft.pendingFacts).toEqual([4]);
  });
});

describe("length that follows the words",()=>{
  const fixed={flexible:false,seconds:22};
  it("lets the film run longer when the editor's correction needs the room, without a note to the author",()=>{
    const longer="这只是我那几天看到的，说明不了一整年的天气。"+"所以别把它当成结论。".repeat(12);
    const {result}=reply(written(fixed),"review_narration",{changes:[{beat:3,paragraphs:[longer],reason:"展开"}],
      checks:[...checks.slice(0,3),{facts:[4],excerpt:"所以别把它当成结论"}],note:"收窄了结论。"},fixed);
    expect(result.problem).toBeUndefined();
    expect(result).toMatchObject({extended:true,usagePatch:{flexible:true},question:{kind:"script",plan:{autoDuration:true}}});
    expect(result.question.lengthened).toBeUndefined();
    expect(result.question.text).toBe("收窄了结论。");
    expect(result.question.plan.scenes.at(-1).narration).toBe(longer);
  });
  it("never stretches an uploaded recording",()=>{
    const upload={...fixed,sound:{...sound,voice:{mode:"upload"}}};
    const {result}=reply(written(upload),"review_narration",{changes:[{beat:3,paragraphs:["这只是我那几天看到的。"+"所以别把它当成结论。".repeat(14)],reason:"展开"}],
      checks,note:"核对"},upload);
    expect(result.extended).toBeUndefined();
    expect(result.usagePatch.flexible).toBeUndefined();
    expect(result.problem).toContain("Your edit of idea 3 was not saved");
  });
  it("keeps the length the author picked in view after the film was allowed to run longer",()=>{
    const draft=written();
    draft.writing.extended=60;
    const turn=narrationTurn(draft,context());
    expect(turn.messages[0].content).toContain('"preferredSeconds":60');
    expect(turn.messages[0].content).toContain("preferredSeconds is the length the author picked");
    expect(narrationTurn(written(),context()).messages[0].content).not.toContain("preferredSeconds");
  });
});

describe("rules stated before the first attempt",()=>{
  it("tells the planner, the writer and the editor what the application will check",()=>{
    expect(narrationTurn(start(),context()).messages[0].content).toContain("The application checks every figure in a fact's meaning against the blocks that fact cites.");
    const writer=narrationTurn(planned(),context()).messages[0].content;
    expect(writer).toContain("The application checks every figure you speak against the source parts of that idea's facts.");
    expect(writer).toContain("The application measures speech at about 3.5 Chinese characters");
    const editor=narrationTurn(written(),context());
    expect(editor.messages[0].content).toContain("The application finds each excerpt inside the idea its fact was planned for");
    expect(editor.messages[0].content).toMatch(/"draftSeconds":\d+,"spareSeconds":\d+/);
    const {checks:check,restored}=editor.tools[0].function.parameters.properties;
    expect(check.items.required).toEqual(["facts","excerpt"]);
    expect(restored.items.required).toEqual(["part","excerpt"]);
  });
});

describe("length that cannot grow any further",()=>{
  it("keeps the chosen length when even the longest film cannot hold the edit, and saves the rest of the reply",()=>{
    const fixed={flexible:false,seconds:22};
    // Past the character capacity of one film, which no length can raise.
    const chunk=("这只是我那几天看到的。"+"所以别把它当成结论，一年的天气要看一整年的记录。".repeat(20)).slice(0,390);
    const {result}=reply(written(fixed),"review_narration",{changes:[
      {beat:1,paragraphs:["我是小 Love，去年开始记日记。13 天里，有 5 天下雨。"],reason:"更口语"},
      {beat:3,paragraphs:Array.from({length:19},(_,i)=>chunk+(i+1)),reason:"展开"}],
      checks:[{facts:[1],excerpt:"去年开始记日记"},{facts:[2],excerpt:"有 5 天下雨"},{facts:[3],excerpt:"等了一分钟"}],note:"核对"},fixed);
    expect(result.extended).toBeUndefined();
    expect(result.usagePatch.flexible).toBeUndefined();
    expect(result.problem).toContain("Your edit of idea 3 was not saved");
    expect(read(result).writing.reviewDraft.paragraphs.map(p=>p.text)).toEqual(["我是小 Love，去年开始记日记。13 天里，有 5 天下雨。",lines[1],lines[2]]);
  });
});
