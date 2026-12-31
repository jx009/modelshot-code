// 在渲染出来的页面里量尺寸。渲染服务和本机试片工具用同一份，所以写成一段能直接在页面里执行的代码。
// 量三样：标了 data-c 的控件实际在哪、长什么样；页面上实际显示了哪些字；有没有两段字叠在一起。
export const MEASURE_PAGE = `(() => {
  const round = value => Math.round(value * 10) / 10;
  const solid = value => { const m = /rgba?\\(([^)]+)\\)/.exec(value || ""); if (!m) return null; const p = m[1].split(/[,\\s/]+/).filter(Boolean).map(Number); return (p[3] ?? 1) > .5 ? p.slice(0, 3) : null; };
  const hex = rgb => "#" + rgb.map(v => Math.round(v).toString(16).padStart(2, "0")).join("");
  const paperOf = node => { for (let at = node; at && at.nodeType === 1; at = at.parentElement) { const c = solid(getComputedStyle(at).backgroundColor); if (c) return c; } return [255, 255, 255]; };
  const firstLine = node => {
    const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      if (!walk.currentNode.data.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(walk.currentNode);
      const rect = range.getBoundingClientRect();
      if (rect.width > 2 && rect.height > 2) return {line: [round(rect.left), round(rect.top), round(rect.width), round(rect.height)], size: round(parseFloat(getComputedStyle(walk.currentNode.parentElement).fontSize) || 14)};
    }
    return null;
  };
  const controls = [...document.querySelectorAll("[data-c]")].slice(0, 80).map(node => {
    const box = node.getBoundingClientRect(), css = getComputedStyle(node), ink = solid(css.color) || [31, 35, 41], first = firstLine(node);
    return {c: Number(node.getAttribute("data-c")), box: [round(box.left), round(box.top), round(box.width), round(box.height)], text: (node.innerText || "").replace(/\\s+/g, " ").trim().slice(0, 80),
      ink: hex(ink), paper: hex(paperOf(node)), size: first ? first.size : round(parseFloat(css.fontSize) || 14), pad: round(parseFloat(css.paddingLeft) || 0), weight: css.fontWeight, ...(first ? {line: first.line} : {})};
  });
  const lines = [], walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode() && lines.length < 2500) {
    const node = walker.currentNode, value = node.data.replace(/\\s+/g, " ").trim(), owner = node.parentElement;
    if (!value || !owner || owner.closest("title,style,script,.rp-crop")) continue;
    const css = getComputedStyle(owner);
    if (css.visibility !== "visible" || css.display === "none" || Number(css.opacity) < .1) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) if (rect.width > 2 && rect.height > 2) lines.push({owner, value, rect});
  }
  const overlaps = [];
  for (let i = 0; i < lines.length && overlaps.length < 8; i++) for (let k = i + 1; k < lines.length && overlaps.length < 8; k++) {
    const a = lines[i], b = lines[k];
    if (a.owner === b.owner || a.owner.contains(b.owner) || b.owner.contains(a.owner)) continue;
    const w = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left), h = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
    if (w <= 3 || h <= 3) continue;
    if (w * h > .3 * Math.min(a.rect.width * a.rect.height, b.rect.width * b.rect.height)) overlaps.push({first: a.value.slice(0, 30), second: b.value.slice(0, 30), at: [Math.round(Math.max(a.rect.left, b.rect.left)), Math.round(Math.max(a.rect.top, b.rect.top))]});
  }
  const width = document.documentElement.clientWidth, height = document.documentElement.clientHeight;
  // 伸到页面外面的字：多半是一行没限制宽度，被挤出去了。
  const clipped = lines.filter(line => line.rect.right > width + 4 || line.rect.bottom > height + 4).slice(0, 6).map(line => line.value.slice(0, 30));
  return {controls, overlaps, clipped, text: [...new Set(lines.map(line => line.value))].join("\\n").slice(0, 20000)};
})()`;
