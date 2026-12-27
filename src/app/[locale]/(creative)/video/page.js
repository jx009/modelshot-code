import VideoEntry from "@/components/video/VideoEntry";
import { routeMetadata } from "@/lib/seo/metadata";
import { publicAccess } from "@/lib/server/search-catalog";

export async function generateMetadata({ params }) {
  const meta = await routeMetadata(params, "/video");
  return (await publicAccess()).video ? meta : { title: meta.title, robots: { index: false, follow: true } };
}

export default function VideoPage() { return <VideoEntry />; }
