import { requireUser } from "@/lib/require-user";
import { getCreationEnv, assertCreationAccess } from "@/lib/creation/access";
import AnimationPlayer from "./AnimationPlayer.jsx";

export default async function AnimationPlayerPage({ searchParams }) {
  const user = await requireUser();
  const env = await getCreationEnv(user.id);
  assertCreationAccess(env, { kind: "animation" });

  const { runId } = await searchParams;

  return <AnimationPlayer runId={runId} />;
}
