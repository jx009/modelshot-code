import {usedStickers} from "../../video/stickers.js";
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {prisma} from '../../prisma.js';
import {visualSources} from '../../video/clip-sources.js';
import {openFilmById} from '../../video/open-films.js';
import {filmImage} from '../../video/film-templates.js';
import {bundledMusic,bundledEffect} from '../../video/audio-library.js';

export const NOTICE_FILE='credits.json';
const safe=text=>typeof text==='string'?text.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,500):'';
export function creditLine(title,rights) {
  return [title,rights?.author,rights?.license,rights?.attribution].map(safe).filter(Boolean).join(' · ');
}
let fluent;
export async function filmNotices(files,plan,db=prisma) {
  const notes=new Set();
  if (files.has(NOTICE_FILE)) {
    const template=JSON.parse(files.get(NOTICE_FILE));
    notes.add(creditLine(`${template.id} v${template.version}`,template));
    // Resolve only the pinned local license, never an editable listing URL.
    // Include it even if an operator replaced the public attribution line.
    const credit=openFilmById.get(template.id)?.adaptation;
    if (credit) {
      const license=await readFile(join(process.cwd(),'public',credit.licensePath),'utf8');
      notes.add(`${credit.attribution}\n${credit.source}\n${license.trim()}`);
    }
  }
  if (usedStickers(plan?.scenes || []).length || plan?.scenes?.flatMap(visualSources).some(s=>s.film && filmImage(s.film,'icon'))) {
    fluent??=await readFile(join(process.cwd(),'public','video','fluent','LICENSE.txt'),'utf8');
    notes.add(`Microsoft Fluent Emoji\n${fluent.trim()}`);
  }
  const ids=new Set();
  if (plan?.music && !plan.musicAsset && plan.volume!==0) {
    const music=bundledMusic(plan.music);
    if (music) notes.add(`${music.en} · ${music.author} · CC0`);
    else ids.add(plan.music);
  }
  if (plan?.effects!==false && plan?.fxVolume!==0) for (const scene of plan?.scenes || []) {
    for (const fx of scene.fx || []) {
      if (fx.library) ids.add(fx.library);
      const sound=bundledEffect(fx.sample);
      if (sound) notes.add(`${sound.en} · Soundza SoundKit · CC0`);
    }
  }
  if (ids.size) {
    const list=await db.musicTrack.findMany({where:{id:{in:[...ids]},isActive:true,deletedAt:null},select:{name:true,rights:true},orderBy:{id:'asc'}});
    for (const track of list) notes.add(creditLine(track.name,track.rights));
  }
  return [...notes].filter(Boolean).join('\n\n');
}

export function attributedSvg(content,notices) {
  if (!notices) return content;
  const text=notices.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  return content.replace(/<svg\b[^>]*>/i,opening=>`${opening}<desc>${text}</desc>`);
}
