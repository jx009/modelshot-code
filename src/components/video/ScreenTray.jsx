"use client";

import {useRef, useState} from "react";
import {ChevronLeft, ChevronRight, Film, ImagePlus, LoaderCircle, Plus, RotateCw, X} from "lucide-react";
import {clock, CLIP_SECONDS} from "@/lib/video/recording";
import {currentFrame} from "@/lib/video/recording-reader";
import {SCREEN_LIMIT} from "@/lib/video/screens";
import {clipBusy, screenPreview} from "./useScreens";
import "./screens.css";

const names = (list, zh) => {
  const shown = list.slice(0, 3).map(item => item.name || (zh ? "未命名图片" : "untitled")).join(zh ? "、" : ", ");
  return list.length > 3 ? shown + (zh ? ` 等 ${list.length} 张` : ` and ${list.length - 3} more`) : shown;
};

function remoteProblem({code, status}, zh) {
  const t = (cn, en) => zh ? cn : en;
  switch (code) {
    case "UNAUTHORIZED": return t("登录已失效", "Sign in again");
    case "CROSS_ORIGIN_REQUEST": return t("站点来源受限", "Origin blocked");
    case "RATE_LIMITED": return t("请求太频繁", "Too many tries");
    case "INVALID_INPUT":
    case "UNSAFE_IMAGE_URL": return t("图片地址受限", "URL blocked");
    case "IMAGE_DNS_FAILED": return t("域名解析失败", "DNS failed");
    case "IMAGE_REDIRECT": return t("需要图片直链", "Use direct link");
    case "IMAGE_ACCESS_DENIED": return t("图床拒绝访问", "Access denied");
    case "IMAGE_NOT_FOUND": return t("原图不存在", "File not found");
    case "IMAGE_SOURCE_BUSY": return t("图床暂不可用", "Host busy");
    case "IMAGE_CONNECTION_FAILED": return t("图床连接失败", "Cannot connect");
    case "REQUEST_TIMEOUT":
    case "IMAGE_DOWNLOAD_TIMEOUT": return t("取图超时", "Timed out");
    case "INVALID_IMAGE_SIZE": return t("图片大小超限", "Too large");
    case "INVALID_IMAGE":
    case "INVALID_IMAGE_TYPE": return t("图片无法解码", "Invalid image");
    case "INVALID_IMAGE_RESPONSE": return t("取图响应异常", "Bad response");
    default: return status ? t(`取图失败 · ${status}`, `Error ${status}`) : t("网络图片取不到", "Could not fetch");
  }
}

const minutes = (seconds, zh) => {
  const whole = Math.round(seconds), m = Math.floor(whole / 60), s = whole % 60;
  return zh ? (m ? m + " 分 " : "") + s + " 秒" : (m ? m + " min " : "") + s + " s";
};
function clipProblem(clip, zh) {
  const t = (cn, en) => zh ? cn : en;
  return clip.error === "long" ? t(`这段录屏长 ${minutes(clip.seconds, true)}，最长支持 ${CLIP_SECONDS / 60} 分钟。请剪短，或只录要演示的那一段。`, `This recording is ${minutes(clip.seconds, false)} long. The limit is ${CLIP_SECONDS / 60} minutes. Trim it, or record only the part to demonstrate.`)
    : clip.error === "still" ? (clip.skipping ? t("这段录屏里没有看到操作：除了一直在动的那一块（比如摄像头小窗），画面几乎没有变化。", "No operation was found in this recording: apart from the area that keeps moving, such as a camera picture, the screen hardly changes.")
      : t("这段录屏里没有看到操作：画面从头到尾几乎没有变化。", "No operation was found in this recording: the picture hardly changes."))
    : clip.error === "moving" ? t("这段录屏的画面一直在动，找不到停下来的时刻，分不出一步一步的操作。请在每一步之后停一两秒，再录一次。", "The picture in this recording never stops moving, so the steps cannot be told apart. Pause for a second or two after each step and record again.")
    : clip.error === "full" ? t(`清单已经放满 ${SCREEN_LIMIT} 张，请先移除一些再加录屏。`, `The list already holds ${SCREEN_LIMIT} pictures. Remove some before adding a recording.`)
    : clip.error === "stuck" ? t("这段录屏读到一半读不下去了。请换一个浏览器，或重新导出为 MP4 后再试。", "Reading stopped partway. Try another browser, or export the recording as MP4 again.")
    : t("浏览器读不了这段录屏。请导出为 MP4（H.264 编码）后再试。", "The browser cannot read this recording. Export it as MP4 (H.264) and try again.");
}

