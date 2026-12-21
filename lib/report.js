// Export of a finished search: raw JSON, or a standalone printable report
// (the browser's "print → save as PDF" turns it into a PDF). Every item keeps
// its source and collection time so the report can be audited later.

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const safeHref = (u) => (/^https?:\/\//i.test(u || "") ? esc(u) : "");

function download(name, mime, text) {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function fileBase(data) {
  const q = String(data.query || "recherche").replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 40);
  return `searcher-${q}-${(data.generatedAt || new Date().toISOString()).slice(0, 10)}`;
}

export function exportJson(data) {
  download(`${fileBase(data)}.json`, "application/json", JSON.stringify(data, null, 2));
}

function fieldsHtml(fields) {
  const rows = Object.entries(fields || {}).filter(([, v]) => v !== null && v !== undefined && v !== "");
  if (!rows.length) return "";
  return `<table class="f">${rows
    .map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`)
    .join("")}</table>`;
}

function itemHtml(r) {
  const link = safeHref(r.url);
  return `<div class="item">
  <div class="head"><span class="score">${r.score ?? "–"}</span>
  <strong>${link ? `<a href="${link}">${esc(r.title)}</a>` : esc(r.title)}</strong>
  <span class="conf">${esc(r.confidence)}</span></div>
  <div class="meta">source : ${esc(r.group || r.source)} · collecté le ${esc(
    r.fetchedAt ? new Date(r.fetchedAt).toLocaleString("fr-FR") : "?"
  )}${link ? ` · <span class="url">${link}</span>` : ""}</div>
  ${r.subtitle ? `<p>${esc(r.subtitle)}</p>` : ""}
  ${fieldsHtml(r.fields)}
  ${r.evidence?.length ? `<ul class="ev">${r.evidence.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>` : ""}
</div>`;
}

function identityHtml(identity) {
  const rows = [
    ...(identity?.names || []).map((x) => ["nom", x]),
    ...(identity?.emails || []).map((x) => ["email", x]),
  ];
  if (!rows.length) return "";
  return `<h2>Identité probable derrière le pseudo</h2><ul class="leads">${rows
    .map(
      ([t, x]) =>
        `<li><strong>${esc(t)}</strong> ${esc(x.value)} — ${esc(x.confidence)}${x.kind ? `, ${esc(x.kind)}` : ""} — ${esc(x.sources.join(", "))}</li>`
    )
    .join("")}</ul>`;
}

export function reportHtml(data) {
  const ranking = data.ranking || [];
  const ctx = [data.context?.city && `ville : ${data.context.city}`, data.context?.org && `organisation : ${data.context.org}`]
    .filter(Boolean)
    .join(" · ");
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">
<title>Rapport OSINT — ${esc(data.query)}</title>
<style>
body{font:14px/1.5 system-ui,sans-serif;max-width:900px;margin:2rem auto;padding:0 1rem;color:#111}
h1{font-size:1.4rem;margin:0 0 .25rem}h2{font-size:1.1rem;margin-top:2rem;border-bottom:1px solid #ccc}
.sub{color:#555;margin:0}.item{border:1px solid #ddd;border-radius:6px;padding:.6rem .8rem;margin:.6rem 0;break-inside:avoid}
.head{display:flex;gap:.6rem;align-items:baseline}.score{font-weight:700;min-width:2.2rem;text-align:center;background:#eef;border-radius:4px}
.conf{margin-left:auto;color:#666;font-size:.85em}.meta{color:#666;font-size:.85em}.url{word-break:break-all}
table.f{border-collapse:collapse;font-size:.9em;margin:.3rem 0}table.f th{text-align:left;color:#555;padding-right:.8rem;font-weight:500;vertical-align:top}
ul.ev{margin:.3rem 0;padding-left:1.2rem;color:#264;font-size:.9em}ul.leads li{margin:.15rem 0}
.note{color:#666;font-size:.85em;margin-top:2rem}@media print{a{color:#111}}
</style></head><body>
<h1>Rapport OSINT — ${esc(data.query)}</h1>
<p class="sub">généré le ${esc(new Date(data.generatedAt || Date.now()).toLocaleString("fr-FR"))} · ${ranking.length} résultat(s) classés${ctx ? ` · ${esc(ctx)}` : ""}</p>
<p class="sub">Sources publiques uniquement. Le score (0–100) résume les recoupements entre sources ; chaque point est justifié sous le résultat.</p>
${identityHtml(data.identity)}
${(data.identifiers || []).length ? `<h2>Pistes extraites des profils</h2><ul class="leads">${data.identifiers
    .map((l) => `<li><strong>${esc(l.type)}</strong> ${esc(l.value)}${l.platform ? ` (${esc(l.platform)})` : ""} — vu sur ${esc(l.from.join(", "))}</li>`)
    .join("")}</ul>` : ""}
${(data.places || []).length ? `<h2>Lieux mentionnés</h2><ul>${data.places
    .map((p) => `<li>${esc(p.place)} → ${esc(p.resolved)} (${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}) — ${esc(p.results.map((r) => r.title).join(", "))}</li>`)
    .join("")}</ul>` : ""}
<h2>Résultats classés</h2>
${ranking.map(itemHtml).join("\n")}
<p class="note">Rapport produit par Searcher, projet éducatif. Vérifiez chaque élément avant toute utilisation : un homonyme reste possible.</p>
<script>window.addEventListener("load",()=>setTimeout(()=>window.print(),300))</script>
</body></html>`;
}

/** Open the printable report in a new tab (print → "Enregistrer en PDF"). */
export function openReport(data) {
  const url = URL.createObjectURL(new Blob([reportHtml(data)], { type: "text/html" }));
  window.open(url, "_blank", "noopener");
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
