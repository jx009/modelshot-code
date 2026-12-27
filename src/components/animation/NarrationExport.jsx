"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { downloadBlob } from "@/lib/video/export";
import { isNarration, narrationWave } from "@/lib/video/narration-export";

export default function NarrationExport({ tracks = [], duration, name, zh, disabled }) {
  const t = (cn, en) => zh ? cn : en;
  const active = useRef(null);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => () => active.current?.abort(), []);

  if (!tracks?.some(isNarration)) return null;
  const muted = !tracks.some(track => isNarration(track) && track.volume > 0);
  const busy = progress !== null;
  async function download() {
    if (active.current || muted || disabled) return;
    if (!window.OfflineAudioContext) {
      setError(t("此浏览器不支持音频导出，请换用其他浏览器。", "This browser cannot export audio. Try another browser."));
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    setError("");
    setProgress(0);
    try {
      const blob = await narrationWave(tracks, duration, { signal: controller.signal, onProgress: setProgress });
      if (!controller.signal.aborted) downloadBlob(blob, `${name || "animation"}-${t("旁白", "narration")}.wav`);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure?.shot
        ? t(`第 ${failure.shot} 镜的旁白读取失败，请重新加载后重试。`, `Could not read narration for shot ${failure.shot}. Reload and try again.`)
        : t("旁白导出失败，请确认人声能正常播放后重试。", "Export failed. Check that the narration plays and try again."));
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setProgress(null);
    }
  }

  return <>
    <button type="button" disabled={disabled || muted || busy} aria-busy={busy} onClick={download}
      title={t("免费导出与视频等长的旁白，不含配乐和音效。", "Free audio aligned to the video, without music or effects.")}>
      {busy && <LoaderCircle size={14} aria-hidden="true" className="animate-spin" />}
      {busy ? t(`正在导出旁白 ${progress}%`, `Exporting narration ${progress}%`) : t("仅导出旁白 WAV", "Export narration only (WAV)")}
    </button>
    {muted && <p>{t("旁白已静音，请调高人声音量并保存后再导出。", "Raise and save the narration volume before exporting.")}</p>}
    {error && <p role="alert">{error}</p>}
  </>;
}
