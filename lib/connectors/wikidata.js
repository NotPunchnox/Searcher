import { safeFetch, makeResult } from "../utils.js";

export const name = "Wikidata";
export const kinds = ["name"];

export async function run(parts) {
  if (!parts.name) return [];

  const res = await safeFetch(
    `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
      parts.name
    )}&language=fr&format=json&limit=5&origin=*`
  );
  if (!res.ok) return [];
  const data = await res.json();

  return (data.search || []).map((e) =>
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
