// File metadata extraction, run in the browser: the file never leaves the
// user's machine. Covers images (EXIF / GPS / XMP / IPTC), PDF (Info + XMP)
// and Office / OpenDocument files (docProps, meta.xml).

/**
 * @typedef {{ kind: string, sections: { title: string, rows: [string, string][] }[],
 *   gps: { lat: number, lon: number, alt?: number } | null, alerts: string[],
 *   people: string[], raw: object }} Extracted
 */

const fmt = (v) => {
  if (v == null || v === "") return null;
  if (v instanceof Date) return isNaN(v) ? null : v.toLocaleString("fr-FR");
  if (Array.isArray(v)) return v.map(fmt).filter(Boolean).join(", ");
  if (typeof v === "object") return null;
  return String(v).trim() || null;
};

function section(title, entries) {
  const rows = entries
    .map(([k, v]) => [k, fmt(v)])
    .filter(([, v]) => v);
  return rows.length ? { title, rows } : null;
}

function fileSection(file) {
  return section("Fichier", [
    ["nom", file.name],
    ["type", file.type || "inconnu"],
    ["taille", `${(file.size / 1024).toFixed(1)} Ko`],
    ["modifié (système de fichiers)", file.lastModified ? new Date(file.lastModified) : null],
  ]);
}

// ---------------------------------------------------------------- images ---
async function extractImage(buf) {
  const exifr = (await import("exifr")).default;
  const all =
    (await exifr
      .parse(buf, {
        tiff: true,
        exif: true,
        gps: true,
        xmp: true,
        iptc: true,
        icc: false,
        ifd1: false,
        interop: false,
        mergeOutput: true,
        translateValues: true,
        reviveValues: true,
      })
      .catch(() => null)) || {};
  const gpsRaw = await exifr.gps(buf).catch(() => null);
  const gps =
    gpsRaw && Number.isFinite(gpsRaw.latitude) && Number.isFinite(gpsRaw.longitude)
      ? { lat: gpsRaw.latitude, lon: gpsRaw.longitude, alt: all.GPSAltitude }
      : null;

  const people = [all.Artist, all.Copyright, all.creator, all.Byline, all.OwnerName, all.CameraOwnerName]
    .flat()
    .map(fmt)
    .filter(Boolean);

  const sections = [
    section("Prise de vue", [
      ["date de prise de vue", all.DateTimeOriginal || all.CreateDate],
      ["date de modification", all.ModifyDate],
      // Many cameras already repeat the brand in the model ("Canon EOS 5D").
      ["appareil", all.Model && all.Make && String(all.Model).startsWith(all.Make) ? all.Model : [all.Make, all.Model].filter(Boolean).join(" ")],
      ["objectif", all.LensModel || all.LensMake],
      ["n° de série appareil", all.BodySerialNumber || all.SerialNumber || all.InternalSerialNumber],
      ["n° de série objectif", all.LensSerialNumber],
      ["exposition", all.ExposureTime ? `1/${Math.round(1 / all.ExposureTime)} s` : null],
      ["ouverture", all.FNumber ? `f/${all.FNumber}` : null],
      ["ISO", all.ISO],
      ["focale", all.FocalLength ? `${all.FocalLength} mm` : null],
      ["flash", all.Flash],
      ["dimensions", all.ExifImageWidth ? `${all.ExifImageWidth} × ${all.ExifImageHeight}` : null],
      ["orientation", all.Orientation],
    ]),
    section("Localisation", [
      ["latitude", gps?.lat?.toFixed(6)],
      ["longitude", gps?.lon?.toFixed(6)],
      ["altitude", all.GPSAltitude != null ? `${Math.round(all.GPSAltitude)} m` : null],
      ["direction", all.GPSImgDirection != null ? `${Math.round(all.GPSImgDirection)}°` : null],
      ["horodatage GPS", all.GPSDateStamp],
      ["ville (IPTC)", all.City],
      ["pays (IPTC)", all.Country || all["Country-PrimaryLocationName"]],
    ]),
    section("Auteur & logiciel", [
      ["auteur", all.Artist || all.creator || all.Byline],
      ["copyright", all.Copyright || all.rights],
      ["propriétaire", all.OwnerName || all.CameraOwnerName],
      ["logiciel", all.Software || all.CreatorTool],
      ["description", all.ImageDescription || all.description || all.Caption],
      ["titre", all.title || all.ObjectName],
      ["mots-clés", all.Keywords || all.subject],
    ]),
  ].filter(Boolean);

  const alerts = [];
  if (gps) alerts.push("Coordonnées GPS présentes : la photo révèle où elle a été prise.");
  if (all.BodySerialNumber || all.SerialNumber)
    alerts.push("Numéro de série de l'appareil présent : il relie entre elles les photos prises avec le même appareil.");
  if (people.length) alerts.push("Nom d'auteur ou de propriétaire présent.");
  if (/photoshop|gimp|lightroom|snapseed|picsart|facetune/i.test(String(all.Software || all.CreatorTool || "")))
    alerts.push(`Image retouchée ou réexportée (${all.Software || all.CreatorTool}).`);

  return { kind: "image", sections, gps, alerts, people, raw: all };
}

