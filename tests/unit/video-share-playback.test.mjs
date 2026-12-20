import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { afterEach, expect, it, vi } from "vitest";
import { sharedDocument } from "../../src/lib/domain/studio/animation-render.js";
import { renderScore } from "../../src/lib/video/animation-score.js";
import { readFilmStream, streamFilm } from "../../src/lib/video/film-stream.js";
import { sharePlayback } from "../../src/lib/video/share-playback.js";
import { fitVoiceBuffer } from "../../src/lib/video/voice-tempo.js";

const { asset, stream } = vi.hoisted(() => ({ asset: vi.fn(), stream: vi.fn() }));
vi.mock("../../src/lib/domain/assets/service.js", () => ({ ownedAsset: asset }));
vi.mock("../../src/lib/domain/assets/preview.js", () => ({ imagePreview: vi.fn() }));
vi.mock("../../src/lib/domain/studio/music-library.js", () => ({ activeTrack: vi.fn() }));
vi.mock("../../src/lib/infra/storage/s3.js", () => ({ objectStorage: () => ({stream}) }));
vi.mock("../../src/lib/domain/studio/film-notices.js", () => ({ filmNotices: async () => "credit" }));
vi.mock("../../src/lib/domain/studio/animation-project.js", () => ({
  checkProject: vi.fn(), projectMode: () => "scenes", scenePath: i => "scenes/" + i + ".json",
  timeline: () => [0,1,2].map(i => ({ index:i+1, start:i, duration:1, voiceId:i===1?"second":"first" })),
  readPlan: () => ({ musicAsset:"bed", volume:.12, bed:{start:0,offset:0,loop:true,duck:true} }),
  projectScore: () => [],
}));
afterEach(() => { vi.unstubAllGlobals(); });

const note = { sound:"pad", start:0, duration:1, note:62, endNote:62, gain:.7 };
const wav = renderScore([note],1);
async function film(streamed = true) {
  asset.mockImplementation(async (_, id) => ({
    status:"active", contentType:"audio/wav", bytes:wav.length, objectKey:id,
    checksum:createHash("sha256").update(wav).digest("hex"),
  }));
  stream.mockImplementation(async () => new Response(wav).body);
  const files = new Map([1,2,3].map(i => ["scenes/" + i + ".json",JSON.stringify({html:"<p>Shot " + i + "</p>", css:"", tracks:[]})]));
  return sharedDocument("owner", {kind:"html",promptRatio:"16:9",promptDuration:3}, files, {playback:true,stream:streamed});
}

it("delivers the public screen before reading audio, verifies unique clips in first-use order, and retains old JSON",async () => {
  const body = await film();
  expect(stream).not.toHaveBeenCalled();
  const view = await readFilmStream(new Response(body),new AbortController().signal);
  expect(view.preview).toContain("Shot 1");
  expect(view.notices).toBe("credit");
  expect(view.tracks.map(t => t.input)).toEqual([0,1,2,0]);
  expect(JSON.stringify(view.tracks)).not.toContain("asset");
  expect(await view.audio[2]).toEqual(wav);
  expect(stream.mock.calls.map(([id]) => id)).toEqual(["first","bed","second"]);
  const legacy = await film(false);
  expect(legacy.tracks[0].type).toBe("audio/wav");
  expect(legacy.audio[0]).toBe(Buffer.from(wav).toString("base64"));
});

it("handles fragmented records, embedded scores and a truncated transfer without mixing up input indexes",async () => {
  const source = streamFilm({audio:[null,{cues:[note]},null]},[async () => new Uint8Array([4,7]),async () => new Uint8Array([1,3])]);
  const bytes = new Uint8Array(await new Response(source).arrayBuffer());
  const body = new ReadableStream({start(output) {
    for (const byte of bytes.slice(0,-1)) output.enqueue(new Uint8Array([byte]));
    output.close();
  }});
  const {audio} = await readFilmStream(new Response(body),new AbortController().signal);
  expect(await audio[0]).toEqual(new Uint8Array([4,7]));
  expect(audio[1].cues).toEqual([note]);
  expect(await audio[2]).toBeNull();
});

