import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { chromium } from "playwright";
import { expect, it, vi } from "vitest";
import { timelineLimit } from "../../src/lib/video/preview-window.js";
import AnimationPreview from "../../src/components/animation/AnimationPreview.jsx";

// Use the real transport and Flyout markup. The surrounding shell is a
// local fixture with an announcement and a warning like the phone report.
const screen = vi.hoisted(() => ({ compact: true }));
vi.mock("react", async load => ({ ...await load(), useSyncExternalStore: () => screen.compact }));
vi.mock("../../src/components/creation/WorkspaceHeader", () => ({ default: () => null }));
vi.mock("../../src/components/ui/NavigationLink", () => ({ default: () => null }));
vi.mock("../../src/components/animation/AnimationTimeline.jsx", () => ({ default: () => null }));
vi.mock("../../src/components/animation/DirectorControls.jsx", () => ({ Choice: () => null }));

function fixture(compact) {
  screen.compact = compact;
  const preview = renderToStaticMarkup(createElement(AnimationPreview, {
    workbench: true, autoPlay: false, zh: true, width: 1280, height: 720, duration: 60,
    preview: "<body style='margin:0;background:#142942'></body>", tracks: [{ kind: "voice", volume: 1 }],
    scenes: [1, 2, 3].map(index => ({ index, start: (index-1)*20, duration: 20, ready: true })),
    onSplice() {}, onEdit() {},
  }));
  const actions = ["素材","音色","配乐","音效","字幕","风格","高级"].map(text =>
    '<button><svg width="16" height="16"></svg>' + text + '</button>').join("");
  return `<div class="site-announcement">网站公告</div>
    <div class="cr-shell cr-shell-creation ls" data-workspace="video">
      <div class="cr-main">
        <div class="cr-topbar">我的项目</div>
        <main class="an-work" data-creating="false" data-preview="true" data-collapsed="false">
          <nav class="an-mobile"><button>创作对话</button><button aria-pressed="true">画布</button><button>分镜</button></nav>
          <nav class="vs-rail">${actions}</nav>
          <div class="an-chat"></div>
          <section class="an-output">
            <div class="an-toolbar"><button>清单</button><div class="an-end"></div><button>模板</button><button>历史</button><button>代码</button><button>更多</button><button>导出</button></div>
            <div class="an-desk">${preview}</div>
          </section>
        </main>
      </div>
    </div>`;
}

