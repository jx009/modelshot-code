// Shared by the management forms and the server validators.
export const DEFAULT_VIDEO_CONCURRENCY = 3;
export const MAX_VIDEO_CONCURRENCY = 32;
export const VIDEO_LANES = ["script", "visual", "voice"];
export const DEFAULT_VIDEO_LIMITS = Object.freeze({
  total: DEFAULT_VIDEO_CONCURRENCY,
  script: DEFAULT_VIDEO_CONCURRENCY,
  visual: DEFAULT_VIDEO_CONCURRENCY,
  voice: DEFAULT_VIDEO_CONCURRENCY,
  perUser: DEFAULT_VIDEO_CONCURRENCY,
});

export function effectiveVideoLimit(config) {
  return Math.min(config.total, VIDEO_LANES.reduce((sum, lane) => sum + config[lane], 0));
}
