import {describe,expect,it} from "vitest";
import {applyNarration,approveWriting,narrationResult,scriptCard,writingStart} from "../../src/lib/domain/studio/narration-workflow.js";
import {narrationTurn} from "../../src/lib/domain/studio/narration-direction.js";
import {applyLook,applyMatch,editedReplay,LOOK_BATCH,lookTurn,screenCatalogue,spreadScreens} from "../../src/lib/domain/studio/screen-reading.js";
import {applyRebuild,rebuildBatch,rebuildProgress,rebuildSolo} from "../../src/lib/domain/studio/page-rebuild.js";

const A="asset_aaaaaaaaaaaaaaaa",B="asset_bbbbbbbbbbbbbbbb",C="asset_cccccccccccccccc";
const items=[{id:A,name:"01-form.png",alt:"合同表单",heading:"新建合同",before:"先打开新建合同页面。",w:1280,h:800},
  {id:B,name:"02-menu.png",after:"选好类型以后继续填写。",w:1280,h:800},{id:C,name:"photo.jpg",w:1200,h:800}];
const seen=[
  {image:1,kind:"interface",device:"desktop",app:"合同系统",page:"新建合同",summary:"空白的合同表单",
    controls:[{label:"合同名称",role:"input",box:[360,300,250,45]},{label:"合同类型",role:"select",box:[620,300,250,45]},{label:"",role:"button",box:[0,0,10,10]},{label:"越界",role:"button",box:[900,950,300,200]}],
    marks:[{note:"红框圈出了合同类型",box:[610,290,270,65]}]},
  {image:2,kind:"interface",device:"desktop",app:"合同系统",page:"新建合同",state:"合同类型的下拉菜单已展开",summary:"下拉菜单展开",sameScreenAs:1,
    controls:[{label:"类型A",role:"option",box:[620,350,250,40]},{label:"类型B",role:"option",box:[620,390,250,40]}]},
  {image:3,kind:"picture",device:"desktop",summary:"一张办公室照片",controls:[]},
];

const order="帮我基于这篇文章，做一个视频，需要你对这篇文章进行总结，优化后做出来哈，而不是原封不动按照原文：\n\n";
const article="大家好，我是小 Love。去年开始写观察日记。\n记录了 13 天，有 5 天下雨。\n雨后等了一分钟，窗外一片静音。这只是我的个人观察。";
const fact=(blocks,meaning,kind="example")=>({blocks,kind,meaning});
const planning={kind:"mixed",instructions:[{block:1,text:order}],treatment:"adapt",basis:"",
  title:"一本日记能说明什么",intent:"用第一人称讲清这次观察的局限",audience:"普通读者",voice:"有现场感的第一人称",
  language:"zh-CN",genre:"memoir",question:"山里总是下雨吗？",thread:"日记里的记录",takeaway:"短期观察不能预测长期天气。",omissions:[],
  beats:[{role:"example",point:"日记和天气",proof:"翻到有雨滴的日历页",facts:[fact([2],"小 Love 去年开始记录","experience"),fact([3],"13 天有 5 天下雨")]},
    {role:"evidence",point:"雨后的安静",proof:"窗外静下来",facts:[fact([4],"雨后等了 60 秒")]},
    {role:"resolution",point:"样本范围",proof:"拉远到整年的日历",facts:[fact([4],"雨后观察是个人经历","qualification")]}]};
const lines=["我是小 Love，去年开始记日记。13 天里，5 天下雨。","雨停以后我等了一分钟，窗外一点声音都没有。","这只是我那几天看到的，说明不了一整年的天气。"];
const checks=[{facts:[1],excerpt:"去年开始记日记"},{facts:[2],excerpt:"13 天里，5 天下雨"},{facts:[3],excerpt:"等了一分钟"},{facts:[4],excerpt:"只是我那几天看到的"}];
const sound={voice:{mode:"library",id:"v"},music:"original",effects:true,captions:"outline",tone:"auto"};
const context=extra=>({followups:[],sound,flexible:true,seconds:60,voiced:true,voiceInputs:62,ratio:"16:9",sessionId:"local",availableStyles:[],autoApprove:false,outputBudget:8000,...extra});
const read=result=>JSON.parse(result.changes.get("spec.json"));
const start=(list=items)=>({draft:true,scenes:[],orientation:"landscape",
  writing:writingStart(order+article,undefined,{seconds:60,flexible:true,manual:[],quick:false,research:false,style:"",limit:400,screens:{items:list}})});
