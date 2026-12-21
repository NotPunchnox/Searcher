import { classifyQuery, normalize } from "./utils.js";
import { runAll, selectConnectors } from "./connectors/index.js";
import { categoryOf } from "./categories.js";
import { findSimilarUsernames } from "./variants.js";
import { extractIdentifiers } from "./profile.js";
import { matchAvatars } from "./avatars.js";
import { correlate } from "./correlate.js";
import { inferIdentity } from "./identity.js";
import { locateResults } from "./geo.js";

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
  // Leads read from the public profile: website, email in the bio, links to
  // other social accounts. Emails first: they identify a person best.
  const leads = extractIdentifiers(result.profile).sort(
    (a, b) => Number(b.type === "email") - Number(a.type === "email")
  );
  for (const lead of leads) push(lead.type, lead.value);
  const f = result.fields || {};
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
 *   { type: "analysis", ranking, identifiers }   // cross-source scoring done
 *
 * `context` ({ city, org }) helps tell namesakes apart: results mentioning it
 * score higher, results located elsewhere score lower.
 *
 * @param {string} rawQuery
 * @param {{ deep?: boolean, variants?: boolean, scan?: boolean,
 *           categories?: string[], context?: { city?: string, org?: string },
 *           onEvent?: (e: object) => void, signal?: AbortSignal }} opts
 *
 * `signal` stops the search early: connectors already running finish (they are
 * bounded by their own timeouts) but no new step starts, and the partial
 * result is returned.
 */
export async function deepSearch(
  rawQuery,
  { deep = false, variants = true, scan = false, categories, context = {}, onEvent, signal } = {}
) {
  const MAX_PIVOTS = 4;
  const stopped = () => Boolean(signal?.aborted);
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
  const items = []; // every result, for cross-source scoring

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

  function attach(parentId, groups, pivotCandidates, seenSeeds, seedIndex) {
    for (const group of groups) {
      for (const r of group.results) {
        const id = `res:${parentId}:${group.name}:${r.title}`;
        if (!nodes.has(id)) items.push({ id, seedIndex, group: group.name, result: r });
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
    if (stopped()) break;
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
      signal,
      onConnector: (g) => {
        tick();
        if (g.results.length > 0 && g.name !== "error") {
          emit({ type: "group", seedIndex: i, group: g });
        }
      },
    });
    attach(seedId, seedGroups, pivotCandidates, seenSeeds, i);

    if (deep && pivotCandidates.length && !stopped()) {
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
            signal,
            onConnector: () => tick(),
          });
          attach(entityId, g, null, null, i);
        })
      );
    }

    // Similar-username discovery: find handles that look like the seed and that
    // provably exist somewhere — likely the same person under a tweaked alias.
    let similar = [];
    if (variants && seed.parts.username && !stopped()) {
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
        if (deep && !stopped()) {
          const cc = classifyQuery(v.variant);
          bump(selectConnectors(cc, { categories, scan }).length);
          const g = await runAll(cc, {
            categories,
            scan,
            signal,
            onConnector: () => tick(),
          });
          attach(vId, g, null, null, i);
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

  // Cross-source analysis: shared avatars, then scoring of every result.
  bump(1);
  // Avatar matching and geocoding hit the network: skipped once stopped.
  const [avatarPairs, places] = stopped() ? [[], []] : await Promise.all([
    matchAvatars(
      items.map((it) => ({ id: it.id, avatar: it.result.avatar, account: it.result.account }))
    ).catch(() => []),
    locateResults(items).catch(() => []),
  ]);
  tick();
  const analysis = correlate(items, { seeds, context, avatarPairs });
  const identity = inferIdentity(items, seeds);
  for (const it of items) {
    const n = nodes.get(it.id);
    if (n) {
      n.score = it.result.score;
      n.evidence = it.result.evidence;
    }
  }
  for (const l of analysis.links) {
    if (nodes.has(l.from) && nodes.has(l.to)) addEdge(l.from, l.to, l.label);
  }
  emit({
    type: "analysis",
    ranking: analysis.ranking,
    identifiers: analysis.identifiers,
    identity,
    places,
  });

  return {
    seeds,
    ranking: analysis.ranking,
    identifiers: analysis.identifiers,
    identity,
    places,
    graph: { nodes: [...nodes.values()], edges },
    pivotCount,
    variantCount,
    stopped: stopped(),
  };
}
