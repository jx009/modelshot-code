"use client";

import { useEffect, useState } from "react";
import { usePageVisible } from "../ui/LocalNavigation";
import { api } from "../../lib/client-api.js";

// Keep one queue across the home page, the project picker and history.
// A tile joins only while visible and receives no response after it leaves.
const queue = new Set();
let scheduled = false;
function schedule() {
  if (scheduled || !queue.size) return;
  scheduled = true;
  requestAnimationFrame(flush);
}

async function flush() {
  const batch = [...queue].slice(0, 8);
  const controller = new AbortController();
  const query = new URLSearchParams({ progress:"1" });
  try {
    if (!batch.length) return;
    for (const entry of batch) {
      queue.delete(entry);
      entry.release = () => { if (batch.every(item => item.cancelled)) controller.abort(); };
    }
    for (const id of new Set(batch.map(entry => entry.id))) {
      query.append("id", id);
      const cursors = new Set(batch.filter(entry => entry.id === id).map(entry => entry.cursor));
      if (cursors.size === 1 && !cursors.has(null)) query.append("cursor", [...cursors][0]);
    }
    const data = await api(`/api/animation/covers?${query}`, { signal:controller.signal, timeoutMs:8000 }).catch(() => null);
    for (const entry of batch) {
      if (!entry.cancelled) entry.receive(data?.projects?.find(row => row.id === entry.id), !!data?.projects);
    }
  } finally {
    scheduled = false;
    schedule();
  }
}

export function watchProjectProgress(id, update) {
  let timer, delay = 3000;
  const entry = { id, cursor:null, receive(row, success) {
    if (row) {
      entry.cursor = row.cursor;
      update(row);
      if (row.status !== "running") return;
    }
    delay = success ? 3000 : Math.min(15000, delay * 2);
    timer = setTimeout(enqueue, delay);
  }};
  function enqueue() {
    queue.add(entry);
    schedule();
  }
  enqueue();
  return () => {
    clearTimeout(timer);
    queue.delete(entry);
    entry.cancelled = true;
    entry.release?.();
  };
}

export function useVisibleProject(host, row, enabled = true) {
  const visible = usePageVisible();
  const [near, setNear] = useState(false);
  const [live, setLive] = useState(null);
  const project = live?.id === row.id && live.currentVersion >= row.currentVersion ? { ...row, ...live } : row;
  useEffect(() => {
    if (!visible || !enabled) return;
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin:"160px" });
    observer.observe(host.current);
    return () => observer.disconnect();
  }, [visible, enabled, host]);
  const active = visible && enabled && near;
  useEffect(() => {
    if (!active || project.status !== "running") return;
    let stop;
    function observe() {
      stop?.();
      stop = !document.hidden && navigator.onLine !== false ? watchProjectProgress(row.id, setLive) : null;
    }
    observe();
    document.addEventListener("visibilitychange", observe);
    window.addEventListener("online", observe);
    window.addEventListener("offline", observe);
    return () => {
      stop?.();
      document.removeEventListener("visibilitychange", observe);
      window.removeEventListener("online", observe);
      window.removeEventListener("offline", observe);
    };
  }, [active, row.id, project.status]);
  return { project, active };
}

export function progressLabel(project, zh) {
  if (project.status !== "running") return null;
  if(project.artProgress) {
    const {done,total}=project.artProgress;
    return zh?`绘制中 · ${done}/${total} 张`:`Illustrating · ${done}/${total}`;
  }
  if(!project.total) return null;
  return zh ? `制作中 · ${project.ready}/${project.total} 镜` : `Rendering · ${project.ready}/${project.total}`;
}
