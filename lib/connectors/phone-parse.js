import { makeResult } from "../utils.js";

export const name = "Analyse du numéro";
export const kinds = ["phone"];

// Fully offline, deterministic phone analysis: country from the calling code,
// plus French line-type heuristics. No external API, no lookup of the owner —
// just what the number's structure tells us.

// Longest-prefix country calling codes (a useful subset).
const CODES = [
  ["1", "Amérique du Nord (US/CA)"],
  ["33", "France"],
  ["32", "Belgique"],
  ["41", "Suisse"],
  ["49", "Allemagne"],
  ["44", "Royaume-Uni"],
  ["34", "Espagne"],
  ["39", "Italie"],
  ["351", "Portugal"],
  ["31", "Pays-Bas"],
  ["352", "Luxembourg"],
  ["212", "Maroc"],
  ["213", "Algérie"],
  ["216", "Tunisie"],
  ["221", "Sénégal"],
  ["225", "Côte d'Ivoire"],
  ["237", "Cameroun"],
  ["7", "Russie / Kazakhstan"],
  ["86", "Chine"],
  ["81", "Japon"],
  ["91", "Inde"],
  ["55", "Brésil"],
  ["52", "Mexique"],
  ["61", "Australie"],
  ["30", "Grèce"],
  ["48", "Pologne"],
  ["40", "Roumanie"],
  ["90", "Turquie"],
  ["971", "Émirats arabes unis"],
  ["972", "Israël"],
  ["20", "Égypte"],
  ["27", "Afrique du Sud"],
];

function countryOf(digits) {
  // Try the longest codes first.
  const sorted = [...CODES].sort((a, b) => b[0].length - a[0].length);
  for (const [code, label] of sorted) {
    if (digits.startsWith(code)) return { code, label, rest: digits.slice(code.length) };
  }
  return null;
}

// French national line-type from the leading digit (after the 0 / +33).
function frenchLineType(national) {
  const d = national.replace(/\D/g, "").replace(/^0/, "");
  const first = d[0];
  const map = {
    1: "fixe (Île-de-France)",
    2: "fixe (Nord-Ouest)",
    3: "fixe (Nord-Est)",
    4: "fixe (Sud-Est)",
    5: "fixe (Sud-Ouest)",
    6: "mobile",
    7: "mobile",
    8: "numéro spécial / surtaxé",
    9: "VoIP / non géographique",
  };
  return map[first] || null;
}

export async function run(parts) {
  const raw = parts.phone || "";
  const digits = parts.phoneDigits || raw.replace(/\D/g, "");
  if (!digits) return [];

  const intl = raw.startsWith("+");
  const country = intl ? countryOf(digits) : null;

  const fields = {
    "format E.164": intl ? `+${digits}` : `(national) ${digits}`,
    chiffres: String(digits.length),
  };

  let subtitle = "Analyse structurelle du numéro";
  let lineType = null;

  if (country) {
    fields.pays = `+${country.code} · ${country.label}`;
    if (country.code === "33") lineType = frenchLineType("0" + country.rest);
  } else if (!intl && (digits.length === 10 && digits.startsWith("0"))) {
    // Bare French national number.
    fields.pays = "France (présumé)";
    lineType = frenchLineType(digits);
  }
  if (lineType) {
    fields["type de ligne"] = lineType;
    subtitle = `Numéro ${lineType}`;
  }

  return [
    makeResult({
      source: name,
      title: intl ? `+${digits}` : digits,
      subtitle,
      confidence: country || lineType ? "high" : "low",
      fields,
    }),
  ];
}
