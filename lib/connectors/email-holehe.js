import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { makeResult } from "../utils.js";

const run_ = promisify(execFile);

export const name = "Holehe (comptes liés à l'email)";
export const kinds = ["email"];

// Wraps the `holehe` CLI (github.com/megadose/holehe). Detects, via each site's
// password-reset / signup flow, whether an account exists for the given email.
//
// REQUIRES a Node runtime with holehe installed (`pipx install holehe`). It does
// NOT run on Vercel serverless (Python + many outbound calls + long runtime).
// Set HOLEHE_BIN if the binary is not on PATH. If holehe is absent, this
// connector silently returns nothing so the rest of the search still works.

const BIN = process.env.HOLEHE_BIN || "holehe";
// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-9;]*m/g;

export async function run(parts) {
  if (!parts.email) return [];

  let stdout;
  try {
    ({ stdout } = await run_(BIN, ["--only-used", "--no-color", parts.email], {
      timeout: 60000,
      maxBuffer: 4 * 1024 * 1024,
    }));
  } catch (err) {
    // ENOENT = holehe not installed; anything else = runtime failure. Either way,
    // don't break the search — just contribute no results.
    if (err.stdout) stdout = err.stdout;
    else return [];
  }

  const sites = [];
  for (const raw of String(stdout).replace(ANSI, "").split("\n")) {
    const line = raw.trim();
    const m = line.match(/^\[\+\]\s+(\S+)/);
    // Real holehe entries are domains (contain a dot); this skips the legend
    // line "[+] Email used, [-] Email not used".
    if (m && m[1].includes(".")) sites.push(m[1]);
  }
  if (sites.length === 0) return [];

  return sites.map((site) =>
    makeResult({
      source: name,
      title: site,
      subtitle: "Compte existant pour cet email (confirmé via holehe)",
      url: /^https?:\/\//.test(site) ? site : `https://${site}`,
      confidence: "high",
    })
  );
}
