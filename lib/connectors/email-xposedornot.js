import { safeFetch, makeResult } from "../utils.js";

export const name = "Fuites publiques (XposedOrNot)";
export const kinds = ["email"];

// Free, keyless breach-NOTIFICATION service (the HIBP model). It reports WHICH
// public breaches an address appears in and WHAT CATEGORIES of data were exposed
// — metadata only. It never returns leaked records, and this connector links to
// the breach's info page, never to any dump. If you want actual credentials:
// we don't do that, by design (recel de données / RGPD).

const MAX = 40;

export async function run(parts) {
  if (!parts.email) return [];

  const res = await safeFetch(
    `https://api.xposedornot.com/v1/breach-analytics?email=${encodeURIComponent(
      parts.email
    )}`,
    { timeout: 12000 }
  );
  if (!res.ok) return [];

  const data = await res.json().catch(() => null);
  const details = data?.ExposedBreaches?.breaches_details;

  if (!Array.isArray(details) || details.length === 0) {
    return [
      makeResult({
        source: name,
        title: "Aucune fuite publique connue",
        subtitle: "Cet email n'apparaît dans aucune brèche référencée.",
        confidence: "high",
      }),
    ];
  }

  // Most recent first; cap to keep the result set readable.
  const sorted = [...details].sort((a, b) =>
    String(b.xposed_date || "").localeCompare(String(a.xposed_date || ""))
  );

  return sorted.slice(0, MAX).map((b) => {
    const records = Number(b.xposed_records);
    return makeResult({
      source: name,
      title: b.breach,
      subtitle: [
        b.xposed_date ? `Fuite ${b.xposed_date}` : null,
        Number.isFinite(records) && records > 0
          ? `${records.toLocaleString("fr-FR")} enregistrements`
          : null,
      ]
        .filter(Boolean)
        .join(" · "),
      avatar: b.logo || null,
      // Breach INFO page — metadata only, not the dump.
      url: b.breach
        ? `https://xposedornot.com/xposed#${encodeURIComponent(b.breach)}`
        : null,
      confidence: b.verified === "Yes" ? "high" : "medium",
      fields: {
        "données exposées": b.xposed_data
          ? String(b.xposed_data).replace(/;/g, ", ")
          : null,
        domaine: b.domain || null,
        secteur: b.industry || null,
        vérifiée: b.verified === "Yes" ? "oui" : "non",
      },
    });
  });
}
