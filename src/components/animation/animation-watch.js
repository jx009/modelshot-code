import { api } from "../../lib/client-api.js";

export function workerOwnsRun(run) {
  return run?.status === "running" && run.usage?.background === true && run.workerReady === true;
}

// One outstanding GET at a time. Leaving the page cancels only observation.
// A changed snapshot causes React to subscribe again using the new revision.
export function watchAnimationRun({ sessionId, runId, revision, operation, immediate, update, connection, syncing }) {
  const query = new URLSearchParams({ sessionId, watch: runId, revision: String(revision) });
  // An empty operation explicitly watches the gap between claim and dispatch.
  if (operation != null) query.set("operation", operation);
  const controller = new AbortController();
  const { signal } = controller;
  let delay = 3000;
  let timer = setTimeout(() => {
    if (immediate) syncing?.();
    read();
  }, immediate ? 0 : delay);
  async function read() {
    try {
      const next = await api(`/api/animation/agent?${query}`, { signal });
      if (signal.aborted) return;
      if (!next?.unchanged && !next?.run) throw new Error("Invalid progress response");
      connection(true);
      if (!next.unchanged) {
        update(next);
        return;
      }
      delay = 3000;
    } catch {
      if (signal.aborted) return;
      connection(false);
      delay = Math.min(15000, delay * 2);
    }
    timer = setTimeout(read, delay);
  }
  return () => { clearTimeout(timer); controller.abort(); };
}