// ------------------------------------------------------------------- pdf ---
function pdfString(s) {
  if (s.startsWith("<")) {
    const hex = s.slice(1, -1).replace(/\s+/g, "");
    const bytes = hex.match(/../g)?.map((h) => parseInt(h, 16)) || [];
    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      let out = "";
      for (let i = 2; i + 1 < bytes.length; i += 2) out += String.fromCharCode((bytes[i] << 8) | bytes[i + 1]);
      return out;
    }
    return String.fromCharCode(...bytes);
  }
  let t = s.slice(1, -1).replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (_, c) =>
    /^[0-7]+$/.test(c) ? String.fromCharCode(parseInt(c, 8)) : ({ n: "\n", r: "\r", t: "\t", b: "\b", f: "\f" })[c] ?? c
  );
  if (t.charCodeAt(0) === 0xfe && t.charCodeAt(1) === 0xff) {
    let out = "";
    for (let i = 2; i + 1 < t.length; i += 2) out += String.fromCharCode((t.charCodeAt(i) << 8) | t.charCodeAt(i + 1));
    t = out;
  }
  return t;
}

function pdfDate(s) {
  const m = String(s || "").match(/D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?/);
  if (!m) return s || null;
  const [, y, mo = "01", d = "01", h = "00", mi = "00", se = "00"] = m;
  return new Date(`${y}-${mo}-${d}T${h}:${mi}:${se}`);
}

function xmpTag(xmp, tag) {
  const m =
    xmp.match(new RegExp(`<${tag}[^>]*>\\s*(?:<rdf:(?:Seq|Bag|Alt)>\\s*)?(?:<rdf:li[^>]*>)?([^<]+)`, "i")) ||
    xmp.match(new RegExp(`${tag}="([^"]+)"`, "i"));
  return m ? m[1].trim() : null;
}

function extractPdf(buf) {
  const text = new TextDecoder("latin1").decode(buf);
  const info = {};
  const re = /\/(Title|Author|Subject|Keywords|Creator|Producer|CreationDate|ModDate)\s*(\((?:\\.|[^\\)])*\)|<[0-9a-fA-F\s]*>)/g;
  for (const m of text.matchAll(re)) if (!info[m[1]]) info[m[1]] = pdfString(m[2]);
  const xmp = (text.match(/<x:xmpmeta[\s\S]*?<\/x:xmpmeta>/) || [""])[0];
  const pages = (text.match(/\/Type\s*\/Page[^s]/g) || []).length;

  const author = info.Author || xmpTag(xmp, "dc:creator");
  const sections = [
    section("Document", [
      ["titre", info.Title || xmpTag(xmp, "dc:title")],
      ["auteur", author],
      ["sujet", info.Subject],
      ["mots-clés", info.Keywords],
      ["pages (estimation)", pages || null],
      ["version PDF", (text.match(/^%PDF-(\d\.\d)/) || [])[1]],
    ]),
    section("Production", [
      ["créé avec", info.Creator || xmpTag(xmp, "xmp:CreatorTool")],
      ["producteur", info.Producer || xmpTag(xmp, "pdf:Producer")],
      ["créé le", pdfDate(info.CreationDate) || xmpTag(xmp, "xmp:CreateDate")],
      ["modifié le", pdfDate(info.ModDate) || xmpTag(xmp, "xmp:ModifyDate")],
      ["identifiant document", xmpTag(xmp, "xmpMM:DocumentID")],
    ]),
  ].filter(Boolean);
  const alerts = [];
  if (author) alerts.push("Nom d'auteur présent dans le PDF.");
  if (info.CreationDate && info.ModDate && info.CreationDate !== info.ModDate)
    alerts.push("Le document a été modifié après sa création.");
  return {
    kind: "pdf",
    sections,
    gps: null,
    alerts,
    people: [author].filter(Boolean),
    raw: { info, xmp: xmp ? `${xmp.slice(0, 4000)}` : null },
  };
}

