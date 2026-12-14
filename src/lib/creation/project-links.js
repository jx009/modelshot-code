export function isCreationProject(row) { return row.source === "creation"; }
export function isAnimationProject(row) { return row.source === "animation"; }
export function isVideoProject(row) { return isAnimationProject(row) || (!isCreationProject(row) && ["video", "motion"].includes(row.kind)); }
export function projectIdentity(row) { return `${isAnimationProject(row) ? "animation" : isCreationProject(row) ? "creation" : "studio"}:${row.id}`; }
export function projectHref(row) {
  if (isAnimationProject(row)) return `/animation/${encodeURIComponent(row.id)}`;
  return isCreationProject(row) ? `/creation?project=${encodeURIComponent(row.id)}` : `/${["video", "motion"].includes(row.kind) ? "video" : row.kind === "commerce" ? "commerce" : "studio-v2"}?document=${encodeURIComponent(row.id)}`;
}
