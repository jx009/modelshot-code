import {describe,it,expect} from 'vitest';
import {filmTemplates,recipeDraft} from '../../src/lib/video/film-templates.js';
import {remixDefaults,remixProblem,voiceSuggestion,changeChart,chartSummary} from '../../src/lib/video/film-remix.js';
import {compileFilm,filmPreview} from '../../src/lib/video/film-art.js';
import {checkProject,MANIFEST,scenePath,projectScore,timeline} from '../../src/lib/domain/studio/animation-project.js';
import {mixPlan} from '../../src/lib/video/audio-plan.js';
import {spokenCaptions,correctedScript,alignCorrection,canCorrect} from '../../src/lib/video/voice-correction.js';
import {mixGraph,verifyNarration} from '../../src/workers/animation-audio.mjs';

const find=id=>filmTemplates.find(t=>t.id===id);
describe('V02 • customizable, bounded public recipes',()=>{
  it.each(filmTemplates)('compiles the exact edited preview and project for $id',item=>{
    for (const zh of [true,false]) {
      const options={...remixDefaults(item,zh),ratio:'9:16',duration:item.kind==='svg'?5:17};
      if (options.shots) options.shots[0]={title:'<em>A&B</em>',narration:'私有改稿，不进入公共模板。'};
      expect(remixProblem(item,options)).toBeNull();
      const copy=compileFilm(item,zh,options),preview=filmPreview(item,zh,{},options);
      expect([preview.width,preview.height,preview.duration]).toEqual([720,1280,options.duration]);
      const files=new Map();
      if (copy.svg) {
        files.set('animation.svg',copy.svg);files.set('score.json',JSON.stringify(copy.cues));
      } else {
        expect(copy.plan.captions).toBe(preview.captions);
        expect(copy.parts[0].html).toContain('&lt;em&gt;A&amp;B&lt;/em&gt;');
        expect(copy.plan.scenes[0].narration).toBe(options.shots[0].narration);
        files.set(MANIFEST,JSON.stringify(copy.plan));
        copy.parts.forEach((part,i)=>files.set(scenePath(i+1),JSON.stringify(part)));
      }
      expect(()=>checkProject({kind:item.kind,promptDuration:options.duration},files)).not.toThrow();
      const tracks=mixPlan(copy.plan || {},timeline(files),projectScore(files,options.duration),options.duration);
      expect(tracks).toEqual(preview.tracks);
      expect(filmPreview(item,zh,{},{...options,score:false}).tracks).toEqual([]);
      expect(recipeDraft(item,zh,true).direction.length).toBeLessThanOrEqual(360);
      expect(JSON.stringify(item)).not.toContain('私有改稿');
    }
  });
  it('does not treat a style as an instruction to transplant sample content',()=>{
    const appearance=recipeDraft(find('song'),true,true);
    expect(Object.keys(appearance).sort()).toEqual(['direction','style']);
    expect(appearance.direction).not.toMatch(/1050|Liao|Western Xia|北宋|西夏|coin/i);
  });
  it('recomputes chart geometry, ties and script, and preserves manual text',()=>{
    const item=find('pulse'),original=remixDefaults(item,true);
    const data={unit:'套',source:'A < B & C',values:[0,5,10,0,2,5,10,6,8,0,4,1]};
    const draft=changeChart({...original,manual:['title-0']},data,true);
    expect(chartSummary(data.values)).toMatchObject({ties:2,high:10,low:0,spread:10});
    expect(draft.shots[0].title).toBe(original.shots[0].title);
    expect(draft.shots[1].narration).toContain('2 组并列最高');
    const {parts}=compileFilm(item,true,draft);
    expect(parts[0].html).toContain('height="150"');
    expect(parts[0].html).toContain('A &lt; B &amp; C');
    expect(remixProblem(item,{...draft,chart:{...data,values:[0]}})).toBe('chart');
    expect(remixProblem(find('waves'),draft)).toBe('chart');
  });
  it('allows two-minute SVG template previews without exceeding the renderer limit',()=>{
    const item=find('orbit'),options={...remixDefaults(item,false),duration:120};
    expect(remixProblem(item,options)).toBeNull();
    expect(filmPreview(item,false,{},options).duration).toBe(120);
    expect(remixProblem(item,{...options,duration:121})).toBe('duration');
  });
  it('copies an available voice preference without granting permission to spend',()=>{
    const offers=[{provider:'studio',cost:10,voices:[{id:'a',sample:'/approved/1',label:'A'}]}];
    const choice={provider:'studio',id:'a',sample:'/approved/1',backup:{provider:'b'},cost:100};
    expect(voiceSuggestion(offers,choice)).toEqual({provider:'studio',id:'a',sample:'/approved/1',label:'A'});
    expect(voiceSuggestion(offers,{...choice,sample:'/approved/2'})).toBeNull();
    expect(voiceSuggestion([],choice)).toBeNull();
  });
});

