"use client";
import { useRef, useState } from "react";
import { api, requestKey } from "@/lib/client-api";
import { promptTitle } from "@/lib/studio/project-title";
import { directorRequest } from "@/lib/video/director";

// 首页和工作台共用选择、报价和请求逻辑。重试使用原请求体，保存失败时只重试保存。
export default function useVideoDirector(project, caps) {
  const [preferred, setPreferred] = useState(() => {
    try { return localStorage.getItem("video-director") !== "false"; } catch { return true; }
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const attempt = useRef(null), lock = useRef(false);
  const { content } = project.draft;
  const available = content.video.mode === "video" && Boolean(caps?.directorAvailable ?? caps?.planningAvailable);
  const enabled = available && preferred;

  function toggle() {
    if (!available || lock.current) return;
    setPreferred(!preferred);
    setError("");
    try { localStorage.setItem("video-director", String(!preferred)); } catch { /* Session only. */ }
  }

  async function ask(input, retry = false) {
    if (!enabled || lock.current || !input.trim()) return;
    const text = input.trim();
    const body = directorRequest(content, text);
    const fingerprint = JSON.stringify(body);
    if (!retry && attempt.current?.fingerprint !== fingerprint) {
      attempt.current = { key: requestKey(), text, body, fingerprint };
    }
    const pending = attempt.current;
    if (!pending) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      if (!pending.applied) {
        const result = await api("/api/video/agent", { method: "POST", key: pending.key, body: pending.body });
        const p = result.proposal;
        const assistant = { id: requestKey(), role: "assistant", text: result.text,
          ...(result.kind === "ask" ? { type: "ask", questions: result.questions } : {}),
          ...(p ? { type: "proposal", proposal: p } : {}) };
        project.change(current => {
          const { video, messages } = current.content;
          const next = p ? { ...video, provider: p.provider, ratio: p.ratio, duration: p.duration, resolution: p.resolution,
            ...(p.provider !== video.provider ? { videoVariant: undefined, videoFields: undefined } : {}) } : video;
          return { ...current, name: messages.length ? current.name : promptTitle(text), content: { ...current.content,
            video: { ...next, prompt: video.prompt?.trim() === text ? "" : video.prompt },
            messages: [...messages, { id: requestKey(), role: "user", text }, assistant] } };
        });
        pending.applied = true;
      }
      const saved = await project.save();
      attempt.current = null;
      return saved;
    } catch (err) {
      setError(err.code || err.message || "REQUEST_FAILED");
      if (!pending.applied && err.status && !["REQUEST_IN_PROGRESS", "REQUEST_FAILED"].includes(err.code) && err.status !== 504) pending.key = requestKey();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return { ask, retry: () => attempt.current && ask(attempt.current.text, true), busy, error, available, enabled, toggle };
}
