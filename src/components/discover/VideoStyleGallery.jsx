"use client";

import {useVideoDrafts} from "@/components/video/VideoDrafts";
import AnimationStyles from "@/components/animation/AnimationStyles";

// Style discovery is local and still works if the sample-film feed is empty.
// Never replace the prompt, start a run or trigger consent from a style card.
export default function VideoStyleGallery({zh,busy,composer,styles}) {
  const drafts=useVideoDrafts();
  const draft=drafts.draft("html");
  if (styles?.length===0) return null;
  return <section className="lt-style-gallery" aria-label={zh?"视频风格模板":"Video styles"}>
    <AnimationStyles zh={zh} styles={styles} gallery allowGroup disabled={busy} value={draft.style || (draft.direction?"custom":"")}
      onChange={style=>{
        drafts.edit("html",{style,direction:""});
        requestAnimationFrame(()=>{
          const box=composer.current;
          if (!box) return;
          box.querySelector("textarea:not([hidden])")?.focus({preventScroll:true});
          box.scrollIntoView({block:"center"});
        });
      }}/>
  </section>;
}
