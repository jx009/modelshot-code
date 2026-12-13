// CI only. Exercise the actual renderer filter tree and MP4 verifier with
// synthetic signals, no model, network, private media or Chromium required.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mixGraph,verifyOutput,verifyNarration} from '../../src/workers/animation-audio.mjs';

const work=mkdtempSync(join(tmpdir(),'studio-mix-ci-'));
const clip=join(work,'film.mp4'),reference=join(work,'reference.raw');
const run=(binary,args)=>execFileSync(binary,['-v','error',...args],{timeout:20000,maxBuffer:1024*1024});
const pcm=b=>new Int16Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength));
const format=['-ac','1','-ar','8000','-f','s16le'];
// A loop at 440 Hz surrounded by unrelated 900 Hz handles. The renderer
// must not play either handle, including after the third repetition.
const music={kind:'music',start:0,length:3,loop:true,volume:.4,offset:.6,region:{from:.5,to:1.25},ducking:[[.8,1.8]]};
const voice={kind:'voice',start:.8,length:1,loop:false,volume:.8,fadeIn:.01,fadeOut:.01};
const tracks=[music,voice];
const {filter,check}=mixGraph(tracks,3);
function tone(samples,start,freq) {
  let re=0,im=0;
  for (let i=0;i<800;i++) {
    const a=2*Math.PI*i*freq/8000,s=samples[Math.round(start*8000)+i];
    re+=s*Math.cos(a);im+=s*Math.sin(a);
  }
  return Math.hypot(re,im)/800;
}
try {
  assert.equal(check,true);
  run('ffmpeg',['-nostdin','-f','lavfi','-i','color=c=gray:s=96x64:r=24:d=3',
    '-f','lavfi','-i',"aevalsrc='0.12*sin(2*PI*t*if(between(t,0.5,1.25),440,900))':s=48000:d=2",
    '-f','lavfi','-i','sine=frequency=713:sample_rate=44100:duration=1',
    '-filter_complex_threads','1','-filter_complex',filter,'-map','0:v','-map','[mix]',
    '-c:a','aac','-c:v','libx264','-threads','1','-t','3',clip,'-map','[reference]','-t','3',...format,reference]);
  const info=JSON.parse(run('ffprobe',['-show_streams','-of','json',clip]));
  verifyOutput(info,{tracks,width:96,height:64,duration:3},24);
  const samples=pcm(run('ffmpeg',['-nostdin','-i',clip,'-map','0:a',...format,'pipe:1']));
  const dry=pcm(readFileSync(reference));
  assert.equal(verifyNarration(dry,samples,tracks),1);
  for (const at of [.1,.69,1.45,2.23,2.87]) {
    assert.ok(tone(samples,at,440)>80,`lost loop at ${at}`);
    assert.ok(tone(samples,at,440)>tone(samples,at,900)*5,`played outside loop at ${at}`);
  }
  assert.ok(tone(samples,1.2,440)<tone(samples,.1,440)*.65,'ducking missing');
  const damaged=samples.slice();damaged.fill(0,8000,12000);
  assert.throws(()=>verifyNarration(dry,damaged,tracks),{code:'ANIMATION_MIX_MISMATCH'});
} finally {rmSync(work,{recursive:true,force:true});}
