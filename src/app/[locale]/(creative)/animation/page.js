import VideoEntry from "@/components/video/VideoEntry";
import { routeMetadata } from "@/lib/seo/metadata";

export async function generateMetadata({ params }) { return routeMetadata(params, "/animation"); }

export default async function AnimationPage({ searchParams }) {
  return <VideoEntry legacyKind={(await searchParams)?.kind === "svg" ? "svg" : "html"} />;
}
