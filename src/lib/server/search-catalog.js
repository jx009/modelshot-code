import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { getCreationAccessConfig } from "@/lib/creation/access";
import { animationChannelReady } from "@/lib/studio/animation-channels";
import { buildingSite } from "./build-phase";
import { animationStyles } from "@/lib/video/animation-styles";
import { styleGroups } from "@/lib/video/style-catalog";

// No session lookup or credentials in page props. Use the same first public
// channel as the new-project screen, and only artwork from the built-in set.
export const publicAccess = cache(async () => {
  if (buildingSite()) return { video: false, animation: false };
  const config = await getCreationAccessConfig();
  // Mirror /api/creation/capabilities for a regular visitor. Neither the root
  // override nor a restricted rollout should make a tool publicly indexable.
  const workspace = Boolean(config.workspace && !config.videoAdminOnly);
  const animation = Boolean(workspace && config.runs && config.animation);
  return { video: workspace && Boolean(config.video || config.motion || animation), animation };
});

export function publishedStyles(rows) {
  const configs = rows.flatMap(row => {
    // Unrelated providers in this table must not break the public sitemap.
    let config;
    try { config = JSON.parse(row.config || "{}"); } catch { return []; }
    return config?.studioCapability === "animation" && config.scope === "public" &&
      animationChannelReady({ ...config, kind: "openai", apiKey: config.apiKeyEnc }) ? [config] : [];
  });
  const primary = configs.find(item => item.studioDefault) || configs[0];
  if (!primary) return [];
  const presets = primary.animationStyles ?? animationStyles;
  if (!Array.isArray(presets)) return [];
  const enabled = new Map(presets.filter(item => typeof item?.id==="string" &&
    typeof item.zh==="string" && typeof item.en==="string" &&
    [item.paper,item.ink,item.accent].every(color=>/^#[a-f\d]{6}$/i.test(color))).map(item => [item.id, item]));
  return animationStyles.filter(item => enabled.has(item.id)).map(item => {
    const { zh, en, paper, ink, accent } = enabled.get(item.id);
    return { id: item.id, group: item.group, zh, en, paper, ink, accent };
  });
}

export const searchCatalog = cache(async () => {
  const access = await publicAccess();
  const styles = access.animation ? publishedStyles(await prisma.modelProvider.findMany({
    where: { isActive: true, kind: "openai" }, orderBy: [{ isDefault: "desc" }, { priority: "asc" }],
    select: { config: true },
  })) : [];
  const groups = styleGroups.filter(group => styles.some(item => item.group === group.id));
  return { ...access, styles, groups };
});
