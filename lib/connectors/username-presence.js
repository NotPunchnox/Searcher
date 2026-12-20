import { safeFetch, makeResult } from "../utils.js";

export const name = "Présence multi-plateformes";
export const kinds = ["username"];

// ZERO-FALSE-POSITIVE policy: a platform is listed ONLY if existence can be
// confirmed deterministically — via an official API, or a hard 404 for missing
// users. Each site's `verify()` must return true only when the account provably
// exists. Sites that return HTTP 200 for non-existent profiles (TikTok, Telegram,
// Instagram, Steam, Pinterest…) are intentionally excluded: they cannot be
// checked without guessing, and guessing produces false positives.

export const SITES = [
  {
    label: "GitLab",
    profile: (u) => `https://gitlab.com/${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://gitlab.com/api/v4/users?username=${encodeURIComponent(u)}`
      );
      if (!res.ok) return false;
      const arr = await res.json().catch(() => []);
      return Array.isArray(arr) && arr.length > 0;
    },
  },
  {
    label: "Keybase",
    profile: (u) => `https://keybase.io/${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://keybase.io/_/api/1.0/user/lookup.json?usernames=${encodeURIComponent(
          u
        )}&fields=basics`
      );
      if (!res.ok) return false;
      const data = await res.json().catch(() => null);
      return data?.status?.name === "OK" && Array.isArray(data.them) && !!data.them[0];
    },
  },
  {
    label: "Dev.to",
    profile: (u) => `https://dev.to/${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://dev.to/api/users/by_username?url=${encodeURIComponent(u)}`
      );
      return res.status === 200;
    },
  },
  {
    label: "Chess.com",
    profile: (u) => `https://www.chess.com/member/${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://api.chess.com/pub/player/${encodeURIComponent(u.toLowerCase())}`
      );
      return res.status === 200;
    },
  },
  {
    label: "Mastodon (mastodon.social)",
    profile: (u) => `https://mastodon.social/@${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://mastodon.social/api/v1/accounts/lookup?acct=${encodeURIComponent(u)}`
      );
      return res.status === 200;
    },
  },
  {
    label: "Lichess",
    profile: (u) => `https://lichess.org/@/${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://lichess.org/api/user/${encodeURIComponent(u)}`
      );
      if (res.status !== 200) return false;
      const d = await res.json().catch(() => null);
      return !!d && !d.closed && !!d.id;
    },
  },
  {
    label: "npm",
    profile: (u) => `https://www.npmjs.com/~${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://registry.npmjs.org/-/user/org.couchdb.user:${encodeURIComponent(u)}`
      );
      return res.status === 200;
    },
  },
  {
    label: "Docker Hub",
    profile: (u) => `https://hub.docker.com/u/${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://hub.docker.com/v2/users/${encodeURIComponent(u)}/`
      );
      return res.status === 200;
    },
  },
  {
    label: "Codewars",
    profile: (u) => `https://www.codewars.com/users/${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://www.codewars.com/api/v1/users/${encodeURIComponent(u)}`
      );
      return res.status === 200;
    },
  },
  {
    label: "Codeberg",
    profile: (u) => `https://codeberg.org/${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://codeberg.org/api/v1/users/${encodeURIComponent(u)}`
      );
      return res.status === 200;
    },
  },
  {
    label: "Launchpad",
    profile: (u) => `https://launchpad.net/~${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://api.launchpad.net/1.0/~${encodeURIComponent(u)}`
      );
      return res.status === 200;
    },
  },
  {
    label: "Scratch",
    profile: (u) => `https://scratch.mit.edu/users/${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://api.scratch.mit.edu/users/${encodeURIComponent(u)}`
      );
      return res.status === 200;
    },
  },
  {
    label: "Mixcloud",
    profile: (u) => `https://www.mixcloud.com/${u}/`,
    async verify(u) {
      const res = await safeFetch(
        `https://api.mixcloud.com/${encodeURIComponent(u)}/`
      );
      return res.status === 200;
    },
  },
  {
    label: "itch.io",
    profile: (u) => `https://itch.io/profile/${u}`,
    async verify(u) {
      const res = await safeFetch(`https://itch.io/profile/${encodeURIComponent(u)}`);
      return res.status === 200;
    },
  },
  {
    label: "Kaggle",
    profile: (u) => `https://www.kaggle.com/${u}`,
    async verify(u) {
      const res = await safeFetch(`https://www.kaggle.com/${encodeURIComponent(u)}`);
      return res.status === 200;
    },
  },
  {
    label: "about.me",
    profile: (u) => `https://about.me/${u}`,
    async verify(u) {
      const res = await safeFetch(`https://about.me/${encodeURIComponent(u)}`);
      return res.status === 200;
    },
  },
  {
    label: "Wikipedia / Wikimedia",
    profile: (u) => `https://meta.wikimedia.org/wiki/Special:CentralAuth/${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://meta.wikimedia.org/w/api.php?action=query&meta=globaluserinfo&guiuser=${encodeURIComponent(
          u
        )}&format=json`
      );
      if (!res.ok) return false;
      const d = await res.json().catch(() => null);
      const info = d?.query?.globaluserinfo;
      return !!info && !("missing" in info);
    },
  },
];

export async function run(parts) {
  if (!parts.username) return [];
  const u = parts.username;

  const checks = await Promise.allSettled(
    SITES.map(async (s) => ({ site: s, exists: await s.verify(u) }))
  );

  const results = [];
  for (const c of checks) {
    if (c.status === "fulfilled" && c.value.exists) {
      results.push(
        makeResult({
          source: name,
          title: c.value.site.label,
          subtitle: "Profil public confirmé",
          url: c.value.site.profile(u),
          confidence: "high",
        })
      );
    }
  }
  return results;
}
