import { safeFetch, makeResult, matchesName, extraNameWords } from "../utils.js";

export const name = "Décès INSEE (matchID)";
export const kinds = ["name"];

// French deceased-persons registry (INSEE open data, via the matchID API).
// Fully public open data — useful to disambiguate a full name by birth/death
// place and dates, and refine with a postal code. Covers deceased people only.

const MAX = 8;

function fmtDate(d) {
  // YYYYMMDD → DD/MM/YYYY (zeros mean "unknown").
  if (!d || d.length !== 8) return d || null;
  const [y, m, day] = [d.slice(0, 4), d.slice(4, 6), d.slice(6, 8)];
  return `${day !== "00" ? day + "/" : ""}${m !== "00" ? m + "/" : ""}${y}`;
}

function placeOf(loc) {
  if (!loc) return null;
  const cp = Array.isArray(loc.codePostal) ? loc.codePostal[0] : loc.codePostal;
  return [loc.city, cp || loc.departmentCode].filter(Boolean).join(" ");
}

export async function run(parts) {
  if (!parts.name) return [];

  const params = new URLSearchParams({ q: parts.name, size: "20" });
  const res = await safeFetch(
    `https://deces.matchid.io/deces/api/v1/search?${params.toString()}`,
    { timeout: 12000 }
  );
  if (!res.ok) return [];

  const data = await res.json().catch(() => null);
  let persons = data?.response?.persons || [];
  if (persons.length === 0) return [];

  // Keep only plausible name matches, then prioritise the given postal code.
  persons = persons.filter((p) => {
    const full = `${(p.name?.first || []).join(" ")} ${p.name?.last || ""}`;
    return matchesName(parts.name, full);
  });
  const fullOf = (p) => `${(p.name?.first || []).join(" ")} ${p.name?.last || ""}`;
  persons.sort((a, b) => extraNameWords(parts.name, fullOf(a)) - extraNameWords(parts.name, fullOf(b)));

  if (parts.postalCode || parts.department) {
    const hitsPc = (p) => {
      const pools = [p.birth?.location, p.death?.location].filter(Boolean);
      return pools.some((l) => {
        const cps = Array.isArray(l.codePostal) ? l.codePostal : [l.codePostal];
        return (
          (parts.postalCode && cps.includes(parts.postalCode)) ||
          (parts.department && l.departmentCode === parts.department)
        );
      });
    };
    persons.sort((a, b) => Number(hitsPc(b)) - Number(hitsPc(a)));
    // If a postal code was given and anything matches it, drop the rest.
    if (persons.some(hitsPc)) persons = persons.filter(hitsPc);
  }

  return persons.slice(0, MAX).map((p) => {
    const first = (p.name?.first || []).join(" ");
    const last = p.name?.last || "";
    return makeResult({
      source: name,
      title: `${first} ${last}`.trim(),
      subtitle: [
        p.birth?.date ? `né·e ${fmtDate(p.birth.date)}` : null,
        p.death?.date ? `décédé·e ${fmtDate(p.death.date)}` : null,
      ]
        .filter(Boolean)
        .join(" · "),
      confidence: "medium",
      fields: {
        sexe: p.sex || null,
        naissance: p.birth?.date ? fmtDate(p.birth.date) : null,
        "lieu de naissance": placeOf(p.birth?.location),
        décès: p.death?.date ? fmtDate(p.death.date) : null,
        "lieu de décès": placeOf(p.death?.location),
        âge: p.death?.age != null ? String(p.death.age) : null,
      },
    });
  });
}
