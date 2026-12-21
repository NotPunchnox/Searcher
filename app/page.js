"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import ResultCard from "@/components/ResultCard.js";
import Graph from "@/components/Graph.js";
import DetailsPanel from "@/components/DetailsPanel.js";
import SiteHeader from "@/components/SiteHeader.js";
import { CATEGORIES } from "@/lib/categories.js";
import { addHistory, diffAndSaveSnapshot, resultKey, fmtTime } from "@/lib/history.js";
import { exportJson, openReport } from "@/lib/report.js";

// Leaflet needs the browser: never render the map on the server.
const MapView = dynamic(() => import("@/components/MapView.js"), { ssr: false });

const OPTIONS = [
  {
    key: "deep",
    label: "deep search",
    desc: "Pivote sur les entités trouvées (email → domaine, profil → pseudo…) et relance des recherches en cascade pour étendre la toile.",
  },
  {
    key: "variants",
    label: "pseudos similaires",
    desc: "Génère des variantes du pseudo (notX, Xx, X_, the X…) et ne garde que celles qui existent réellement — mêmes personnes possibles.",
  },
  {
    key: "scan",
    label: "scan actif",
    danger: true,
    desc: "Scan de ports & services (nmap) sur l'IP ou le serveur du domaine. Uniquement sur des hôtes que vous êtes autorisé à tester.",
  },
];

const EXAMPLES_KEY = "searcher:examples";

const LEGEND = [
  { type: "account", label: "compte", color: "#a6e3a1" },
  { type: "host", label: "domaine / infra", color: "#f9e2af" },
  { type: "org", label: "entreprise", color: "#fab387" },
  { type: "breach", label: "fuite", color: "#f38ba8" },
  { type: "ref", label: "référence", color: "#cba6f7" },
  { type: "variant", label: "pseudo similaire", color: "#89b4fa" },
];

const EXAMPLES = [
  "octocat",
  "torvalds@linux.com",
  "vercel.com",
  "+33612345678",
  "scanme.nmap.org",
  "octocat, vercel.com",
];

const CAPABILITIES = [
  { icon: "[@]", title: "email", desc: "Holehe, Gravatar, fuites (HIBP + XposedOrNot), fournisseur (MX), GitHub." },
  { icon: "[~]", title: "username", desc: "Maigret (~300 sites), présence vérifiée (17) + Sherlock (10), pseudos similaires, GitHub, Reddit, HN." },
  { icon: "[//]", title: "domaine", desc: "DNS, RDAP/WHOIS, crt.sh, Shodan, Wayback, métadonnées du site." },
  { icon: "[#]", title: "téléphone", desc: "indicatif pays, type de ligne (FR) + pivots PhoneInfoga / Epieos." },
  { icon: "[::]", title: "ip / réseau", desc: "scan de ports & services nmap (actif, sur autorisation)." },
  { icon: "[»]", title: "nom / personne", desc: "INPI/RNE, décès INSEE (matchID), Wikidata, Wikipedia, ORCID, pseudos dérivés du nom ; affine avec code postal, ville, employeur." },
  { icon: "[≡]", title: "croisement", desc: "score 0–100 justifié : même avatar, profils liés, même nom affiché, ville/employeur correspondants ; carte des lieux." },
  { icon: "[◎]", title: "fichier / image", desc: "métadonnées EXIF/GPS, PDF, Office (dans le navigateur) + recherche inversée d'image." },
];

function SiteShot({ domain }) {
  const [state, setState] = useState("loading"); // loading | ok | error
  const target = `https://${domain}`;
  const src = `https://image.thum.io/get/width/1000/crop/700/noanimate/${target}`;
  return (
    <figure className="site-shot">
      <figcaption>
        <span className="site-shot-label">capture · {domain}</span>
        <a href={target} target="_blank" rel="noopener noreferrer">
          ouvrir ↗
        </a>
      </figcaption>
      {state === "error" ? (
        <div className="site-shot-fail">[x] capture indisponible</div>
      ) : (
        <div className={`site-shot-frame ${state}`}>
          {state === "loading" ? (
            <span className="site-shot-loading">rendu de la page…</span>
          ) : null}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={`Capture de ${domain}`}
            onLoad={() => setState("ok")}
            onError={() => setState("error")}
          />
        </div>
      )}
    </figure>
  );
}

