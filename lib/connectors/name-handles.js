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

export function deriveHandles(fullName) {
  const t = nameTokens(fullName).filter((x) => /^[a-z]+$/.test(x));
  if (t.length < 2 || t.length > 4) return [];
  const first = t[0];
  const last = t[t.length - 1];
  const out = [
    first + last,
    `${first}.${last}`,
    `${first}_${last}`,
    `${first}-${last}`,
    last + first,
    `${last}.${first}`,
    first[0] + last,
    `${first[0]}.${last}`,
    t.length > 2 ? t.join("") : null,
  ];
  return [...new Set(out.filter((h) => h && USERNAME_RE.test(h)))];
}

// Wikimedia rate-limits per IP: a burst of account checks here would starve the
// Wikipedia/Wikidata name searches running in parallel (HTTP 429).
const HANDLE_SITES = [GITHUB_SITE, ...SITES.filter((s) => !s.label.startsWith("Wikipedia"))];

export async function run(parts) {
  if (!parts.name) return [];
  const handles = deriveHandles(parts.name);
  if (!handles.length) return [];

  const checks = handles.flatMap((h) =>
    HANDLE_SITES.map((s) => s.verify(h).then((v) => v && { site: s, handle: h, verified: v }))
  );
  const settled = await Promise.allSettled(checks);

  const results = [];
  for (const c of settled) {
    if (c.status !== "fulfilled" || !c.value) continue;
    const { site, handle, verified } = c.value;
    const displayName = profileOf(verified)?.displayName;
    const nameConfirmed = !!displayName && matchesName(parts.name, displayName);
    results.push(
      accountResult(name, site, handle, verified, {
        title: `${site.label} · ${handle}`,
        subtitle: nameConfirmed
          ? `Compte existant, nom affiché « ${displayName} »`
          : "Compte existant dont le pseudo correspond au nom (homonyme possible)",
        confidence: nameConfirmed ? "high" : "medium",
        fields: { pseudo: handle },
      })
    );
  }
  // Name-confirmed accounts first.
  return results.sort(
    (a, b) => Number(b.confidence === "high") - Number(a.confidence === "high")
  );
}
