// Independent acceptance environment only. Read named local artifacts, never
// make a model call or connect to production. No passing fixtures are bundled.
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {realpath,readFile,stat} from 'node:fs/promises';
import {dirname,relative,resolve,isAbsolute} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {reviewFrames,reviewBus} from './video-quality-signals.mjs';
import {verifyOutput} from '../../src/workers/animation-audio.mjs';

const run=promisify(execFile);
const manifest=process.argv[2];
if (!manifest) throw new Error('Supply a reviewed evidence.json file. See docs/video-studio-acceptance.md');
const base=dirname(await realpath(manifest));
const report=JSON.parse(await readFile(manifest,'utf8'));
const issues=[],seen=new Set(),movies=new Set(),ids=new Set();
const check=(condition,message)=>{if(!condition)issues.push(message);};
async function artifact(name) {
  if (typeof name!=='string' || !name || isAbsolute(name)) throw new Error('Expected a relative artifact path');
  const path=await realpath(resolve(base,name)),short=relative(base,path);
  if (!short || isAbsolute(short) || short.startsWith('..')) throw new Error('Artifact outside evidence folder');
  const info=await stat(path);
  if (!info.isFile() || !info.size) throw new Error('Empty artifact');
  return path;
}
async function hash(path) {
  const digest=createHash('sha256');
  for await (const bytes of createReadStream(path)) digest.update(bytes);
  return digest.digest('hex');
}
// A fingerprint detects a mismatched or accidentally edited download. It is
// not a signature: a reviewer must reconcile against actual operation records.
function digest(value) {
  const canonical=v=>Array.isArray(v)?v.map(canonical):v && typeof v==='object'?
    Object.fromEntries(Object.keys(v).sort().map(key=>[key,canonical(v[key])])):v;
  return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
}
async function receipt(name) {
  const file=await artifact(name);
  if ((await stat(file)).size>800000) throw new Error('Oversized receipt');
  const {fingerprint,...data}=JSON.parse(await readFile(file,'utf8'));
  if (data.schema!=='film-evidence-v1' || digest(data)!==fingerprint || data.status!=='completed' || data.pending || data.missingSpeech || data.reviewPending) throw new Error('Incomplete receipt');
  if (!data.reconciled || data.ledgerNet!==data.netCharges || new Set(data.charges.map(c=>c.step)).size!==data.charges.length ||
      data.charges.reduce((sum,c)=>sum+c.charged-c.refunded,0)!==data.netCharges) throw new Error('Unreconciled ledger');
  return data;
}
async function inspectSignals(path,streams,doc,key,soundExpected) {
  if (!Number.isInteger(doc.seconds) || doc.seconds<1 || doc.seconds>120 || Math.max(doc.width,doc.height)>1280) throw new Error('Out-of-policy render');
  const audible=doc.audioKinds.length>0;
  check(audible===soundExpected,`${key}: intended audio does not match timeline`);
  verifyOutput({streams},{width:doc.width,height:doc.height,duration:doc.seconds,tracks:audible?[{kind:'bus'}]:[]},24);
  const decode=async args=>{
    const {stdout}=await run('ffmpeg',['-nostdin','-v','error','-xerror','-threads','1','-filter_threads','1','-protocol_whitelist','file',
      '-format_whitelist','mov','-i',path,'-t',String(doc.seconds),...args,'pipe:1'],{encoding:'buffer',timeout:90000,windowsHide:true,maxBuffer:8*1024*1024});
    return stdout;
  };
  const pixels=await decode(['-map','0:v:0','-an','-vf','scale=64:36:flags=area,format=gray','-fps_mode','passthrough','-threads','1','-f','rawvideo']);
  const {black,still,seam,typical}=reviewFrames(pixels,doc);
  check(!black.length,`${key}: black frame(s) at ${black.slice(0,8).map(t=>t.toFixed(3)).join(', ')}s`);
  if (still.length) console.warn(`${key}: review low motion after transition in shots ${still.join(', ')}`);
  if (seam!=null && seam>Math.max(1.5,typical*3)) console.warn(`${key}: review loop seam, luma difference ${seam.toFixed(2)} vs ${typical.toFixed(2)} in motion`);
  if (audible) {
    const bus=reviewBus(await decode(['-map','0:a:0','-vn','-ac','1','-ar','8000','-f','s16le']),doc.seconds);
    check(bus.peak>80 && bus.activeSeconds>=.02,`${key}: decoded bus is effectively silent`);
  }
}
async function compareCase(id,changes) {
  const before=await receipt(changes.before),after=await receipt(changes.after);
  check(before.session===after.session && before.version===after.sourceVersion && after.version>before.version,`${id}: invalid lineage`);
  check(before.shots.length>=7 && before.shots.length===after.shots.length,`${id}: shot count differs`);
  const changed=[];
  for (const [i,row] of before.shots.entries()) {
    const next=after.shots[i];
    check(row.identity===next.identity && row.score===next.score && row.script===next.script,`${id}: shot ${i+1} changed protected content`);
    if (id==='V05') {
      if (row.visual!==next.visual) changed.push(i+1);
      check(row.captions===next.captions && row.speech===next.speech && row.start===next.start && row.seconds===next.seconds,`${id}: timing, captions or speech changed`);
    } else {
      if (row.speech!==next.speech) changed.push(i+1);
      check(row.visual===next.visual,`${id}: shot ${i+1} redrawn`);
    }
  }
  if (id==='V05') {
    check(after.operation==='shot' && changed.join(',')==='7' && before.mix===after.mix,`${id}: expected only shot 7 visuals to change`);
    check(!after.operations.some(o=>o.stage==='voice'),`${id}: unexpected synthesis`);
  } else {
    const targets=changes.shots;
    check(after.operation==='revoice' && Array.isArray(targets) && targets.length>0 && changed.join(',')===targets.join(','),`${id}: replaced the wrong voices`);
    check(!after.operations.some(o=>['visual','script','review'].includes(o.stage)),`${id}: unexpected director call`);
    const saved=after.operations.filter(o=>o.stage==='voice' && o.saved && ['succeeded','needs_timing'].includes(o.status));
    const reused=after.operations.filter(o=>o.stage==='reuse');
    const declared=changes.reused || [];
    check(Array.isArray(declared) && declared.length===reused.length && new Set(declared).size===declared.length && reused.every(o=>o.originalSettled===true && o.saved && o.status==='succeeded' && o.credits===0 && o.step==null && declared.includes(o.shot)),`${id}: unverified sample reuse`);
    const actual=[...saved,...reused].map(o=>o.shot).sort((a,b)=>a-b);
    check(actual.join(',')===changed.join(','),`${id}: mismatch between newly recorded, reused and replaced takes`);
    check(saved.every(o=>after.charges.some(c=>c.step===o.step && c.charged===o.credits)),`${id}: missing take settlement`);
  }
}
for (let i=1;i<=12;i++) {
  const name=`V${String(i).padStart(2,'0')}`,entry=report.cases?.[name];
  check(entry?.passed===true && !!entry?.reviewer && !!entry?.run && !!entry?.version,`${name}: missing reviewer, run, version or verdict`);
  check(Array.isArray(entry?.evidence) && entry.evidence.length>0,`${name}: evidence required`);
  for (const file of entry?.evidence || []) {
    try {await artifact(file);} catch {issues.push(`${name}: missing or invalid artifact`);}
  }
}
const topics=['history','science','product','svg'];
const dimensions=['content','layout','motion','sound','editing'];
for (const topic of topics) {
  const samples=report.samples?.filter(s=>s.topic===topic) || [];
  check(samples.length>=3,`${topic}: need at least three independent generations`);
  if (topic==='history') check(['review','auto'].every(mode=>samples.some(s=>s.mode===mode)), 'history: both review and auto required');
  for (const dim of dimensions) {
    const scores=samples.map(s=>s.scores?.[dim]);
    check(scores.every(score=>Number.isInteger(score) && score>=3 && score<=5) && scores.reduce((n,v)=>n+v,0)>=4*scores.length,`${topic}: ${dim} below threshold`);
  }
  for (const [i,sample] of samples.entries()) {
    const key=`${topic} #${i+1}`;
    check(sample.session && !ids.has(sample.session) && sample.run && !seen.has(sample.run),`${key}: duplicate or missing session/run`);
    ids.add(sample.session);seen.add(sample.run);
    check(sample.origin==='prompt' && sample.manualEdits===0 && sample.reviewer && sample.version===1,`${key}: not an independently reviewed first attempt`);
    if (topic==='history') {
      check(sample.prompt==='给我一个讲解中国历史朝代更替的视频。' && sample.defaultVoice===true,`${key}: history prompt or automatic speaker changed`);
      check(sample.narrationChecked===true && sample.spoken===sample.lines && sample.lines>0 && sample.chronologyChecked===true,`${key}: verify narration and chronology`);
    }
    if (topic==='svg') check(sample.loopChecked===true,`${key}: check loop seam`);
    check(sample.headChecked===true && sample.transitionChecked===true && sample.tailChecked===true,`${key}: review opening, transition and ending`);
    try {
      const path=await artifact(sample.mp4);
      const size=(await stat(path)).size;
      if (size>128000000) throw new Error('Unexpected MP4 size');
      const movieHash=await hash(path);
      check(!movies.has(movieHash),`${key}: duplicate media bytes`);movies.add(movieHash);
      const {stdout}=await run('ffprobe',['-v','error','-protocol_whitelist','file','-format_whitelist','mov','-show_entries','stream=codec_type,codec_name,duration,width,height,nb_frames,avg_frame_rate','-of','json',path],{timeout:20000,windowsHide:true,maxBuffer:65536});
      const streams=JSON.parse(stdout).streams;
      const film=streams.find(s=>s.codec_type==='video'),audio=streams.find(s=>s.codec_type==='audio');
      check(film && film.width===sample.width && film.height===sample.height && Math.abs(Number(film.duration)-sample.seconds)<.12,`${key}: duration or dimensions differ from snapshot`);
      if (sample.soundExpected || topic==='history' || topic==='science') check(audio && Number(audio.duration)>=sample.seconds-.12,`${key}: incomplete audio stream`);
      const doc=await receipt(sample.ledger);
      check(doc.run===sample.run && doc.session===sample.session && doc.version===1 && doc.operation==='generation',`${key}: not a real first-generation receipt`);
      check(doc.width===sample.width && doc.height===sample.height && doc.seconds===sample.seconds && doc.exports.some(e=>e.sha256===movieHash && e.bytes===size),`${key}: MP4 not bound to this version`);
      check(doc.mode===(topic==='svg'?'svg':'scenes') && doc.operations.some(o=>o.stage==='visual' && o.saved),`${key}: missing visual generation`);
      check(doc.creation && !doc.creation.scriptEdited && !doc.creation.imported && !doc.creation.reference && !doc.creation.material,`${key}: outside input or manual changes`);
      if (topic==='history') {
        check(doc.briefHash===digest(sample.prompt) && doc.creation.defaultVoice && !doc.creation.artDirection && doc.creation.autoApprove===(sample.mode==='auto'),`${key}: original request or consent differs`);
        check(doc.shots.length===sample.lines && doc.shots.every(s=>s.ready && s.line && s.spoken) && doc.captions!=='off' && doc.audioKinds.includes('voice') && doc.audioKinds.some(k=>['score','music'].includes(k)),`${key}: incomplete history project`);
        check(doc.seconds>=50 && doc.seconds<=75,`${key}: review substantial deviation from the one-minute target`);
      }
      await inspectSignals(path,streams,doc,key,sample.soundExpected);
      await artifact(sample.recording);
      console.log(`${key} sha256=${movieHash}`);
    } catch {issues.push(`${key}: cannot verify streams, decoded frames/audio, recording or redacted ledger`);}
  }
}
try {await compareCase('V05',report.cases.V05);} catch {issues.push('V05: missing or invalid before/after receipts');}
try {
  const changes=report.cases.V06.changes;
  if (!Array.isArray(changes) || !changes.some(c=>c.shots?.length===1)) throw new Error('Single replacement missing');
  let full=false;
  for (const change of changes) {
    await compareCase('V06',change);
    const after=await receipt(change.after);
    if (change.shots.length===after.shots.filter(s=>s.line).length && change.shots.length>1) full=true;
  }
  check(full,'V06: no full voice replacement');
} catch {issues.push('V06: missing or invalid voice change receipts');}
const users=report.newUsers || [];
check(new Set(users.map(u=>u.id).filter(Boolean)).size>=5 && new Set(users.filter(u=>[u.remix,u.shotSeven,u.voice,u.export,u.recovery].every(value=>value===true)).map(u=>u.id).filter(Boolean)).size>=4,'First-use exercise not met');
for (const w of [390,1024,1280,1440]) for (const lang of ['zh','en']) for (const theme of ['light','dark']) {
  const item=report.views?.find(v=>v.width===w && v.locale===lang && v.theme===theme);
  try {await artifact(item.image);await artifact(item.video);await artifact(item.studio);check(item.checked===true,`Review ${w}/${lang}/${theme}`);}
  catch {issues.push(`Missing views: ${w}/${lang}/${theme}`);}
}
for (const key of ['slowNetwork','keyboard','touch','ime','billing','privacy','versionIntegrity']) check(report.checks?.[key]===true,`${key}: unconfirmed`);
if (issues.length) {for (const issue of issues) console.error(issue);process.exitCode=1;}
else console.log('Evidence inventory complete. This is not automatic quality certification.');
