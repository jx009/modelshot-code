"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { ArrowUpRight, Clapperboard, Link2Off, LoaderCircle, RefreshCw, Sparkles } from "lucide-react";
import BrandLogo from "@/components/BrandLogo";
import { useAuth } from "@/components/auth/AuthProvider";
import VideoPlayer from "@/components/ui/VideoPlayer";
import { FILM_STREAM, readFilmStream } from "@/lib/video/film-stream";
import styles from "./share.module.css";

const SharePlayer = dynamic(() => import("./SharePlayer"), {
  loading: () => <div className={styles.placeholder}><LoaderCircle className="animate-spin" aria-hidden="true"/></div>,
});

async function openFilm(link, signal, allowStream) {
  const mp4 = /^mp4\.([a-zA-Z0-9_-]{1,128})\.([a-f0-9]{64})$/.exec(link);
  if (!mp4 && !/^[a-zA-Z0-9_-]{1,64}\.[a-f0-9]{64}$/.test(link)) return { error: "invalid" };
  const response = await fetch(mp4 ? `/api/video/share/${mp4[1]}` : "/api/animation/share", {
    method: "POST", signal, cache: "no-store", credentials: "same-origin",
    headers: mp4 ? { "Content-Type": "application/json" } : {
      Accept: "application/json", "X-Film-Score": "1",
      ...(allowStream && typeof ReadableStream !== "undefined" && typeof TextDecoder !== "undefined" && "body" in Response.prototype ? { "X-Film-Stream": "1" } : {}),
    },
    body: mp4 ? JSON.stringify({ token: mp4[2] }) : new URLSearchParams({ link }),
  });
  if (!response.ok) return { error: response.status === 404 ? "unavailable" : response.status === 429 ? "busy" : "network" };
  const streamed = response.headers?.get("content-type")?.split(";")[0] === FILM_STREAM;
  const film = streamed ? await readFilmStream(response, signal) : await response.json();
  if (mp4) return { film };
  const { audio, tracks, ...screen } = film;
  const sources = [];
  const mix = tracks.map(({ input, type, length, ...track }) => {
    if (Array.isArray(audio[input]?.cues)) return {...track,input,duration:length,cues:audio[input].cues};
    if (streamed) return { ...track, input, duration: length, bytes: audio[input] };
    sources[input] ??= `data:${type};base64,${audio[input]}`;
    return { ...track, input, duration: length, src: sources[input] };
  });
  return { film: { ...screen, tracks: mix } };
}

export default function SharedFilm({ locale, canCreate = true }) {
  const zh = locale === "zh", t = (cn, en) => zh ? cn : en;
  const router = useRouter(), auth = useAuth(), { data: session, status } = useSession();
  const player = useRef(null), movie = useRef(null);
  const restart = useRef(null);
  const [{ film, error }, setView] = useState({});
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let controller;
    async function load() {
      controller?.abort();
      const hash = window.location.hash;
      if (restart.current?.hash !== hash) restart.current = null;
      const retry = restart.current;
      const request = new AbortController();
      controller = request;
      const { signal } = request;
      setView({});
      const timeout = setTimeout(() => {
        if (!signal.aborted) { request.abort(); setView({ error: "network" }); }
      }, 60000);
      try {
        const result = await openFilm(hash.slice(1), signal, !retry);
        if (!signal.aborted) {
          if (result.film && retry) result.film.initialTime = retry.time;
          setView(result);
        }
      } catch { if (!signal.aborted) setView({ error: "network" }); }
      finally { clearTimeout(timeout); }
    }
    void load();
    window.addEventListener("hashchange", load);
    return () => { controller?.abort(); window.removeEventListener("hashchange", load); };
  }, [revision]);

  // Retry via the original JSON format in case a proxy cut the stream.
  // Restore the frame only for this link, and wait for a fresh tap for audio.
  function reload(time) {
    restart.current = { hash: window.location.hash, time };
    setRevision(n => n + 1);
  }

  function create() {
    player.current?.pause(); movie.current?.pause();
    const destination = `/${locale}/video`;
    if (session?.user?.id) router.push(destination);
    else auth.open({ callbackUrl: destination });
  }
  const errors = {
    invalid: t("链接不完整，请让朋友重新发送。", "This link is incomplete. Ask for a new one."),
    unavailable: t("视频已过期、已关闭分享或暂不可用。", "The link has expired, was revoked or is unavailable."),
    busy: t("现在观看的人较多，请稍后再试。", "Too many viewers right now. Please try again later."),
    network: t("视频加载失败，请检查网络后重试。", "Couldn't load the video. Check your connection and try again."),
    playback: t("无法播放这条视频，请重新加载或换个浏览器。", "Playback failed. Reload or try another browser."),
  };
  const ratio = film?.width && film?.height ? film.width / film.height : 16 / 9;
  return <main className={styles.page}>
    <header className={styles.header}>
      <a href={`/${locale}`} className={styles.brand} aria-label={t("来塔绘梦首页", "Letai Draw home")}><BrandLogo/></a>
      <h1><Clapperboard size={16}/>{t("视频作品", "Shared film")}</h1>
    </header>
    <div className={styles.body}>
      {film ? <section className={styles.screen} style={{ "--film-ratio": ratio }} aria-label={t("观看视频", "Watch film")}>
        {film.kind === "mp4" ? <div className={styles.movie}
          onErrorCapture={event => { if (event.target.tagName === "VIDEO") setView({ error: "playback" }); }}
          onLoadedMetadataCapture={event => {
            const video = event.target;
            movie.current = video;
            if (video.videoWidth && video.videoHeight) setView({ film: { ...film, width: video.videoWidth, height: video.videoHeight } });
          }}>
          <VideoPlayer src={film.src} zh={zh}/>
        </div> : <SharePlayer ref={player} zh={zh} preview={film.preview} tracks={film.tracks} width={film.width} height={film.height}
          duration={film.duration} initialTime={film.initialTime} reload={reload}/>}
      </section> : <section className={styles.placeholder} role={error ? "alert" : "status"}>
        {error ? <><Link2Off size={28}/><p>{errors[error]}</p>
          {error !== "invalid" && <button type="button" onClick={() => reload(restart.current?.time || 0)}><RefreshCw size={15}/>{t("重新加载", "Reload")}</button>}</>
          : <><LoaderCircle size={25} className="animate-spin"/><p>{t("正在加载视频…", "Loading film…")}</p></>}
      </section>}
      {canCreate && <section className={styles.invite}>
        <div><h2><Sparkles size={18}/>{t("下一条，讲你的故事", "Tell your own story")}</h2>
          <p>{t("写下一个想法，让 AI 帮你做分镜、配旁白，生成视频。", "Start with an idea. Let AI create the scenes, voiceover and film.")}</p>
        </div>
        <button type="button" onClick={create} disabled={status === "loading"}>{t("我也来做一个", "Make my own")}<ArrowUpRight size={17}/></button>
      </section>}
      {film?.notices && <details className={styles.credits}><summary>{t("素材署名与许可", "Credits and licenses")}</summary><pre>{film.notices}</pre></details>}
    </div>
  </main>;
}
