// Single source of truth mapping a connector/source name to a category.
// Used both to colour graph nodes and to filter which sources run.

export const CATEGORIES = [
  { id: "account", label: "Comptes & profils" },
  { id: "host", label: "Domaine & infra" },
  { id: "org", label: "Entreprises" },
  { id: "breach", label: "Fuites" },
  { id: "ref", label: "Références" },
];

export function categoryOf(sourceName) {
  const s = (sourceName || "").toLowerCase();
  if (
    s.includes("holehe") ||
    s.includes("maigret") ||
    s.includes("présence") ||
    s.includes("gravatar") ||
    s.includes("github") ||
    s.includes("hacker") ||
    s.includes("reddit") ||
    s.includes("sherlock") ||
    s.includes("pseudos dérivés") ||
    s.includes("identité") ||
    s.includes("linkedin") ||
    s.includes("adulte")
  )
    return "account";
  if (
    s.includes("dns") ||
    s.includes("rdap") ||
    s.includes("certificate") ||
    s.includes("shodan") ||
    s.includes("wayback") ||
    s.includes("nmap") ||
    s.includes("scan réseau") ||
    s.includes("métadonnées du site") ||
    s.includes("fournisseur email")
  )
    return "host";
  if (s.includes("inpi") || s.includes("entreprise")) return "org";
  if (s.includes("pwned") || s.includes("fuite") || s.includes("xposed"))
    return "breach";
  return "ref";
}
