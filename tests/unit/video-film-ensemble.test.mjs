import {describe,it,expect} from "vitest";
import {arrangement,filmMusic,remixArrangement,templateArrangement} from "../../src/lib/video/film-score.js";
import {filmSpec,editorPlan} from "../../src/lib/video/film-spec.js";
import {scorePeak} from "../../src/lib/video/ensemble.js";
import {sampledSound} from "../../src/lib/video/score-sampler.js";
import {scoreStyleIds} from "../../src/lib/video/score-styles.js";
import {applySound} from "../../src/lib/video/animation-director.js";
import {playbackScore,renderScore,scoreBytes} from "../../src/lib/video/animation-score.js";
import {vectorScore} from "../../src/lib/video/vector-timing.js";
import {MAX_FILM_SECONDS,scoreRate,filmMediaBytes,renderRequestBytes,renderTimeoutMs,videoRateLimit} from "../../src/lib/video/film-capacity.mjs";
import {voicedFiles,scenePath} from "../../src/lib/domain/studio/animation-project.js";
import {mixGraph} from "../../src/workers/animation-audio.mjs";

const scenes=[{shotId:"one",duration:3.117,narration:"序幕"},{shotId:"two",duration:5.03,
  narration:"清朝延续到一九一二年",subtitles:[{text:"清朝延续到",start:.4,end:1.4},{text:"一九一二年",start:1.4,end:3.4}]}];
const input={style:"guofeng",bpm:84,climax:2,peakPhrase:"一九一二年",motif:[0,2,3,4]};
const settings=arrangement(input,"history",2,{scenes,identity:"private-session"});
const plan={title:"中国王朝",scenes,arrangement:settings,originalMusic:true};

