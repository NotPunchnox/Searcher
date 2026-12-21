import { faviconFor } from "@/lib/favicon.js";
import { ScoreBadge } from "@/components/ResultCard.js";

export default function DetailsPanel({ node, onClose, onExpand, expanding }) {
  if (!node) {
    return (
      <div className="details details-empty">
        <p>&gt; clique sur un nœud pour l&apos;inspecter</p>
        <p className="muted-inline">
          glisse les nœuds · molette = zoom · fond = déplacer
        </p>
      </div>
    );
  }

  const fields = Object.entries(node.fields || {}).filter(
    ([, v]) => v !== null && v !== undefined && v !== ""
  );

  return (
    <div className="details">
      <button className="details-close" onClick={onClose} aria-label="Fermer">
        ×
      </button>
      <span className={`node-type type-${node.type}`}>{node.type}</span>
      {(() => {
        const photo = node.avatar || null;
        const icon = photo || faviconFor(node.url);
        return icon ? (
          <img
            className={`details-avatar ${photo ? "" : "favicon"}`}
            src={icon}
            alt={node.label}
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        ) : null;
      })()}
      <h3>{node.label}</h3>
      {node.sublabel ? <p className="details-source">via {node.sublabel}</p> : null}
      {node.subtitle ? <p className="details-sub">{node.subtitle}</p> : null}
      {node.url ? (
        <p>
          <a href={node.url} target="_blank" rel="noopener noreferrer">
            Ouvrir le lien ↗
          </a>
        </p>
      ) : null}
      {fields.length > 0 ? (
        <div className="details-fields">
          {fields.map(([k, v]) => (
            <div key={k}>
              <span className="k">{k}</span>
              <span className="v">{String(v)}</span>
            </div>
          ))}
        </div>
      ) : null}
      {node.evidence?.length ? (
        <ul className="evidence">
          {node.evidence.map((e, i) => (
            <li key={i} className={e.startsWith("-") ? "neg" : ""}>
              {e}
            </li>
          ))}
        </ul>
      ) : null}
      <ScoreBadge score={node.score} />
      {node.confidence ? (
        <span className={`badge ${node.confidence}`}>{node.confidence}</span>
      ) : null}
      {onExpand && !node.root ? (
        <button
          className="expand-btn"
          onClick={() => onExpand(node)}
          disabled={expanding}
        >
          {expanding ? "enquête en cours…" : "▸ amplifier l'enquête"}
        </button>
      ) : null}
    </div>
  );
}
