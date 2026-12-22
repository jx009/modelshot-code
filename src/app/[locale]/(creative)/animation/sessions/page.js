import AnimationSessions from "@/components/animation/AnimationSessions";
import { routeMetadata } from "@/lib/seo/metadata";

export async function generateMetadata({ params }) { return routeMetadata(params, "/animation"); }

export default function AnimationSessionsPage() {
  return <AnimationSessions />;
}
