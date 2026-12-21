import {createStage} from "./stage.js";
import {mapScene} from "./map.js";
import {actorScene} from "./actors.js";
import {historyScene} from "./history.js";
import {techScene} from "./mechanisms.js";
import {evidence,graphScene} from "./charts.js";
import {lessonScene,motionScene} from "./illustration.js";

// Resolve by the server-owned style, never by a renderer or asset URL from a tool call.
const families={
  map:[mapScene,"night-map atlas sail metro travel"],
  cast:[actorScene,"stick puppet shadow comic mono"],
  heritage:[historyScene,"scroll paper dynasty archive seal relic"],
  network:[techScene,"nodes"],
  layers:[techScene,"block teardown studio"],
  interface:[techScene,"cursor console demo"],
  orbit:[techScene,"orbit"],
  data:[graphScene,"news slope stream dial matrix contour"],
  editorial:[evidence,"editorial chronicle"],
  board:[lessonScene,"chalk ruler formula cards syllable ink ocean lab gears compare-fold cut-zoom"],
  motion:[motionScene,"ribbon prism stamp soundwave kinetic print tunnel signal glass tactile peach"]
};
const programs=new Map(Object.entries(families).flatMap(([family,[draw,ids]])=>
  ids.split(" ").map(id=>[id,{family,draw}])));
export function sceneProgram(id) {
  const program=programs.get(id);
  return program?{family:program.family,version:1}:null;
}
export function hasSceneProgram(template) {
  const program=sceneProgram(template?.id);
  return !!program && template?.renderer?.version===program.version && template.renderer.family===program.family;
}

export function renderStyleScene(template,design,options={}) {
  const program=programs.get(template?.id);
  if (!program || !design || typeof design!=="object") return null;
  const stage=createStage(template,design,options);
  if (!stage) return null;
  return program.draw(stage);
}
