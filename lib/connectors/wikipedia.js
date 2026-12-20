import { safeFetch, makeResult } from "../utils.js";

export const name = "Wikipedia";
export const kinds = ["name"];

export async function run(parts) {
  if (!parts.name) return [];

  const res = await safeFetch(
    `https://fr.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      parts.name
    )}&srlimit=4&format=json&origin=*`
  );
  if (!res.ok) return [];
  const data = await res.json().catch(() => null);
  const hits = data?.query?.search || [];

  return hits.map((h) =>
    makeResult({
      source: name,
      title: h.title,
      subtitle: (h.snippet || "").replace(/<[^>]+>/g, "").slice(0, 160),
      url: `https://fr.wikipedia.org/wiki/${encodeURIComponent(
        h.title.replace(/ /g, "_")
      )}`,
      confidence: "low",
      fields: { wordcount: h.wordcount },
    })
  );
}
