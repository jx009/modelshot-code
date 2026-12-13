import {digestJson} from '../generation/contracts.js';
import {readPlan,timeline,scenePath,projectScore,projectMode} from './animation-project.js';
import {canvasSize} from './animation-templates.js';
import {narrationMissing,speechSlices,speechWarnings} from '../../video/clip-sources.js';
import {shotCaptions,captionMode} from '../../video/animation-director.js';
import {mixPlan} from '../../video/audio-plan.js';

// Export a comparison receipt, not a second editable project. Hash any user
// text, media selectors and HTML on the server. The whitelist below excludes
// provider credentials, prompts, source files, owner identities and share keys.
export function evidenceForRun(run,files,settled=[]) {
  const usage=run.tokenUsage || {},session=run.session;
  const duration=usage.duration || session.promptDuration,ratio=usage.ratio || session.promptRatio;
  const [width,height]=canvasSize(ratio),plan=readPlan(files),scenes=timeline(files);
  const mode=projectMode(session,files);
  const score=projectScore(files,duration),mix=mixPlan(plan || {},scenes,score,duration);
  const fingerprint=data=>digestJson([run.sessionId,data]);
  const shots=scenes.map(s=>{
    const part=s.ready?JSON.parse(files.get(scenePath(s.index))):{};
    return {index:s.index,identity:fingerprint(s.shotId),start:s.start,seconds:s.duration,ready:s.ready,
      spoken:!!s.voiceId,line:!!s.narration?.trim(),
      visual:fingerprint([part.html,part.css,part.vector,part.tracks,part.pieces,s.imageId,s.imageLayout,s.film,s.panels,s.layers,s.camera,s.transition]),
      script:fingerprint([s.title,s.description,s.narration]),captions:fingerprint([captionMode(plan),shotCaptions(s,width),s.captionStyle]),
      speech:fingerprint([speechSlices(s),s.voiceOffset,s.voiceGain]),score:fingerprint([part.score,s.fx])};
  });
  const charges=run.charges.map(c=>({step:Number(c.idempotencyKey.split(':').at(-1)),charged:c.creditsCharged,refunded:c.refundedAt?c.creditsCharged:0}));
  const operations=run.operations.map(({stage,status,shot,step,credits,saved,units,audioMs,auditionId,provider,voice})=>{
    const entry={stage,status,shot,step,credits,saved,units,audioMs};
    if (stage!=='reuse') return entry;
    const receipt=settled.find(a=>a.id===auditionId && a.audioMs===audioMs && a.provider===provider && a.voice===voice);
    const source=scenes[shot-1];
    // An operation alone is insufficient: bind the settled original to the
    // saved shot without disclosing its private asset or transaction ID.
    return {...entry,originalSettled:!!receipt && source?.voiceId===auditionId && source?.voiceReview?.reason==='audition'};
  });
  return {schema:'film-evidence-v1',run:run.id,session:run.sessionId,version:run.version,mode,operation:usage.operation || (usage.template?'template':'generation'),
    sourceVersion:usage.fromVersion || null,status:run.status,ratio,width,height,seconds:duration,shots,
    creation:usage.creation?Object.fromEntries(['autoApprove','defaultVoice','reference','material','imported','artDirection','scriptEdited'].map(k=>[k,!!usage.creation[k]])):null,briefHash:digestJson(session.messages?.[0]?.text || ''),
    film:fingerprint(files.get('animation.svg') || files.get('index.html') || shots.map(s=>s.visual)),
    mix:fingerprint(mix),bed:fingerprint(mix.filter(t=>!['voice','speech'].includes(t.kind)).map(t=>({...t,ducking:undefined}))),
    audioKinds:[...new Set(mix.filter(t=>t.volume>0).map(t=>t.kind))],captions:captionMode(plan),
    missingSpeech:narrationMissing(plan,usage),reviewPending:speechWarnings(plan,usage).length,
    pending:usage.pendingSettlement?.cost || 0,charges,operations,netCharges:charges.reduce((n,c)=>n+c.charged-c.refunded,0),
    exports:run.operations.filter(o=>o.stage==='export' && ['succeeded','expired'].includes(o.status)).map(o=>({bytes:o.resultBytes,sha256:o.resultHash || null}))};
}