function reply(plan,name,args,extra) {
  const ctx=context(extra),turn=narrationTurn(plan,ctx);
  const message=name?{tool_calls:[{id:"call",function:{name,arguments:JSON.stringify(args)}}]}:{content:"抱歉，我看不了这些图片。"};
  return {turn,result:narrationResult(plan,turn,{message},ctx,JSON.parse)};
}
// 一路走到“稿子定了，等着配图”。
function reviewed(first=start()) {
  let plan=read(reply(first,"describe_screens",{screens:seen}).result);
  plan=read(reply(plan,"plan_narration",planning).result);
  plan=read(reply(plan,"write_narration",{paragraphs:lines.map((text,i)=>({beat:i+1,text}))}).result);
  return reply(plan,"review_narration",{changes:[],checks,note:"核对完成"}).result;
}
const assign={shots:[
  {paragraph:1,steps:[{image:1,control:2,action:"click",say:"去年开始"},{image:2,control:2,action:"click",say:"5 天下雨"}]},
  {paragraph:2,steps:[{image:2}]},
  {paragraph:3,steps:[{image:3},{image:9,control:1}]},
]};

describe("reading the screenshots",()=>{
  it("looks at the screenshots before any writing, with the images attached in order",()=>{
    const plan=start();
    expect(plan.writing.stage).toBe("look");
    const {turn,result}=reply(plan,"describe_screens",{screens:seen});
    expect(turn.stage).toBe("look");
    expect(turn.images).toEqual([{number:1,id:A},{number:2,id:B},{number:3,id:C}]);
    expect(turn.tools[0].function.name).toBe("describe_screens");
    expect(JSON.parse(turn.messages[1].content).images[0]).toMatchObject({image:1,fileName:"01-form.png",caption:"合同表单",section:"新建合同",textBefore:"先打开新建合同页面。"});
    const saved=read(result);
    expect(saved.writing.stage).toBe("plan");
    expect(result.usagePatch.writingStage).toBe("plan");
    const [first,second,third]=saved.writing.input.screens.items;
    // 没有名字的控件和越界到看不见的控件不记。
    expect(first.read.controls).toEqual([{label:"合同名称",role:"input",box:[.36,.3,.25,.045]},{label:"合同类型",role:"select",box:[.62,.3,.25,.045]},{label:"越界",role:"button",box:[.9,.95,.1,.05]}]);
    expect(first.read.marks).toEqual([{note:"红框圈出了合同类型",box:[.61,.29,.27,.065]}]);
    expect(second.read).toMatchObject({same:1,state:"合同类型的下拉菜单已展开"});
    expect(third.read.kind).toBe("picture");
  });

  it("reads a long set in batches and remembers earlier screens",()=>{
    const many=Array.from({length:LOOK_BATCH+2},(_,i)=>({id:"asset_"+String(i).padStart(16,"0"),name:`${i+1}.png`,w:1280,h:800}));
    const first=reply(start(many),"describe_screens",{screens:many.slice(0,LOOK_BATCH).map((_,i)=>({image:i+1,kind:"interface",device:"desktop",page:"页面"+(i+1),summary:"s",controls:[]}))});
    const saved=read(first.result);
    expect(saved.writing.stage).toBe("look");
    const next=narrationTurn(saved,context());
    expect(next.images.map(image=>image.number)).toEqual([LOOK_BATCH+1,LOOK_BATCH+2]);
    expect(JSON.parse(next.messages[1].content).earlierImages).toHaveLength(LOOK_BATCH);
  });

  it("marks screenshots the reply left out as unread instead of asking again",()=>{
    const saved=applyLook({items},[0,1,2],{screens:[seen[0]]});
    expect(saved.items.map(item=>item.read===null)).toEqual([false,true,true]);
    expect(screenCatalogue(saved)[1]).toMatchObject({image:2,unread:true,textAfter:"选好类型以后继续填写。"});
    expect(()=>applyLook({items},[0,1,2],{screens:[{image:7}]})).toThrow(/1, 2, 3/);
  });

  it("retries once and then carries on without reading, so a film is never held up",()=>{
    const once=reply(start(),null,null);
    expect(once.result.changes.size).toBe(0);
    expect(once.result.usagePatch.writingProblem).toMatch(/describe_screens/);
    const again=reply(start(),null,null,{stalled:1,problem:once.result.usagePatch.writingProblem});
    expect(again.turn.messages[0].content).toContain("Previous validation feedback");
    const saved=read(again.result);
    expect(saved.writing.stage).toBe("plan");
    expect(saved.writing.input.screens.items.every(item=>item.read===null)).toBe(true);
    expect(again.result.status).toBe("running");
    expect(again.result.noCharge).toBe(true);
  });
});

