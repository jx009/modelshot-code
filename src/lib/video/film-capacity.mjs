// The editor, API and the isolated 24 fps renderer must agree on the cost
// of one export job. Build both images with the same frame budget. The
// upper guard keeps even two full PCM stems within bounded allocations.
export const FILM_FPS=24;
export const ANIMATION_MEDIA_BYTES=16000000;
export const MAX_SVG_SECONDS=120;
export const MIN_SHOT_SECONDS=.5;
const requested=Number(process.env.NEXT_PUBLIC_ANIMATION_FRAME_BUDGET);
const frameBudget=Number.isSafeInteger(requested) && requested>=MAX_SVG_SECONDS*FILM_FPS
  ? requested : 14400;
export const SCORE_RATE=24000;
const samplesPerStem=Math.floor((64*1024*1024-44)/2);
export const MAX_FILM_SECONDS=Math.floor(Math.min(frameBudget/FILM_FPS,samplesPerStem/SCORE_RATE));
export const TIMELINE_SLOTS=Math.floor(MAX_FILM_SECONDS/MIN_SHOT_SECONDS);
