// Shared helpers for connectors.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DOMAIN_RE = /^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63})+$/i;
const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{1,38}$/i;
// A phone number: only +, digits and separators, with 8–15 actual digits.
const PHONE_RE = /^\+?[\d][\d\s().-]{6,}$/;
const IPV4_RE =
  /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
// Loose IPv6: hex groups and :: compression (good enough to route, not validate).
const IPV6_RE = /^(([0-9a-f]{1,4}:){2,7}[0-9a-f]{0,4}|::([0-9a-f]{1,4}:){0,6}[0-9a-f]{1,4})$/i;

/**
 * Clean a pasted query: strip schemes, mailto:/tel:, wrapping quotes, a leading
 * @, www., a URL path/query/fragment and trailing slashes — so "https://www.
 * vercel.com/foo/?x=1" becomes "vercel.com" and "@octocat" becomes "octocat".
 * Emails are left intact apart from mailto: and wrappers.
 * @param {string} raw
 */
export function cleanQuery(raw) {
  let v = (raw || "").trim();
  // Wrapping quotes / brackets / angle brackets.
  v = v.replace(/^[<"'([]+/, "").replace(/[>"')\]]+$/, "").trim();
  // mailto:/tel: prefixes.
  v = v.replace(/^(mailto|tel):/i, "");
  // URL scheme (http://, https://, ftp://…).
  v = v.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
  // A leading @ (handle) is safe to drop first: emails never start with @.
  v = v.replace(/^@+/, "");

  if (!v.includes("@")) {
    v = v.replace(/^www\./i, ""); // common www. prefix
    // If there's a path and the host looks like a domain, keep just the host.
    const slash = v.indexOf("/");
    if (slash !== -1) {
      const host = v.slice(0, slash);
      if (DOMAIN_RE.test(host)) v = host;
    }
    v = v.replace(/[?#].*$/, ""); // query string / fragment
    v = v.replace(/\/+$/, ""); // trailing slashes
  }
  return v.trim();
}

/**
 * Classify a free-text query into the kinds of lookups it can drive.
 * A single query can match several kinds (e.g. an email also yields a username).
 * @param {string} raw
 * @returns {{ value: string, kinds: string[], parts: object }}
 */
export function classifyQuery(raw) {
  const value = cleanQuery(raw);
  const kinds = [];
  const parts = {};

  const digits = value.replace(/\D/g, "");
  const isPhone =
    PHONE_RE.test(value) && digits.length >= 8 && digits.length <= 15;

  // An IP address (optionally with :port) — checked before domain, since a bare
  // IPv4 would otherwise match the domain pattern. Only strip a port for IPv4
  // and the bracketed [IPv6]:port form, never from a bare IPv6 (whose final
  // hextet can look like a port).
  let ipHost = value;
  const bracketed = value.match(/^\[(.+)\](?::\d{1,5})?$/);
  if (bracketed) ipHost = bracketed[1];
  else if (/^\d{1,3}(\.\d{1,3}){3}:\d{1,5}$/.test(value))
    ipHost = value.replace(/:\d{1,5}$/, "");
  const isIp = IPV4_RE.test(ipHost) || IPV6_RE.test(ipHost);

  if (isIp) {
    kinds.push("ip");
    parts.ip = ipHost;
    return { value, kinds, parts };
  }

  if (EMAIL_RE.test(value)) {
    kinds.push("email");
    const [local, domain] = value.toLowerCase().split("@");
    parts.email = value.toLowerCase();
    parts.emailLocal = local;
    parts.emailDomain = domain;
    // The local part is a reasonable username guess.
    if (USERNAME_RE.test(local)) {
      kinds.push("username");
      parts.username = local;
    }
  } else if (isPhone) {
    kinds.push("phone");
    // Normalise towards E.164: keep a leading +, otherwise just the digits.
    parts.phone = value.trim().startsWith("+") ? `+${digits}` : digits;
    parts.phoneDigits = digits;
  } else if (DOMAIN_RE.test(value)) {
    kinds.push("domain");
    parts.domain = value.toLowerCase();
  } else if (USERNAME_RE.test(value) && !value.includes(" ")) {
    kinds.push("username");
    parts.username = value;
  }

  // Anything with a space is treated as a person/entity name too — but a phone
  // number written with spaces is not a name.
  if (
    !isPhone &&
    (value.includes(" ") ||
      (!EMAIL_RE.test(value) && !DOMAIN_RE.test(value)))
  ) {
    kinds.push("name");
    // Pull a French 5-digit postal code out of the name, if present, so a query
    // like "Jean Dupont 33390" becomes name="Jean Dupont" + postalCode/dept.
    const pc = value.match(/\b(\d{5})\b/);
    if (pc) {
      parts.postalCode = pc[1];
      parts.department = pc[1].slice(0, 2);
    }
    parts.name = value
      .replace(/\b\d{5}\b/g, "")
      .replace(/\s+/g, " ")
      .trim() || value;
  }

  return { value, kinds: [...new Set(kinds)], parts };
}

const DEFAULT_TIMEOUT_MS = 8000;

/**
 * fetch() with a timeout and a sane User-Agent. Never throws on HTTP status;
 * callers inspect res.ok themselves.
 * @param {string} url
 * @param {RequestInit & { timeout?: number }} [options]
 */
export async function safeFetch(url, options = {}) {
  const { timeout = DEFAULT_TIMEOUT_MS, ...init } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        "User-Agent": "Searcher-OSINT-Educational/0.1 (public-sources-only)",
        Accept: "application/json",
        ...(init.headers || {}),
      },
    });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Lowercase + strip accents, for loose textual matching.
 * @param {string} s
 */
export function normalize(s) {
  return (s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * True if any meaningful token (>= 3 chars) of the query appears in the
 * haystack. Used by fuzzy name-based connectors to drop irrelevant matches
 * returned by APIs that always respond with something.
 * @param {string} query
 * @param {string} haystack
 */
export function relevant(query, haystack) {
  const hay = normalize(haystack);
  const tokens = normalize(query)
    .split(/[\s.-]+/)
    .filter((t) => t.length >= 3);
  if (tokens.length === 0) return true;
  return tokens.some((t) => hay.includes(t));
}

/**
 * Normalised result item every connector returns.
 * @param {object} item
 */
export function makeResult(item) {
  return {
    source: item.source,
    title: item.title || null,
    subtitle: item.subtitle || null,
    url: item.url || null,
    avatar: item.avatar || null,
    fields: item.fields || {},
    confidence: item.confidence || "medium", // low | medium | high
  };
}
