import {describe,it,expect} from 'vitest';
import {createHash} from 'node:crypto';
import {imageMention,readMention,imageUses,replaceImages,restorePanels} from '../../src/lib/video/image-references.js';
import {sceneRequest} from '../../src/lib/video/animation-media.js';
import {reuseSceneImage,MANIFEST,scenePath,readPlan} from '../../src/lib/domain/studio/animation-project.js';
import {sceneDocument} from '../../src/lib/domain/studio/animation-templates.js';
import {transformLayer,nudgeLayer} from '../../src/lib/video/layer-geometry.js';
import {auditionPage,auditionState,verifyHeldTake,verifyHeldVoice} from '../../src/lib/domain/studio/audition-history.js';
import {mixHistory,mixReducer} from '../../src/lib/video/mix-history.js';

const layer={id:'icon',imageId:'a',type:'image',x:10,y:20,w:30,h:40,rotation:0};
const clips=[{imageId:'a',panels:[{imageId:'a',film:'song'},{imageId:'b',camera:{scale:3}}],layers:[layer]},
  {imageId:'a',locked:true},{imageId:'a',voiceId:'keep'}].map((s,i)=>({...s,ready:true,index:i+1}));

describe('canvas and project image references',()=>{
  it('maps gestures in real screen pixels on both axes and clamps keyboard movement',()=>{
    const rect={width:800,height:400},origin={x:0,y:0};
    expect(transformLayer(layer,'move',origin,{x:40,y:40},rect)).toMatchObject({x:15,y:30});
    expect(transformLayer(layer,'move',origin,{x:-1000,y:1000},rect)).toMatchObject({x:0,y:60});
    expect(transformLayer({...layer,rotation:90},'resize',origin,{x:0,y:40},rect)).toMatchObject({x:5,y:20,w:40,h:40});
    expect(transformLayer(layer,'rotate',{x:200,y:80},{x:280,y:160},rect).rotation).toBe(90);
    expect(nudgeLayer(layer,'ArrowLeft',true).x).toBe(5);
    expect(nudgeLayer({...layer,h:80},'ArrowDown',true,true).h).toBe(80);
    const shot={...clips[2],duration:3,html:'<div>hello</div>',css:'',tracks:[],start:0};
    expect(sceneDocument([shot],800,400,3)).not.toContain('layout-frame');
    expect(sceneDocument([shot],800,400,3,'off',{},true)).toContain('layout-frame');
  });
  it('edits selected panels and layers only, preserves locks, and undoes as one action',()=>{
    const rows=clips.map(s=>({imageId:s.imageId,layers:s.layers || [],voiceId:s.voiceId}));
    const chosen=imageUses(rows,clips).filter(u=>u.imageId==='a' && u.panel!==0);
    const next=replaceImages(rows,clips,chosen,'a','z');
    expect(next[0].layers[0]).toEqual({...layer,imageId:'z'});
    expect(next[0].panels).toEqual([{imageId:'a'},{imageId:'b'}]);
    expect(next[1]).toBe(rows[1]);expect(next[2]).toMatchObject({imageId:'z',voiceId:'keep'});
    const history=mixReducer(mixHistory({scenes:rows}),{key:'scenes',value:next,group:{}});
    expect(mixReducer(history,{type:'undo'}).present.scenes).toBe(rows);
    const panels=[{imageId:'a'},{imageId:'z'}];
    expect(restorePanels(clips[0],panels,'a')[1]).toEqual({imageId:'z',camera:{scale:3}});
    expect(restorePanels(clips[0],panels,'bad')).toBeNull();
    expect(restorePanels({...clips[0],locked:true},panels,'a')).toBeNull();
  });
  it('resolves bilingual references in the current document, not as asset IDs',()=>{
    const files=new Map([[MANIFEST,JSON.stringify({scenes:clips})],[scenePath(1),'{}'],[scenePath(3),'{}']]);
    const slot={type:'panel',number:2};
    expect(sceneRequest('@分镜3 @素材1.片段2 放大',clips)).toEqual({scene:3,imageFrom:1,imageSlot:slot,text:'放大'});
    expect(sceneRequest('@image1.layer2 move',clips,3)).toBeNull();
    expect(sceneRequest('@image1.other move',clips,3)).toBeNull();
    expect(readMention(imageMention(1,{type:'layer',number:1},false)).slot).toEqual({type:'layer',number:1});
    reuseSceneImage(files,3,1,slot);
    expect(readPlan(files).scenes[2]).toMatchObject({imageId:'b',voiceId:'keep'});
    expect(()=>reuseSceneImage(files,3,1,{type:'layer',number:2})).toThrow();
  });
});

