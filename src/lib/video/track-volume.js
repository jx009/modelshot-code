export const volumeFields = {voice:"voiceVolume", score:"scoreVolume", music:"volume", effects:"fxVolume"};

export function audioLane(track) {
  return track.kind==="speech" ? "voice" : track.kind || (track.loop ? "music" : "voice");
}

// Published tracks already include their saved level, clip gain and any take
// gain. Change only the lane's contribution when auditioning an edit.
export function trackVolumes(saved, draft, preview) {
  const levels={}, ratios={};
  for (const [lane,key] of Object.entries(volumeFields)) {
    const base=saved?.[key] ?? (saved && lane==="music" ? .18 : 1);
    const level=preview?.[lane] ?? draft?.[key] ?? base;
    levels[lane]=level;
    ratios[lane]=base>0 ? level/base : 0;
  }
  return {levels,ratios};
}
