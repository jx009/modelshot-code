import {createHash} from 'node:crypto';
import {AppError,readBytes} from '../../http.js';

// Called once per distinct source, never once per timeline cell. All caller
// checks (owner, catalog visibility) must run before reaching the blob store.
export async function verifiedFilmAudio(asset,store,remaining,signal) {
  const missing=()=>new AppError('ANIMATION_MEDIA_MISSING',422);
  if (!asset || asset.deletedAt || asset.status!=='active' || !asset.contentType?.startsWith('audio/') ||
      !Number.isSafeInteger(asset.bytes) || asset.bytes<1 || !/^[a-f0-9]{64}$/i.test(asset.checksum || '')) throw missing();
  if (asset.bytes>remaining) throw new AppError('ANIMATION_MEDIA_LIMIT',413);
  const deadline=AbortSignal.timeout(30000);
  const cancel=signal?AbortSignal.any([deadline,signal]):deadline;
  try {
    cancel.throwIfAborted();
    const stream=await store.stream(asset.objectKey,undefined,cancel);
    if (!stream) throw missing();
    const bytes=await readBytes(new Response(stream),asset.bytes);
    if (bytes.length!==asset.bytes || createHash('sha256').update(bytes).digest('hex')!==asset.checksum.toLowerCase()) throw missing();
    return bytes;
  } catch {
    signal?.throwIfAborted();
    throw missing();
  }
}
