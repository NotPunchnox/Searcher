import { safeFetch, makeResult } from "../utils.js";

export const name = "GitHub";
export const kinds = ["username", "email"];

export async function run(parts) {
  const results = [];
  const headers = {};
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  // 1. Direct user lookup by username.
  if (parts.username) {
    const res = await safeFetch(
      `https://api.github.com/users/${encodeURIComponent(parts.username)}`,
      { headers }
    );
    if (res.ok) {
      const u = await res.json();
      results.push(
        makeResult({
          source: name,
          title: u.name || u.login,
          subtitle: u.bio || `@${u.login}`,
          url: u.html_url,
          avatar: u.avatar_url,
          confidence: "high",
          fields: {
            login: u.login,
            company: u.company,
            location: u.location,
            blog: u.blog,
            publicRepos: u.public_repos,
            followers: u.followers,
            createdAt: u.created_at,
          },
        })
      );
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
            fields: { login: u.login },
          })
        );
      }
    }
  }

  return results;
}
