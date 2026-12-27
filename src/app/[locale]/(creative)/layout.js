import CreativePages, { CreativePageContent } from "@/components/discover/CreativePages";
import JsonLd from "@/components/seo/JsonLd";
import { siteGraph } from "@/lib/seo/structured-data";
import { searchCatalog } from "@/lib/server/search-catalog";
import { PublicCatalogProvider } from "@/components/seo/SearchLinks";

export default async function CreativeLayout({ children, params }) {
  const { locale } = await params;
  const catalog = await searchCatalog().catch(() => null);
  return <>
    <JsonLd data={siteGraph(locale)} />
    <PublicCatalogProvider value={{animation: Boolean(catalog?.animation), templates: Boolean(catalog?.groups.length)}}>
      <CreativePages><CreativePageContent>{children}</CreativePageContent></CreativePages>
    </PublicCatalogProvider>
  </>;
}
