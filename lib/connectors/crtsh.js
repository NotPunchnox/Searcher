import { safeFetch, makeResult } from "../utils.js";

export const name = "Certificate Transparency";
export const kinds = ["domain"];

// Public CT logs via crt.sh. Reveals subdomains that ever had a TLS cert.
export async function run(parts) {
  if (!parts.domain) return [];

  const res = await safeFetch(
    `https://crt.sh/?q=${encodeURIComponent("%." + parts.domain)}&output=json`,
    { timeout: 12000 }
  );
  if (!res.ok) return [];

  let rows;
  try {
    rows = await res.json();
  } catch {
    return [];
  }

  const subdomains = new Set();
  for (const r of rows || []) {
    for (const n of String(r.name_value || "").split("\n")) {
      const clean = n.trim().toLowerCase().replace(/^\*\./, "");
      if (clean.endsWith(parts.domain)) subdomains.add(clean);
    }
  }

  const list = [...subdomains].sort().slice(0, 100);
  if (list.length === 0) return [];

  return [
    makeResult({
      source: name,
      title: `${list.length} sous-domaine(s) trouvé(s)`,
      subtitle: `Certificats TLS émis pour *.${parts.domain}`,
      confidence: "high",
      fields: { subdomains: list.join(", ") },
    }),
  ];
}
