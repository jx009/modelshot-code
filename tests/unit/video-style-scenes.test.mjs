import {describe,it,expect} from "vitest";
import {animationStyles} from "../../src/lib/video/animation-styles.js";
import {styleRequest} from "../../src/lib/domain/studio/style-direction.js";
import {composeStyle,drawingHandoff,drawingProgram} from "../../src/lib/domain/studio/style-renderer.js";
import {renderStyleScene,hasSceneProgram} from "../../src/lib/video/style-scenes/index.js";
import {locate,projection} from "../../src/lib/video/style-scenes/map.js";
import {checkScene,authoredSize} from "../../src/lib/domain/studio/animation-checks.js";
import {applyToolCalls,scenePath,MANIFEST} from "../../src/lib/domain/studio/animation-project.js";
import {animationTools,sceneProgramTools} from "../../src/lib/domain/studio/animation-tools.js";
import {filmSpec,editorPlan} from "../../src/lib/video/film-spec.js";
import {sceneMotionIssue} from "../../src/lib/video/shot-composition.js";
import {studyFrames,studyDesign} from "../../src/components/animation/style-studies.js";
import {canvasSize,sceneDocument} from "../../src/lib/domain/studio/animation-templates.js";
import {emergencyCaption} from "../../src/lib/domain/studio/drawing-review.js";

const chosen=id=>styleRequest(id).template;
const galleryOnly=["compare-fold","cut-zoom","lab","stamp","print","glass","tactile","peach"];
const session={kind:"html",fixedTemplate:true,approvedProduction:true,version:1,requireIllustration:true,direction:{lesson:true},promptRatio:"16:9",promptDuration:10};
const plan={title:"行程",styleTemplate:chosen("night-map"),arrangement:{mood:"warm",bpm:80,climax:1},
  scenes:[1,2].map(i=>({title:"地点"+i,narration:"一段新的旅程。",description:"沿线旅行",duration:5,transition:"cut"}))};
