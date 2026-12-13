import {createHash} from 'node:crypto';
import {AppError,readBytes} from '../../http.js';

export const AUDITION_WAIT_MS=180000;
export const auditionState=(row,now=Date.now())=>row.status==='running' && now-row.updatedAt.getTime()>=AUDITION_WAIT_MS?'uncertain':row.status;

// Only previously held objects need a fresh read. The first settlement has
// just successfully uploaded these exact bytes. Never hold a user or credit
// lock open during storage I/O, or settle against a different receipt.
export async function verifyHeldTake(row,store) {
  const prefix=`${row.userId}/animation/${row.digest}-`;
  return verifyRecordedObject(row.receipt,prefix,store);
}
export async function verifyHeldVoice(userId,asset,store) {
  if (asset.userId!==userId || asset.contentType!=='audio/mpeg' || !/^[a-zA-Z0-9_-]{1,64}$/.test(asset.id) ||
      asset.objectKey!==`${userId}/animation/${asset.id}.mp3`) throw new AppError('ANIMATION_MEDIA_MISSING',409);
  return verifyRecordedObject(asset,asset.objectKey,store);
}
async function verifyRecordedObject(receipt,prefix,store) {
  const {objectKey,bytes,checksum}=receipt || {};
  const missing=()=>new AppError('ANIMATION_MEDIA_MISSING',409);
  if (!objectKey?.startsWith(prefix) || !Number.isSafeInteger(bytes) || bytes<=0 || bytes>8388608 || !checksum) throw missing();
  const stream=await store.stream(objectKey,undefined,AbortSignal.timeout(12000)).catch(()=>null);
  if (!stream) throw missing();
  const output=await readBytes(new Response(stream),bytes).catch(()=>null);
  if (output?.length!==bytes || createHash('sha256').update(output).digest('hex')!==checksum) throw missing();
  return {objectKey,bytes,checksum};
}

export async function auditionPage(db,userId,{before,held=false}={}) {
  const limit=15;
  const cursor=before && await db.speechAudition.findFirst({where:{id:before,userId},select:{createdAt:true,id:true}});
  if (before && !cursor) throw new AppError('INVALID_INPUT',422);
  const where={userId,status:held?'held':{in:['held','succeeded','uncertain','running','rejected']},
    ...(cursor?{OR:[{createdAt:{lt:cursor.createdAt}},{createdAt:cursor.createdAt,id:{lt:cursor.id}}]}:{})};
  const rows=await db.speechAudition.findMany({where,take:limit+1,orderBy:[{createdAt:'desc'},{id:'desc'}],
    select:{id:true,voice:true,provider:true,credits:true,status:true,createdAt:true,updatedAt:true,characters:true,audioMs:true,billingUnit:true,billingRate:true}});
  const page=rows.slice(0,limit);
  const ids=page.filter(row=>row.status==='succeeded').map(row=>row.id);
  const active=ids.length?await db.asset.findMany({where:{userId,id:{in:ids},status:'active',deletedAt:null,contentType:'audio/mpeg'},select:{id:true}}):[];
  const playable=new Set(active.map(row=>row.id));
  return {before:rows.length>limit?page.at(-1).id:null,items:page.map(row=>{
    const {id,voice,provider,credits,createdAt,characters,audioMs,billingUnit,billingRate}=row;
    return {id,voice,provider,credits,createdAt,characters,audioMs,billingUnit,billingRate,
      status:row.status==='succeeded' && !playable.has(id)?'unavailable':auditionState(row)};
  })};
}
