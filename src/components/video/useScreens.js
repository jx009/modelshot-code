"use client";

import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {api} from "@/lib/client-api";
import {uploadImage} from "@/lib/upload-image";
import {collect, embeddedImage, grab} from "@/lib/video/screen-intake";
import {importDocument, markdownFile} from "@/lib/video/manuscript-import";
import {SCREEN_TYPES, trayBusy, trayFailed, trayMissing, trayMove, trayPatch, trayReady, trayReceive, trayRemove} from "@/lib/video/screens";
import {useVideoDrafts} from "./VideoDrafts";

const NONE = [];
let serial = 0;
const newKey = () => `s${Date.now().toString(36)}${(serial++).toString(36)}`;
const previews = new WeakMap();

// 截图在上传完成前就要能看到，所以缩略图优先用本机文件。
export function screenPreview(item, large) {
  if (item.file) {
    if (!previews.has(item.file)) previews.set(item.file, URL.createObjectURL(item.file));
    return previews.get(item.file);
  }
  return item.id ? `/api/assets/${encodeURIComponent(item.id)}${large ? "" : "?preview=320"}` : "";
}
function release(item) {
  const url = item?.file && previews.get(item.file);
  if (url) { URL.revokeObjectURL(url); previews.delete(item.file); }
}
const hasFiles = transfer => [...(transfer?.types || [])].includes("Files") && ![...transfer.types].includes("application/x-screen");

// 截图清单的全部动作：收文件、上传、取网络图片、排序、删除。
// 清单存在创作草稿里，首页输入框和高级创作页看到的是同一份。
export function useScreens({account, active = true}) {
  const drafts = useVideoDrafts();
  const draft = drafts.draft("html");
  const items = draft.screens || NONE;
  const note = draft.screenNote || null;
  const latest = useRef(drafts);
  useEffect(() => { latest.current = drafts; });
  const change = useCallback(update => latest.current.change("html", current => {
    const next = update(current.screens || NONE);
    return next === (current.screens || NONE) ? current : {...current, screens: next};
  }), []);
  const setNote = useCallback(value => latest.current.change("html", current => ({...current, screenNote: value})), []);

  // —— 上传 —— 没登录时截图先留在本机，登录后自动接着传。
  const started = useRef(new Set());
  useEffect(() => {
    if (!account) return;
    for (const item of items) {
      if (started.current.has(item.key)) continue;
      if (item.status === "queued" && item.file) {
        started.current.add(item.key);
        change(current => trayPatch(current, item.key, {status: "uploading"}));
        uploadImage(item.file).then(image => change(current => trayPatch(current, item.key, {status: "ready", id: image.assetId})),
          () => { started.current.delete(item.key); change(current => trayPatch(current, item.key, {status: "failed"})); });
      } else if (item.status === "fetching") {
        started.current.add(item.key);
        api("/api/upload/remote", {method: "POST", body: {url: item.ref}, timeoutMs: 90000})
          .then(image => change(current => trayPatch(current, item.key, {status: "ready", id: image.assetId})),
            () => { started.current.delete(item.key); change(current => trayPatch(current, item.key, {status: "missing", remote: true})); });
      }
    }
  }, [items, account, change]);

  // —— 收东西 —— 返回要当作文稿的内容：{document} 是非 Markdown 的文档，{text, name} 是 Markdown 去掉图片后的正文。
  const receive = useCallback(async (source, origin = "file") => {
    const {images, documents, skipped} = await collect(source);
    const first = documents[0]?.file;
    const parsed = first && markdownFile(first.name) ? await importDocument(first) : null;
    const files = images.map(item => ({key: newKey(), name: item.file.name, path: item.path, file: item.file}));
    const pictures = (parsed?.images || []).map((image, i) => {
      const file = image.kind === "data" ? embeddedImage(image.ref, `image-${i + 1}`) : null;
      return {...image, key: newKey(), ...(file ? {file} : {})};
    }).filter(image => image.kind !== "data" || image.file);
    change(current => trayReceive(current, {files, images: pictures, origin}).items);
    // 更新函数稍后才执行，这里用同样的输入先算一遍，只为了给出提示。
    const {refused} = trayReceive(latest.current.draft("html").screens || NONE, {files, images: pictures, origin}).refused;
    const report = {refused, skipped: skipped + (parsed?.skipped || 0), dropped: parsed?.dropped || 0,
      documents: Math.max(0, documents.length - 1), document: parsed && parsed.text && pictures.length ? first.name : ""};
    setNote(Object.values(report).some(Boolean) ? report : null);
    return parsed ? {text: parsed.text, name: first.name} : first ? {document: first} : {};
  }, [change, setNote]);

  const remove = useCallback(key => change(current => { release(current.find(item => item.key === key)); return trayRemove(current, key); }), [change]);
  const move = useCallback((key, to) => change(current => trayMove(current, key, to)), [change]);
  const retry = useCallback(key => change(current => trayPatch(current, key, {status: "queued"})), [change]);
  // 给缺图的位置单独指定一张图。
  const fill = useCallback((key, file) => {
    if (!file || !SCREEN_TYPES.includes(file.type)) return;
    started.current.delete(key);
    change(current => trayPatch(current, key, {status: "queued", file, remote: false}));
  }, [change]);
  const clear = useCallback(() => { change(current => { current.forEach(release); return NONE; }); setNote(null); }, [change, setNote]);

  // —— 粘贴和拖拽 —— 输入框组件把自己的导入函数登记进来：文档进文稿，截图进清单，走同一个入口。
  const importer = useRef(null);
  const register = useCallback(handler => {
    importer.current = handler;
    return () => { if (importer.current === handler) importer.current = null; };
  }, []);
  // 拖进来的内容只在事件处理期间能读，先当场取走，导入排队时才不会丢。
  const send = useCallback((source, origin) => importer.current?.(grab(source), origin), []);
  const [root, setRoot] = useState(null);
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);
  useEffect(() => {
    if (!active) return;
    function paste(event) {
      if (event.defaultPrevented) return;
      const files = [...(event.clipboardData?.files || [])].filter(file => SCREEN_TYPES.includes(file.type));
      // 从表格、文档里复制文字时剪贴板里也会带一张图，这时用户要的是文字。
      if (!files.length || event.clipboardData.getData("text/plain").trim()) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("input,textarea,[contenteditable]") && !root?.contains(target)) return;
      event.preventDefault();
      send(files, "paste");
    }
    document.addEventListener("paste", paste);
    return () => document.removeEventListener("paste", paste);
  }, [active, root, send]);
  const drop = useMemo(() => active ? {
    onDragEnter: event => { if (hasFiles(event.dataTransfer)) { event.preventDefault(); depth.current++; setDragging(true); } },
    onDragOver: event => { if (hasFiles(event.dataTransfer)) { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; } },
    onDragLeave: event => { if (hasFiles(event.dataTransfer) && --depth.current <= 0) { depth.current = 0; setDragging(false); } },
    onDrop: event => {
      if (!hasFiles(event.dataTransfer)) return;
      event.preventDefault();
      depth.current = 0;
      setDragging(false);
      send(event.dataTransfer, "file");
    },
  } : {}, [active, send]);

  return {items, note, setNote, receive, remove, move, retry, fill, clear, register, send, setRoot, drop, dragging,
    ready: trayReady(items), busy: !!account && trayBusy(items), failed: trayFailed(items), missing: trayMissing(items)};
}
