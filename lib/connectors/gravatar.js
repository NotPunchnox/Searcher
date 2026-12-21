import { createHash } from "crypto";
import { safeFetch, makeResult } from "../utils.js";
import { makeProfile } from "../profile.js";

export const name = "Gravatar";
export const kinds = ["email"];

export async function run(parts) {
  if (!parts.email) return [];
  const hash = createHash("sha256")
    .update(parts.email.trim().toLowerCase())
    .digest("hex");

  const res = await safeFetch(`https://api.gravatar.com/v3/profiles/${hash}`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) return [];

  const p = await res.json();
  return [
    makeResult({
      source: name,
      title: p.display_name || "Profil Gravatar",
      subtitle: p.job_title || p.description || "Profil public lié à cet email",
      url: p.profile_url,
      avatar: p.avatar_url,
      confidence: "high",
      profile: makeProfile({
        displayName: p.display_name,
        bio: p.description,
        location: p.location,
        company: p.company,
        avatar: p.avatar_url,
        // Gravatar "verified accounts" are links the owner proved control of.
        links: (p.verified_accounts || []).map((a) => a.url),
      }),
      fields: {
        location: p.location,
        pronouns: p.pronouns,
        verifiedAccounts: (p.verified_accounts || [])
          .map((a) => `${a.service_label}: ${a.url}`)
          .join(", "),
      },
    }),
  ];
}
