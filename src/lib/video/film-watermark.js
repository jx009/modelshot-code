import { brandRects } from "../brand-mark.js";

// Only static brand geometry enters this markup. Keep it independent of scene
// transforms, the SMIL root, external requests and the clip's playback clock.
const bars = brandRects.map(rect =>
  '<rect ' + Object.entries(rect).map(([key, value]) => `${key}="${value}"`).join(" ") + '/>'
).join("");

export const filmWatermark = `<svg data-film-watermark aria-hidden="true" focusable="false" viewBox="0 0 160 38" xmlns="http://www.w3.org/2000/svg"
  style="display:block;position:fixed;inset:var(--film-mark-inset,auto 2.2% 1.65% auto);width:min(15.5vmin,10.5vmax,14vw);height:auto;z-index:301;pointer-events:none;user-select:none;overflow:visible;color:var(--film-mark-ink,#fff);opacity:var(--film-mark-opacity,.62);filter:drop-shadow(0 1px 1px var(--film-mark-edge,#0009))"
  fill="currentColor" stroke="var(--film-mark-edge,#0009)" paint-order="stroke fill">
  <g transform="translate(1 1) scale(.225)" stroke-width="6">${bars}</g>
  <text x="54" y="28.5" font-size="26" font-weight="700" stroke-width="1.4" font-family="PingFang SC,Microsoft YaHei,Noto Sans CJK SC,sans-serif" lang="zh-CN">来塔绘梦</text>
</svg>`;

// Choose a single corner for the entire cut, including spliced pieces. The
// largest mark and its margins fit in a 17% × 6% box on every supported ratio.
export function filmWatermarkStyle(shots, paper) {
  const lowCaptions = shots.some(shot => shot.chunks.some(cue =>
    (cue.style || shot.captionStyle)?.bottom < 6
  ));
  const upper = shots[0]?.guide ? 12.5 : 1.65;
  const corners = [
    { x: 83, y: 94, inset: "auto 2.2% 1.65% auto" },
    { x: 0, y: 94, inset: "auto auto 1.65% 2.2%" },
    { x: 83, y: upper, inset: `${upper}% 2.2% auto auto` },
    { x: 0, y: upper, inset: `${upper}% auto auto 2.2%` },
  ];
  const choices = lowCaptions ? corners.slice(2) : corners;
  const layers = shots.flatMap(shot => shot.overlays);
  const corner = choices.find(({ x, y }) => !layers.some(layer =>
    layer.x < x + 17 && layer.x + layer.w > x && layer.y < y + 6 && layer.y + layer.h > y
  )) || choices[0];
  let style = `--film-mark-inset:${corner.inset};`;
  // A stable paper tone avoids flicker during fades and fast pans. A fine
  // contrasting edge keeps the mark visible over art and unknown backgrounds.
  if (typeof paper === "string" && /^#[0-9a-f]{6}$/i.test(paper)) {
    const [r,g,b] = paper.slice(1).match(/../g).map(hex => parseInt(hex,16));
    if (r*.299 + g*.587 + b*.114 >= 160) {
      style += "--film-mark-ink:#25232b;--film-mark-opacity:.46;--film-mark-edge:#fffc;";
    }
  }
  return style;
}