// 一段操作录屏在清单上方的卡片：正在读的时候显示进度和已经找到的画面，读完以后可以补画面或移除。
function ClipCard({clip, count, zh, disabled, onRemove, onRecover}) {
  const t = (cn, en) => zh ? cn : en;
  if (clip.status === "failed") return <div className="sc-clip" data-status="failed" role="alert">
    <Film size={16} aria-hidden="true"/>
    <div><strong>{clip.name}</strong><p>{clipProblem(clip, zh)}</p></div>
    <button type="button" onClick={onRemove}>{t("知道了", "Dismiss")}</button>
  </div>;
  if (clip.status === "done") return <div className="sc-clip" data-status="done">
    <Film size={16} aria-hidden="true"/>
    <div><strong>{clip.name}</strong>
      <p>{t(`挑出 ${count} 个步骤画面。只用它找出操作步骤，原视频和声音不会出现在成片里。`, `${count} step${count === 1 ? "" : "s"} picked. The recording only supplies the steps. Its video and sound never appear in the film.`)}
        {clip.skipping && t(" 画面里一直在动的那一块（比如摄像头小窗）没有算作操作。", " The area that keeps moving, such as a camera picture, was not counted as an operation.")}
        {clip.relaxed && t(` 录屏里的步骤较多，为了不超过 ${SCREEN_LIMIT} 张，只留了停留较久的画面。`, ` It holds more steps than fit in ${SCREEN_LIMIT} pictures, so only the ones that stayed longest were kept.`)}</p></div>
    <button type="button" disabled={disabled} onClick={onRecover}><Plus size={13}/>{t("找回漏掉的画面", "Add a missed step")}</button>
    <button type="button" disabled={disabled} onClick={onRemove}>{t("移除这段录屏", "Remove recording")}</button>
  </div>;
  const size = clip.w ? `${clock(clip.seconds)} · ${clip.w}×${clip.h} · ` : "";
  const part = clip.status === "saving" ? (clip.total ? clip.saved / clip.total : 0) : clip.seconds ? Math.min(1, clip.time / clip.seconds) : 0;
  const state = clip.status === "waiting" ? t("排队中，前一段读完就开始。", "Waiting for the recording before it.")
    : clip.paused ? t("已暂停。回到这个页面会接着分析。", "Paused. It continues when you come back to this page.")
    : clip.status === "reading" && clip.skipping && !clip.count ? t(`画面里有一块一直在动（比如摄像头小窗），正在不看它重新分析 ${clock(clip.time)} / ${clock(clip.seconds)}`, `An area keeps moving, such as a camera picture. Analysing again without it ${clock(clip.time)} / ${clock(clip.seconds)}`)
    : clip.status === "saving" ? t(`正在保存画面 ${clip.saved} / ${clip.total}`, `Saving pictures ${clip.saved} / ${clip.total}`)
    : t(`正在看画面 ${clock(clip.time)} / ${clock(clip.seconds)} · 已找到 ${clip.count} 个步骤画面`, `Watching ${clock(clip.time)} / ${clock(clip.seconds)} · ${clip.count} step${clip.count === 1 ? "" : "s"} found`);
  return <div className="sc-clip" data-status={clip.status}>
    <Film size={16} aria-hidden="true"/>
    <div><strong>{clip.name}</strong>
      <p>{size}{t("在你的电脑上分析，录屏不会上传，声音不使用。", "Analysed on your computer. The recording is never uploaded and its sound is not used.")}</p></div>
    <button type="button" onClick={onRemove}>{t("取消", "Cancel")}</button>
    <progress max={1} value={part} aria-label={t("分析进度", "Analysis progress")}/>
    <p className="sc-clip-state" data-paused={clip.paused || undefined}>{state}</p>
    {!!clip.found?.length && <ul aria-hidden="true">{clip.found.map(frame => <li key={frame.at}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={frame.src} alt="" draggable={false}/><span>{clock(frame.at)}</span></li>)}</ul>}
  </div>;
}

