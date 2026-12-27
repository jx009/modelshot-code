import { ArrowUpRight, ChevronRight } from "lucide-react";
import Link from "@/components/ui/NavigationLink";
import { styleArtwork } from "@/lib/video/style-art";
import { names, sectionInfo, collectionGraph, groupCopy, listingPath } from "@/lib/seo/catalog";
import { featureLink, FEATURE_LINKS } from "@/lib/seo/feature-links";
import { toolText, videoTools } from "@/lib/seo/video-tools";
import { templateExamples } from "@/lib/seo/template-examples";
import { styleRules } from "@/lib/video/style-catalog";
import { studyDesign } from "@/components/animation/style-studies";
import { breadcrumbs } from "@/lib/seo/structured-data";
import { pageMetadata } from "@/lib/seo/metadata";
import JsonLd from "./JsonLd";
import Preview from "./Preview";
import StartVideo from "./StartVideo";
import s from "./library.module.css";

export function Trail({locale, rows = []}) {
  return <nav className={s.trail} aria-label={locale === "en" ? "Breadcrumb" : "面包屑"}>
    <Link href="/">{locale === "en" ? "Home" : "首页"}</Link>
    {rows.map(([name,path]) => <span key={path}><ChevronRight size={14}/><Link href={path}>{name}</Link></span>)}
  </nav>;
}

export function Grid({ rows, locale }) {
  return <div className={s.grid}>{rows.map(({href, title, description, item, image}) => <Link href={href} key={href} className={s.card}>
    {item && <Art item={item}/>}
    {image && <span className={s.cover} style={{ backgroundImage: 'url("' + image + '")' }}/>}
    <span className={s.cardTitle}>{title}<ArrowUpRight size={18} /></span>
    {description && <span className={s.description}>{description}</span>}
  </Link>)}</div>;
}

function Art({item}) {
  const art = styleArtwork(item.id,item);
  // Geometry is authored in style-art.js, which validates all three palette values.
  return art ? <svg aria-hidden="true" className={s.art} viewBox="0 0 160 90" style={{background:item.paper}}
    dangerouslySetInnerHTML={{ __html: art.base + art.actor + art.sample + art.sampleActor }}/> : null;
}

const findGroup = (groups,id) => groups.find(g => g.id === id);
export function styleRows(styles, locale) {
  return styles.map(item => ({ href:"/templates/"+item.id, title:item[locale], item }));
}
function groupRows({groups, styles},locale) {
  return groups.map(group => ({
    title: group[locale], href: "/templates/"+group.id,
    description: groupCopy[group.id][locale === "en" ? 1 : 0],
    item: styles.find(item => item.group === group.id),
  }));
}
function toolRows(catalog, locale) {
  return videoTools.map(tool => ({ href:"/tools/"+tool.slug, ...toolText(tool,locale),
    item: catalog.styles.find(item=>item.id===tool.style) }));
}
export function Directory({section, catalog, locale, entries, children, page=1, more=false}) {
  const zh = locale === "zh";
  const info = sectionInfo(section,locale,page);
  const basics = FEATURE_LINKS.map(item => featureLink(item,locale)).map(row => ({...row,description:row.summary}));
  const rows = entries || (section === "templates" ? groupRows(catalog,locale) : [
    ...(catalog.animation ? toolRows(catalog,locale) : []), ...basics,
  ]);
  return <main className={s.page}>
    <JsonLd data={collectionGraph(locale,info.path,info.title,rows)}/>
    <Trail locale={locale}/>
    <header className={s.header} data-enter=""><h1>{info.title}</h1><p>{info.description}</p></header>
    {children}
    <Grid rows={rows} locale={locale}/>
    {(page>1 || more) && <nav className={s.pager} aria-label={zh?"分页":"Pages"}>
      {page>1 && <Link href={listingPath(section,page-1)} rel="prev">{zh?"上一页":"Previous"}</Link>}
      <span aria-current="page">{zh?"第 "+page+" 页":"Page "+page}</span>
      {more && <Link href={listingPath(section,page+1)} rel="next">{zh?"下一页":"Next"}</Link>}
    </nav>}
    <nav className={s.next}>
      {["tools",...(catalog.groups.length ? ["templates"] : []),"guides", ...(catalog.animation ? ["watch"] : [])].filter(key=>key!==section).map(key =>
        <Link key={key} href={"/"+key}>{names[key][zh?0:1]} <ArrowUpRight size={16}/></Link>)}
    </nav>
  </main>;
}

