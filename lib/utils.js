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
// Wikimedia and others throttle anonymous bots harder: an optional contact
// (URL or address) in the User-Agent follows their API etiquette.
const USER_AGENT = `Searcher-OSINT-Educational/0.1 (public-sources-only${
  process.env.SEARCHER_CONTACT ? `; ${process.env.SEARCHER_CONTACT}` : ""
})`;

// --- Response cache --------------------------------------------------------
// Repeated searches (and connectors probing the same URL in one search) reuse
// answers instead of hammering public APIs. Only definitive answers are kept:
// 2xx and "absent" (404/410). Throttling and server errors are never cached.
const CACHE_TTL_MS = Number(process.env.FETCH_CACHE_TTL_MS || 10 * 60 * 1000);
const CACHE_MAX = 1000;
const cache = new Map();
const inflight = new Map();

// --- Per-host concurrency ----------------------------------------------------
// One search fans out to hundreds of requests; capping each host keeps us under
// rate limits (HTTP 429) without slowing down requests to other hosts.
const PER_HOST = Number(process.env.FETCH_PER_HOST || 6);
const hosts = new Map();

function acquire(host) {
  const h = hosts.get(host) || { active: 0, queue: [] };
  hosts.set(host, h);
  if (h.active < PER_HOST) {
    h.active += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => h.queue.push(resolve));
}

function release(host) {
  const h = hosts.get(host);
  if (!h) return;
  const next = h.queue.shift();
  if (next) next();
  else {
    h.active -= 1;
    if (h.active === 0) hosts.delete(host);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchEntry(url, init, timeout) {
  let host = "?";
  try {
    host = new URL(url).host;
  } catch {
    /* fetch will reject the bad URL itself */
  }
  await acquire(host);
  try {
    for (let attempt = 0; ; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      try {
        const res = await fetch(url, { ...init, signal: controller.signal });
        const body = await res.arrayBuffer();
        if (res.status === 429 && attempt === 0) {
          const after = Number(res.headers.get("retry-after"));
          await sleep(Math.min(Number.isFinite(after) && after > 0 ? after * 1000 : 1500, 4000));
          continue;
        }
        return {
          at: Date.now(),
          status: res.status,
          statusText: res.statusText,
          headers: [...res.headers],
          body,
        };
      } finally {
        clearTimeout(timer);
      }
    }
  } finally {
    release(host);
  }
}

function toResponse(e) {
  const nullBody = e.status === 204 || e.status === 304;
  return new Response(nullBody ? null : e.body.slice(0), {
    status: e.status,
    statusText: e.statusText,
    headers: e.headers,
  });
}

/**
 * fetch() with a timeout, a sane User-Agent, a short-lived cache, per-host
 * concurrency limits and one retry on HTTP 429. Never throws on HTTP status;
 * callers inspect res.ok themselves.
 * @param {string} url
 * @param {RequestInit & { timeout?: number, cache?: boolean }} [options]
 */
export async function safeFetch(url, options = {}) {
  const { timeout = DEFAULT_TIMEOUT_MS, cache: useCache = true, ...init } = options;
  const headers = {
    "User-Agent": USER_AGENT,
    Accept: "application/json",
    ...(init.headers || {}),
  };
  const req = { ...init, headers };
  const cacheable = useCache && (!init.method || init.method === "GET") && !init.body;
  if (!cacheable) return toResponse(await fetchEntry(url, req, timeout));

  const key = `${url}\n${headers["User-Agent"]}\n${headers.Authorization ? "auth" : ""}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return toResponse(hit);

  let pending = inflight.get(key);
  if (!pending) {
    pending = fetchEntry(url, req, timeout).finally(() => inflight.delete(key));
    inflight.set(key, pending);
  }
  const entry = await pending;
  if ((entry.status >= 200 && entry.status < 300) || entry.status === 404 || entry.status === 410) {
    cache.delete(key);
    cache.set(key, entry);
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  }
  return toResponse(entry);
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

/** Accent-insensitive word tokens of a name ("Jean-Pierre LÉCRIVAIN" → jean, pierre, lecrivain). */
export function nameTokens(s) {
  return normalize(s)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
}

/**
 * @param {string} query
 * @param {string} candidate
 */
export function matchesName(query, candidate) {
  const want = nameTokens(query);
  if (want.length === 0) return true;
  const have = new Set(nameTokens(candidate));
  return want.every((t) => have.has(t));
}

/** Words in the candidate beyond the query's: 0 = exact name, used to rank matches. */
export function extraNameWords(query, candidate) {
  const want = new Set(nameTokens(query));
  return nameTokens(candidate).filter((t) => !want.has(t)).length;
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
    // Confirmed account: { platform, handle } — lets results be cross-matched.
    account: item.account || null,
    // Public profile data read from the platform (see lib/profile.js).
    profile: item.profile || null,
    fetchedAt: new Date().toISOString(),
  };
}
