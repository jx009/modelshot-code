import { Directory } from "@/components/seo/Library";
import { searchCatalog } from "@/lib/server/search-catalog";
import { searchListing } from "@/lib/server/search-listing";
import { renderedGallery } from "@/lib/server/public-gallery";
import { inspirationImage } from "@/lib/inspiration/presentation";

export async function generateMetadata(props) {
  return (await searchListing("guides",props)).meta;
}
export default async function Page(props) {
  const {locale,page,more,rows:guides}=await searchListing("guides",props);
  const catalog=await searchCatalog();
  const images=guides.some(item=>item.cover) ? (await renderedGallery()).items : [];
  const entries=guides.map(({slug,title,summary,cover})=>{
    const item=images.find(row=>row.id===cover);
    return {title,description:summary,href:"/guides/"+slug,image:item && (item.thumbnailUrl||inspirationImage(item))};
  });
  return <Directory section="guides" catalog={catalog} entries={entries} locale={locale} page={page} more={more}/>;
}
