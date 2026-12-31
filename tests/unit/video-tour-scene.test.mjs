import {existsSync,statSync} from "node:fs";
import {join} from "node:path";
import {describe,expect,it} from "vitest";
import {clearLeftovers,recognizeTour,switchTour,tourBytes,tourLabel,tourPictures,tourRoute,tourScene} from "../../src/lib/video/tour-scene.js";
import {tourMap} from "../../src/lib/video/tour-map.js";
import {sceneDocument} from "../../src/lib/domain/studio/animation-templates.js";
import {shotCaptions} from "../../src/lib/video/animation-director.js";

// The author's own words from a real request: a path through this site,
// written as one line of a timed storyboard, and the line read over it.
const direction="依次点亮“来塔绘梦 → HTML 视频（多镜头讲解）→ 添加原稿 → 智能创作”，演示放入科普原文。";
const narration="打开来塔绘梦，选多镜头讲解，点添加原稿，把这篇科普文放进去。创作方式选智能创作。";
const request="抖音竖版52秒。原文题名《冰水杯外面的小水珠，到底从哪儿来？》。";
const steps=["site","html","manuscript","source","writing","auto"];
const drawing={html:'<svg viewBox="0 0 10 10"><rect id="a" width="10" height="10"/></svg>',css:"",
  tracks:[{target:"#a",start:0,duration:1,from:{opacity:1},to:{opacity:.5}}]};
const shot=extra=>({index:1,start:0,duration:8.97,narration,phraseCaptions:true,phraseTiming:"characters",voiceId:"v",voiceDuration:8.95,
  tour:{steps,text:"冰水杯外面的小水珠，到底从哪儿来？"},...drawing,ready:true,...extra});
const loaded=(scene,width,height)=>Object.fromEntries(tourPictures([scene],width,height).map(({key})=>[key,"data:image/webp;base64,AAAA"]));

describe("recognising this site's own operation path",()=>{
  it("reads the steps in the order they are spoken and the text to paste",()=>{
    expect(recognizeTour({direction,narration,request})).toEqual({steps,text:"冰水杯外面的小水珠，到底从哪儿来？"});
    // Without the words, the author's own order is used.
    expect(recognizeTour({direction,narration:"先把文章放好。",request}).steps).toEqual(["site","html","manuscript","auto","source"]);
    expect(tourLabel({steps})).toBe("来塔绘梦 → HTML 视频 → 添加原稿 → 视频原稿 → 创作方式 → 智能创作");
  });

  it("leaves a shot alone when the author asked for a schematic or only mentions the product",()=>{
    expect(recognizeTour({direction,narration,request:request+"操作用简化动态流程示意，标注“操作示意”。"})).toBeNull();
    expect(recognizeTour({direction:direction+"画成流程图。",narration,request})).toBeNull();
    // A schematic of the science is not a schematic of the interface.
    expect(recognizeTour({direction,narration,request:request+"水蒸气用小点示意。"})).not.toBeNull();
    expect(recognizeTour({direction:"展示来塔绘梦的标志。",narration:"来塔绘梦的智能创作会替你安排镜头。",request})).toBeNull();
    expect(recognizeTour({direction:"俯拍面团。",narration:"一团面怎么就变大了？",request})).toBeNull();
    expect(recognizeTour()).toBeNull();
  });

  it("adds the clicks a real visitor cannot skip and refuses a path that does not exist",()=>{
    const names=ids=>tourRoute(ids)?.path.map(step=>step.id+(step.bridge?"*":""));
    expect(names(steps)).toEqual(["site","video*","html","manuscript","source","writing","auto"]);
    expect(tourRoute(steps).start).toBe("home");
    // Nothing is shown of the home page when the path starts inside the launcher.
    expect(tourRoute(["html","auto"])).toMatchObject({start:"video",bridges:1});
    expect(names(["html","auto"])).toEqual(["html","writing*","auto"]);
    expect(tourRoute(["source","manuscript"])).toBeNull();
    expect(tourRoute(["html","nowhere"])).toBeNull();
    expect(tourRoute([])).toBeNull();
  });
});

