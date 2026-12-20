// Similar-username ("pseudo similaire") discovery.
//
// Many people reuse the same handle with small tweaks across platforms
// (punchnox → notpunchnox, punchnoxx, punchnox_, therealpunchnox…). No mainstream
// OSINT engine proposes these automatically. We GENERATE plausible variants, then
// CONFIRM which ones actually exist on at least one platform — using the same
// zero-false-positive deterministic checks as the presence connector. Only
// confirmed variants are surfaced as "pseudo pouvant appartenir à la même
// personne"; we never invent an account that we could not verify.

import { SITES } from "./connectors/username-presence.js";

const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{1,38}$/i;

const PREFIXES = ["the", "real", "its", "im", "not", "x", "official", "mr"];
const SUFFIXES = [
  "x", "xx", "1", "2", "7", "_", "official", "real",
  "yt", "tv", "hq", "ofc", "123", "2024", "2025",
];
const SEPARATORS = ["_", ".", "-"];

/**
 * Generate a bounded, deduplicated set of plausible handle variants.
 * Never includes the original. Only syntactically valid usernames are kept.
 * @param {string} username
 * @param {number} [limit]
 * @returns {string[]}
 */
export function generateVariants(username, limit = 16) {
  const base = String(username || "").trim();
  if (!base) return [];
  const low = base.toLowerCase();
  const out = new Set();
  const add = (v) => {
    const s = v.toLowerCase();
    if (s && s !== low && USERNAME_RE.test(s)) out.add(s);
  };

  for (const p of PREFIXES) add(p + low);
  for (const s of SUFFIXES) add(low + s);

  // Doubled last / first character (punchnox → punchnoxx).
  add(low + low.slice(-1));
  add(low.slice(0, 1) + low);

  // Swap an existing separator for the others (punch_nox → punch.nox / punch-nox).
  const existing = SEPARATORS.find((sep) => low.includes(sep));
  if (existing) {
    for (const sep of SEPARATORS) {
      if (sep !== existing) add(low.split(existing).join(sep));
    }
    add(low.split(existing).join("")); // and with the separator removed
  }

  return [...out].slice(0, limit);
}

/**
 * Confirm which generated variants actually exist on at least one platform.
 * Each variant is checked against a few fast, deterministic endpoints; a variant
 * is kept only if confirmed (zero false positives). Runs with bounded
 * concurrency so a username seed stays well under the request budget.
 *
 * @param {string} username
 * @param {{ max?: number, sitesPerVariant?: number }} [opts]
 * @returns {Promise<Array<{ variant: string, platforms: {label:string,url:string}[] }>>}
 */
export async function findSimilarUsernames(
  username,
  { max = 6, sitesPerVariant = 5, onFound } = {}
) {
  const variants = generateVariants(username);
  if (variants.length === 0) return [];

  // High-signal, API-backed platforms first (cheap, reliable 404s).
  const probes = SITES.slice(0, sitesPerVariant);

  const checkOne = async (variant) => {
    const checks = await Promise.allSettled(
      probes.map(async (s) => ((await s.verify(variant)) ? s : null))
    );
    const platforms = [];
    for (const c of checks) {
      if (c.status === "fulfilled" && c.value) {
        platforms.push({ label: c.value.label, url: c.value.profile(variant) });
      }
    }
    return platforms.length ? { variant, platforms } : null;
  };

  // Bounded concurrency (pools of 4) to avoid a request storm.
  const confirmed = [];
  const POOL = 4;
  for (let i = 0; i < variants.length && confirmed.length < max; i += POOL) {
    const batch = variants.slice(i, i + POOL);
    const found = (await Promise.all(batch.map(checkOne))).filter(Boolean);
    for (const f of found) {
      if (confirmed.length >= max) break;
      confirmed.push(f);
      if (onFound) {
        try {
          onFound(f);
        } catch {
          /* ignore listener errors */
        }
      }
    }
  }
  return confirmed.slice(0, max);
}
