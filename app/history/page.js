"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import SiteHeader from "@/components/SiteHeader.js";
import { loadHistory, clearHistory, fmtTime } from "@/lib/history.js";

export default function HistoryPage() {
  const router = useRouter();
  const [history, setHistory] = useState([]);

  useEffect(() => {
    setHistory(loadHistory());
  }, []);

  function rerun(q) {
    router.push(`/?q=${encodeURIComponent(q)}`);
  }
  function onClear() {
    setHistory(clearHistory());
  }
  function exportJson() {
    const blob = new Blob([JSON.stringify(history, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `searcher-historique-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const roots = history.filter((h) => !h.parentId);
  const childrenOf = (id) => history.filter((h) => h.parentId === id);

  return (
    <div className="wrap">
      <SiteHeader tagline={<><span className="accent">//</span> historique des recherches — stocké localement sur cet appareil</>} />

      <div className="page-head">
        <h1 className="page-title">## historique</h1>
        {history.length ? (
          <div className="history-actions">
            <button type="button" className="history-clear" onClick={exportJson}>
              exporter JSON
            </button>
            <button type="button" className="history-clear" onClick={onClear}>
              vider
            </button>
          </div>
        ) : null}
      </div>

      {history.length === 0 ? (
        <p className="history-empty">
          [-] aucune recherche enregistrée pour l&apos;instant. Chaque recherche
          et chaque amplification est sauvegardée ici automatiquement
          (localStorage, sur cet appareil uniquement).
        </p>
      ) : (
        <ul className="history-list">
          {roots.map((h) => {
            const kids = childrenOf(h.id);
            return (
              <li key={h.id} className="history-item">
                <button
                  type="button"
                  className="history-entry"
                  onClick={() => rerun(h.query)}
                >
                  <span className="history-q">{h.query}</span>
                  <span className="history-meta">
                    {h.kinds?.join(" · ") || "?"} · {h.results} résultat(s) ·{" "}
                    {h.nodes} nœud(s)
                    {h.variantCount ? ` · ${h.variantCount} pseudo(s)` : ""} ·{" "}
                    {fmtTime(h.ts)}
                  </span>
                </button>
                {kids.length ? (
                  <ul className="history-kids">
                    {kids.map((k) => (
                      <li key={k.id}>
                        <button
                          type="button"
                          className="history-entry amp"
                          onClick={() => rerun(k.query)}
                        >
                          <span className="history-q">↳ {k.query}</span>
                          <span className="history-meta">
                            amplification · {k.results} résultat(s) ·{" "}
                            {fmtTime(k.ts)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
