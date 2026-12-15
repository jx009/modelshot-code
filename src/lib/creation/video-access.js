import { requireAdmin } from "../admin-auth.js";
import { AppError } from "../http.js";
import { getCreationAccessConfig } from "./access.js";

// Guest-facing surfaces (homepage, templates and direct URLs) must not infer
// access from client state. Keep the public path free of session lookups.
export async function videoEntryVisible() {
  if (!(await getCreationAccessConfig()).videoAdminOnly) return true;
  const { user } = await requireAdmin();
  return ["admin", "root"].includes(user?.role);
}

export async function requireVideoEntry() {
  if (!await videoEntryVisible()) throw new AppError("CREATION_NOT_ENABLED", 403);
}