// 找回漏掉的画面：作者自己把录屏拖到漏掉的那一步，加进清单。录屏只在本机播放。
function Recover({clip, frames, full, zh, onAdd, onClose}) {
  const t = (cn, en) => zh ? cn : en;
  const video = useRef(null);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(clip.seconds || 0);
  const [state, setState] = useState("");
  const [busy, setBusy] = useState(false);
  const jump = at => { if (video.current) { video.current.pause(); video.current.currentTime = at; } };
  async function add() {
    const player = video.current;
    if (!player || busy) return;
    if (full) { setState(t(`清单已经放满 ${SCREEN_LIMIT} 张，先移除一张再加。`, `The list is full at ${SCREEN_LIMIT}. Remove one first.`)); return; }
    if (frames.some(frame => Math.abs(frame.at - player.currentTime) < .3)) { setState(t("这一刻的画面已经在清单里了。", "This moment is already in the list.")); return; }
    setBusy(true);
    player.pause();
    try {
      const at = player.currentTime;
      onAdd(await currentFrame(player, clip.name), at);
      setState(t(`已加入 ${clock(at)} 的画面。`, `Added the picture at ${clock(at)}.`));
    } catch {
      setState(t("这一刻的画面没取到，请稍微挪一下再试。", "Could not take this picture. Move slightly and try again."));
    }
    setBusy(false);
  }
  return <div className="sc-recover">
    <header><strong>{t("找回漏掉的画面", "Add a missed step")}</strong><span>{clip.name}</span>
      <button type="button" onClick={onClose} aria-label={t("关闭", "Close")}><X size={15}/></button></header>
    <video ref={video} src={screenPreview(clip)} controls muted playsInline preload="auto"
      onLoadedMetadata={event => { if (Number.isFinite(event.currentTarget.duration)) setLength(event.currentTarget.duration); }}
      onTimeUpdate={event => setTime(event.currentTarget.currentTime)} onSeeked={event => setTime(event.currentTarget.currentTime)}/>
    <div className="sc-marks" role="group" aria-label={t("已经挑出的画面", "Pictures already picked")}>
      {length > 0 && frames.map(frame => <button type="button" key={frame.key} style={{left: Math.min(100, frame.at / length * 100) + "%"}} onClick={() => jump(frame.at)}
        title={clock(frame.at)} aria-label={t(`跳到 ${clock(frame.at)} 的画面`, `Go to the picture at ${clock(frame.at)}`)}/>)}
      {length > 0 && <i aria-hidden="true" style={{left: Math.min(100, time / length * 100) + "%"}}/>}
    </div>
    <p>{t("把进度条拖到漏掉的那一步，停在操作之前的画面上，再点「加入这一帧」。下面的竖线是已经挑出的画面，点一下可以跳过去。", "Drag to the step that was missed, stop on the picture just before the action, then add it. The marks below are the pictures already picked. Click one to jump there.")}</p>
    <footer>
      <span role="status">{state}</span>
      <button type="button" className="sc-add" disabled={busy} onClick={add}><Plus size={14}/>{t(`加入这一帧（${clock(time)}）`, `Add this frame (${clock(time)})`)}</button>
      <button type="button" onClick={onClose}>{t("完成", "Done")}</button>
    </footer>
  </div>;
}

