import { deepSearch } from "@/lib/deepsearch.js";
import { getPivots } from "@/lib/pivots.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q") || "";
  const deep = searchParams.get("deep") === "1";
  const variants = searchParams.get("vars") !== "0";
  const scan = searchParams.get("scan") === "1";
  const categories = (searchParams.get("cats") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (!q.trim()) {
    return Response.json({ error: "Requête vide." }, { status: 400 });
  }
  if (q.length > 400) {
    return Response.json({ error: "Requête trop longue." }, { status: 400 });
  }

  const started = Date.now();
  const result = await deepSearch(q, { deep, variants, scan, categories });

  // Merge external-tool pivots across all seeds, de-duplicating tool links.
  const pivotMap = new Map();
  for (const s of result.seeds) {
    if (!s.kinds.length) continue;
    for (const grp of getPivots({ kinds: s.kinds, parts: s.parts })) {
      const existing = pivotMap.get(grp.category) || [];
      const seen = new Set(existing.map((t) => t.url));
      for (const t of grp.tools) if (!seen.has(t.url)) existing.push(t);
      pivotMap.set(grp.category, existing);
    }
  }
  const pivots = [...pivotMap.entries()].map(([category, tools]) => ({
    category,
    tools,
  }));

  return Response.json({
    query: q,
    deep,
    variants,
    scan,
    seeds: result.seeds,
    pivotCount: result.pivotCount,
    variantCount: result.variantCount,
    tookMs: Date.now() - started,
    graph: result.graph,
    pivots,
  });
}
