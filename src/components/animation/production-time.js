const timestamp = value => Number.isFinite(value) && value > 0 && value <= 8.64e15;

export function elapsedText(ms, zh) {
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600), minutes = Math.floor(total / 60) % 60, seconds = total % 60;
  return [
    hours && (zh ? `${hours}小时` : `${hours}h`),
    (hours || minutes) && (zh ? `${minutes}分` : `${minutes}m`),
    zh ? `${seconds}秒` : `${seconds}s`,
  ].filter(Boolean).join(zh ? "" : " ");
}

// Each settled step appends one assistant message. Count backwards to isolate
// this version even for old chats without a version marker or a revoice prompt.
export function productionHistory(messages, run) {
  let first = messages.length, remaining = run?.steps || 0;
  while (first > 0 && remaining > 0) {
    if (messages[--first].role === "assistant") remaining--;
  }
  const groups = [];
  let elapsed = 0, known = !remaining && timestamp(run?.createdAt);
  for (const [i, m] of messages.entries()) {
    if (m.role !== "assistant") {
      groups.push(m);
      continue;
    }
    // Starting at the preceding message includes the first request and queue
    // time. A user reply starts a fresh interval, excluding script review.
    const start = m.startedAt ?? (i === first ? run?.createdAt : null) ?? messages[i - 1]?.at;
    const valid = timestamp(start) && timestamp(m.at) && m.at >= start;
    const ms = valid ? Math.max(0, m.at - start - (m.pausedMs || 0)) : null;
    if (i >= first) {
      known &&= valid;
      elapsed += ms ?? 0;
    }

    // The script card stays separate, but the call that produced it closes
    // the planning log. Never collapse a question or a warning into the log.
    const script = m.kind === "script" && m.tools?.includes("confirm_script");
    if ((m.kind && !script) || m.sources || m.threshold || m.tools?.includes("report_error") || (!m.tools?.length && !m.problem)) {
      groups.push(m);
      continue;
    }
    if (!groups.at(-1)?.events || m.startedAt || i === first) {
      groups.push({ id: `log-${m.id}`, events: [], start, elapsed: 0 });
    }
    const group = groups.at(-1);
    group.events.push(m);
    group.end = m.at;
    group.elapsed = valid && group.elapsed != null ? group.elapsed + ms : null;
    if (script) groups.push(m);
  }
  const live = run?.status === "running";
  if (live || run?.status === "paused") {
    const from = run.steps ? messages.at(-1)?.at : run.createdAt;
    const until = live ? run.serverAt : run.pausedAt;
    known &&= timestamp(from) && timestamp(until);
    elapsed += Math.max(0, until - from - (run.stepPausedMs || 0));
  } else if (!run?.steps) {
    // Template copies and manual saves have no generation duration.
    known = false;
  }
  return { groups, timing: known ? { start: run.createdAt, elapsed, live } : null };
}
