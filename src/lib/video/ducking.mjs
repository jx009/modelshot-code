// Shared by Web Audio, the self-contained HTML player and the isolated renderer.
// Times are seconds. Only sustained beds should bridge a pause in narration.
export const musicDuck = Object.freeze({attack:0.5,hold:0.3,release:1.35,bridge:3.25,depth:0.62});
export const effectDuck = Object.freeze({attack:0.12,hold:0,release:0.24,bridge:0.36,depth:0.62});

export function duckProfile(kind) {
  return kind==="music" || kind==="score" ? musicDuck : effectDuck;
}
