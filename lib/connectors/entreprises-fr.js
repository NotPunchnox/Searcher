import { safeFetch, makeResult, matchesName } from "../utils.js";

export const name = "INPI / RNE (entreprises FR)";
export const kinds = ["name"];

// Official French open-data API (DINUM), fed by INPI RNE + INSEE SIRENE.
// Legal, free, no key. Returns companies and their registered officers
// (dirigeants) — the lawful equivalent of what people try to scrape elsewhere.
export async function run(parts) {
  if (!parts.name) return [];

  const res = await safeFetch(
    `https://recherche-entreprises.api.gouv.fr/search?q=${encodeURIComponent(
      parts.name
    )}&per_page=25&page=1`,
    { timeout: 10000 }
  );
  if (!res.ok) return [];

  const data = await res.json().catch(() => null);
  if (!data?.results?.length) return [];

  // Each officer is checked on their own, so a first name from one and a
  // surname from another can't combine into a false match.
  const isOfficer = (c) =>
    (c.dirigeants || []).some((d) =>
      matchesName(parts.name, `${d.prenoms || ""} ${d.nom || ""} ${d.denomination || ""}`)
    );
  const inCompanyName = (c) =>
    matchesName(parts.name, `${c.nom_complet || ""} ${c.nom_raison_sociale || ""}`);

  return data.results
    .filter((c) => isOfficer(c) || inCompanyName(c))
    .sort((a, b) => Number(isOfficer(b)) - Number(isOfficer(a)))
    .slice(0, 8)
    .map((c) => {
    const siege = c.siege || {};
    const dirigeants = (c.dirigeants || [])
      .map((d) =>
        d.nom
          ? `${d.prenoms || ""} ${d.nom} (${d.qualite || "dirigeant"})`.trim()
          : d.denomination
          ? `${d.denomination} (${d.qualite || "personne morale"})`
          : null
      )
      .filter(Boolean);

    return makeResult({
      source: name,
      title: c.nom_complet || c.nom_raison_sociale || "Entreprise",
      subtitle: [
        c.siren ? `SIREN ${c.siren}` : null,
        siege.libelle_commune
          ? `${siege.code_postal || ""} ${siege.libelle_commune}`.trim()
          : null,
        c.activite_principale ? `NAF ${c.activite_principale}` : null,
      ]
        .filter(Boolean)
        .join(" · "),
      url: c.siren
        ? `https://annuaire-entreprises.data.gouv.fr/entreprise/${c.siren}`
        : null,
      confidence: "high",
      fields: {
        dirigeants: dirigeants.join(" ; "),
        siège: siege.libelle_commune
          ? `${siege.code_postal || ""} ${siege.libelle_commune}`.trim()
          : null,
        formeJuridique: c.nature_juridique,
        dateCreation: c.date_creation,
        effectif: c.tranche_effectif_salarie,
        etatAdministratif: c.etat_administratif,
      },
    });
  });
}