const files=new Map([[MANIFEST,JSON.stringify(filmSpec(plan))]]);
const withStyle=id=>new Map([[MANIFEST,JSON.stringify(filmSpec({...plan,styleTemplate:chosen(id)}))]]);
const route={heading:"向北出发",action:"advance",focus:2,items:[{label:"广州"},{label:"上海"},{label:"北京"}]};
const call=(files,name,args)=>applyToolCalls(session,{tool_calls:[{id:"one",function:{name,arguments:JSON.stringify(args)}}]},files,false);
function validate(part,dur) {
  expect(part.html).not.toMatch(/NaN|undefined|Infinity|<script|<animate/);
  expect(authoredSize(part)).toBeLessThanOrEqual(64000);
  const targets=checkScene(part,dur,true,true);
  expect(sceneMotionIssue(part,dur,targets)).toBeNull();
  for (const ref of part.html.matchAll(/(?:url\(#|href="#)([\w-]+)/g)) expect(part.html).toContain('id="'+ref[1]+'"');
}

describe("portable template programs",()=>{
  it("all demos compile for the real film validator in all canvas sizes",()=>{
    const failures=[];
    for (const item of animationStyles) {
      const template=chosen(item.id);
      expect(hasSceneProgram(template),item.id).toBe(!galleryOnly.includes(item.id));
      expect(studyDesign(item.id),item.id).toBeTruthy();
      for (const ratio of ["16:9","9:16","4:3","1:1"]) {
        const [width,height]=canvasSize(ratio);
        try {
          const part=renderStyleScene(template,studyDesign(item.id),{width,height,duration:7.73});
          if (galleryOnly.includes(item.id)) {
            expect(part).toBeNull();
            validate(studyFrames(item,true,ratio)[0],5);
          } else validate(part,7.73);
        } catch (error) {failures.push([item.id,ratio,error.message.slice(0,135)]);}
      }
      for (const part of studyFrames(item,true)) {
        try {validate(part,part.duration);} catch(error) {failures.push([item.id,"preview",error.message.slice(0,135)]);}
      }
    }
    expect(failures).toEqual([]);
  },25000);
  it("isolates model-provided copy, theme, coordinates and program version",()=>{
    const bad='<image onload="x"/>';
    for (const item of animationStyles) {
      const part=renderStyleScene(item,{heading:bad,kicker:bad,items:[{label:bad,note:bad}]},{duration:.5});
      if (galleryOnly.includes(item.id)) {
        expect(part).toBeNull();
        continue;
      }
      expect(part.html).not.toContain("<image");
      checkScene(part,.5);
      expect(renderStyleScene({...item,paper:"red"},{heading:"a"})).toBeNull();
      expect(hasSceneProgram({...chosen(item.id),renderer:{version:90}})).toBe(false);
    }
    expect(locate({label:"__proto__"})).toBeNull();
    expect(renderStyleScene({id:"__proto__"},{})).toBeNull();
  });
  it("selects a short arc across the date line and never fabricates an unknown location",()=>{
    expect(locate({label:"杭州"})).toEqual([120.16,30.25]);
    const camera=projection([[178,10],[-175,15]],960,540);
    expect(camera.sx).toBeGreaterThan(28);
    expect(camera.points[1][0]-camera.points[0][0]).toBeCloseTo(7*camera.sx,1);
    expect(camera.points[1][0]).toBeGreaterThan(camera.points[0][0]);
    const missing=renderStyleScene(chosen("atlas"),{heading:"旅行",items:[{label:"甲地"},{label:"乙地"}]});
    expect(missing.html).toContain("路线示意");
    expect(missing.html).not.toContain('id="shore"');
  });
  it("reuses the exact geographic frame across a resumed write and an uninterrupted program",()=>{
    const one={index:1,design:route},two={index:2,design:{...route,focus:3}};
    const whole=call(files,"write_film",{chapters:[one,two]});
    expect(whole.problem).toBeUndefined();
    const first=call(files,"write_film",{chapters:[one]});
    const second=call(new Map([...files,...first.changes]),"write_scene",two);
    expect(second.problem).toBeUndefined();
    expect(second.changes.get(scenePath(2))).toBe(whole.changes.get(scenePath(2)));
    const before=JSON.parse(first.changes.get(scenePath(1)));
    const after=JSON.parse(second.changes.get(scenePath(2)));
    expect(after.tracks.find(track=>track.target==="#journey").from).toEqual(before.sceneAnchor.view);
    expect(after.tracks.some(track=>track.target==="#leg1")).toBe(false);
    expect(after.tracks.some(track=>track.target==="#leg2")).toBe(true);
    expect(after.html).not.toMatch(/迪拜|伦敦|新加坡/);
    expect(after.html).toContain('id="shore"');
    const published=sceneDocument([{...plan.scenes[1],index:2,start:0,...after}],1280,720,5);
    expect(published).not.toContain("sceneAnchor");
    expect(published).toContain("journey");
  });
  it("retains a checked prefix and leaves manual and old stage tools intact",()=>{
    const prefix=call(files,"write_film",{chapters:[{index:1,design:route},{index:2,design:{}}]});
    expect(prefix.partialStage).toBe(true);
    expect(prefix.changes.size).toBe(1);
    expect(prefix.changes.has(scenePath(1))).toBe(true);
    const tools=animationTools("html","scenes",true,true);
    const upgraded=sceneProgramTools(tools);
    const props=(rows,name)=>rows.find(t=>t.function.name===name).function.parameters.properties;
    expect(props(upgraded,"write_film").chapters.items.properties.design).toBeDefined();
    expect(props(upgraded,"write_scene").score).toBeDefined();
    expect(props(tools,"write_film").chapters.items.properties.moves).toBeDefined();
    expect(props(tools,"write_scene").design).toBeUndefined();
    for (const opts of [{frameRef:{}},{direction:{noText:true}},{design:{color:"#fcba00"}},{design:{subject:"A"}}]) {
      expect(drawingProgram(plan.styleTemplate,opts)).toBeNull();
    }
    expect(editorPlan(filmSpec(plan)).styleTemplate.renderer).toEqual({version:1,family:"map"});
  });
  it("uses measured speech to time reveals, and values to set bar lengths",()=>{
    const chapter={...plan.scenes[0],phraseCaptions:true,subtitles:[{text:"甲",start:0,end:2},{text:"乙",start:2,end:5}]};
    const design={heading:"对照",items:[{label:"甲",value:20},{label:"乙",value:40,phrase:2}]};
    const graph=composeStyle(chosen("news"),design,chapter,null,session);
    const lengths=[...graph.html.matchAll(/d="M165 [\d.]+H([\d.]+)" fill="none"[^>]+id="bar/g)].map(match=>Number(match[1])-165);
    expect(lengths).toHaveLength(2);
    expect(lengths[0]*2).toBe(lengths[1]);
    expect(graph.tracks.find(t=>t.target==="#bar1").start).toBe(2);
    delete design.items[0].value;
    const qualitative=composeStyle(chosen("news"),design,chapter,null,session);
    expect(qualitative).toBeNull();
  });
  it("articulates limbs, and keeps an independent drawing clock for each clip",()=>{
    const part=renderStyleScene(chosen("stick"),{heading:"前行",action:"walk",items:[{label:"行人"}]},{duration:4.329});
    for (const joint of ["#thigh0","#shin0","#shoulder0","#elbow0"]) expect(part.tracks.some(t=>t.target===joint && t.to.rotate!==t.from.rotate)).toBe(true);
    validate(part,4.329);
    const changed=call(files,"write_scene",{index:1,design:route});
    expect(changed.changes.has(MANIFEST)).toBe(false);
    expect(changed.changes.size).toBe(1);
  });
  it("draws replies in the right direction and preserves resolved messages across writes",()=>{
    const design={heading:"达成一致",action:"exchange",endpoints:["客户端","服务端"],focus:2,items:[
      {label:"发起请求",direction:"forward"},{label:"回复请求",direction:"return"},{label:"确认回复",direction:"forward"}
    ]};
    const input=withStyle("nodes"),a={index:1,design},b={index:2,design:{...design,focus:3}};
    const all=call(input,"write_film",{chapters:[a,b]});
    expect(all.problem).toBeUndefined();
    const one=call(input,"write_film",{chapters:[a]});
    const two=call(new Map([...input,...one.changes]),"write_scene",b);
    expect(two.changes.get(scenePath(2))).toBe(all.changes.get(scenePath(2)));
    const first=JSON.parse(one.changes.get(scenePath(1))),second=JSON.parse(two.changes.get(scenePath(2)));
    const moving=first.tracks.filter(t=>/^#packet\d$/.test(t.target) && "x" in t.to);
    expect(moving.map(t=>Math.sign(t.to.x-t.from.x))).toEqual([1,-1]);
    expect(moving[0].start+moving[0].duration).toBeLessThanOrEqual(moving[1].start+.000001);
    expect(first.html).not.toContain("确认回复");
    expect(second.html).toContain("发起请求");
    expect(second.tracks.filter(t=>t.target.startsWith("#message") && "strokeDashoffset" in t.to).map(t=>t.target)).toEqual(["#message2"]);
    expect(JSON.parse(drawingHandoff(first))).toMatchObject({endpoints:design.endpoints,throughMessage:2});
    expect(renderStyleScene(chosen("nodes"),{...design,endpoints:["客户端","客户端"]})).toBeNull();
    const newTopic={...design,heading:"门店库存同步",endpoints:["门店","仓库"],items:design.items.map((row,i)=>({...row,label:["查库存","报数量","确认预留"][i]}))};
    for (const ratio of ["16:9","9:16","1:1","4:3"]) {
      const [width,height]=canvasSize(ratio);
      const alternate=renderStyleScene(chosen("nodes"),newTopic,{width,height,top:true,duration:5,previous:first.sceneAnchor});
      validate(alternate,5);
      expect(alternate.html).toContain("报数量");
      expect(alternate.html).not.toMatch(/发起请求|客户端/);
    }
  });
  it("rejects identical geometry even after changing labels, group IDs and text tracks in either tool",()=>{
    const input=withStyle("compare-fold");
    const art=(index,radius=17)=>({index,
      html:`<svg viewBox="0 0 100 100"><g id="hero${index}"><circle cx="20" cy="22" r="${radius}"/></g><text id="line${index}" font-size="${index*10}">标题${index}</text></svg>`,
      css:"",tracks:[{target:"#hero"+index,start:0,duration:3,from:{x:0},to:{x:15}}]});
    const one=art(1),two=art(2);
    two.tracks.push({target:"#line2",start:.2,duration:2,from:{x:2},to:{x:20}});
    const rejected=call(input,"write_film",{chapters:[one,two]});
    expect(rejected.problem).toMatch(/duplicates scene 1/);
    expect(rejected.partialStage).toBe(true);
    expect(rejected.visualIssue.index).toBe(2);
    const inputWithFirst=new Map([...input,...rejected.changes]);
    expect(call(inputWithFirst,"write_scene",two).problem).toMatch(/duplicates scene 1/);
    const next=call(inputWithFirst,"write_scene",art(2,32));
    expect(next.problem).toBeUndefined();
    const continued=art(2);
    continued.tracks[0].from.x=15;
    continued.tracks[0].to.x=32;
    expect(call(inputWithFirst,"write_scene",continued).problem).toBeUndefined();
  });

  it("uses safe approved copy in the right frame only when text is allowed",()=>{
    const shot={index:1,duration:3,narration:"相册 <旅途> & 回忆",description:"private direction"};
    expect(emergencyCaption(shot,{direction:{noText:true}})).toBeNull();
    expect(emergencyCaption({...shot,narration:""},{})).toBeNull();
    const card=emergencyCaption(shot,{});
    expect(card.html).toContain('viewBox="0 0 960 540"');
    expect(card.html).not.toMatch(/<旅途>|private direction/);
    checkScene(card,3,true,true);
    const portrait=emergencyCaption(shot,{promptRatio:"9:16"});
    expect(portrait.html).toContain('viewBox="0 0 960 1706');
    checkScene(portrait,3,true,true);
  });

  it("finds distant repeats after a restart without rejecting a new gesture or a changed prop",()=>{
    const input=withStyle("compare-fold");
    const fig=(index,x,angle=12)=>({index,css:"",
      html:`<svg viewBox="0 0 160 90"><defs><symbol id="prop${index}"><path fill="#123456" d="M1 1L${x} 59"/></symbol></defs><g id="motion${index}" transform="translate(5 8)"><use href="#prop${index}" width="80" height="70"/></g><text>${index}</text></svg>`,
      tracks:[{target:"#motion"+index,start:0,duration:3,from:{rotate:0},to:{rotate:angle}}]});
    const first=call(input,"write_scene",fig(1,32));
    expect(first.problem).toBeUndefined();
    const saved=first.changes.get(scenePath(1));
    expect(JSON.parse(saved).drawingKey).toBeTruthy();
    const longer=filmSpec({...plan,styleTemplate:chosen("compare-fold"),scenes:Array.from({length:6},()=>plan.scenes[0])});
    const resumed=new Map([[MANIFEST,JSON.stringify(longer)],[scenePath(1),saved]]);
    expect(call(resumed,"write_scene",fig(6,32)).problem).toMatch(/duplicates scene 1/);
    expect(call(resumed,"write_scene",fig(6,40)).problem).toBeUndefined();
    expect(call(resumed,"write_scene",fig(6,32,28)).problem).toBeUndefined();
  });

  it("keeps supplied SVG ahead of obsolete designs, and never injects a picker symbol",()=>{
    const input=withStyle("compare-fold");
    const part={index:1,css:"",design:route,
      html:'<svg viewBox="0 0 100 100"><path id="prop" d="M1 1L65 86"/><text>灯光</text></svg>',
      tracks:[{target:"#prop",start:0,duration:3,from:{rotate:0},to:{rotate:15}}]};
    const saved=call(input,"write_scene",part);
    expect(JSON.parse(saved.changes.get(scenePath(1))).html).toBe(part.html);
    const obsolete={...part,html:'<svg><use id="prop" href="#cast-kit-actor"/></svg>'};
    expect(call(input,"write_scene",obsolete).visualIssue).toEqual({index:1});
  });

  it("treats a style as direction, including old renderer snapshots and mixed compositions",()=>{
    for (const id of galleryOnly) {
      const old={...chosen(id),renderer:{version:1,family:"board"}};
      expect(drawingProgram(old,session,{composition:"compare"})).toBeNull();
      expect(renderStyleScene(old,route)).toBeNull();
      const proposal=call(withStyle(id),"write_scene",{index:1,design:route});
      expect(proposal.visualIssue).toEqual({index:1});
      expect(proposal.changes.size).toBe(0);
    }
    const shots=[{composition:"route"},{composition:"character"}];
    const input=new Map([[MANIFEST,JSON.stringify(filmSpec({...plan,scenes:plan.scenes.map((s,i)=>({...s,...shots[i]}))}))]]);
    expect(drawingProgram(chosen("atlas"),session,shots[1])).toBeNull();
    expect(drawingProgram(chosen("atlas"),session,shots[0])?.family).toBe("map");
    const result=call(input,"write_film",{chapters:[{index:1,design:route},{index:2,design:{...route,focus:3}}]});
    expect(result.partialStage).toBe(true);
    expect(result.changes.size).toBe(1);
    expect(result.visualIssue.index).toBe(2);
  });
  it("continues the road's camera position and keeps a recurring actor's appearance and pose",()=>{
    const road=chosen("tunnel"),city={heading:"驶过路口",action:"city",items:[{label:"路口"}]};
    const start=renderStyleScene(road,city),continued=renderStyleScene(road,{...city,items:[{label:"行人"}]},{previous:start.sceneAnchor});
    expect(continued.tracks.find(t=>t.target==="#pan").from).toEqual(start.tracks.find(t=>t.target==="#pan").to);
    expect(start.html).toContain('href="#roadTile"');
    const comic=chosen("comic"),talk={heading:"谁来带路？",action:"talk",items:[{label:"小方",note:"往左。"},{label:"小圆",note:"跟我来。"}]};
    const first=renderStyleScene(comic,talk),next=renderStyleScene(comic,{...talk,action:"point"},{previous:first.sceneAnchor});
    expect(next.tracks.find(t=>t.target==="#shoulder0").from.rotate).toBe(first.sceneAnchor.cast[0].pose.shoulder);
    const solo=renderStyleScene(comic,{...talk,items:talk.items.slice(1)},{previous:first.sceneAnchor});
    expect(solo.sceneAnchor.cast[0].variant).toBe(first.sceneAnchor.cast[1].variant);
    expect(solo.html).toContain("#563249");
  });
  it("draws concurrent eras and only uses a gauge with a known valid range",()=>{
    const eras=renderStyleScene(chosen("dynasty"),{heading:"两朝并立",action:"parallel",items:[{label:"南宋"},{label:"金"}]});
    expect(eras.html).toContain('id="branch1"');
    expect(eras.html).not.toContain('id="year"');
    validate(eras,8);
    const input={heading:"本周涨幅",unit:"%",items:[{label:"涨幅",value:14}]};
    const open=renderStyleScene(chosen("dial"),input);
    expect(open.html).toContain("14%");
    expect(open.html).not.toContain('id="needle"');
    validate(open,8);
    const gauge=renderStyleScene(chosen("dial"),{...input,range:{min:0,max:100}});
    expect(gauge.tracks.find(t=>t.target==="#needle").to.rotate).toBeCloseTo(-114+228*.14);
    expect(renderStyleScene(chosen("dial"),{...input,range:{min:0,max:10}}).html).not.toContain('id="needle"');
  });
});
