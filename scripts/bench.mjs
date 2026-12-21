// Live regression benchmark: `npm run bench` (needs network, ~1–3 min).
// Runs reference queries on public figures and checks what must and must not
// come back, then reports precision / recall per connector. Run it before and
// after changing a connector to see whether results got better or worse.

import { runAll } from "../lib/connectors/index.js";
import { classifyQuery, matchesName } from "../lib/utils.js";

// Each case: results whose title matches `expect` are true positives; any
// result of a strict-name connector that does not match the name is noise.
const CASES = [
  {
    query: "Victor Hugo",
    expect: [
      { source: "Wikipedia", title: "Victor Hugo" },
      { source: "OpenLibrary", title: "Victor Hugo" },
      { source: "Décès INSEE (matchID)", title: "Victor Hugo" },
    ],
  },
  {
    query: "Emmanuel Macron",
    expect: [{ source: "OpenLibrary", title: "Emmanuel Macron" }],
  },
  { query: "Jean Dupont", expect: [{ source: "OpenLibrary", title: "Jean Dupont" }] },
  {
    query: "torvalds",
    expect: [{ source: "GitHub", title: "Linus Torvalds" }],
  },
];

// Connectors that must only return results carrying the searched name.
const STRICT_NAME = new Set([
  "Wikipedia",
  "Wikidata",
  "OpenLibrary",
  "ORCID (chercheurs)",
  "Décès INSEE (matchID)",
]);

let tp = 0;
let fn = 0;
let fp = 0;
const perSource = new Map();
const bump = (src, k) => {
  const s = perSource.get(src) || { ok: 0, noise: 0 };
  s[k] += 1;
  perSource.set(src, s);
};

for (const c of CASES) {
  const classified = classifyQuery(c.query);
  const groups = await runAll(classified, {});
  const all = groups.flatMap((g) => g.results.map((r) => ({ ...r, group: g.name })));
  console.log(`\n# ${c.query} — ${all.length} résultat(s) de ${groups.length} source(s)`);

  for (const e of c.expect) {
    const hit = all.some((r) => r.group === e.source && matchesName(e.title, r.title || ""));
    console.log(`  ${hit ? "✓" : "✗"} attendu : ${e.source} → ${e.title}`);
    if (hit) tp += 1;
    else fn += 1;
  }
  if (classified.parts.name && classified.parts.name.includes(" ")) {
    for (const r of all) {
      if (!STRICT_NAME.has(r.group)) continue;
      const ok = matchesName(classified.parts.name, `${r.title} ${r.subtitle || ""}`);
      bump(r.group, ok ? "ok" : "noise");
      if (!ok) {
        fp += 1;
        console.log(`  ! bruit : ${r.group} → ${r.title}`);
      }
    }
  }
}

const recall = tp / Math.max(1, tp + fn);
const strictTotal = [...perSource.values()].reduce((n, s) => n + s.ok + s.noise, 0);
const precision = strictTotal ? 1 - fp / strictTotal : 1;
console.log("\n== bilan");
console.log(`rappel (résultats attendus trouvés) : ${(recall * 100).toFixed(0)} % (${tp}/${tp + fn})`);
console.log(`précision (sources nominatives)     : ${(precision * 100).toFixed(0)} % (${fp} bruit / ${strictTotal})`);
for (const [src, s] of perSource) console.log(`  ${src.padEnd(26)} ${s.ok} ok · ${s.noise} bruit`);
process.exitCode = fn > 0 || fp > 0 ? 1 : 0;
