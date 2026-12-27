import GalleryPreview from "@/components/discover/GalleryPreview";
import { pageMetadata, routeMetadata } from "@/lib/seo/metadata";
import { publicAccess } from "@/lib/server/search-catalog";
import { galleryPreview, renderedGallery } from "@/lib/server/public-gallery";

export const revalidate = 300;

export async function generateMetadata({ params }) {
  if ((await publicAccess()).animation) return routeMetadata(params, "");
  const { locale } = await params;
  return pageMetadata({ locale, title: locale === "zh" ? "来塔绘梦 - AI 图片生成、电商套图与 PPT" : "Letai Draw - AI Images, Product Visuals and Slides",
    description: locale === "zh" ? "用来塔绘梦生成和编辑图片，将商品原图制作成主图、海报和详情页，或从主题与讲稿制作可编辑的 PPT。" : "Generate and edit images, create product photos and posters, or turn lecture notes into editable presentations." });
}

// 首页主体由 CreativePages 常驻渲染；这里只直出作品列表，放进灵感区作为加载前的内容，
// 让不执行脚本的爬虫也能找到每个作品页。
export default async function HomePage({ params }) {
  const { locale } = await params;
  const { items, layout } = await renderedGallery();
  return <GalleryPreview items={galleryPreview(items, locale)} layout={layout} zh={locale !== "en"} />;
}