describe("the captured pages",()=>{
  it("hold every control of every step in both layouts",()=>{
    for (const [layout,view] of Object.entries(tourMap)) {
      for (const [id,screen] of Object.entries(view.screens)) {
        const file=join(process.cwd(),"public","video","tour",screen.file);
        expect(existsSync(file),`${layout} ${id}`).toBe(true);
        expect(statSync(file).size).toBe(screen.bytes);
        for (const target of Object.values(screen.targets)) {
          const [x,y,w,h]=target.rect;
          expect(x>=0 && y>=0 && x+w<=view.width && y+h<=view.height,`${layout} ${id}`).toBe(true);
        }
      }
      // Every step of the longest path finds its button on the page it is clicked on.
      for (const step of tourRoute(["site","html","manuscript","source","writing","auto","create"]).path) {
        expect(tourScene(shot({tour:{steps:[step.id]}}),...(layout==="phone"?[720,1280]:[1280,720]),
          loaded(shot({tour:{steps:[step.id]}}),...(layout==="phone"?[720,1280]:[1280,720]))),`${layout} ${step.id}`).not.toBeNull();
      }
    }
  });

  it("are counted against the film's size before they are embedded",()=>{
    const pictures=tourPictures([shot()],720,1280);
    expect(pictures.map(item=>item.key)).toEqual(["tour:phone:home","tour:phone:video","tour:phone:manuscript","tour:phone:manuscript-writing"]);
    expect(tourPictures([shot()],1280,720).every(item=>item.key.startsWith("tour:desktop:"))).toBe(true);
    expect(tourBytes([shot()])).toBeGreaterThanOrEqual(pictures.reduce((sum,item)=>sum+item.bytes,0));
    expect(tourBytes([shot()])).toBeLessThan(3_000_000);
    expect(tourBytes([shot({tour:undefined})])).toBe(0);
  });
});