it.each([.8,2.4])("keeps a late sentence through a %ss paint gap and cancels old sound on seek and replay",async gap => {
  let tick, release, view, clock = 0;
  const events = [], nodes = [];
  vi.stubGlobal("document",{hidden:false});
  vi.stubGlobal("requestAnimationFrame",fn => {tick = fn;return 1;});
  vi.stubGlobal("cancelAnimationFrame",() => {tick = null;});
  vi.stubGlobal("window",{AudioContext:class {
    state = "running";
    get currentTime() { return clock; }
    resume = async () => {};
    close = async () => {};
    decodeAudioData = async () => ({duration:5});
    createGain = () => ({gain:{},connect(){},disconnect(){}});
    createBufferSource() {
      const node = {connect(){},playbackRate:{},start:(...args)=>events.push(args),stop:vi.fn(),disconnect:vi.fn()};
      nodes.push(node);
      return node;
    }
  }});
  const first = {volume:1,input:0,bytes:Promise.resolve(wav),start:0,duration:1,tempo:1.2,offset:.1};
  const next = {...first,input:1,start:1,bytes:new Promise(resolve => {release = resolve;})};
  const player = sharePlayback({duration:2,tracks:[first,next],draw:()=>{},update:v=>{view=v;}});
  player.toggle();
  await vi.waitFor(() => expect(view.state).toBe("playing"));
  expect(events).toEqual([[.025,.1]]);
  clock = gap + .025;
  tick();
  expect(view.state).toBe("preparing");
  expect(view.time).toBeCloseTo(Math.min(gap,1));
  expect(nodes[0].disconnect).toHaveBeenCalledOnce();
  clock = 5;
  release(wav);
  await vi.waitFor(() => expect(view.state).toBe("playing"));
  if (gap < 1) {
    expect(events[1][1]).toBeCloseTo(.1+gap*1.2);
    expect(nodes[1].stop).toHaveBeenCalledWith(events[2][0]);
  } else expect(events[1][1]).toBeCloseTo(.1);
  player.seek(2);
  expect(nodes.every(n => n.disconnect.mock.calls.length === 1)).toBe(true);
  player.toggle();
  await vi.waitFor(() => expect(view).toMatchObject({time:0,state:"playing"}));
  expect(events.at(-2)[1]).toBe(.1);
  player.close();
  expect(tick).toBeNull();
});

it.each([[1.134,.13],[1.021,.136]])("preserves low stereo speech and sample boundaries at %sx", (tempo,offset) => {
  const createBuffer = (numberOfChannels, length, sampleRate) => {
    const planes = Array.from({length:numberOfChannels}, () => new Float32Array(length));
    return {numberOfChannels, length, sampleRate, getChannelData:i => planes[i]};
  };
  const rate = 44100;
  const source = createBuffer(2, rate * 10, rate);
  const right = source.getChannelData(1);
  for (let i = 0; i < right.length; i++) right[i] = Math.sin(2 * Math.PI * 85 * i / rate);
  const original = right.slice();
  const fit = (at,duration) => fitVoiceBuffer({createBuffer},source,{tempo,offset},at,duration);
  const first = fit(0,8), last = fit(8,.5);
  const cut = Math.round((offset + 8 * tempo) * rate);
  expect(first.length).toBe(rate * 8);
  expect(last.length).toBe(rate / 2);
  const voice = first.getChannelData(1);
  expect(voice.at(-1)).toBe(original[cut-1]);
  expect(last.getChannelData(1)[0]).toBe(original[cut]);
  expect(first.getChannelData(0).some(Boolean)).toBe(false);
  expect(right.every((sample,i) => sample === original[i])).toBe(true);
  // Energy at the original fundamental should dominate even with a silent left channel.
  let real = 0, imag = 0;
  for (let i = 0; i < rate; i++) {
    real += voice[i] * Math.cos(2 * Math.PI * 85 * i / rate);
    imag += voice[i] * Math.sin(2 * Math.PI * 85 * i / rate);
  }
  expect(2 * Math.hypot(real,imag) / rate).toBeGreaterThan(.85);
});

// Render through the real Web Audio graph, independent of speaker latency.
it.skipIf(!existsSync(chromium.executablePath()))("keeps the original pitch of fitted narration on the shared film clock", async () => {
  const browser = await chromium.launch({headless:true});
  try {
    const page = await openPlayer(browser);
    const measurements = await page.evaluate(async () => {
      const rate = 24000;
      // A trimmed lead-in, a sustained note, then a different closing note.
      // Playing at 1x without compressing the clip would lose the closing note.
      const src = new AudioBuffer({numberOfChannels:1,sampleRate:rate,length:rate*7});
      const tone = src.getChannelData(0);
      for (let i=0;i<tone.length;i++) {
        const hz = i < rate*.2 ? 110 : i < rate*6.648 ? 440 : 660;
        tone[i] = .6*Math.sin(2*Math.PI*hz*i/rate);
      }
      let device;
      window.AudioContext = class extends OfflineAudioContext {
        constructor() { super(1, rate * 7, rate); device = this; }
        get state() { return "running"; }
        async resume() {}
        async close() {}
        async decodeAudioData() { return src; }
      };
      const results = [];
      for (const [kind,tempo,seek] of [["voice",1.134,0],["voice",1.021,.3],["speech",1.25,0]]) {
        const duration = 6.648 / tempo;
        const track = {kind,tempo,start:0,volume:1,offset:.2,duration,input:0,bytes:Promise.resolve(new Uint8Array(1))};
        let player;
        await new Promise((resolve,reject) => {
          player = window.sharePlayback({tracks:[track],duration,draw(){},update(view) {
            if (view.error) reject(new Error(view.error));
            if (view.state === "playing") resolve();
          }});
          player.seek(seek);
          player.toggle();
        });
        const samples = (await device.startRendering()).getChannelData(0);
        player.close();
        function frequency(from, seconds) {
          let cycles = 0;
          const start = Math.round((from+.025)*rate);
          for (let i=start;i<start+Math.round(seconds*rate);i++) {
            if (samples[i]<=0 && samples[i+1]>0) cycles++;
          }
          return Math.round(cycles/seconds);
        }
        const end = Math.round((duration-seek+.03)*rate);
        results.push({tone:frequency(.01,.45),tail:frequency(duration-seek-.13,.1),
          silentAfterCut:samples.subarray(end).every(value => value === 0)});
      }
      return results;
    });
    for (const {tone,tail,silentAfterCut} of measurements) {
      expect(tone).toBeCloseTo(440,-1);
      expect(tail).toBeCloseTo(660,-1);
      expect(silentAfterCut).toBe(true);
    }
  } finally { await browser.close(); }
},15000);

