import {layerProblem} from "../../video/scene-layers.js";
import {randomUUID} from 'node:crypto';
import {AppError} from '../../http.js';
import {splitWarning,splitFinished,mergeFinished} from '../../video/film-splice.js';
import {validCaptions} from '../../video/animation-director.js';
import {mixProblem} from '../../video/audio-plan.js';
import {canvasSize} from './animation-templates.js';
import {readPlan,MANIFEST,scenePath,checkProject} from './animation-project.js';

// Structural edits leave the overall clock and whole-track recordings alone.
// Reconstruct every window from the server snapshot, including its score and
// asset references, so a client cannot attach arbitrary tracks or scene source.
export function spliceProject(session,files,change) {
  const plan=readPlan(files);
  const reject=(code='ANIMATION_EDIT_CONFLICT')=>{throw new AppError(code,422);};
  if (!plan?.scenes.length || files.has('index.html')) reject();
  const source=plan.scenes.map((s,i)=>({scene:{...s,shotId:s.shotId || `legacy-${i+1}`},part:JSON.parse(files.get(scenePath(i+1)))}));
  const index=source.findIndex(entry=>entry.scene.shotId===change.shotId);
  if (index<0) reject();
  const target=source[index], next=source[index+1];
  const [width]=canvasSize(session.promptRatio);
  const locked=entry=>entry.scene.locked || entry.scene.captionsLocked;
  if (locked(target)) reject();
  if (change.kind==='split') {
    if (source.length>=12) reject('ANIMATION_CUT_LIMIT');
    const issue=splitWarning(target.scene,change.at);
    const whole=!!plan.speechAsset;
    if (issue && issue!=='ANIMATION_CUT_SPEECH') reject(issue);
    if ((issue || whole) && !change.confirmSpeech) reject('ANIMATION_CUT_SPEECH');
    source.splice(index,1,...splitFinished(target.scene,target.part,change.at,randomUUID(),width));
  } else if (change.kind==='merge') {
    if (!next || next.scene.shotId!==change.next || locked(next)) reject();
    const merged=mergeFinished(target,next,width);
    if (merged.scene.narration.length>400 || merged.scene.fx.length>12 || merged.scene.subtitles.length>48 || merged.part.pieces.length>24) reject('ANIMATION_CUT_LIMIT');
    source.splice(index,2,merged);
  } else reject();
  const output=new Map([...files].filter(([key])=>!key.startsWith('scenes/')));
  let bytes=0,parts=0;
  plan.scenes=source.map(({scene,part},i)=>{
    const layerIssue=layerProblem(scene.layers,scene.duration);
    if (layerIssue) reject(layerIssue);
    if (!validCaptions(scene.subtitles,scene.duration)) reject('ANIMATION_CAPTION_RANGE');
    const content=JSON.stringify(part);
    bytes+=Buffer.byteLength(content);parts+=part.pieces?.length || 1;
    if (bytes>2200000 || parts>36) reject('ANIMATION_CUT_LIMIT');
    output.set(scenePath(i+1),content);
    return scene;
  });
  const issue=mixProblem(plan,session.promptDuration);
  if (issue) reject(issue);
  output.set(MANIFEST,JSON.stringify(plan));
  try {checkProject(session,output);} catch {reject('ANIMATION_INVALID_FILE');}
  return output;
}
