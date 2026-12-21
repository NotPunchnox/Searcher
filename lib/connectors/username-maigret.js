import { execFile } from "node:child_process";
import { promisify } from "node:util";
import os from "node:os";
import { makeResult } from "../utils.js";
import { makeProfile } from "../profile.js";

const run_ = promisify(execFile);

export const name = "Maigret (comptes par username)";
export const kinds = ["username"];

// Wraps the `maigret` CLI (github.com/soxoj/maigret) — the maintained successor
// to Sherlock. Checks hundreds of sites and EXTRACTS profile data (ids, names,
// bios…). We keep only confirmed hits ([+]), never the uncertain ones ([?]),
// to stay false-positive free.
//
// REQUIRES a Node runtime with maigret installed (`pipx install maigret`). Does
// NOT run on Vercel serverless. Set MAIGRET_BIN / MAIGRET_TOP_SITES to tune.

const BIN = process.env.MAIGRET_BIN || "maigret";
// 300 sites can take well over a minute and spikes memory on small hosts
// (Render free, Fly shared-cpu-1x). Default to a lighter, still useful scope;
// bump MAIGRET_TOP_SITES if the host has the headroom.
const TOP = process.env.MAIGRET_TOP_SITES || "60";
// Sites known to produce unreliable [+] hits in maigret (near-always false
// positives) and/or that nobody actually uses — drop them to stay accurate.
const EXCLUDED_SITES = new Set(["velog"]);
// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;]*m/g;

export async function run(parts) {
  if (!parts.username) return [];

  let stdout = "";
  try {
    ({ stdout } = await run_(
      BIN,
      [
        parts.username,
        "--no-color",
        "--no-progressbar",
        "--top-sites",
        String(TOP),
        "--timeout",
        "5",
      ],
      { timeout: 35000, maxBuffer: 16 * 1024 * 1024, cwd: os.tmpdir() }
    ));
  } catch (err) {
    if (err.stdout) stdout = err.stdout;
    else return [];
  }

  // Maigret prefixes lines with \r (carriage return) to overwrite progress,
  // even with --no-progressbar; normalise them to real line breaks.
  const lines = String(stdout).replace(ANSI, "").replace(/\r/g, "\n").split("\n");
  const results = [];
  let current = null;

  const flush = () => {
    if (current) results.push(current);
    current = null;
  };

  for (const raw of lines) {
    const hit = raw.match(/^\[\+\]\s+(.+?):\s+(https?:\/\/\S+)/);
    if (hit) {
      flush();
      current = { site: hit[1], url: hit[2], fields: {} };
      continue;
    }
    // A new uncertain/other marker or a non-indented line ends the current block.
    if (/^\[[?x-]\]/.test(raw) || /^\[\+\]/.test(raw)) {
      flush();
      continue;
    }
    const field = raw.match(/^\s*[├└]─(\w+):\s*(.*)$/);
    if (field && current) current.fields[field[1]] = field[2];
  }
  flush();

  return results
    .filter((r) => !EXCLUDED_SITES.has(r.site.trim().toLowerCase()))
    .map((r) =>
    makeResult({
      source: name,
      title: r.site,
      subtitle:
        r.fields.fullname || r.fields.username
          ? [r.fields.fullname, r.fields.username && `@${r.fields.username}`]
              .filter(Boolean)
              .join(" · ")
          : "Compte confirmé",
      url: r.url,
      avatar: /^https?:\/\//.test(r.fields.image || "") ? r.fields.image : null,
      confidence: "high",
      account: { platform: r.site, handle: r.fields.username || parts.username },
      profile: makeProfile({
        displayName: r.fields.fullname,
        bio: r.fields.bio,
        location: r.fields.location || r.fields.country,
        website: r.fields.website || r.fields.links,
        avatar: r.fields.image,
      }),
      fields: r.fields,
    })
  );
}