describe("writing and matching",()=>{
  it("shows the writer what is on the screenshots, without positions",()=>{
    const looked=read(reply(start(),"describe_screens",{screens:seen}).result);
    const turn=narrationTurn(looked,context());
    expect(turn.stage).toBe("plan");
    expect(turn.messages[0].content).toContain("screenshots lists the real screens");
    const shown=JSON.parse(turn.messages[1].content).screenshots;
    expect(shown[0]).toMatchObject({image:1,page:"新建合同",controls:["合同名称","合同类型","越界"],authorMarks:["红框圈出了合同类型"]});
    expect(JSON.stringify(shown)).not.toContain("box");
    const writing=narrationTurn(read(reply(looked,"plan_narration",planning).result),context());
    expect(writing.stage).toBe("write");
    expect(JSON.parse(writing.messages[1].content).screenshots).toHaveLength(3);
  });

  it("matches screenshots after the script is settled and before the author sees it",()=>{
    const result=reviewed();
    expect(result.question).toBeUndefined();
    expect(result.status).toBe("running");
    const plan=read(result);
    expect(plan).toMatchObject({draft:true,writing:{stage:"match"}});
    expect(plan.scenes).toHaveLength(3);
    const {turn,result:matched}=reply(plan,"assign_screens",assign);
    expect(turn.images).toBeUndefined();
    const sent=JSON.parse(turn.messages[1].content);
    expect(sent.paragraphs.map(row=>row.text)).toEqual(lines);
    // 照片不是界面，不拿来演示操作。
    expect(sent.screenshots.map(row=>row.image)).toEqual([1,2]);
    expect(sent.screenshots[0].controls[1]).toEqual({control:2,label:"合同类型",role:"select"});
    expect(matched.status).toBe("waiting_input");
    expect(matched.usagePatch.writingStage).toBe("approval");
    const final=matched.question.plan;
    expect(final.draft).toBeUndefined();
    expect(final.scenes.map(scene=>scene.narration)).toEqual(lines);
    expect(final.scenes[0].replay).toEqual({screens:{[A]:{w:1280,h:800,device:"desktop"},[B]:{w:1280,h:800,device:"desktop"}},steps:[
      {image:A,box:[.62,.3,.25,.045],action:"click",c:2,label:"合同类型",say:"去年开始"},
      {image:B,box:[.62,.39,.25,.04],action:"click",c:2,label:"类型B",say:"5 天下雨"}]});
    expect(final.scenes[1].replay.steps).toEqual([{image:B}]);
    expect(final.scenes[2].replay).toBeUndefined();
    // 确认页拿到的是每张截图用没用上，拿不到控件清单和原始输入。
    const card=scriptCard(final);
    expect(card.writing.input).toBeUndefined();
    expect(card.writing.screens).toEqual([{image:1,id:A,name:"01-form.png",page:"新建合同",kind:"interface",used:true,w:1280,h:800},
      {image:2,id:B,name:"02-menu.png",page:"新建合同",kind:"interface",used:true,w:1280,h:800},{image:3,id:C,name:"photo.jpg",page:"一张办公室照片",kind:"picture",used:false,w:1200,h:800}]);
  });

  it("drops what the reply invents and keeps the rest",()=>{
    const plan=read(reviewed());
    const matched=applyMatch(plan,{shots:[{paragraph:1,steps:[{image:1,control:99,say:"稿子里没有的话"},{image:1,mark:1,action:"point"},{image:2,control:1,action:"type",text:"类型A"}]},
      {paragraph:8,steps:[{image:1}]},{paragraph:2,steps:"all"}]});
    expect(matched.scenes[0].replay.steps).toEqual([{image:A},{image:A,box:[.61,.29,.27,.065],action:"point",label:"红框圈出了合同类型"},
      {image:B,box:[.62,.35,.25,.04],action:"type",c:1,label:"类型A",text:"类型A"}]);
    expect(matched.scenes[1].replay).toBeUndefined();
  });

  it("shows the screenshots in order when matching keeps failing, and still reaches the author",()=>{
    const plan=read(reviewed());
    expect(reply(plan,null,null,{stalled:1}).result.question).toBeUndefined();
    const {result}=reply(plan,null,null,{stalled:2});
    expect(result.status).toBe("waiting_input");
    expect(result.question.plan.scenes.map(scene=>scene.replay?.steps)).toEqual([[{image:A}],[{image:B}],undefined]);
    expect(spreadScreens({...plan,scenes:plan.scenes.slice(0,1)}).scenes[0].replay.steps).toEqual([{image:A},{image:B}]);
  });

  it("skips matching when nothing can be shown",()=>{
    const first=start([{id:C,name:"photo.jpg",w:1200,h:800}]);
    let plan=read(reply(first,"describe_screens",{screens:[{...seen[2],image:1}]}).result);
    plan=read(reply(plan,"plan_narration",planning).result);
    plan=read(reply(plan,"write_narration",{paragraphs:lines.map((text,i)=>({beat:i+1,text}))}).result);
    const {result}=reply(plan,"review_narration",{changes:[],checks,note:"核对完成"});
    expect(result.status).toBe("waiting_input");
    expect(result.question.plan.scenes.some(scene=>scene.replay)).toBe(false);
  });
});

