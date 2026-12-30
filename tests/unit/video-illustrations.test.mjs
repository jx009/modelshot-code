import {it,expect,vi} from "vitest";
import {JSDOM} from "jsdom";
import {Readable} from "node:stream";
import {artBoard,artTurn,applyArtTurn,drawingList,drawingRequest,composeIllustrations} from "../../src/lib/video/illustration-director.js";
import {cutSlots,artEstimate,platePiece,moves,illustrationAssets} from "../../src/lib/video/illustrations.js";
import {jobSchema} from "../../src/lib/studio/tools.js";
import {filmSpec,editorPlan} from "../../src/lib/video/film-spec.js";
import {sceneDocument} from "../../src/lib/domain/studio/animation-templates.js";
import {checkProject,timeline,MANIFEST,publicUsage} from "../../src/lib/domain/studio/animation-project.js";
import {checkScene} from "../../src/lib/domain/studio/animation-checks.js";
import {advanceDrawings,repriceIllustrations} from "../../src/lib/domain/studio/illustration-jobs.js";
import {studioRequestId} from "../../src/lib/domain/studio/jobs.js";
import {encodePlates,receivePlates} from "../../src/lib/video/plate-transport.mjs";
import {referencedIds} from "../../src/lib/video/clip-sources.js";
import {prepareAnimation} from "../../src/lib/video/animation-media.js";

