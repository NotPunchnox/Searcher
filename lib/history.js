// Client-side search history, persisted in localStorage. Shared between the
// search page (which records entries) and the /history page (which displays
// them). Each entry is one search or one amplification; amplifications carry a
// parentId linking them to the root search they extended.

export const HISTORY_KEY = "searcher:history:v1";
const MAX = 60;

export function loadHistory() {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
  } catch {
    return [];
  }
}

export function persistHistory(list) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    /* quota / disabled storage: ignore */
  }
}

/** Prepend an entry and persist; returns the new list. */
export function addHistory(entry) {
  const next = [entry, ...loadHistory()].slice(0, MAX);
  persistHistory(next);
  return next;
}

export function clearHistory() {
  persistHistory([]);
  return [];
}

// --- Monitoring: what changed since the last run of the same search ---------
const SNAP_KEY = "searcher:snapshots:v1";
const SNAP_MAX = 40;

export const resultKey = (r) => `${r.source}|${r.title}|${r.url || ""}`;

function snapKey(query, context) {
  return [query, context?.city || "", context?.org || ""]
    .map((s) => String(s).trim().toLowerCase())
    .join("|");
}

/**
 * Compare results with the previous run of the same search, then store them.
 * @returns {{ previousTs: number, added: string[], removed: {title,source,url}[] } | null}
 *   null on the first run of this search
 */
export function diffAndSaveSnapshot(query, context, results) {
  if (typeof window === "undefined") return null;
  let all = {};
  try {
    all = JSON.parse(localStorage.getItem(SNAP_KEY) || "{}");
  } catch {
    all = {};
  }
  const key = snapKey(query, context);
  const prev = all[key];
  const items = results.map((r) => ({ k: resultKey(r), title: r.title, source: r.source, url: r.url }));
  const now = new Set(items.map((i) => i.k));

  let diff = null;
  if (prev) {
    const before = new Set(prev.items.map((i) => i.k));
    diff = {
      previousTs: prev.ts,
      added: items.filter((i) => !before.has(i.k)).map((i) => i.k),
      removed: prev.items.filter((i) => !now.has(i.k)),
    };
  }

  all[key] = { ts: Date.now(), items };
  const keys = Object.keys(all).sort((a, b) => all[b].ts - all[a].ts);
  for (const k of keys.slice(SNAP_MAX)) delete all[k];
  try {
    localStorage.setItem(SNAP_KEY, JSON.stringify(all));
  } catch {
    /* quota / disabled storage: ignore */
  }
  return diff;
}

export function fmtTime(ts) {
  try {
    return new Date(ts).toLocaleString("fr-FR", {
      dateStyle: "short",
      timeStyle: "short",
    });
  } catch {
    return "";
  }
}