describe("the author's changes at confirmation",()=>{
  const replay={screens:{[A]:{w:1280,h:800,device:"desktop"}},steps:[{image:A,box:[.62,.3,.25,.045],action:"click",label:"合同类型"},{image:A}]};
  it("moves a target, switches the demonstration off and on, and ignores anything else",()=>{
    expect(editedReplay(replay,{boxes:[[.1,.2,.3,.1],null]}).steps[0].box).toEqual([.1,.2,.3,.1]);
    expect(editedReplay(replay,{boxes:[[.1,.2,.3,.1],[.5,.5,.1,.1]]}).steps[1]).toEqual({image:A});
    expect(editedReplay(replay,{off:true}).off).toBe(true);
    expect(editedReplay({...replay,off:true},{off:false}).off).toBeUndefined();
    expect(editedReplay({...replay,off:true},{boxes:[null,null]}).off).toBe(true);
    // 位置不合规或数量对不上：保持原样。
    expect(editedReplay(replay,{boxes:[[.9,.2,.3,.1],null]})).toEqual(replay);
    expect(editedReplay(replay,{boxes:[[.1,.2,.3,.1]]})).toEqual(replay);
    expect(editedReplay(replay,undefined)).toEqual(replay);
    expect(editedReplay(null,{off:true})).toBeNull();
  });
  it("swaps a step to another of the author's screenshots, changes what it does and what is typed",()=>{
    const list={items:[{id:A,w:1280,h:800,read:{kind:"interface",device:"desktop"}},{id:B,w:390,h:844,read:{kind:"interface",device:"phone"}},{id:C,w:1200,h:800,read:{kind:"picture"}}]};
    const marked={...replay,steps:[{...replay.steps[0],c:2},{image:A}]};
    const swapped=editedReplay(marked,{images:[B,null],actions:["type","point"],texts:["年度合同",null],boxes:[null,[.1,.1,.3,.2]]},list);
    expect(swapped.screens).toEqual({[A]:{w:1280,h:800,device:"desktop"},[B]:{w:390,h:844,device:"phone"}});
    // 换了图，原来记的控件不再算数；新加的指示先用作者给的位置。
    expect(swapped.steps).toEqual([{image:B,box:[.62,.3,.25,.045],action:"type",label:"合同类型",text:"年度合同"},{image:A,box:[.1,.1,.3,.2],action:"point"}]);
    // 没给位置的新指示放在画面中间；改成“只展示”就不再有鼠标。
    expect(editedReplay(marked,{actions:["show","click"]},list).steps).toEqual([{image:A,label:"合同类型"},{image:A,box:[.4,.44,.2,.12],action:"click"}]);
    // 不是输入就不带要输入的字。照片、别人的素材、看图清单里没有的图一律不换。
    expect(editedReplay({...marked,steps:[{...marked.steps[0],action:"type",text:"旧"},{image:A}]},{actions:["click",null]},list).steps[0].text).toBeUndefined();
    expect(editedReplay(marked,{images:[C,"asset_dddddddddddddddd"]},list)).toEqual(marked);
    expect(editedReplay(marked,{images:[B,null]})).toEqual(marked);
  });
  it("lets a target the author moved stand, and keeps following the rebuilt element otherwise",()=>{
    const marked={...replay,steps:[{...replay.steps[0],c:2},{image:A}]};
    expect(editedReplay(marked,{boxes:[[.1,.2,.3,.1],null]}).steps[0]).toEqual({image:A,box:[.1,.2,.3,.1],action:"click",label:"合同类型"});
    expect(editedReplay(marked,{boxes:[[.62,.3,.25,.045],null]}).steps[0].c).toBe(2);
  });
});