const browserTest = it.skipIf(!existsSync(chromium.executablePath()));
browserTest("keeps the phone canvas, seek bar, playback row and optional tracks inside the viewport", async () => {
  const browser = await chromium.launch({headless:true});
  try {
    let css = "";
    for (const name of ["animation", "inspector", "workbench"]) {
      css += await readFile("src/components/animation/" + name + ".css", "utf8");
    }
    for (const [width,height,compact] of [[320,568,true], [390,662,true], [430,860,true], [667,375,true], [844,390,true], [1366,768,false]]) {
      const page = await browser.newPage({offline:true, isMobile:compact, hasTouch:compact, viewport:{width,height}});
      await page.setContent(`<meta name="viewport" content="width=device-width, initial-scale=1">
        <style>*{box-sizing:border-box;border:0 solid;margin:0;padding:0}
        [hidden]{display:none}body{font:14px Arial;color:white;background:#101012;--primary:#ff6528;--bg-card:#161618;--bg-page:#101011;--secondary-text:#aaa;--primary-text:#eee;--divider:#343436;--divider-strong:#555}
        .site-announcement{height:76px}button,input,select{background:none;color:inherit;font:inherit}.relative{position:relative}
        ${css}</style>${fixture(compact)}`);
      await page.exposeFunction("timelineLimit",timelineLimit);
      const metrics = await page.evaluate(async mobile => {
        const get = selector => document.querySelector(selector);
        document.body.style.setProperty("--site-announcement-height",get(".site-announcement").offsetHeight+"px");
        const player = get(".an-player"), controls = get(".an-transport"), stage = get(".an-stage");
        if (mobile) player.insertAdjacentHTML("beforeend",'<details class="vs-preview-checks"><summary>画面检查 · 6 镜待复核</summary></details>');
        const canvasWidth = () => {
          const style = getComputedStyle(stage);
          return Math.min(stage.clientWidth - 2 * parseFloat(style.paddingLeft),
            (stage.clientHeight - 2 * parseFloat(style.paddingTop)) * 16 / 9);
        };
        const toolbar = get(".an-toolbar").getBoundingClientRect();
        const result = {
          canvas:canvasWidth(), desktopTracks:!get(".an-timeline-wrap").hidden,
          seek:!!get(".vs-preview-seek"), row:controls.offsetHeight,
          clipped:controls.scrollWidth>controls.clientWidth || player.getBoundingClientRect().bottom>innerHeight+1 || document.body.scrollWidth>innerWidth,
          overlap:get(".an-mobile").getBoundingClientRect().right>toolbar.left+1 && get(".an-mobile").getBoundingClientRect().bottom>toolbar.top+1,
        };
        if (mobile) {
          const tracks = get(".an-timeline-wrap");
          const available=stage.clientHeight-16;
          tracks.hidden=false;
          tracks.insertAdjacentHTML("beforebegin",'<div class="vs-track-resize"></div>');
          tracks.innerHTML='<div class="an-timeline" style="height:290px"></div>';
          tracks.style.setProperty("--vs-track-limit",await window.timelineLimit(available,stage.clientWidth*9/16,true,false)+"px");
          result.editing=canvasWidth();
          result.tracks=tracks.offsetHeight;
          tracks.hidden=true;
          get(".vs-track-resize").remove();
          player.dataset.expanded="true";
          get(".vs-preview-checks").remove();
          result.full=canvasWidth();
        }
        return result;
      },compact);
      const id = JSON.stringify({width,height,...metrics});
      expect(metrics.clipped,id).toBe(false);
      expect(metrics.overlap,id).toBe(false);
      expect(metrics.desktopTracks,id).toBe(!compact);
      expect(metrics.seek,id).toBe(compact);
      if (compact) {
        expect(metrics.row,id).toBeLessThanOrEqual(50);
        expect(metrics.canvas,id).toBeGreaterThanOrEqual(width<height?width-16:240);
        expect(metrics.tracks,id).toBeGreaterThan(50);
        expect(metrics.editing,id).toBeGreaterThan(width<height?width*.71:90);
        expect(metrics.full,id).toBeGreaterThanOrEqual(Math.min(width-12,(height-82)*16/9));
      }
      await page.close();
    }
  } finally { await browser.close(); }
}, 20000);

function tone(seconds, hz, channels=1) {
  const rate=24000, length=Math.round(rate*seconds), bytes=length*channels*2;
  const wav=Buffer.alloc(44+bytes);
  wav.write("RIFF"); wav.writeUInt32LE(36+bytes,4); wav.write("WAVEfmt ",8);
  wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(channels,22);
  wav.writeUInt32LE(rate,24); wav.writeUInt32LE(2*channels*rate,28);
  wav.writeUInt16LE(2*channels,32); wav.writeUInt16LE(16,34); wav.write("data",36); wav.writeUInt32LE(bytes,40);
  for (let i=0;i<length;i++) {
    const sample=Math.round(18000*Math.sin(2*Math.PI*hz*i/rate));
    for (let ch=0;ch<channels;ch++) wav.writeInt16LE(sample,44+2*(i*channels+ch));
  }
  return "data:audio/wav;base64,"+wav.toString("base64");
}

