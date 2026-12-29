// The disk format is also the director's contract. Editor-only state stays in
// production so it can be omitted from a portable brief and model context.
import {SHOT_TEXT_LIMIT} from "./shot-plan.js";
export const SPEC_FILE = "spec.json";
export const OLD_TIMELINE = "timeline.json";
export const SPEC_VERSION = "html-video-spec-v1";
const line = (value,max=180) => typeof value==="string" ? value.trim().slice(0,max) : "";
const list = (input,size) => Array.isArray(input) ? input.slice(0,size).map(s=>line(s)).filter(Boolean) : [];
const color = value => typeof value==="string" && /^#[\da-f]{6}$/i.test(value) ? value : "";

// Older plans acquired default palettes during migration. Those placeholders
// are not evidence that an originally white canvas was meant to be dark.
export function filmPaper(plan) {
  const paper=color(plan?.visualDirection?.colors?.background);
  const guide=color(plan?.guide?.paper);
  if (paper && paper.toLowerCase()!=="#111827") return paper;
  if (guide && guide.toLowerCase()!=="#151923") return guide;
  if (paper && (line(plan.style,500).toLowerCase().includes(paper.toLowerCase()) || plan.scenes?.some(s=>s.phraseCaptions))) return paper;
  return undefined;
}

function musicFields(value) {
  if (value?.version!==2) return {};
  const {style,seed,peakPhrase,peakShotId}=value;
  return {version:2,style,seed,...(peakPhrase?{peakPhrase}:{}),...(peakShotId?{peakShotId}:{})};
}

export function orientationFor(ratio) {
  const [w,h]=String(ratio || "16:9").split(":").map(Number);
  return w<h?"portrait":w===h?"square":"landscape";
}