const rootTrail = (section, locale) => [[sectionInfo(section,locale).title, "/"+section]];
const styleById = (catalog, id) => catalog.styles.find(item=>item.id===id);
export function findPage(catalog, section, slug, locale) {
  if (!catalog.animation) return null;
  const zh = locale === "zh", path = "/"+section+"/"+slug;
  const trail = rootTrail(section, locale);
  if (section === "tools") {
    const tool = videoTools.find(row=>row.slug===slug);
    if (!tool) return null;
    return { ...toolText(tool,locale), path, trail, tool, item:styleById(catalog,tool.style) };
  }
  const group = findGroup(catalog.groups,slug);
  if (group) return { path, group, trail, title:group[locale]+(zh?"视频模板":" video templates"), description:groupCopy[group.id][zh?0:1] };
  const item = styleById(catalog,slug);
  if (!item) return null;
  const parent = findGroup(catalog.groups,item.group);
  const rule = styleRules.find(row=>row.id===slug);
  const study = studyDesign(slug);
  const title = zh ? item.zh+" · "+parent.zh+"动画模板" : item.en+" – "+parent.en+" animation template";
  const description = zh ? "用「"+study.heading+"」预览"+item.zh+"。"+rule.motion+"，"+rule.camera+"。" :
    templateExamples[item.id];
  return { path, trail:[...trail,[parent[locale],"/templates/"+parent.id]], title, description, item, rule, study, parent };
}

export function libraryMeta(page,locale) {
  return pageMetadata({locale, path:page.path, title:page.title, description:page.description});
}

export function LibraryDetail({page, locale, catalog}) {
  const { title, path, description, trail, group, item, tool, sample, check, rule, study, parent }=page;
  const zh=locale==="zh", t=(cn,en)=>zh?cn:en;
  const groupId = group?.id || item?.group;
  const related = catalog.styles.filter(row=>row.group===groupId && row.id!==item?.id);
  const rows=styleRows(related,locale);
  const graph = group ? collectionGraph(locale,path,title,rows,trail) : { "@context":"https://schema.org","@graph":[
    breadcrumbs(locale,[...trail,[title,path]]),
    { "@type":tool ? "WebApplication" : "CreativeWork", name:title, description,
      url:libraryMeta(page,locale).alternates.canonical,
      ...(tool ? { operatingSystem:"Web", applicationCategory:"MultimediaApplication" } : { genre:parent[locale] }) },
  ]};
  const links = tool ? toolRows(catalog,locale).filter(row=>row.href!==path && (row.item?.group===item?.group || ["article-to-video","script-to-video","science-video"].includes(row.href.split("/").pop()))).slice(0,3) : [];
  return <main className={s.page}>
    <JsonLd data={graph}/>
    <Trail rows={trail} locale={locale}/>
    {group ? <><header className={s.header} data-enter=""><h1>{title}</h1><p>{description}</p></header><Grid rows={rows} locale={locale}/></>
      : <><section data-enter="" className={s.hero}>
        <div><h1>{title}</h1><p>{description}</p>
          <StartVideo zh={zh} kind={tool?.kind} styleId={item?.id} sample={sample} writing={tool?.writing}/>
        </div>
        {item ? <Preview item={item} zh={zh}><Art item={item}/></Preview> : <blockquote>{sample}</blockquote>}
      </section>
      <section className={s.notes}>
        <h2>{tool?t("制作建议","Production notes"):t("分镜设计","Scene direction")}</h2>
        {tool ? <div><p>{check}</p><p>{sample}</p>
          {item && <Link href={"/templates/"+item.id}>{t("查看模板","Explore template")} · {item[locale]} <ArrowUpRight size={16}/></Link>}
        </div> : <div><p>{zh ? rule.anchor+"。"+rule.check+"。" : groupCopy[item.group][1]}</p>
          <p>{zh ? "竖屏构图建议："+parent.portrait+"。" : "The sample animation has Chinese labels. Choose this style to apply its visual treatment to your own script in the studio."}</p>
          {zh && <p>示例内容 · {study.heading} — {study.items.map(row=>row.label).join(" / ")}</p>}
        </div>}
      </section>
      {rows.length>0 && <section className={s.related}><h2>{t("相近风格","Related styles")}</h2><Grid rows={rows.slice(0,3)} locale={locale}/></section>}
      </>}
    <nav className={s.next}>{links.map(row=><Link key={row.href} href={row.href}>{row.title} <ArrowUpRight size={16}/></Link>)}
      <Link href={tool?"/guides":"/tools"}>{(tool?names.guides:names.tools)[zh?0:1]} <ArrowUpRight size={16}/></Link>
    </nav>
  </main>;
}
