// Shared by the site header and the self-contained video player (176 × 160).
export const brandRects = [
  { width: 65.4884 },
  { x: 77.767, width: 36.8372, fill: "#FF5C1A" },
  { y: 61.395, width: 126.8837 },
  { y: 122.791, width: 176 },
].map(rect => ({ ...rect, height: 36.8372, rx: 10.2326 }));
