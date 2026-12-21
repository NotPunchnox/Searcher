// Web search through official APIs only. Scraping a search engine's result
// pages breaks its terms of use (and is quickly blocked by CAPTCHAs), so a
// provider key is required; without one, webSearch() returns null and the
// caller falls back to pre-filled links the user opens by hand.
//
// Providers, first configured wins:
//   SERPAPI_KEY                     Google results via SerpApi (paid, free trial)
//   GOOGLE_CSE_KEY + GOOGLE_CSE_ID  Google Programmable Search JSON API
//                                   (closed to new customers, ends 2027-01-01)
//   BRAVE_SEARCH_KEY                Brave Search API (independent index)
import { safeFetch } from "./utils.js";

const PROVIDERS = [
  {
    id: "serpapi",
    label: "Google (SerpApi)",
    configured: () => Boolean(process.env.SERPAPI_KEY),
    async search(q, num) {
      const url =
        `https://serpapi.com/search.json?engine=google&hl=fr&num=${num}` +
        `&q=${encodeURIComponent(q)}&api_key=${encodeURIComponent(process.env.SERPAPI_KEY)}`;
      const res = await safeFetch(url, { timeout: 15000 });
      if (!res.ok) throw new Error(`SerpApi HTTP ${res.status}`);
      const d = await res.json();
      return (d.organic_results || []).map((r) => ({ title: r.title, url: r.link, snippet: r.snippet }));
    },
  },
  {
    id: "google-cse",
    label: "Google (Programmable Search)",
    configured: () => Boolean(process.env.GOOGLE_CSE_KEY && process.env.GOOGLE_CSE_ID),
    async search(q, num) {
      const url =
        `https://www.googleapis.com/customsearch/v1?num=${Math.min(num, 10)}` +
        `&q=${encodeURIComponent(q)}&key=${encodeURIComponent(process.env.GOOGLE_CSE_KEY)}` +
        `&cx=${encodeURIComponent(process.env.GOOGLE_CSE_ID)}`;
      const res = await safeFetch(url, { timeout: 15000 });
      if (!res.ok) throw new Error(`Google CSE HTTP ${res.status}`);
      const d = await res.json();
      return (d.items || []).map((r) => ({ title: r.title, url: r.link, snippet: r.snippet }));
    },
  },
  {
    id: "brave",
    label: "Brave Search",
    configured: () => Boolean(process.env.BRAVE_SEARCH_KEY),
    async search(q, num) {
      const res = await safeFetch(
        `https://api.search.brave.com/res/v1/web/search?count=${Math.min(num, 20)}&q=${encodeURIComponent(q)}`,
        {
          timeout: 15000,
          headers: { Accept: "application/json", "X-Subscription-Token": process.env.BRAVE_SEARCH_KEY },
        }
      );
      if (!res.ok) throw new Error(`Brave HTTP ${res.status}`);
      const d = await res.json();
      return (d.web?.results || []).map((r) => ({ title: r.title, url: r.url, snippet: r.description }));
    },
  },
];

/** The provider that will answer, or null when no key is configured. */
export function searchProvider() {
  return PROVIDERS.find((p) => p.configured()) || null;
}

const strip = (s) =>
  String(s || "")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();

/**
 * @param {string} query  search-engine syntax (site:, quotes) is passed through
 * @returns {Promise<{ provider: string, hits: {title:string,url:string,snippet:string}[] } | null>}
 */
export async function webSearch(query, { num = 10 } = {}) {
  const p = searchProvider();
  if (!p) return null;
  let raw;
  try {
    raw = await p.search(query, num);
  } catch (err) {
    // Generic message: a low-level error must never echo the URL and its key.
    const status = /HTTP (\d+)/.exec(String(err?.message))?.[1];
    throw new Error(`${p.label} indisponible${status ? ` (HTTP ${status})` : ""}`);
  }
  const hits = raw
    .filter((h) => h.url)
    .map((h) => ({ title: strip(h.title), url: h.url, snippet: strip(h.snippet) }));
  return { provider: p.label, hits };
}