const choice={style:"ink",density:"standard"};
const offer={generate:2,edit:4,terms:"test",size:"16:9@1K",references:true};
const draft=()=>({title:"回家",scenes:[{shotId:"s1",title:"灯光",description:"回家",narration:"以前周五和朋友一起散步，现在只想早点回家。",voiceId:"sound",duration:18}]});
const makeOrder=()=>({...choice,...artEstimate(draft().scenes,choice,offer),offer,shots:[],assets:{},spent:0});
function story() {
  const order=makeOrder(),plan=draft();
  const {frames,slots}=artBoard(plan,order);
  const {batch}=artTurn(plan,order,frames,"16:9");
  const next=applyArtTurn(order,batch,{cast:"short hair",place:"office",shots:[
    {number:1,picture:"wide",cast:true,place:true,move:"left"},
    {number:2,picture:"phone",cast:false,place:false,move:"still"},
    {number:3,picture:"return",reuse:1,move:"in",x:32}
  ]});
  return {next,plan,slots};
}
it("separates speech, cuts and image charges, and keeps picture IDs out of playback code",async()=>{
  const {plan,next,slots}=story();
  const list=drawingList(next);
  expect(list.map(r=>r.key)).toEqual(["cast","place","art1","art2"]);
  expect(next.max).toBe(16);
  next.assets={cast:"castId",place:"placeId",art1:"wideId",art2:"phoneId"};
  const input=drawingRequest(next,list[2],"16:9");
  expect(input).toMatchObject({tool:"edit",assetId:"castId",referenceAssetIds:["placeId"],params:{referenceRoles:["person","scene"]}});
  expect(jobSchema.parse({...input,origin:"chat",documentId:"abc",documentVersion:1}).tool).toBe("edit");
  expect(drawingRequest(next,list[3],"16:9").tool).toBe("generate");
  const [part]=composeIllustrations(plan,next,slots,1280,720);
  expect(plan.scenes[0].panels.map(p=>p.imageId)).toEqual(["wideId","phoneId","wideId"]);
  expect(editorPlan(JSON.parse(JSON.stringify(filmSpec(plan)))).scenes[0].voiceId).toBe("sound");
  expect(referencedIds(plan).sort()).toEqual(["castId","phoneId","placeId","sound","wideId"]);
  const files=new Map([[MANIFEST,JSON.stringify(filmSpec(plan))],["scenes/1.json",JSON.stringify(part)]]);
  checkProject({kind:"html",promptDuration:18},files);
  const scenes=timeline(files);
  const document=sceneDocument([{...scenes[0],...part}],1280,720,18,"outline",{wideId:"plate:0",phoneId:"plate:1"});
  for(const privateValue of ["castId","wideId","phoneId","placeId"]) expect(document).not.toContain(privateValue);
  expect(document).toContain('"image0":"plate:0"');
  expect(document).toContain('"image1":"plate:1"');
  const fetch=vi.fn();
  vi.stubGlobal("fetch",fetch);
  try {
    const file=await prepareAnimation({mode:"scenes",compilePreview:true,sources:Object.fromEntries(files),scenes:scenes.map(s=>({...s,voiceId:null})),score:[],effects:false,originalMusic:false},{duration:18,width:1280,height:720},new AbortController().signal);
    expect(file.preview).toContain('"image1":"plate:1"');
    expect(fetch).not.toHaveBeenCalled();
  } finally {vi.unstubAllGlobals();}
});
it("keeps a bounded number of pictures when retimed, with exact total lengths and no empty rows",()=>{
  for(const n of [1,18,100,450]) {
    const rows=Array.from({length:60},(_,i)=>({duration:i%2?29.9:30.1}));
    const cuts=cutSlots(rows,n);
    expect(cuts.at(-1).group).toBeLessThan(n);
    expect(cuts.reduce((s,c)=>s+c.length,0)).toBeCloseTo(1800,6);
    expect(new Set(cuts.map(c=>c.row)).size).toBe(60);
    expect(cuts.every(c=>c.part<24)).toBe(true);
  }
  expect([...illustrationAssets([{panels:[{illustration:{},imageId:"a"},{imageId:"b"}]}])]).toEqual(["a"]);
});
it.each(moves.map(m=>[m[0]]))("validates the generated %s camera and keeps the frame covered",move=>{
  const piece=platePiece({move,x:29,y:63,amount:16},5,720,1280);
  checkScene(piece,5);
  for(const f of [piece.tracks[0].from,piece.tracks[0].to]) {
    expect(Math.abs(f.x)).toBeLessThanOrEqual((f.scale-1)*360);
    expect(Math.abs(f.y)).toBeLessThanOrEqual((f.scale-1)*640);
  }
});
it("only accepts a contiguous prefix of actual picture directions and never imports foreign references",()=>{
  const plan=draft(),order=makeOrder();
  const {frames}=artBoard(plan,order);
  expect(applyArtTurn(order,frames,{shots:[{number:1,picture:"  "},{number:2,picture:"out of order"}]})).toBe(order);
  const result=applyArtTurn(order,frames,{shots:[{number:1,picture:"一扇亮着灯的窗",reuse:3,imageId:"injected",x:-50,move:"arbitrary"},
    {number:3,picture:"out of order"}]});
  expect(result.shots[0]).toMatchObject({x:0,move:"still",reuse:0});
  expect(result.shots[0].picture).toBe("一扇亮着灯的窗");
  expect(result.shots[0].imageId).toBeUndefined();
  expect(result.shots).toHaveLength(1);
  expect(artTurn(plan,result,frames,"16:9").batch.map(b=>b.number)).toEqual([2,3]);
});
it("reconciles existing tasks before submitting, stops on unknown outcomes and does not double bill reuse",async()=>{
  const {next:order}=story();
  const db={tryOn:{findMany:vi.fn()}};
  const submit=vi.fn(async()=>({cost:2})),channels=vi.fn(async()=>({offer,config:{},caps:{}}));
  const advance=order=>advanceDrawings({userId:"u",session:{id:"s",promptRatio:"16:9"},run:{id:"abcdefgh",tokenUsage:{}},order},{db,channels,submit});
  const job=(key,status,id)=>({requestId:studioRequestId("u","film-art-abcdefgh-"+key+"-0"),status,creditCost:2,createTime:new Date(),resultData:id?{assets:[{id}]}:null});
  db.tryOn.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([job("cast","succeeded","a"),job("place","running")])
    .mockResolvedValueOnce([job("place","succeeded","b")]).mockResolvedValueOnce([job("art1","succeeded","c"),job("art2","failed")]);
  const first=await advance(order);
  expect(submit).toHaveBeenCalledTimes(2);
  const second=await advance(first.order);
  expect(second.order.spent).toBe(2);
  const third=await advance(second.order);
  const failed=await advance(third.order);
  expect(failed.order.assets).toEqual({cast:"a",place:"b",art1:"c"});
  expect(failed.errorCode).toBe("ILLUSTRATION_FAILED");
  expect(submit).toHaveBeenCalledTimes(2);
  db.tryOn.findMany.mockResolvedValueOnce([job("art2","succeeded","d")]);
  const end=await advance(failed.order);
  expect(end.complete).toBe(true);
  expect(end.progress).toEqual({done:4,total:4,spent:8});
});
it("rejects price drift and overspending before admission",async()=>{
  const {next:order}=story();
  const submit=vi.fn(),db={tryOn:{findMany:async()=>[]}};
  const go=()=>advanceDrawings({userId:"u",session:{id:"s"},run:{id:"abcdefgh",tokenUsage:{}},order},{db,channels:async()=>({offer:{...offer,terms:"different"}}),submit});
  await expect(go()).rejects.toMatchObject({code:"ILLUSTRATION_PRICE"});
  order.max=1;
  await expect(go()).rejects.toMatchObject({code:"ILLUSTRATION_PRICE"});
  expect(submit).not.toHaveBeenCalled();
});
it("requotes the remaining art without buying unused reference studies on a text-only route",()=>{
  const {next:order}=story();
  order.directed=true;
  order.spent=2;
  order.assets.cast="paid-cast";
  expect(publicUsage({artOrder:order}).artPlanning.pendingStudies).toBe(1);
  const textOnly={...offer,generate:5,edit:null,references:false,terms:"text"};
  const revised=repriceIllustrations(order,textOnly,{terms:"text",max:12});
  expect(drawingList(revised).map(item=>item.key)).toEqual(["cast","art1","art2"]);
  expect(drawingRequest(revised,drawingList(revised)[1],"16:9")).toMatchObject({tool:"generate",expectedCost:5});
  expect(revised.assets.cast).toBe("paid-cast");
  expect(revised.spent).toBe(2);
});
it("streams a bounded WebP archive to the isolated renderer and rejects damaged tails",async()=>{
  const json=JSON.stringify({pictureCount:2,preview:"测试"});
  const bytes=Buffer.from("RIFF0000WEBPTest");
  const chunks=[];
  for await(const part of encodePlates(json,[async()=>bytes,async()=>bytes])) chunks.push(part);
  const one=Buffer.concat(chunks),save=vi.fn();
  const load=buffer=>receivePlates(Readable.from([...buffer].map(n=>Buffer.from([n]))),Buffer.byteLength(json),1024,save);
  await expect(load(one)).resolves.toEqual(JSON.parse(json));
  expect(save).toHaveBeenCalledTimes(2);
  await expect(load(one.subarray(0,-1))).rejects.toThrow("Incomplete picture");
  await expect(load(Buffer.concat([one,bytes]))).rejects.toThrow("Unexpected trailing");
});

