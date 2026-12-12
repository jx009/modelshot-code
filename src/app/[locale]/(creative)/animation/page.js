import AnimationHome from "@/components/animation/AnimationHome";

export default async function AnimationPage({ searchParams }) {
  return <AnimationHome initialKind={(await searchParams)?.kind === "svg" ? "svg" : "html"} />;
}
