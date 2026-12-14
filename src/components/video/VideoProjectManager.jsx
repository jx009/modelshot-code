"use client";

import { useRef, useState } from "react";
import { useSession } from "next-auth/react";
import ProjectManager from "@/components/studio/ProjectManager";
import { animationMessage } from "@/components/animation/messages";
import { api, requestKey } from "@/lib/client-api";
import { projectHref } from "@/lib/creation/project-links";
import { invalidateProjectLists } from "@/lib/studio/project-list";
import { videoMessage } from "@/lib/video/messages";

export function useVideoProjects() {
  const [open, setOpen] = useState(false);
  // Keep the same key if a timed-out copy is retried after reopening the dialog.
  const pending = useRef(null);
  return { open, show: () => setOpen(true), close: () => setOpen(false), pending };
}

function copyName(name, maxLength, zh) {
  const suffix = zh ? " · 副本" : " · Copy";
  return name.slice(0, maxLength - suffix.length).replace(/[\uD800-\uDBFF]$/, "").trimEnd() + suffix;
}

export default function VideoProjectManager({ projects, router, zh, account, session, run, onRename, project, disabled, draftPending, deliverable, legacy }) {
  const { data } = useSession();
  const userId = account || data?.user?.id;
  const t = (cn, en) => zh ? cn : en;
  const editing = !!(session || project), source = project ? "studio" : "animation";
  const original = session?.name ?? project?.draft.name ?? "";
  const maxLength = session ? 60 : 100;
  const [draft, update] = useState(() => ({ name: original }));
  const busy = disabled || run?.busy || run?.status === "running";
  const copyDisabled = session ? !deliverable || draftPending || legacy || !!run?.pendingEdit : !project?.id || project?.dirty || project?.active || project?.pendingSubmission;
  const description = !editing ? t("选择一个视频项目继续创作", "Choose a video project to continue editing.")
    : busy ? t("项目处理中，完成后可改名或另存。", "You can rename or copy this project when processing finishes.")
    : draftPending ? t("保存只更改项目名称。请先应用草稿，再另存为副本。", "Save only renames the project. Apply your draft before making a copy.")
    : legacy ? t("旧版项目可在高级设置中创建升级副本。", "Create an upgraded copy in Setup for this legacy project.")
    : copyDisabled ? t("成片就绪并保存后可另存为副本。", "You can make a copy once the video is ready and saved.")
    : session ? t(`另存为将复制当前成片 V${run.version}，保留原项目。`, `Save as new copies V${run.version} and keeps the original project.`)
    : t("切换前会自动保存当前项目", "Changes are saved before switching.");

  async function save(copy) {
    const name = copy && draft.name.trim() === original ? copyName(original, maxLength, zh) : draft.name.trim();
    try {
      if (!copy) {
        if (session) {
          if (name === original) return;
          const result = await api("/api/animation/agent?action=rename", { method: "POST", timeoutMs: 15000,
            body: { sessionId: session.id, name, revision: session.revision } });
          onRename(result.name, result.revision);
        } else {
          if (name !== original) project.change(current => ({ ...current, name, nameSource: "manual" }));
          await project.save();
        }
        invalidateProjectLists(userId);
        return;
      }
      const body = session ? { sessionId: session.id, sessionRevision: session.revision, runId: run.id,
        steps: run.steps, revision: run.revision, name, zh }
        : { name, nameSource: "manual", content: { ...project.draft.content, jobs: [], appliedJobs: [] } };
      const digest = JSON.stringify([userId, source, project?.id, body]);
      if (projects.pending.current?.digest !== digest) projects.pending.current = { digest, key: requestKey() };
      const { key } = projects.pending.current;
      const result = session ? await api("/api/animation/agent?action=projectCopy", { method: "POST", body, key, timeoutMs: 30000 })
        : await api("/api/studio/documents", { method: "POST", body: { ...body, createKey: key, saveKey: key }, timeoutMs: 30000 });
      const id = session ? result.sessionId : result.id;
      if (!id || (result.replayed && !result.acknowledged)) throw new Error("DOCUMENT_SAVE_UNCONFIRMED");
      projects.pending.current = null;
      invalidateProjectLists(userId);
      router.push(projectHref({ id, source, kind: session?.kind || project.draft.content.video.mode }));
    } catch (reason) {
      if (["ANIMATION_EDIT_CONFLICT", "ANIMATION_RUN_BUSY", "DOCUMENT_VERSION_CONFLICT"].includes(reason.code)) {
        throw new Error(t("项目已在其他地方更新，请重新打开最新版本后再试。", "This project has changed. Reopen the latest version and try again."));
      }
      throw new Error((session ? animationMessage : videoMessage)(reason.code || reason.message, zh));
    }
  }

  return <ProjectManager userId={userId} locale={zh ? "zh" : "en"} scope="creation" kinds={["films"]}
    currentId={session?.id || project?.id} currentSource={source} description={description}
    editor={editing ? { draft, update, save, maxLength, required: true, disabled: busy, copyDisabled } : null}
    ready={!project?.saving} onClose={projects.close}
    creates={editing ? [{ label: t("新建视频", "New video"), onClick: () => router.push(session ? `/video?mode=${session.kind}` : `/video?new=${requestKey()}`) }] : []}
    onChoose={row => { projects.close(); router.push(projectHref(row)); }} />;
}