it("cuts on measured sentence ends without changing the voice-over or the approved count",()=>{
  const scene={duration:12,voiceDuration:12,voiceId:"v",voiceTiming:{marks:[[4,.45],[10,1]]},narration:"他回头。窗外下雨了。"};
  const slots=cutSlots([scene],2);
  expect(slots.map(x=>x.narration)).toEqual(["他回头。","窗外下雨了。"]);
  expect(slots[0].length).toBeCloseTo(5.4);
  expect(slots[1].length).toBeCloseTo(6.6);
});
it("includes an opted-in original only on the approved image calls and keeps the shot text private",()=>{
  const {next,plan,slots}=story();
  const supplied={id:"owned-original",role:"style"};
  const order={...next,supplied,assets:{cast:"cast",place:"place",art1:"one",art2:"two"}};
  const request=drawingRequest(order,drawingList(order)[2],"16:9");
  expect(request).toMatchObject({assetId:supplied.id,referenceAssetIds:["cast","place"],params:{referenceRoles:["style","person","scene"]}});
  expect(jobSchema.parse({...request,documentId:"doc",documentVersion:1,origin:"chat"}).assetId).toBe(supplied.id);
  expect(artEstimate([{duration:4}],choice,offer,"style")).toEqual({max:4,count:1,references:0});
  const [part]=composeIllustrations(plan,order,slots,1280,720);
  expect(referencedIds(plan)).toContain(supplied.id);
  const doc=sceneDocument([{...plan.scenes[0],start:0,index:1,...part}],1280,720,18,"off",{one:"plate:0",two:"plate:1"});
  expect(doc).not.toContain(supplied.id);
  expect(doc).not.toContain("short hair");
});
it("does not issue a fresh payment for a pending provider, lost result or timed-out request",async()=>{
  const {next:order}=story();
  const job=(key,status)=>({requestId:studioRequestId("u","film-art-abcdefgh-"+key+"-0"),creditCost:2,createTime:new Date(),status});
  const db={tryOn:{findMany:vi.fn()}},submit=vi.fn();
  const go=o=>advanceDrawings({userId:"u",session:{},run:{id:"abcdefgh",tokenUsage:{}},order:o},{db,submit});
  db.tryOn.findMany.mockResolvedValueOnce([job("cast","provider_pending"),job("place","cancel_requested")])
    .mockResolvedValueOnce([{...job("cast","running"),createTime:new Date(0)},job("place","succeeded")])
    .mockResolvedValueOnce([{...job("cast","succeeded"),originalAssetId:"a"},{...job("place","succeeded"),originalAssetId:"b"}]);
  const busy=await go(order);
  expect(busy.errorCode).toBeNull();
  const expired=await go(busy.order);
  expect(expired.errorCode).toBe("ILLUSTRATION_PENDING");
  expect(expired.order.failed).toBeUndefined();
  const success=await go(expired.order);
  expect(success.order.assets).toEqual({cast:"a",place:"b"});
  expect(submit).not.toHaveBeenCalled();
  const rate={...offer,generate:3,edit:5,terms:"new"};
  expect(()=>repriceIllustrations(success.order,rate,{terms:"old",max:14})).toThrow();
  expect(repriceIllustrations(success.order,rate,{terms:"new",max:14})).toMatchObject({max:14,spent:4});
});

