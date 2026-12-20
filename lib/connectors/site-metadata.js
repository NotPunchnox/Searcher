import { safeFetch, makeResult } from "../utils.js";

export const name = "Métadonnées du site";
export const kinds = ["domain"];

// Fetches a site's homepage and reads its public metadata (title, description,
// OpenGraph, generator) to INFER what kind of site it is — portfolio, blog,
// shop, docs… This is the "le pseudo est sur un site, et d'après les métadonnées
// c'est sans doute un portfolio" step. Only public HTML head tags are read.

function meta(html, re) {
  const m = html.match(re);
  return m ? m[1].trim().replace(/\s+/g, " ").slice(0, 300) : null;
}

function attr(html, prop) {
  // <meta property="og:type" content="...">  (prop/name, order-insensitive)
  const re = new RegExp(
    `<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']+)["']` +
      `|<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${prop}["']`,
    "i"
  );
  const m = html.match(re);
  return m ? (m[1] || m[2] || "").trim().slice(0, 300) : null;
}

// Heuristic site-type inference from the collected text + generator.
function inferType({ title, description, ogType, generator, keywords }) {
  const hay = [title, description, keywords, ogType]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  const gen = (generator || "").toLowerCase();
  const hit = (...words) => words.some((w) => hay.includes(w));

  if (hit("portfolio") || hit("my work", "mes projets", "freelance"))
    return { label: "portfolio", why: "mots-clés portfolio / travaux" };
  if (/shopify|woocommerce|prestashop|magento/.test(gen) || hit("add to cart", "panier", "boutique", "checkout"))
    return { label: "boutique en ligne", why: "signaux e-commerce" };
  if (/wordpress|ghost|hugo|jekyll/.test(gen) || ogType === "article" || hit("blog", "articles"))
    return { label: "blog / publication", why: "CMS de blog / articles" };
  if (hit("documentation", "docs", "api reference", "getting started"))
    return { label: "documentation", why: "contenu de documentation" };
  if (ogType === "profile" || hit("developer", "engineer", "designer", "développeur", "ingénieur", "about me", "à propos de moi"))
    return { label: "site personnel / profil", why: "page de profil personnel" };
  if (/wix|squarespace|webflow|carrd/.test(gen))
    return { label: "site vitrine", why: "constructeur de site vitrine" };
  if (hit("forum", "community", "discussion"))
    return { label: "forum / communauté", why: "signaux de forum" };
  return null;
}

export async function run(parts) {
  if (!parts.domain) return [];
  const url = `https://${parts.domain}`;

  let html = "";
  try {
    const res = await safeFetch(url, {
      timeout: 9000,
      redirect: "follow",
      headers: { Accept: "text/html,application/xhtml+xml" },
    });
    if (!res.ok) return [];
    const ct = res.headers.get("content-type") || "";
    if (!ct.includes("html")) return [];
    // Only the <head> matters; cap the body we read.
    const full = await res.text();
    html = full.slice(0, 200000);
  } catch {
    return [];
  }

  const data = {
    title: attr(html, "og:title") || meta(html, /<title[^>]*>([^<]+)<\/title>/i),
    description:
      attr(html, "og:description") || attr(html, "description"),
    siteName: attr(html, "og:site_name"),
    ogType: (attr(html, "og:type") || "").toLowerCase() || null,
    generator: attr(html, "generator"),
    keywords: attr(html, "keywords"),
    image: attr(html, "og:image"),
  };

  if (!data.title && !data.description && !data.generator) return [];

  const inferred = inferType(data);

  return [
    makeResult({
      source: name,
      title: data.siteName || data.title || parts.domain,
      subtitle: inferred
        ? `Type probable : ${inferred.label}`
        : data.description || "Métadonnées publiques du site",
      url,
      avatar: data.image || null,
      confidence: inferred ? "high" : "medium",
      fields: {
        ...(inferred ? { "type probable": `${inferred.label} (${inferred.why})` } : {}),
        titre: data.title || null,
        description: data.description || null,
        "généré par": data.generator || null,
        "og:type": data.ogType || null,
      },
    }),
  ];
}
