// Private renderer transport. The ordinary JSON contract still applies to
// films without illustrations. Every WebP is a bounded length-prefixed record.
export const PLATE_TYPE="application/vnd.letai.plates-v1";
export const PLATE_MAX_BYTES=192*1024*1024;
export const PLATE_MAX_COUNT=600;
const MAX_ONE=4*1024*1024;

export async function* encodePlates(json,readers) {
  let used=0;
  if(!readers.length || readers.length>PLATE_MAX_COUNT) throw Error("Invalid picture count");
  yield Buffer.from(json);
  for(const read of readers) {
    const image=await read();
    used+=image.length;
    if(!image.length || image.length>MAX_ONE || used>PLATE_MAX_BYTES) throw Error("Picture budget exceeded");
    const prefix=Buffer.alloc(4);
    prefix.writeUInt32BE(image.length);
    yield prefix;
    yield image;
  }
}

export async function receivePlates(stream,manifestSize,maxManifest,save) {
  if(!Number.isSafeInteger(manifestSize) || manifestSize<2 || manifestSize>maxManifest) throw Error("Invalid manifest size");
  const iterator=stream[Symbol.asyncIterator]();
  let tail=Buffer.alloc(0);
  async function record(size) {
    const bytes=Buffer.allocUnsafe(size);
    let at=0;
    while(at<size) {
      if(!tail.length) {
        const next=await iterator.next();
        if(next.done) throw Error("Incomplete picture");
        tail=next.value;
      }
      const take=Math.min(tail.length,size-at);
      tail.copy(bytes,at,0,take);
      tail=tail.subarray(take);
      at+=take;
    }
    return bytes;
  }
  const project=JSON.parse((await record(manifestSize)).toString("utf8"));
  const count=project.pictureCount;
  if(!Number.isSafeInteger(count) || count<1 || count>PLATE_MAX_COUNT) throw Error("Invalid picture count");
  let used=0;
  for(let n=0;n<count;n++) {
    const size=(await record(4)).readUInt32BE();
    used+=size;
    if(size<12 || size>MAX_ONE || used>PLATE_MAX_BYTES) throw Error("Invalid picture size");
    const image=await record(size);
    if(image.toString("ascii",0,4)!=="RIFF" || image.toString("ascii",8,12)!=="WEBP") throw Error("Invalid picture format");
    await save(n,image);
  }
  if(tail.length || !(await iterator.next()).done) throw Error("Unexpected trailing data");
  return project;
}
