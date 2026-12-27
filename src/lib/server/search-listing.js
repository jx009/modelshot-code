import { cache } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { sectionInfo, sectionMeta, localMetadata } from "@/lib/seo/catalog";
import { listedGuides } from "./seo-guides";
import { publicFilms } from "./published-films";
import { publicAccess } from "./search-catalog";

const size = 24;

// Share one bounded read between the page and its metadata. A single extra
// row tells us whether to link to another page without a full count.
const read = cache(async (section, locale, page) => {
  const options = { skip: (page - 1) * size, take: size + 1 };
  if (section === "watch" && !(await publicAccess()).animation) notFound();
  const rows = section === "watch" ? await publicFilms(locale, options) : await listedGuides(locale, options);
  if (page > 1 && !rows.length) notFound();
  const info = sectionInfo(section, locale, page);
  // A second language can have a different number of films or articles.
  const meta = !rows.length ? { title: info.title, robots: { index: false, follow: true } } :
    section === "guides" && page === 1 ? sectionMeta(section, locale) : localMetadata({ locale, ...info });
  return { meta, locale, page, rows: rows.slice(0, size), more: rows.length > size };
});

export async function searchListing(section, { params, searchParams }) {
  await connection();
  const { locale } = await params;
  const value = (await searchParams)?.page ?? "1";
  if (typeof value !== "string" || !/^[1-9]\d{0,3}$/.test(value)) notFound();
  return read(section, locale, Number(value));
}
