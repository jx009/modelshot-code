import {describe,it,expect} from "vitest";
import {createHash} from "node:crypto";
import {applyAuditions,auditionIdentity} from "../../src/lib/domain/studio/audition-reuse.js";
import {auditionPlan} from "../../src/lib/video/audition-plan.js";
import {arrangement,filmMusic,chapterMusic} from "../../src/lib/video/film-score.js";
import {renderScore,scoreWindows} from "../../src/lib/video/animation-score.js";
import {requestedSeconds,naturalTake,placeRecording,paceReusedTakes,chapterTimes,revoiceFit,followsVoice} from "../../src/lib/video/film-pacing.js";
import {speechWarnings} from "../../src/lib/video/clip-sources.js";
import {spokenCaptions} from "../../src/lib/video/voice-correction.js";
import {mixPlan} from "../../src/lib/video/audio-plan.js";
import {millis,planSeconds,validFilmSeconds,MAX_FILM_SECONDS} from "../../src/lib/video/shot-plan.js";
import {shotCaptions,phraseChunks,applySound} from "../../src/lib/video/animation-director.js";
import {chapterGuide,bindGuide,timedGuide} from "../../src/lib/video/film-guide.js";
import {splitFinished,mergeFinished} from "../../src/lib/video/film-splice.js";
import {remixDefaults,remixProblem,remixSeconds} from "../../src/lib/video/film-remix.js";
import {lessonFilms} from "../../src/lib/video/lesson-films.js";
import {compileFilm} from "../../src/lib/video/film-art.js";
import {sceneDocument} from "../../src/lib/domain/studio/animation-templates.js";
import {checkScene} from "../../src/lib/domain/studio/animation-checks.js";
import {castLibrary,handoffContext,playbackFiles,reuseDrawings} from "../../src/lib/domain/studio/animation-cast.js";
import {filmPaper,filmSpec} from "../../src/lib/video/film-spec.js";
import {applyToolCalls,validatedPlan,MANIFEST,scenePath,timeline,checkProject,projectScore,readPlan,
  timedTemplateFiles,voicedFiles,reviewSamples,rescoreArrangement} from "../../src/lib/domain/studio/animation-project.js";

const shot=(duration,title="Chapter")=>({duration,title,description:"Visual action",narration:"旁白。"});
const snapshot=(plan,parts)=>new Map([[MANIFEST,JSON.stringify(plan)],...parts.map((p,i)=>[scenePath(i+1),JSON.stringify(p)])]);
const movement={target:".focus",start:0,duration:.4,from:{x:0},to:{x:10}};
const part={html:'<svg><circle class="focus" r="12"/></svg>',css:"",tracks:[movement]};
const session={kind:"html",promptDuration:6.375,promptRatio:"16:9"};

