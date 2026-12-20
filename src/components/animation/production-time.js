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

// The summary is loaded on entry, version/status changes and new paid exports.
// While running, the cursor already carries each newly settled charge. Exclude
// pending quotes and apply the live delta to the net amount, even after refunds.
export function productionTotals(run, summary) {
  if (!run || !summary || summary.version !== run.version || summary.versionSteps > run.steps) return null;
  let delta = 0;
  if (summary.versionSteps < run.steps) {
    if (run.status !== "running") return null;
    delta = run.usage.credits - summary.versionGross;
    if (!Number.isSafeInteger(delta) || delta < 0) return null;
  }
  return { versionCredits: summary.versionCredits + delta, projectCredits: summary.projectCredits + delta };
}

// Each settled step appends one assistant message. Count backwards to isolate
// this version even for old chats without a version marker or a revoice prompt.
export function productionHistory(messages, run, summary) {
  let first = messages.length, remaining = run?.steps || 0;
  while (first > 0 && remaining > 0) {
    if (messages[--first].role === "assistant") remaining--;
  }
  const groups = [];
  // With a truncated chat we cannot tell which step was omitted. Keep
  // the project total but never assign a different step's debit to a log.
  const settled = !remaining && summary?.version === run?.version ? summary?.steps : null;
  const prior = settled ? settled.length - summary.versionSteps : 0;
  // Copies and templates may begin with a free welcome message. Align from
  // the end of the prior versions, without shifting the current run.
  let cursor = prior - messages.slice(0, first).filter(m => m.role === "assistant").length;
  const priorComplete = cursor >= -1 && cursor <= 0;
  let elapsed = 0, known = !remaining && timestamp(run?.createdAt);
  for (const [i, m] of messages.entries()) {
    if (m.role !== "assistant") {
      groups.push(m);
      continue;
    }
    const step = cursor++;
    const amount = settled && (i >= first || priorComplete) && step >= 0 && step < settled.length
      ? settled[step] : i >= first && run?.status === "running" ? m.stepCredits : null;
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
    const script = m.kind === "script" && m.tools?.some(name=>["confirm_script","plan_narration","review_narration"].includes(name));
    if ((m.kind && !script) || m.sources || m.threshold || m.tools?.includes("report_error") || (!m.tools?.length && !m.problem)) {
      groups.push(m);
      continue;
    }
    if (!groups.at(-1)?.events || m.startedAt || i === first) {
      groups.push({ id: `log-${m.id}`, events: [], start, elapsed: 0, credits: 0 });
    }
    const group = groups.at(-1);
    group.events.push(m);
    group.credits = group.credits != null && Number.isSafeInteger(amount) ? group.credits + amount : null;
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
  const timing=known?{start:run.createdAt,elapsed,live}:null;
  // Wall time covers all versions, approval waits and interruptions. Freeze
  // it at the delivery timestamp, never at the time of a later page visit.
  const end=live?run.serverAt:run?.completedAt ?? run?.pausedAt ?? messages.at(-1)?.at;
  if (timing && timestamp(run.projectStartedAt) && timestamp(end) && end>=run.projectStartedAt) {
    timing.projectElapsed=end-run.projectStartedAt;
  }
  return {groups,timing};
}