// Shared list rendering, used both live (while streaming) and for final results.
function renderSeedSections(seedsArr, multi, onSearch, newKeys) {
  return seedsArr.map((s, i) => (
    <div className="seed-section" key={i}>
      {multi ? <h2 className="seed-title">{s.query}</h2> : null}
      {s.parts?.domain ? <SiteShot domain={s.parts.domain} /> : null}
      {s.variants?.length ? (
        <div className="group">
          <h2>pseudos similaires · même personne possible</h2>
          <div className="variant-list">
            {s.variants.map((v) => (
              <div className="variant-item" key={v.variant}>
                <button
                  type="button"
                  className="variant-name"
                  title="relancer une recherche sur ce pseudo"
                  onClick={() => onSearch(null, v.variant)}
                >
                  {v.variant} ↻
                </button>
                <span className="variant-on">
                  {v.platforms.map((p) => (
                    <a
                      key={p.label}
                      href={p.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="variant-plat"
                    >
                      {p.label}
                    </a>
                  ))}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {s.groups.map((g) => (
        <div className="group" key={g.name}>
          <h2>{g.name}</h2>
          {[...g.results]
            .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
            .map((item, j) => (
              <ResultCard key={j} item={item} isNew={!!newKeys?.has(resultKey(item))} />
            ))}
        </div>
      ))}
    </div>
  ));
}

function ProgressPanel({ progress, seeds }) {
  const total = progress?.total || 0;
  const done = progress?.done || 0;
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : null;
  const liveCount = seeds.reduce(
    (n, s) => n + s.groups.reduce((m, g) => m + g.results.length, 0),
    0
  );
  return (
    <div className="progress-panel">
      <div className="progress-top">
        <span className="progress-label">
          [*] recherche en cours… {liveCount} résultat(s) reçus
        </span>
        <span className="progress-count">
          {total > 0 ? `${done}/${total}` : "…"}
        </span>
      </div>
      <div className="progress-track">
        <div
          className={`progress-fill ${pct === null ? "indet" : ""}`}
          style={pct === null ? undefined : { width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

const CONF_LABEL = { high: "probable", medium: "possible", low: "faible" };

// Real names and emails found behind the searched handle, ranked by how many
// sources agree. Each value is a new search.
function IdentityPanel({ identity, onSearch }) {
  const names = identity?.names || [];
  const emails = identity?.emails || [];
  if (!names.length && !emails.length) return null;
  const row = (x, type) => (
    <li key={`${type}:${x.value}`} className={`identity-row conf-${x.confidence}`}>
      <button
        type="button"
        className="identity-value"
        onClick={() => onSearch(x.value)}
        title="cliquer pour rechercher"
      >
        {x.value}
      </button>
      <span className="identity-conf">{CONF_LABEL[x.confidence]}</span>
      {x.kind ? <span className="identity-kind">{x.kind}</span> : null}
      {x.matchesName ? (
        <span className="identity-kind">cohérent avec « {x.matchesName} »</span>
      ) : null}
      <span className="identity-src">
        {x.sources.length} source{x.sources.length > 1 ? "s" : ""} : {x.sources.join(", ")}
      </span>
    </li>
  );
  return (
    <div className="identity">
      <h2>identité probable derrière le pseudo</h2>
      {names.length ? (
        <>
          <h3>nom / prénom</h3>
          <ul>{names.map((x) => row(x, "name"))}</ul>
        </>
      ) : null}
      {emails.length ? (
        <>
          <h3>email</h3>
          <ul>{emails.map((x) => row(x, "email"))}</ul>
        </>
      ) : null}
      <p className="identity-note">
        Déduit des noms affichés sur les comptes trouvés, des commits publics et des clés PGP. Un
        même pseudo peut appartenir à plusieurs personnes : seules les valeurs recoupées par
        plusieurs sources sont fiables.
      </p>
    </div>
  );
}

export default function Home() {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [graph, setGraph] = useState(null);
  const [error, setError] = useState(null);
  const [deep, setDeep] = useState(false);
  const [variants, setVariants] = useState(true);
  const [scan, setScan] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [cats, setCats] = useState([]);
  const [view, setView] = useState("rank");
  const [city, setCity] = useState("");
  const [org, setOrg] = useState("");
  const [diff, setDiff] = useState(null); // changes since the previous identical search
  const [selected, setSelected] = useState(null);
  const [expandingId, setExpandingId] = useState(null);
  const [progress, setProgress] = useState(null); // {done,total} while streaming
  const [liveSeeds, setLiveSeeds] = useState([]); // results streamed in, live
  const [showExamples, setShowExamples] = useState(true);
  const [stopped, setStopped] = useState(false); // search interrupted by the user
  const abortRef = useRef(null);
  const currentSearchId = useRef(null);
  const didAutoRun = useRef(false);

  // On mount: examples preference + auto-run a ?q= query (e.g. from /history).
  useEffect(() => {
    try {
      if (localStorage.getItem(EXAMPLES_KEY) === "0") setShowExamples(false);
    } catch {
      /* ignore */
    }
    if (didAutoRun.current) return;
    const q = new URLSearchParams(window.location.search).get("q");
    if (q) {
      didAutoRun.current = true;
      setQuery(q);
      search(null, q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function dismissExamples() {
    setShowExamples(false);
    try {
      localStorage.setItem(EXAMPLES_KEY, "0");
    } catch {
      /* ignore */
    }
  }
  function restoreExamples() {
    setShowExamples(true);
    try {
      localStorage.setItem(EXAMPLES_KEY, "1");
    } catch {
      /* ignore */
    }
  }

  function toggleCat(id) {
    setCats((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  }

  async function runQuery(q) {
    const res = await fetch(`/api/search?${streamParams(q).toString()}`);
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "Erreur serveur");
    return json;
  }

  function streamParams(q) {
    const params = new URLSearchParams({ q });
    if (deep) params.set("deep", "1");
    if (!variants) params.set("vars", "0");
    if (scan) params.set("scan", "1");
    if (cats.length) params.set("cats", cats.join(","));
    if (city.trim()) params.set("city", city.trim());
    if (org.trim()) params.set("org", org.trim());
    return params;
  }

  async function search(e, override) {
    e?.preventDefault();
    const q = (override ?? query).trim();
    if (override) setQuery(override);
    if (!q || loading) return;
    currentSearchId.current = `s${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
    setLoading(true);
    setError(null);
    setData(null);
    setGraph(null);
    setSelected(null);
    setProgress(null);
    setLiveSeeds([]);
    setDiff(null);
    setStopped(false);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await fetch(`/api/search/stream?${streamParams(q).toString()}`, {
        signal: controller.signal,
      });
      if (!res.ok || !res.body) throw new Error("Erreur serveur");

      const reader = res.body.getReader();
      // Aborting the fetch does not always end a pending read: cancel it too.
      controller.signal.addEventListener("abort", () => reader.cancel().catch(() => {}));
      const decoder = new TextDecoder();
      let buf = "";

      const handle = (ev) => {
        switch (ev.type) {
          case "seeds":
            setLiveSeeds(
              ev.seeds.map((s) => ({
                query: s.query,
                kinds: s.kinds,
                parts: s.parts,
                groups: [],
                variants: [],
              }))
            );
            break;
          case "progress":
            setProgress({ done: ev.done, total: ev.total });
            break;
          case "group":
            setLiveSeeds((prev) =>
              prev.map((s, idx) =>
                idx === ev.seedIndex ? { ...s, groups: [...s.groups, ev.group] } : s
              )
            );
            break;
          case "variant":
            setLiveSeeds((prev) =>
              prev.map((s, idx) =>
                idx === ev.seedIndex
                  ? { ...s, variants: [...s.variants, ev.variant] }
                  : s
              )
            );
            break;
          case "done":
            setData(ev);
            setGraph(ev.graph);
            setDiff(
              diffAndSaveSnapshot(
                ev.query,
                ev.context,
                ev.seeds.flatMap((s) => s.groups.flatMap((g) => g.results))
              )
            );
            addHistory({
              id: currentSearchId.current,
              query: ev.query,
              ts: Date.now(),
              kinds: [...new Set(ev.seeds.flatMap((s) => s.kinds))],
              results: ev.seeds.reduce(
                (n, s) => n + s.groups.reduce((m, g) => m + g.results.length, 0),
                0
              ),
              nodes: ev.graph?.nodes.length || 0,
              variantCount: ev.variantCount || 0,
              parentId: null,
            });
            break;
          case "error":
            setError(ev.error);
            break;
          default:
            break;
        }
      };

      for (;;) {
        const { value, done } = await reader.read();
        if (done || controller.signal.aborted) break;
        buf += decoder.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (line) handle(JSON.parse(line));
        }
      }
      if (buf.trim() && !controller.signal.aborted) handle(JSON.parse(buf.trim()));
    } catch (err) {
      // A user stop is not an error: the partial results stay on screen.
      if (!controller.signal.aborted) setError(err.message);
    } finally {
      if (controller.signal.aborted) setStopped(true);
      if (abortRef.current === controller) abortRef.current = null;
      setLoading(false);
      setProgress(null);
    }
  }

  function stopSearch() {
    abortRef.current?.abort();
  }

  // Échap stops a running search.
  useEffect(() => {
    if (!loading) return;
    const onKey = (e) => e.key === "Escape" && stopSearch();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [loading]);

  // Leaving the page aborts the stream so the server stops working for nobody.
  useEffect(() => () => abortRef.current?.abort(), []);

  // AMPLIFY: run a new search on a node's value and merge it into the live graph,
  // collapsing the new seed into the clicked node and tying shared entities.
  async function expandNode(node) {
    if (!node || expandingId) return;
    setExpandingId(node.id);
    try {
      const json = await runQuery(node.label);
      const sub = json.graph;
      const roots = new Set(sub.nodes.filter((n) => n.root).map((n) => n.id));
      setGraph((prev) => {
        const nodes = [...prev.nodes];
        const edges = [...prev.edges];
        const ids = new Set(nodes.map((n) => n.id));
        const map = new Map();
        for (const n of sub.nodes) {
          if (roots.has(n.id)) {
            map.set(n.id, node.id); // seed collapses into the clicked node
            continue;
          }
          const twin = nodes.find(
            (e) => !e.root && e.type === n.type && e.label === n.label
          );
          if (twin) {
            map.set(n.id, twin.id); // tie to an entity already on the canvas
            continue;
          }
          const nid = `x:${node.id}:${n.id}`;
          map.set(n.id, nid);
          if (!ids.has(nid)) {
            nodes.push({ ...n, id: nid });
            ids.add(nid);
          }
        }
        for (const e of sub.edges) {
          const from = map.get(e.from) || e.from;
          const to = map.get(e.to) || e.to;
          if (from === to) continue;
          if (!edges.some((x) => x.from === from && x.to === to))
            edges.push({ from, to, label: e.label });
        }
        return { nodes, edges };
      });
      // Record the amplification, linked to the current root search.
      addHistory({
        id: `a${Date.now()}${Math.random().toString(36).slice(2, 6)}`,
        query: node.label,
        ts: Date.now(),
        kinds: [...new Set(json.seeds.flatMap((s) => s.kinds))],
        results: json.seeds.reduce(
          (n, s) => n + s.groups.reduce((m, g) => m + g.results.length, 0),
          0
        ),
        nodes: sub.nodes.length,
        variantCount: json.variantCount || 0,
        parentId: currentSearchId.current,
        amplified: true,
      });
    } catch {
      /* keep the current graph on failure */
    } finally {
      setExpandingId(null);
    }
  }

  const seeds = data?.seeds || [];
  const totalResults = seeds.reduce(
    (n, s) => n + s.groups.reduce((m, g) => m + g.results.length, 0),
    0
  );
  const sourceCount = seeds.reduce((n, s) => n + s.groups.length, 0);
  const newKeys = diff ? new Set(diff.added) : null;
  const mapPoints = (data?.places || []).map((p) => ({
    lat: p.lat,
    lon: p.lon,
    title: p.place,
    lines: [p.resolved, ...p.results.map((r) => `· ${r.title} (${r.source})`)],
  }));
  const showLanding = !data && !loading && !error && !stopped;
  const partialCount = liveSeeds.reduce(
    (n, s) => n + s.groups.reduce((m, g) => m + g.results.length, 0),
    0
  );

  return (
    <div className="wrap">
      <SiteHeader
        tagline={
          <>
            <span className="accent">//</span> moteur de recherche OSINT —
            sources <strong>publiques &amp; légales</strong>, résultats reliés en
            une seule toile<span className="blink">█</span>
          </>
        }
      />

      <form className="searchbar" onSubmit={search}>
        <span className="prompt">&gt;</span>
        <input
          autoFocus
          placeholder="email, username, domaine, téléphone, nom… (séparés par des virgules)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {loading ? (
          // Distinct keys: if React reused this node, it would turn into the
          // submit button mid-click and relaunch the search.
          <button
            key="stop"
            type="button"
            className="stop-btn"
            onClick={(e) => {
              e.preventDefault();
              stopSearch();
            }}
            title="Arrêter la recherche (Échap)"
          >
            <span className="spinner" /> stop
          </button>
        ) : (
          <button key="exec" type="submit">
            exec
          </button>
        )}
      </form>

      <div className="options">
        {OPTIONS.map((o) => {
          const states = { deep, variants, scan };
          const setters = {
            deep: setDeep,
            variants: setVariants,
            scan: setScan,
          };
          const on = states[o.key];
          const set = setters[o.key];
          return (
            <button
              type="button"
              key={o.key}
              className={`opt-card ${on ? "on" : ""} ${o.danger ? "danger" : ""}`}
              aria-pressed={on}
              onClick={() => set((v) => !v)}
            >
              <span className="opt-head">
                <span className={`opt-switch ${on ? "on" : ""}`} aria-hidden>
                  <span className="opt-knob" />
                </span>
                <span className="opt-label">
                  {o.label}
                  {o.danger ? " ⚠" : ""}
                </span>
              </span>
              <span className="opt-desc">{o.desc}</span>
            </button>
          );
        })}
      </div>

      <div className="controls">
        <div className="controls-left">
          <button
            type="button"
            className={`adv-btn ${advanced ? "active" : ""}`}
            onClick={() => setAdvanced((a) => !a)}
          >
            filtres {cats.length ? `(${cats.length})` : "· toutes sources"}
          </button>
          <Link href="/history" className="adv-btn">
            historique ↗
          </Link>
        </div>
        <div className="viewtabs">
          <button
            className={view === "rank" ? "active" : ""}
            onClick={() => setView("rank")}
            type="button"
          >
            synthèse
          </button>
          <button
            className={view === "graph" ? "active" : ""}
            onClick={() => setView("graph")}
            type="button"
          >
            graphe
          </button>
          <button
            className={view === "list" ? "active" : ""}
            onClick={() => setView("list")}
            type="button"
          >
            liste
          </button>
          <button
            className={view === "map" ? "active" : ""}
            onClick={() => setView("map")}
            type="button"
          >
            carte
          </button>
        </div>
      </div>

      {advanced ? (
        <div className="adv-panel">
          <div className="adv-row">
            <span className="adv-label">sources</span>
            <div className="adv-cats">
              {CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`catchip ${cats.includes(c.id) ? "on" : ""}`}
                  onClick={() => toggleCat(c.id)}
                >
                  {c.label}
                </button>
              ))}
              {cats.length ? (
                <button
                  type="button"
                  className="catchip reset"
                  onClick={() => setCats([])}
                >
                  toutes ✕
                </button>
              ) : null}
            </div>
          </div>
          <div className="adv-row">
            <span className="adv-label">contexte</span>
            <div className="adv-ctx">
              <input
                placeholder="ville (ex. Brest)"
                value={city}
                maxLength={80}
                onChange={(e) => setCity(e.target.value)}
              />
              <input
                placeholder="employeur / école"
                value={org}
                maxLength={80}
                onChange={(e) => setOrg(e.target.value)}
              />
            </div>
          </div>
          <p className="adv-hint">
            // le contexte départage les homonymes : les résultats qui le mentionnent
            montent, ceux localisés ailleurs descendent
          </p>
          <p className="adv-hint">
            {cats.length
              ? "// seules les catégories sélectionnées sont interrogées"
              : "// aucun filtre : toutes les sources sont interrogées"}
          </p>
        </div>
      ) : null}

      {scan ? (
        <p className="scan-warn">
          [!] scan actif (nmap) : envoie des paquets à la cible. À n&apos;utiliser
          que sur des hôtes que vous possédez ou êtes explicitement autorisé à
          tester. Le scan non autorisé peut être illégal.
        </p>
      ) : null}

      {showExamples ? (
        <div className="examples">
          <span className="examples-label">try:</span>
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              className="example"
              onClick={() => search(null, ex)}
            >
              {ex}
            </button>
          ))}
          <button
            type="button"
            className="examples-hide"
            title="masquer les exemples"
            onClick={dismissExamples}
          >
            ✕
          </button>
        </div>
      ) : (
        <button type="button" className="examples-show" onClick={restoreExamples}>
          [+] exemples
        </button>
      )}

      {loading ? (
        <ProgressPanel progress={progress} seeds={liveSeeds} />
      ) : null}

      {stopped && !loading ? (
        <div className="stopped-banner">
          <span>
            recherche interrompue —{" "}
            {partialCount === 0
              ? "aucun résultat reçu"
              : `${partialCount} résultat${partialCount > 1 ? "s" : ""} partiel${
                  partialCount > 1 ? "s" : ""
                } conservé${partialCount > 1 ? "s" : ""}`}
          </span>
          <button type="button" onClick={() => search(null, query)}>
            relancer
          </button>
        </div>
      ) : null}

      {(loading || stopped) && liveSeeds.length ? (
        <div className="live-results">
          {renderSeedSections(liveSeeds, liveSeeds.length > 1, search, null)}
        </div>
      ) : null}

      {showLanding ? (
        <div className="landing">
          <div className="caps">
            {CAPABILITIES.map((c) => (
              <div className="cap" key={c.title}>
                <div className="cap-icon">{c.icon}</div>
                <div>
                  <h3>{c.title}</h3>
                  <p>{c.desc}</p>
                </div>
              </div>
            ))}
          </div>
          <p className="landing-more">
            <Link href="/sources">→ voir les connecteurs</Link> ·{" "}
            <Link href="/about">→ cadre légal</Link>
          </p>
        </div>
      ) : null}

      {seeds.length ? (
        <div className="seedbar">
          {seeds.map((s, i) => (
            <span className="seedchip" key={i}>
              <strong>{s.query}</strong>
              {s.kinds.length ? (
                <span className="seedkinds">{s.kinds.join(" · ")}</span>
              ) : (
                <span className="seedkinds err">non reconnu</span>
              )}
            </span>
          ))}
        </div>
      ) : null}

      {error ? <p className="empty">{error}</p> : null}

      {data ? (
        <>
          <p className="meta">
            {totalResults} résultat(s) · {sourceCount} source(s) ·{" "}
            {graph?.nodes.length || 0} nœud(s)
            {data.variantCount ? ` · ${data.variantCount} pseudo(s) similaire(s)` : ""}
            {data.deep ? ` · ${data.pivotCount} pivot(s)` : ""} · {data.tookMs} ms
            <span className="export">
              <button type="button" onClick={() => openReport(data)}>
                rapport PDF
              </button>
              <button type="button" onClick={() => exportJson(data)}>
                JSON
              </button>
            </span>
          </p>

          {diff ? (
            <div className="diff-banner">
              depuis la recherche du {fmtTime(diff.previousTs)} :{" "}
              <strong>{diff.added.length}</strong> nouveau(x) ·{" "}
              <strong>{diff.removed.length}</strong> disparu(s)
              {diff.removed.length ? (
                <details>
                  <summary>voir les résultats disparus</summary>
                  <ul>
                    {diff.removed.map((r) => (
                      <li key={`${r.source}|${r.title}|${r.url}`}>
                        {r.title} <span className="muted-inline">({r.source})</span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </div>
          ) : null}

          <IdentityPanel identity={data.identity} onSearch={(v) => search(null, v)} />

          {data.identifiers?.length ? (
            <div className="leads">
              <h2>pistes extraites des profils</h2>
              <div className="lead-list">
                {data.identifiers.map((l) => (
                  <button
                    type="button"
                    key={`${l.type}:${l.value}`}
                    className="lead"
                    title={`vu sur ${l.from.join(", ")} — cliquer pour rechercher`}
                    onClick={() => search(null, l.value)}
                  >
                    <span className="lead-type">{l.type}</span> {l.value}
                    {l.platform ? <span className="lead-plat"> · {l.platform}</span> : null}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {view === "rank" ? (
            totalResults === 0 ? (
              <p className="empty">Aucun résultat sur les sources publiques.</p>
            ) : (
              <div className="ranking">
                {(data.ranking || []).map((item) => (
                  <ResultCard
                    key={item.id}
                    item={item}
                    showGroup
                    isNew={!!newKeys?.has(resultKey(item))}
                  />
                ))}
              </div>
            )
          ) : view === "map" ? (
            mapPoints.length ? (
              <MapView points={mapPoints} />
            ) : (
              <p className="empty">Aucun lieu exploitable dans les résultats.</p>
            )
          ) : view === "graph" ? (
            totalResults === 0 ? (
              <p className="empty">Aucun résultat sur les sources publiques.</p>
            ) : (
              <div className="graph-wrap">
                <Graph
                  graph={graph}
                  selectedId={selected?.id}
                  onSelect={setSelected}
                />
                <div className="legend">
                  {LEGEND.map((l) => (
                    <span key={l.type} className="legend-item">
                      <span
                        className="legend-dot"
                        style={{ background: l.color }}
                      />
                      {l.label}
                    </span>
                  ))}
                </div>
                <DetailsPanel
                  node={selected}
                  onClose={() => setSelected(null)}
                  onExpand={expandNode}
                  expanding={expandingId === selected?.id}
                />
              </div>
            )
          ) : totalResults === 0 ? (
            <p className="empty">Aucun résultat sur les sources publiques.</p>
          ) : (
            renderSeedSections(seeds, seeds.length > 1, search, newKeys)
          )}
        </>
      ) : null}

      {data?.pivots?.length ? (
        <div className="pivots">
          <h2>pivoter vers des outils externes</h2>
          {data.pivots.map((g) => (
            <div className="pivot-row" key={g.category}>
              <span className="pivot-cat">{g.category}</span>
              <div className="pivot-links">
                {g.tools.map((t) => (
                  <a
                    key={t.label}
                    href={t.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="pivot-link"
                    title={t.note || ""}
                  >
                    {t.label}
                    {t.note ? <span className="pivot-note">{t.note}</span> : null}
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <div className="footer">
        <strong>[about]</strong> Projet éducatif · sources publiques uniquement ·
        aucune donnée de fuite hébergée. <Link href="/about">en savoir plus →</Link>
      </div>
    </div>
  );
}
