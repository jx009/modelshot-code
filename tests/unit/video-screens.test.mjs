import {expect, it} from "vitest";
import {importPastedArticle} from "../../src/lib/video/manuscript-import.js";
import {readDocumentImages, matchFiles, screenPath, trayAdd, trayMove, trayFill, trayRequest, trayBusy, SCREEN_LIMIT} from "../../src/lib/video/screens.js";

const article = `# 新建合同教程

先打开后台首页，点击左侧的「合同管理」。

![首页](./images/step1.png)

## 填写信息

在弹出的表单里填写合同名称。
![](images/step%202.png "表单")
然后选择合同类型。

<img src="https://example.com/a/step3.jpg?x=1" alt="类型下拉">

![[step4.png|400]]

[![徽章](badge.png)](https://example.com)

![动图](demo.gif)

\`\`\`md
![示例](not-an-image.png)
\`\`\`

![引用式][shot]

[shot]: ./images/step5.webp "标题"
`;

it("takes images out of a markdown article and keeps where each one sat", () => {
  const {text, images, skipped} = readDocumentImages(article);
  expect(images.map(image => [image.kind, image.name])).toEqual([
    ["local", "step1.png"], ["local", "step 2.png"], ["remote", "step3.jpg"], ["local", "step4.png"], ["local", "badge.png"], ["local", "step5.webp"],
  ]);
  expect(skipped).toBe(1);
  expect(text).not.toMatch(/step1|step%202|<img|\[\[|badge|\[shot\]/);
  expect(text).toContain("![示例](not-an-image.png)");
  expect(text).toContain("然后选择合同类型。");
  expect(images[0]).toMatchObject({alt: "首页", heading: "新建合同教程"});
  expect(images[0].prefix.endsWith("先打开后台首页，点击左侧的「合同管理」。")).toBe(true);
  expect(images[1].heading).toBe("填写信息");
  expect(images[1].before.endsWith("在弹出的表单里填写合同名称。")).toBe(true);
  expect(images[1].after.startsWith("然后选择合同类型。")).toBe(true);
  expect(images[2].alt).toBe("类型下拉");
});

it("understands escaped article links, titles and multiple screenshots per step", () => {
  const article = [
    "大家好。\\", "\\", "参考[帮助中心]\\(https\\://docs\\.example\\.com/start?ref=help\\)。\\",
    "\\## 导出教程\\", "\\### 第一步 打开页面\\", "点击\\*\\*导出\\*\\*。\\",
    "![image-123]\\(https\\://cdn\\.example\\.com/img/a.png\\)\\",
    "\\### 第二步 下载\\", "![面板]\\(https\\://cdn.example.com/b.jpg?x=1&y=2)",
    "选择格式。", "![结果](https://cdn.example.com/c.webp)",
    "![重复](https://cdn.example.com/c.webp)", "完成。"
  ].join("\r\n");
  const {text, images} = importPastedArticle(article);
  expect(text).toBe("大家好。\n\n参考帮助中心。\n## 导出教程\n### 第一步 打开页面\n点击**导出**。\n\n### 第二步 下载\n\n选择格式。\n\n完成。");
  expect(images.map(item => [item.heading, item.ref])).toEqual([
    ["第一步 打开页面", "https://cdn.example.com/img/a.png"],
    ["第二步 下载", "https://cdn.example.com/b.jpg?x=1&y=2"],
    ["第二步 下载", "https://cdn.example.com/c.webp"],
  ]);
  expect(images[1].suffix.startsWith("选择格式。")).toBe(true);
  expect(images[2].prefix.endsWith("选择格式。")).toBe(true);
  expect(images[0].before).not.toContain("example.com");
});

it("keeps ordinary paste and code examples native and imports only real image references", () => {
  const example = "![example](https://cdn.example.com/not-real.png)";
  const code = ["`" + example + "`", "~~~md", example, "~~~"].join("\n");
  expect(importPastedArticle(code)).toBeNull();
  expect(importPastedArticle("请参考[文档](https://example.com/picture.png)")).toBeNull();
  const parsed = importPastedArticle(code + "\n[![截图](https://cdn.example.com/file(1).png)](https://example.com)\n[帮助](https://example.com/help)");
  expect(parsed.text).toBe(code + "\n\n帮助");
  expect(parsed.images.map(item => item.ref)).toEqual(["https://cdn.example.com/file(1).png"]);
  expect(importPastedArticle("![](https://cdn.example.com/a.png)").text).toBe("");
});

it("reads embedded data images, skips unsupported ones and removes repeats", () => {
  const data = "data:image/png;base64,iVBORw0KGgo=";
  const {images, skipped, text} = readDocumentImages(`甲\n![a](${data})\n乙\n![b](x.svg)\n![c](a.png)\n![d](./a.png)\n![e](data:image/gif;base64,AAAA)`);
  expect(images.map(image => image.kind)).toEqual(["data", "local"]);
  expect(images[0].ref).toBe(data);
  expect(skipped).toBe(2);
  expect(text).toBe("甲\n\n乙");
});

it("keeps only the first images beyond the limit and reports the rest", () => {
  const many = Array.from({length: SCREEN_LIMIT + 4}, (_, i) => `第 ${i} 步\n![](s${i}.png)`).join("\n\n");
  const {images, dropped} = readDocumentImages(many);
  expect(images).toHaveLength(SCREEN_LIMIT);
  expect(dropped).toBe(4);
});

it("matches supplied files by path first and then by name", () => {
  const images = [{ref: "./images/step1.png", kind: "local"}, {ref: "images/step%202.png", kind: "local"}, {ref: "https://x/y.png", kind: "remote"}, {ref: "other/step1.png", kind: "local"}, {ref: "missing.png", kind: "local"}];
  const files = [{name: "step1.png", path: "doc/other/step1.png"}, {name: "Step 2.PNG", path: "Step 2.PNG"}, {name: "step1.png", path: "doc/images/step1.png"}];
  const matched = matchFiles(images, files);
  expect(matched).toEqual([files[2], files[1], null, files[0], null]);
  expect(screenPath(".\\Images\\A%20b.PNG?raw=1")).toBe("images/a b.png");
});

it("maintains the tray order, limit and request payload", () => {
  const items = [{key: "a", status: "ready", id: "asset_a", name: "a.png", before: "前文"}, {key: "b", status: "missing", ref: "pics/b.png", name: "b.png"}, {key: "c", status: "uploading", name: "c.png"}];
  expect(trayMove(items, "c", 0).map(item => item.key)).toEqual(["c", "a", "b"]);
  expect(trayMove(items, "a", 9).map(item => item.key)).toEqual(["b", "c", "a"]);
  expect(trayBusy(items)).toBe(true);
  const file = {name: "B.png"};
  expect([...trayFill(items, [file, {name: "zzz.png"}])]).toEqual([[file, "b"]]);
  expect(trayRequest(items)).toEqual([{id: "asset_a", name: "a.png", before: "前文"}]);
  const full = Array.from({length: SCREEN_LIMIT - 1}, (_, i) => ({key: "k" + i}));
  const {items: next, refused} = trayAdd(full, [{key: "x"}, {key: "y"}]);
  expect(next).toHaveLength(SCREEN_LIMIT);
  expect(refused).toBe(1);
});

it("receives a mixed batch: fills earlier gaps, keeps document order, appends loose images", async () => {
  const {trayReceive} = await import("../../src/lib/video/screens.js");
  const before = [{key: "old", status: "missing", ref: "img/gap.png", name: "gap.png", origin: "doc"}];
  const files = ["gap.png", "b.png", "loose.png"].map(name => ({key: "f-" + name, name, path: name, file: {name}}));
  const images = [{key: "d1", kind: "local", ref: "a.png", name: "a.png", prefix: "前"}, {key: "d2", kind: "local", ref: "pics/b.png", name: "b.png"},
    {key: "d3", kind: "remote", ref: "https://x.test/c.png", name: "c.png"}, {key: "d4", kind: "data", ref: "data:…", file: {name: "image-4.png"}}];
  const {items, refused} = trayReceive(before, {files, images, origin: "paste"});
  expect(refused).toBe(0);
  expect(items.map(item => [item.key, item.status, item.origin])).toEqual([
    ["old", "queued", "doc"], ["d1", "missing", "doc"], ["d2", "queued", "doc"], ["d3", "fetching", "doc"], ["d4", "queued", "doc"], ["f-loose.png", "queued", "paste"],
  ]);
  expect(items[0].file).toBe(files[0].file);
  expect(items[2].file).toBe(files[1].file);
  expect(items[1]).toMatchObject({ref: "a.png", prefix: "前"});
});

it("keeps the pictures of a recording in the list and tells the server where each came from", async () => {
  const {trayFrames, trayInsertFrame, trayPatch, trayReceive} = await import("../../src/lib/video/screens.js");
  const file = name => ({name});
  let items = trayReceive([], {files: [{key: "s1", name: "shot.png", file: file("shot.png")}]}).items;
  const added = trayFrames(items, "clipA", [{key: "f1", at: 2.75, file: file("demo 0:03.jpg"), change: null}, {key: "f2", at: 9.5, file: file("demo 0:10.jpg"), change: [.5, .25, .2, .1], cam: [.675, .62, .3, .38]}]);
  expect(added.refused).toBe(0);
  items = added.items;
  expect(items.map(item => [item.key, item.origin, item.clip, item.at])).toEqual([["s1", "file", undefined, undefined], ["f1", "clip", "clipA", 2.75], ["f2", "clip", "clipA", 9.5]]);
  // 作者自己补的一张，按时间插进同一段录屏的画面中间。
  items = trayInsertFrame(items, "clipA", {key: "f3", at: 6, file: file("demo 0:06.jpg")});
  expect(items.map(item => item.key)).toEqual(["s1", "f1", "f3", "f2"]);
  expect(trayInsertFrame(items, "clipA", {key: "f0", at: 1, file: file("x.jpg")}).map(item => item.key)).toEqual(["s1", "f0", "f1", "f3", "f2"]);
  // 放满以后不再加。
  const full = Array.from({length: SCREEN_LIMIT}, (_, i) => ({key: "k" + i, status: "ready", id: "asset_" + String(i).padStart(16, "0")}));
  expect(trayInsertFrame(full, "clipA", {key: "f9", at: 1, file: file("x.jpg")})).toBe(full);
  expect(trayFrames(full.slice(1), "clipA", [{key: "a", at: 1, file: file("a.jpg")}, {key: "b", at: 2, file: file("b.jpg")}]).refused).toBe(1);
  items = items.map((item, i) => trayPatch([item], item.key, {status: "ready", id: "asset_" + String(i).padStart(16, "0")})[0]);
  expect(trayRequest(items)).toEqual([
    {id: "asset_0000000000000000", name: "shot.png"},
    {id: "asset_0000000000000001", name: "demo 0:03.jpg", clip: 1, at: 2.75},
    {id: "asset_0000000000000002", name: "demo 0:06.jpg", clip: 1, at: 6},
    {id: "asset_0000000000000003", name: "demo 0:10.jpg", clip: 1, at: 9.5, change: [500, 250, 200, 100], cam: [675, 620, 300, 380]},
  ]);
});
