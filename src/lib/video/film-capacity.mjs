// The editor, API and the isolated 24 fps renderer must agree on the cost
// of one export job. Build both images with the same frame budget. The
// upper guard keeps even two full PCM stems within bounded allocations.
export const FILM_FPS=24;
export const ANIMATION_MEDIA_BYTES=16000000;
export const MAX_SVG_SECONDS=120;
export const MIN_SHOT_SECONDS=.5;
const ceiling=30*60;
const requested=Number(process.env.NEXT_PUBLIC_ANIMATION_FRAME_BUDGET);
const frameBudget=Number.isSafeInteger(requested) && requested>=MAX_SVG_SECONDS*FILM_FPS
  ? requested : ceiling*FILM_FPS;
export const SCORE_RATE=24000;
const samplesPerStem=Math.floor((64*1024*1024-44)/2);
// Keep the original sample bank and speech intact. Only the output of a
// generated score changes rate when mono 24 kHz would overflow one stem.
export const scoreRate=duration=>Math.round(duration*SCORE_RATE)<=samplesPerStem ? SCORE_RATE : 16000;
export const MAX_FILM_SECONDS=Math.floor(Math.min(frameBudget/FILM_FPS,ceiling));
export const TIMELINE_SLOTS=Math.floor(MAX_FILM_SECONDS/MIN_SHOT_SECONDS);

// Allow 160 kbps for each second of additional narration. Individual upload
// limits stay the same. The renderer also needs space for base64 and cues.
const bounded=seconds=>Math.min(MAX_FILM_SECONDS,Math.max(0,Number(seconds) || 0));
export const filmMediaBytes=seconds=>ANIMATION_MEDIA_BYTES+Math.ceil(Math.max(0,bounded(seconds)-600)*20000);
export const renderRequestBytes=seconds=>26000000+Math.ceil((filmMediaBytes(seconds)-ANIMATION_MEDIA_BYTES)*1.5);
// One isolated worker captures the frames serially. Retain an absolute
// deadline even if a stalled browser stops reporting progress entirely.
export const renderTimeoutMs=seconds=>Math.max(600000,120000+Math.ceil(bounded(seconds)*FILM_FPS)*100);
// Leave room below the 128 MB output guard for audio, indexing and muxing.
export function videoRateLimit(seconds,hasAudio) {
  if (seconds<=600) return [];
  const kbps=Math.floor(118000*8/bounded(seconds))-(hasAudio?192:0);
  return ["-maxrate",kbps+"k","-bufsize",kbps*2+"k"];
}
