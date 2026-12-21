"use client";

import { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import SiteHeader from "@/components/SiteHeader.js";
import { extractMetadata } from "@/lib/metadata.js";
import { reverseSearchLinks, REVERSE_UPLOAD_PAGES } from "@/lib/reverse-image.js";

const MapView = dynamic(() => import("@/components/MapView.js"), { ssr: false });

export default function FilePage() {
  const [over, setOver] = useState(false);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [file, setFile] = useState(null); // { name, isImage, preview, sourceUrl }
  const [meta, setMeta] = useState(null);

  useEffect(() => () => file?.preview?.startsWith("blob:") && URL.revokeObjectURL(file.preview), [file]);

  async function analyse(f, sourceUrl = null) {
    setBusy(true);
    setError(null);
    setMeta(null);
    try {
      const isImage = /^image\//.test(f.type) || /\.(jpe?g|png|heic|heif|tiff?|webp|gif)$/i.test(f.name);
      setFile({ name: f.name, isImage, preview: isImage ? URL.createObjectURL(f) : null, sourceUrl });
      setMeta(await extractMetadata(f));
    } catch (err) {
      setError(`Lecture impossible : ${err.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function fromUrl(e) {
    e.preventDefault();
    const u = url.trim();
    if (!u || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/file?url=${encodeURIComponent(u)}`);
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const name = decodeURIComponent(res.headers.get("X-File-Name") || "fichier");
      const type = res.headers.get("X-File-Type") || "";
      await analyse(new File([blob], name, { type }), u);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  function onDrop(e) {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) analyse(f);
  }

  return (
    <div className="wrap">
      <SiteHeader
        tagline={
          <>
            <span className="accent">//</span> métadonnées de fichiers &amp; recherche
            inversée d&apos;image — l&apos;analyse se fait <strong>dans ton navigateur</strong>
          </>
        }
      />

      <label
        className={`dropzone ${over ? "over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        <input type="file" onChange={(e) => e.target.files?.[0] && analyse(e.target.files[0])} />
        {busy ? "analyse en cours…" : "[+] dépose une photo, un PDF ou un document Office/LibreOffice — ou clique pour choisir"}
      </label>

      <form className="file-url" onSubmit={fromUrl}>
        <input
          placeholder="…ou l'URL publique d'une image / d'un fichier"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
        <button type="submit" disabled={busy}>
          analyser l&apos;URL
        </button>
      </form>

      {error ? <p className="empty">{error}</p> : null}

      {file ? (
        <div className="file-head">
          {file.preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="file-preview" src={file.preview} alt={file.name} />
          ) : null}
          {file.isImage ? (
            <div className="meta-section">
              <h2>recherche inversée d&apos;image</h2>
              {file.sourceUrl ? (
                <p className="reverse">
                  {reverseSearchLinks(file.sourceUrl).map((l) => (
                    <a key={l.label} href={l.url} target="_blank" rel="noopener noreferrer">
                      {l.label} ↗
                    </a>
                  ))}
                </p>
              ) : (
                <>
                  <p className="adv-hint">
                    // fichier local : dépose-le sur l&apos;un de ces moteurs pour voir où
                    l&apos;image apparaît en ligne
                  </p>
                  <p className="reverse">
                    {REVERSE_UPLOAD_PAGES.map((l) => (
                      <a key={l.label} href={l.url} target="_blank" rel="noopener noreferrer">
                        {l.label} ↗
                      </a>
                    ))}
                  </p>
                </>
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      {meta ? (
        <>
          {meta.alerts.map((a) => (
            <p className="meta-alert" key={a}>
              [!] {a}
            </p>
          ))}

          {meta.people.length ? (
            <div className="leads">
              <h2>personnes citées dans le fichier</h2>
              <div className="lead-list">
                {meta.people.map((p) => (
                  <Link key={p} className="lead" href={`/?q=${encodeURIComponent(p)}`}>
                    <span className="lead-type">rechercher</span> {p}
                  </Link>
                ))}
              </div>
            </div>
          ) : null}

          {meta.gps ? (
            <div className="meta-section">
              <h2>lieu de prise de vue</h2>
              <MapView
                height={340}
                points={[
                  {
                    lat: meta.gps.lat,
                    lon: meta.gps.lon,
                    title: file?.name || "photo",
                    lines: [`${meta.gps.lat.toFixed(6)}, ${meta.gps.lon.toFixed(6)}`],
                  },
                ]}
              />
              <p className="reverse">
                <a
                  href={`https://www.openstreetmap.org/?mlat=${meta.gps.lat}&mlon=${meta.gps.lon}#map=17/${meta.gps.lat}/${meta.gps.lon}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  OpenStreetMap ↗
                </a>
                <a
                  href={`https://www.google.com/maps?q=${meta.gps.lat},${meta.gps.lon}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Google Maps ↗
                </a>
              </p>
            </div>
          ) : null}

          {meta.sections.map((s) => (
            <div className="meta-section" key={s.title}>
              <h2>{s.title}</h2>
              <table className="meta-table">
                <tbody>
                  {s.rows.map(([k, v]) => (
                    <tr key={k}>
                      <th>{k}</th>
                      <td>{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}

          <details className="meta-raw">
            <summary>métadonnées brutes</summary>
            <pre>
              {JSON.stringify(
                meta.raw,
                (k, v) => (v instanceof Uint8Array || ArrayBuffer.isView(v) ? `[${v.length} octets]` : v),
                2
              )}
            </pre>
          </details>
        </>
      ) : null}

      <div className="footer">
        <strong>[about]</strong> Les fichiers déposés sont lus localement et ne sont jamais
        envoyés. Une URL est récupérée par le serveur uniquement pour la lire.
      </div>
    </div>
  );
}
