import GalleryPreview from "@/components/discover/GalleryPreview";
import { routeMetadata } from "@/lib/seo/metadata";
import { galleryPreview, renderedGallery } from "@/lib/server/public-gallery";

export const revalidate = 300;

export async function generateMetadata({ params }) { return routeMetadata(params, ""); }

// 首页主体由 CreativePages 常驻渲染；这里只直出作品列表，放进灵感区作为加载前的内容，
// 让不执行脚本的爬虫也能找到每个作品页。
export default async function HomePage({ params }) {
  const { locale } = await params;
  const { items, layout } = await renderedGallery();
  return <GalleryPreview items={galleryPreview(items, locale)} layout={layout} zh={locale !== "en"} />;
}
