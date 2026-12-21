// External OSINT tools we can't call programmatically (GUIs, commercial or
// login-gated services). We surface them as "pivots": links that open the tool
// with the query pre-filled. Opening a link is always legal — no scraping, no
// ToS breach. Inspired by the osintfr.com/outils catalogue.
//
// Excluded on purpose: h8mail (queries leaked-breach dumps) and image/face
// tools (PimEyes, InVID, Forensically) which need an uploaded image, not text.

/**
 * @param {{ kinds: string[], parts: object }} classified
 * @returns {{category: string, tools: {label:string,url:string,note?:string}[]}[]}
 */
export function getPivots({ kinds, parts }) {
  const q = (s) => encodeURIComponent(s);
  const groups = [];

  if (kinds.includes("email")) {
    const e = parts.email;
    groups.push({
      category: "Email",
      tools: [
        { label: "Epieos", url: `https://epieos.com/?q=${q(e)}`, note: "reverse email" },
        { label: "Have I Been Pwned", url: `https://haveibeenpwned.com/`, note: "fuites (manuel)" },
      ],
    });
  }

  if (kinds.includes("phone")) {
    const p = parts.phone;
    groups.push({
      category: "Téléphone",
      tools: [
        { label: "Epieos (phone)", url: `https://epieos.com/?q=${q(p)}` },
        { label: "PhoneInfoga", url: `https://demo.phoneinfoga.crvx.fr/#/?number=${q(p)}`, note: "démo" },
        { label: "TrueCaller", url: `https://www.truecaller.com/search/fr/${q(parts.phoneDigits)}`, note: "login requis" },
      ],
    });
  }

  if (kinds.includes("domain")) {
    const d = parts.domain;
    groups.push({
      category: "Domaine / site",
      tools: [
        { label: "crt.sh", url: `https://crt.sh/?q=${q(d)}` },
        { label: "Shodan", url: `https://www.shodan.io/search?query=${q(d)}` },
        { label: "Onyphe", url: `https://search.onyphe.io/search?q=${q(d)}`, note: "compte requis" },
        { label: "VirusTotal", url: `https://www.virustotal.com/gui/domain/${q(d)}` },
        { label: "urlscan.io", url: `https://urlscan.io/search/#${q(d)}` },
        { label: "RapidDNS", url: `https://rapiddns.io/subdomain/${q(d)}` },
        { label: "Wayback Machine", url: `https://web.archive.org/web/*/${d}` },
      ],
    });
  }

  if (kinds.includes("username")) {
    const u = parts.username;
    groups.push({
      category: "Username",
      tools: [
        { label: "WhatsMyName", url: `https://whatsmyname.app/?q=${q(u)}` },
        { label: "Maigret (repo)", url: `https://github.com/soxoj/maigret`, note: "à exécuter" },
        // LinkedIn/Facebook block automated checks and show a uniform login
        // wall either way (same reliability problem as other gated platforms),
        // so we never assert presence — just a pre-filled link to check by hand.
        { label: "LinkedIn (profil)", url: `https://www.linkedin.com/in/${q(u)}`, note: "consultation manuelle" },
        // Google's index of public profiles, without touching linkedin.com.
        { label: "Google → LinkedIn", url: `https://www.google.com/search?q=${q(`site:linkedin.com/in "${u}"`)}`, note: "profils indexés" },
        { label: "Facebook (profil)", url: `https://www.facebook.com/${q(u)}`, note: "consultation manuelle" },
      ],
    });
  }

  if (kinds.includes("name")) {
    const n = parts.name;
    const pc = parts.postalCode;
    // When a postal code / city is known, scope the open-web searches with it.
    const scoped = pc ? `${n} ${pc}` : n;
    groups.push({
      category: "Personnes",
      tools: [
        { label: "Pappers (dirigeants)", url: `https://www.pappers.fr/recherche?q=${q(n)}`, note: "FR, gratuit" },
        { label: "Infogreffe", url: `https://www.infogreffe.fr/recherche-siret-entreprise/chercher-siret-entreprise.html?dirigeant=${q(n)}`, note: "FR" },
        { label: "Societe.com", url: `https://www.societe.com/cgi-bin/search?champs=${q(n)}`, note: "FR" },
        { label: "OCCRP Aleph", url: `https://aleph.occrp.org/search?q=${q(n)}` },
        { label: "Offshore Leaks", url: `https://offshoreleaks.icij.org/search?q=${q(n)}` },
        { label: "OpenCorporates", url: `https://opencorporates.com/companies?q=${q(n)}` },
        { label: "Google", url: `https://www.google.com/search?q=${q(`"${n}"${pc ? " " + pc : ""}`)}`, note: pc ? `scopé ${pc}` : "exact" },
      ],
    });
    // LinkedIn/Facebook concentrent souvent le plus d'infos (employeur, ville,
    // photo, relations) mais on ne scrape jamais leurs pages : simples liens
    // de recherche pré-remplis, à consulter manuellement, comme les autres
    // outils ci-dessus.
    groups.push({
      category: "Réseaux sociaux",
      tools: [
        { label: "LinkedIn (recherche)", url: `https://www.linkedin.com/search/results/people/?keywords=${q(n)}`, note: "login requis" },
        // Google's index of public profiles: no login, nothing scraped.
        { label: "Google → LinkedIn", url: `https://www.google.com/search?q=${q(`site:linkedin.com/in "${n}"${pc ? " " + pc : ""}`)}`, note: "profils indexés" },
        { label: "Google → LinkedIn (posts)", url: `https://www.google.com/search?q=${q(`site:linkedin.com/posts "${n}"`)}`, note: "publications" },
        { label: "Facebook (recherche)", url: `https://www.facebook.com/search/people/?q=${q(n)}`, note: "login requis" },
      ],
    });
    if (pc) {
      groups.push({
        category: `Localisation · ${pc}`,
        tools: [
          { label: "Annuaire pages blanches", url: `https://www.pagesjaunes.fr/pagesblanches/recherche?quoiqui=${q(n)}&ou=${q(pc)}`, note: "consultation manuelle" },
          { label: "data.gouv (code postal)", url: `https://www.data.gouv.fr/fr/search/?q=${q(pc)}` },
          { label: "Cadastre / adresse", url: `https://adresse.data.gouv.fr/base-adresse-nationale?q=${q(pc)}` },
        ],
      });
    }
  }

  return groups;
}
