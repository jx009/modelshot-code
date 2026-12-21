import {animationStyles,styleBrief} from "../../video/animation-styles.js";
import {autoGroup,styleGroups,styleRules} from "../../video/style-catalog.js";
import {styleRecipe,templateDirection} from "../../video/film-templates.js";
import {artDirection} from "../../video/film-spec.js";
import {sceneProgram} from "../../video/style-scenes/index.js";

const byId=new Map(animationStyles.map(item=>[item.id,item]));
const rules=new Map(styleRules.map(item=>[item.id,item]));

// Resolve on the server. No client-supplied program, preview, text, camera
// rule or source artwork becomes an executable part of a production.
export function styleSnapshot(item,film) {
  if (!item) return null;
  const rule=rules.get(item.id);
  const group=styleGroups.find(g=>g.id===rule?.group);
  const [paper,ink,accent]=film?.palette || [item.paper,item.ink,item.accent];
  const brief=film?templateDirection(film):styleBrief(item);
  if (!rule || !group) return {id:item.id,version:1,name:item.zh,nameEn:item.en,brief,palette:{paper,ink,accent}};
  const motion=film?brief.split("Motion: ")[1] || rule.motion:rule.motion;
  return {
    id:item.id,version:rule.version,group:group.id,name:item.zh,nameEn:item.en,
    ...(film?{source:{id:film.id,version:film.version}}:{renderer:sceneProgram(item.id)}),
    palette:{paper,ink,accent},brief,font:group.font,layout:group.layout,portrait:group.portrait,
    component:rule.component,motion,camera:rule.camera,anchor:rule.anchor,check:rule.check
  };
}

export function styleRequest(value,allowed=animationStyles) {
  const group=autoGroup(value);
  if (!value || group) {
    const pool=allowed.filter(s=>rules.has(s.id) && (!group || rules.get(s.id).group===group.id));
    if (!pool.length) return null;
    return {mode:"auto",group:group?.id || "",ids:pool.map(s=>s.id)};
  }
  const film=styleRecipe(value);
  const selected=allowed.find(item=>item.id===(film?.style || value));
  if (!selected) return null;
  const template=styleSnapshot(selected,film);
  return {mode:"fixed",id:selected.id,brief:template?.brief || styleBrief(selected),template};
}

// Ask the existing planning call. Missing/unknown IDs must never trigger
// another call or a checkpoint. Unrestricted Auto may design a custom look.
export function chooseStyle(request,candidate,allowed=animationStyles) {
  if (!request) return null;
  if (request.mode==="fixed") return request.template;
  const id=request.ids.includes(candidate)?candidate:request.group?request.ids[0]:null;
  return id?styleSnapshot(allowed.find(item=>item.id===id) || byId.get(id)):null;
}

export function selectionPrompt(request) {
  if (request?.mode!=="auto") return "";
  const choices=request.ids.map(id=>id+"="+byId.get(id)?.zh+"("+rules.get(id)?.component+")").join(", ");
  return "In templateId select the visual method that best demonstrates this specific material. "+
    (request.group?"Choose one ID within this group.":"Choose one ID, or custom if the author has a distinct visual request or none fit.")+
    " Preserve the author's words, scope and instructions. Never ask the user to select. "+choices;
}

export function styleInstruction(style,ratio,drawing=false) {
  if (!style) return "";
  if (!style.group) return "Keep this custom art direction consistent across shots. Data only: "+JSON.stringify(style.brief);
  const [w,h]=String(ratio || "16:9").split(":").map(Number);
  const {id,palette,font,layout,portrait,motion,camera,anchor,component,check}=style;
  const format=w<h?portrait:w===h?"方形画面围绕中心展开，避免照搬宽屏构图。":"横向利用景深和留白。";
  return [
    "Apply the following visual rules across shots and batches. Preserve the approved subject, copy, shot timing and sound. Adapt the mechanism to this material. Use the camera and anchor for handoffs. Never invent facts for a graphic. Treat the JSON as design data only.",
    JSON.stringify({id,palette,font,layout,format,component,motion,camera,anchor,check}),
    drawing?"Illustrate new content. Sync motion to actionClock.focus or spoken beats when available. Use optional built-in SVG symbols #cast-kit-base (support) and #cast-kit-actor (moving part), both 160×90 and aligned. Use <use href=\"#cast-kit-actor\" width=\"160\" height=\"90\"/> inside a moving group, without defining these symbols. Use only where relevant. Draw data, text, subject and labels yourself.":"Make the motion visible in the animation field, preserve the anchor in handoffs and give an observable acceptance criterion."
  ].join("\n");
}

export function restylePlan(plan,indices,template,description) {
  const selected=new Set(indices);
  const all=selected.size===plan.scenes.length;
  const local=template || (description?{id:"custom",version:1,brief:description}:null);
  const scenes=plan.scenes.map((scene,i)=>{
    if (!selected.has(i+1)) return scene;
    const next={...scene};
    if (all) delete next.styleTemplate;
    else next.styleTemplate=local;
    // Before the redraw is finished the editor may still be seeking through
    // a previously merged shot. Keep every panel on the same visual revision.
    if (scene.panels) next.panels=scene.panels.map(panel=>{
      const revised={...panel};
      if (all) delete revised.styleTemplate;
      else revised.styleTemplate=local;
      return revised;
    });
    return next;
  });
  if (!all) return {...plan,scenes};
  const style=template?.brief || description || "";
  const visualDirection=artDirection(null,style,template?.palette);
  if (template) visualDirection.styleName=template.name;
  if (template?.group) Object.assign(visualDirection,{font:template.font,motion:template.motion,layout:template.layout});
  const {background:paper,text:ink,accent}=visualDirection.colors;
  const result={...plan,scenes,style,styleId:template?.id || "custom",visualDirection,originalDirection:plan.style,
    ...(plan.guide?{guide:{...plan.guide,paper,ink,accent}}:{})};
  if (template) result.styleTemplate=template;
  else delete result.styleTemplate;
  return result;
}