// 输入框下面的截图托盘。不管截图是粘贴、拖进来、选文件还是从文档里读出来的，都排在这里；
// 从操作录屏里挑出来的画面也排在这里，带着它在录屏里的时间。
// 这里的顺序就是截图的编号；没有文字线索时，视频按这个顺序讲。
export default function ScreenTray({screens, zh, disabled, guest, manuscript, onlyScreens}) {
  const t = (cn, en) => zh ? cn : en;
  const {items, clips = [], note, missing, failed} = screens;
  const [open, setOpen] = useState(null);
  const [over, setOver] = useState(null);
  const [recover, setRecover] = useState(null);
  const dialog = useRef(null), slot = useRef(null), picker = useRef(null), recovery = useRef(null);
  if (!items.length && !clips.length && !note) return null;
  const waiting = items.filter(item => ["queued", "uploading", "fetching"].includes(item.status)).length;
  const remoteMissing = missing.filter(item => item.remoteError).length;
  const viewed = items.find(item => item.key === open);
  const recovered = clips.find(clip => clip.key === recover && clip.status === "done");
  function view(item) {
    setOpen(item.key);
    requestAnimationFrame(() => dialog.current?.showModal?.());
  }
  function findMissed(clip) {
    setRecover(clip.key);
    requestAnimationFrame(() => recovery.current?.showModal?.());
  }
  function label(item) {
    return item.status === "missing" ? (item.remoteError ? remoteProblem(item.remoteError, zh) : t("缺图", "Missing"))
      : item.status === "failed" ? t("没传上去", "Upload failed")
      : item.status === "fetching" ? guest ? t("登录后取图", "Fetches after sign-in") : t("正在取图", "Fetching")
      : item.status === "ready" ? "" : guest ? t("登录后上传", "Uploads after sign-in") : t("上传中", "Uploading");
  }
  return <section className="sc-tray" aria-label={t("操作截图", "Screenshots")}>
    {clips.map(clip => <ClipCard key={clip.key} clip={clip} zh={zh} disabled={disabled} count={items.filter(item => item.clip === clip.key).length}
      onRemove={() => screens.removeClip(clip.key)} onRecover={() => findMissed(clip)}/>)}
    {!!items.length && <header>
      <strong>{clips.some(clip => clip.status === "done") ? t(`操作演示素材 · ${items.length} 个画面`, `${items.length} picture${items.length > 1 ? "s" : ""} to demonstrate`)
        : t(`操作截图 ${items.length} 张`, `${items.length} screenshot${items.length > 1 ? "s" : ""}`)}</strong>
      <span>{t("视频会把这些界面还原出来演示操作。编号就是默认的讲解顺序，可以拖动调整。", "The film rebuilds these screens and demonstrates each step. Numbers set the default order. Drag to reorder.")}</span>
      <button type="button" disabled={disabled} onClick={screens.clear}>{t("清空", "Clear")}</button>
    </header>}
    {!!items.length && <ol>
      {items.map((item, index) => {
        const url = screenPreview(item);
        const state = label(item);
        const error = item.remoteError;
        const detail = error && [error.code, error.status && `HTTP ${error.status}`, error.traceId].filter(Boolean).join(" · ");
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
          {item.clip && <i title={t("来自录屏，这是它在录屏里的时间", "From a recording, at this time")}><Film size={10} aria-hidden="true"/>{clock(item.at)}</i>}
          {state && <em role="status" title={detail}>{["queued", "uploading", "fetching"].includes(item.status) && !guest && <LoaderCircle size={12} className="animate-spin"/>}{state}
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
      {!!note?.pasted && manuscript && <p>{t(`已按原文顺序提取 ${note.pasted} 张截图，图片链接已从原稿中移除。`,
        `Extracted ${note.pasted} screenshot${note.pasted === 1 ? "" : "s"} in article order and removed the image links from the manuscript.`)}</p>}
      {!!waiting && !guest && <p>{t(`正在上传 ${waiting} 张截图，传完才能开始创作。`, `Uploading ${waiting} screenshot${waiting > 1 ? "s" : ""}. Start becomes available when they finish.`)}</p>}
      {!!failed.length && <p className="sc-warn">{t(`有 ${failed.length} 张截图没传上去，请点「重试」或移除后再开始。`, `${failed.length} screenshot${failed.length > 1 ? "s" : ""} failed to upload. Retry or remove before starting.`)}</p>}
      {!!missing.length && <p className="sc-warn">
        {!!remoteMissing && !guest && <button type="button" disabled={disabled} onClick={screens.retryRemote}>
          {t(`重试取图（${remoteMissing} 张）`, `Retry fetching ${remoteMissing} image${remoteMissing > 1 ? "s" : ""}`)}</button>}
        {remoteMissing === missing.length
          ? t("也可以点缺图的位置手动补图。跳过的截图会用普通画面代替。", "You can also click a missing screenshot to add its file. Skipped screenshots use ordinary scenes.")
          : t(`文档里还有 ${missing.length} 张图没拿到：${names(missing, true)}。把图片、图片所在的文件夹或压缩包拖进来，会自动按文件名对上。不补也能开始，这几处会用普通画面代替。`,
            `${missing.length} image${missing.length > 1 ? "s" : ""} from the document ${missing.length > 1 ? "are" : "is"} still missing: ${names(missing, false)}. Drop the files, their folder or an archive here to match them by name. You can also start without them.`)}
      </p>}
      {note?.document && manuscript && onlyScreens && <p>{t(`「${note.document}」的正文已放进视频原稿。`, `The text of “${note.document}” is now the manuscript.`)}
        <button type="button" disabled={disabled} onClick={() => { onlyScreens(); screens.setNote({...note, document: ""}); }}>{t("只要截图，不用它的正文", "Keep only its screenshots")}</button></p>}
      {!!note?.refused && <p className="sc-warn">{t(`一部视频最多 ${SCREEN_LIMIT} 张截图，多出的 ${note.refused} 张没有加入。`, `A film takes up to ${SCREEN_LIMIT} screenshots. ${note.refused} were not added.`)}</p>}
      {!!note?.dropped && <p className="sc-warn">{t(`文档里的图片超过 ${SCREEN_LIMIT} 张，只取了前 ${SCREEN_LIMIT} 张。`, `The document has more than ${SCREEN_LIMIT} images. Only the first ${SCREEN_LIMIT} were taken.`)}</p>}
      {!!note?.skipped && <p>{t(`有 ${note.skipped} 个文件不是 PNG、JPG、WebP 图片或文档，已跳过。`, `${note.skipped} file${note.skipped > 1 ? "s were" : " was"} skipped. Use PNG, JPG or WebP images.`)}</p>}
      {!!note?.documents && <p>{t(`一次只读一份文档，另外 ${note.documents} 份没有读。`, `Only one document is read at a time. ${note.documents} more were ignored.`)}</p>}
      {note?.clipPhone && <p className="sc-warn">{t("录屏要在电脑浏览器里添加：手机读不动。手机上录的视频，传到电脑后就可以用。", "Add recordings from a desktop browser. A recording made on a phone works once you move it to a computer.")}</p>}
      {clips.some(clipBusy) && <p>{t("录屏分析完才能开始创作。", "Start becomes available when the recording has been analysed.")}</p>}
    </div>
    <dialog ref={recovery} className="sc-view" onClose={() => setRecover(null)} onClick={event => { if (event.target === recovery.current) recovery.current.close(); }}>
      {recovered && <Recover key={recovered.key} clip={recovered} zh={zh} frames={items.filter(item => item.clip === recovered.key)} full={items.length >= SCREEN_LIMIT}
        onAdd={(file, at) => screens.addFrame(recovered.key, file, at)} onClose={() => recovery.current?.close()}/>}
    </dialog>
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
