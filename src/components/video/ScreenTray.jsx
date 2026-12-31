"use client";

import {useRef, useState} from "react";
import {ChevronLeft, ChevronRight, ImagePlus, LoaderCircle, RotateCw, X} from "lucide-react";
import {SCREEN_LIMIT} from "@/lib/video/screens";
import {screenPreview} from "./useScreens";
import "./screens.css";

const names = (list, zh) => {
  const shown = list.slice(0, 3).map(item => item.name || (zh ? "未命名图片" : "untitled")).join(zh ? "、" : ", ");
  return list.length > 3 ? shown + (zh ? ` 等 ${list.length} 张` : ` and ${list.length - 3} more`) : shown;
};

// 输入框下面的截图托盘。不管截图是粘贴、拖进来、选文件还是从文档里读出来的，都排在这里。
// 这里的顺序就是截图的编号；没有文字线索时，视频按这个顺序讲。
export default function ScreenTray({screens, zh, disabled, guest, manuscript, onlyScreens}) {
  const t = (cn, en) => zh ? cn : en;
  const {items, note, missing, failed} = screens;
  const [open, setOpen] = useState(null);
  const [over, setOver] = useState(null);
  const dialog = useRef(null), slot = useRef(null), picker = useRef(null);
  if (!items.length && !note) return null;
  const waiting = items.filter(item => ["queued", "uploading", "fetching"].includes(item.status)).length;
  const viewed = items.find(item => item.key === open);
  function view(item) {
    setOpen(item.key);
    requestAnimationFrame(() => dialog.current?.showModal?.());
  }
  function label(item) {
    return item.status === "missing" ? (item.remote ? t("网络图片取不到", "Could not fetch") : t("缺图", "Missing"))
      : item.status === "failed" ? t("没传上去", "Upload failed")
      : item.status === "fetching" ? t("正在取图", "Fetching")
      : item.status === "ready" ? "" : guest ? t("登录后上传", "Uploads after sign-in") : t("上传中", "Uploading");
  }
  return <section className="sc-tray" aria-label={t("操作截图", "Screenshots")}>
    {!!items.length && <header>
      <strong>{t(`操作截图 ${items.length} 张`, `${items.length} screenshot${items.length > 1 ? "s" : ""}`)}</strong>
      <span>{t("视频会把这些界面还原出来演示操作。编号就是默认的讲解顺序，可以拖动调整。", "The film rebuilds these screens and demonstrates each step. Numbers set the default order. Drag to reorder.")}</span>
      <button type="button" disabled={disabled} onClick={screens.clear}>{t("清空", "Clear")}</button>
    </header>}
    {!!items.length && <ol>
      {items.map((item, index) => {
        const url = screenPreview(item);
        const state = label(item);
        return <li key={item.key} draggable={!disabled} data-status={item.status} data-over={over === item.key || undefined}
          onDragStart={event => { event.dataTransfer.setData("application/x-screen", item.key); event.dataTransfer.effectAllowed = "move"; }}
          onDragOver={event => { if ([...event.dataTransfer.types].includes("application/x-screen")) { event.preventDefault(); setOver(item.key); } }}
          onDragLeave={() => setOver(current => current === item.key ? null : current)}
          onDrop={event => {
            const key = event.dataTransfer.getData("application/x-screen");
            setOver(null);
            if (!key) return;
            event.preventDefault();
            event.stopPropagation();
            screens.move(key, index);
          }}>
          {url ? <button type="button" className="sc-thumb" style={{backgroundImage: `url("${url}")`}} onClick={() => view(item)}
            aria-label={t(`查看第 ${index + 1} 张截图`, `View screenshot ${index + 1}`)}/>
            : <button type="button" className="sc-thumb sc-empty" disabled={disabled} title={item.ref || item.name}
              onClick={() => { slot.current = item.key; picker.current?.click(); }}
              aria-label={t(`为第 ${index + 1} 张补上图片：${item.name}`, `Add the file for screenshot ${index + 1}: ${item.name}`)}>
              <ImagePlus size={16}/><span>{item.name}</span></button>}
          <b aria-hidden="true">{index + 1}</b>
          {state && <em role="status">{["queued", "uploading", "fetching"].includes(item.status) && !guest && <LoaderCircle size={12} className="animate-spin"/>}{state}
            {item.status === "failed" && <button type="button" disabled={disabled} onClick={() => screens.retry(item.key)}><RotateCw size={12}/>{t("重试", "Retry")}</button>}</em>}
          <span className="sc-actions">
            <button type="button" disabled={disabled || !index} onClick={() => screens.move(item.key, index - 1)} aria-label={t(`第 ${index + 1} 张前移`, `Move screenshot ${index + 1} earlier`)}><ChevronLeft size={13}/></button>
            <button type="button" disabled={disabled || index === items.length - 1} onClick={() => screens.move(item.key, index + 1)} aria-label={t(`第 ${index + 1} 张后移`, `Move screenshot ${index + 1} later`)}><ChevronRight size={13}/></button>
            <button type="button" disabled={disabled} onClick={() => screens.remove(item.key)} aria-label={t(`移除第 ${index + 1} 张`, `Remove screenshot ${index + 1}`)}><X size={13}/></button>
          </span>
        </li>;
      })}
      {items.length < SCREEN_LIMIT && <li className="sc-more">
        <button type="button" className="sc-thumb sc-empty" disabled={disabled} onClick={() => { slot.current = null; picker.current?.click(); }}>
          <ImagePlus size={16}/><span>{t("添加截图", "Add")}</span></button>
      </li>}
    </ol>}
    <input hidden ref={picker} type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={event => {
      const files = [...event.target.files];
      event.target.value = "";
      if (slot.current && files[0]) screens.fill(slot.current, files[0]);
      else if (files.length) screens.send(files, "file");
    }}/>
    <div className="sc-notes" aria-live="polite">
      {!!waiting && !guest && <p>{t(`正在上传 ${waiting} 张截图，传完才能开始创作。`, `Uploading ${waiting} screenshot${waiting > 1 ? "s" : ""}. Start becomes available when they finish.`)}</p>}
      {!!failed.length && <p className="sc-warn">{t(`有 ${failed.length} 张截图没传上去，请点「重试」或移除后再开始。`, `${failed.length} screenshot${failed.length > 1 ? "s" : ""} failed to upload. Retry or remove before starting.`)}</p>}
      {!!missing.length && <p className="sc-warn">{t(`文档里还有 ${missing.length} 张图没拿到：${names(missing, true)}。把图片、图片所在的文件夹或压缩包拖进来，会自动按文件名对上。不补也能开始，这几处会用普通画面代替。`,
        `${missing.length} image${missing.length > 1 ? "s" : ""} from the document ${missing.length > 1 ? "are" : "is"} still missing: ${names(missing, false)}. Drop the files, their folder or an archive here to match them by name. You can also start without them.`)}</p>}
      {note?.document && manuscript && onlyScreens && <p>{t(`「${note.document}」的正文已放进视频原稿。`, `The text of “${note.document}” is now the manuscript.`)}
        <button type="button" disabled={disabled} onClick={() => { onlyScreens(); screens.setNote({...note, document: ""}); }}>{t("只要截图，不用它的正文", "Keep only its screenshots")}</button></p>}
      {!!note?.refused && <p className="sc-warn">{t(`一部视频最多 ${SCREEN_LIMIT} 张截图，多出的 ${note.refused} 张没有加入。`, `A film takes up to ${SCREEN_LIMIT} screenshots. ${note.refused} were not added.`)}</p>}
      {!!note?.dropped && <p className="sc-warn">{t(`文档里的图片超过 ${SCREEN_LIMIT} 张，只取了前 ${SCREEN_LIMIT} 张。`, `The document has more than ${SCREEN_LIMIT} images. Only the first ${SCREEN_LIMIT} were taken.`)}</p>}
      {!!note?.skipped && <p>{t(`有 ${note.skipped} 个文件不是 PNG、JPG、WebP 图片或文档，已跳过。`, `${note.skipped} file${note.skipped > 1 ? "s were" : " was"} skipped. Use PNG, JPG or WebP images.`)}</p>}
      {!!note?.documents && <p>{t(`一次只读一份文档，另外 ${note.documents} 份没有读。`, `Only one document is read at a time. ${note.documents} more were ignored.`)}</p>}
    </div>
    <dialog ref={dialog} className="sc-view" onClose={() => setOpen(null)} onClick={event => { if (event.target === dialog.current) dialog.current.close(); }}>
      {viewed && <figure>
        {/* 这里要看清截图上的小字，用原图而不是缩略图。 */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={screenPreview(viewed, true)} alt={viewed.alt || viewed.name || ""} draggable={false}/>
        <figcaption>
          <span>{t(`第 ${items.indexOf(viewed) + 1} 张`, `Screenshot ${items.indexOf(viewed) + 1}`)}{viewed.name ? ` · ${viewed.name}` : ""}</span>
          {viewed.before && <small>{t("它在文档里的位置：", "Where it sits in the document: ")}…{viewed.before.slice(-60)}</small>}
          <button type="button" onClick={() => dialog.current?.close()}><X size={14}/>{t("关闭", "Close")}</button>
        </figcaption>
      </figure>}
    </dialog>
  </section>;
}