describe('V05 / V06 • intentional spoken corrections',()=>{
  const original={shotId:'s',duration:8,narration:'旧稿',voiceId:'old',voiceOffset:0};
  const cues=[{text:'第一句。',start:0,end:2,style:{size:38}},{text:'第二句。',start:3,end:7}];
  const correction={shotId:'s',text:spokenCaptions(cues),cues,style:null};
  it('binds wording and scope and refuses locked or unrelated edits',()=>{
    expect(spokenCaptions([{text:'Two'},{text:'words.'}])).toBe('Two words.');
    for (const c of [{shotId:'other'},{text:'different'}]) expect(correctedScript(original,{...correction,...c})).toBeNull();
    expect(correctedScript({...original,captionsLocked:true},correction)).toBeNull();
    const base={volume:.8,scenes:[original]},current={volume:.8,scenes:[{...original,subtitles:cues}]};
    expect(canCorrect(base,current,0)).toBe(true);
    expect(canCorrect(base,{...current,volume:.5},0)).toBe(false);
  });
  it('aligns the original breaks and styles to the new take without mutating the old one',()=>{
    const corrected=correctedScript(original,correction);
    Object.assign(corrected,{voiceDuration:6,voiceTiming:{marks:[[4,.25],[8,1]]}});
    alignCorrection(corrected);
    expect(corrected.subtitles[0]).toMatchObject({end:1.5,style:{size:38}});
    expect(corrected.subtitles[1]).toMatchObject({start:1.5,end:6});
    expect(original.narration).toBe('旧稿');expect(cues[0].end).toBe(2);
  });
});

describe('V10 • actual post-encode narration verification',()=>{
  const track={start:0,length:1,kind:'voice',volume:.8,loop:false};
  it('checks the timed input, not the music or the raw recording',()=>{
    const graph=mixGraph([{...track,tempo:1.2,offset:.5},{...track,kind:'score'}],1);
    expect(graph.filter).toContain('asplit=2[a0][dry0]');expect(graph.filter).not.toContain('dry1');
    expect(graph.filter).toContain('[a0][a1]amix=inputs=2');
    expect(mixGraph([{...track,kind:'music'}],1).check).toBe(false);
  });
  it('rejects music alone, silence and a missing late take',()=>{
    const expected=Int16Array.from({length:16000},(_,i)=>6000*Math.sin(.31*i));
    const music=Int16Array.from(expected,(_,i)=>2000*Math.cos(.17*i));
    const actual=Int16Array.from(expected,(v,i)=>v*.7+music[i]);
    const shots=[track,{...track,start:1}];
    expect(verifyNarration(expected,actual,shots)).toBe(2);
    expect(()=>verifyNarration(expected,music,shots)).toThrow();
    expect(()=>verifyNarration(expected,new Int16Array(16000),shots)).toThrow();
    actual.fill(0,8000);expect(()=>verifyNarration(expected,actual,shots)).toThrow();
  });
});

it('limits poster access to approved versioned stills, not private review metadata',async()=>{
  const {filmCatalog}=await import('../../src/lib/domain/studio/film-catalog.js');
  const {posterUrl}=await import('../../src/lib/video/film-templates.js');
  const item=find('song');
  const row={id:item.id,version:item.version,approved:true,published:true,source:'private notes'};
  const db={filmListing:{findMany:async()=>[row]}};
  expect(await filmCatalog(db)).toHaveLength(0);
  row.posters={time:0,zh:'a'.repeat(64),en:'b'.repeat(64)};
  const [published]=await filmCatalog(db);
  expect(published).not.toHaveProperty('source');
  expect(posterUrl(published,false)).toContain('lang=en');
  row.version--;
  expect(await filmCatalog(db)).toHaveLength(0);
});

it('exports only structural fingerprints and actual charge totals',async()=>{
  const {evidenceForRun}=await import('../../src/lib/domain/studio/film-evidence.js');
  const recipe=find('pulse'),copy=compileFilm(recipe,true),run={id:'r',sessionId:'s',version:1,status:'completed',
    session:{kind:'html',promptDuration:copy.duration,promptRatio:recipe.ratio,messages:[{text:'private brief'}]},
    tokenUsage:{template:'pulse',shareHash:'not public',pendingSettlement:{cost:7}},
    charges:[{idempotencyKey:'r:1',creditsCharged:3,refundedAt:new Date()},{idempotencyKey:'r:2',creditsCharged:8}],operations:[]};
  const files=new Map([[MANIFEST,JSON.stringify(copy.plan)]]);
  copy.parts.forEach((p,i)=>files.set(scenePath(i+1),JSON.stringify(p)));
  const result=evidenceForRun(run,files);
  expect(result).toMatchObject({netCharges:8,pending:7,operation:'template'});
  expect(JSON.stringify(result)).not.toContain('private brief');expect(JSON.stringify(result)).not.toContain('not public');
  expect(JSON.stringify(result)).not.toContain(copy.plan.scenes[0].narration);
  expect(result.shots).toHaveLength(3);
});

