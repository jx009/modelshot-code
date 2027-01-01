"use client";

import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {api} from "@/lib/client-api";
import {uploadImage} from "@/lib/upload-image";
import {collect, embeddedImage, grab} from "@/lib/video/screen-intake";
import {importDocument, markdownFile} from "@/lib/video/manuscript-import";
import {isClip, pickFrames} from "@/lib/video/recording";
import {ClipError, exportFrames, openClip, readClip} from "@/lib/video/recording-reader";
import {SCREEN_LIMIT, SCREEN_TYPES, trayBusy, trayFailed, trayFrames, trayInsertFrame, trayMissing, trayMove, trayPatch, trayReady, trayReceive, trayRemove} from "@/lib/video/screens";
import {useVideoDrafts} from "./VideoDrafts";

const NONE = [];
let serial = 0;
const newKey = () => `s${Date.now().toString(36)}${(serial++).toString(36)}`;
const previews = new WeakMap();
const fetching = new WeakSet();
const REMOTE_LIMIT = 2;

async function fetchScreenshot(url) {
  try {
    const image = await api("/api/upload/remote", {method: "POST", body: {url}, timeoutMs: 90000});
    if (image?.assetId) return {status: "ready", id: image.assetId};
    return {status: "missing", remoteError: {code: "INVALID_IMAGE_RESPONSE"}};
  } catch (error) {
    // 草稿只保留排查所需的错误标识，不存第三方返回的内容。
    const {code, status, traceId} = error || {};
    return {status: "missing", remoteError: {code, status, traceId}};
  }
}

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

// —— 操作录屏 ——
// 录屏在用户自己的浏览器里读，读完只留下挑出来的画面，像截图一样进清单；录屏本身不上传。
// 读一段要几十秒，期间用户可能从首页输入框走到高级创作页，所以读的过程不跟着哪个页面走：
// 进度写在创作草稿里（两个页面看到的是同一份），这里只记着“现在哪个页面的草稿是活的”。
// 草稿里每段录屏一项：{key, name, file, status, seconds, w, h, time, count, found, paused, saved, total, steps, relaxed, error, skipping}
// skipping：画面里有一块一直在动（多半是摄像头小窗），读的时候没看它。
// status：waiting 排队、reading 正在看画面、saving 正在保存画面、done 完成、failed 没读成（error 是原因）
const shelf = {drafts: null};
const reading = new Map();
let line = Promise.resolve();
const editDraft = update => shelf.drafts?.change("html", update);
const patchClip = (key, values) => editDraft(current => {
  const clips = current.clips || NONE;
  if (!clips.some(clip => clip.key === key)) return current;
  return {...current, clips: clips.map(clip => clip.key === key ? {...clip, ...(typeof values === "function" ? values(clip) : values)} : clip)};
});
const dropClip = key => editDraft(current => current.clips?.some(clip => clip.key === key) ? {...current, clips: current.clips.filter(clip => clip.key !== key)} : current);
export const clipBusy = clip => ["waiting", "reading", "saving"].includes(clip.status);
export const onPhone = () => typeof navigator !== "undefined" && (navigator.userAgentData?.mobile ?? /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || ""));

