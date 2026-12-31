import {describe, expect, it} from "vitest";
import sharp from "sharp";
import {checkPage, PageError} from "../../src/lib/domain/studio/page-check.js";
import {changedArea, comparePage} from "../../src/lib/domain/studio/page-compare.js";
import {pageBox, pageCss, pageDocument, pageHtml} from "../../src/lib/video/page-layer.js";

const html = `<div class="bar"><span id="logo"></span><div class="btn" data-c="1">新建合同</div><svg viewBox="0 0 16 16"><path d="M2 8h12"/></svg></div>`;
const css = `.bar{position:absolute;left:0;top:0;width:800px;height:56px;background:#fff}\n#logo{width:120px;height:36px}\n.btn{color:#fff;background:#0052d9}`;
const check = (extra, w = 800, h = 600) => checkPage({html, css, crops: [[20, 10, 120, 36]], ...extra}, w, h);
const refused = extra => { try { check(extra); } catch (error) { if (error instanceof PageError) return error.message; throw error; } return null; };

describe("a rebuilt page before it is saved", () => {
  it("keeps plain markup, notes the marked controls and renames ids so they cannot meet the player's own", () => {
    const {page, tagged} = check();
    expect(tagged).toEqual([1]);
    expect(page).toMatchObject({w: 800, h: 600, crops: [[20, 10, 120, 36]]});
    expect(page.html).toContain('id="x-logo"');
    expect(page.html).toContain('data-c="1"');
    expect(page.css).toContain("#x-logo{width:120px");
    // 颜色不是 id。
    expect(page.css).toContain("background:#0052d9");
  });

  it("refuses anything that could run, load or reach outside the page, and says why", () => {
    expect(refused({html: html + "<script>alert(1)</script>"})).toMatch(/script/i);
    expect(refused({html: html + '<img src="https://example.com/a.png">'})).toMatch(/img/i);
    // 不认识的属性直接去掉，页面照用。
    expect(check({html: '<div onclick="go()" contenteditable="true" class="a">x</div>'}).page.html).toBe('<div class="a">x</div>');
    expect(refused({html: '<div style="background:url(https://example.com/a.png)">x</div>'})).toBeTruthy();
    expect(refused({css: css + '\n.a{background:url("//example.com/a.png")}'})).toBeTruthy();
    expect(refused({css: "@import 'https://example.com/a.css';"})).toBeTruthy();
    expect(refused({css: css + "\n.a{animation:spin 1s infinite}"})).toBeTruthy();
    expect(refused({css: "body{margin:0}"})).toBeTruthy();
    expect(refused({html: '<div data-c="1">a</div><div data-c="1">b</div>'})).toMatch(/data-c/);
    expect(refused({html: ""})).toBeTruthy();
    expect(refused({html: "x".repeat(70000)})).toBeTruthy();
  });

  it("keeps the windows onto the screenshot inside the page", () => {
    expect(check({crops: [[-10, 580, 100, 100]]}).page.crops).toEqual([[0, 580, 90, 20]]);
    expect(refused({crops: [[10, 10, 1, 1]]})).toMatch(/too small/);
    expect(check({crops: undefined}).page.crops).toEqual([]);
    expect(refused({crops: "all"})).toBeTruthy();
  });
});

describe("a rebuilt page in the film", () => {
  const {page} = check();
  it("scopes the styles to its own page and opens one window for each crop", () => {
    expect(pageCss("pg3", page).startsWith(".pg3{position:absolute;left:0;top:0;width:800px;height:600px")).toBe(true);
    const placed = pageHtml("pg3", page, "replay3", "<b>extra</b>");
    expect(placed).toContain('<div class="pg pg3"><div class="screen">');
    expect(placed).toContain('<div class="rp-crop" style="left:20px;top:10px;width:120px;height:36px"><div data-film="replay3" style="left:-20px;top:-10px;width:800px;height:600px"></div></div><b>extra</b></div>');
    expect(pageDocument(page, "data:image/webp;base64,AAAA")).toContain('.rp-crop>div{background:url("data:image/webp;base64,AAAA")');
    expect(pageBox(page, [400, 150, 200, 60])).toEqual([.5, .25, .25, .1]);
  });
});

describe("comparing the rendered page with the screenshot", () => {
  const picture = parts => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" fill="#f3f3f3"/>${parts}</svg>`)).png().toBuffer();
  const form = `<rect x="0" y="0" width="640" height="40" fill="#fff"/><rect x="40" y="80" width="240" height="28" fill="#fff" stroke="#bbb"/><rect x="40" y="140" width="240" height="28" fill="#fff" stroke="#bbb"/><rect x="40" y="200" width="88" height="30" fill="#0052d9"/>`;
  const lines = Array.from({length: 9}, (_, i) => `<rect x="320" y="${70 + i * 30}" width="${200 + i % 3 * 30}" height="10" fill="#333"/>`).join("");
  it("scores the same page high, a blurred copy still high, and points at what is missing", async () => {
    const original = await picture(form + lines);
    const same = await comparePage(original, original, 640, 400);
    expect(same.detail).toBeGreaterThan(99);
    expect(same.regions).toEqual([]);
    // 作者的截图被压糊过，重画的页面是锐利的：不该因此判成不像。
    const soft = await sharp(original).resize(320, 200).resize(640, 400).jpeg({quality: 55}).toBuffer();
    expect((await comparePage(soft, original, 640, 400)).detail).toBeGreaterThan(83);
    const missing = await comparePage(original, await picture(form), 640, 400);
    expect(missing.detail).toBeLessThan(80);
    // 差在右边那几行字，左边的表单是一样的。
    expect(missing.regions.length).toBeGreaterThan(0);
    expect(missing.regions.every(([x, y, w, h]) => x >= 288 && y >= 40 && w > 0 && h > 0)).toBe(true);
    const other = await comparePage(original, await picture(`<rect x="0" y="0" width="200" height="400" fill="#222"/><circle cx="420" cy="200" r="120" fill="#e34"/>`), 640, 400);
    expect(other.detail).toBeLessThan(40);
  });

  it("finds the one area that changed between two states of a screen, and whether something appeared there", async () => {
    const menu = `<rect x="40" y="112" width="240" height="120" fill="#fff" stroke="#ccc"/>${[0, 1, 2].map(i => `<rect x="56" y="${128 + i * 34}" width="90" height="12" fill="#333"/>`).join("")}`;
    const closed = await picture(form + lines), open = await picture(form + lines + menu);
    const opened = await changedArea(closed, open, 640, 400);
    expect(opened.appears).toBe(true);
    const [x, y, w, h] = opened.box.map((value, i) => value * (i % 2 ? 400 : 640));
    // 菜单盖住了一个本来就是白底的输入框，那一段量不出差别；上下两段要并成一块，把整个菜单包进去。
    expect(x).toBeLessThanOrEqual(40);
    expect(y).toBeLessThanOrEqual(112);
    expect(x + w).toBeGreaterThanOrEqual(280);
    expect(y + h).toBeGreaterThanOrEqual(232);
    expect(w * h).toBeLessThan(640 * 400 * .3);
    // 反过来是收起：同一块地方，但不是“多出东西”。
    const shut = await changedArea(open, closed, 640, 400);
    expect(shut.box).toEqual(opened.box);
    expect(shut.appears).toBe(false);
    // 没变化、或者根本是另一个页面：不算。
    expect(await changedArea(closed, closed, 640, 400)).toBeNull();
    expect(await changedArea(closed, await picture(`<rect width="640" height="400" fill="#222"/>`), 640, 400)).toBeNull();
  });
});
