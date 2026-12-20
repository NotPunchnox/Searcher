import { safeFetch, makeResult } from "../utils.js";

export const name = "RDAP / WHOIS";
export const kinds = ["domain"];

// RDAP is the modern, structured successor to WHOIS, served over HTTPS.
export async function run(parts) {
  if (!parts.domain) return [];

  const res = await safeFetch(`https://rdap.org/domain/${encodeURIComponent(parts.domain)}`);
  if (!res.ok) return [];

  const d = await res.json();
  const events = {};
  for (const e of d.events || []) events[e.eventAction] = e.eventDate;

  const registrar = (d.entities || []).find((e) =>
    (e.roles || []).includes("registrar")
  );
  const registrarName = registrar?.vcardArray?.[1]?.find?.(
    (f) => f[0] === "fn"
  )?.[3];

  return [
    makeResult({
      source: name,
      title: d.ldhName || parts.domain,
      subtitle: registrarName
        ? `Registrar : ${registrarName}`
        : "Informations d'enregistrement",
      confidence: "high",
      fields: {
        status: (d.status || []).join(", "),
        registered: events.registration,
        expires: events.expiration,
        lastChanged: events["last changed"],
        nameservers: (d.nameservers || [])
          .map((n) => n.ldhName)
          .join(", "),
      },
    }),
  ];
}
