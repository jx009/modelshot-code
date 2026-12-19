"use client";

import { useEffect, useRef, useState } from "react";
import { Clapperboard, Film, FolderOpen, PenTool } from "lucide-react";
import Image from "@/components/studio/AssetImage";
import { progressLabel, useVisibleProject } from "@/components/animation/project-progress";
import { api } from "@/lib/client-api";
import { isAnimationProject, isVideoProject } from "@/lib/creation/project-links";
import { previewUrl } from "@/lib/studio/image-url";
import "./project-cover.css";

const formats = { html: ["HTML 视频", "HTML video"], svg: ["SVG 动画", "SVG animation"], video: ["单镜头视频", "Single shot"], motion: ["分镜成片", "Storyboard"] };
const states = { running: ["制作中", "In progress"], paused: ["已暂停", "Paused"], waiting_input: ["待确认", "Needs approval"],
  candidate: ["候选版待确认", "For review"], failed: ["生成失败", "Failed"], cancelled: ["已结束", "Ended"] };

// Coalesce visible tiles in one paint. No project content is cached across mounts.
const queue = new Set();
let scheduled = false;
function schedule() {
  if (scheduled || !queue.size) return;
  scheduled = true;
  requestAnimationFrame(flush);
}
function enqueue(row, receive) {
  const entry = { row, receive };
  queue.add(entry);
  schedule();
  return () => { queue.delete(entry); entry.cancelled = true; entry.release?.(); };
}
async function flush() {
  const batch = Array.from(queue).slice(0, 8);
  const query = new URLSearchParams(), controller = new AbortController();
  try {
    if (!batch.length) return;
    for (const entry of batch) {
      queue.delete(entry);
      query.append("id", entry.row.id);
      entry.release = () => { if (batch.every(item => item.cancelled)) controller.abort(); };
    }
    const result = await api(`/api/animation/covers?${query}`, { signal: controller.signal, timeoutMs: 8000 }).catch(() => null);
    for (const { row, receive, cancelled } of batch) {
      if (!cancelled) receive(result?.covers?.find(item => item.id === row.id && item.currentVersion === row.currentVersion) || null);
    }
  } finally {
    scheduled = false;
    schedule();
  }
}

function VideoCover({ row, zh, sizes }) {
  const host = useRef(null);
  const [still, setStill] = useState(), [failed, setFailed] = useState(false);
  const animation = isAnimationProject(row);
  const { project, active } = useVisibleProject(host, row, animation);
  const { id, currentVersion, status:state } = project;
  // Studio videos have no currentVersion. Two missing values cannot identify a loaded cover.
  const cover = still && still.version === currentVersion ? still.cover : null;
  const needsCover = !still || still.version !== currentVersion || still.state !== state || (!cover && !still.ready && project.ready > 0);
  const ready = project.ready > 0;
  useEffect(() => {
    if (active && needsCover) return enqueue({ id, currentVersion }, value => setStill({ version:currentVersion, state, ready, cover:value }));
  }, [active, needsCover, id, currentVersion, state, ready]);
  const image = row.coverAssetId || cover?.coverAssetId;
  const Icon = row.kind === "svg" ? PenTool : animation ? Clapperboard : Film;
  const status = progressLabel(project, zh) || states[state]?.[zh ? 0 : 1];
  const length = Math.round(project.promptDuration || 0);
  return <span ref={host} className="mp-film" data-kind={row.kind}>
    {image && !failed ? <Image unoptimized src={previewUrl(image, 640)} alt="" fill sizes={sizes} onError={() => setFailed(true)}/>
      : cover?.preview && active ? <svg className="mp-still" aria-hidden="true" viewBox={`0 0 ${cover.width} ${cover.height}`} preserveAspectRatio="xMidYMid meet">
        <foreignObject width={cover.width} height={cover.height}>
          <iframe sandbox="allow-scripts" referrerPolicy="no-referrer" tabIndex={-1} title={row.name} width={cover.width} height={cover.height} srcDoc={cover.preview}/>
        </foreignObject>
      </svg> : <Icon size={34} strokeWidth={1.35}/>}
    <span className="mp-film-format"><Icon size={13}/>{formats[row.kind]?.[zh ? 0 : 1]}</span>
    {status && <span className="mp-film-status">{status}</span>}
    {length > 0 && <span className="mp-film-clock">{Math.floor(length / 60)}:{String(length % 60).padStart(2, "0")}</span>}
  </span>;
}

export default function ProjectCover({ row, zh, sizes }) {
  if (isVideoProject(row)) return <VideoCover key={`${row.currentVersion}:${row.updatedAt}`} {...{ row, zh, sizes }}/>;
  return row.coverAssetId ? <Image unoptimized src={previewUrl(row.coverAssetId, 640)} alt="" fill sizes={sizes}/> : <FolderOpen size={36} strokeWidth={1}/>;
}
