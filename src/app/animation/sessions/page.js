import { requireUser } from "@/lib/require-user";
import { getCreationEnv, assertCreationAccess } from "@/lib/creation/access";
import AnimationSessions from "./AnimationSessions.jsx";

export default async function AnimationSessionsPage() {
  const user = await requireUser();
  const env = await getCreationEnv(user.id);
  assertCreationAccess(env, { kind: "animation" });

  return <AnimationSessions />;
}