describe("rebuilding the screenshots as pages",()=>{
  const shots=[1,2,3].map(number=>({number,visualSummary:"界面演示",layout:"界面居中",animation:"镜头慢慢推近，鼠标移到按钮上",handoff:"接到下一镜"}));
  const film=()=>approveWriting(reply(read(reviewed()),"assign_screens",assign).result.question.plan);
  const staged=extra=>applyNarration(film(),"stage_narration",{style:"纸上插画",scenes:shots},context(extra));
  const good={detail:92,layout:98,largest:.2,regions:[]},poor={detail:61,layout:88,largest:9,regions:[[640,200,320,160]]};
  const drawn=(c,box,score=good,extra)=>({page:{w:1280,h:800,html:`<div class="f" data-c="${c}">请选择</div>`,css:".f{color:#333}",crops:[[20,10,160,36]]},tagged:[c],score,
    measure:{controls:[{c,box,paper:"#ffffff",size:14,pad:8,line:[box[0]+8,box[1]+9,42,18]}],overlaps:[],clipped:[],text:"请选择\n类型A\n类型B",...extra}});
  const next=(plan,pageCheck,extra)=>applyNarration(plan,"rebuild_screen",{},context({pageCheck,...extra}));

  it("carries the screenshots past confirmation and starts only when pages can be checked",()=>{
    expect(film().writing.screens.items.map(item=>item.id)).toEqual([A,B,C]);
    const off=staged();
    expect(off.usagePatch.writingStage).toBe("done");
    expect(read(off).writing.screens).toBeUndefined();
    const on=staged({canRebuild:true});
    // 配音和画图要等页面重画完才开始。
    expect(on.usagePatch).toMatchObject({writingStage:"rebuild",pageProgress:{done:0,total:2}});
    expect(on.usagePatch.voicePending).toBeUndefined();
    // 照片不是界面，不重画。
    expect(read(on).writing.rebuild).toEqual({queue:[A,B]});
  });

  it("asks for one page at the size of the picture it sends, with the controls to mark",()=>{
    const plan=read(staged({canRebuild:true}));
    const turn=narrationTurn(plan,context({pageSize:[1280,800]}));
    expect(turn.stage).toBe("rebuild");
    expect(turn.screen).toBe(A);
    expect(turn.tools[0].function.name).toBe("rebuild_screen");
    const data=JSON.parse(turn.messages[1].content);
    expect(data).toMatchObject({pageWidth:1280,pageHeight:800,app:"合同系统",screen:"新建合同",mustMark:[2]});
    expect(data.controls[1]).toEqual({number:2,label:"合同类型",role:"select",box:[794,240,320,36]});
    expect(data.authorMarks).toEqual([{note:"红框圈出了合同类型",around:[781,232,346,52]}]);
    expect(turn.messages[0].content).toContain("do not guess");
    expect(turn.renderLast).toBeNull();
  });

  it("keeps a page that matches, puts it on every shot that plays the screenshot and moves on",()=>{
    let plan=read(next(read(staged({canRebuild:true})),drawn(2,[793,240,320,36])));
    expect(plan.writing.rebuild.results).toEqual({[A]:{page:true,detail:92,layout:98,largest:.2,tries:1}});
    expect(plan.writing.rebuild.jobs).toBeUndefined();
    const page=plan.scenes[0].replay.pages[A];
    expect(page).toMatchObject({w:1280,h:800,crops:[[20,10,160,36]],controls:{2:[.6195,.3,.25,.045]},styles:{2:{paper:"#ffffff",size:14,line:[801,249,42,18]}}});
    expect(plan.scenes[1].replay.pages).toBeUndefined();
    // 同一个页面的另一个状态：把已经画好的那一页交给它，只改不同的地方。
    const turn=narrationTurn(plan,context({pageSize:[1280,800]}));
    expect(turn.screen).toBe(B);
    expect(JSON.parse(turn.messages[1].content).basePage.html).toBe(page.html);
    expect(turn.messages[0].content).toContain("Change only what is different");
  });

  it("says what is wrong, tries again, and plays the screenshot when no attempt is good enough",()=>{
    const start=read(next(read(staged({canRebuild:true})),drawn(2,[793,240,320,36])));
    const once=next(start,drawn(2,[100,600,200,30],poor,{overlaps:[{first:"类型A",second:"类型B",at:[620,360]}]}));
    expect(once.usagePatch).toMatchObject({writingStage:"rebuild",pageProgress:{done:1,total:2}});
    let plan=read(once);
    expect(plan.writing.rebuild.jobs[B].tries).toBe(1);
    expect(plan.writing.rebuild.jobs[B].feedback).toMatchObject({overlappingText:[{first:"类型A"}],misplacedControls:[{number:2,label:"类型B"}],differs:{detailScore:61,areas:[[640,200,320,160]]}});
    const turn=narrationTurn(plan,context({pageSize:[1280,800]}));
    const data=JSON.parse(turn.messages[1].content);
    expect(data.review.differs.detailScore).toBe(61);
    expect(data.previousAttempt.html).toContain("data-c");
    expect(data.basePage).toBeUndefined();
    expect(turn.renderLast).toMatchObject({w:1280,h:800});
    // 没过安全检查的回答也算一次，原因原样告诉它。
    plan=read(next(plan,{problem:"Remove <img>."}));
    expect(plan.writing.rebuild.jobs[B]).toMatchObject({tries:2,feedback:{rejected:"Remove <img>."}});
    const last=next(plan,drawn(2,[793,312,320,32],poor),{voiceLead:true});
    expect(last.usagePatch).toMatchObject({writingStage:"done",voicePending:true});
    plan=read(last);
    expect(plan.writing.stage).toBe("done");
    expect(plan.writing.screens).toBeUndefined();
    expect(plan.writing.rebuild).toBeUndefined();
    expect(plan.writing.rebuilt).toMatchObject({[A]:{page:true},[B]:{page:false,tries:3}});
    // 第一镜两张截图：一张播重画的页面，一张播原图。
    expect(Object.keys(plan.scenes[0].replay.pages)).toEqual([A]);
    expect(plan.scenes[1].replay.pages).toBeUndefined();
  });

  it("settles for the best usable attempt after the last try",()=>{
    const fair={detail:81,layout:92,largest:2.4,regions:[[0,0,64,64]]};
    let plan=read(staged({canRebuild:true}));
    for (const score of [fair,{...fair,detail:82},poor]) plan=read(next(plan,drawn(2,[793,240,320,36],score)));
    expect(plan.writing.rebuild).toMatchObject({results:{[A]:{page:true,detail:82,tries:3}}});
    expect(plan.writing.rebuild.jobs).toBeUndefined();
  });

  it("never holds the film up: no renderer, a failed picture or a model that cannot answer all fall back to the screenshot",()=>{
    const start=read(staged({canRebuild:true}));
    const gone=next(start,{unavailable:true});
    expect(gone.usagePatch.writingStage).toBe("done");
    expect(read(gone).scenes[0].replay.pages).toBeUndefined();
    // 一张没拍成：这张照原图播，下一张继续；连着两张没拍成就全部照原图播。
    const missed=read(next(start,{failed:true}));
    expect(missed.writing.rebuild).toMatchObject({misses:1,results:{[A]:{page:false,tries:1}}});
    expect(next(missed,{failed:true}).usagePatch.writingStage).toBe("done");
    // 模型连续答不上来。
    const ctx=context({stalled:1,pageSize:[1280,800]}),turn=narrationTurn(start,ctx);
    const silent=narrationResult(start,turn,{message:{content:"抱歉，我画不出来。"}},ctx,JSON.parse);
    expect(silent).toMatchObject({status:"running",noCharge:true});
    expect(read(silent).writing.rebuild).toMatchObject({results:{[A]:{page:false}}});
    const first=narrationResult(start,turn,{message:{content:"抱歉。"}},context({pageSize:[1280,800]}),JSON.parse);
    expect(first.problem).toContain("rebuild_screen");
    expect(first.changes.size).toBe(0);
  });

  it("draws several screenshots in one step, each with its own tries, and makes a later state wait for the page it starts from",()=>{
    const start=read(staged({canRebuild:true}));
    // 第二张是第一张的另一个状态：等第一张画完，照着它改。
    expect(rebuildBatch(start)).toEqual([A]);
    expect(rebuildBatch(applyRebuild(start,drawn(2,[793,240,320,36])))).toEqual([B]);
    // 两张互不相干的截图：一步里一起画。
    const apart={...start,writing:{...start.writing,screens:{...start.writing.screens,items:start.writing.screens.items.map(item=>item.id===B?{...item,read:{...item.read,same:undefined}}:item)}}};
    expect(rebuildBatch(apart)).toEqual([A,B]);
    expect(rebuildBatch(apart,1)).toEqual([A]);
    const second=narrationTurn(apart,context({pageSize:[1280,800],pageScreen:B}));
    expect(second.screen).toBe(B);
    expect(second.baseScreen).toBeUndefined();
    // 后一张先回来、没画好：只记在它自己名下，第一张还是从头算。
    let plan=applyRebuild(apart,drawn(2,[100,600,200,30],poor),{screen:B});
    expect(plan.writing.rebuild.jobs).toMatchObject({[B]:{tries:1,feedback:{differs:{detailScore:61}}}});
    expect(rebuildProgress(plan)).toEqual({done:0,total:2});
    expect(narrationTurn(plan,context({pageSize:[1280,800]})).renderLast).toBeNull();
    expect(narrationTurn(plan,context({pageSize:[1280,800],pageScreen:B})).renderLast).toMatchObject({w:1280,h:800});
    // 第一张画好：收下它，后一张的进度不受影响；这一步的结果经流程保存。
    const saved=next(plan,drawn(2,[793,240,320,36]),{pageScreen:A});
    expect(saved.usagePatch).toMatchObject({writingStage:"rebuild",pageProgress:{done:1,total:2}});
    plan=read(saved);
    expect(plan.writing.rebuild.jobs).toMatchObject({[B]:{tries:1}});
    expect(rebuildBatch(plan)).toEqual([B]);
    // 已经收尾的截图，晚到的结果不算数。
    expect(applyRebuild(plan,drawn(2,[793,240,320,36],poor),{screen:A})).toBe(plan);
    // 被限流以后改回一张一张画。
    expect(rebuildBatch(rebuildSolo(apart))).toEqual([A]);
    // 渲染服务用不了：同一步里其他截图的结果也不再收，全部照原图播放。
    const off=applyRebuild(apart,{unavailable:true},{screen:B});
    expect(rebuildBatch(off)).toEqual([]);
    expect(rebuildProgress(off)).toEqual({done:2,total:2});
    expect(next(off,drawn(2,[793,240,320,36]),{pageScreen:A}).usagePatch.writingStage).toBe("done");
    // 同一步里两张都没拍成：当渲染服务用不了。
    const twice=applyRebuild(applyRebuild(apart,{failed:true},{screen:B}),{failed:true},{screen:A});
    expect(twice.writing.rebuild).toMatchObject({off:true,misses:2});
  });
});

