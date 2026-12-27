import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Trail } from "@/components/seo/Library";
import JsonLd from "@/components/seo/JsonLd";
import Link from "@/components/ui/NavigationLink";
import { localMetadata, sectionInfo } from "@/lib/seo/catalog";
import { absoluteUrl, localeUrl } from "@/lib/seo/site";
import { breadcrumbs } from "@/lib/seo/structured-data";
import { publicFilm, filmMedia } from "@/lib/server/published-films";
import s from "@/components/seo/library.module.css";

async function resolve(params) {
  await connection();
  const {locale,id}=await params, film=await publicFilm(locale,id);
  if(!film) notFound();
  return {locale,film,path:"/watch/"+id,poster:filmMedia(id,"cover.jpg"),src:filmMedia(id)};
}
export async function generateMetadata({params}) {
  const {locale,film,path,poster,src}=await resolve(params);
  const meta=localMetadata({locale,path,title:film.title,description:film.summary,image:{url:absoluteUrl(poster),alt:film.title}});
  meta.openGraph={...meta.openGraph,type:"video.other",videos:[{url:absoluteUrl(src),type:"video/mp4"}]};
  return meta;
}
export default async function Page({params}) {
  const {locale,film,path,poster,src}=await resolve(params);
  const trail=[[sectionInfo("watch",locale).title,"/watch"]], zh=locale==="zh";
  return <main className={s.page}>
    <JsonLd data={{"@context":"https://schema.org","@graph":[
      {"@type":"VideoObject",name:film.title,description:film.summary,uploadDate:film.publishedAt.toISOString(),url:localeUrl(locale,path),
        thumbnailUrl:absoluteUrl(poster),contentUrl:absoluteUrl(src),inLanguage:locale,transcript:film.transcript||undefined},
      breadcrumbs(locale,[...trail,[film.title,path]])]}}/>
    <Trail locale={locale} rows={trail}/>
    <article className={s.article}>
      <h1>{film.title}</h1>
      <video className={s.player} aria-label={film.title} controls playsInline preload="metadata" poster={poster} src={src}/>
      <p>{film.summary}</p>
      <Link className={s.cta} href={"/tools/"+film.tool}>{zh?"用同款工具创作":"Create with the same tool"}</Link>
      {film.transcript && <><h2>{zh?"逐字稿":"Transcript"}</h2><p>{film.transcript}</p></>}
    </article>
  </main>;
}