// ---------------------------------------------------------- office / odf ---
async function inflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Read a few named entries out of a zip archive (central directory walk). */
async function readZipEntries(buf, wanted) {
  const v = new DataView(buf);
  const u8 = new Uint8Array(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return {};
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out = {};
  const dec = new TextDecoder();
  for (let n = 0; n < count && p + 46 <= buf.byteLength; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true);
    const csize = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (!wanted.includes(name)) continue;
    const lName = v.getUint16(local + 26, true);
    const lExtra = v.getUint16(local + 28, true);
    const start = local + 30 + lName + lExtra;
    const data = u8.slice(start, start + csize);
    try {
      const raw = method === 8 ? await inflateRaw(data) : method === 0 ? data : null;
      if (raw) out[name] = dec.decode(raw);
    } catch {
      /* corrupt entry: skip */
    }
  }
  return out;
}

function xmlValues(xml, tags) {
  if (!xml) return {};
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const out = {};
  for (const tag of tags) {
    const el = doc.getElementsByTagName(tag)[0];
    if (el?.textContent?.trim()) out[tag] = el.textContent.trim();
  }
  return out;
}

async function extractOffice(buf) {
  const files = await readZipEntries(buf, ["docProps/core.xml", "docProps/app.xml", "meta.xml"]);
  const core = xmlValues(files["docProps/core.xml"], [
    "dc:title", "dc:subject", "dc:creator", "cp:keywords", "dc:description",
    "cp:lastModifiedBy", "cp:revision", "dcterms:created", "dcterms:modified", "cp:lastPrinted",
  ]);
  const app = xmlValues(files["docProps/app.xml"], [
    "Application", "AppVersion", "Company", "Manager", "TotalTime", "Pages", "Words", "Template",
  ]);
  const odf = xmlValues(files["meta.xml"], [
    "meta:initial-creator", "dc:creator", "meta:creation-date", "dc:date", "meta:generator",
    "dc:title", "meta:editing-cycles", "meta:editing-duration",
  ]);
  const date = (s) => (s ? new Date(s) : null);
  const author = core["dc:creator"] || odf["meta:initial-creator"];
  const lastEditor = core["cp:lastModifiedBy"] || odf["dc:creator"];
  const sections = [
    section("Document", [
      ["titre", core["dc:title"] || odf["dc:title"]],
      ["sujet", core["dc:subject"]],
      ["mots-clés", core["cp:keywords"]],
      ["description", core["dc:description"]],
      ["pages", app.Pages],
      ["mots", app.Words],
      ["modèle", app.Template],
    ]),
    section("Personnes & organisation", [
      ["auteur", author],
      ["dernière modification par", lastEditor],
      ["société", app.Company],
      ["responsable", app.Manager],
    ]),
    section("Historique", [
      ["créé le", date(core["dcterms:created"] || odf["meta:creation-date"])],
      ["modifié le", date(core["dcterms:modified"] || odf["dc:date"])],
      ["imprimé le", date(core["cp:lastPrinted"])],
      ["révisions", core["cp:revision"] || odf["meta:editing-cycles"]],
      ["temps d'édition", app.TotalTime ? `${app.TotalTime} min` : odf["meta:editing-duration"]],
      ["logiciel", [app.Application, app.AppVersion].filter(Boolean).join(" ") || odf["meta:generator"]],
    ]),
  ].filter(Boolean);
  const alerts = [];
  if (author || lastEditor) alerts.push("Noms des auteurs présents dans le document.");
  if (app.Company) alerts.push(`Nom de société présent (${app.Company}).`);
  return {
    kind: "office",
    sections,
    gps: null,
    alerts,
    people: [author, lastEditor].filter(Boolean),
    raw: { core, app, odf },
  };
}

// ------------------------------------------------------------- dispatch ---
function sniff(u8) {
  if (u8[0] === 0x25 && u8[1] === 0x50 && u8[2] === 0x44 && u8[3] === 0x46) return "pdf";
  if (u8[0] === 0x50 && u8[1] === 0x4b && u8[2] === 0x03 && u8[3] === 0x04) return "zip";
  return "other";
}

/**
 * @param {File} file
 * @returns {Promise<Extracted>}
 */
export async function extractMetadata(file) {
  const buf = await file.arrayBuffer();
  const u8 = new Uint8Array(buf.slice(0, 8));
  const kind = sniff(u8);
  let result;
  if (kind === "pdf") result = extractPdf(buf);
  else if (kind === "zip") result = await extractOffice(buf);
  else result = await extractImage(buf);
  const fs = fileSection(file);
  result.sections = [fs, ...result.sections].filter(Boolean);
  result.people = [...new Set(result.people)];
  if (result.sections.length === 1 && !result.gps) {
    result.alerts.push("Aucune métadonnée trouvée (souvent supprimées par les réseaux sociaux à l'envoi).");
  }
  return result;
}
