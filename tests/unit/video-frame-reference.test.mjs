import {describe,expect,it} from 'vitest';
import {frameClock,frameScene,frameWindow,sourcePosition} from '../../src/lib/video/frame-reference.js';
import {editIntent,fullFilmRequest} from '../../src/lib/video/edit-intent.js';
import {applyToolCalls,MANIFEST,nextUsage,publicUsage,scenePath,settledAnimationStep,timeline} from '../../src/lib/domain/studio/animation-project.js';
import {previewDocument,sceneDocument} from '../../src/lib/domain/studio/animation-templates.js';

const call=(name,args)=>({id:name,function:{name,arguments:JSON.stringify(args)}});
const scene=(title,duration)=>({title,description:'Reveal a date',narration:'A short line',duration,shotId:`id-${title}`});
const art={html:'<h1 id="date">618</h1>',css:'#date{color:navy}',tracks:[{target:'#date',start:0,duration:.5,from:{opacity:0},to:{opacity:1}}]};
const plan={scenes:[scene('A',2),{...scene('B',3),panels:[{},{}],transition:'slide'}],captions:'outline',music:'off'};
const second={pieces:[{...art,length:1,from:0,rate:1,original:1},{...art,length:2,from:1,rate:2,original:5,transition:'fade'}],score:[{sound:'tick',start:.5,duration:.1,gain:.3}]};
const files=new Map([[MANIFEST,JSON.stringify(plan)],[scenePath(1),JSON.stringify(art)],[scenePath(2),JSON.stringify(second)]]);
const shots=timeline(files);
const frameRef=sourcePosition(shots[1],second,3.25);
const project={kind:'html',promptDuration:5,visualOnly:true,frameRef};

describe('paused frame editing',()=>{
  it('owns the right side of a cut and the last frame, without rounding the stored time',()=>{
    expect(frameScene(shots,1.9999,5).index).toBe(1);
    expect(frameScene(shots,2,5).index).toBe(2);
    expect(frameScene(shots,5,5).index).toBe(2);
    for (const time of [-1,5.001,Infinity,NaN]) expect(frameScene(shots,time,5)).toBeNull();
    expect(frameClock(38.6)).toBe('00:38.60');
    expect(frameClock(60)).toBe('01:00.00');
  });
  it('uses the same absolute transition window, clip offset and playback rate',()=>{
    expect(sourcePosition(shots[1],second,2.1)).toMatchObject({index:2,pieceIndex:0,transition:'slide'});
    expect(sourcePosition(shots[1],second,3)).toMatchObject({pieceIndex:1,sourceTime:1,transition:'fade'});
    expect(frameRef).toMatchObject({time:3.25,index:2,localTime:1.25,pieceIndex:1,sourceTime:1.5,sourceDuration:5});
    expect(frameWindow(shots,2,'slide')).toEqual(shots);
    expect(frameWindow(shots,2)).toEqual([shots[1]]);
    expect(sourcePosition(shots[1],second,5).sourceTime).toBe(5);
  });
  it('does not interpret a protection request as permission to edit the film',()=>{
    expect(fullFilmRequest('只改这里，不要修改全片')).toBe(false);
    expect(fullFilmRequest('调整全片风格')).toBe(true);
    expect(fullFilmRequest('把这里改得跟全片风格一致')).toBe(false);
    expect(fullFilmRequest('保持全片时长，不动其他镜头')).toBe(false);
    expect(editIntent('把第 2 镜的唐字移到左边',shots)).toEqual({action:'visual',scope:[2]});
    expect(editIntent('第十三镜放大标题',Array.from({length:13},()=>({ready:true})))).toEqual({action:'visual',scope:[13]});
    expect(editIntent('把本镜移到第 1 镜',shots,[],2)).toMatchObject({action:'move',source:2,destination:1});
    expect(editIntent('修改第 3 镜',shots)).toEqual({action:'invalid'});
    expect(editIntent('把右边的唐字往左移动一点',shots,['id-B'])).toBeNull();
  });
  it('only replaces visual fields of the referenced piece and keeps timing, panel data and score',()=>{
    const changes={...art,html:'<h1 id="date">618 AD</h1>'};
    const result=applyToolCalls(project,{tool_calls:[call('write_scene',{...changes,index:2,score:[]})]},files,false,false,[2]);
    expect(result.status).toBe('completed');
    expect([...result.changes.keys()]).toEqual([scenePath(2)]);
    expect(JSON.parse(result.changes.get(scenePath(2)))).toEqual({...second,pieces:[second.pieces[0],{...second.pieces[1],...changes}]});
    expect(JSON.parse(files.get(scenePath(2)))).toEqual(second);
  });
  it('rejects cross-shot edits, new audio, duration changes and scripts even in a forged model reply',()=>{
    for (const step of [call('write_scene',{...art,index:1}),call('write_score',{index:2,score:[]}),call('set_duration',{duration:10}),call('confirm_script',plan)]) {
      const result=applyToolCalls({...project,autoSound:true},{tool_calls:[step]},files,false,false,[2]);
      expect(result.changes.size).toBe(0);
      expect(result.problem).toBeTruthy();
    }
  });
  it('keeps a standalone SVG soundtrack independent of a visual rewrite',()=>{
    const content='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle r="10"><animate attributeName="r" dur="2s" from="5" to="10"/></circle></svg>';
    const svgFiles=new Map([['animation.svg',content],['score.json','[]']]);
    const result=applyToolCalls({kind:'svg',promptDuration:5,frameRef:{index:1,time:0},visualOnly:true,autoSound:true},
      {tool_calls:[call('write_svg',{content:content.replace('r="10"','r="14"'),score:[{}]})]},svgFiles,false,false,1);
    expect([...result.changes.keys()]).toEqual(['animation.svg']);
    expect(previewDocument('svg',content,false,'',5,0)).not.toContain('setInterval(report');
  });
  it('projects only public metadata and carries the receipt but not the frame into a new edit',()=>{
    const usage={frameRef:{...frameRef,mode:'image'},credits:4,onlyScene:[2]};
    const step=settledAnimationStep({status:'candidate',usage,cost:3,message:{}},'running');
    expect(step.usage.credits).toBe(7);
    expect(publicUsage(step.usage).frameRef).toEqual({time:3.25,index:2,mode:'image',transition:'fade'});
    expect(nextUsage(step.usage,step.usage,5)).not.toHaveProperty('frameRef');
  });
  it('keeps a single SVG pan on the same absolute sampler as compound motion',()=>{
    const pan={index:6,start:34,duration:6,html:'<svg><g id="scroll6"><text x="1290">唐</text></g></svg>',css:'',
      tracks:[{target:'#scroll6',start:1.91,duration:2.33,from:{x:0},to:{x:-330},ease:'inOut'}]};
    const doc=sceneDocument([pan],1280,720,40);
    expect(doc).not.toMatch(/window\.gsap|node\.animate\(/);
    expect(doc).toContain('sample(sourceTime)');
    expect(previewDocument('html',doc,false,'',40,38.6)).toContain('window.mainTimeline.pause(38.6)');
  });
});
