import { nameTokens, matchesName } from "../utils.js";
import { SITES, accountResult, profileOf } from "./username-presence.js";
import { GITHUB_SITE } from "./github.js";

export const name = "Pseudos dérivés du nom";
export const kinds = ["name"];

// A full name alone finds almost nothing on social platforms: people sign up
// with handles derived from it. We derive those handles and
// keep only accounts PROVEN to exist (same deterministic checks as the presence
// connector). A handle can still belong to a namesake, hence "medium" unless the
// profile's own display name matches the searched name.

const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{1,38}$/;
const SEPS = ["", ".", "_", "-"];
// Surname particles: "de La Tour" is one surname, not a middle name.
const PARTICLES = new Set([
  "de", "du", "des", "la", "le", "da", "di", "del", "della", "van", "von", "der", "den", "ter",
  "ben", "bin", "el", "al", "mac", "mc", "st", "saint", "sainte", "dos", "das",
]);
const SEP_NAME = { "": "collé", ".": "point", _: "tiret bas", "-": "tiret" };

/**
 * Usual handle shapes built from a full name, most common first. Spaces are
 * rarely allowed in a handle, so people glue the parts ("jeandupont"), join
 * them with . _ - , swap the order, or shorten one part to its initial.
 * Compound names ("Jean Pierre Dupont", "Marie de La Tour") are read both
 * ways: compound first name, or compound last name.
 * @returns {{ handle: string, pattern: string }[]}
 */
export function deriveHandlePatterns(fullName, { max = 30 } = {}) {
  const t = nameTokens(fullName).filter((x) => /^[a-z]+$/.test(x));
  if (t.length < 2 || t.length > 4) return [];

  // [first, last] readings, the plain two-word one first.
  const readings = [[t[0], t[t.length - 1]]];
  if (t.length > 2) {
    const middle = t.slice(1, -1);
    if (middle.every((x) => PARTICLES.has(x))) {
      readings.push([t[0], t.slice(1).join("")]); // marie + delatour
    } else {
      readings.push([t.slice(0, -1).join(""), t[t.length - 1]]); // jeanpierre + dupont
    }
  }

  // The input may be "first last" or "last first": both orders rank alike,
  // and labels say "ordre saisi / inversé" rather than guessing which is which.
  const tiers = [[], [], []];
  const add = (tier, handle, pattern) => tiers[tier].push({ handle, pattern });
  for (const [a, b] of readings) {
    for (const sep of SEPS) {
      const how = SEP_NAME[sep];
      // Tier 0: both words in full, both orders.
      add(0, `${a}${sep}${b}`, `ordre saisi, ${how}`);
      add(0, `${b}${sep}${a}`, `ordre inversé, ${how}`);
    }
    for (const sep of SEPS) {
      const how = SEP_NAME[sep];
      // Tier 1: one word shortened to its initial ("jdupont", "dupontj").
      add(1, `${a[0]}${sep}${b}`, `initiale du 1er mot + 2e mot, ${how}`);
      add(1, `${b[0]}${sep}${a}`, `initiale du 2e mot + 1er mot, ${how}`);
      add(2, `${a}${sep}${b[0]}`, `1er mot + initiale du 2e, ${how}`);
      add(2, `${b}${sep}${a[0]}`, `2e mot + initiale du 1er, ${how}`);
    }
  }
  if (t.length > 2) {
    // Every word, glued or joined: "jean.pierre.dupont", and initials "jpdupont".
    for (const sep of SEPS) add(0, t.join(sep), `tous les mots, ${SEP_NAME[sep]}`);
    if (!PARTICLES.has(t[1])) {
      // First among the shortened forms: "jpdupont" is a very common shape.
      tiers[1].unshift({
        handle: t.slice(0, -1).map((x) => x[0]).join("") + t[t.length - 1],
        pattern: "initiales + dernier mot, collé",
      });
    }
  }

  const seen = new Set();
  const out = [];
  for (const tier of tiers) {
    for (const h of tier) {
      if (seen.has(h.handle) || !USERNAME_RE.test(h.handle)) continue;
      seen.add(h.handle);
      out.push(h);
    }
  }
  return out.slice(0, max);
}

/** Handle strings only, most common first. */
export function deriveHandles(fullName, opts) {
  return deriveHandlePatterns(fullName, opts).map((h) => h.handle);
}

// Without a token GitHub allows 60 API calls an hour: only the most common
// shapes are checked there.
const GITHUB_UNAUTH_MAX = 6;

// Wikimedia rate-limits per IP: a burst of account checks here would starve the
// Wikipedia/Wikidata name searches running in parallel (HTTP 429).
const HANDLE_SITES = [GITHUB_SITE, ...SITES.filter((s) => !s.label.startsWith("Wikipedia"))];

export async function run(parts) {
  if (!parts.name) return [];
  const patterns = deriveHandlePatterns(parts.name);
  if (!patterns.length) return [];

  const checks = patterns.flatMap(({ handle, pattern }, rank) =>
    HANDLE_SITES.filter(
      (s) => s !== GITHUB_SITE || process.env.GITHUB_TOKEN || rank < GITHUB_UNAUTH_MAX
    ).map((s) =>
      s.verify(handle).then((v) => v && { site: s, handle, pattern, verified: v })
    )
  );
  const settled = await Promise.allSettled(checks);

  const results = [];
  for (const c of settled) {
    if (c.status !== "fulfilled" || !c.value) continue;
    const { site, handle, pattern, verified } = c.value;
    const displayName = profileOf(verified)?.displayName;
    const nameConfirmed = !!displayName && matchesName(parts.name, displayName);
    results.push(
      accountResult(name, site, handle, verified, {
        title: `${site.label} · ${handle}`,
        subtitle: nameConfirmed
          ? `Compte existant, nom affiché « ${displayName} »`
          : "Compte existant dont le pseudo correspond au nom (homonyme possible)",
        confidence: nameConfirmed ? "high" : "medium",
        fields: { pseudo: handle, motif: pattern },
      })
    );
  }
  // Name-confirmed accounts first.
  return results.sort(
    (a, b) => Number(b.confidence === "high") - Number(a.confidence === "high")
  );
}