describe("Automatic pacing",()=>{
  it.each([["一分半",90],["一分二十秒",80],["三十秒",30],["1 分 26.6 秒",86.6],
    ["at 2 seconds, then 3 seconds later",null],["第十秒停顿 2 秒",null],["第3秒放大，总长 23.125 秒",23.125]])(
    "distinguishes cues from length in %s",(text,total)=>expect(requestedSeconds(text)).toBe(total));

  it("honors explicit durations and approves a different natural total only in automatic mode",()=>{
    const args={scenes:[shot(2.25),shot(4.125)]};
    expect(validatedPlan(args,60,{flexible:true})).toMatchObject({autoDuration:true});
    expect(()=>validatedPlan(args,60)).toThrow();
    expect(planSeconds(validatedPlan(args,6.375).scenes)).toBe(6.375);
    expect(()=>validatedPlan({scenes:[shot(MAX_FILM_SECONDS+.001)]},60,{flexible:true})).toThrow();
    expect(validFilmSeconds(6.3756)).toBe(false);
    expect(naturalTake(shot(3),4.51,12,false)).toEqual({tempo:1,extend:1.67});
    expect(naturalTake(shot(4),2.043,12,true)).toEqual({tempo:1,extend:-1.397});
    expect(naturalTake(shot(1),1.001,120,true,120)).toBeNull();
  });

  it("reserves unfinished lines near the ceiling without moving silence or purchased takes",()=>{
    const scenes=[shot(8),{...shot(20),voiceId:"old"},shot(90),{...shot(2),narration:""}];
    const fit=placeRecording({scenes},scenes[0],10.361,120,120);
    expect(fit.delta).toBe(0);
    scenes[0].duration+=fit.extend;
    expect(planSeconds(scenes)).toBe(120);
    expect(scenes.map(s=>millis(s.duration))).toEqual([10.521,20,87.479,2]);
    const before=JSON.stringify(scenes);
    expect(placeRecording({scenes},scenes[0],119,120,120)).toBeNull();
    expect(JSON.stringify(scenes)).toBe(before);
  });

  it("keeps audition playback speed and the chosen caption track",()=>{
    const s={...shot(8),voiceId:"saved",voiceTempo:1.05,voiceDuration:5};
    expect(paceReusedTakes({scenes:[s]})).toBe(5.56);
    expect(s).toMatchObject({voiceTempo:1.05,voiceDuration:5});
    const subtitles=[{start:.2,end:1,text:"corrected"}];
    expect(shotCaptions({...s,phraseCaptions:true,subtitles},720)).toBe(subtitles);
    const line={...s,narration:"开场。再说一句。",phraseCaptions:true,voiceTiming:{marks:[[3,.3],[8,1]]}};
    expect(shotCaptions(line,720).map(c=>c.end)).toEqual([1.5,5]);
    expect(phraseChunks("这里记录的时间是86.6秒，结束。",425).some(c=>c.text.includes("86.6"))).toBe(true);
  });

  it("fits the TCP replacement at its natural rate, retiming only the affected artwork and the score",()=>{
    const first={...shot(5.866),narration:"客户端发起连接，服务器也回复了。TCP 为什么还要客户端再发一次？"};
    const plan={scenes:[first,shot(10.066)],autoDuration:true,speechGapMs:10,originalMusic:true,
      arrangement:arrangement({mood:"clear",bpm:84},"product",2)};
    const files=snapshot(plan,[part,part]),before=files.get(scenePath(1));
    const total=planSeconds(plan.scenes);
    const fit=revoiceFit(plan,first,6.624,total);
    expect(fit).toEqual({tempo:1,delta:.768,extend:.768});
    Object.assign(first,{duration:millis(first.duration+fit.extend),voiceDuration:6.624,voiceTempo:fit.tempo,voiceId:"a"});
    const updates=voicedFiles(files,plan,{retime:true});
    const next=new Map([...files,...updates]);
    expect(files.get(scenePath(1))).toBe(before);
    expect(JSON.parse(next.get(scenePath(1))).tracks[0].duration).toBeCloseTo(.4*6.634/5.866);
    expect(JSON.parse(next.get(scenePath(2))).tracks).toEqual(part.tracks);
    expect(timeline(next)[1].start).toBe(6.634);
    const duration=planSeconds(plan.scenes);
    const score=projectScore(next,duration);
    expect(score.length).toBeGreaterThan(0);
    expect(score.every(n=>n.start+n.duration<=duration+.001)).toBe(true);
    expect(mixPlan(plan,timeline(next),score,duration)[0]).toMatchObject({duration:6.624,tempo:1});
    expect(()=>checkProject({...session,promptDuration:duration},next)).not.toThrow();
  });

  it("closes dead air on a shorter replacement without slowing speech or moving later artwork out of sync",()=>{
    const first={...shot(6.634),voiceId:"old",voiceDuration:6.624,speaker:{provider:"original"},narration:"先说第一句，然后继续。"};
    const next={...shot(4),voiceId:"keep",voiceDuration:3.99};
    const plan={autoDuration:true,speechGapMs:10,scenes:[first,next],originalMusic:true,
      arrangement:arrangement({mood:"clear",bpm:84},"product",2)};
    const files=snapshot(plan,[part,part]);
    first.followVoice=followsVoice(plan,first);
    delete first.voiceId;delete first.voiceDuration;delete first.speaker;
    const resumed=readPlan(new Map([[MANIFEST,JSON.stringify(filmSpec(plan))]]));
    const scene=resumed.scenes[0],fit=revoiceFit(resumed,scene,5.376,10.634);
    expect(fit).toEqual({tempo:1,extend:-1.248,delta:-1.248});
    Object.assign(scene,{duration:millis(scene.duration+fit.extend),voiceDuration:5.376,voiceTempo:fit.tempo,voiceId:"new"});
    const updated=new Map([...files,...voicedFiles(files,resumed,{retime:true})]);
    const duration=planSeconds(resumed.scenes);
    expect(duration).toBe(9.386);
    const score=projectScore(updated,duration);
    expect(score.length).toBeGreaterThan(0);
    const [a,b]=mixPlan(resumed,timeline(updated),score,duration);
    expect(a).toMatchObject({start:0,duration:5.376,tempo:1});
    expect(b).toMatchObject({start:5.386,asset:"keep",tempo:1});
    expect(JSON.parse(updated.get(scenePath(1))).tracks[0].duration).toBeCloseTo(.4*5.386/6.634);
    expect(()=>checkProject({...session,promptDuration:duration},updated)).not.toThrow();
  });

  it("keeps fixed durations, protected edits, other locked cuts and intentional silence",()=>{
    const scene=shot(5),plan={autoDuration:true,scenes:[scene,shot(4)]};
    expect(revoiceFit(plan,scene,3,9)).toBeNull();
    expect(revoiceFit(plan,scene,5.1,9).tempo).toBe(1);
    expect(revoiceFit(plan,scene,6,MAX_FILM_SECONDS)).toBeNull();
    for (const guard of [{autoDuration:false},{locks:["text"]},{manualScore:true},{scenes:[scene,{...shot(4),locked:true}]}]) {
      expect(revoiceFit({...plan,...guard},scene,6,9)).toBeNull();
    }
    for (const guard of [{manualMotion:true},{subtitles:[{text:"手工字幕"}]},{layers:[{}]},{fx:[{}]}]) {
      expect(revoiceFit(plan,{...scene,...guard},6,9)).toBeNull();
    }
    expect(scene.duration).toBe(5);
    const spoken={...scene,voiceId:"a",voiceDuration:4.84,speaker:{provider:"original"}};
    const timed={...plan,scenes:[spoken,shot(4)]};
    expect(followsVoice(timed,spoken)).toBe(true);
    for (const guard of [{voiceDuration:3},{voiceOffset:.1},{voiceSourceOffset:.2},{takes:[{}]},{speaker:null},{voiceReview:{reason:"manual"}}]) {
      expect(followsVoice(timed,{...spoken,...guard})).toBe(false);
    }
    for (const guard of [{autoDuration:false},{locks:["music"]},{manualScore:true},{musicAsset:"song",bed:{end:9}}]) {
      expect(revoiceFit({...timed,...guard},spoken,3,9)).toBeNull();
    }
  });

  it("keeps an extended cut through a pause and finishes the score when the last take is reused",()=>{
    const plan={autoDuration:true,speechGapMs:10,originalMusic:true,scenes:[shot(5.866),shot(10.066)],
      arrangement:arrangement({style:"circuit",bpm:96},"product",2)};
    const files=snapshot(plan,[part,part]);
    rescoreArrangement(files,plan);
    const first=plan.scenes[0];
    const fit=revoiceFit(plan,first,6.624,planSeconds(plan.scenes));
    Object.assign(first,{duration:millis(first.duration+fit.delta),voiceId:"new",voiceDuration:6.624,voiceTempo:1});
    const changes=voicedFiles(files,plan,{retime:true,complete:false});
    expect(changes.has(scenePath(2))).toBe(false);
    const paused=new Map([...files,...changes]);
    const resumed=readPlan(paused);
    expect(timeline(paused)[1].start).toBe(6.634);
    Object.assign(resumed.scenes[1],{voiceId:"reuse",voiceDuration:8,voiceTempo:1.05});
    const next=new Map([...paused,...voicedFiles(paused,resumed)]);
    const expected=new Map([...files,...voicedFiles(files,resumed,{retime:true})]);
    expect(next).toEqual(expected);
    expect(readPlan(next).scenes[1].voiceTempo).toBe(1.05);
    expect(()=>checkProject({...session,promptDuration:planSeconds(resumed.scenes)},next)).not.toThrow();
  });

  it("quotes and revalidates full-speed TCP audition reuse without changing an earlier speed choice",async()=>{
    const voice={mode:"library",provider:"aliyun-cosyvoice-v3-5-plus",id:"pv:sample",cost:2};
    const first={...shot(5.866),shotId:"tcp",narration:"服务器也回复了。TCP 为什么还要客户端再发一次？"};
    const plan={autoDuration:true,speechGapMs:10,scenes:[first,shot(5)]};
    const {id,digest}=auditionIdentity("owner",voice,first.narration);
    const match={id,shotId:"tcp",audioMs:6624};
    const bytes=Buffer.from("ID3mock");
    const db={
      speechAudition:{findMany:async()=>[{id,digest,audioMs:6624,voice:voice.id,provider:voice.provider,credits:2,timing:{pauseIssue:true}}]},
      creditTransaction:{findMany:async()=>[{businessKey:"animation:sample:"+id,type:"consume",amount:-2}]},
      asset:{findMany:async()=>[{id,objectKey:"owner/animation/"+digest+"-sample.mp3",bytes:bytes.length,
        checksum:createHash("sha256").update(bytes).digest("hex")}]},
    };
    const store={stream:async()=>bytes};
    const quote=auditionPlan(voice,[first],[match],["tcp"],plan);
    expect(quote.choices[0]).toMatchObject({tempo:1,extend:.768});
    expect(quote.reused).toEqual([{...match,tempo:1}]);
    expect(quote.amount).toBe(0);
    const fixed={...plan,autoDuration:false,scenes:[{...first},shot(5)]};
    const prior=auditionPlan(voice,[first],[match],["tcp"],fixed);
    expect(prior.reused[0].tempo).toBe(1.13);
    await expect(applyAuditions(db,store,"owner",voice,[fixed.scenes[0]],quote.reused,fixed)).rejects.toThrow("ANIMATION_SAMPLE_CHANGED");
    const old={...plan,scenes:[{...first},shot(5)]};
    await applyAuditions(db,store,"owner",voice,[old.scenes[0]],prior.reused,old);
    expect(old.scenes[0]).toMatchObject({duration:5.866,voiceTempo:1.13});
    await applyAuditions(db,store,"owner",voice,[first],quote.reused,plan);
    expect(first).toMatchObject({duration:6.634,voiceTempo:1,voiceDuration:6.624,voiceReview:{reason:"audition",pauseIssue:true}});
    const longer={...first,duration:8.01,voiceDuration:8};
    const shorterPlan={...plan,scenes:[longer,shot(5)]};
    const shorter=auditionPlan(voice,[longer],[match],["tcp"],shorterPlan);
    expect(shorter.choices[0]).toMatchObject({tempo:1,extend:-1.376});
    expect(shorter.amount).toBe(0);
    await applyAuditions(db,store,"owner",voice,[longer],shorter.reused,shorterPlan);
    expect(longer).toMatchObject({duration:6.634,voiceTempo:1,voiceDuration:6.624});
  });

  it("keeps the quoted tempo within the film budget without assuming an unchecked replacement",()=>{
    const first={...shot(6.01),shotId:"a",voiceId:"old",voiceDuration:6,speaker:{provider:"original"}};
    const second={...shot(6),shotId:"b"};
    const plan={autoDuration:true,speechGapMs:10,scenes:[first,second,shot(MAX_FILM_SECONDS-12.01)]};
    const samples=[{shotId:"a",audioMs:5000},{shotId:"b",audioMs:6600}];
    const quote=selected=>auditionPlan({cost:1},[first,second],samples,selected,plan);
    expect(quote(["b"]).reused[0].tempo).toBe(1.1);
    expect(quote(["a","b"]).reused.map(r=>r.tempo)).toEqual([1,1]);
    expect(quote(["a","b"]).amount).toBe(0);
  });

  it("retimes legacy music on extension even if the next take needs a manual speed choice",()=>{
    const legacy=arrangement({mood:"clear",bpm:84},"product",2);
    delete legacy.version;
    const plan={autoDuration:true,originalMusic:true,arrangement:legacy,scenes:[shot(6),shot(4)]};
    const files=snapshot(plan,[part,part]);
    rescoreArrangement(files,plan);
    plan.scenes[0].duration=6.634;
    const updated=new Map([...files,...voicedFiles(files,plan,{retime:true,complete:false})]);
    const notes=filmMusic(plan.scenes,legacy);
    expect(JSON.parse(updated.get(scenePath(2))).score).toEqual(chapterMusic(notes,6.634,4));
    plan.scenes[1].voiceTempo=1.1;
    expect([...voicedFiles(updated,plan).keys()]).toEqual([MANIFEST]);
  });

  it("preserves narration punctuation when untimed captions are used for a replacement take",()=>{
    for (const narration of ["客户端发起连接，服务器也回复了。TCP为什么还要客户端再发一次？",
      "我确认录音为本人声音，音色仅供本人使用。","她说：“先看第一步！”接下来，确认录音。","先看这个例子再来回答问题"]) {
      const row={...shot(7),voiceId:"voice",voiceDuration:6.99,phraseTiming:"characters",narration};
      const cues=shotCaptions(row,1280);
      expect(spokenCaptions(cues)).toBe(narration);
      expect(cues.every(c=>/[\p{L}\p{N}]/u.test(c.text) && c.start<c.end)).toBe(true);
      expect(cues.at(-1).end).toBe(6.99);
    }
    const narration=[4,12,4,9,6].map(n=>"甲".repeat(n)).join("，")+"。";
    const cues=shotCaptions({...shot(12),narration,voiceId:"a",voiceDuration:11.256,phraseTiming:"characters"},1280);
    expect(cues.map(c=>Math.round((c.end-c.start)*1000))).toEqual([1286,3859,1286,2894,1931]);
  });

  it("keeps Chinese words, trailing punctuation, numbers and initialisms together in timed subtitles",()=>{
    for (const [copy,word] of [["TCP 为什么还要客户端再发一次？","TCP"],["现在，客户端知道自己的起点已被确认。","确认"],
      ["TCP 给两个方向的数据分别按字节编号。","字节"],["服务器的 SYN 占用了序号 500，确认号就是 501。","500"]]) {
      const cues=shotCaptions({...shot(6),narration:copy,voiceId:"voice",phraseCaptions:true,
        voiceTiming:{kind:"sentence",marks:[[Array.from(copy).length,1]]}},1280);
      expect(cues.map(c=>c.text).join("").replaceAll(" ","")).toBe(copy.replaceAll(" ",""));
      expect(cues.every(c=>/[\p{L}\p{N}]/u.test(c.text) && c.start<c.end)).toBe(true);
      expect(cues.some(c=>c.text.includes(word))).toBe(true);
      expect(cues.at(-1).end).toBe(6);
    }
  });

  it("limits playback review to the flagged take and clears it once heard",()=>{
    const plan={scenes:[{...shot(6),voiceId:"a",voiceReview:{status:"matched",pauseIssue:true}},
      {...shot(5),voiceId:"b",voiceReview:{status:"matched"}}]};
    const warnings=speechWarnings(plan,{});
    expect(warnings).toMatchObject([{index:1,pauseIssue:true}]);
    expect(speechWarnings(plan,{heard:warnings[0].keys})).toEqual([]);
  });

  it("wraps long identifiers without an empty caption or a detached closing quote",()=>{
    const copy="他问“收到回复了吗？”请检查 "+"A".repeat(50)+" 是否正确。";
    const cues=phraseChunks(copy,540);
    expect(cues.map(c=>c.text).join("").replaceAll(" ","")).toBe(copy.replaceAll(" ",""));
    expect(cues.every(c=>c.text.trim() && c.text.length<=15 && !/^[？”]/.test(c.text))).toBe(true);
    expect(cues.some(c=>c.text.endsWith("？”"))).toBe(true);
  });
});

