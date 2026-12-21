import { safeFetch, makeResult, matchesName, extraNameWords } from "../utils.js";

export const name = "OpenLibrary";
export const kinds = ["name"];

export async function run(parts) {
  if (!parts.name) return [];

  const res = await safeFetch(
    `https://openlibrary.org/search/authors.json?q=${encodeURIComponent(
      parts.name
    )}&limit=10`
  );
  if (!res.ok) return [];
  const data = await res.json().catch(() => null);
  const docs = data?.docs || [];

  return docs
    .filter((d) => d.name && matchesName(parts.name, d.name))
    .sort((a, b) => extraNameWords(parts.name, a.name) - extraNameWords(parts.name, b.name))
    .slice(0, 4)
    .map((d) =>
      makeResult({
        source: name,
        title: d.name,
        subtitle: d.top_work
          ? `Œuvre principale : ${d.top_work}`
          : "Auteur·rice référencé·e",
        url: d.key ? `https://openlibrary.org/authors/${d.key}` : null,
        confidence: "low",
        fields: {
          nombreOeuvres: d.work_count,
          dateNaissance: d.birth_date,
          dateDeces: d.death_date,
        },
      })
    );
}
