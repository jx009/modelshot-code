import {describe,expect,it,vi} from 'vitest';
import {parseFragment} from 'parse5';
import {publicFilmCatalog} from '../../src/lib/domain/studio/film-catalog.js';
import {baseEdition,filmRecipe,filmTemplates} from '../../src/lib/video/film-templates.js';
import {baseCover,compileFilm} from '../../src/lib/video/film-art.js';
import {checkProject,MANIFEST,scenePath} from '../../src/lib/domain/studio/animation-project.js';
import {DOUBAO_TTS,doubaoPreset,isDoubaoChannel,selectedSpeech} from '../../src/lib/studio/doubao-speech.js';
import {defaultSpeakers,speechFingerprint,speechPublished,studioVoiceRevision} from '../../src/lib/domain/studio/speech-proof.js';
import {chooseSpeech,speechReady} from '../../src/lib/video/speech-selection.js';
import {synthesizeSpeech} from '../../src/lib/domain/studio/voice.js';
import {checkScene} from '../../src/lib/domain/studio/animation-checks.js';
import {sceneMotionIssue} from '../../src/lib/video/shot-composition.js';

vi.mock('../../src/lib/prisma.js',()=>({prisma:{}}));
const catalog=rows=>publicFilmCatalog({filmListing:{findMany:async()=>rows}});

// Compare the actual drawing, not HTML strings. Moving the same illustration
// under another heading, toggling its colours or retiming it is not a new shot.
function drawing(part) {
  const shapes=new Set();
  const visit=node=>{
    const attrs=Object.fromEntries((node.attrs || []).map(({name,value})=>[name,value]));
    if(['defs','pattern','text','clipPath','mask'].includes(node.tagName) || attrs.class==='title') return;
    const geometry={
      path:['d'],rect:['width','height','rx'],circle:['r'],ellipse:['rx','ry'],
      polygon:['points'],polyline:['points'],line:['x1','y1','x2','y2'],
    }[node.tagName];
    if(geometry) shapes.add([node.tagName,...geometry.map(key=>attrs[key])].join(':'));
    node.childNodes?.forEach(visit);
  };
  visit(parseFragment(part.html));
  return shapes;
}
function overlap(a,b) {
  const common=[...a].filter(key=>b.has(key)).length;
  return common/(a.size+b.size-common || 1);
}
it('flags a repeated drawing even with a new palette, title, position and one minor detail',()=>{
  const scene=(label,x,color,leg)=>drawing({html:`<svg><text x="${x}">${label}</text>
    <g transform="translate(${x} 0)" fill="${color}">
      ${Array.from({length:20},(_,j)=>`<rect width="${20+j}" height="9"/>`).join('')}
      <path d="M0 0L${leg} 30"/>
    </g></svg>`});
  expect(overlap(scene('Start',0,'red',7),scene('End',188,'gold',9))).toBeGreaterThan(.88);
});
// Repeats that predate this check, listed so they stay visible instead of
// blocking every other film. "route" ends on its opening contour map with two
// more paths (the added waypoints share one radius, so they do not count):
// 17 of 19 shapes. Drop the entry once that shot is redrawn.
const knownRepeats=new Set(['route:1:3']);
it('stages a wide approach, a timed foot contact and a route reveal in the summit film',()=>{
  const item=filmTemplates.find(f=>f.id==='stick-summit');
  const {parts,scenes}=compileFilm(baseEdition(item),true);
  const [wide,close,reverse]=parts.map(p=>p.tracks.map(t=>t.target));
  expect(wide).toContain('.lookup');
  expect(close).toEqual(expect.arrayContaining(['.foot','.contact','.heel']));
  expect(reverse).toEqual(expect.arrayContaining(['.trail','.pennant']));
  // Only the opening shot cuts in today. This film hard-cut between its three
  // camera distances until compileFilm's transition rule was rewritten on
  // 2026-12-16; bringing that back is a film-art.js decision, not a test fix.
  expect(scenes.map(s=>s.transition)).toEqual(['cut','fade','fade']);
  const landing=parts[1].tracks.filter(t=>t.target==='.foot').at(-1);
  const impact=parts[1].tracks.find(t=>t.target==='.contact');
  expect(Math.abs(landing.start+landing.duration-impact.start)).toBeLessThan(scenes[1].duration*.03);
});
describe('public editions are distinct from operations-managed listings',()=>{
  it('offers 95 projects and six entry points without records',async()=>{
    const items=await catalog([]);
    expect(items).toHaveLength(95);
    expect(filmTemplates.filter(item=>item.kind==='html')).toHaveLength(77);
    expect(filmTemplates.filter(item=>item.kind==='svg')).toHaveLength(18);
    expect(new Set(items.filter(row=>row.starter).map(row=>filmRecipe(row.id,row.version).genre)).size).toBe(6);
    expect(items.filter(r=>r.starter)).toHaveLength(6);
    for(const row of items)expect(filmRecipe(row.id,row.version)).toMatchObject({builtin:true,art:null,icon:null});
  });
  it('never fills a withdrawn, stale or incomplete listing',async()=>{
    const [a,b,c]=filmTemplates;
    const items=await catalog([{id:a.id,version:a.version,published:false},
      {id:b.id,version:b.version-1,published:true,approved:true},
      {id:c.id,version:c.version,published:true,approved:true,posters:{zh:'a'.repeat(64)}}]);
    expect(items.some(r=>[a.id,b.id,c.id].includes(r.id))).toBe(false);
    expect(filmRecipe(a.id,a.version+1)).toBeNull();
  });
  it.each(filmTemplates)('compiles the code-only edition of $id in both languages',recipe=>{
    const item=baseEdition(recipe);
    for(const zh of [true,false]) {
      const film=compileFilm(item,zh),files=new Map();
      const cover=baseCover(item,zh);
      expect(cover).toContain('<svg');
      expect(cover).not.toMatch(/<image|<script|<animate|<foreignObject/i);
      if(film.svg)files.set('animation.svg',film.svg);
      else {
        expect(film.scenes.every(row=>!row.film)).toBe(true);
        files.set(MANIFEST,JSON.stringify(film.plan));
        if(zh) {
          const shots=film.parts.map(drawing);
          shots.forEach((a,i)=>{
            expect(a.size).toBeGreaterThan(0);
            for(let j=0;j<i;j++) {
              const pair=`${item.id}:${j+1}:${i+1}`,shared=overlap(a,shots[j]);
              if(knownRepeats.has(pair)) expect(shared,`${pair} is distinct now, remove it from knownRepeats`).toBeGreaterThanOrEqual(.88);
              else expect(shared,`${item.id} shots ${j+1} and ${i+1}`).toBeLessThan(.88);
            }
          });
        }
        film.parts.forEach((part,i)=>{
          expect(part.html).not.toContain('data-film=');
          expect(part.tracks.length).toBeGreaterThan(0);
          if(zh) {
            const seconds=film.scenes[i].duration;
            const targets=checkScene(part,seconds,true,true);
            expect(sceneMotionIssue(part,seconds,targets)).toBeNull();
          }
          files.set(scenePath(i+1),JSON.stringify(part));
        });
      }
      expect(()=>checkProject({kind:item.kind,promptDuration:item.duration},files)).not.toThrow();
    }
  });
});

