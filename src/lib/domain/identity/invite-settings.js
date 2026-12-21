import { z } from "zod";
import { AppError } from "../../http.js";

export const settingsKey = "invite_program_v1";
const rate = z.number().int().min(0).max(10000);
export const inviteSettingsSchema = z.object({
  enabled: z.boolean(),
  creditRateBps: rate,
  commissionRateBps: rate,
  validityDays: z.number().int().min(0).max(3650),
  shareText: z.string().trim().max(1000).refine(text => !text || text.includes("{{inviteUrl}}")),
  description: z.string().trim().max(1500),
}).strict();

export const defaultInviteSettings = {
  enabled: true, creditRateBps: 1000, commissionRateBps: 1000, validityDays: 30,
  shareText: "", description: "",
};

export async function readInviteSettings(db) {
  const row = await db.systemConfig.findUnique({ where: { key: settingsKey }, select: { value: true } });
  if (!row) return defaultInviteSettings;
  const config = inviteSettingsSchema.safeParse(JSON.parse(row.value));
  if (!config.success) throw new AppError("INVALID_INVITE_SETTINGS", 500);
  return config.data;
}

export function inviteTerms(user, config) {
  const cash = user.role === "agent";
  const rateBps = cash
    ? user.agentCommissionRate == null ? config.commissionRateBps : Math.max(0, Math.min(10000, Math.round(user.agentCommissionRate * 10000)))
    : config.creditRateBps;
  return { cash, rateBps, enabled: config.enabled, validityDays: config.validityDays,
    description: config.description, shareText: config.shareText };
}