function playRuntime() {
  const {next,plan,slots}=story();
  next.assets={cast:"a",place:"b",art1:"one",art2:"two"};
  const [source]=composeIllustrations(plan,next,slots,1280,720);
  const doc=sceneDocument([{...plan.scenes[0],start:0,index:1,ready:true,...source}],1280,720,18,"outline",{one:"plate:0",two:"plate:1"});
  return runtimeDocument(doc);
}
function runtimeDocument(doc) {
  const dom=new JSDOM(doc,{runScripts:"outside-only",pretendToBeVisual:true});
  const {window}=dom;
  window.HTMLImageElement.prototype.decode=vi.fn(async()=>{});
  const sent=vi.fn(),timers=[];
  window.postMessage=sent;
  window.setInterval=fn=>timers.push(fn);
  const shadows=[];
  const attach=window.Element.prototype.attachShadow;
  window.Element.prototype.attachShadow=function(options) {
    const root=attach.call(this,options);
    shadows.push(root);
    return root;
  };
  window.eval(window.document.scripts[0].textContent);
  return {dom,timeline:window.mainTimeline,shadows,sent,timers};
}
it("executes the actual sandbox runtime and paints the right camera, cutaway and return after seeks",async()=>{
  const {dom,timeline,shadows,sent}=playRuntime();
  try {
    const data="data:image/webp;base64,AA==";
    expect([...timeline.missingPictures()]).toEqual([0]);
    expect(sent.mock.calls.filter(([m])=>m.type==="need-picture").map(([m])=>m.slot)).toEqual([0,1]);
    timeline.mountPlate(0,data);
    await timeline.decodePictures();
    expect([...timeline.missingPictures()]).toEqual([]);
    expect(shadows[0].querySelector(".film-plate > img").getAttribute("src")).toBe(data);
    const start=shadows[0].querySelector(".film-plate").style.translate;
    timeline.pause(4);
    expect(shadows[0].querySelector(".film-plate").style.translate).not.toBe(start);
    timeline.pause(8);
    expect([...timeline.missingPictures()]).toEqual([1]);
    timeline.mountPlate(1,data);
    await timeline.decodePictures();
    timeline.pause(18);
    expect([...timeline.missingPictures()]).toEqual([]);
    expect(+shadows[2].querySelector(".film-plate").style.scale).toBeGreaterThan(1);
    timeline.pause(0);
    await timeline.decodePictures();
    expect(timeline.time()).toBe(0);
    expect(sent.mock.calls.at(-1)[0]).toMatchObject({type:"pictures",state:"ready"});
  } finally {dom.window.close();}
});
it("seeks across a long film, releases distant pictures and waits for both images only while blending",async()=>{
  const pictures={};
  const rows=Array.from({length:48},(_,i)=>{
    const imageId="asset"+i;
    pictures[imageId]="plate:"+i;
    return {...platePiece({move:"in"},5,1280,720),start:5*i,index:i+1,duration:5,
      transition:"fade",imageId,ready:true};
  });
  const {dom,timeline,shadows,sent}=runtimeDocument(sceneDocument(rows,1280,720,240,"off",pictures));
  try {
    const src="data:image/webp;base64,AA==";
    const showing=()=>[...dom.window.document.querySelectorAll("section")].flatMap((s,i)=>s.style.display==="block"?[i]:[]);
    const requested=()=>sent.mock.calls.filter(([m])=>m.type==="need-picture").map(([m])=>m.slot);
    expect(requested()).toEqual([0,1,2]);
    timeline.mountPlate(0,src);
    await timeline.decodePictures();
    timeline.pause(200.1);
    expect(showing()).toEqual([39,40]);
    expect([...timeline.missingPictures()]).toEqual([40,39]);
    expect(shadows[0].querySelector("img").hasAttribute("src")).toBe(false);
    timeline.mountPlate(40,src);
    await Promise.resolve();
    expect(timeline.decodingPictures()).toBe(true);
    timeline.pause(201);
    expect([...timeline.missingPictures()]).toEqual([]);
    await timeline.decodePictures();
    expect(timeline.decodingPictures()).toBe(false);
    expect(showing()).toEqual([40]);
    timeline.pause(200.2);
    expect([...timeline.missingPictures()]).toEqual([39]);
    timeline.mountPlate(39,src);
    await timeline.decodePictures();
    expect(timeline.decodingPictures()).toBe(false);
    timeline.pause(240);
    expect(showing()).toEqual([47]);
    timeline.pause(0);
    expect(showing()).toEqual([0]);
    expect(requested().length).toBeLessThan(16);
  } finally {dom.window.close();}
});
it("ends missing picture retries and accepts an explicit new attempt",()=>{
  const {dom,timeline,sent,timers}=playRuntime();
  try {
    const now=vi.spyOn(dom.window.Date,"now");
    for(let i=1;i<=10;i++) {
      timeline.mountPlate(0,null);
      now.mockReturnValue(2000000000000+i*6000);
      timers[0]();
    }
    expect(sent.mock.calls.filter(([m])=>m.type==="need-picture" && m.slot===0)).toHaveLength(3);
    expect(sent.mock.calls.some(([m])=>m.type==="pictures" && m.state==="failed")).toBe(true);
    dom.window.dispatchEvent(new dom.window.MessageEvent("message",{source:dom.window,data:{type:"picture-probe"}}));
    expect(sent.mock.calls.filter(([m])=>m.type==="need-picture" && m.slot===0)).toHaveLength(4);
  } finally {dom.window.close();}
});
