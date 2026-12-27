import { listedGuides } from "@/lib/server/seo-guides";
import { filmMedia, publicFilms } from "@/lib/server/published-films";
import { localeUrl, absoluteUrl } from "@/lib/seo/site";
import { routing } from "@/i18n/routing";

const xml = text => String(text).replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,"")
  .replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;");

export async function GET() {
  const rows=[];
  for (const locale of routing.locales) {
    const guides=await listedGuides(locale);
    for (const row of guides) {
      const changed=row.updatedAt && new Date(Math.max(row.updatedAt,row.publishAt)).toISOString();
      rows.push("<url><loc>"+xml(localeUrl(locale,"/guides/"+row.slug))+"</loc>"+(changed?"<lastmod>"+changed+"</lastmod>":"")+"</url>");
    }
    const films=await publicFilms(locale,{take:5000});
    if(films.length) rows.push("<url><loc>"+xml(localeUrl(locale,"/watch"))+"</loc></url>");
    for (const film of films) rows.push([
      "<url><loc>",xml(localeUrl(locale,"/watch/"+film.id)),"</loc><video:video>",
      "<video:thumbnail_loc>",xml(absoluteUrl(filmMedia(film.id,"cover.jpg"))),"</video:thumbnail_loc>",
      "<video:title>",xml(film.title),"</video:title><video:description>",xml(film.summary),"</video:description>",
      "<video:content_loc>",xml(absoluteUrl(filmMedia(film.id))),"</video:content_loc>",
      "<video:publication_date>",film.publishedAt.toISOString(),"</video:publication_date></video:video></url>",
    ].join(""));
  }
  return new Response('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">\n'+rows.join("\n")+"\n</urlset>",{
    headers:{"Content-Type":"application/xml; charset=utf-8","Cache-Control":"no-store"},
  });
}
