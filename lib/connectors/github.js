import { safeFetch, makeResult } from "../utils.js";
import { makeProfile } from "../profile.js";
import { accountResult } from "./username-presence.js";

const ghHeaders = () =>
  process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {};

// Same contract as the presence SITES: falsy when absent, else the profile.
export const GITHUB_SITE = {
  label: "GitHub",
  profile: (u) => `https://github.com/${u}`,
  async verify(u) {
    const res = await safeFetch(`https://api.github.com/users/${encodeURIComponent(u)}`, {
      headers: ghHeaders(),
    });
    if (res.status !== 200) return false;
    const d = await res.json().catch(() => null);
    if (!d?.login) return false;
    return (
      makeProfile({
        displayName: d.name,
        bio: d.bio,
        location: d.location,
        company: d.company,
        website: d.blog,
        avatar: d.avatar_url,
        links: [
          d.twitter_username && `https://twitter.com/${d.twitter_username}`,
          d.email && `mailto:${d.email}`,
        ],
      }) || true
    );
  },
};

export const name = "GitHub";
export const kinds = ["username", "email"];

export async function run(parts) {
  const results = [];
  const headers = ghHeaders();

  // 1. Direct user lookup by username.
  if (parts.username) {
    const verified = await GITHUB_SITE.verify(parts.username);
    if (verified) {
      const r = accountResult(name, GITHUB_SITE, parts.username, verified, {
        fields: { login: parts.username },
      });
      r.title = r.profile?.displayName || parts.username;
      r.subtitle = r.profile?.bio || `@${parts.username}`;
      results.push(r);
    }
  }

  // 2. Search commits by author email (public commits only).
  if (parts.email) {
    const res = await safeFetch(
      `https://api.github.com/search/users?q=${encodeURIComponent(parts.email + " in:email")}`,
      { headers }
    );
    if (res.ok) {
      const data = await res.json();
      for (const u of (data.items || []).slice(0, 3)) {
        results.push(
          makeResult({
            source: name,
            title: u.login,
            subtitle: "Compte associé à cet email (recherche GitHub)",
            url: u.html_url,
            avatar: u.avatar_url,
            confidence: "medium",
            account: { platform: "GitHub", handle: u.login },
            fields: { login: u.login },
          })
        );
      }
    }
  }

  return results;
}
