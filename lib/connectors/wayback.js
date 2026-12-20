import { safeFetch, makeResult } from "../utils.js";

export const name = "Wayback Machine";
export const kinds = ["domain"];

// Internet Archive: how long a domain has been archived and how many snapshots.
export async function run(parts) {
  if (!parts.domain) return [];

  const res = await safeFetch(
    `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(
      parts.domain
    )}&output=json&fl=timestamp&collapse=timestamp:4&limit=5000`,
    { timeout: 12000 }
  );
  if (!res.ok) return [];

  const rows = await res.json().catch(() => null);
  if (!Array.isArray(rows) || rows.length <= 1) return [];

  const stamps = rows.slice(1).map((r) => r[0]).sort();
  const fmt = (s) =>
    `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  const first = stamps[0];
  const last = stamps[stamps.length - 1];

  return [
    makeResult({
      source: name,
      title: `${stamps.length} capture(s) archivée(s)`,
      subtitle: `Premier snapshot : ${fmt(first)} · dernier : ${fmt(last)}`,
      url: `https://web.archive.org/web/*/${parts.domain}`,
      confidence: "high",
      fields: {
        premiereCapture: fmt(first),
        derniereCapture: fmt(last),
      },
    }),
  ];
}
