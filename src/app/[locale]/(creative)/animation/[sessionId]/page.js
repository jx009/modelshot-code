import AnimationStudio from "@/components/animation/AnimationStudio";

export default async function AnimationStudioPage({ params }) {
  const { sessionId } = await params;
  return <AnimationStudio key={sessionId} sessionId={sessionId} />;
}