it('accepts the shortest scored recipes and gives all-zero data a neutral identity',()=>{
  for (const item of filmTemplates) {
    const options={...remixDefaults(item,true),duration:item.kind==='svg'?2:6};
    const copy=compileFilm(item,true,options);
    expect(copy.cues.reduce((sum,c)=>sum+c.duration,0)).toBeLessThanOrEqual(options.duration*4+.001);
  }
  const item=find('pulse'),base=remixDefaults(item,true);
  const chart={unit:'件',source:'库存',values:Array(12).fill(0)};
  const copy=compileFilm(item,true,changeChart(base,chart,true));
  expect(copy.prompt).not.toMatch(/用电|晚高峰|错峰|示例数据/);
  expect(copy.plan.scenes[1].narration).toContain('12 组并列最高');
  expect(copy.parts[0].html).not.toMatch(/NaN|Infinity/);
  expect(changeChart({...base,title:'我的项目',manual:['project']},chart,true).title).toBe('我的项目');
});

describe('authored artwork controls',()=>{
  it('keeps visual parameters and edited narration bound to the same template',async()=>{
    const {changeVariables,variableDefaults,validVariables}=await import('../../src/lib/video/film-variables.js');
    for(const [id,changes] of [
      ['song',{year:'1908',event:'A < B & C',names:['甲','乙','丙']}],
      ['fraction',{take:8,parts:12}],['waves',{product:'Studio & Co',benefit:'Focus',color:'#123456'}],
      ['rain',{lines:['A','B','C'],hero:'#654321',weather:'snow'}],
      ['orbit',{satellite:'probe',tilt:50,radius:150,turns:4}],
    ]) {
      const item=find(id),variant={...variableDefaults(id,true),...changes};
      expect(validVariables(id,variant)).toBe(true);
      const draft=changeVariables(remixDefaults(item,true),variant,true);
      expect(remixProblem(item,draft)).toBeNull();
      const film=compileFilm(item,true,draft),files=new Map();
      if(film.svg) {
        expect(film.svg).toContain('A354 150');expect(film.svg).toContain('rotate(50)');
        files.set('animation.svg',film.svg);
      } else {
        files.set(MANIFEST,JSON.stringify(film.plan));
        film.parts.forEach((p,i)=>files.set(scenePath(i+1),JSON.stringify(p)));
        if(id==='song') {
          expect(JSON.stringify(film)).not.toMatch(/1050|北宋|西夏/);
          expect(film.parts[1].html).toContain('A &lt; B &amp; C');
        }
        if(id==='fraction') expect(film.parts[2].html).toContain('2 / 3');
        if(id==='rain') expect(film.parts[0].html).toContain('#654321');
        if(id==='waves') expect(film.parts[0].html).toContain('Studio &amp; Co');
      }
      expect(()=>checkProject({kind:item.kind,promptDuration:draft.duration},files)).not.toThrow();
    }
    expect(validVariables('fraction',{type:'fraction',take:8,parts:8})).toBe(false);
    expect(validVariables('waves',{...variableDefaults('waves',true),color:'url(bad)'})).toBe(false);
    expect(validVariables('rain',variableDefaults('song',true))).toBe(false);
    const base=remixDefaults(find('fraction'),true);
    expect(changeVariables({...base,manual:['narration-2']},{type:'fraction',take:2,parts:8},true).shots[2].narration).toEqual(base.shots[2].narration);
  });
});

it('rejects lost speech at either end or inside a long take despite a surviving majority',()=>{
  const reference=Int16Array.from({length:40000},(_,i)=>6000*Math.sin(.32*i));
  for (const [from,to] of [[0,1600],[38000,40000],[11000,15000]]) {
    const actual=reference.slice();actual.fill(0,from,to);
    expect(()=>verifyNarration(reference,actual,[{kind:'voice',start:0,length:5}])).toThrow();
  }
});

it('checks the exact published poster digest and byte envelope before sending it to the gallery',async()=>{
  const {createHash}=await import('node:crypto');
  const {readPoster}=await import('../../src/lib/domain/studio/film-posters.js');
  const recipe=filmTemplates[0],jpeg=Buffer.from([255,216,11,255,217]);
  const hash=createHash('sha256').update(jpeg).digest('hex');
  const store=bytes=>({stream:async()=>new Response(bytes).body});
  expect(await readPoster(recipe,'zh',hash,store(jpeg))).toEqual(jpeg);
  for (const bad of [Buffer.from([255,216,12,255,217]),Buffer.alloc(750001)]) {
    await expect(readPoster(recipe,'en',hash,store(bad))).rejects.toMatchObject({code:'ANIMATION_TEMPLATE_REMOVED'});
  }
});