browserTest("plays across a delayed paint from the device clock, seeks, mutes and respects the last finished shot",async()=>{
  const browser=await chromium.launch({headless:true});
  try {
    const page=await browser.newPage({offline:true, isMobile:true, hasTouch:true, viewport:{width:390,height:662}});
    const modules=new Set(["mobile-preview.js","share-playback.js","track-volume.js","audio-plan.js","film-capacity.mjs",
      "audio-library.js","clip-sources.js","music-region.js","ducking.mjs","voice-tempo.js"]);
    await page.route("**/*",async route=>{
      const name=new URL(route.request().url()).pathname.slice(1);
      if (!name) return route.fulfill({contentType:"text/html",body:'<button>Play</button><script type="module">import {mobilePreview} from "/mobile-preview.js";window.mobilePreview=mobilePreview;</script>'});
      if (!modules.has(name)) return route.abort();
      const code=await readFile("src/lib/video/"+name,"utf8");
      return route.fulfill({contentType:"application/javascript",body:code.replace("process.env.NEXT_PUBLIC_ANIMATION_FRAME_BUDGET","undefined")});
    });
    await page.goto("https://preview.invalid/");
    await page.evaluate(([first,second,score])=>{
      const connect=GainNode.prototype.connect, start=AudioBufferSourceNode.prototype.start;
      window.analysers=[];window.starts=[];window.paints=[];
      GainNode.prototype.connect=function(destination,...rest) {
        if (destination===this.context.destination) {
          const analyser=this.context.createAnalyser();
          analyser.fftSize=32768;
          connect.call(this,analyser);
          window.analysers.push(analyser);
        }
        return connect.call(this,destination,...rest);
      };
      AudioBufferSourceNode.prototype.start=function(when,offset) {
        window.starts.push({when,offset,length:this.buffer.duration,channels:this.buffer.numberOfChannels});
        return start.call(this,when,offset);
      };
      let id=0;
      const voice={kind:"voice",volume:1,start:0,duration:.25,src:first};
      const player=window.player=window.mobilePreview({
        duration:9,tracks:[voice,{...voice,start:.25,duration:1,src:second},
          {...voice,kind:"score",duration:9,src:score,volume:.2}],
        paint:msg=>window.paints.push(msg),nextRequest:()=>++id,update:view=>{window.view=view;},
      });
      document.querySelector("button").onclick=()=>player.play(0,9,null,false);
    },[tone(.25,440),tone(1,660),tone(9,330,2)]);
    await page.locator("button").click();
    await page.waitForFunction(()=>window.view?.state==="playing" && window.view.time>.46);
    const result=await page.evaluate(()=>{
      const {player,paints,analysers,starts}=window;
      // Withhold frame acknowledgements through the cut. Audio samples for
      // every 10 ms window on both sides must already have reached the graph.
      const voice=analysers[0], data=new Float32Array(voice.fftSize);
      voice.getFloatTimeDomainData(data);
      const elapsed=voice.context.currentTime-starts[0].when;
      let minimum=1;
      for (let t=.04;t<.42;t+=.01) {
        const from=data.length+Math.round((t-elapsed)*voice.context.sampleRate);
        minimum=Math.min(minimum,Math.max(...data.slice(from,from+Math.round(.01*voice.context.sampleRate))));
      }
      const queued=paints.length;
      player.acknowledge(paints[0].request);
      const latest=paints.at(-1).time;
      player.listen(["voice"],null,{});
      return {minimum,queued,latest,starts};
    });
    expect(result.queued).toBe(1);
    expect(result.latest).toBeGreaterThan(.42);
    expect(result.minimum).toBeGreaterThan(.25);
    expect(result.starts.filter(s=>s.channels===1)).toHaveLength(2);
    expect(result.starts.find(s=>s.channels===2).length).toBe(8);
    await page.waitForTimeout(85);
    const muted=await page.evaluate(()=>{
      const data=new Float32Array(window.analysers[0].fftSize);
      window.analysers[0].getFloatTimeDomainData(data);
      window.player.pause();
      return {level:Math.max(...data.subarray(-1024)),time:window.player.time};
    });
    expect(muted.level).toBeLessThan(.01);
    await page.waitForTimeout(80);
    expect(await page.evaluate(()=>window.player.time)).toBe(muted.time);
    await page.evaluate(()=>window.player.play(8.22,8.52,null,false));
    await page.waitForFunction(()=>window.view?.state==="paused" && window.view.time>8);
    const end=await page.evaluate(()=>{
      const last=window.starts.at(-1);
      window.player.close();
      return {last,view:window.view};
    });
    expect(end.view.error).toBeFalsy();
    expect(end.view.time).toBeCloseTo(8.495);
    expect(end.last.offset).toBeCloseTo(.22);
    expect(end.last.length).toBe(1);
  } finally {await browser.close();}
},15000);
