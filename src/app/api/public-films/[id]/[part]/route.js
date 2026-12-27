import { publishedMedia } from "@/lib/server/published-films";
import { byteRange } from "@/lib/domain/assets/range";
import { exportKey } from "@/lib/domain/studio/animation-exports";
import { objectStorage } from "@/lib/infra/storage/s3";
import { requireAdmin } from "@/lib/admin-auth";

// No bearer links or redirects to storage. Recheck approval on every Range request.
export async function GET(request,{params}) {
  const {id,part}=await params;
  const review=part==="review.mp4", poster=part==="cover.jpg";
  const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Cross-Origin-Resource-Policy":"same-origin"};
  const missing=()=>new Response(null,{status:404,headers});
  if(!review && !poster && part!=="film.mp4") return missing();
  try {
    if(review) {
      headers["X-Robots-Tag"]="noindex, nofollow";
      const auth=await requireAdmin(request);
      if(auth.response || !auth.user) return missing();
    }
    const media=await publishedMedia(id,poster,review);
    if(!media) return missing();
    if(poster) return media.poster ? new Response(media.poster,{headers:{...headers,"Content-Type":"image/jpeg"}}) : missing();
    const {video,ownerId,runId,exportId}=media;
    if(video.run.userId!==ownerId || video.runId!==runId) return missing();
    const bytes=video.resultBytes,range=request.headers.get("range");
    let slice;
    if(range){
      try {slice=byteRange(range,bytes);}
      catch{return new Response(null,{status:416,headers:{...headers,"Content-Range":"bytes */"+bytes}});}
    }
    const bounds=slice && slice.start+"-"+slice.end;
    const body = request.method==="HEAD" ? null : await objectStorage().stream(
      exportKey(ownerId,exportId,video.attempt),slice?"bytes="+bounds:undefined,request.signal);
    return new Response(body,{status:slice?206:200,headers:{...headers,"Content-Type":"video/mp4","Accept-Ranges":"bytes",
      "Content-Length":String(slice?slice.end-slice.start+1:bytes),...(slice?{"Content-Range":"bytes "+bounds+"/"+bytes}:{})}});
  } catch { return new Response(null,{status:503,headers}); }
}
export const HEAD=GET;
