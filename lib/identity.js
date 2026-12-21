// "Probable identity" behind a username: the real names and email addresses
// that the found profiles, commits and keys reveal, ranked by how many
// independent sources agree. Pure function over the search's results.
import { normalize, nameTokens } from "./utils.js";
import { extractIdentifiers } from "./profile.js";
import { isPlaceholderEmail } from "./connectors/username-identity.js";

// Sources where the person wrote the value themselves in a technical context:
// stronger than a free-form display name.
const STRONG_ORIGINS = /^(commits GitHub|clé PGP)/;

// Display names that are not names.
const NOT_A_NAME = new Set([
  "admin", "user", "test", "null", "none", "unknown", "anonymous", "anonyme",
  "official", "officiel", "bot", "dev", "developer", "me", "moi",
]);

/**
 * Classify a display name: "full" (2–4 words), "single" (first name or
 * nickname), or null when it is not a name (handle, digits, URL…).
 * @param {string} value
 * @param {string[]} handles  searched usernames, to reject display names equal to them
 */
export function nameKind(value, handles = []) {
  const s = String(value || "").trim();
  if (s.length < 3 || s.length > 60) return null;
  if (/[0-9@/_:#|]|https?|www\./i.test(s)) return null;
  if (!/^[\p{L}][\p{L}\p{M}' .-]*$/u.test(s)) return null; // letters, spaces, - ' .
  const flat = normalize(s).replace(/[^a-z]/g, "");
  const words = s.split(/\s+/).filter((w) => /\p{L}{2,}/u.test(w));
  if (words.length === 0 || words.length > 4) return null;
  if (words.length === 1) {
    // A one-word display name equal to the handle is just the handle again.
    // ("Sindre Sorhus" for sindresorhus is kept: the handle is the name glued.)
    if (handles.some((h) => normalize(h).replace(/[^a-z]/g, "") === flat)) return null;
    return NOT_A_NAME.has(flat) || flat.length > 20 ? null : "single";
  }
  return "full";
}

/** Canonical form for grouping: accents, case and word order ignored. */
function nameKey(s) {
  return nameTokens(s).sort().join(" ");
}

function sourceLabel(r) {
  if (r.account) return r.account.platform;
  // "profil Keybase" and the Keybase account are the same source.
  if (r.fields?.origine) return r.fields.origine.replace(/^profil /, "");
  return r.source;
}

/**
 * @param {{ result: object }[]} items  every result of the search
 * @param {{ parts?: object }[]} seeds
 * @returns {{ names: object[], emails: object[] }}
 */
export function inferIdentity(items, seeds) {
  const handles = seeds.map((s) => s.parts?.username).filter(Boolean);
  const searched = new Set(
    seeds.flatMap((s) => [s.parts?.email, s.parts?.name].filter(Boolean)).map((v) => normalize(v))
  );

  const names = new Map(); // key → { value, kind, sources:Set, strong }
  const emails = new Map(); // email → { value, sources:Set, strong }

  const addName = (value, src, strong) => {
    const kind = nameKind(value, handles);
    if (!kind) return;
    const key = nameKey(value);
    if (!key || searched.has(normalize(value))) return;
    const cur = names.get(key) || { value: value.trim(), kind, sources: new Set(), strong: false };
    cur.sources.add(src);
    cur.strong ||= strong;
    // Prefer the most complete spelling (accents, capitals).
    if (/[^\x00-\x7f]/.test(value) && !/[^\x00-\x7f]/.test(cur.value)) cur.value = value.trim();
    names.set(key, cur);
  };
  const addEmail = (value, src, strong) => {
    const e = String(value || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e) || isPlaceholderEmail(e) || searched.has(e)) return;
    const cur = emails.get(e) || { value: e, sources: new Set(), strong: false };
    cur.sources.add(src);
    cur.strong ||= strong;
    emails.set(e, cur);
  };

  for (const { result: r } of items) {
    // Only identity-bearing results: confirmed accounts and identity findings.
    if (!r.account && !r.fields?.origine) continue;
    const src = sourceLabel(r);
    const strong = STRONG_ORIGINS.test(r.fields?.origine || "");
    if (r.profile?.displayName) addName(r.profile.displayName, src, strong);
    if (r.fields?.nom) addName(r.fields.nom, src, strong);
    for (const lead of extractIdentifiers(r.profile)) {
      if (lead.type === "email") addEmail(lead.value, src, strong);
    }
    if (r.fields?.email) addEmail(r.fields.email, src, strong);
  }

  const rank = (x) => x.sources.size + (x.strong ? 1 : 0) + (x.kind === "full" ? 0.5 : 0);
  const nameList = [...names.values()].sort((a, b) => rank(b) - rank(a));

  // Coherence: an email whose local part spells part of a found name (best
  // ranked first) backs that name up.
  for (const em of emails.values()) {
    const local = normalize(em.value.split("@")[0]).replace(/[^a-z]/g, "");
    em.matchesName =
      nameList.find((n) => nameTokens(n.value).some((t) => t.length >= 3 && local.includes(t)))
        ?.value || null;
  }

  const confidence = (x) => {
    if (x.sources.size >= 2) return "high";
    if (!x.kind) return x.strong ? "high" : "medium"; // an email
    if (x.strong && x.kind === "full") return "high";
    return x.strong || x.kind === "full" ? "medium" : "low";
  };
  const out = (x) => ({
    value: x.value,
    ...(x.kind ? { kind: x.kind === "full" ? "nom complet" : "prénom ou surnom" } : {}),
    sources: [...x.sources],
    confidence: confidence(x),
    ...(x.matchesName !== undefined ? { matchesName: x.matchesName } : {}),
  });

  return {
    names: nameList.slice(0, 8).map(out),
    emails: [...emails.values()].sort((a, b) => rank(b) - rank(a)).slice(0, 8).map(out),
  };
}
