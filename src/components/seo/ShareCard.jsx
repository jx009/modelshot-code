/* eslint-disable @next/next/no-img-element -- 这里是出图模板，不是网页，没有图片组件可用 */
// 分享图（1200×630）的版式。只给出图组件用：它只支持 flex 布局和行内样式，
// 所以这里不能用样式表、网格布局，也不能放交互。
export const CARD = { width: 1200, height: 630 };
export const TILE = { style: [262, 147], work: [262, 336], grid: [267, 150], hero: [550, 309] };

const alpha = (hex, amount) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${amount})`;
};
const svg = text => "data:image/svg+xml;base64," + Buffer.from(text).toString("base64");

// 站点标志：橙色圆角方块加三行白条，与网站图标一致。
const MARK = svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><rect width="256" height="256" rx="58" fill="#ff5c1a"/><g fill="#fff" transform="translate(40 48)"><rect width="65.5" height="36.8" rx="10.2"/><rect x="77.8" width="36.8" height="36.8" rx="10.2" opacity=".7"/><rect y="61.4" width="126.9" height="36.8" rx="10.2"/><rect y="122.8" width="176" height="36.8" rx="10.2"/></g></svg>');

// PPT 没有内置作品图，用一组示意幻灯片。
const DECK = svg('<svg xmlns="http://www.w3.org/2000/svg" width="550" height="476" viewBox="0 0 550 476">'
  + '<rect width="550" height="309" rx="18" fill="#f6f1e8"/><rect x="36" y="38" width="210" height="22" rx="6" fill="#1c1c1c"/>'
  + '<rect x="36" y="84" width="170" height="10" rx="5" fill="#b9b2a4"/><rect x="36" y="108" width="200" height="10" rx="5" fill="#b9b2a4"/><rect x="36" y="132" width="140" height="10" rx="5" fill="#b9b2a4"/>'
  + '<rect x="36" y="232" width="96" height="34" rx="17" fill="#ff5c1a"/>'
  + '<rect x="318" y="170" width="38" height="96" rx="6" fill="#d9d2c3"/><rect x="368" y="130" width="38" height="136" rx="6" fill="#d9d2c3"/><rect x="418" y="84" width="38" height="182" rx="6" fill="#ff5c1a"/><rect x="468" y="150" width="38" height="116" rx="6" fill="#d9d2c3"/>'
  + '<rect y="326" width="267" height="150" rx="14" fill="#1c1c1c"/><rect x="26" y="366" width="150" height="16" rx="5" fill="#ffffff"/><rect x="26" y="396" width="104" height="10" rx="5" fill="#6b6b6b"/><circle cx="216" cy="430" r="20" fill="#ff5c1a"/>'
  + '<rect x="283" y="326" width="267" height="150" rx="14" fill="#f6f1e8"/><circle cx="342" cy="401" r="36" fill="#d9d2c3"/><path d="M342 401V365A36 36 0 0 1 378 401Z" fill="#ff5c1a"/>'
  + '<rect x="402" y="378" width="116" height="10" rx="5" fill="#1c1c1c"/><rect x="402" y="402" width="92" height="10" rx="5" fill="#b9b2a4"/><rect x="402" y="426" width="104" height="10" rx="5" fill="#b9b2a4"/></svg>');

// 标题用放得下的最大字号。汉字按一个字宽算，拉丁字母约 0.58 个字宽；
// 出图组件按词换行（中文也是），这里用同样的分词来估行数。
const TEXT_WIDTH = 526;
const units = text => [...text].reduce((sum, char) => sum + (char.charCodeAt(0) > 0x2e7f ? 1 : 0.58), 0);
const words = new Intl.Segmenter(undefined, { granularity: "word" });
function wrap(text, perLine) {
  let lines = 1, used = 0;
  for (const { segment } of words.segment(text)) {
    if (used + units(segment.trimEnd()) > perLine && used > 0) { lines++; used = 0; }
    used += units(segment);
  }
  return { lines, last: used };
}
function titleSize(card) {
  // 版面高度减去标志、标签、说明和网址后，留给标题的高度。
  const room = 364 - (card.tag ? 60 : 0) - (card.subtitle ? 118 : 0);
  const sizes = [70, 62, 54, 46, 40], rows = card.title.split("\n");
  const fits = size => rows.reduce((sum, row) => sum + wrap(row, TEXT_WIDTH / size).lines, 0) * size * 1.24 <= room;
  // 末行只剩一两个字很难看，能靠小一号字避免就避免。
  const tidy = size => rows.every(row => { const { lines, last } = wrap(row, TEXT_WIDTH / size); return lines === 1 || last >= 2.5; });
  return sizes.find(size => fits(size) && tidy(size)) || sizes.find(fits) || 40;
}
// 模板自己的强调色压在它的底色上不一定看得清，对比不够时网址改用文字色。
function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

function Picture({ src, size: [width, height], radius = 16, line }) {
  return <img src={src} alt="" width={width} height={height} style={{ borderRadius: radius, ...(line ? { border: "2px solid " + line } : {}) }}/>;
}

function Art({ art, images, colors }) {
  const { ink, accent, line, panel } = colors;
  if (art.kind === "style") return <div style={{ display: "flex", flexDirection: "column" }}>
    <Picture src={images[0]} size={TILE.hero} radius={20} line={line}/>
    {art.caption && <div style={{ display: "flex", alignItems: "center", marginTop: 18, padding: "14px 22px", borderRadius: 14, background: panel }}>
      <div style={{ width: 6, height: 28, borderRadius: 3, background: accent, marginRight: 16 }}/>
      <div style={{ fontSize: 24, color: ink }}>{art.caption}</div>
    </div>}
  </div>;
  if (art.kind === "grid") return <div style={{ display: "flex", flexWrap: "wrap", width: 550, gap: 16 }}>
    {images.map((src, n) => <Picture key={n} src={src} size={TILE.grid} line={line}/>)}
  </div>;
  if (art.kind === "deck") return <img src={DECK} alt="" width={550} height={476}/>;
  if (art.kind === "steps") return <div style={{ display: "flex", flexDirection: "column", width: 550, gap: 18 }}>
    {art.rows.map((row, n) => <div key={n} style={{ display: "flex", alignItems: "center", padding: "24px 26px", borderRadius: 18, background: panel }}>
      {art.numbered ? <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 46, height: 46, borderRadius: 23, flexShrink: 0, marginRight: 20,
        fontSize: 24, fontWeight: 700, background: n ? "transparent" : accent, border: "2px solid " + (n ? line : accent), color: ink }}>{n + 1}</div>
        : <div style={{ width: 8, height: 34, borderRadius: 4, flexShrink: 0, marginRight: 20, background: accent }}/>}
      <div style={{ display: "block", fontSize: 25, fontWeight: 700, lineHeight: 1.35, lineClamp: 2, color: ink }}>{row}</div>
    </div>)}
  </div>;
  // 两列错位的作品墙，超出画面的部分裁掉。
  const half = Math.ceil(images.length / 2);
  return <div style={{ display: "flex", width: 550, height: CARD.height, gap: 26 }}>
    {[images.slice(0, half), images.slice(half)].map((column, n) => <div key={n} style={{ display: "flex", flexDirection: "column", gap: 20, marginTop: n ? -150 : -40 }}>
      {column.map((image, i) => <Picture key={i} src={image.src} size={TILE[image.kind]}/>)}
    </div>)}
  </div>;
}

export default function ShareCard({ card, brand, images }) {
  const { paper, ink, accent } = card.theme;
  const colors = { ink, accent, line: alpha(ink, 0.22), panel: alpha(ink, 0.08), muted: alpha(ink, 0.68) };
  return <div style={{ display: "flex", width: CARD.width, height: CARD.height, background: paper, color: ink, fontFamily: "Noto Sans SC" }}>
    <div style={{ display: "flex", flexDirection: "column", width: 610, height: CARD.height, padding: "54px 20px 50px 64px" }}>
      <div style={{ display: "flex", alignItems: "center" }}>
        <img src={MARK} alt="" width={48} height={48}/>
        <div style={{ marginLeft: 14, fontSize: 28, fontWeight: 700 }}>{brand}</div>
      </div>
      {card.tag && <div style={{ display: "flex", alignSelf: "flex-start", marginTop: 46, padding: "5px 18px 7px", borderRadius: 999,
        border: "2px solid " + colors.line, fontSize: 22, color: colors.muted }}>{card.tag}</div>}
      <div style={{ display: "flex", flexDirection: "column", marginTop: card.tag ? 22 : 64, fontSize: titleSize(card), fontWeight: 700, lineHeight: 1.24 }}>
        {card.title.split("\n").map((line, n) => <div key={n} style={{ display: "block", lineClamp: 3 }}>{line}</div>)}
      </div>
      {card.subtitle && <div style={{ display: "block", marginTop: 20, fontSize: 26, lineHeight: 1.46, lineClamp: 2, color: colors.muted }}>{card.subtitle}</div>}
      <div style={{ display: "flex", alignItems: "center", marginTop: "auto", fontSize: 26 }}>
        <div style={{ fontWeight: 700, color: contrast(accent, paper) >= 3 ? accent : ink }}>letaidraw.cn</div>
        {card.note && <div style={{ marginLeft: 18, paddingLeft: 18, borderLeft: "2px solid " + colors.line, color: colors.muted }}>{card.note}</div>}
      </div>
    </div>
    <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-start", width: 590, height: CARD.height, overflow: "hidden" }}>
      <Art art={card.art} images={images} colors={colors}/>
    </div>
  </div>;
}
