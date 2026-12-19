// Page-memory only. A fresh authenticated snapshot must match before reuse.
// The hint never returns media, even while the account is being switched.
export function projectPreviewCache({maxBytes=24*1024*1024,ttl=90000,now=Date.now}={}) {
  const entries=new Map();
  function lookup(sessionId) {
    const entry=entries.get(sessionId);
    if (entry && entry.until>now()) return entry;
    entries.delete(sessionId);
  }
  return {
    hint(sessionId) {return lookup(sessionId)?.file.id;},
    get({account,session,run,fileId}) {
      const entry=lookup(session.id);
      if (account && entry?.account===account && run?.status==="completed" && entry.runId===run.id &&
        entry.file.id===fileId && entry.version===run.version && entry.revision===run.revision) return entry.file;
    },
    put({account,session,run,fileId},file) {
      if (!account || !file?.preview || file.id!==fileId || file.mediaError || file.preparing || run?.status!=="completed") return;
      const strings=new Set([file.preview,file.content,...Object.values(file.sources || {}),...Object.values(file.pictures || {}),
        ...(file.tracks || []).map(track=>track.src)]);
      let bytes=0;
      for (const value of strings) if (typeof value==="string") bytes+=value.length*2;
      if (bytes>maxBytes) return;
      entries.delete(session.id);
      let total=bytes;
      for (const [key,entry] of entries) {
        if (entry.account!==account || entry.until<=now()) entries.delete(key);
        else total+=entry.bytes;
      }
      while (entries.size && (total>maxBytes || entries.size>=2)) {
        const oldest=entries.keys().next().value;
        total-=entries.get(oldest).bytes;
        entries.delete(oldest);
      }
      entries.set(session.id,{account,runId:run.id,version:run.version,revision:run.revision,until:now()+ttl,file,bytes});
    },
  };
}
export const projectPreviews=projectPreviewCache();
