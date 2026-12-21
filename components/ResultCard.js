import { faviconFor } from "@/lib/favicon.js";
import { reverseSearchLinks } from "@/lib/reverse-image.js";

export function ScoreBadge({ score }) {
  if (typeof score !== "number") return null;
  const level = score >= 70 ? "high" : score >= 40 ? "medium" : "low";
  return (
    <span className={`score score-${level}`} title="score de croisement (0–100)">
      {score}
    </span>
  );
}

export default function ResultCard({ item, isNew = false, showGroup = false }) {
  const fields = Object.entries(item.fields || {}).filter(
    ([, v]) => v !== null && v !== undefined && v !== ""
  );

  const photo = item.avatar || null;
  const icon = photo || faviconFor(item.url);

  return (
    <div className={`card ${isNew ? "card-new" : ""}`}>
      {icon ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={`avatar ${photo ? "" : "favicon"}`}
          src={icon}
          alt=""
          onError={(e) => {
            e.currentTarget.style.visibility = "hidden";
          }}
        />
      ) : null}
      <div className="body">
        <p className="title">
          {item.url ? (
            <a href={item.url} target="_blank" rel="noopener noreferrer">
              {item.title}
            </a>
          ) : (
            item.title
          )}
          {isNew ? <span className="new-tag">nouveau</span> : null}
        </p>
        {showGroup && item.group ? <p className="card-source">via {item.group}</p> : null}
        {item.subtitle ? <p className="subtitle">{item.subtitle}</p> : null}
        {fields.length > 0 ? (
          <div className="fields">
            {fields.map(([k, v]) => (
              <div className="row" key={k} style={{ display: "contents" }}>
                <span className="k">{k}</span>
                <span className="v">{String(v)}</span>
              </div>
            ))}
          </div>
        ) : null}
        {item.evidence?.length ? (
          <ul className="evidence">
            {item.evidence.map((e, i) => (
              <li key={i} className={e.startsWith("-") ? "neg" : ""}>
                {e}
              </li>
            ))}
          </ul>
        ) : null}
        {photo && /^https?:\/\//.test(photo) ? (
          <p className="reverse">
            <span className="k">photo ↺</span>
            {reverseSearchLinks(photo).map((l) => (
              <a key={l.label} href={l.url} target="_blank" rel="noopener noreferrer">
                {l.label}
              </a>
            ))}
          </p>
        ) : null}
        {item.fetchedAt ? (
          <p className="fetched">
            collecté le {new Date(item.fetchedAt).toLocaleString("fr-FR")}
          </p>
        ) : null}
      </div>
      <div className="card-badges">
        <ScoreBadge score={item.score} />
        <span className={`badge ${item.confidence}`}>{item.confidence}</span>
      </div>
    </div>
  );
}
