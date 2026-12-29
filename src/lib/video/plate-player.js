// The sandbox receives compressed image data for numeric slots only.
// It cannot request arbitrary URLs or see the owner's IDs or share token.
export function connectPlates(frame,read) {
  const controller=new AbortController(),pending=new Map(),cache=new Map();
  const {signal}=controller;
  const send=(slot,src)=>{ if(!signal.aborted) frame.contentWindow?.postMessage({type:"film-picture",slot,src},"*"); };
  async function receive(event) {
    const {type,slot}=event.data || {};
    if(event.source!==frame.contentWindow || type!=="need-picture" || !Number.isSafeInteger(slot) || slot<0 || slot>=600) return;
    if(cache.has(slot)) return send(slot,cache.get(slot));
    if(pending.has(slot) || pending.size>=6) return;
    pending.set(slot,true);
    try {
      const src=await read(slot,signal);
      if(signal.aborted) return;
      if(!src) return send(slot,null);
      if(cache.size>=5) cache.delete(cache.keys().next().value);
      cache.set(slot,src);
      send(slot,src);
    } catch {send(slot,null);}
    finally {pending.delete(slot);}
  }
  window.addEventListener("message",receive);
  frame.contentWindow?.postMessage({type:"picture-probe"},"*");
  return ()=>{controller.abort();window.removeEventListener("message",receive);cache.clear();};
}

export async function fetchPlate(url,options) {
  const controller=new AbortController();
  const stop=()=>controller.abort();
  if(options?.signal?.aborted) stop();
  options?.signal?.addEventListener("abort",stop,{once:true});
  const timer=setTimeout(stop,12000);
  let blob;
  try {
    const response=await fetch(url,{...options,signal:controller.signal});
    if(!response.ok || response.headers.get("content-type")?.split(";")[0]!=="image/webp") throw new Error("ANIMATION_MEDIA_MISSING");
    blob=await response.blob();
  } finally {
    clearTimeout(timer);
    options?.signal?.removeEventListener("abort",stop);
  }
  if(!blob.size || blob.size>4*1024*1024) throw new Error("ANIMATION_MEDIA_LIMIT");
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function ownerPlate(id,signal) {
  return fetchPlate("/api/assets/"+encodeURIComponent(id)+"?delivery=proxy&preview=1280",{signal});
}

export function ownerBridge(frame,pictures) {
  const slots=new Map();
  for(const [id,src] of Object.entries(pictures || {})) if(typeof src==="string" && src.startsWith("plate:")) slots.set(Number(src.slice(6)),id);
  if(!slots.size || !frame) return;
  return connectPlates(frame,(slot,signal)=>slots.has(slot)?ownerPlate(slots.get(slot),signal):null);
}

// Offline HTML has no parent service. Resolve only for an explicit download.
export async function embedPlates(preview,pictures) {
  const sources=new Map();
  let total=0;
  for(const [id,src] of Object.entries(pictures || {})) {
    if(!src.startsWith("plate:")) continue;
    const data=await ownerPlate(id);
    total+=data.length;
    if(total>192000000) throw new Error("ANIMATION_MEDIA_LIMIT");
    sources.set(src,data);
  }
  return preview.replace(/("image\d+":")plate:(\d+)"/g,(all,head,index)=>sources.has("plate:"+index)?head+sources.get("plate:"+index)+'"':all);
}
