import { safeFetch, makeResult } from "../utils.js";

export const name = "Présence étendue (Sherlock)";
export const kinds = ["username"];

// Sherlock-style breadth: checks a username against many sites by HTTP status
// (200 = profile exists, 404 = absent). These are broader but slightly less
// airtight than the "Présence multi-plateformes" connector, so results are
// reported at MEDIUM confidence. Only sites with a reliable hard-404 on missing
// users are included (probed), to keep false positives low.

const SITES = [
  { label: "SoundCloud", url: (u) => `https://soundcloud.com/${u}` },
  { label: "Tumblr", url: (u) => `https://${u}.tumblr.com` },
  { label: "Wattpad", url: (u) => `https://www.wattpad.com/user/${u}` },
  { label: "Pastebin", url: (u) => `https://pastebin.com/u/${u}` },
  { label: "Linktree", url: (u) => `https://linktr.ee/${u}` },
  { label: "DeviantArt", url: (u) => `https://www.deviantart.com/${u}` },
  { label: "Patreon", url: (u) => `https://www.patreon.com/${u}` },
  { label: "Flickr", url: (u) => `https://www.flickr.com/people/${u}` },
  { label: "AllMyLinks", url: (u) => `https://allmylinks.com/${u}` },
  { label: "Gitee", url: (u) => `https://gitee.com/${u}` },
];

const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36";

export async function run(parts) {
  if (!parts.username) return [];
  const u = parts.username;

  const checks = await Promise.allSettled(
    SITES.map(async (s) => {
      const res = await safeFetch(s.url(u), {
        timeout: 10000,
        headers: { "User-Agent": UA, Accept: "text/html" },
      });
      return { s, ok: res.status >= 200 && res.status < 300 };
    })
  );

  const results = [];
  for (const c of checks) {
    if (c.status === "fulfilled" && c.value.ok) {
      results.push(
        makeResult({
          source: name,
          title: c.value.s.label,
          subtitle: "profil public (détection par statut)",
          url: c.value.s.url(u),
          confidence: "medium",
          account: { platform: c.value.s.label, handle: u },
        })
      );
    }
  }
  return results;
}
