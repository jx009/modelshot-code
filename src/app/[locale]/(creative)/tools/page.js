import { connection } from "next/server";

import { Directory } from "@/components/seo/Library";
import { sectionMeta } from "@/lib/seo/catalog";
import { searchCatalog } from "@/lib/server/search-catalog";

export async function generateMetadata({ params }) {
  return sectionMeta("tools", (await params).locale);
}

export default async function Page({ params }) {
  await connection();
  const catalog = await searchCatalog();
  return <Directory section="tools" locale={(await params).locale} catalog={catalog}/>;
}
