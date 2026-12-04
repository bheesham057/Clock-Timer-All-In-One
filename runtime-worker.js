"use strict";

let deadlines = [];
let timeoutId = null;

function scheduleNext() {
  if (timeoutId !== null) clearTimeout(timeoutId);
  timeoutId = null;
  deadlines = deadlines.filter(deadline => Number.isFinite(deadline.at));
  if (!deadlines.length) return;

  const nextAt = Math.min(...deadlines.map(deadline => deadline.at));
  timeoutId = setTimeout(() => {
    timeoutId = null;
    const now = Date.now();
    const due = deadlines.filter(deadline => deadline.at <= now);
    deadlines = deadlines.filter(deadline => deadline.at > now);
    if (due.length) {
      self.postMessage({ type: "deadline", ids: due.map(deadline => deadline.id), now });
    }
    scheduleNext();
  }, Math.max(0, Math.min(nextAt - Date.now(), 2_147_000_000)));
}

self.addEventListener("message", event => {
  if (event.data?.type !== "schedule" || !Array.isArray(event.data.deadlines)) return;
  deadlines = event.data.deadlines.filter(deadline =>
    deadline && typeof deadline.id === "string" && Number.isFinite(deadline.at)
  );
  scheduleNext();
});