// 几段录屏一段一段读：同时读会互相拖慢，画面也更容易漏。
function readRecording(key, file) {
  const control = new AbortController();
  reading.set(key, control);
  line = line.then(async () => {
    if (control.signal.aborted) return;
    let clip;
    try {
      patchClip(key, {status: "reading"});
      clip = await openClip(file);
      patchClip(key, {seconds: clip.seconds, w: clip.w, h: clip.h});
      // again：发现画面里有一块一直在动（摄像头小窗），不看它从头再读一遍，之前找到的画面作废。
      const read = await readClip(clip, {signal: control.signal, onProgress: step => patchClip(key, current => ({
        time: step.time, count: step.found, paused: !!step.paused, ...(step.again ? {found: NONE, skipping: true} : {}),
        ...(step.frame ? {found: [...(current.found || NONE), step.frame].slice(-24)} : {})}))});
      // 清单里还剩几个位置，就最多挑几张。
      const room = SCREEN_LIMIT - (shelf.drafts?.draft("html").screens || NONE).length;
      if (room <= 0) throw new ClipError("full");
      const picked = pickFrames(read.runs, room);
      // 挑不出两张：要么画面几乎没变过，要么一直在动、从来没停下来。两种情况要说清楚是哪一种。
      if (picked.frames.length < 2) throw new ClipError(read.restless >= .5 ? "moving" : "still", {skipped: !!read.ignored});
      patchClip(key, {status: "saving", saved: 0, total: picked.frames.length, paused: false});
      const frames = (await exportFrames(clip, picked.frames, read, {signal: control.signal, onProgress: step => patchClip(key, {saved: step.saved})}))
        .map(frame => ({...frame, key: newKey()}));
      editDraft(current => {
        if (!current.clips?.some(entry => entry.key === key)) return current;
        const added = trayFrames(current.screens || NONE, key, frames);
        return {...current, screens: added.items, clips: current.clips.map(entry => entry.key === key
          ? {...entry, status: "done", found: NONE, steps: picked.found, relaxed: picked.relaxed || added.refused > 0, skipping: !!read.ignored} : entry)};
      });
    } catch (error) {
      if (error?.code === "stopped") dropClip(key);
      else patchClip(key, {status: "failed", error: error?.code || "format", found: NONE, paused: false, skipping: !!error?.skipped, ...(error?.seconds ? {seconds: error.seconds} : {})});
    } finally {
      clip?.close();
      reading.delete(key);
    }
  });
}

