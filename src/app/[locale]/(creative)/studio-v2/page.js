import StudioWorkbench from "@/components/studio/StudioWorkbench";
import { IMAGE_SIZES } from "@/lib/studio/image-size";
import { routeMetadata } from "@/lib/seo/metadata";

export async function generateMetadata({ params }) { return routeMetadata(params, "/studio-v2"); }

export default async function StudioPage({ searchParams }) { const q = await searchParams; return <StudioWorkbench initialSize={IMAGE_SIZES.includes(q.size) ? q.size : "1024x1024"} initialCount={["1", "2", "3", "4"].includes(q.count) ? Number(q.count) : 1} initialFixed={typeof q.fixed === "string" ? q.fixed.slice(0,1600) : ""} initialDocument={typeof q.document === "string" ? q.document : ""} initialPrompt={typeof q.prompt === "string" ? q.prompt.slice(0, 4000) : ""} initialProvider={typeof q.provider === "string" ? q.provider.slice(0, 128) : ""} initialMode={q.mode === "quick" ? "quick" : "chat"} />; }
