import { safeFetch, makeResult, matchesName } from "../utils.js";

export const name = "Wikidata";
export const kinds = ["name"];

export async function run(parts) {
  if (!parts.name) return [];

  const res = await safeFetch(
    `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
      parts.name
    )}&language=fr&format=json&limit=10&origin=*`
  );
  if (!res.ok) return [];
  const data = await res.json();

  return (data.search || [])
    .filter((e) => matchesName(parts.name, `${e.label || ""} ${e.match?.text || ""}`))
    .slice(0, 5)
    .map((e) =>
    makeResult({
      source: name,
      title: e.label,
      subtitle: e.description || "Entité Wikidata",
      url: `https://www.wikidata.org/wiki/${e.id}`,
      confidence: "low",
      fields: { id: e.id, match: e.match?.text },
    })
  );
}
