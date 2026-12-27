import { cache } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { guideBySlug } from "@/lib/server/seo-guides";
import { builtinGuides } from "@/lib/seo/guides";
import { renderedGallery } from "@/lib/server/public-gallery";
import { inspirationImage } from "@/lib/inspiration/presentation";
import InspirationImage from "@/components/discover/InspirationImage";
import { absoluteUrl, localeUrl } from "@/lib/seo/site";
import { breadcrumbs } from "@/lib/seo/structured-data";
import { pageMetadata } from "@/lib/seo/metadata";
import { localMetadata, sectionInfo } from "@/lib/seo/catalog";
import { Trail } from "@/components/seo/Library";
import JsonLd from "@/components/seo/JsonLd";
import Link from "@/components/ui/NavigationLink";
import s from "@/components/seo/library.module.css";

const read=cache(async(locale,slug)=>{
  await connection();
  const guide=await guideBySlug(locale,slug);
  if(!guide) notFound();
  const item=guide.cover && (await renderedGallery()).items.find(row=>row.id===guide.cover);
  const image=item?{url:absoluteUrl(inspirationImage(item)),alt:locale==="en"?item.titleEn||item.title:item.title}:undefined;
  return {guide,path:"/guides/"+slug,image,item};
});
export async function generateMetadata({params}) {
  const {locale,slug}=await params, {guide,path,image}=await read(locale,slug);
  const meta=builtinGuides.some(row=>row.slug===slug) ? pageMetadata : localMetadata;
  return meta({locale,path,title:guide.title,description:guide.summary,image});
}
export default async function Page({params}) {
  const {locale,slug}=await params, {guide,path,image,item}=await read(locale,slug);
  const [width,height]=item?.size?.split("x").map(Number)||[];
  const trail=[[sectionInfo("guides",locale).title,"/guides"]];
  return <main className={s.page}>
    <JsonLd data={{"@context":"https://schema.org","@graph":[
      {"@type":"Article",headline:guide.title,description:guide.summary,url:localeUrl(locale,path),
        inLanguage:locale,image:image?.url,datePublished:guide.publishAt?.toISOString(),
        dateModified:guide.updatedAt && new Date(Math.max(guide.publishAt,guide.updatedAt)).toISOString()},
      breadcrumbs(locale,[...trail,[guide.title,path]])]}}/>
    <Trail locale={locale} rows={trail}/>
    <article className={s.article} data-enter="">
      <h1>{guide.title}</h1>
      {guide.publishAt && <p><time dateTime={guide.publishAt.toISOString()}>{guide.publishAt.toLocaleDateString(locale==="zh"?"zh-CN":"en-US",{dateStyle:"long",timeZone:"UTC"})}</time></p>}
      <p>{guide.summary}</p>
      {image && <InspirationImage item={item} alt={image.alt} width={width||800} height={height||450} sizes="(max-width:900px) 94vw,800px"/>}
      {guide.body.split(/\r?\n\s*\r?\n/).map((block,i)=>{
        const [line,...rest]=block.split(/\r?\n/);
        return line.startsWith("## ") ? <section key={i}><h2>{line.slice(3)}</h2>{rest.length>0 && <p>{rest.join("\n")}</p>}</section> : <p key={i}>{block}</p>;
      })}
      <Link href={guide.tool} className={s.cta}>{locale==="zh"?"用这个方法开始创作":"Try this workflow"}</Link>
    </article>
  </main>;
}
