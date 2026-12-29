import {lazy, Suspense, useEffect, useState} from "react";
import {LoaderCircle, Play, RefreshCw, UserRound, X} from "lucide-react";
import Modal from "@/components/ui/Modal";
import VideoPlayer from "@/components/ui/VideoPlayer";
import {canStreamFilm, readFilm} from "@/lib/video/film-stream";
import styles from "../../share/share.module.css";

const SharePlayer = lazy(() => import("../../share/SharePlayer"));

const network = "视频加载失败，请检查网络后重试。";
const problems = {
  VIDEO_RECORD_UNFINISHED:"这条记录还没有完成制作，暂无成片。",
  VIDEO_RECORD_NOT_FOUND:"记录不存在，或不包含视频文件。",
  ANIMATION_RUN_NOT_FOUND:"记录不存在，可能已被用户删除。",
  VIDEO_FILE_MISSING:"视频文件已被用户删除或清理，无法播放。",
  ASSET_NOT_FOUND:"作品引用的素材已被删除，无法还原播放。",
  ANIMATION_INVALID_FILE:"作品文件不完整，无法还原播放。",
  RATE_LIMITED:"打开过于频繁，请稍后再试。",
};
const playback = "无法播放这条视频，请重新加载或换个浏览器。";

// A plan has no footage. Unfinished versions stay in the owner's studio.
export const playable = r => r.kind === "video" ? r.status === "succeeded" && r.operation !== "motion-plan" : r.status === "completed";

async function openFilm(id, stream, signal) {
  const response = await fetch("/api/admin/video-records/playback", {
    method:"POST", signal, cache:"no-store", body:JSON.stringify({id}),
    headers:{"Content-Type":"application/json","X-Film-Pictures":"1", ...(stream && canStreamFilm() ? {"X-Film-Stream":"1"} : {})},
  });
  if (response.ok) return {film:await readFilm(response, signal)};
  const {code} = await response.json().catch(() => ({}));
  return {error:problems[code] || network};
}

export function RecordFilm({id}) {
  // A retry asks for plain JSON in case a proxy cut the stream, and keeps the playhead.
  const [attempt, start] = useState({stream:true, time:0});
  const [state, set] = useState(null);
  useEffect(() => {
    const request = new AbortController(), {signal} = request;
    const timer = setTimeout(() => {
      set({attempt, error:network});
      request.abort();
    }, 60000);
    openFilm(id, attempt.stream, signal)
      .then(result => {if (!signal.aborted) set({attempt, ...result});})
      .catch(() => {if (!signal.aborted) set({attempt, error:network});})
      .finally(() => clearTimeout(timer));
    return () => {clearTimeout(timer);request.abort();};
  }, [id, attempt]);

  const {film, error} = state?.attempt === attempt ? state : {};
  const reload = (time = 0) => start({stream:false, time});
  const loading = <div className="vr-feedback" role="status"><LoaderCircle className="vr-spinner" size={17} aria-hidden="true"/>正在加载视频…</div>;
  if (error) return <div className="vr-feedback" role="alert">{error}
    <button type="button" className="vr-btn" onClick={() => reload()}><RefreshCw size={14} aria-hidden="true"/>重新加载</button>
  </div>;
  if (!film) return loading;
  const ratio = film.width && film.height ? film.width / film.height : 16 / 9;
  return <div className={`${styles.screen} vr-film`} style={{"--film-ratio":ratio}}>
    {film.kind === "mp4" ? <div className={styles.movie}
      onErrorCapture={event => {if (event.target.tagName === "VIDEO") set({attempt, error:playback});}}
      onLoadedMetadataCapture={({target}) => {
        if (target.videoWidth && target.videoHeight) set({attempt, film:{...film, width:target.videoWidth, height:target.videoHeight}});
      }}>
      <VideoPlayer src={film.src}/>
    </div> : <Suspense fallback={loading}>
      <SharePlayer zh recordId={id} pictureCount={film.pictureCount} preview={film.preview} tracks={film.tracks} width={film.width} height={film.height}
        duration={film.duration} initialTime={attempt.time} reload={reload}/>
    </Suspense>}
  </div>;
}

// Opening a film is audited, so the details wait for an explicit click.
export function RecordFilmSection({record}) {
  const [shown, show] = useState(false);
  if (!playable(record)) return null;
  return <section aria-label="成片">
    {shown ? <RecordFilm id={record.id}/> : <button type="button" className="vr-btn" onClick={() => show(true)}>
      <Play size={14} aria-hidden="true"/>播放视频
    </button>}
  </section>;
}

export function FilmDialog({record:r, close}) {
  return <Modal label="播放视频" onClose={close} className="vr-dialog">
    <header className="vr-dialog-head">
      <h2 tabIndex={-1}>{r.name || "未命名视频"}{r.version ? " · V" + r.version : ""}</h2>
      <button type="button" className="vr-icon" aria-label="关闭" onClick={close}><X size={18}/></button>
    </header>
    <div className="vr-dialog-content">
      <p><UserRound className="vr-film-icon" size={13} aria-hidden="true"/>{r.email || r.owner}</p>
      <RecordFilm id={r.id}/>
    </div>
  </Modal>;
}
