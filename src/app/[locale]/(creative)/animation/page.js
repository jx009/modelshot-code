import VideoEntry from "@/components/video/VideoEntry";

export default async function AnimationPage({ searchParams }) {
  return <VideoEntry legacyKind={(await searchParams)?.kind === "svg" ? "svg" : "html"} />;
}
