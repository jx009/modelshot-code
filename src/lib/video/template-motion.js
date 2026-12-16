import {shotCaptions} from "./animation-director.js";
import {focusWindow} from "./film-story.js";

// Only move self-contained reveals. The first selector anchors the event.
// Dependent tracks shift together, including every segment of a repeated
// movement. Empty slots retain the author's camera, drift or continuous loop.
const actions={
  song:["detail opening","step detail","cursor impact"],
  waves:["cupLeft cupRight mesh detail","opposite noise trace","detail"],
  citrus:["","burst float","step fizz"],
  rain:["step detail","look detail","sail reply detail"],
  pulse:["column","detail step","detail"],
  reef:["","seed","step"],exposure:["aperture","aperture","step"],
  loom:["trace","trace","trace"],route:["trace step","branch step","trace step"],
  coffee:["step trace","","step"],lunar:["trace","","step trace"],
  garden:["seed","trace","step"],launch:["blast step","trace",""],
  whale:["","ping trace","ping"],market:["door","step","trace step"],
  focus:["step","seed","ping"],signal:["trace","step","impact trace step"],
  fraction:["chalk detail","step chalk","detail step"],
  reel:["card","",""],glitch:["splitA splitB","pop","card"],
  soda:["pop","lift","card pop"],lens:["","card trace","card"],
  tempo:["pop","card pop",""],voyage:["card trace","trace card","flight"],
  rings:["arc0 arc1 arc2 pop","trace pop","arc0 arc1 arc2 pop"],
  compare:["trace wash pop","pop trace","trace"],inbox:["card","card","card"],
  gauge:["card pop","arc1 tip pop","card"],ranked:["card","trace pop","card"],
  "sky-light":["trace","trace","trace"],"sound-return":["outgoing trace","trace","card trace"],
  "night-cycle":["","trace","pop"],"chip-lanes":["trace","packet card trace","pop trace"],
  "wifi-room":["outgoing trace","card trace","pop trace"],"lens-stop":["","trace","pop"],
  "teach-back":["","trace","card pop trace"],"priority-map":["card","card trace","trace"],
  "decision-tree":["card trace","trace","card pop trace"],
  "cold-brew":["","card","pop"],"snooze-loop":["","","pop"],"rain-date":["","card","card"],
  "stick-timer":["reach","","reach"],"stick-team":["reach","arriveLeft arriveRight","hoist carry"],
  "rain-loop":["rise trace","rain","rain ripple"],"bent-straw":["","trace","rise pop"],
  "day-turn":["","","windows"],"refresh-rate":["","","card"],
  "noise-mix":["","trace","resolve convergeUp convergeDown trace pop"],
  "pixel-macro":["","pop","resolve trace"],"opening-hook":["trace","pop","pop"],
  "time-box":["pop","card trace","reach"],"post-check":["card","","pop"],
  "box-comic":["","rise","card"],"cat-call":["joinCall","paw","pop card meow voiceBar"],
  "last-percent":["pop","","pop"],"stick-hurdle":["pop","card","leap trace"],
  "stick-balance":["","shuffle","pop"],"stick-detour":["pop","prints","stride pop"],
  "prompt-stack":["","","trace rise"],"palette-lock":["pop card","pop trace","card"],"voice-cue":["","pop","trace"],
  "local-fix":["trace","resolve",""],"match-cut":["","alignWheel",""],
  "window-light":["","pop","card"],"sound-bridge":["","slip",""],
  "beat-edit":["","pop","resolve"],"walk-map":["pop trace","pop trace",""],"food-diary":["pop","rise trace","pop"],
  "rail-window":["","","windows"],"mountain-time":["","resolve","rise"],
  "stamp-book":["pop","resolve paw","pop"],
};

// Use recorded caption boundaries when available. Interpolation within a
// phrase is an estimate. A fixed width keeps pacing independent of reframing.
export function templateFocus(scene) {
  return focusWindow(scene,shotCaptions(scene,1280),true);
}

export function syncTemplateAction(id,scene,part) {
  const names=actions[id]?.[scene.beat-1];
  if (!names || !scene.focusPhrase || !scene.narration?.includes(scene.focusPhrase) ||
      !part.tracks?.length || scene.manualMotion || scene.locked || scene.captionsLocked) return;
  const focus=templateFocus(scene);
  if (!focus) return;
  const targets=names.split(" ").map(name=>"."+name);
  const group=part.tracks.filter(t=>targets.includes(t.target));
  const anchor=group.filter(t=>t.target===targets[0]);
  if (!anchor.length) return;
  const end=track=>{
    const count=track.stagger?part.html.split('class="'+track.target.slice(1)+'"').length-1:1;
    return track.start+track.duration+Math.max(0,count-1)*(track.stagger || 0);
  };
  const centre=(Math.min(...anchor.map(t=>t.start))+Math.max(...anchor.map(end)))/2;
  const wanted=(focus.start+focus.end)/2-centre;
  const finish=Math.max(...group.map(end));
  // Leave enough motion after the entrance and a short hold before the cut.
  const earliest=Math.max(-Math.min(...group.map(t=>t.start)),Math.min(0,scene.duration*.36-finish));
  const latest=Math.max(0,scene.duration*.96-finish);
  const shift=Math.max(earliest,Math.min(latest,wanted));
  if (Math.abs(shift)<.000001) return;
  for (const track of group) track.start=Math.max(0,track.start+shift);
}
