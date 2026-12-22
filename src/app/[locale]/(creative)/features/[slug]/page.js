import { notFound } from "next/navigation";
import FeaturePage from "@/components/seo/FeaturePage";
import JsonLd from "@/components/seo/JsonLd";
import { FEATURE_LINKS, featureLink } from "@/lib/seo/feature-links";
import { getFeature } from "@/lib/seo/features";
import { pageMetadata } from "@/lib/seo/metadata";
import { featureGraph } from "@/lib/seo/structured-data";
import { galleryPreview, renderedGallery } from "@/lib/server/public-gallery";

export const revalidate = 300;
export const dynamicParams = false;
export function generateStaticParams() { return FEATURE_LINKS.map(({ slug }) => ({ slug })); }

export async function generateMetadata({ params }) {
  const { locale, slug } = await params;
  const feature = getFeature(slug, locale);
  if (!feature) return {};
  return pageMetadata({ locale, path: `/features/${slug}`, title: feature.title, description: feature.description });
}

export default async function Page({ params }) {
  const { locale, slug } = await params;
  const feature = getFeature(slug, locale);
  if (!feature) notFound();
  const { items } = await renderedGallery();
  const works = galleryPreview(items.filter(item => item.category === feature.category), locale).slice(0, 8);
  const others = FEATURE_LINKS.filter(item => item.slug !== slug).map(item => featureLink(item, locale));
  return <>
    <JsonLd data={featureGraph({ locale, path: `/features/${slug}`, name: feature.heading, description: feature.description, faq: feature.faq })} />
    <FeaturePage feature={feature} works={works} others={others} zh={locale !== "en"} />
  </>;
}
