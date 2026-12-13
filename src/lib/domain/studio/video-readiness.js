import {prisma} from '../../prisma.js';
import {animationCatalog} from './animation-agent.js';
import {animationVoiceLibrary,defaultSpeechReadiness} from './animation-sound.js';
import {backgroundReady} from './animation-heartbeat.js';
import {queueEnabled} from './animation-exports.js';
import {checkRenderNode,checkMediaNode,checkReviewNode} from './video-node-status.js';
import {filmCatalog} from './film-catalog.js';
import {filmTemplates} from '../../video/film-templates.js';
import {chooseSpeech} from '../../video/speech-selection.js';
import {scriptLimit} from '../../video/animation-director.js';

// Read only metadata and approved platform samples. Never reveal deployment URLs, keys,
// local paths, passphrases or admin configuration in the readiness report.
export async function videoReadiness() {
  const directors=await animationCatalog('readiness');
  const defaults=await animationVoiceLibrary(undefined); // excludes restricted rollouts
  const voice=async lang=>{
    const choice=chooseSpeech({mode:'auto'},defaults,lang==='zh'?'讲解':'Explainer');
    const channel=defaults.find(c=>c.provider===choice.provider);
    const sample=channel?.voices.find(v=>v.id===choice.id);
    return {name:sample?`${channel.label} · ${sample.label}`:null,...await defaultSpeechReadiness(choice)};
  };
  const listings=await filmCatalog(prisma);
  const starters=new Set(listings.filter(s=>s.starter).map(s=>filmTemplates.find(t=>t.id===s.id)?.genre));
  const primary=directors[0];
  const inspection=await checkMediaNode();
  const review=await checkReviewNode();
  const render=await checkRenderNode();
  return {checkedAt:new Date(),director:primary?.label || null,shots:primary?scriptLimit(primary.maxSteps-1,true,primary.reviewFrames):0,
    voice:await voice('zh'),english:await voice('en'),inspection,review,render,queue:await queueEnabled(),background:await backgroundReady(),
    films:listings.length,recipes:filmTemplates.length,wall:listings.filter(s=>s.wall).length,
    starters:['history','explain','product','story','data','motion'].filter(genre=>starters.has(genre)).length};
}