it("asks about the batch it was given",()=>{
  const turn=lookTurn({items:[{...items[0],read:null},items[1]]});
  expect(turn.batch).toEqual([1]);
  expect(turn.images).toEqual([{number:2,id:B}]);
});

describe("pictures taken from a screen recording",()=>{
  // 一段录屏里挑出的三张画面，加一张作者另外给的截图。
  const frames=[{id:A,name:"demo 0:04.jpg",clip:1,at:4.25,w:1366,h:768},{id:B,name:"demo 0:09.jpg",clip:1,at:9,change:[600,340,260,220],w:1366,h:768},
    {id:C,name:"demo 0:15.jpg",clip:1,at:15.5,change:[0,0,1000,1000],w:1366,h:768}];
  const looked=[
    {image:1,kind:"interface",device:"desktop",app:"合同系统",page:"新建合同",summary:"空白的合同表单",pointer:[700,320],
      controls:[{label:"合同名称",role:"input",box:[360,300,250,45]},{label:"合同类型",role:"select",box:[620,300,250,45]}],
      next:{action:"click",control:2,label:"合同类型"}},
    {image:2,kind:"interface",device:"desktop",app:"合同系统",page:"新建合同",state:"下拉菜单已展开",summary:"下拉菜单展开",sameScreenAs:1,pointer:[500,500],
      controls:[{label:"类型B",role:"option",box:[620,390,250,40]}],next:{action:"click",label:"不清楚",sure:true}},
    {image:3,kind:"interface",device:"desktop",app:"桌面",page:"整个桌面",summary:"几个窗口叠在一起",redraw:false,controls:[],next:{action:"key",text:"Enter",minor:true}},
  ];

  it("shows each picture with the one that follows and asks what was done in between",()=>{
    const six=Array.from({length:LOOK_BATCH+1},(_,i)=>({id:"asset_"+String(i).padStart(16,"0"),name:`${i}.jpg`,clip:1,at:i*3,w:1366,h:768}));
    const turn=lookTurn({items:six});
    // 这一批最后一张的后一张也附上，只看不描述。
    expect(turn.batch).toEqual([0,1,2,3,4]);
    expect(turn.images.map(image=>image.number)).toEqual([1,2,3,4,5,6]);
    const sent=JSON.parse(turn.messages[1].content);
    expect(sent.peek).toEqual([6]);
    expect(sent.images[4].recording).toEqual({clip:1,time:"0:12",next:6});
    expect(turn.messages[0].content).toContain("recording.next");
    // 普通截图不加这些说明；另一段录屏的画面不算“后一张”。
    expect(lookTurn({items}).messages[0].content).not.toContain("recording.next");
    const two=lookTurn({items:[{...frames[0]},{...frames[1],clip:2}]});
    expect(JSON.parse(two.messages[1].content).images[0].recording).toEqual({clip:1,time:"0:04"});
    expect(JSON.parse(lookTurn({items:frames}).messages[1].content).images[1].recording).toEqual({clip:1,time:"0:09",changedFromPrevious:[600,340,260,220],next:3});
    // 画面里一直在动的那一块（摄像头小窗）告诉模型：那不是软件的一部分。
    const filmed=lookTurn({items:[{...frames[0],cam:[675,620,300,380]},frames[1]]});
    expect(JSON.parse(filmed.messages[1].content).images[0].recording).toEqual({clip:1,time:"0:04",alwaysMoving:[675,620,300,380],next:2});
    expect(filmed.messages[0].content).toContain("recording.alwaysMoving");
  });

  it("keeps the recognised step with each picture and marks the unsure ones",()=>{
    const saved=applyLook({items:frames},[0,1,2],{screens:looked});
    const [first,second,third]=saved.items.map(item=>item.read);
    expect(first.next).toEqual({action:"click",c:2});
    expect(first.pointer).toEqual([.7,.32]);
    // 说是点击却没指出控件：用鼠标停着的位置，并记成拿不准。
    expect(second.next).toEqual({action:"click",c:2,sure:false});
    expect(second.controls[1]).toEqual({label:"不清楚",role:"other",box:[.47,.465,.06,.07]});
    expect(third).toMatchObject({plain:true,next:{action:"key",text:"Enter",minor:true}});
    // 普通截图不记这些。
    expect(applyLook({items},[0],{screens:[{...looked[0]}]}).items[0].read.next).toBeUndefined();
    const shown=screenCatalogue(saved);
    expect(shown[0]).toMatchObject({image:1,recording:1,time:"0:04",recordedStep:{action:"click",control:"合同类型"}});
    expect(shown[1].recordedStep).toEqual({action:"click",control:"不清楚",uncertain:true});
    expect(shown[2]).toMatchObject({recordedStep:{action:"key",text:"Enter"},incidental:true});
  });

  it("tells the writer and the matcher to follow the recorded steps, and leaves a whole desktop as it is",()=>{
    const first={draft:true,scenes:[],orientation:"landscape",
      writing:writingStart(order+article,undefined,{seconds:60,flexible:true,manual:[],quick:false,research:false,style:"",limit:400,screens:{items:frames}})};
    let plan=read(reply(first,"describe_screens",{screens:looked}).result);
    const writer=narrationTurn(plan,context());
    expect(writer.messages[0].content).toContain("recordedStep is what the author did");
    expect(narrationTurn(read(reply(start(),"describe_screens",{screens:seen}).result),context()).messages[0].content).not.toContain("recordedStep");
    plan=read(reply(plan,"plan_narration",planning).result);
    plan=read(reply(plan,"write_narration",{paragraphs:lines.map((text,i)=>({beat:i+1,text}))}).result);
    plan=read(reply(plan,"review_narration",{changes:[],checks,note:"核对完成"}).result);
    const {turn,result}=reply(plan,"assign_screens",{shots:[
      {paragraph:1,steps:[{image:1,control:2,action:"click",say:"去年开始"},{image:2,control:2,action:"click",say:"5 天下雨"}]},{paragraph:2,steps:[{image:3}]}]});
    expect(turn.messages[0].content).toContain("its step uses the recorded control");
    const sent=JSON.parse(turn.messages[1].content).screenshots;
    expect(sent[0]).toMatchObject({recording:1,time:"0:04",recordedStep:{action:"click",control:2}});
    const final=result.question.plan;
    // 录屏画面自带鼠标：照原画面播放时不再叠一个。
    expect(final.scenes[0].replay.screens[A]).toEqual({w:1366,h:768,device:"desktop",pointer:true});
    expect(final.scenes[1].replay.screens[C]).toEqual({w:1366,h:768,device:"desktop"});
    const card=scriptCard(final).writing.screens;
    expect(card[0]).toMatchObject({clip:1,at:4.25});
    expect(card[0].doubt).toBeUndefined();
    expect(card[1]).toMatchObject({clip:1,at:9,doubt:true});
    // 与教程无关的步骤拿不准也不提醒。
    expect(card[2].doubt).toBeUndefined();
  });
});

it("does not redraw a screen the reader said cannot be drawn as a page",async()=>{
  const {rebuildQueue}=await import("../../src/lib/domain/studio/page-rebuild.js");
  const read={kind:"interface",device:"desktop",controls:[],marks:[]};
  const screens={items:[{id:A,w:1366,h:768,read},{id:B,w:1920,h:1080,read:{...read,plain:true}}]};
  const plan={scenes:[{replay:{screens:{},steps:[{image:A},{image:B}]}}]};
  expect(rebuildQueue(plan,screens)).toEqual([A]);
});
