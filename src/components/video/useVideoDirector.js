"use client";
import { useRef, useState } from "react";
import { api, requestKey } from "@/lib/client-api";
import { promptTitle } from "@/lib/studio/project-title";

/**
 * 智能导演 Hook：ask(text) 发送用户消息，retry() 重试上次失败的调用。
 * 自动追加用户/助手消息到 project，应用方案参数到 draft.content.video，保存。
 * 幂等处理：同一条用户消息（内容没变）复用同一个 key，服务端会重放已有结果。
 */
export default function useVideoDirector(project, caps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const attempt = useRef(null);
  const lock = useRef(false);

  async function ask(text) {
    if (lock.current || !text.trim()) return;
    lock.current = true;
    setBusy(true);
    setError("");

    const userMessage = text.trim();
    const video = project.draft.content.video;

    // 幂等：同一条用户消息复用 key。
    if (attempt.current?.text !== userMessage) {
      attempt.current = { text: userMessage, key: requestKey() };
    }

    try {
      const result = await api("/api/video/agent", {
        method: "POST",
        key: attempt.current.key,
        body: {
          messages: project.draft.content.messages.slice(-8).map(msg => ({ role: msg.role, text: msg.text })),
          assetId: video.media.find(item => item.type === "image")?.id,
          video: {
            provider: video.provider,
            ratio: video.ratio,
            duration: video.duration,
            resolution: video.resolution,
            videoVariant: video.videoVariant,
            videoFields: video.videoFields,
            media: video.media.map(item => ({ id: item.id, type: item.type })),
          },
        },
      });

      // 追加用户消息（如果是首条对话还要改项目名）。
      const isFirst = !project.draft.content.messages.length;
      project.change(current => ({
        ...current,
        name: isFirst ? promptTitle(userMessage) : current.name,
        content: {
          ...current.content,
          messages: [
            ...current.content.messages,
            { id: requestKey(), role: "user", text: userMessage },
          ],
        },
      }));

      // 追加助手消息。
      const assistantMessage = {
        id: requestKey(),
        role: "assistant",
        text: result.text,
        ...(result.kind === "ask" ? { type: "ask", questions: result.questions } : {}),
        ...(result.kind === "proposal" ? { type: "proposal", proposal: result.proposal } : {}),
      };

      project.change(current => ({
        ...current,
        content: {
          ...current.content,
          messages: [...current.content.messages, assistantMessage],
        },
      }));

      // 如果是方案，把参数应用到草稿上（模型切换时清空 variant/fields）。
      if (result.kind === "proposal" && result.proposal) {
        const p = result.proposal;
        const providerChanged = p.provider && p.provider !== video.provider;
        project.change(current => ({
          ...current,
          content: {
            ...current.content,
            video: {
              ...current.content.video,
              provider: p.provider,
              ratio: p.ratio,
              duration: p.duration,
              resolution: p.resolution,
              ...(providerChanged ? { videoVariant: undefined, videoFields: undefined } : {}),
            },
          },
        }));
      }

      await project.save();
      attempt.current = null;
    } catch (err) {
      setError(err.code || err.message);
      // 确定性错误清空 attempt，不确定的保留以便重试。
      if (err.code && err.code !== "REQUEST_IN_PROGRESS" && err.code !== "REQUEST_FAILED") {
        attempt.current = null;
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function retry() {
    if (!attempt.current) return;
    await ask(attempt.current.text);
  }

  return { ask, retry, busy, error, available: caps?.planningAvailable };
}
