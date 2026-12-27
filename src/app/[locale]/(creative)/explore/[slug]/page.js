import { notFound } from "next/navigation";
import { caseImage, getCase } from "@/lib/commerce/catalog";
import { inspirationImage, inspirationLabel } from "@/lib/inspiration/presentation";
import CaseDetail from "@/components/discover/CaseDetail";
import InspirationDetail from "@/components/discover/InspirationDetail";
import JsonLd from "@/components/seo/JsonLd";
import { pageMetadata } from "@/lib/seo/metadata";
import { absoluteUrl } from "@/lib/seo/site";
import { workGraph } from "@/lib/seo/structured-data";
import { deliveredPublicGallery } from "@/lib/server/inspiration-cache";
import Link from "@/components/ui/NavigationLink";
import { mixInspirationItems } from "@/lib/inspiration/display-order";
import s from "@/components/seo/library.module.css";

// 作品详情只依赖公开配置：首次访问时生成并缓存 5 分钟，管理端修改后最长 5 分钟生效。
// 必须返回空数组，否则该路由会退回每次请求都重新渲染。
export const revalidate = 300;
export function generateStaticParams() { return []; }

async function findWork(slug) {
  const {items} = await deliveredPublicGallery();
  const item = items.find(entry => entry.id === slug);
  return item ? { item, items } : { legacy: getCase(slug), items };
}

/** 两种作品统一成搜索结果需要的字段。 */
function describe({ item, legacy }, locale) {
  const zh = locale !== "en";
  if (item) return {
    name: zh ? item.title : item.titleEn || item.title,
    label: zh ? `${inspirationLabel(item)} AI 提示词` : `${inspirationLabel(item, false)} AI prompt`,
    description: (zh ? item.description : item.descriptionEn || item.description) || item.prompt,
    image: inspirationImage(item), thumbnail: item.thumbnailUrl, size: item.size,
  };
  return { name: zh ? legacy.title : legacy.en, label: zh ? legacy.label : legacy.labelEn, description: zh ? legacy.brief : legacy.briefEn, image: caseImage(legacy) };
}

export async function generateMetadata({ params }) {
  const { locale, slug } = await params;
  const work = await findWork(slug);
  if (!work.item && !work.legacy) return {};
  const { name, label, description, image, size } = describe(work, locale);
  const [width, height] = (size || "").split("x").map(Number);
  return pageMetadata({
    locale, path: `/explore/${slug}`, title: `${name} - ${label}`, description,
    image: { url: absoluteUrl(image), alt: name, ...(width > 0 && height > 0 ? { width, height } : {}) },
  });
}

export default async function CasePage({ params }) {
  const { locale, slug } = await params;
  const work = await findWork(slug);
  if (!work.item && !work.legacy) notFound();
  const related = mixInspirationItems(work.items.filter(row => row.id !== slug && row.category === (work.item?.category || "commerce"))).slice(0,4);
  return <>
    <JsonLd data={workGraph({ locale, path: `/explore/${slug}`, ...describe(work, locale) })} />
    {work.item ? <InspirationDetail item={work.item} /> : <CaseDetail item={work.legacy} />}
    {related.length > 0 && <section className={s.page}><h2>{locale==="en"?"More in this category":"同类作品"}</h2>
      <nav className={s.next}>{related.map(row => <Link key={row.id} href={"/explore/"+row.id}>{locale==="en"?row.titleEn||row.title:row.title}</Link>)}</nav>
    </section>}
  </>;
}
