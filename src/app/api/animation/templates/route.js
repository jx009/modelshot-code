import {prisma} from "@/lib/prisma";
import {errorResponse} from "@/lib/http";
import {posterResponse} from "@/lib/domain/studio/film-posters";
import {publicFilmCatalog} from "@/lib/domain/studio/film-catalog";
import {requireVideoEntry} from "@/lib/creation/video-access";

export async function GET(request) {
  try {
    await requireVideoEntry();
    const query=request && new URL(request.url).searchParams;
    if (query?.has("poster")) {
      const poster = await posterResponse(query,prisma);
      poster.headers.set("Cache-Control","private, no-store");
      return poster;
    }
    return Response.json({items:await publicFilmCatalog(prisma)}, {headers:{"Cache-Control":"no-store"}});
  } catch(error) {return errorResponse(error);}
}
