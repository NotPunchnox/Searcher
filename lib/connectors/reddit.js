import { safeFetch, makeResult } from "../utils.js";

export const name = "Reddit";
export const kinds = ["username"];

export async function run(parts) {
  if (!parts.username) return [];

  const res = await safeFetch(
    `https://www.reddit.com/user/${encodeURIComponent(parts.username)}/about.json`,
    { headers: { Accept: "application/json" } }
  );
  if (!res.ok) return [];

  let data;
  try {
    data = await res.json();
  } catch {
    return [];
  }
  const u = data?.data;
  if (!u || !u.name) return [];

  return [
    makeResult({
      source: name,
      title: `u/${u.name}`,
      subtitle: `${u.total_karma ?? u.link_karma + u.comment_karma} karma · inscrit le ${new Date(
        u.created_utc * 1000
      ).toLocaleDateString("fr-FR")}`,
      url: `https://www.reddit.com/user/${u.name}`,
      avatar: (u.icon_img || "").split("?")[0] || null,
      confidence: "high",
      account: { platform: "Reddit", handle: u.name },
      fields: {
        verified: u.verified,
        isGold: u.is_gold,
        isMod: u.is_mod,
      },
    }),
  ];
}
