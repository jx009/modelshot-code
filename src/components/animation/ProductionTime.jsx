"use client";

import { useEffect, useState } from "react";
import { Clock3 } from "lucide-react";
import { usePageVisible } from "@/components/ui/LocalNavigation";
import { elapsedText } from "./production-time";

const pad = value => String(value).padStart(2, "0");

export function LocalTime({ at, date = false, className }) {
  if (!Number.isFinite(at) || at <= 0) return null;
  const time = new Date(at);
  if (!Number.isFinite(time.getTime())) return null;
  const day = `${pad(time.getMonth() + 1)}/${pad(time.getDate())}`;
  const clock = [time.getHours(), time.getMinutes(), time.getSeconds()].map(pad).join(":");
  return <time className={className} dateTime={time.toISOString()} title={time.toLocaleString()}>
    {date && `${day} `}{clock}
  </time>;
}

export function LogTime({ log, zh }) {
  if (log.elapsed == null && log.credits == null) return null;
  const overnight = new Date(log.start).toDateString() !== new Date(log.end).toDateString();
  return <small className="vs-log-time">
    {log.elapsed != null && <>
      <span><LocalTime at={log.start} date={overnight}/> – <LocalTime at={log.end} date={overnight}/></span>
      <span>{zh ? "耗时" : "Elapsed"} {elapsedText(log.elapsed, zh)}</span>
    </>}
    {log.credits != null && <span>{zh ? `消耗 ${log.credits} 积分` : `${log.credits} ${log.credits === 1 ? "credit" : "credits"}`}</span>}
  </small>;
}

// Only this text ticks. The server supplies the elapsed time at each snapshot,
// so differences between the browser clock and server clock cancel out.
export function ProjectTime({timing,zh,delta=0}) {
  if (timing?.projectElapsed==null) return null;
  return <span title={zh?"从创建项目到当前版本，包含审核、等待和中断时间":"From creation through this version, including approvals, waits and interruptions"}>
    {zh?"项目全程":"Project total"} {elapsedText(timing.projectElapsed+delta,zh)}
  </span>;
}

export function RunTime({ timing, zh }) {
  const visible = usePageVisible();
  const [receivedAt] = useState(() => Date.now());
  const [delta, setDelta] = useState(0);
  useEffect(() => {
    if (!timing.live || !visible) return;
    const tick = () => {
      if (!document.hidden) setDelta(Math.max(0, Date.now() - receivedAt));
    };
    const timer = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [timing.live, visible, receivedAt]);
  return <span className="vs-run-time" role="timer" aria-live="off">
    <span><Clock3 size={13}/>{zh ? "开始" : "Started"} <LocalTime at={timing.start}/></span>
    <span>{zh ? "本版已用" : "Elapsed"} {elapsedText(timing.elapsed + delta, zh)}</span>
    <ProjectTime {...{timing,zh,delta}}/>
  </span>;
}
