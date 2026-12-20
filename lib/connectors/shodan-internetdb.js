import { safeFetch, makeResult } from "../utils.js";

export const name = "Shodan InternetDB";
export const kinds = ["domain"];

// Free, keyless Shodan endpoint. Resolves the domain to an IP (via Cloudflare
// DoH) then returns known open ports, hostnames, CPEs and CVEs for that host.
async function resolveA(domain) {
  const res = await safeFetch(
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=A`,
    { headers: { Accept: "application/dns-json" } }
  );
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  const a = (data?.Answer || []).find((r) => r.type === 1);
  return a?.data || null;
}

export async function run(parts) {
  if (!parts.domain) return [];
  const ip = await resolveA(parts.domain);
  if (!ip) return [];

  const res = await safeFetch(`https://internetdb.shodan.io/${ip}`);
  if (res.status !== 200) return [];
  const d = await res.json().catch(() => null);
  if (!d || (!d.ports?.length && !d.vulns?.length && !d.hostnames?.length)) {
    return [];
  }

  return [
    makeResult({
      source: name,
      title: `${parts.domain} → ${ip}`,
      subtitle: `${d.ports?.length || 0} port(s) ouvert(s) · ${
        d.vulns?.length || 0
      } CVE connue(s)`,
      url: `https://www.shodan.io/host/${ip}`,
      confidence: "high",
      fields: {
        ports: (d.ports || []).join(", "),
        hostnames: (d.hostnames || []).join(", "),
        vulns: (d.vulns || []).join(", "),
        technologies: (d.cpes || []).join(", "),
      },
    }),
  ];
}
