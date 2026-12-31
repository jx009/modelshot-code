import {expect, it} from "vitest";
import JSZip from "jszip";
import {collect, embeddedImage, grab} from "../../src/lib/video/screen-intake.js";
import {importDocument} from "../../src/lib/video/manuscript-import.js";

const png = (name, type = "image/png") => new File([new Uint8Array([137, 80, 78, 71])], name, {type});

it("sorts selected files into screenshots and documents in natural order", async () => {
  const {images, documents, skipped} = await collect([png("step10.png"), png("step2.png"), new File(["# 文档"], "guide.md"), new File(["x"], "notes.xlsx"), png("clip.gif", "image/gif"), png("photo.JPG", "")]);
  expect(images.map(item => item.path)).toEqual(["photo.JPG", "step2.png", "step10.png"]);
  expect(images[0].file.type).toBe("image/jpeg");
  expect(documents.map(item => item.file.name)).toEqual(["guide.md"]);
  expect(skipped).toBe(2);
});

it("opens an archive and keeps the folder paths used to match document references", async () => {
  const zip = new JSZip();
  zip.file("教程/说明.md", "第一步\n\n![](images/a.png)\n\n第二步\n\n![](images/b.png)");
  zip.file("教程/images/a.png", new Uint8Array([1, 2, 3]));
  zip.file("教程/images/b.png", new Uint8Array([4, 5, 6]));
  zip.file("__MACOSX/教程/._a.png", new Uint8Array([0]));
  zip.file("教程/readme.exe", new Uint8Array([0]));
  const archive = new File([await zip.generateAsync({type: "uint8array"})], "教程.zip");
  const {images, documents} = await collect([archive]);
  expect(images.map(item => item.path)).toEqual(["教程/images/a.png", "教程/images/b.png"]);
  expect(images.every(item => item.file.type === "image/png")).toBe(true);
  expect(documents).toHaveLength(1);
  const parsed = await importDocument(documents[0].file);
  expect(parsed.text).toBe("第一步\n\n第二步");
  expect(parsed.images.map(image => image.ref)).toEqual(["images/a.png", "images/b.png"]);
});

it("accepts a document that holds only images and rejects a broken archive", async () => {
  const parsed = await importDocument(new File(["![](a.png)\n![](b.png)"], "shots.md"));
  expect(parsed.text).toBe("");
  expect(parsed.images).toHaveLength(2);
  await expect(collect([new File(["not a zip"], "bad.zip")])).rejects.toThrow("zip");
  await expect(importDocument(new File(["   "], "empty.md"))).rejects.toThrow();
});

it("walks dropped folders and restores embedded images", async () => {
  const file = (name, value) => ({isFile: true, name, file: resolve => resolve(value)});
  const folder = (name, children) => ({isDirectory: true, name, createReader: () => {
    let sent = false;
    return {readEntries: resolve => { resolve(sent ? [] : children); sent = true; }};
  }});
  const tree = folder("教程", [file("a.md", new File(["正文"], "a.md")), folder("img", [file("1.png", png("1.png"))])]);
  const transfer = {items: [{kind: "file", webkitGetAsEntry: () => tree, getAsFile: () => null}, {kind: "string"}], files: []};
  const grabbed = grab(transfer);
  expect(grabbed.entries).toHaveLength(1);
  const {images, documents} = await collect(transfer);
  expect(images.map(item => item.path)).toEqual(["教程/img/1.png"]);
  expect(documents.map(item => item.path)).toEqual(["教程/a.md"]);
  const restored = embeddedImage("data:image/jpeg;base64,/9j/4AAQ", "image-1");
  expect(restored).toMatchObject({name: "image-1.jpg", type: "image/jpeg", size: 6});
  expect(embeddedImage("data:text/html;base64,AAAA", "x")).toBeNull();
});

it("sets screen recordings apart from screenshots and documents", async () => {
  const video = (name, type = "video/mp4") => new File([new Uint8Array([0, 0, 0, 24])], name, {type});
  const {images, documents, clips, skipped} = await collect([png("step1.png"), video("demo.mp4"), video("capture.MOV", ""), new File(["# 文档"], "guide.md"), new File(["x"], "notes.xlsx")]);
  expect(images.map(item => item.path)).toEqual(["step1.png"]);
  expect(documents.map(item => item.file.name)).toEqual(["guide.md"]);
  expect(clips.map(item => item.file.name)).toEqual(["demo.mp4", "capture.MOV"]);
  expect(skipped).toBe(1);
});
