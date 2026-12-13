// Include every use, not just the first failed network request. Only local
// edit addresses leave this helper; no signed URL or storage key enters UI.
export function mediaLocations(file,failed,specs=[]) {
  const locations=[];
  if (failed.kind==='image') {
    for (const scene of file.scenes) {
      const index=scene.index;
      const sources=scene.panels?.length?scene.panels:[scene];
      sources.forEach((source,i)=>{
        if (failed.asset && source.imageId===failed.asset || failed.film && source.film===failed.film) {
          locations.push({lane:failed.film?'template':'image',index,...(scene.panels?{panel:i+1}:{})});
        }
      });
      for (const layer of scene.layers || []) if (failed.asset && layer.imageId===failed.asset || failed.sticker && layer.sticker===failed.sticker) locations.push({index,lane:'layer',layerId:layer.id});
    }
  } else {
    const matches=specs.filter(s=>failed.asset?s.asset===failed.asset:failed.library?s.library===failed.library:failed.builtin?s.builtin?.src===failed.builtin.src:s===failed);
    for (const {kind,shot,event} of matches) locations.push({lane:kind,index:shot,event});
  }
  return locations;
}

export function locateFailure(error,file,source,specs) {
  const problem=Object.assign(new Error('Media unavailable'),{code:error?.code==='ANIMATION_MEDIA_LIMIT'?'ANIMATION_MEDIA_LIMIT':'ANIMATION_MEDIA_MISSING'});
  problem.locations=mediaLocations(file,source,specs);
  return problem;
}
