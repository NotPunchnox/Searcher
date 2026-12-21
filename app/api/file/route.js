import { lookup } from "node:dns/promises";
import net from "node:net";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Fetches a public file by URL so the browser can read its metadata (a page
// cannot read cross-origin bytes itself). Guarded against SSRF: only http(s),
// only public addresses — re-checked on every redirect hop — and a size cap.

const MAX_BYTES = 15 * 1024 * 1024;
const MAX_REDIRECTS = 3;

function isPrivate(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return isPrivate(v.slice(7));
  return v === "::" || v === "::1" || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith("ff");
}

async function assertPublic(url) {
  if (!/^https?:$/.test(url.protocol)) throw new Error("Seules les URL http(s) sont acceptées.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivate(a.address))) {
    throw new Error("Adresse interne ou privée refusée.");
  }
}

export async function GET(request) {
  const raw = new URL(request.url).searchParams.get("url") || "";
  let url;
  try {
    url = new URL(raw);
  } catch {
    return Response.json({ error: "URL invalide." }, { status: 400 });
  }

  try {
    let res;
    for (let hop = 0; ; hop++) {
      await assertPublic(url);
      res = await fetch(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(15000),
        headers: { "User-Agent": "Searcher-OSINT-Educational/0.1 (public-sources-only)" },
      });
      const loc = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && loc) {
        if (hop >= MAX_REDIRECTS) throw new Error("Trop de redirections.");
        url = new URL(loc, url);
        continue;
      }
      break;
    }
    if (!res.ok) return Response.json({ error: `HTTP ${res.status}` }, { status: 502 });
    if (Number(res.headers.get("content-length") || 0) > MAX_BYTES) {
      return Response.json({ error: "Fichier trop volumineux (15 Mo max)." }, { status: 413 });
    }

    const chunks = [];
    let size = 0;
    for await (const chunk of res.body) {
      size += chunk.length;
      if (size > MAX_BYTES) {
        return Response.json({ error: "Fichier trop volumineux (15 Mo max)." }, { status: 413 });
      }
      chunks.push(chunk);
    }
    const name = decodeURIComponent(url.pathname.split("/").pop() || "fichier").slice(0, 120);
    return new Response(Buffer.concat(chunks), {
      headers: {
        // Served as an opaque download, never rendered as a page from our origin.
        "Content-Type": "application/octet-stream",
        "Content-Disposition": "attachment",
        "X-Content-Type-Options": "nosniff",
        "X-File-Type": (res.headers.get("content-type") || "").slice(0, 100),
        "X-File-Name": encodeURIComponent(name),
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return Response.json({ error: String(err?.message || err) }, { status: 400 });
  }
}
