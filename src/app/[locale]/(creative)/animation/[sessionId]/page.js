import AnimationStudio from "@/components/animation/AnimationStudio";
import { routeMetadata } from "@/lib/seo/metadata";

export async function generateMetadata({ params }) { return routeMetadata(params, "/animation"); }

export default async function AnimationStudioPage({ params }) {
  const { sessionId } = await params;
  return <AnimationStudio key={sessionId} sessionId={sessionId} />;
}