export function artDirection(input,style="",preset) {
  const colors=input?.colors;
  const hex=style.match(/#[\da-f]{6}\b/gi) || [];
  const background=color(preset?.paper) || color(colors?.background) || hex[0] || "#111827";
  const light=Number.parseInt(background.slice(1,3),16)*.299+Number.parseInt(background.slice(3,5),16)*.587+Number.parseInt(background.slice(5),16)*.114>145;
  const text=color(preset?.ink) || color(colors?.text) || hex[1] || (light?"#18202b":"#fafafa");
  const accent=color(preset?.accent) || color(colors?.accent) || hex[2] || (light?"#a43720":"#f4be6e");
  return {
    styleName:line(input?.styleName,60) || line(preset?.title,60) || line(style,60),
    theme:light?"light":"dark",
    colors:{background,text,subText:color(colors?.subText) || text,accent,accent2:color(colors?.accent2) || accent},
    font:line(input?.font,60),background:line(input?.background,SHOT_TEXT_LIMIT) || line(style,SHOT_TEXT_LIMIT),
    typography:line(input?.typography,SHOT_TEXT_LIMIT),layout:line(input?.layout,SHOT_TEXT_LIMIT),motion:line(input?.motion,SHOT_TEXT_LIMIT)
  };
}

// Only descriptive data crosses the director boundary. IDs, audio settings,
// media references, locks and render state are supplied by the application.
export function sceneBrief(input) {
  return {
    ...(Number.isInteger(input?.beat) && input.beat>0 ? {beat:input.beat}:{}),
    ...(line(input?.focusPhrase,80)?{focusPhrase:line(input.focusPhrase,80)}:{}),
    layout:line(input?.layout,SHOT_TEXT_LIMIT),animation:line(input?.animation,SHOT_TEXT_LIMIT),
    imagePlan:{kind:"none",subject:line(input?.imagePlan?.subject,120),sourceUrl:"",searchKeywords:"",
      prompt:"",fallback:"html_animation",note:line(input?.imagePlan?.note,120)},
    acceptance:list(input?.acceptance,4)
  };
}

export function directSpec(plan,input,{ratio,genre,styleId,styleTemplate,voiceover=false,language}={}) {
  const zh=language ? language.startsWith("zh") : /\p{Script=Han}/u.test(plan.scenes.map(s=>s.narration || s.title).join(""));
  const checklist=list(input.acceptanceChecklist,8);
  const visualDirection=artDirection(input.visualDirection,styleTemplate?.brief || plan.style,styleTemplate?.palette);
  if (styleTemplate) visualDirection.styleName=styleTemplate.name;
  if (styleTemplate?.group) Object.assign(visualDirection,{font:styleTemplate.font,
    motion:styleTemplate.motion,layout:styleTemplate.layout});
  return {...plan,
    premise:line(input.summary,300) || plan.premise || plan.title,
    purpose:line(input.purpose),language:line(language || input.language,20) || (zh?"zh-CN":"en"),
    orientation:orientationFor(ratio),genre:line(input.genre,40) || genre || "explainer",styleId:styleTemplate?.id || styleId || "custom",
    ...(styleTemplate?{style:styleTemplate.brief,styleTemplate}:{}),visualDirection,
    acceptanceChecklist:checklist.length?checklist:zh?
      ["主体的位置和形状在切点前后连贯","旁白提到的变化在同一时刻可见","字幕与图形标注互不遮挡"]:
      ["Preserve subject position and shape across cuts","Show changes as they are spoken","Keep captions and labels clear"],
    notes:list(input.notes,6),voiceover,speechGapMs:10,
    scenes:plan.scenes.map((scene,i)=>({...scene,...sceneBrief(input.scenes[i]),phraseCaptions:true,phraseTiming:"characters"}))
  };
}

// An authored outline describes one particular order of drawings. Discard it
// after a rewrite, reorder, split or merge. Timing and mix edits stay linked.
// Generated films can map multiple shots to a beat and are independent of this.
function currentTemplate(plan) {
  if (!(plan.templateStory || plan.lesson) || !plan.story) return plan;
  const {story,scenes}=plan;
  if (scenes.length===story.beats.length && scenes.every((s,i)=>s.beat===i+1 &&
      s.focusPhrase && s.narration?.includes(s.focusPhrase))) return plan;
  const updated={...plan,premise:plan.title,purpose:"",scenes:scenes.map(s=>{
    const row={...s};
    for (const key of ["beat","focusPhrase","intent","handoff"]) delete row[key];
    if (row.animation) row.animation=row.description;
    return row;
  })};
  delete updated.templateStory;
  delete updated.story;
  return updated;
}

export function filmSpec(plan,{portable=false}={}) {
  plan=currentTemplate(plan);
  const {draft,title,style,premise,audience,purpose,language,orientation,genre,styleId,styleTemplate,visualDirection,
    acceptanceChecklist,notes,voiceover,voiceName,scenes,arrangement,story,...production}=plan;
  const {bpm,mood,motif,climax}=arrangement || {};
  const music=musicFields(arrangement);
  let peak=climax;
  if (music.version===2) {
    const index=music.peakShotId?scenes.findIndex(s=>s.shotId===music.peakShotId):-1;
    peak=index>=0?index+1:Math.min(climax,scenes.length);
    const anchor=scenes[peak-1];
    if (anchor) music.peakShotId=anchor.shotId || `s${peak}`;
    if (music.peakPhrase && !anchor?.narration?.includes(music.peakPhrase)) delete music.peakPhrase;
  }
  const spoken=scenes.map(s=>s.narration || "").filter(Boolean);
  const zh=(language || "").startsWith("zh") || (!language && /\p{Script=Han}/u.test(spoken.join("")));
  const script=spoken.join(plan.manuscript?.mode==="exact" || zh?"":" ");
  const voiced=Boolean(voiceover || plan.speechAsset || scenes.some(s=>s.voiceId || s.takes?.length));
  const voice=voiced && !plan.speechAsset ? voiceName || plan.voice || scenes.find(s=>s.speaker?.id)?.speaker.id || "" : "";
  return {
    version:SPEC_VERSION,...(draft?{status:"draft"}:{}),title:title || "",summary:premise || "",audience:audience || "",purpose:purpose || "",
    language:language || (zh?"zh-CN":"en"),orientation:orientation || "landscape",genre:genre || "explainer",
    styleId:styleId || "custom",style:style || "",...(styleTemplate?{styleTemplate}:{}),
    audioPlan:{voiceover:voiced,voice,music:Boolean(plan.originalMusic || plan.music || plan.musicAsset),
      bpm:bpm ?? null,mood,motif,climax:peak,...music},
    fullScript:script,...(story?{story}:{}),visualDirection:visualDirection || artDirection(null,style),
    scenes:scenes.map(({shotId,title,duration,narration,description,layout,animation,transition,imagePlan,acceptance,intent,handoff,composition,beat,focusPhrase,styleTemplate:localStyle,...state},i)=>({
      id:shotId || `s${i+1}`,title,durationSec:duration,scriptText:narration || "",visualSummary:description,
      layout:layout || composition || "",animation:animation || description,transition:transition || "cut",
      imagePlan:imagePlan || sceneBrief().imagePlan,acceptance:acceptance?.length?acceptance:[intent || title].filter(Boolean),
      intent,handoff,composition,...(story && story.beats[beat-1]?{beat}:{}),
      ...(localStyle!==undefined?{styleTemplate:localStyle}:{}),
      ...(focusPhrase && narration?.includes(focusPhrase)?{focusPhrase}:{}),...(portable?{}:{production:state})
    })),
    acceptanceChecklist:acceptanceChecklist || [],notes:notes || [],
    ...(portable?{}:{production})
  };
}

// In-memory editor operations and pre-upgrade settlement receipts use the
// original field names. Never persist a second editable duration or script.
export function editorPlan(value) {
  if (value?.version!==SPEC_VERSION) return value;
  const {production={},title,summary,audience,purpose,language,orientation,genre,styleId,style,styleTemplate,visualDirection,
    acceptanceChecklist,notes,audioPlan={},scenes,story}=value;
  const {bpm,mood,motif,climax}=audioPlan;
  return {...production,...(value.status==="draft"?{draft:true}:{}),title,premise:summary,audience,purpose,language,orientation,genre,styleId,style,
    visualDirection,...(styleTemplate?{styleTemplate}:{}),acceptanceChecklist,notes,...(story?{story}:{}),
    voiceover:!!audioPlan.voiceover,voiceName:audioPlan.voice || "",
    ...(mood?{arrangement:{mood,bpm,motif,climax,...musicFields(audioPlan)}}:{}),
    scenes:scenes.map(({production,id,title,durationSec,scriptText,visualSummary,layout,animation,transition,
      imagePlan,acceptance,intent,handoff,composition,beat,focusPhrase,styleTemplate:localStyle})=>({...production,...(localStyle!==undefined?{styleTemplate:localStyle}:{}),...(beat?{beat}:{}),...(focusPhrase?{focusPhrase}:{}),shotId:id,title,duration:durationSec,
      narration:scriptText,description:visualSummary,layout,animation,transition,imagePlan,acceptance,intent,handoff,composition}))
  };
}
