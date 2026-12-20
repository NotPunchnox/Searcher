import { safeFetch, makeResult, relevant } from "../utils.js";

export const name = "ORCID (chercheurs)";
export const kinds = ["name"];

export async function run(parts) {
  if (!parts.name) return [];

  const res = await safeFetch(
    `https://pub.orcid.org/v3.0/expanded-search/?q=${encodeURIComponent(
      parts.name
    )}&rows=4`,
    { headers: { Accept: "application/json" } }
  );
  if (!res.ok) return [];
  const data = await res.json().catch(() => null);
  const results = data?.["expanded-result"] || [];

  return results
    .filter((r) =>
      relevant(parts.name, `${r["given-names"] || ""} ${r["family-names"] || ""}`)
    )
    .map((r) => {
    const institutions = (r["institution-name"] || []).join(", ");
    return makeResult({
      source: name,
      title: [r["given-names"], r["family-names"]].filter(Boolean).join(" "),
      subtitle: institutions || "Chercheur·se avec identifiant ORCID",
      url: r["orcid-id"] ? `https://orcid.org/${r["orcid-id"]}` : null,
      confidence: "low",
      fields: {
        orcid: r["orcid-id"],
        institutions,
      },
    });
  });
}
