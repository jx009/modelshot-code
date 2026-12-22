import CreativePages, { CreativePageContent } from "@/components/discover/CreativePages";
import JsonLd from "@/components/seo/JsonLd";
import { siteGraph } from "@/lib/seo/structured-data";

export default async function CreativeLayout({ children, params }) {
  const { locale } = await params;
  return <>
    <JsonLd data={siteGraph(locale)} />
    <CreativePages><CreativePageContent>{children}</CreativePageContent></CreativePages>
  </>;
}
