import { requireUser } from "@/lib/require-user";
import { getCreationEnv, assertCreationAccess } from "@/lib/creation/access";
import AnimationWorkspace from "./AnimationWorkspace.jsx";

export default async function AnimationPage() {
  const user = await requireUser();
  const env = await getCreationEnv(user.id);
  assertCreationAccess(env, { kind: "animation" });

  return <AnimationWorkspace />;
}