describe("the shot itself",()=>{
  const width=720,height=1280;
  const build=extra=>{
    const scene=shot(extra);
    return tourScene(scene,width,height,loaded(scene,width,height),shotCaptions(scene,width));
  };

  it("clicks each control as its name is spoken, in order, inside the shot",()=>{
    const scene=shot(),part=build();
    const clicks=part.tracks.filter(track=>/^#r\d/.test(track.target) && track.duration===.5).map(track=>track.start);
    // The brand is only pointed at. Six clicks follow, one of them added.
    expect(clicks).toHaveLength(6);
    expect(clicks).toEqual([...clicks].sort((a,b)=>a-b));
    for (let i=1;i<clicks.length;i++) expect(clicks[i]-clicks[i-1]).toBeGreaterThanOrEqual(.84);
    const cues=shotCaptions(scene,width);
    const said=name=>cues.find(cue=>cue.text.includes(name));
    // “添加原稿” is clicked while it is being said, and “智能创作” after “创作方式”.
    expect(clicks[2]).toBeGreaterThanOrEqual(said("添加原稿").start);
    expect(clicks[2]).toBeLessThanOrEqual(said("添加原稿").end+.3);
    expect(clicks[5]).toBeGreaterThan(said("创作方式").start);
    for (const track of part.tracks) {
      expect(track.start).toBeGreaterThanOrEqual(0);
      expect(track.start+track.duration).toBeLessThanOrEqual(scene.duration+.001);
    }
  });

  it("moves the camera in on what is clicked without leaving the page",()=>{
    const part=build(),view=tourMap.phone,page=view.height*width/view.width;
    const camera=part.tracks.filter(track=>track.target==="#cam");
    expect(Math.max(...camera.map(track=>track.to.scale))).toBeGreaterThan(1.05);
    for (const {to} of camera) {
      expect(to.scale).toBeGreaterThanOrEqual(1);
      expect(to.x).toBeLessThanOrEqual(0);
      expect(to.x).toBeGreaterThanOrEqual(width-to.scale*width-.01);
      expect(to.y).toBeLessThanOrEqual(0);
      expect(to.y).toBeGreaterThanOrEqual(height-to.scale*page-.01);
    }
    expect(part.tracks.some(track=>track.target==="#cursor" && track.to.x!==track.from.x)).toBe(true);
  });

  it("shows each page once it is reached and keeps the pasted text under the menu",()=>{
    const part=build();
    expect(Object.values(part.tourLayers)).toEqual(["tour:phone:home","tour:phone:video","tour:phone:manuscript","tour:phone:manuscript-writing","tour:phone:manuscript"]);
    for (const slot of Object.keys(part.tourLayers)) expect(part.html).toContain(`data-film="${slot}"`);
    expect(part.html.match(/冰水杯外面的小水珠，到底从哪儿来？/g)).toHaveLength(3);
    expect(part.html).toContain("17 / 12,000");
    // The open menu covers part of the box, so the text is cut out there.
    expect(part.html.match(/clip-path:polygon\(evenodd/g)?.length).toBeGreaterThanOrEqual(1);
    expect(build({tour:{steps,text:'<img src=x onerror="1">'}}).html).not.toContain("<img");
    expect(build({tour:{steps}}).html).not.toContain("12,000");
  });

  it("falls back to the drawing whenever the real pages cannot be played",()=>{
    const scene=shot();
    expect(tourScene(scene,width,height,{},[])).toBeNull();
    expect(tourScene(shot({tour:switchTour(scene.tour,false)}),width,height,loaded(scene,width,height),[])).toBeNull();
    expect(tourScene(shot({duration:2.5}),width,height,loaded(scene,width,height),[])).toBeNull();
    expect(tourScene(shot({tour:{steps:["source","manuscript"]}}),width,height,loaded(scene,width,height),[])).toBeNull();
    expect(tourScene(shot({pieces:[{length:4},{length:4.97}]}),width,height,loaded(scene,width,height),[])).toBeNull();
    expect(switchTour(switchTour(scene.tour,false),true)).toEqual(scene.tour);
    expect(tourPictures([shot({tour:switchTour(scene.tour,false)})],width,height)).toEqual([]);
  });

  it("is what the player shows, with the drawing kept for when the pages are missing",()=>{
    const scene=shot(),next={...shot({tour:undefined,index:2,start:8.97,narration:"下一镜。"}),
      tracks:[{target:"#a",start:.1,duration:.3,from:{opacity:1},to:{opacity:0}},{target:"#a",start:2,duration:.3,from:{opacity:1},to:{opacity:0}}]};
    const film=sceneDocument([scene,next],width,height,17.94,"on",loaded(scene,width,height));
    expect(film).toContain('data-film=\\"tour0\\"');
    expect(film).toContain("data:image/webp;base64,AAAA");
    expect(film).not.toContain("viewBox=\\\"0 0 10 10\\\"><rect id=\\\"a\\\" width=\\\"10\\\" height=\\\"10\\\"/></svg>\",\"css\":\"\",\"tracks\":[{\"target\":\"#a\",\"start\":0,\"duration\":1");
    // What the covered drawing left on the stage never flashes into the next shot.
    expect(film).toContain('{"target":"#a","start":0.1,"duration":0.3,"from":{"opacity":0},"to":{"opacity":0}}');
    expect(film).toContain('{"target":"#a","start":2,"duration":0.3,"from":{"opacity":1},"to":{"opacity":0}}');
    const plain=sceneDocument([scene,next],width,height,17.94,"on",{});
    expect(plain).not.toContain("tour0");
    expect(plain).toContain('{"target":"#a","start":0.1,"duration":0.3,"from":{"opacity":1},"to":{"opacity":0}}');
    expect(clearLeftovers(next.tracks)[1]).toBe(next.tracks[1]);
  });
});
