import {MANUSCRIPT_LIMIT,MIXED_INPUT_LIMIT,usesNarrationWorkflow} from "@/lib/video/manuscript";
import {SCREEN_LIMIT} from "@/lib/video/screens";
import {CLIP_SECONDS} from "@/lib/video/recording";
import {scoreStyleIds} from "@/lib/video/score-styles";
import {validFilmSeconds,HANDOFF_LIMIT,MAX_FILM_SECONDS,MAX_SVG_SECONDS,MIN_SHOT_SECONDS,SHOT_TEXT_LIMIT,TIMELINE_SLOTS} from "@/lib/video/shot-plan";
import {openFilms} from "@/lib/video/open-films";
import {metricIds} from "@/lib/video/film-variables";
import {stickers} from "@/lib/video/stickers";
import {compositions} from "@/lib/video/shot-composition";
import {backgroundReady} from "@/lib/domain/studio/animation-heartbeat";
import {animationCreditSummary} from "@/lib/domain/studio/animation-credits";
import {filmDraft} from "@/lib/domain/studio/animation-drafts";
import { z } from "zod";
import { requireUser } from "@/lib/require-user";
import { AppError, readJson, errorResponse } from "@/lib/http";
import { getCreationEnv, assertCreationAccess } from "@/lib/creation/access";
import { rateLimit } from "@/lib/domain/identity/rate-limit";
import { ANIMATION_RATIOS } from "@/lib/domain/studio/animation-templates";
import { animationVoiceLibrary } from "@/lib/domain/studio/animation-sound";
import {editIllustration,matchingAuditions,animationEvidence,legacyToFilm,auditionHistory,redeemAudition,olderAnimationVersions,renameAnimation,copyAnimationProject,vectorToFilm, editVector, reframeAnimation, arrangeAnimation, copyFilmTemplate, auditionVoice, narrateAnimation, animationFeedback, animationCatalog, animationStatement, animationSnapshot, controlAnimation, createAnimationSession, listAnimationSessions, postAnimationMessage, saveAnimationMix, stepAnimationSession } from "@/lib/domain/studio/animation-agent";

import {illustrationStyles,densities,moves} from "@/lib/video/illustrations";
import {illustrationChannels} from "@/lib/domain/studio/illustration-jobs";

const sessionId = z.string().min(1).max(64);
// 操作截图：图片本身已经上传成用户的素材，这里只带素材编号和它在文档里的文字线索。
const screens = z.object({consent:z.literal(true),items:z.array(z.object({
  id:z.string().regex(/^[a-zA-Z0-9_-]{16,64}$/),name:z.string().max(120),alt:z.string().max(80).optional(),heading:z.string().max(80).optional(),
  before:z.string().max(140).optional(),after:z.string().max(80).optional(),prefix:z.string().max(40).optional(),suffix:z.string().max(40).optional(),
  // 从操作录屏里挑出的画面：第几段录屏、录屏里的第几秒、和上一张画面比变了哪一块、画面里一直在动的那一块（摄像头小窗）在哪（千分比）。录屏本身不上传。
  clip:z.number().int().min(1).max(SCREEN_LIMIT).optional(),at:z.number().min(0).max(CLIP_SECONDS+5).optional(),
  change:z.array(z.number().int().min(0).max(1000)).length(4).optional(),cam:z.array(z.number().int().min(0).max(1000)).length(4).optional()
}).strict().refine(item=>(item.clip===undefined)===(item.at===undefined) && ((item.change===undefined && item.cam===undefined) || item.clip!==undefined))).min(1).max(SCREEN_LIMIT).refine(items=>new Set(items.map(item=>item.id)).size===items.length)}).strict();
const terms = z.string().regex(/^[a-f0-9]{64}$/);
const cursor = { sessionId, runId: sessionId, steps: z.number().int().nonnegative() };
const step = z.object(cursor).strict();
const control = { ...cursor, revision: z.number().int().positive() };
const artApproval=z.object({terms,max:z.number().int().nonnegative(),density:z.enum(densities.map(d=>d[0])).optional(),useReference:z.literal(true).optional()}).strict().optional();
const shotId = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
const shot = z.object({shotId,title:z.string().trim().min(1).max(80),duration:z.number().min(MIN_SHOT_SECONDS).max(MAX_FILM_SECONDS),transition:z.enum(["slide","fade","cut"])}).strict();
const composition=z.enum(compositions.map(([key])=>key)).optional();
const guidance={intent:z.string().trim().max(120).optional(),handoff:z.string().trim().max(HANDOFF_LIMIT).optional(),sources:z.array(z.number().int().min(1).max(6)).max(6).optional()};
const unit=z.number().min(0).max(1);
// 确认页对操作演示的修改，每项都和步骤一一对应，没改的位置是 null。能换的截图只有作者这次交来的那些，由服务器核对。
const perStep=item=>z.array(item.nullable()).max(8).optional();
const replayEdit=z.object({off:z.boolean().optional(),boxes:perStep(z.tuple([unit,unit,unit,unit])),images:perStep(z.string().regex(/^[a-zA-Z0-9_-]{16,64}$/)),
  actions:perStep(z.enum(["click","type","point","show"])),texts:perStep(z.string().trim().max(120))}).strict().optional();