describe("film-wide sample score",()=>{
  it("bounds each half-hour music and effects stem without allocating full PCM",()=>{
    expect(scoreRate(600)).toBe(24000);
    expect(scoreRate(1398)).toBe(24000);
    expect(scoreRate(1399)).toBe(16000);
    for (const ensemble of [true,false]) {
      expect(scoreBytes(1800,ensemble)).toBe(44+2*1800*16000);
      expect(scoreBytes(1800,ensemble)).toBeLessThanOrEqual(64*1024*1024);
    }
  });
  it("keeps long narration and MP4 export budgets consistent across the renderer and host",()=>{
    expect(filmMediaBytes(600)).toBe(16000000);
    expect(renderRequestBytes(600)).toBe(26000000);
    expect(videoRateLimit(600,true)).toEqual([]);
    for (const duration of [601,900,1800]) {
      expect(filmMediaBytes(duration)).toBeGreaterThan(duration*160000/8);
      expect(renderRequestBytes(duration)).toBeGreaterThan(filmMediaBytes(duration)*4/3);
      expect(renderTimeoutMs(duration)).toBeGreaterThan(600000);
      const [,rate]=videoRateLimit(duration,true);
      expect((parseInt(rate,10)+192)*1000*duration/8).toBeLessThan(128000000);
    }
    expect(filmMediaBytes(3600)).toBe(40000000);
    expect(renderRequestBytes(3600)).toBe(62000000);
  });
  it("honors a style chosen during approval without enabling a muted soundtrack",()=>{
    const sound={voice:{mode:"off"},music:"original",scoreStyle:"chamber",effects:false};
    const selected=applySound(plan,sound);
    expect(selected.arrangement).toMatchObject({style:"chamber",bpm:98,climax:2,peakPhrase:input.peakPhrase});
    expect(plan.arrangement.style).toBe("guofeng");
    expect(applySound(plan,{...sound,music:"off"}).originalMusic).toBe(false);
  });

  it("preserves the spoken accent across storage, reorder and tempo changes",()=>{
    const spec=filmSpec(plan);
    expect(spec.audioPlan).toMatchObject({...settings,peakShotId:"two"});
    expect(JSON.stringify(spec)).not.toContain("private-session");
    const saved=editorPlan(JSON.parse(JSON.stringify(spec)));
    expect(scorePeak(saved.scenes,saved.arrangement)).toBe(4.517);
    const reordered=editorPlan(filmSpec({...saved,scenes:saved.scenes.slice().reverse()}));
    expect(reordered.arrangement.climax).toBe(1);
    expect(scorePeak(reordered.scenes,reordered.arrangement)).toBe(1.4);
    expect(filmMusic(saved.scenes,{...saved.arrangement,bpm:116}).some(c=>c.start===4.517 && c.gain===.52)).toBe(true);
  });

  it("recomposes deterministically without changing narration or disclosing the seed source",()=>{
    const first=filmMusic(scenes,settings),draft=remixArrangement(plan,"guofeng",1);
    expect(draft).toMatchObject({style:"guofeng",motif:input.motif,bpm:84});
    expect(filmMusic(scenes,draft)).not.toEqual(first);
    expect(remixArrangement(plan,"guofeng",1)).toEqual(draft);
    expect(remixArrangement(plan,"guofeng",2).seed).not.toBe(draft.seed);
    expect(remixArrangement(plan,"intimate",1).style).toBe("intimate");
    expect(shotAudio(first)).toEqual(shotAudio(filmMusic(scenes,settings)));
    expect(shotAudio(first).some(c=>c.sound==="zither")).toBe(true);
    expect(JSON.stringify(shotAudio(first))).not.toContain(input.peakPhrase);
    function shotAudio(cues) {return playbackScore(cues,8.147).cues;}
  });

  it("keeps all styles within the four-lane budget through the maximum duration",()=>{
    for (const style of scoreStyleIds) for (const duration of [1,86.616,MAX_FILM_SECONDS]) {
      const music=filmMusic([{duration}],arrangement({style,bpm:132},"story",1));
      expect(music.length).toBeGreaterThan(1);
      expect(music.every(c=>sampledSound(c.sound) && c.duration>0 && c.start+c.duration<=duration+.001)).toBe(true);
      expect(music.reduce((sum,c)=>sum+c.duration,0)).toBeLessThanOrEqual(4*duration+.001);
      expect(Math.max(...music.map(c=>c.start+c.duration))).toBeCloseTo(duration,4);
    }
    expect(scoreBytes(MAX_FILM_SECONDS,true)).toBeLessThanOrEqual(64*1024*1024);
  });

  it("renders stereo on both playback paths while keeping legacy synth masters mono",()=>{
    const notes=filmMusic([{duration:1.5}],settings);
    const wav=renderScore(notes,1.5);
    expect(wav.length).toBe(scoreBytes(1.5,true));
    expect(new DataView(wav.buffer).getUint16(22,true)).toBe(2);
    const pcm=new Int16Array(wav.buffer,44);
    expect(pcm.some((x,i)=>i%2===0 && x!==pcm[i+1])).toBe(true);
    expect(Buffer.compare(Buffer.from(wav),Buffer.from(renderScore(playbackScore(notes,1.5).cues,1.5)))).toBe(0);
    const {mood,bpm,motif,climax}=settings;
    const old=filmMusic([{duration:1.5}],{mood,bpm,motif,climax});
    expect(renderScore(old,1.5).length).toBe(scoreBytes(1.5));
    const track={start:0,length:1,volume:1,loop:false};
    const graph=mixGraph([{...track,kind:"voice"},{...track,kind:"score"}],1,true);
    expect(graph.filter).toContain("aformat=channel_layouts=stereo");
    expect(graph.filter).toContain("[dry0]");
  });

  it("retimes only automatic notes, preserving edits, locks and separate effects",()=>{
    const fx={sound:"air",start:.5,duration:.25,gain:.1};
    const files=new Map([[scenePath(2),JSON.stringify({html:"saved",score:[fx]})]]);
    const part=JSON.parse(voicedFiles(files,plan).get(scenePath(2)));
    expect(part.html).toBe("saved");
    expect(part.score).toContainEqual(fx);
    expect(part.score.some(c=>c.start===1.4 && c.gain===.52)).toBe(true);
    for (const edit of [{manualScore:true},{locks:["score"]},{originalMusic:false},{scenes:[{...scenes[0],locked:true},scenes[1]]}]) {
      expect(voicedFiles(files,{...plan,...edit}).has(scenePath(2))).toBe(false);
    }
  });

  it("allows long vector templates to retain their full sampled score",()=>{
    const settings=templateArrangement({id:"network",title:"计算机网络",genre:"motion"},1);
    const notes=filmMusic([{duration:120}],settings);
    expect(notes.length).toBeGreaterThan(64);
    expect(vectorScore(notes,120,90)).toHaveLength(notes.length);
    expect(vectorScore(notes,120,90,false)).toEqual([]);
  });
});
