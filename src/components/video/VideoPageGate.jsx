import { connection } from "next/server";
import { redirect } from "next/navigation";
import { videoEntryVisible } from "@/lib/creation/video-access";

export default async function VideoPageGate({ params, children }) {
  await connection();
  if (!await videoEntryVisible()) redirect(`/${(await params).locale}`);
  return children;
}
