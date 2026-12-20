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