describe("Continuity across cuts",()=>{
  it("renders both halves of a sustained chord with the same envelope and phase",()=>{
    const scenes=[shot(.643),shot(1.937)];
    const music=filmMusic(scenes,arrangement({mood:"history",bpm:82},"history",2));
    const a=chapterMusic(music,0,.643),b=chapterMusic(music,.643,1.937);
    expect(b[0]).toMatchObject({original:a[0].original,skip:.643,seed:a[0].seed});
    const joined=[...a,...b.map(n=>({...n,start:n.start+.643}))];
    expect(Buffer.compare(Buffer.from(renderScore(joined,2.58)),Buffer.from(renderScore(music,2.58)))).toBe(0);
  });

  it.each([1,1.25,86.6,120])("keeps %ss scores within playback limits",duration=>{
    for (const bpm of [60,132]) {
      const scenes=[shot(duration)];
      const music=filmMusic(scenes,arrangement({bpm,mood:"pulse"},"product",1));
      expect(music.reduce((n,c)=>n+c.duration,0)).toBeLessThanOrEqual(duration*4+.02);
      expect(music.every(n=>n.start+n.duration<=duration+.001)).toBe(true);
    }
  });

  it("decodes uninterrupted notes only once even at the maximum cut density",()=>{
    const scenes=Array.from({length:240},()=>shot(.5));
    const music=filmMusic(scenes,arrangement({bpm:60,mood:"pulse"},"product",240));
    const pieces=scenes.flatMap((s,i)=>chapterMusic(music,i/2,s.duration).map(c=>({...c,start:i/2+c.start})));
    const windows=scoreWindows(pieces);
    expect(windows).toHaveLength(music.length);
    expect(windows.reduce((sum,c)=>sum+c.duration+c.skip,0)).toBeLessThan(960);
  });

  it("keeps the guide through a split, join, resize and windowed preview",()=>{
    const scene={...shot(8),shotId:"a",narration:"private script",waypoints:[{label:"一",ratio:0},{label:"二",ratio:.5}]};
    const [left,right]=splitFinished(scene,part,4,"b",1280);
    expect(left.scene.waypoints).toEqual([{label:"一",ratio:0}]);
    expect(right.scene.waypoints).toEqual([{label:"二",ratio:0}]);
    const merged=mergeFinished(left,right,1280);
    const guide={ink:"#ffffff",paper:"#101923",accent:"#facf73"};
    const markers=timedGuide([{...merged.scene,start:2,duration:10}],guide);
    expect(markers.points).toEqual([{label:"一",time:2},{label:"二",time:7}]);
    const local={...part,...scene,ready:true,start:0,index:1,guideStart:2,guide:markers};
    const html=sceneDocument([local],1280,720,8,"off");
    expect(html).toContain('"offset":2');
    expect(html).not.toContain("private script");
    expect(sceneDocument([local],1280,720,8,"top")).not.toContain('"offset":2');
  });

  it("binds milestones to real phrases and excludes unknown chapters",()=>{
    const scenes=[{...shot(5),start:0,narration:"先讲甲。然后讲乙。",subtitles:[{start:0,end:2,text:"先讲甲。"},{start:2,end:5,text:"然后讲乙。"}]}];
    const plan={scenes,guide:chapterGuide({points:[{chapter:1,label:"甲"},{chapter:1,label:"乙",phrase:"然后"},{chapter:3,label:"无效"}]},scenes)};
    bindGuide(plan);
    expect(timedGuide(scenes,plan.guide).points).toEqual([{label:"甲",time:0},{label:"乙",time:2}]);
  });

  it("materializes drawings and an opt-in stage, leaving every saved scene standalone",()=>{
    const source='<svg viewBox="0 0 100 100"><defs><symbol id="cast-stage" viewBox="0 0 100 100"><rect width="100" height="100"/></symbol><symbol id="cast-bird" viewBox="0 0 60 25"><path d="M0 0L20 10L60 0"/></symbol></defs><use href="#cast-stage"/></svg>';
    const files=snapshot({scenes:[shot(2)]},[{...part,html:source}]);
    const html=reuseDrawings(files,'<svg viewBox="0 0 100 100"><use class="focus" href="#cast-bird" width="60" height="25"/></svg>',true);
    expect(html).toContain('id="cast-bird"');
    expect(html).toContain('href="#cast-stage"');
    expect(()=>checkScene({...part,html},2)).not.toThrow();
    expect(()=>reuseDrawings(files,'<svg><use href="#cast-missing"/></svg>')).toThrow();
    const invalid=source.replace('<path d=', '<path id="nested" d=');
    expect(castLibrary(snapshot({scenes:[shot(2)]},[{html:invalid}])).has("cast-bird")).toBe(false);
  });

  it("respects a silent mix and preserves a manual score when reordering",()=>{
    const scenes=[shot(2),shot(4.375)];
    const plan=applySound({scenes,arrangement:arrangement(null,"story",2)},{voice:{mode:"off"},music:"off",effects:true});
    const result=applyToolCalls({...session,autoSound:true},{tool_calls:[{id:"one",function:{name:"write_scene",
      arguments:JSON.stringify({index:1,...part,score:[{sound:"bell",start:0,duration:1}]})}}]},snapshot(plan,[]));
    expect(result.problem).toBeUndefined();
    expect(JSON.parse(result.changes.get(scenePath(1))).score).toEqual([]);
    const saved=snapshot(plan,[{...part,score:[]},part]);
    rescoreArrangement(saved,{...plan,originalMusic:true,manualScore:true});
    expect(projectScore(saved,6.375)).toEqual([]);
  });

  it("samples before and after a cut and targets the repaired shot",()=>{
    const files=snapshot({scenes:[shot(2),{...shot(4.375),transition:"fade"}]},[part,part]);
    const samples=reviewSamples(session,files,4);
    expect(samples.some(s=>s.time<2 && s.time>1.9)).toBe(true);
    expect(samples.some(s=>s.time>2 && s.time<2.5)).toBe(true);
    expect(reviewSamples(session,files,2,null,[2]).map(s=>s.index)).toEqual([2,1]);
  });
});