async function openPlayer(browser) {
  const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,offline:true});
  const files = new Set(["share-playback.js","voice-tempo.js","music-region.js","audio-plan.js","film-capacity.mjs","ducking.mjs","clip-sources.js","film-stream.js",
    "audio-library.js","animation-score.js","score-sampler.js","score-bank.js"]);
  await page.route("**/*",async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") return route.fulfill({contentType:"text/html",body:`
      <button>Play</button><iframe sandbox="allow-scripts"></iframe>
      <script type="module">
        import {sharePlayback} from "/src/lib/video/share-playback.js";
        import {readFilmStream} from "/src/lib/video/film-stream.js";
        window.sharePlayback=sharePlayback;
        window.readFilmStream=readFilmStream;
      </script>`});
    if (path === "/sample") return route.fulfill({body:Buffer.from(await new Response(await film()).arrayBuffer())});
    if ((!path.startsWith("/src/lib/video/") || !files.has(path.split("/").pop())) && path !== "/src/workers/animation-score.worker.js") return route.abort();
    const source = await readFile("." + path,"utf8");
    await route.fulfill({contentType:"application/javascript",body:source.replace("process.env.NEXT_PUBLIC_ANIMATION_FRAME_BUDGET","undefined")});
  });
  await page.goto("https://film.invalid/");
  return page;
}

// An offline browser checks actual decoded samples, not a successful play()
// promise. Unit-only CI images without a browser can run the cases above.
it.skipIf(!existsSync(chromium.executablePath()))("mixes audible voice, looping music and generated score on a phone-sized Chromium page", async () => {
  const browser = await chromium.launch({headless:true});
  try {
    const page = await openPlayer(browser);
    await page.evaluate(async note => {
      const sample = await window.readFilmStream(await fetch("/sample"),new AbortController().signal);
      const peaks = [], times = [], contexts = new Set();
      const gain = AudioContext.prototype.createGain;
      AudioContext.prototype.createGain = function() {
        const node = gain.call(this), analyser = this.createAnalyser(), values = new Float32Array(512);
        contexts.add(this);
        node.connect(analyser);
        const index = peaks.push(0)-1;
        function sample() {
          analyser.getFloatTimeDomainData(values);
          peaks[index] = Math.max(peaks[index],...values);
          if (!peaks[index] && !window.finished) requestAnimationFrame(sample);
        }
        requestAnimationFrame(sample);
        return node;
      };
      const iframe = document.querySelector("iframe");
      const ready = new Promise(resolve => window.addEventListener("message",e => {
        if (e.source !== iframe.contentWindow) return;
        if (e.data.type === "ready") resolve();
        if (e.data.type === "time") times.push(e.data.time);
      }));
      iframe.srcdoc = sample.preview;
      await ready;
      const tracks = sample.tracks.map(({input,length,...track}) => ({...track,input,duration:length,bytes:sample.audio[input]}));
      // Shots one and three reuse a single input at different speeds.
      tracks[0] = {...tracks[0], tempo:1.134, duration:1/1.134};
      tracks.push({kind:"score",volume:.2,cues:[note],start:0,duration:3});
      const player = window.sharePlayback({tracks,duration:3,draw:time=>iframe.contentWindow.postMessage({type:"seek",time},"*"),update:view=>{window.view=view;}});
      document.querySelector("button").onclick = () => player.toggle();
      window.result = () => {
        window.finished = true;
        player.close();
        return {peaks,times,contexts:contexts.size};
      };
    }, note);
    await page.locator("button").tap();
    await page.waitForFunction(() => window.view?.time > 1.4 || window.view?.error, null, {timeout:6000});
    await page.locator("button").tap();
    const paused = await page.evaluate(() => window.view);
    expect(paused.state).toBe("paused");
    expect(paused.error).toBeUndefined();
    await page.locator("button").tap();
    await page.waitForFunction(time => window.view?.time > time + .15 || window.view?.error, paused.time, {timeout:3000});
    expect(await page.evaluate(() => window.view.state)).toBe("playing");
    const {peaks,times,contexts} = await page.evaluate(() => window.result());
    expect(contexts).toBe(1);
    expect(peaks.filter(v=>v>0).length).toBeGreaterThanOrEqual(4);
    expect(times.at(-1)).toBeGreaterThan(1);
    expect(times.every((time,i)=>!i || times[i-1]<=time)).toBe(true);
  } finally { await browser.close(); }
},15000);