describe('independent audition accounting',()=>{
  it('validates the held recording before debiting the agreed amount',async()=>{
    const bytes=Buffer.from('fixture');
    const receipt={objectKey:'u/animation/d-object.mp3',bytes:bytes.length,checksum:createHash('sha256').update(bytes).digest('hex')};
    const row={receipt,digest:'d',userId:'u'};
    expect(await verifyHeldTake(row,{stream:async()=>new Response(bytes).body})).toEqual(receipt);
    await expect(verifyHeldTake(row,{stream:async()=>new Response('corrupt').body})).rejects.toMatchObject({code:'ANIMATION_MEDIA_MISSING'});
    await expect(verifyHeldTake({...row,userId:'not-owner'},{})).rejects.toMatchObject({code:'ANIMATION_MEDIA_MISSING'});
    const voice={...receipt,id:'voice-id',objectKey:'u/animation/voice-id.mp3',userId:'u',contentType:'audio/mpeg'};
    expect(await verifyHeldVoice('u',voice,{stream:async()=>new Response(bytes).body})).toMatchObject({bytes:bytes.length});
    await expect(verifyHeldVoice('other',voice,{})).rejects.toMatchObject({code:'ANIMATION_MEDIA_MISSING'});
    await expect(verifyHeldVoice('u',voice,{stream:async()=>new Response('incomplete').body})).rejects.toMatchObject({code:'ANIMATION_MEDIA_MISSING'});
    expect(auditionState({status:'running',updatedAt:new Date(0)},180000)).toBe('uncertain');
  });
  it('offers a user-bound cursor, distinguishes missing takes, and hides internal receipts',async()=>{
    const rows=Array.from({length:16},(_,i)=>({id:`id${i}`,receipt:'private',status:'succeeded',createdAt:new Date(),updatedAt:new Date()}));
    const db={speechAudition:{findFirst:async()=>null,findMany:async()=>rows},asset:{findMany:async()=>[{id:'id1'}]}};
    const page=await auditionPage(db,'owner');
    expect(page.items).toHaveLength(15);expect(page.before).toBe('id14');
    expect(page.items[0].status).toBe('unavailable');expect(page.items[1].status).toBe('succeeded');
    expect(JSON.stringify(page)).not.toContain('private');
    await expect(auditionPage(db,'another',{before:'id14'})).rejects.toMatchObject({code:'INVALID_INPUT'});
  });
});

it('reports all affected shot addresses without returning private paths or identifiers',async()=>{
  const {mediaLocations,locateFailure}=await import('../../src/lib/video/media-locations.js');
  const images=mediaLocations({scenes:clips},{kind:'image',asset:'a'});
  expect(images).toContainEqual({lane:'image',index:1,panel:1});
  expect(images).toContainEqual({lane:'layer',index:1,layerId:'icon'});
  expect(images).toHaveLength(4);
  const voices=[{kind:'voice',asset:'private',shot:1,event:0},{kind:'voice',asset:'private',shot:2,event:1}];
  const issue=locateFailure(new Error('secret'),{},voices[0],voices);
  expect(issue.locations.map(u=>u.index)).toEqual([1,2]);
  expect(JSON.stringify(issue)).not.toMatch(/private|secret/);
});

it('carries local Fluent artwork and its permission notice without treating it as a private asset',async()=>{
  const {stickers,usedStickers}=await import('../../src/lib/video/stickers.js');
  const {referencedIds}=await import('../../src/lib/video/clip-sources.js');
  const {filmNotices}=await import('../../src/lib/domain/studio/film-notices.js');
  const {layerProblem}=await import('../../src/lib/video/scene-layers.js');
  const one={id:'art',type:'sticker',sticker:'camera',start:0,end:2,x:10,y:15,w:20,h:30,rotation:0,opacity:1,fit:'contain'};
  const scene={start:0,duration:2,html:'<div>Photo</div>',css:'',tracks:[],layers:[one,{...one,id:'twin'}]};
  expect(usedStickers([scene])).toHaveLength(1);
  expect(usedStickers([scene])[0]).toEqual(stickers.find(s=>s.id==='camera'));
  expect(referencedIds({scenes:[scene]})).toEqual([]);
  expect(layerProblem([{...one,sticker:'invalid'}],2)).toBe('ANIMATION_INVALID_FILE');
  const doc=sceneDocument([scene],800,400,2,'off',{'fluent:camera':'data:image/png;base64,AAAA'});
  expect(doc.match(/data:image\/png;base64,AAAA/g)).toHaveLength(1);
  expect(doc).toContain('Copyright (c) Microsoft Corporation');
  expect(await filmNotices(new Map(),{scenes:[scene]})).toContain('Microsoft Fluent Emoji');
});
