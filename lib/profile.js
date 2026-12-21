// Public profile data read from confirmed accounts, and the identifiers it
// reveals (a website, an email in a bio, a link to another social account).
// These become new leads: shown to the user and, in deep mode, searched in turn.

/**
 * @typedef {{ displayName?: string|null, bio?: string|null, location?: string|null,
 *   company?: string|null, website?: string|null, avatar?: string|null,
 *   links?: string[] }} Profile
 */

/** Build a profile, dropping empty values; returns null when nothing is known. */
export function makeProfile(p) {
  const out = {};
  for (const k of ["displayName", "bio", "location", "company", "website", "avatar"]) {
    const v = typeof p[k] === "string" ? stripHtml(p[k]).trim() : null;
    if (v) out[k] = v.slice(0, 400);
  }
  const links = [...new Set((p.links || []).filter((l) => typeof l === "string" && l.trim()))];
  if (links.length) out.links = links.slice(0, 20);
  return Object.keys(out).length ? out : null;
}

export function stripHtml(s) {
  return String(s || "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ");
}

/** href targets inside an HTML fragment (Mastodon bios and profile fields). */
export function hrefsOf(html) {
  return [...String(html || "").matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
}

// Profile URLs on these hosts point to an account (→ username lead), not to a
// personal website (→ domain lead).
const SOCIAL = [
  [/^(?:www\.)?github\.com$/, "GitHub"],
  [/^(?:www\.)?gitlab\.com$/, "GitLab"],
  [/^(?:www\.|mobile\.)?(?:twitter|x)\.com$/, "X / Twitter"],
  [/^(?:www\.)?instagram\.com$/, "Instagram"],
  [/^(?:[a-z]{2,3}\.|www\.)?linkedin\.com$/, "LinkedIn"],
  [/^(?:www\.)?youtube\.com$/, "YouTube"],
  [/^(?:www\.)?twitch\.tv$/, "Twitch"],
  [/^(?:www\.)?reddit\.com$/, "Reddit"],
  [/^t\.me$/, "Telegram"],
  [/^(?:www\.)?tiktok\.com$/, "TikTok"],
  [/^(?:www\.)?facebook\.com$/, "Facebook"],
  [/^bsky\.app$/, "Bluesky"],
  [/^(?:www\.)?codeberg\.org$/, "Codeberg"],
  [/^keybase\.io$/, "Keybase"],
  [/^(?:www\.)?medium\.com$/, "Medium"],
  [/^dev\.to$/, "Dev.to"],
  [/^(?:www\.)?kaggle\.com$/, "Kaggle"],
  [/^huggingface\.co$/, "Hugging Face"],
];

// Path segments that are site sections, not handles.
const NOT_HANDLES = new Set([
  "in", "user", "users", "u", "c", "channel", "profile", "people", "pub",
  "about", "home", "share", "intent", "status", "hashtag", "search", "orgs",
  "company", "watch", "p", "r", "settings", "login", "signup", "explore",
  "starter-pack", "lists", "feed", "post", "posts", "gist", "sponsors",
]);

// Shorteners, chat invites and big platforms: a link there is not a personal site.
const GENERIC_DOMAINS = /(^|\.)(t\.co|bit\.ly|goo\.gl|tinyurl\.com|linktr\.ee|lnkd\.in|discord\.(gg|com)|slack\.com|google\.com|apple\.com|microsoft\.com|amazon\.[a-z.]+|ycombinator\.com|wikipedia\.org|patreon\.com|ko-fi\.com|buymeacoffee\.com|paypal\.(me|com)|spotify\.com|soundcloud\.com|medium\.com|substack\.com|mastodon\.social|bsky\.social|gravatar\.com|keybase\.pub|about\.me|carrd\.co|beacons\.ai)$/i;

const EMAIL_IN_TEXT = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const URL_IN_TEXT = /\bhttps?:\/\/[^\s<>"')]+/gi;
const HANDLE_RE = /^[a-z0-9][a-z0-9._-]{1,38}$/i;

function parseUrl(raw) {
  let s = String(raw || "").trim();
  if (!s) return null;
  if (!/^[a-z]+:\/\//i.test(s)) s = `https://${s}`;
  try {
    return new URL(s);
  } catch {
    return null;
  }
}

/**
 * Turn one URL into a lead: an account on a known social network, or the
 * domain of a personal website.
 * @returns {{ type: "username"|"domain", value: string, platform?: string } | null}
 */
export function leadFromUrl(raw) {
  const u = parseUrl(raw);
  if (!u || !/^https?:$/.test(u.protocol)) return null;
  const host = u.hostname.toLowerCase();
  // Mastodon-style https://instance/@handle
  const atHandle = u.pathname.match(/^\/@([a-z0-9._-]+)\/?$/i);
  for (const [re, platform] of SOCIAL) {
    if (!re.test(host)) continue;
    const seg = u.pathname
      .split("/")
      .filter(Boolean)
      .map((s) => s.replace(/^@/, ""))
      .find((s) => !NOT_HANDLES.has(s.toLowerCase()));
    if (!seg) return null;
    // bsky.app/profile/alice.bsky.social → alice
    if (platform === "Bluesky") {
      const h = seg.replace(/\.bsky\.social$/i, "");
      return HANDLE_RE.test(h) && !h.includes(".") ? { type: "username", value: h, platform } : null;
    }
    return HANDLE_RE.test(seg) ? { type: "username", value: seg, platform } : null;
  }
  if (atHandle) return { type: "username", value: atHandle[1], platform: `Mastodon (${host})` };
  if (!host.includes(".") || /^\d+(\.\d+){3}$/.test(host) || GENERIC_DOMAINS.test(host)) return null;
  return { type: "domain", value: host.replace(/^www\./, "") };
}

/**
 * Every identifier a profile reveals, deduplicated.
 * @param {Profile|null} profile
 * @returns {{ type: "email"|"domain"|"username", value: string, platform?: string }[]}
 */
export function extractIdentifiers(profile) {
  if (!profile) return [];
  const out = new Map();
  const add = (lead) => {
    if (!lead?.value) return;
    const key = `${lead.type}:${lead.value.toLowerCase()}`;
    if (!out.has(key)) out.set(key, lead);
  };
  const text = [profile.bio, profile.website, profile.company, ...(profile.links || [])]
    .filter(Boolean)
    .join(" ");
  for (const m of text.match(EMAIL_IN_TEXT) || []) {
    // Placeholder addresses carry no information.
    if (!/noreply|no-reply|example\.(com|org)/i.test(m)) add({ type: "email", value: m.toLowerCase() });
  }
  const urls = [
    profile.website,
    ...(profile.links || []),
    ...(String(profile.bio || "").match(URL_IN_TEXT) || []),
  ].filter(Boolean);
  for (const u of urls) add(leadFromUrl(u));
  return [...out.values()];
}
