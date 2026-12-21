// Request parsing and response shaping shared by /api/search and its stream.
import { getPivots } from "./pivots.js";

export function parseSearchParams(searchParams) {
  const ctx = (k) => (searchParams.get(k) || "").trim().slice(0, 80);
  return {
    q: searchParams.get("q") || "",
    deep: searchParams.get("deep") === "1",
    variants: searchParams.get("vars") !== "0",
    scan: searchParams.get("scan") === "1",
    categories: (searchParams.get("cats") || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    context: { city: ctx("city"), org: ctx("org") },
  };
}

export function validateQuery(q) {
  if (!q.trim()) return "Requête vide.";
  if (q.length > 400) return "Requête trop longue.";
  return null;
}

/** External-tool pivots, merged across seeds and de-duplicated by URL. */
function mergedPivots(seeds) {
  const pivotMap = new Map();
  for (const s of seeds) {
    if (!s.kinds.length) continue;
    for (const grp of getPivots({ kinds: s.kinds, parts: s.parts })) {
      const existing = pivotMap.get(grp.category) || [];
      const seen = new Set(existing.map((t) => t.url));
      for (const t of grp.tools) if (!seen.has(t.url)) existing.push(t);
      pivotMap.set(grp.category, existing);
    }
  }
  return [...pivotMap.entries()].map(([category, tools]) => ({ category, tools }));
}

export function buildPayload(opts, result, started) {
  return {
    query: opts.q,
    deep: opts.deep,
    variants: opts.variants,
    scan: opts.scan,
    context: opts.context,
    seeds: result.seeds,
    ranking: result.ranking,
    identifiers: result.identifiers,
    identity: result.identity,
    places: result.places,
    pivotCount: result.pivotCount,
    variantCount: result.variantCount,
    tookMs: Date.now() - started,
    generatedAt: new Date().toISOString(),
    graph: result.graph,
    pivots: mergedPivots(result.seeds),
  };
}
