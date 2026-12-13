import {prisma} from "@/lib/prisma";
import {errorResponse} from "@/lib/http";
import {posterResponse} from "@/lib/domain/studio/film-posters";
import {publicFilmCatalog} from "@/lib/domain/studio/film-catalog";

export async function GET(request) {
  try {
    const query=request && new URL(request.url).searchParams;
    if (query?.has("poster")) return await posterResponse(query,prisma);
    return Response.json({items:await publicFilmCatalog(prisma)}, {headers:{"Cache-Control":"no-store"}});
  } catch(error) {return errorResponse(error);}
}
