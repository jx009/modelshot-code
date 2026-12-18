import { SINGLE_SHOT_ENTRY_ENABLED, STORYBOARD_ENTRY_ENABLED } from "../creation/launcher-items.js";

export const ANIMATION_RATIOS = ["16:9", "9:16", "1:1", "4:3"];
export const isAnimationMode = mode => mode === "html" || mode === "svg";

// Creation shortcuts follow the same visibility rules everywhere. Existing documents
// are opened by ID instead and never depend on the current launcher configuration.
export function videoModes(caps) {
  const modes = caps?.animation ? ["html", "svg"] : [];
  if (SINGLE_SHOT_ENTRY_ENABLED && caps?.video && caps.launcherVisibility?.video !== false) modes.push("video");
  if (STORYBOARD_ENTRY_ENABLED && caps?.motion && caps.launcherVisibility?.motion !== false) modes.push("motion");
  return modes;
}

export function videoDestination({ documentId, requested, preferred, modes }) {
  if (documentId) return /^[a-zA-Z0-9_-]{1,128}$/.test(documentId)
    ? { documentId, mode: requested === "motion" ? "motion" : "video" } : { error: "invalid" };
  if (requested && !modes.includes(requested)) return { error: "unavailable" };
  const mode = requested || (modes.includes(preferred) ? preferred : modes[0]);
  return mode ? { mode } : { error: "unavailable" };
}