// 截图清单的全部动作：收文件、上传、取网络图片、排序、删除。
// 清单存在创作草稿里，首页输入框和高级创作页看到的是同一份。
export function useScreens({account, active = true}) {
  const drafts = useVideoDrafts();
  const draft = drafts.draft("html");
  const items = draft.screens || NONE;
  const clips = draft.clips || NONE;
  const note = draft.screenNote || null;
  const latest = useRef(drafts);
  useEffect(() => { latest.current = drafts; shelf.drafts = drafts; });
  const change = useCallback(update => latest.current.change("html", current => {
    const next = update(current.screens || NONE);
    return next === (current.screens || NONE) ? current : {...current, screens: next};
  }), []);
  const setNote = useCallback(value => latest.current.change("html", current => ({...current, screenNote: value})), []);

  // —— 上传 —— 没登录时截图先留在本机，登录后自动接着传。
  const started = useRef(new Set());
  useEffect(() => {
    if (!account) return;
    // 首页和高级创作页共享清单。按清单项去重，防止切换页面时重复取图。
    let slots = REMOTE_LIMIT - items.filter(item => fetching.has(item)).length;
    for (const item of items) {
      if (started.current.has(item.key)) continue;
      if (item.status === "queued" && item.file) {
        started.current.add(item.key);
        change(current => trayPatch(current, item.key, {status: "uploading"}));
        uploadImage(item.file).then(image => change(current => trayPatch(current, item.key, {status: "ready", id: image.assetId})),
          () => { started.current.delete(item.key); change(current => trayPatch(current, item.key, {status: "failed"})); });
      } else if (item.status === "fetching" && slots > 0 && !fetching.has(item)) {
        slots--;
        fetching.add(item);
        // 拖动排序保留对象，补图或移除会替换它。晚到的结果只能更新原来的那一项。
        fetchScreenshot(item.ref).then(result => change(current =>
          current.includes(item) ? trayPatch(current, item.key, result) : current));
      }
    }
  }, [items, account, change]);

  // —— 收东西 —— 返回要当作文稿的内容：{document} 是非 Markdown 的文档，{text, name} 是 Markdown 去掉图片后的正文。
  const receive = useCallback(async (source, origin = "file") => {
    // 粘贴时已在输入框校验过完整原稿，直接复用解析结果，不再读文件。
    const article = origin === "article" ? source : null;
    const {images = NONE, documents = NONE, clips: recordings = NONE, skipped = 0} = article ? {} : await collect(source);
    const first = documents[0]?.file;
    const parsed = article || (first && markdownFile(first.name) ? await importDocument(first) : null);
    const files = images.map(item => ({key: newKey(), name: item.file.name, path: item.path, file: item.file}));
    const pictures = (parsed?.images || []).map((image, i) => {
      const file = image.kind === "data" ? embeddedImage(image.ref, `image-${i + 1}`) : null;
      return {...image, key: newKey(), ...(file ? {file} : {})};
    }).filter(image => image.kind !== "data" || image.file);
    change(current => trayReceive(current, {files, images: pictures, origin}).items);
    // 更新函数稍后才执行，这里用同样的输入先算一遍，只为了给出提示。
    const {refused} = trayReceive(latest.current.draft("html").screens || NONE, {files, images: pictures, origin});
    // 录屏：手机浏览器读不动，直接说明；电脑上排队去读。
    const phone = recordings.length > 0 && onPhone();
    if (recordings.length && !phone) {
      const entries = recordings.map(item => ({key: newKey(), name: item.file.name, file: item.file, status: "waiting", seconds: 0, time: 0, count: 0, found: NONE}));
      shelf.drafts = latest.current;
      latest.current.change("html", current => ({...current, clips: [...(current.clips || NONE), ...entries]}));
      for (const entry of entries) readRecording(entry.key, entry.file);
    }
    const report = {refused, skipped: skipped + (parsed?.skipped || 0), dropped: parsed?.dropped || 0, clipPhone: phone,
      documents: Math.max(0, documents.length - 1), document: first && parsed?.text && pictures.length ? first.name : "",
      pasted: article?.text ? pictures.length - refused : 0};
    setNote(Object.values(report).some(Boolean) ? report : null);
    return parsed ? {text: parsed.text, name: first?.name || ""} : first ? {document: first} : {};
  }, [change, setNote]);

  // 移除一张。一段录屏的画面全移除了，这段录屏也跟着从清单上拿掉。
  const remove = useCallback(key => latest.current.change("html", current => {
    const list = current.screens || NONE, item = list.find(entry => entry.key === key);
    if (!item) return current;
    release(item);
    const screens = trayRemove(list, key);
    const gone = item.clip && !screens.some(entry => entry.clip === item.clip);
    return {...current, screens, ...(!screens.length && current.screenNote?.pasted ? {screenNote: null} : {}),
      ...(gone ? {clips: (current.clips || NONE).filter(clip => clip.key !== item.clip)} : {})};
  }), []);
  // 取消正在读的录屏，或者把读完的录屏连同它的画面一起移除。
  const removeClip = useCallback(key => {
    reading.get(key)?.abort();
    latest.current.change("html", current => {
      const list = current.screens || NONE;
      release((current.clips || NONE).find(clip => clip.key === key));
      list.filter(item => item.clip === key).forEach(release);
      return {...current, screens: list.filter(item => item.clip !== key), clips: (current.clips || NONE).filter(clip => clip.key !== key)};
    });
  }, []);
  // 作者自己从录屏里补一张画面。
  const addFrame = useCallback((clip, file, at) => change(current => trayInsertFrame(current, clip, {key: newKey(), file, at})), [change]);
  const move = useCallback((key, to) => change(current => trayMove(current, key, to)), [change]);
  const retry = useCallback(key => change(current => trayPatch(current, key, {status: "queued"})), [change]);
  const retryRemote = useCallback(() => change(current => current.map(item =>
    item.status === "missing" && item.remoteError && item.ref
      ? {...item, status: "fetching", remoteError: null} : item)), [change]);
  // 给缺图的位置单独指定一张图。
  const fill = useCallback((key, file) => {
    if (!file || !SCREEN_TYPES.includes(file.type)) return;
    started.current.delete(key);
    change(current => trayPatch(current, key, {status: "queued", file, remoteError: null}));
  }, [change]);
  const clear = useCallback(() => {
    latest.current.change("html", current => {
      (current.clips || NONE).forEach(clip => reading.get(clip.key)?.abort());
      (current.screens || NONE).forEach(release);
      return {...current, screens: NONE, clips: NONE, screenNote: null};
    });
  }, []);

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
      const files = [...(event.clipboardData?.files || [])].filter(file => SCREEN_TYPES.includes(file.type) || isClip(file));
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

  return {items, clips, note, setNote, receive, remove, removeClip, addFrame, move, retry, retryRemote, fill, clear, register, send, setRoot, drop, dragging,
    ready: trayReady(items), busy: (!!account && trayBusy(items)) || clips.some(clipBusy), failed: trayFailed(items), missing: trayMissing(items)};
}
