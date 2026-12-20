import SiteHeader from "@/components/SiteHeader.js";
import { connectors } from "@/lib/connectors/index.js";
import { CATEGORIES, categoryOf } from "@/lib/categories.js";

export const metadata = { title: "Searcher — sources" };

const KIND_LABEL = {
  email: "email",
  username: "username",
  domain: "domaine",
  ip: "ip",
  phone: "téléphone",
  name: "nom",
};

export default function SourcesPage() {
  const byCat = {};
  for (const c of connectors) {
    const cat = categoryOf(c.name);
    (byCat[cat] = byCat[cat] || []).push(c);
  }

  return (
    <div className="wrap">
      <SiteHeader tagline={<><span className="accent">//</span> {connectors.length} connecteurs, uniquement des sources publiques &amp; légales</>} />

      <h1 className="page-title">## sources &amp; connecteurs</h1>

      <div className="stats">
        <div className="stat">
          <strong>{connectors.length}</strong>
          <span>connecteurs</span>
        </div>
        <div className="stat">
          <strong>0</strong>
          <span>donnée de fuite</span>
        </div>
        <div className="stat">
          <strong>100%</strong>
          <span>sources légales</span>
        </div>
        <div className="stat">
          <strong>6</strong>
          <span>types d&apos;entrée</span>
        </div>
      </div>

      {CATEGORIES.map((cat) => {
        const list = byCat[cat.id] || [];
        if (!list.length) return null;
        return (
          <div className="group" key={cat.id}>
            <h2>{cat.label}</h2>
            <div className="src-grid">
              {list.map((c) => (
                <div className="src-card" key={c.name}>
                  <span className="src-name">
                    {c.name}
                    {c.active ? <span className="src-active"> ⚠ actif</span> : null}
                  </span>
                  <span className="src-kinds">
                    {c.kinds.map((k) => KIND_LABEL[k] || k).join(" · ")}
                  </span>
                </div>
              ))}
            </div>
          </div>
        );
      })}

      <div className="footer">
        <strong>[note]</strong> Les connecteurs marqués « actif » (scan nmap)
        envoient des paquets à la cible : à n&apos;utiliser que sur des hôtes que
        vous êtes autorisé à tester.
      </div>
    </div>
  );
}
