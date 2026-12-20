import { safeFetch, makeResult } from "../utils.js";

export const name = "DNS";
export const kinds = ["domain"];

const TYPES = ["A", "AAAA", "MX", "NS", "TXT"];

// Uses Cloudflare's public DoH resolver — no local DNS dependency, works on Vercel.
export async function run(parts) {
  if (!parts.domain) return [];
  const fields = {};

  await Promise.all(
    TYPES.map(async (type) => {
      const res = await safeFetch(
        `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(
          parts.domain
        )}&type=${type}`,
        { headers: { Accept: "application/dns-json" } }
      );
      if (!res.ok) return;
      const data = await res.json();
      const answers = (data.Answer || [])
        .map((a) => a.data)
        .filter(Boolean);
      if (answers.length) fields[type] = answers.join(", ");
    })
  );

  if (Object.keys(fields).length === 0) return [];

  return [
    makeResult({
      source: name,
      title: `Enregistrements DNS de ${parts.domain}`,
      subtitle: "Résolution via Cloudflare DoH",
      confidence: "high",
      fields,
    }),
  ];
}
