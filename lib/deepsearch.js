import { classifyQuery, normalize } from "./utils.js";
import { runAll, selectConnectors } from "./connectors/index.js";
import { categoryOf } from "./categories.js";
import { findSimilarUsernames } from "./variants.js";

const sourceCategory = categoryOf;

function collectPivots(result, candidates, seenSeeds) {
  const push = (type, value) => {
    const v = (value || "").trim();
    if (!v) return;
    const key = type + ":" + normalize(v);
    if (seenSeeds.has(key)) return;
    seenSeeds.add(key);
    candidates.push({ type, value: v });
  };
  const f = result.fields || {};
  if (f.blog && /^https?:\/\//.test(f.blog)) {
    try {
      push("domain", new URL(f.blog).hostname.replace(/^www\./, ""));
    } catch {
      /* ignore */
    }
  }
  if (f.login) push("username", f.login);
}

/** Split a raw input into separate queries on commas / semicolons / newlines. */
export function splitQueries(raw) {
  return [...new Set(
    String(raw || "")
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean)
  )].slice(0, 6);
}

/**
 * Deep, pivoting OSINT search over one OR several comma-separated queries.
 * Returns per-seed result groups plus a single combined entity graph.
 *
 * Pass `onEvent` to receive progress as it happens (used by the streaming API):
 *   { type: "seeds",    seeds }                  // initial classification
 *   { type: "progress", done, total }            // task counter
 *   { type: "group",    seedIndex, group }        // a connector finished (has results)
 *   { type: "variant",  seedIndex, variant }      // a similar username was confirmed
 *
 * @param {string} rawQuery
 * @param {{ deep?: boolean, variants?: boolean, scan?: boolean,
 *           categories?: string[], onEvent?: (e: object) => void }} opts
 */
export async function deepSearch(
  rawQuery,
  { deep = false, variants = true, scan = false, categories, onEvent } = {}
) {
  const MAX_PIVOTS = 4;
  const queries = splitQueries(rawQuery);
  const emit = (e) => {
    if (onEvent) {
      try {
        onEvent(e);
      } catch {
        /* a failing listener must not break the search */
      }
    }
  };

  const nodes = new Map();
  const edges = [];
  const addNode = (n) => {
    if (!nodes.has(n.id)) nodes.set(n.id, n);
    return n.id;
  };
  const addEdge = (from, to, label) => edges.push({ from, to, label });

  const seeds = [];
  let pivotCount = 0;
  let variantCount = 0;

  // --- Progress accounting -------------------------------------------------
  let done = 0;
  let total = 0;
  const bump = (n) => {
    total += n;
    emit({ type: "progress", done, total });
  };
  const tick = (n = 1) => {
    done += n;
    emit({ type: "progress", done, total });
  };

  function attach(parentId, groups, pivotCandidates, seenSeeds) {
    for (const group of groups) {
      for (const r of group.results) {
        const id = `res:${parentId}:${group.name}:${r.title}`;
        addNode({
          id,
          label: r.title,
          sublabel: group.name,
          type: sourceCategory(group.name),
          url: r.url,
          subtitle: r.subtitle,
          avatar: r.avatar,
          fields: r.fields,
          confidence: r.confidence,
        });
        addEdge(parentId, id, group.name);
        if (pivotCandidates) collectPivots(r, pivotCandidates, seenSeeds);
      }
    }
  }

  // Pre-classify everything so we can announce the seeds and size the bar.
  const classified = queries.map((q) => classifyQuery(q));
  emit({
    type: "seeds",
    seeds: classified.map((c, i) => ({
      index: i,
      query: c.value || queries[i],
      kinds: c.kinds,
      parts: c.parts,
    })),
  });
  for (const c of classified) {
    if (!c.kinds.length) continue;
    total += selectConnectors(c, { categories, scan }).length;
    if (variants && c.parts.username) total += 1; // variant-discovery step
  }
  emit({ type: "progress", done, total });

  for (let i = 0; i < classified.length; i++) {
    const seed = classified[i];
    if (seed.kinds.length === 0) {
      seeds.push({ query: seed.value || queries[i], kinds: [], parts: {}, groups: [] });
      continue;
    }
    const seedId = `seed:${i}`;
    addNode({ id: seedId, label: seed.value, type: seed.kinds[0], root: true });

    const seenSeeds = new Set(seed.kinds.map((k) => k + ":" + normalize(seed.value)));
    const pivotCandidates = [];

    const seedGroups = await runAll(seed, {
      categories,
      scan,
      onConnector: (g) => {
        tick();
        if (g.results.length > 0 && g.name !== "error") {
          emit({ type: "group", seedIndex: i, group: g });
        }
      },
    });
    attach(seedId, seedGroups, pivotCandidates, seenSeeds);

    if (deep && pivotCandidates.length) {
      const picks = pivotCandidates.slice(0, MAX_PIVOTS);
      pivotCount += picks.length;
      await Promise.all(
        picks.map(async (c) => {
          const entityId = `entity:${i}:${c.type}:${normalize(c.value)}`;
          addNode({ id: entityId, label: c.value, type: c.type });
          addEdge(seedId, entityId, "pivot");
          const cc = classifyQuery(c.value);
          bump(selectConnectors(cc, { categories, scan }).length);
          const g = await runAll(cc, {
            categories,
            scan,
            onConnector: () => tick(),
          });
          attach(entityId, g, null, null);
        })
      );
    }

    // Similar-username discovery: find handles that look like the seed and that
    // provably exist somewhere — likely the same person under a tweaked alias.
    let similar = [];
    if (variants && seed.parts.username) {
      similar = await findSimilarUsernames(seed.parts.username, {
        onFound: (v) => emit({ type: "variant", seedIndex: i, variant: v }),
      });
      tick(); // the variant-discovery step
      for (const v of similar) {
        variantCount += 1;
        const vId = `variant:${i}:${normalize(v.variant)}`;
        addNode({
          id: vId,
          label: v.variant,
          type: "variant",
          subtitle: "pseudo similaire — même personne possible",
          fields: { "confirmé sur": v.platforms.map((p) => p.label).join(", ") },
        });
        addEdge(seedId, vId, "variant");
        // The platforms that confirmed the variant become child nodes.
        for (const p of v.platforms) {
          const pid = `res:${vId}:${p.label}`;
          addNode({
            id: pid,
            label: p.label,
            sublabel: "présence confirmée",
            type: "account",
            url: p.url,
            confidence: "high",
          });
          addEdge(vId, pid, "présence");
        }
        // Under deep search, relaunch a full investigation on the variant.
        if (deep) {
          const cc = classifyQuery(v.variant);
          bump(selectConnectors(cc, { categories, scan }).length);
          const g = await runAll(cc, {
            categories,
            scan,
            onConnector: () => tick(),
          });
          attach(vId, g, null, null);
        }
      }
    }

    seeds.push({
      query: seed.value,
      kinds: seed.kinds,
      parts: seed.parts,
      groups: seedGroups.filter((g) => g.name !== "error"),
      variants: similar,
    });
  }

  return {
    seeds,
    graph: { nodes: [...nodes.values()], edges },
    pivotCount,
    variantCount,
  };
}