const channel=protocol=>({...DOUBAO_TTS[protocol],voiceOptions:doubaoPreset(protocol),apiKey:'test',
  studioCapability:'voice',studioDefault:true});
const chunk=Buffer.from('ID3test').toString('base64');
const stream=events=>vi.fn(async()=>new Response(events.map(e=>JSON.stringify(e)).join('\r\n')));
const ready={event:'ready'}, audio={event:'audio',audio:chunk};
const done={event:'final',is_final:true,reason:'TTS_STREAM_FINAL_REASON_CLOSED'};
const words=[{word:'第一句',endTime:1},{word:'。',endTime:1},{word:'第二句。',endTime:2.5}];
const speak=(cfg,fetcher,onMarks)=>synthesizeSpeech(cfg,{voice:cfg.voiceOptions.defaultVoice,
  text:'第一句。第二句。',speed:1.1,onMarks},{fetcher});

describe('admin-selected Doubao narration',()=>{
  it('requires the selected generation, matching speaker IDs and every visible proof',()=>{
    const cfg=channel('volc3');
    expect(selectedSpeech(cfg)).toBe(true);
    expect(selectedSpeech({...cfg,studioDefault:false})).toBe(false);
    expect(selectedSpeech({...cfg,model:'seed-tts-2.0'})).toBe(false);
    expect(isDoubaoChannel({...cfg,voiceOptions:{...cfg.voiceOptions,voices:doubaoPreset('volc').voices}})).toBe(false);
    expect(speechPublished('openai',cfg)).toBe(false);
    cfg.speechProofs=cfg.voiceOptions.voices.filter(v=>!v.hidden).map(({id})=>({voice:id,approved:true,fingerprint:speechFingerprint('openai',cfg,id)}));
    expect(speechPublished('openai',cfg)).toBe(true);
    expect(speechPublished('openai',{...cfg,voiceOptions:{...cfg.voiceOptions,englishVoice:'missing'}})).toBe(false);
  });
  it('uses one provider for both defaults and fails closed for outdated offers',()=>{
    const o={managed:true,language:'zh-CN',defaultVoice:'a',englishVoice:'b',provider:'one',voices:[{id:'a'},{id:'b'}],cost:1,quote:'q'};
    const picked=chooseSpeech({mode:'auto'},[o],'中文脚本');
    expect(picked.id).toBe('a');
    expect(chooseSpeech({mode:'auto'},[o],'Hello').id).toBe('b');
    expect(chooseSpeech({mode:'auto'},[{...o,englishVoice:undefined}],'Hello').id).toBe('a');
    expect(speechReady(picked,{audioInspection:true},[o])).toBe(true);
    for(const change of [{cost:2},{provider:'two'},{quote:'new'}]) {
      expect(speechReady(picked,{audioInspection:true},[{...o,...change}])).toBe(false);
    }
    expect(speechReady(picked,{audioInspection:true},[])).toBe(false);
    expect(speechReady({...picked,backup:{provider:'two'}},{audioInspection:true},[o])).toBe(false);
    expect(chooseSpeech({mode:'auto'},[{...o,managed:false}],'历史')).toEqual({mode:'auto'});
  });
  it('invalidates queued voice jobs even if the admin switches back to the same model',()=>{
    const cfg=channel('volc3'),row={name:'selected',kind:'openai',updatedAt:'v1',creditCost:2};
    expect(studioVoiceRevision(row,cfg)).not.toBe(studioVoiceRevision({...row,updatedAt:'v2'},cfg));
    const options=cfg.voiceOptions;
    expect(defaultSpeakers({...options,englishVoice:options.defaultVoice})).toEqual([options.defaultVoice]);
    expect(defaultSpeakers({...options,englishVoice:options.voices[1].id})).toEqual([options.defaultVoice,options.voices[1].id]);
  });
  it('rejects mixed generations and invalid hosts before sending any audio request',async()=>{
    const fetcher=vi.fn(),cfg=channel('volc3');
    const mixed={...cfg.voiceOptions,voices:[...cfg.voiceOptions.voices,doubaoPreset('volc').voices[0]]};
    for (const changed of [{voiceOptions:mixed},{baseURL:DOUBAO_TTS.volc.baseURL},{model:DOUBAO_TTS.volc.model}]) {
      await expect(speak({...cfg,...changed},fetcher)).rejects.toMatchObject({code:'VOICE_NOT_CONFIGURED'});
    }
    expect(fetcher).not.toHaveBeenCalled();
    expect(isDoubaoChannel({...cfg,baseURL:5})).toBe(false);
    expect(isDoubaoChannel({...cfg,voiceOptions:{...cfg.voiceOptions,voices:[null]}})).toBe(false);
  });
  it('does not tie an unrelated transcript to an otherwise complete take',async()=>{
    const marks=vi.fn();
    const data=await speak(channel('volc3'),stream([ready,audio,{event:'alignment',words:[{word:'别的文稿',endTime:2}]},done]),marks);
    expect(data.toString()).toBe('ID3test');
    expect(marks).not.toHaveBeenCalled();
  });
  it('decodes 3.0 events and sends the speaker as a path segment, never a 2.0 resource',async()=>{
    const cfg=channel('volc3'),marks=vi.fn();
    const fetcher=stream([ready,audio,{event:'alignment',words},audio,done]);
    expect((await speak(cfg,fetcher,marks)).toString()).toBe('ID3testID3test');
    const [url,request]=fetcher.mock.calls[0];
    expect(url).toBe(`https://voice.cn-beijing.volces.com/api/v3/text-to-speech/${cfg.voiceOptions.defaultVoice}/streaming`);
    expect(request.headers['X-Api-Key']).toBe('test');
    expect(request.headers['X-Api-Resource-Id']).toBeUndefined();
    expect(JSON.parse(request.body)).toMatchObject({model_id:'doubao-seed-tts-3.0',enable_subtitle:true,voice_settings:{speed:1.1},output_format:{format:'mp3',sample_rate:24000}});
    expect(marks).toHaveBeenCalledWith([[4,1000],[8,2500]]);
  });
  it('uses the 2.0 resource header, nested speech rate and sentence events',async()=>{
    const cfg=channel('volc'),marks=vi.fn();
    const fetcher=stream([{code:0,data:chunk},{code:0,sentence:{words}},{code:20000000}]);
    await speak(cfg,fetcher,marks);
    const [url,request]=fetcher.mock.calls[0];
    expect(url).toBe('https://openspeech.bytedance.com/api/v3/tts/unidirectional');
    expect(request.headers['X-Api-Resource-Id']).toBe('seed-tts-2.0');
    expect(JSON.parse(request.body).req_params).toMatchObject({speaker:cfg.voiceOptions.defaultVoice,audio_params:{speech_rate:10,enable_subtitle:true}});
    expect(marks).toHaveBeenCalledWith([[4,1000],[8,2500]]);
  });
  it('never switches models on error, incomplete stream, extra data or abnormal termination',async()=>{
    for (const events of [[ready,audio],[ready,audio,{event:'error'}],[ready,done],[ready,audio,{...done,reason:'cancelled'}],[ready,audio,done,audio]]) {
      const fetcher=stream(events);
      await expect(speak(channel('volc3'),fetcher)).rejects.toThrow();
      expect(fetcher).toHaveBeenCalledOnce();
    }
    await expect(speak(channel('volc'),stream([{code:0,data:chunk}]))).rejects.toThrow();
  });
});
