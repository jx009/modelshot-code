import {baseEdition,filmTemplates,posterUrl} from "../../video/film-templates.js";

// Interleave code editions instead of appending the entire collection after
// the first gallery page. Only defaults: operational rows retain their order.
const front=['prompt-stack','opening-hook','rail-window','rain-loop','song','daynight',
  'dynasty-river','tcp-handshake','cat-call','pixel-macro','stick-balance','soda','match-cut','orbit',
  'teach-back','voice-cue','mountain-time','cold-brew','chip-lanes','waves',
  'reel','stick-summit','rings','window-light','priority-map','sky-light',
  'story-panels','food-diary','stick-detour','refresh-rate','post-check','bent-straw',
  'sound-bridge','box-comic','walk-map','palette-lock','sunset','wifi-room',
  'day-turn','stick-hurdle','noise-mix','time-box','last-percent','local-fix','beat-edit','stamp-book',
  'liquid','heartbeat','tempo','compare','rain','lens','garden','aurora','route','inbox','citrus','voyage','glitch','petal','dial','whale'];
const ranks=new Map([...new Set([...front,...filmTemplates.map(t=>t.id)])].map((id,i)=>[id,i+1]));
function placement(item,i) {
  const position=ranks.get(item.id) ?? i+1;
  return {position,wall:true,starter:position<=6,featured:position<=12};
}
function openRights(item) {
  if(!item.adaptation) return {};
  const {author,license,attribution}=item.adaptation;
  return {author,license,attribution};
}
export function defaultListing(item,i) {
  return {id:item.id,version:item.version,posters:null,published:false,approved:false,...placement(item,i),
    source:item.adaptation?.source || ["film-art.js",item.art && `inspiration/generated/${item.art}.webp`,item.icon && `video/fluent/${item.icon}.png`].filter(Boolean).join(" · "),
    author:"来塔绘梦",license:"",attribution:item.icon?"Microsoft Fluent Emoji · MIT · Copyright (c) Microsoft Corporation.":"",...openRights(item),updatedAt:null};
}
export async function filmCatalog(db,admin=false,snapshot) {
  const settings=snapshot || await db.filmListing.findMany();
  const records=new Map(settings.map(row=>[row.id,row]));
  const rows=filmTemplates.map((item,i)=>{
    const saved=records.get(item.id);
    return saved?.version===item.version ? saved : defaultListing(item,i);
  }).sort((a,b)=>a.position-b.position || a.id.localeCompare(b.id));
  if (admin) return rows;
  return rows.filter(s=>s.published && s.approved && posterUrl(s,true) && posterUrl(s,false)).map(({id,version,wall,starter,featured,attribution,author,license,posters})=>({id,version,wall,starter,featured,attribution,author,license,posters}));
}

// Only recipes without ANY operational record are eligible. Once an operator
// takes ownership, a draft, a withdrawal or a stale version stays private.
export function baseListing(item,i) {
  return {id:item.id,version:baseEdition(item).version,builtin:true,...placement(item,i),
    author:'来塔绘梦',license:'站内基础模板 · Platform template',attribution:'Vector artwork · film-art.js',...openRights(item)};
}
export async function publicFilmCatalog(db,snapshot) {
  const settings=snapshot || await db.filmListing.findMany();
  const records=new Map(settings.map(row=>[row.id,row]));
  const result=await filmCatalog(db,false,settings);
  const combined=result.map(item=>({...item,position:records.get(item.id).position}));
  filmTemplates.forEach((item,i)=>{if(!records.has(item.id)) combined.push(baseListing(item,i));});
  return combined.sort((a,b)=>a.position-b.position || a.id.localeCompare(b.id));
}
