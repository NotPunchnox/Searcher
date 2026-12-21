// LinkedIn profiles found through a web search engine, never by fetching
// linkedin.com (its terms forbid automated access). The search engine's
// public index already holds each profile's title ("Name – Headline – Company")
// and snippet (location, experience, education); that is all we read.
// Needs a search API key (see lib/websearch.js); without one, nothing runs and
// the "Réseaux sociaux" pivots offer the same searches as links.
import { makeResult, matchesName, extraNameWords, normalize } from "../utils.js";
import { makeProfile } from "../profile.js";
import { webSearch } from "../websearch.js";

export const name = "LinkedIn (via moteur de recherche)";
export const kinds = ["name", "username"];

const PROFILE_URL = /^https?:\/\/(?:[a-z]{2,3}\.|www\.)?linkedin\.com\/in\/([^/?#]+)/i;

/** Search-engine syntax for public LinkedIn profiles. */
export function linkedinQueries(parts) {
  const out = [];
  if (parts.name) out.push({ kind: "name", q: `site:linkedin.com/in "${parts.name}"` });
  if (parts.username && /^[a-z0-9][a-z0-9-]{2,99}$/i.test(parts.username)) {
    out.push({ kind: "username", q: `site:linkedin.com/in/${parts.username}` });
  }
  return out;
}

/**
 * One search hit → LinkedIn profile summary, or null if it is not a profile.
 * Titles look like "Jane Doe - Data Engineer - Acme | LinkedIn"; snippets carry
 * "Lieu : Paris · Expérience : Acme · Formation : …" (or the English labels).
 */
export function parseLinkedInHit(hit) {
  const m = PROFILE_URL.exec(hit?.url || "");
  if (!m) return null;
  let slug;
  try {
    slug = decodeURIComponent(m[1]).toLowerCase();
  } catch {
    return null;
  }
  const title = String(hit.title || "")
    .replace(/\s*[|\-–—]\s*LinkedIn\s*$/i, "")
    .trim();
  const [displayName, ...rest] = title.split(/\s+[-–—|]\s+/);
  if (!displayName) return null;
  const snippet = String(hit.snippet || "");
  const grab = (labels) =>
    new RegExp(`(?:${labels})\\s*:\\s*([^·|\\n]+?)(?:\\s*[·|]|\\s*$)`, "i").exec(snippet)?.[1]?.trim() || null;
  return {
    slug,
    url: `https://www.linkedin.com/in/${encodeURIComponent(slug)}`,
    displayName: displayName.trim(),
    headline: rest[0]?.trim() || null,
    company: rest[1]?.trim() || grab("Expérience|Experience") || null,
    location: grab("Lieu|Location|Localisation"),
    education: grab("Formation|Education"),
    snippet,
  };
}

export async function run(parts) {
  const queries = linkedinQueries(parts);
  if (!queries.length) return [];

  const seen = new Map(); // slug → { p, kind }
  let provider = null;
  for (const { kind, q } of queries) {
    const res = await webSearch(q, { num: 10 });
    if (!res) return []; // no search API configured
    provider = res.provider;
    for (const hit of res.hits) {
      const p = parseLinkedInHit(hit);
      if (!p || seen.has(p.slug)) continue;
      if (kind === "name" && !matchesName(parts.name, p.displayName)) continue;
      // The slug is the handle: only an exact match proves the account.
      if (kind === "username" && p.slug !== parts.username.toLowerCase()) continue;
      seen.set(p.slug, { p, kind });
    }
  }

  const list = [...seen.values()];
  if (parts.name) {
    list.sort(
      (a, b) =>
        extraNameWords(parts.name, a.p.displayName) - extraNameWords(parts.name, b.p.displayName)
    );
  }
  return list.slice(0, 8).map(({ p, kind }) => {
    const fields = {};
    if (p.headline) fields.titre = p.headline;
    if (p.company) fields.entreprise = p.company;
    if (p.location) fields.localisation = p.location;
    if (p.education) fields.formation = p.education;
    fields["trouvé via"] = provider;
    const exactName = parts.name && normalize(p.displayName) === normalize(parts.name);
    return makeResult({
      source: name,
      title: p.displayName,
      subtitle: p.headline || p.snippet.slice(0, 160) || "profil LinkedIn public",
      url: p.url,
      fields,
      // A name search can hit namesakes; an exact slug match is the account.
      confidence: kind === "username" ? "high" : exactName ? "medium" : "low",
      account: { platform: "LinkedIn", handle: p.slug },
      profile: makeProfile({
        displayName: p.displayName,
        bio: p.headline,
        company: p.company,
        location: p.location,
      }),
    });
  });
}
