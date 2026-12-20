import SiteHeader from "@/components/SiteHeader.js";

export const metadata = { title: "Searcher — à propos" };

export default function AboutPage() {
  return (
    <div className="wrap">
      <SiteHeader tagline={<><span className="accent">//</span> projet éducatif — OSINT sur sources publiques</>} />

      <h1 className="page-title">## à propos</h1>

      <div className="prose">
        <p>
          <strong>Searcher</strong> est un outil OSINT éducatif. Il agrège des
          informations <strong>publiques</strong> sur un email, un pseudo, un
          domaine, une IP, un téléphone ou un nom, et relie les résultats dans
          une seule toile explorable.
        </p>

        <h2>Ce que fait Searcher</h2>
        <ul>
          <li>Interroge des API officielles et des données ouvertes.</li>
          <li>
            Vérifie l&apos;existence de comptes de façon déterministe (zéro faux
            positif revendiqué).
          </li>
          <li>
            Propose des <em>pivots</em> : des liens qui ouvrent des outils
            externes avec la requête pré-remplie (consultation manuelle).
          </li>
          <li>
            Signale dans quelles fuites publiques un email apparaît
            (métadonnées), sans jamais exposer le contenu.
          </li>
        </ul>

        <h2>Ce que Searcher ne fait pas</h2>
        <ul>
          <li>
            Aucune donnée issue de fuites n&apos;est hébergée, affichée ou liée
            vers son contenu (recel de données / RGPD).
          </li>
          <li>
            Aucun contournement d&apos;accès, aucun scraping d&apos;annuaire ou
            de réseau social fermé.
          </li>
          <li>
            Le scan réseau (nmap) est désactivé par défaut et ne doit viser que
            des hôtes que vous êtes autorisé à tester.
          </li>
        </ul>

        <h2>Usage responsable</h2>
        <p>
          À utiliser uniquement sur des cibles pour lesquelles vous avez une
          raison légitime, dans le respect du RGPD et des lois applicables. Vous
          êtes seul responsable de l&apos;usage que vous en faites.
        </p>

        <h2>Données locales</h2>
        <p>
          L&apos;historique des recherches est stocké dans le{" "}
          <code>localStorage</code> de votre navigateur, sur cet appareil
          uniquement. Rien n&apos;est envoyé à un serveur Searcher ; videz-le à
          tout moment depuis la page historique.
        </p>
      </div>
    </div>
  );
}