const scriptRow = shot.extend({...guidance,composition,description:z.string().trim().min(1).max(SHOT_TEXT_LIMIT),narration:z.string().trim().max(400),replay:replayEdit}).strict();
const script = z.array(scriptRow).min(1).max(TIMELINE_SLOTS);
const captionStyle=z.object({font:z.enum(["system-ui","serif","monospace","sans-serif"]),size:z.number().int().min(16).max(80),bottom:z.number().min(2).max(86),
  color:z.string().regex(/^#[0-9a-f]{6}$/i),background:z.enum(["transparent","#000000aa","#000000","#ffffffcc"]),stroke:z.number().min(0).max(5)}).strict();
const subtitles=z.array(z.object({style:captionStyle.optional(),start:z.number().nonnegative(),end:z.number().positive(),text:z.string().trim().min(1).max(400)}).strict()).max(48);
const level=z.number().min(0).max(1);
const positiveLevel=z.number().min(.01).max(1);
const position=z.number().min(0).max(MAX_FILM_SECONDS);
const fitChoice=z.object({mode:z.enum(["tempo","extend","trim"]),offset:z.number().min(0).max(1800).optional()}).strict();
const region=z.object({from:z.number().min(0).max(1800),to:z.number().positive().max(1800)}).strict();
const bed=z.object({region:region.optional(),start:position,end:position.nullable(),offset:z.number().min(0).max(1800),loop:z.boolean(),duck:z.boolean(),fadeIn:position,fadeOut:position}).strict();
const soundClip=z.object({sync:z.number().min(0).max(1800).optional(),start:position,offset:z.number().min(0).max(1800),duration:z.number().min(.0001).max(MAX_FILM_SECONDS),
  gain:positiveLevel,fadeIn:position,fadeOut:position}).strict();
const effect=z.union([soundClip.extend({library:sessionId}).strict(),soundClip.extend({sample:z.string().min(1).max(48)}).strict(),soundClip.extend({asset:sessionId}).strict(),z.object({sound:z.enum(["air","tick","sweep","bell","kick"]),start:position,duration:z.number().min(.025).max(5),
  note:z.number().min(28).max(96),endNote:z.number().min(28).max(96),gain:positiveLevel}).strict()]);
const bounds=z.number().min(0).max(100);
const layer={id:shotId,x:bounds,y:bounds,w:z.number().min(2).max(100),h:z.number().min(2).max(100),
  rotation:z.number().min(-180).max(180),opacity:level,hidden:z.boolean(),start:position,end:position,
  entrance:z.enum(["none","fade","rise","zoom"]),elapsed:position.optional()};
const layers=z.array(z.discriminatedUnion("type",[
  z.object({...layer,type:z.literal("sticker"),sticker:z.enum(stickers.map(s=>s.id)),fit:z.literal("contain")}).strict(),
  z.object({...layer,type:z.literal("image"),imageId:sessionId,fit:z.enum(["cover","contain"])}).strict(),
  z.object({...layer,type:z.literal("text"),text:z.string().trim().min(1).max(200),color:z.string().regex(/^#[0-9a-f]{6}$/i),
    size:z.number().int().min(12).max(152),align:z.enum(["left","center","right"]),bold:z.boolean()}).strict(),
])).max(12);
const voiceId = z.string().regex(/^[a-zA-Z0-9_.:-]{1,64}$/);
const libraryVoice=z.object({ mode:z.literal("library"),meter:z.object({unit:z.enum(["characters","seconds","minutes"]),rate:z.number().int().min(1).max(100000)}).strict().optional(), id:voiceId, speed:z.number().min(.75).max(1.25).optional(), provider:z.string().min(1).max(128), quote:terms, cost:z.number().int().min(0).max(1000000) }).strict();
const sound = z.object({
  scoreStyle:z.enum(scoreStyleIds).optional(),
  voice: z.discriminatedUnion("mode", [
    z.object({ mode:z.literal("auto") }).strict(), z.object({ mode:z.literal("off") }).strict(),
    z.object({ mode:z.literal("upload"), id:sessionId,seconds:z.number().positive().max(1800).optional(),fit:fitChoice.optional() }).strict(),
    libraryVoice,
  ]),
  tone:z.enum(["auto","documentary","calm","curious","teacher","energy","warm","playful","custom"]), custom:z.string().trim().max(140).optional(),
  music:z.enum(["off","original","library","upload"]),trackSeconds:z.number().positive().max(1800).optional(),region:region.optional(),trackId:sessionId.optional(), effects:z.boolean(), captions:z.enum(["off","outline","panel","top"]),
}).strict().refine(value => ["library","upload"].includes(value.music) === Boolean(value.trackId) && (!value.region || !!value.trackId) && (!value.trackSeconds || value.music==="upload"));
const voiceFade=z.object({fadeIn:level,fadeOut:level}).strict().optional();
const arrangement=z.array(shot.extend({source:shotId.optional(),locked:z.boolean()}).strict()).min(1).max(TIMELINE_SLOTS);
const mixSchema=z.object({ ...cursor,rows:arrangement.optional(), revision:z.number().int().positive().optional(), previewOnly:z.boolean().optional(),
    recompose:z.object({style:z.enum(scoreStyleIds),take:z.number().int().min(1).max(1000000)}).strict().optional(),
    speechFade:voiceFade,speechFit:fitChoice.optional(),bed:bed.optional(),voiceVolume:positiveLevel.optional(),fxVolume:level.optional(),waiveSpeech:z.boolean().optional(), musicAsset:sessionId.nullable().optional(), speechAsset:sessionId.nullable().optional(), effects:z.boolean().optional(), originalMusic:z.boolean().optional(), scoreVolume: z.number().min(0).max(1).optional(), music: sessionId.nullable(), volume: z.number().min(0).max(1),
    captions: z.enum(["off", "outline", "panel", "top"]), scenes: z.array(z.object({
      motions:z.array(z.object({segment:z.number().int().min(0).max(23),slot:z.number().int().min(0).max(79),start:position,
        duration:z.number().positive().max(MAX_FILM_SECONDS),ease:z.enum(["in","out","inOut","linear"])}).strict()).max(160).optional(),
      panels:z.array(z.object({imageId:sessionId.nullable()}).strict()).min(1).max(24).optional(),
      layers:layers.optional(),labels:z.array(z.object({slot:z.number().int().min(0).max(95),original:z.string().min(1).max(400),text:z.string().trim().min(1).max(400)}).strict()).max(96).optional(),
      imageLayout:z.object({x:z.number().min(0).max(100),y:z.number().min(0).max(100),w:z.number().min(5).max(100),h:z.number().min(5).max(100),fit:z.enum(["cover","contain"]),layer:z.enum(["overlay","background","icon"])}).strict().optional(),
      voiceFade,voiceFit:fitChoice.optional(),voiceOffset:position.optional(),voiceGain:positiveLevel.optional(),fx:z.array(effect).max(12).optional(),
      subtitles:subtitles.nullable().optional(), captionStyle:captionStyle.nullable().optional(), captionsLocked:z.boolean().optional(),
      screenDemo:z.boolean().optional(),
      narration: z.string().trim().max(400), voiceId: sessionId.nullable(), imageId: sessionId.nullable(),
      transition: z.enum(["slide", "fade", "cut"]),
    }).strict()).min(1).max(TIMELINE_SLOTS) }).strict();
const draftMix=mixSchema.omit({rows:true,sessionId:true,runId:true,steps:true,revision:true,previewOnly:true,waiveSpeech:true})
  .extend({musicDuration:z.number().min(0).max(1800).nullable().optional()});
const draftRow=shot.extend({...guidance,composition,title:z.string().max(80),duration:z.number().min(0).max(MAX_FILM_SECONDS),source:shotId.optional(),locked:z.boolean().optional(),
  description:z.string().max(SHOT_TEXT_LIMIT).optional(),narration:z.string().max(400).optional()}).strict();
const design=z.object({color:z.string().regex(/^#[a-f0-9]{6}$/i).optional(),subject:z.string().trim().max(180).optional()}).strict();
// Template inputs are content only. Never accept a source file, an asset ID,
// an endpoint, a price, or any authority to generate or charge on this route.
const ink=z.string().regex(/^#[a-f0-9]{6}$/i);
const motifVariables=z.discriminatedUnion("type",[
  z.object({type:z.enum(openFilms.filter(item=>item.kind==="svg").map(item=>item.id)),color:ink,cycles:z.number().int().min(1).max(4)}).strict(),
  z.object({type:z.enum(metricIds),values:z.array(z.number().int().min(0).max(100)).length(3),source:z.string().trim().min(1).max(24)}).strict(),
  z.object({type:z.literal("song"),year:z.string().min(1).max(8),event:z.string().min(1).max(22),names:z.array(z.string().min(1).max(16)).length(3)}).strict(),
  z.object({type:z.literal("fraction"),parts:z.number().int().min(2).max(12),take:z.number().int().min(1).max(11)}).strict(),
  z.object({type:z.literal("waves"),color:ink,product:z.string().min(1).max(22),benefit:z.string().min(1).max(24)}).strict(),
  z.object({type:z.literal("rain"),hero:ink,friend:ink,weather:z.enum(["rain","snow"]),lines:z.array(z.string().min(1).max(18)).length(3)}).strict(),
  z.object({type:z.literal("orbit"),tilt:z.number().int().min(-60).max(60),radius:z.number().int().min(60).max(174),turns:z.number().int().min(1).max(4),color:ink,satellite:z.enum(["wings","probe","star"])}).strict(),
]);
const remix=z.object({variant:motifVariables.optional(),title:z.string().trim().min(1).max(60),ratio:z.enum(ANIMATION_RATIOS),duration:z.number().min(2).refine(validFilmSeconds),
  score:z.boolean(),autoDuration:z.boolean().optional(),captions:z.enum(["outline","panel","top","off"]).optional(),
  shots:z.array(z.object({title:z.string().trim().min(1).max(40),narration:z.string().trim().max(400)}).strict()).min(1).max(TIMELINE_SLOTS).optional(),
  chart:z.object({values:z.array(z.number().min(0).max(1000000)).length(12),unit:z.string().trim().min(1).max(12),source:z.string().trim().min(1).max(42)}).strict().optional(),
  voice:z.object({provider:z.string().min(1).max(128),id:voiceId,sample:z.string().max(500)}).strict().optional(),
}).strict();
const reuse=z.array(z.object({shotId,id:z.string().regex(/^[a-f0-9]{32}$/),audioMs:z.number().int().positive().max(46000),tempo:z.number().min(1).max(1.25)}).strict()).min(1).max(TIMELINE_SLOTS).optional();
const manuscript=z.object({
  mode:z.enum(["exact","guided"]),level:z.enum(["auto","polish","rewrite","expand","summary"]),
  name:z.string().max(100),text:z.string().min(1).max(MANUSCRIPT_LIMIT).refine(s=>!!s.trim() && !s.includes("\0")),
  locks:z.array(z.number().int().positive()).max(TIMELINE_SLOTS),
  ranges:z.array(z.tuple([z.number().int().nonnegative(),z.number().int().positive()])).max(TIMELINE_SLOTS),
  consent:z.literal(true)
}).strict();
const schemas = {
  suggest:z.object({...control,text:z.string().trim().min(1).max(1000),restoreDetails:z.literal(true).optional(),
    // Preserve the exact UTF-16 offsets selected in the editor.
    rows:z.array(scriptRow.extend({narration:z.string().max(400)})).min(1).max(TIMELINE_SLOTS),
    range:z.object({shotId,start:z.number().int().min(0).max(399),end:z.number().int().min(1).max(400)}).strict().optional()
  }).strict(),
  returnToScript:z.object(control).strict(),
  design:z.object({...control,design}).strict(),
  draft:z.object({sessionId,runId:sessionId,revision:control.revision,cursor:sessionId.nullable().optional(),
    payload:z.object({script:z.boolean(),rows:z.array(draftRow).min(1).max(TIMELINE_SLOTS).nullable(),mix:draftMix.nullable(),index:z.number().int().min(0).max(TIMELINE_SLOTS-1)}).strict().nullable().optional()}).strict(),
  rename:z.object({sessionId,name:z.string().trim().min(1).max(60),revision:z.number().int().positive().max(8640000000000000)}).strict(),
  projectCopy:z.object({...control,name:z.string().trim().min(1).max(60),sessionRevision:control.revision,zh:z.boolean()}).strict(),
  template:z.object({remix:remix.optional(), template:z.string().regex(/^[a-z-]{1,40}$/), zh:z.boolean(), version:z.number().int().positive() }).strict(),
  redeem:z.object({id:z.string().regex(/^[a-f0-9]{32}$/),amount:z.number().int().nonnegative()}).strict(),
  audition: z.object({reuse:z.literal(true).optional(), text:z.string().trim().min(1).max(240).refine(text=>Array.from(text).length<=120).optional(), model:z.string().min(1).max(128).optional(), terms:terms.optional(), sound, zh:z.boolean() }).strict().refine(data=>data.sound.voice.mode==="library"),
  artEdit:z.object({...control,shotId,part:z.number().int().min(0).max(23),
    move:z.enum(moves.map(m=>m[0])),amount:z.number().int().min(1).max(32),x:bounds,y:bounds,
    redraw:z.object({terms,price:z.number().int().nonnegative(),picture:z.string().trim().min(1).max(450)}).strict().optional(),zh:z.boolean()
  }).strict(),
  create: z.object({illustration:z.object({style:z.enum(illustrationStyles.map(s=>s[0])),density:z.enum(densities.map(d=>d[0]))}).strict().optional(),writing:z.object({
    consent:z.literal(true),manual:z.array(z.enum(["voice","music","effects","captions"])).max(4),
    pace:z.enum(["calm","brisk"]).optional()
  }).strict().optional(),manuscript:manuscript.optional(),storyPass:z.boolean().optional(),recommended:z.boolean().optional(),material:z.object({text:z.string().trim().min(1).max(12000),name:z.string().max(100),consent:z.literal(true)}).strict().optional(),design:design.optional(),reference:z.object({id:sessionId,consent:z.literal(true),role:z.enum(["style","subject"])}).strict().optional(), screens:screens.optional(), flexible:z.boolean().optional(), sound:sound.optional(), kind: z.enum(["html", "svg"]), name: z.string().trim().max(60).optional(), ratio: z.enum(ANIMATION_RATIOS), duration: z.number().refine(validFilmSeconds), prompt: z.string().min(1).max(MIXED_INPUT_LIMIT).refine(s=>!!s.trim() && !/[\0\uD800-\uDFFF]/u.test(s)),
    direction: z.string().trim().max(360).optional(), style: z.string().max(64).optional(), model: z.string().min(1).max(128), terms, research: z.boolean().optional(), autoApprove: z.boolean().optional(), autoSound: z.boolean().optional(), nativeVoice: z.literal(false).optional(), background: z.boolean().optional(), svg: z.string().trim().min(1).max(100000).optional(), pauseAt: z.number().int().min(1).max(1000000).optional() })
    .strict().refine(value=>value.writing ? value.kind==="html" && !!value.sound && (!value.manuscript || (usesNarrationWorkflow(value.manuscript,value.screens) && value.prompt.length<=4000))
      : value.prompt.length<=4000)
    .refine(value => value.kind === "svg" ? !value.screens && !value.manuscript && !value.storyPass && Number.isInteger(value.duration) && value.duration<=MAX_SVG_SECONDS
      : !value.svg && (!value.screens || !!value.writing) && (!value.manuscript || (!value.autoApprove && Boolean(value.storyPass)===usesNarrationWorkflow(value.manuscript,value.screens) && !value.research))),
  vector:z.object({...control,score:z.boolean().optional(),checkOnly:z.boolean().optional(),source:z.string().min(1).max(300000),ratio:z.enum(ANIMATION_RATIOS),duration:z.number().int().min(1).max(MAX_SVG_SECONDS)}).strict(),
  legacyCopy:z.object({...control,zh:z.boolean(),previewOnly:z.boolean().optional()}).strict(),
  vectorCopy:z.object({...control,narration:z.string().trim().min(1).max(400),zh:z.boolean()}).strict(),
  reframe:z.object({...control,ratio:z.enum(ANIMATION_RATIOS),frames:z.array(z.object({fit:z.enum(["contain","cover"]),x:z.number().min(0).max(100),y:z.number().min(0).max(100),zoom:z.number().min(1).max(2)}).strict()).min(1).max(TIMELINE_SLOTS)}).strict(),
  arrange: z.union([
    z.object({...control,previewOnly:z.boolean().optional(),laneEdit:z.object({
      lane:z.enum(["voice","text","music","effects","score"]),edge:z.enum(["start","end","move","lock"]),
      shotId:shotId.optional(),slot:z.number().int().min(0).max(48).optional(),delta:z.number().min(-MAX_FILM_SECONDS).max(MAX_FILM_SECONDS).optional(),confirmSpeech:z.boolean().optional(),
    }).strict()}).strict(),
    z.object({...control,previewOnly:z.boolean().optional(),rows:arrangement}).strict(),
    z.object({...control,previewOnly:z.boolean().optional(),splice:z.discriminatedUnion("kind",[
      z.object({kind:z.literal("split"),shotId,at:position,confirmSpeech:z.boolean()}).strict(),
      z.object({kind:z.literal("merge"),shotId,next:shotId}).strict(),
    ])}).strict(),
  ]),
  limits:z.object({...control,background:z.boolean(),pauseAt:z.number().int().min(0).max(1000000)}).strict(),
  director: z.object({ ...control, model:z.string().min(1).max(128), terms }).strict(),
  message: z.object({ ...cursor,artApproval,
    frameRef:z.object({time:z.number().finite().min(0).max(MAX_FILM_SECONDS),withImage:z.boolean()}).strict().optional(),
    reuse,voiceAmount:z.number().int().nonnegative().optional(),restyle:z.boolean().optional(), shotIds:z.array(shotId).min(1).max(TIMELINE_SLOTS).optional(), revision:z.number().int().positive().optional(), script:script.optional(), model:z.string().min(1).max(128).optional(), terms:terms.optional(), narration:z.array(z.string().trim().max(400)).min(1).max(TIMELINE_SLOTS).optional(), sound:sound.optional(), background: z.boolean().optional(), text: z.string().trim().min(1).max(2000), approve: z.boolean().optional(), direction: z.string().trim().max(360).optional(), style: z.string().min(1).max(64).optional(), imageSlot:z.object({type:z.enum(["layer","panel"]),number:z.number().int().min(1).max(24)}).strict().optional(), imageFrom: z.number().int().min(1).max(TIMELINE_SLOTS).optional(), scene: z.number().int().min(1).max(TIMELINE_SLOTS).optional(), restore: z.number().int().positive().optional() }).strict().refine(value =>
    (!value.frameRef || (value.revision && value.model && !value.restore && !value.approve && !value.restyle && !value.scene && !value.imageFrom && (!value.shotIds || value.shotIds.length===1))) &&
    (!value.reuse || value.approve && value.script && value.sound?.voice?.mode==="library" && value.voiceAmount!=null) && (!value.restyle || value.shotIds) && (!value.script || (value.approve && value.revision && !value.narration)) && Boolean(value.model) === Boolean(value.terms) && !(value.model && (value.approve || value.restore)) && [value.approve, value.scene, value.shotIds, value.restore].filter(Boolean).length <= 1 && (!value.imageFrom || value.scene) && (!value.imageSlot || (value.imageFrom && value.revision)) && (!(value.style || value.direction) || value.approve || value.restyle) && (!(value.narration || value.sound) || value.approve)),
  auditionMatches:z.object({...control,voice:libraryVoice,script:script.optional(),correction:z.object({shotId,text:z.string().trim().min(1).max(400)}).strict().optional()}).strict(),
  narrate: z.object({...control,voice:libraryVoice,background:z.boolean().optional(),
    reuse,
    correction:z.object({shotId,text:z.string().trim().min(1).max(400),cues:subtitles.nullable(),style:captionStyle.nullable(),confirmed:z.literal(true)}).strict().optional(),targets:z.array(shotId).min(1).max(TIMELINE_SLOTS),amount:z.number().int().nonnegative()}).strict(),
  heard:z.object({...control,shotId,confirmed:z.literal(true)}).strict(),
  candidate:z.object({...control,apply:z.boolean()}).strict(),
  replaceVoice:z.object({...control,voice:libraryVoice,reuse,amount:z.number().int().nonnegative()}).strict(),
  feedback: z.object({ ...cursor, rating: z.number().int().min(1).max(5).optional(), favorite: z.boolean().optional(), share: z.union([z.boolean(), z.literal("status")]).optional() }).strict(),
  mix:mixSchema,
  stageEdit:z.object({...cursor,shotId,reviseSource:z.literal(true).optional(),redraw:z.array(shotId).min(1).max(TIMELINE_SLOTS).optional(),description:z.string().trim().min(1).max(SHOT_TEXT_LIMIT),base:z.string().max(SHOT_TEXT_LIMIT),nonce:shotId,
    retake:z.object({voice:libraryVoice,visual:z.boolean(),revision:control.revision,model:z.string().min(1).max(128),terms}).strict().optional(),
    original:z.object({title:z.string().max(80),narration:z.string().max(400),transition:shot.shape.transition,composition:z.string().max(16)}).strict().optional(),
    title:shot.shape.title.optional(),narration:z.string().trim().max(400).optional(),transition:shot.shape.transition.optional(),composition:z.enum(["auto",...compositions.map(([key])=>key)]).optional(),
  }).strict().refine(v=>v.original || [v.title,v.narration,v.transition,v.composition].every(k=>k===undefined)),
  timing:z.object({...control,choice:z.enum(["extend","tempo","retry"])}).strict(),
  fillShots:z.object({...control,shotIds:z.array(shotId).min(1).max(TIMELINE_SLOTS),model:z.string().min(1).max(128),terms,zh:z.boolean(),background:z.boolean().optional()}).strict(),
  resolveEdit:z.object({...control,nonce:shotId,apply:z.boolean()}).strict(),
  step, pause: step, resume: z.object({ ...control, artApproval, background:z.boolean().optional(),revisionApproved:z.literal(true).optional(), amount:z.number().int().nonnegative().optional(), terms: terms.optional(), skipVoice: z.boolean().optional(), skipReview: z.boolean().optional(), skipResearch: z.boolean().optional() }).strict(), cancel: z.object(control).strict(), settle: z.object(control).strict(),
};

async function authorize(runs = false) {
  const user = await requireUser();
  assertCreationAccess(await getCreationEnv(user.id), { kind: "animation", runs });
  return user;
}

export async function POST(request) {
  try {
    const action = new URL(request.url).searchParams.get("action");
    if (!Object.hasOwn(schemas, action || "")) throw new AppError("INVALID_ACTION", 400);
    const user = await authorize(!["pause", "cancel", "feedback", "rename", "projectCopy", "draft", "heard", "design", "redeem"].includes(action));
    const maxBytes=["create","vector","draft","message","suggest","mix","auditionMatches"].includes(action) ? 1024 * 1024 :
      ["arrange","narrate","reframe"].includes(action) ? 196608 : 32768;
    const data = await readJson(request, schemas[action],maxBytes);
    if (action==="auditionMatches") {
      await rateLimit("animation-sample-matches",user.id,120,600);
      return Response.json({items:await matchingAuditions(user.id,data)},{headers:{"Cache-Control":"private,no-store"}});
    }
    if (action==="draft") {
      await rateLimit("animation-drafts",user.id,720,3600);
      return Response.json(await filmDraft(user.id,data),{headers:{"Cache-Control":"private, no-store"}});
    }
    if (action==="rename") {
      await rateLimit("animation-rename",user.id,80,3600);
      return Response.json({ok:true,...await renameAnimation(user.id,data)});
    }
    if (action==="redeem") {
      await rateLimit("animation-redeem",user.id,30,600);
      return Response.json(await redeemAudition(user.id,data.id,data.amount),{headers:{"Cache-Control":"private,no-store"}});
    }
    if (action === "audition") {
      await rateLimit("animation-audition", user.id, 12, 3600);
      const key = request.headers.get("Idempotency-Key");
      if (!/^[a-zA-Z0-9_-]{16,128}$/.test(key || "")) throw new AppError("IDEMPOTENCY_KEY_REQUIRED", 400);
      return Response.json(await auditionVoice(user.id, data), { headers:{ "Cache-Control":"private, no-store" } });
    }
    if (action==="legacyCopy" && data.previewOnly) {
      await rateLimit("animation-mix",user.id,60,3600);
      return Response.json(await legacyToFilm(user.id,data),{headers:{"Cache-Control":"private,no-store"}});
    }
    const creators = { create: createAnimationSession, template: copyFilmTemplate, vectorCopy: vectorToFilm, legacyCopy: legacyToFilm, projectCopy: copyAnimationProject };
    if (Object.hasOwn(creators, action)) {
      await rateLimit("animation-create", user.id, 20, 3600);
      const key = request.headers.get("Idempotency-Key");
      if (!/^[a-zA-Z0-9_-]{16,128}$/.test(key || "")) throw new AppError("IDEMPOTENCY_KEY_REQUIRED", 400);
      return Response.json(await creators[action](user.id, data, key), { status: 201 });
    }
    if (action === "feedback") {
      await rateLimit("animation-feedback", user.id, 100, 3600);
      const result = await animationFeedback(user.id, data);
      const payload = data.share === "status" ? result : { ...await animationSnapshot(user.id, data.sessionId), ...result };
      return Response.json(payload, { headers: { "Cache-Control": "private, no-store" } });
    }
    if (action === "vector") {
      await rateLimit("animation-mix",user.id,60,3600);
      await editVector(user.id,data);
      if (data.checkOnly) return Response.json({ok:true});
    } else if (action === "reframe") {
      await rateLimit("animation-mix",user.id,60,3600);
      await reframeAnimation(user.id,data);
    } else if (action === "arrange") {
      await rateLimit("animation-mix", user.id, 60, 3600);
      const preview=await arrangeAnimation(user.id,data);
      if (data.previewOnly) return Response.json(preview,{headers:{"Cache-Control":"private,no-store"}});
    } else if (action === "narrate") {
      await rateLimit("animation-narrate", user.id, 20, 3600);
      await narrateAnimation(user.id, data);
    } else if(action==="artEdit") {
      await rateLimit("animation-art-edit",user.id,60,3600);
      await editIllustration(user.id,data);
    } else if (action === "mix") {
      await rateLimit("animation-mix", user.id, 60, 3600);
      const preview=await saveAnimationMix(user.id, data);
      if (data.previewOnly) return Response.json(preview,{headers:{"Cache-Control":"private,no-store"}});
    } else if (action === "message") {
      await rateLimit("animation-message", user.id, 120, 3600);
      await postAnimationMessage(user.id, data);
    } else if (["suggest", "returnToScript", "pause", "resume", "cancel", "settle", "director", "limits", "candidate", "heard", "design", "replaceVoice", "stageEdit", "resolveEdit", "fillShots", "timing"].includes(action)) {
      await rateLimit("animation-control", user.id, 120, 3600);
      await controlAnimation(user.id, data, action);
    } else {
      // Queue checks from open tabs must not spend the account's submission
      // budget. Keep a separate short-window guard on the polling endpoint.
      await rateLimit("animation-step-poll", user.id, 120, 60);
      const step = await stepAnimationSession(user.id, data,
        () => rateLimit("animation-step", user.id, 600, 3600));
      if (step?.waitMs) {
        // Apply backpressure only to this browser. The worker can claim the
        // step as soon as a slot opens, without waiting on the browser timer.
        const snapshot = await animationSnapshot(user.id, data.sessionId);
        const run = snapshot.run;
        if (run?.id === data.runId && run.steps === data.steps && run.status === "running" && !run.busy) {
          run.usage.retryAt = Math.max(run.usage.retryAt || 0, (run.serverAt || Date.now()) + step.waitMs);
          run.progress.phase = "queued";
        }
        return Response.json(snapshot);
      }
    }
    return Response.json(await animationSnapshot(user.id, data.sessionId));
  } catch (error) { return errorResponse(error); }
}

/**
 * GET /api/animation/agent                 当前用户的工程列表
 * GET /api/animation/agent?sessionId=xxx   单个工程的快照
 */
export async function GET(request) {
  try {
    const user = await authorize();
    const query = new URL(request.url).searchParams;
    if (query.has("auditions")) {
      await rateLimit("animation-samples",user.id,90,600);
      const before=query.get("before");
      if (before && !/^[a-f0-9]{32}$/.test(before)) throw new AppError("INVALID_INPUT",422);
      return Response.json(await auditionHistory(user.id,{before,held:query.get("held")==="1"}),{headers:{"Cache-Control":"private,no-store"}});
    }
    if(query.has("artQuote")) {
      const ratio=query.get("artQuote");
      if(!ANIMATION_RATIOS.includes(ratio)) throw new AppError("INVALID_INPUT",422);
      await rateLimit("animation-art-quote",user.id,90,600);
      const {offer}=await illustrationChannels(user.id,ratio);
      return Response.json(offer,{headers:{"Cache-Control":"private,no-store"}});
    }
    if (query.has("catalog")) return Response.json({ account: user.id,backgroundEnabled:process.env.ANIMATION_BACKGROUND_DISABLED!=="true",backgroundReady:await backgroundReady(), models: await animationCatalog(user.id), voices: await animationVoiceLibrary(user.id) }, { headers: { "Cache-Control": "private, no-store" } });
    const id = query.get("sessionId");
    if (query.has("watch")) {
      const runId = query.get("watch"), revision = Number(query.get("revision"));
      if (!id || id.length > 64 || !runId || runId.length > 64 || !Number.isSafeInteger(revision) || revision < 1) {
        throw new AppError("INVALID_INPUT", 422);
      }
      const operation = query.get("operation");
      if (operation && operation.length > 64) throw new AppError("INVALID_INPUT", 422);
      const progress = await animationSnapshot(user.id, id, { runId, revision, operation });
      return Response.json(progress, { headers: { "Cache-Control": "private, no-store" } });
    }
    if (query.has("before")) {
      const before=Number(query.get("before"));
      if (!id || id.length>64 || !Number.isInteger(before) || before<1 || before>2147483647) throw new AppError("INVALID_INPUT",422);
      return Response.json(await olderAnimationVersions(user.id,id,before),{headers:{"Cache-Control":"private,no-store"}});
    }
    if (query.has("evidence")) {
      const version=Number(query.get("evidence"));
      if (!id || id.length>64 || !Number.isInteger(version) || version<1 || version>2147483647) throw new AppError("INVALID_INPUT",422);
      await rateLimit("animation-evidence",user.id,60,3600);
      return Response.json(await animationEvidence(user.id,id,version),{headers:{"Cache-Control":"private,no-store"}});
    }
    if (query.has("statement")) {
      const version = Number(query.get("statement"));
      if (!id || id.length > 64 || !Number.isInteger(version) || version < 1 || version > 2147483647) throw new AppError("INVALID_INPUT", 422);
      const summary = query.get("summary") === "1";
      await rateLimit(summary ? "animation-credit-summary" : "animation-statement", user.id, 240, 3600);
      const read = summary ? animationCreditSummary : animationStatement;
      return Response.json(await read(user.id, id, version), { headers: { "Cache-Control": "private, no-store" } });
    }
    const after=query.get("after");
    if (after && after.length>64) throw new AppError("INVALID_INPUT",422);
    const filter=query.get("filter") || "all",search=(query.get("q") || "").trim();
    if (!["all","html","svg","saved","drafts","attention"].includes(filter) || search.length>100) throw new AppError("INVALID_INPUT",422);
    const opening=query.get("open")==="1"?{cached:query.get("cached"),progressOnly:query.get("progress")==="1"}:null;
    const body=id?await animationSnapshot(user.id,id,undefined,opening):{sessions:await listAnimationSessions(user.id,after,{filter,query:search})};
    return Response.json(body, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
