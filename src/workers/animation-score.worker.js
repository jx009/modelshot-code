import {renderScore} from "../lib/video/animation-score.js";

globalThis.onmessage=({data:{cues,duration}})=>{
  const pcm=renderScore(cues,duration);
  globalThis.postMessage(pcm,[pcm.buffer]);
};
