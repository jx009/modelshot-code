import {createHash} from 'node:crypto';
import {compileFilm} from '../../video/film-art.js';
import {filmTemplates} from '../../video/film-templates.js';
import {AppError,readBytes} from '../../http.js';
import {objectStorage} from '../../infra/storage/s3.js';
import {renderProject} from './animation-render.js';
import {MANIFEST,scenePath} from './animation-project.js';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const path=(item,locale,hash)=>`film-posters/${item.id}/${item.version}/${locale}-${hash}.jpg`;
const missing=()=>new AppError('ANIMATION_TEMPLATE_REMOVED',404);

// Only rebuild a hard-coded team recipe. Never read an AnimationSession or
// allow an uploaded thumbnail to be passed off as a render of the template.
export async function makeFilmPosters(item,time,signal,render=renderProject,store=objectStorage()) {
  if (!Number.isFinite(time) || time<0 || time>=item.duration) throw new AppError('INVALID_INPUT',422);
  const posters={time};
  for (const locale of ['zh','en']) {
    signal?.throwIfAborted();
    const film=compileFilm(item,locale==='zh');
    const files=new Map();
    if (film.svg) files.set('animation.svg',film.svg);
    else {
      files.set(MANIFEST,JSON.stringify(film.plan));
      film.parts.forEach((p,i)=>files.set(scenePath(i+1),JSON.stringify(p)));
    }
    const session={kind:item.kind,promptRatio:item.ratio,promptDuration:item.duration};
    const [encoded]=await render(null,session,files,[time],signal);
    const bytes=Buffer.from(encoded,'base64');
    if (bytes.length<4 || bytes.length>750000 || bytes.readUInt16BE(0)!==0xffd8 || bytes.readUInt16BE(bytes.length-2)!==0xffd9) throw new AppError('ANIMATION_INVALID_FILE',422);
    const hash=digest(bytes);
    await store.put(path(item,locale,hash),bytes,'image/jpeg');
    posters[locale]=hash;
  }
  return posters;
}

// Never load an unbounded object into Web just because a catalog hash exists.
export async function readPoster(item,locale,hash,store=objectStorage()) {
  if (!['zh','en'].includes(locale) || !/^[a-f0-9]{64}$/.test(hash || '')) throw missing();
  const stream=await store.stream(path(item,locale,hash),undefined,AbortSignal.timeout(5000)).catch(()=>null);
  if (!stream) throw missing();
  const bytes=await readBytes(new Response(stream),750000).catch(()=>null);
  if (!bytes || bytes.length<4 || bytes.readUInt16BE(0)!==0xffd8 || bytes.readUInt16BE(bytes.length-2)!==0xffd9 || digest(bytes)!==hash) throw missing();
  return bytes;
}

export async function posterResponse(query,db,admin=false,store) {
  const id=query.get('poster'),locale=query.get('lang'),hash=query.get('hash');
  const item=filmTemplates.find(f=>f.id===id && String(f.version)===query.get('v'));
  if (!item || !['zh','en'].includes(locale) || !/^[a-f0-9]{64}$/.test(hash || '')) throw missing();
  const saved=await db.filmListing.findFirst({where:{id,version:item.version,...(!admin?{published:true,approved:true}:{})},select:{posters:true}});
  if (saved?.posters?.[locale]!==hash) throw missing();
  const bytes=await readPoster(item,locale,hash,store);
  return new Response(bytes,{headers:{'Content-Type':'image/jpeg','Content-Length':String(bytes.length),'X-Content-Type-Options':'nosniff',
    'Cache-Control':admin?'private, no-store':'public, max-age=60, must-revalidate','ETag':`"${hash}"`}});
}
