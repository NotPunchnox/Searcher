import { safeFetch, makeResult } from "../utils.js";

export const name = "HaveIBeenPwned";
export const kinds = ["email"];

// Only runs when an API key is configured. HIBP tells you WHETHER an address
// appears in a known breach — it never returns leaked data itself.
export async function run(parts) {
  if (!parts.email || !process.env.HIBP_API_KEY) return [];

  const res = await safeFetch(
    `https://haveibeenpwned.com/api/v3/breachedaccount/${encodeURIComponent(
      parts.email
    )}?truncateResponse=false`,
    { headers: { "hibp-api-key": process.env.HIBP_API_KEY } }
  );

  if (res.status === 404) {
    return [
      makeResult({
        source: name,
        title: "Aucune fuite connue",
        subtitle: "Cet email n'apparaît dans aucune brèche référencée.",
        confidence: "high",
      }),
    ];
  }
  if (!res.ok) return [];

  const breaches = await res.json();
  return (breaches || []).map((b) =>
    makeResult({
      source: name,
      title: b.Title,
      subtitle: `Fuite le ${b.BreachDate} · ${b.PwnCount?.toLocaleString?.() || "?"} comptes`,
      url: `https://haveibeenpwned.com/PwnedWebsites#${b.Name}`,
      confidence: "high",
      fields: {
        dataClasses: (b.DataClasses || []).join(", "),
        domain: b.Domain,
      },
    })
  );
}
