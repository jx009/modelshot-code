import SharedFilm from "./SharedFilm";
import { connection } from "next/server";
import { videoEntryVisible } from "@/lib/creation/video-access";

export async function generateMetadata({ params }) {
  const { locale } = await params;
  const zh = locale === "zh";
  const title = zh ? "来塔绘梦 · 视频作品" : "A film made with Letai Draw";
  const description = zh ? "朋友分享了一条视频，打开即可观看。" : "A friend shared a video with you. Watch without signing in.";
  return { title, description, openGraph: { title, description, images: [{ url: `/og/${zh ? "zh" : "en"}`, width: 1200, height: 630, type: "image/jpeg", alt: title }] }, referrer: "same-origin", robots: { index: false, follow: false } };
}

// Outside the creative workspace: no project load, access gate or prompt data.
export default async function SharePage({ params }) {
  await connection();
  const { locale } = await params;
  return <SharedFilm locale={locale} canCreate={await videoEntryVisible().catch(() => false)} />;
}
