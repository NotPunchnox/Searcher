import { safeFetch, makeResult } from "../utils.js";
import { makeProfile, hrefsOf } from "../profile.js";

export const name = "Présence multi-plateformes";
export const kinds = ["username"];

// ZERO-FALSE-POSITIVE policy: a platform is listed ONLY if existence can be
// confirmed deterministically — via an official API, or a hard 404 for missing
// users. Each site's `verify()` returns a falsy value unless the account
// provably exists; when it does, it returns the public profile the API exposed
// (or `true` when the platform exposes nothing beyond existence).
// Sites that return HTTP 200 for non-existent profiles (TikTok, Telegram,
// Instagram, Steam, Pinterest, PyPI, Twitch…) are intentionally excluded.

const json = (res) => res.json().catch(() => null);
const found = (profile) => profile || true;

async function giteaLike(base, u) {
  const res = await safeFetch(`${base}/api/v1/users/${encodeURIComponent(u)}`);
  if (res.status !== 200) return false;
  const d = await json(res);
  if (!d?.login) return false;
  return found(
    makeProfile({
      displayName: d.full_name,
      bio: d.description,
      location: d.location,
      website: d.website,
      avatar: d.avatar_url,
    })
  );
}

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
      if (!Array.isArray(arr) || !arr[0]) return false;
      return found(makeProfile({ displayName: arr[0].name, avatar: arr[0].avatar_url }));
    },
  },
  {
    label: "Keybase",
    profile: (u) => `https://keybase.io/${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://keybase.io/_/api/1.0/user/lookup.json?usernames=${encodeURIComponent(
          u
        )}&fields=basics,profile,proofs_summary,pictures`
      );
      if (!res.ok) return false;
      const data = await json(res);
      const them = data?.status?.name === "OK" && Array.isArray(data.them) && data.them[0];
      if (!them) return false;
      // Keybase proofs are cryptographically signed links to other accounts.
      const proofs = (them.proofs_summary?.all || []).map((p) => p.service_url).filter(Boolean);
      return found(
        makeProfile({
          displayName: them.profile?.full_name,
          bio: them.profile?.bio,
          location: them.profile?.location,
          avatar: them.pictures?.primary?.url,
          links: proofs,
        })
      );
    },
  },
  {
    label: "Dev.to",
    profile: (u) => `https://dev.to/${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://dev.to/api/users/by_username?url=${encodeURIComponent(u)}`
      );
      if (res.status !== 200) return false;
      const d = await json(res);
      return found(
        d &&
          makeProfile({
            displayName: d.name,
            bio: d.summary,
            location: d.location,
            website: d.website_url,
            avatar: d.profile_image,
            links: [
              d.twitter_username && `https://twitter.com/${d.twitter_username}`,
              d.github_username && `https://github.com/${d.github_username}`,
            ],
          })
      );
    },
  },
  {
    label: "Chess.com",
    profile: (u) => `https://www.chess.com/member/${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://api.chess.com/pub/player/${encodeURIComponent(u.toLowerCase())}`
      );
      if (res.status !== 200) return false;
      const d = await json(res);
      return found(d && makeProfile({ displayName: d.name, location: d.location, avatar: d.avatar }));
    },
  },
  {
    label: "Mastodon (mastodon.social)",
    profile: (u) => `https://mastodon.social/@${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://mastodon.social/api/v1/accounts/lookup?acct=${encodeURIComponent(u)}`
      );
      if (res.status !== 200) return false;
      const d = await json(res);
      const fieldLinks = (d?.fields || []).flatMap((f) => hrefsOf(f.value));
      return found(
        d &&
          makeProfile({
            displayName: d.display_name,
            bio: d.note,
            avatar: /missing\.png/.test(d.avatar || "") ? null : d.avatar,
            links: [...hrefsOf(d.note), ...fieldLinks],
          })
      );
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
      const d = await json(res);
      if (!d || d.closed || !d.id) return false;
      const p = d.profile || {};
      return found(
        makeProfile({
          displayName: p.realName || [p.firstName, p.lastName].filter(Boolean).join(" "),
          bio: p.bio,
          location: p.location,
          links: String(p.links || "").split(/\s+/),
        })
      );
    },
  },
  {
    label: "npm",
    profile: (u) => `https://www.npmjs.com/~${u}`,
    async verify(u) {
      // The user endpoint needs auth; a maintainer search is public. Only an
      // exact maintainer name counts as proof.
      const res = await safeFetch(
        `https://registry.npmjs.org/-/v1/search?text=maintainer:${encodeURIComponent(u)}&size=5`
      );
      if (!res.ok) return false;
      const d = await json(res);
      const low = u.toLowerCase();
      return (d?.objects || []).some((o) =>
        (o.package?.maintainers || []).some((m) => (m.username || "").toLowerCase() === low)
      );
    },
  },
  {
    label: "Docker Hub",
    profile: (u) => `https://hub.docker.com/u/${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://hub.docker.com/v2/users/${encodeURIComponent(u)}/`
      );
      if (res.status !== 200) return false;
      const d = await json(res);
      return found(
        d &&
          makeProfile({
            displayName: d.full_name,
            location: d.location,
            company: d.company,
            website: d.profile_url,
            avatar: d.gravatar_url,
          })
      );
    },
  },
  {
    label: "Codewars",
    profile: (u) => `https://www.codewars.com/users/${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://www.codewars.com/api/v1/users/${encodeURIComponent(u)}`
      );
      if (res.status !== 200) return false;
      const d = await json(res);
      return found(
        d && makeProfile({ displayName: d.name, company: d.clan && d.clan !== "None" ? d.clan : null })
      );
    },
  },
  {
    label: "Codeberg",
    profile: (u) => `https://codeberg.org/${u}`,
    verify: (u) => giteaLike("https://codeberg.org", u),
  },
  {
    label: "Gitea",
    profile: (u) => `https://gitea.com/${u}`,
    verify: (u) => giteaLike("https://gitea.com", u),
  },
  {
    label: "Launchpad",
    profile: (u) => `https://launchpad.net/~${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://api.launchpad.net/1.0/~${encodeURIComponent(u)}`
      );
      if (res.status !== 200) return false;
      const d = await json(res);
      return found(d && makeProfile({ displayName: d.display_name }));
    },
  },
  {
    label: "Scratch",
    profile: (u) => `https://scratch.mit.edu/users/${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://api.scratch.mit.edu/users/${encodeURIComponent(u)}`
      );
      if (res.status !== 200) return false;
      const d = await json(res);
      return found(
        d &&
          makeProfile({
            bio: d.profile?.bio,
            location: d.profile?.country,
            avatar: d.profile?.images?.["90x90"],
          })
      );
    },
  },
  {
    label: "Mixcloud",
    profile: (u) => `https://www.mixcloud.com/${u}/`,
    async verify(u) {
      const res = await safeFetch(
        `https://api.mixcloud.com/${encodeURIComponent(u)}/`
      );
      if (res.status !== 200) return false;
      const d = await json(res);
      return found(
        d &&
          makeProfile({
            displayName: d.name,
            bio: d.biog,
            location: [d.city, d.country].filter(Boolean).join(", "),
            avatar: d.pictures?.large,
          })
      );
    },
  },
  {
    label: "Bluesky",
    profile: (u) => `https://bsky.app/profile/${u}.bsky.social`,
    async verify(u) {
      const res = await safeFetch(
        `https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(
          `${u}.bsky.social`
        )}`
      );
      if (res.status !== 200) return false;
      const d = await json(res);
      if (!d?.did) return false;
      return found(
        makeProfile({ displayName: d.displayName, bio: d.description, avatar: d.avatar })
      );
    },
  },
  {
    label: "Hugging Face",
    profile: (u) => `https://huggingface.co/${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://huggingface.co/api/users/${encodeURIComponent(u)}/overview`
      );
      if (res.status !== 200) return false;
      const d = await json(res);
      const avatar = d?.avatarUrl?.startsWith("/")
        ? `https://huggingface.co${d.avatarUrl}`
        : d?.avatarUrl;
      return found(d && makeProfile({ displayName: d.fullname, avatar }));
    },
  },
  {
    label: "crates.io",
    profile: (u) => `https://crates.io/users/${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://crates.io/api/v1/users/${encodeURIComponent(u)}`
      );
      if (res.status !== 200) return false;
      const d = (await json(res))?.user;
      if (!d?.login) return false;
      return found(makeProfile({ displayName: d.name, avatar: d.avatar, links: [d.url] }));
    },
  },
  {
    label: "Duolingo",
    profile: (u) => `https://www.duolingo.com/profile/${u}`,
    async verify(u) {
      const res = await safeFetch(
        `https://www.duolingo.com/2017-06-30/users?username=${encodeURIComponent(
          u
        )}&fields=users,username,name,picture,bio`
      );
      if (!res.ok) return false;
      const d = (await json(res))?.users?.[0];
      if (!d || (d.username || "").toLowerCase() !== u.toLowerCase()) return false;
      const pic = d.picture && !/default/i.test(d.picture) ? `https:${d.picture}/xlarge` : null;
      return found(makeProfile({ displayName: d.name, bio: d.bio, avatar: pic }));
    },
  },
  {
    label: "HackerOne",
    profile: (u) => `https://hackerone.com/${u}`,
    async verify(u) {
      const res = await safeFetch(`https://hackerone.com/${encodeURIComponent(u)}`, {
        headers: { Accept: "text/html" },
      });
      return res.status === 200;
    },
  },
  {
    label: "SourceForge",
    profile: (u) => `https://sourceforge.net/u/${u}/profile/`,
    async verify(u) {
      const res = await safeFetch(
        `https://sourceforge.net/u/${encodeURIComponent(u)}/profile/`,
        { headers: { Accept: "text/html" } }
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

/** Profile returned by a verify() call, or null when it only proved existence. */
export const profileOf = (v) => (v && typeof v === "object" ? v : null);

/** One result card for an account confirmed on `site`. */
export function accountResult(source, site, handle, verified, extra = {}) {
  const profile = profileOf(verified);
  return makeResult({
    source,
    title: extra.title || site.label,
    subtitle:
      extra.subtitle ||
      (profile?.displayName ? `Profil public confirmé · « ${profile.displayName} »` : "Profil public confirmé"),
    url: site.profile(handle),
    avatar: profile?.avatar || null,
    confidence: extra.confidence || "high",
    account: { platform: site.label, handle },
    profile,
    fields: {
      nom: profile?.displayName,
      bio: profile?.bio,
      localisation: profile?.location,
      organisation: profile?.company,
      site: profile?.website,
      ...(extra.fields || {}),
    },
  });
}

export async function run(parts) {
  if (!parts.username) return [];
  const u = parts.username;

  const checks = await Promise.allSettled(
    SITES.map(async (s) => ({ site: s, verified: await s.verify(u) }))
  );

  const results = [];
  for (const c of checks) {
    if (c.status === "fulfilled" && c.value.verified) {
      results.push(accountResult(name, c.value.site, u, c.value.verified));
    }
  }
  return results;
}
