import VideoEntry from "@/components/video/VideoEntry";
import { routeMetadata } from "@/lib/seo/metadata";

export async function generateMetadata({ params }) { return routeMetadata(params, "/video"); }

export default function VideoPage() { return <VideoEntry />; }