describe("Film backdrop continuity",()=>{
  const canvas=body=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="100%" height="100%">'+body+'</svg>';
  const foreground='<g class="focus"><circle r="12" fill="#fff"/></g>';
  const page=color=>({...part,html:canvas('<defs><symbol id="cast-stage" viewBox="0 0 1280 720">'+
    '<path fill="'+color+'" d="M0 0H1280V720H0Z"/><path stroke="#aa8251" d="M48 95H1234V605H48Z"/>'+
    '</symbol></defs><use href="#cast-stage" width="100%" height="100%"/>'+foreground+'<text>old heading</text>')});
  const paper=page("#f7eed9");
  const clear={...part,html:canvas(foreground),css:"svg{display:block; background:transparent}"};
  const plan={visualDirection:{colors:{background:"#F7EED9"}},scenes:Array.from({length:9},(_,i)=>({...shot(2),shotId:"s"+i,phraseCaptions:true}))};
  const start=Array.from({length:4},()=>({...part,sharedStage:true,html:canvas('<rect fill="#f7eed9" width="100%" height="100%"/>'+foreground)}));

  it("recovers shots 6–9 from the first stage in shot 5 for full and single-frame playback without saving edits",()=>{
    const files=snapshot(filmSpec(plan),[...start,paper,clear,clear,clear,clear]);
    const scenes=timeline(files),resolved=playbackFiles(files,scenes);
    const shots=scenes.map(s=>({...s,...JSON.parse(resolved.get(scenePath(s.index)))}));
    for (let i=1;i<=5;i++) expect(resolved.get(scenePath(i))).toBe(files.get(scenePath(i)));
    for (const scene of shots.slice(5)) {
      expect(files.get(scenePath(scene.index))).not.toContain("cast-stage");
      expect(scene.html.match(/href="#cast-stage"/g)).toHaveLength(1);
      expect(scene.html).toContain('stroke="#aa8251"');
      expect(scene.html).toContain(foreground);
      expect(scene.html.indexOf('href="#cast-stage"')).toBeLessThan(scene.html.indexOf(foreground));
      expect(scene.html).not.toContain("old heading");
      expect(scene.tracks).toEqual(clear.tracks);
      const poster=sceneDocument([{...scene,start:0,ready:false}],1280,720,2,"top");
      expect(poster).toContain("--film-paper:#F7EED9");
      expect(poster).toContain("#cast-stage");
    }
    expect(playbackFiles(resolved,scenes)).toBe(resolved);
    expect(sceneDocument(shots,1280,720,18).match(/#cast-stage/g)).toHaveLength(5);
    expect(()=>checkProject({...session,promptDuration:18},resolved)).not.toThrow();
  });

  it("materializes the most recent stage for creation, targeted fills and revisions without borrowing from the future",()=>{
    const files=snapshot(plan,[...start,paper,clear,page("#123456"),clear]);
    const write=(index,scope)=>applyToolCalls({...session,promptDuration:18},{tool_calls:[{id:"one",function:{
      name:"write_scene",arguments:JSON.stringify({index,...clear})
    }}]},files,false,false,scope);
    expect(write(3,3).changes.get(scenePath(3))).not.toContain("cast-stage");
    expect(write(6,6).changes.get(scenePath(6))).toContain("#f7eed9");
    expect(write(7,7).changes.get(scenePath(7))).toContain("#123456");
    expect(write(9,[9]).changes.get(scenePath(9))).toContain("#123456");
    expect(write(9).changes.get(scenePath(9))).toContain("#123456");
    expect(JSON.parse(handoffContext(files,clear,3)).cast).toEqual([]);
    expect(JSON.parse(handoffContext(files,clear,6)).cast).toContainEqual({id:"cast-stage",viewBox:[0,0,1280,720]});
  });

  it("keeps the backdrop outside the subject budget and resolves each side of a splice in order",()=>{
    const symbols=Array.from({length:12},(_,i)=>'<symbol id="cast-icon'+i+'" viewBox="0 0 8 8"><circle r="1"/></symbol>').join("");
    const library={...part,html:canvas('<defs>'+symbols+'</defs>'+foreground)};
    const merged=mergeFinished({scene:shot(2),part:paper},{scene:shot(2),part:clear},1280);
    const files=snapshot({scenes:[shot(2),merged.scene,shot(2)]},[library,merged.part,clear]);
    const result=playbackFiles(files,timeline(files));
    expect(JSON.parse(result.get(scenePath(2))).pieces[1].html).toContain("#cast-stage");
    expect(reuseDrawings(files,canvas('<use href="#cast-icon11"/>'),true,{index:3})).toContain("#cast-stage");
    expect(result.get(scenePath(3))).toContain("#cast-stage");
  });

  it("does not paint over standalone art, incompatible canvases or user backgrounds",()=>{
    const files=snapshot(plan,[paper,clear,clear,clear,clear,clear]);
    const scenes=timeline(files);
    scenes[1].locked=true;
    scenes[2].imageLayout={layer:"background"};
    scenes[3].film="template";
    files.set(scenePath(5),JSON.stringify({...clear,css:"svg{background:white}"}));
    files.set(scenePath(6),JSON.stringify({...clear,html:clear.html.replace("<svg ",'<svg data-backdrop="local" ')}));
    expect(playbackFiles(files,scenes)).toBe(files);
    const square=clear.html.replace("1280 720","720 720");
    expect(reuseDrawings(files,square,true)).toBe(square);
    for (const bad of ['<text>title</text>','<path id="actor"/>','<use href="#other"/>','<path class="focus"/>']) {
      const invalid={...paper,html:paper.html.replace("</symbol>",bad+"</symbol>")};
      expect(reuseDrawings(snapshot(plan,[invalid]),clear.html,true)).toBe(clear.html);
    }
  });

  it("uses only validated paper colors and keeps the original fallback for legacy palettes",()=>{
    expect(filmPaper({guide:{paper:"#ebdca0"}})).toBe("#ebdca0");
    expect(filmPaper({visualDirection:{colors:{background:"#111827"}},guide:{paper:"#151923"}})).toBeUndefined();
    const doc=sceneDocument([{...shot(2),...clear,paper:"#fff;</style><script>unsafe()</script>",start:0}],1280,720,2);
    expect(doc).toContain("background:var(--film-paper,white)");
    expect(doc).not.toContain("--film-paper:");
    expect(doc).not.toContain("unsafe()");
  });
});

describe("Narrated templates",()=>{
  it.each(lessonFilms)("keeps the $id timeline editable in every supported ratio",item=>{
    for (const zh of [true,false]) for (const ratio of ["16:9","9:16","1:1","4:3"]) {
      const options={...remixDefaults(item,zh),ratio};
      expect(remixProblem(item,options)).toBeNull();
      expect(remixSeconds(item,zh,options.shots)).toBe(item.duration);
      const windows=chapterTimes(options.shots,options.duration);
      expect(new Set(windows.map(w=>w.duration)).size).toBeGreaterThan(1);
      const film=compileFilm(item,zh,options);
      expect(film.scenes.every(s=>s.transition==="cut")).toBe(true);
      const files=snapshot(film.plan,film.parts),plan=readPlan(files);
      Object.assign(plan.scenes[0],{voiceId:"take",voiceDuration:8.247});
      const duration=paceReusedTakes(plan);
      const next=new Map([...files,...timedTemplateFiles(files,plan)]);
      expect(timeline(next)[1].start).toBe(8.257);
      expect(()=>checkProject({...session,promptRatio:ratio,promptDuration:duration},next)).not.toThrow();
      expect(planSeconds(readPlan(files).scenes)).toBe(item.duration);
      expect(projectScore(next,duration).every(n=>n.start+n.duration<=duration+.001)).toBe(true);
    }
  });
});
