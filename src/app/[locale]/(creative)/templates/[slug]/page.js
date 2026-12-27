import { connection } from "next/server";
import { notFound } from "next/navigation";
import { findPage, libraryMeta, LibraryDetail } from "@/components/seo/Library";
import { searchCatalog } from "@/lib/server/search-catalog";

async function resolve(params) {
  await connection();
  const { locale, slug } = await params, catalog = await searchCatalog();
  const page = findPage(catalog, "templates", slug, locale);
  if (!page) notFound();
  return { page, locale, catalog };
}
export async function generateMetadata({params}) {
  const { page, locale } = await resolve(params);
  return libraryMeta(page, locale);
}
export default async function Page({params}) {
  return <LibraryDetail {...await resolve(params)}/>;
}
