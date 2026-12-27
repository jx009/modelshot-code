import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Directory } from "@/components/seo/Library";
import { sectionMeta } from "@/lib/seo/catalog";
import { searchCatalog } from "@/lib/server/search-catalog";

export async function generateMetadata({ params }) {
  return sectionMeta("templates", (await params).locale);
}

export default async function Page({ params }) {
  await connection();
  const catalog = await searchCatalog();
  if (!catalog.groups.length) notFound();
  return <Directory section="templates" locale={(await params).locale} catalog={catalog}/>;
}
