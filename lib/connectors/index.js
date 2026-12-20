import * as github from "./github.js";
import * as gravatar from "./gravatar.js";
import * as hibp from "./hibp.js";
import * as xposedornot from "./email-xposedornot.js";
import * as crtsh from "./crtsh.js";
import * as dns from "./dns.js";
import * as rdap from "./rdap.js";
import * as hackernews from "./hackernews.js";
import * as reddit from "./reddit.js";
import * as wikidata from "./wikidata.js";
import * as wikipedia from "./wikipedia.js";
import * as entreprisesFr from "./entreprises-fr.js";
import * as wayback from "./wayback.js";
import * as shodanInternetdb from "./shodan-internetdb.js";
import * as openlibrary from "./openlibrary.js";
import * as orcid from "./orcid.js";
import * as emailHolehe from "./email-holehe.js";
import * as usernameMaigret from "./username-maigret.js";
import * as usernamePresence from "./username-presence.js";
import * as networkNmap from "./network-nmap.js";
import * as siteMetadata from "./site-metadata.js";
import * as decesMatchid from "./deces-matchid.js";
import * as emailMx from "./email-mx.js";
import * as phoneParse from "./phone-parse.js";
import * as usernameSherlock from "./username-sherlock.js";
import { categoryOf } from "../categories.js";

export const connectors = [
  github,
  gravatar,
  hibp,
  xposedornot,
  crtsh,
  dns,
  rdap,
  hackernews,
  reddit,
  wikidata,
  wikipedia,
  entreprisesFr,
  wayback,
  shodanInternetdb,
  openlibrary,
  orcid,
  emailHolehe,
  usernameMaigret,
  usernamePresence,
  networkNmap,
  siteMetadata,
  decesMatchid,
  emailMx,
  phoneParse,
  usernameSherlock,
];

/**
 * Run every connector whose declared kinds intersect the query's kinds.
 * Connectors run in parallel; a failing one never breaks the others.
 * @param {{ kinds: string[], parts: object }} classified
 */
/** The connectors that would run for a classified query, after filtering. */
export function selectConnectors(
  { kinds },
  { categories, scan = false } = {}
) {
  const allow = categories && categories.length ? new Set(categories) : null;
  return connectors.filter(
    (c) =>
      c.kinds.some((k) => kinds.includes(k)) &&
      (!allow || allow.has(categoryOf(c.name))) &&
      // Active (intrusive) connectors run only when scanning is opted into.
      (!c.active || scan)
  );
}

/**
 * Run every connector whose declared kinds intersect the query's kinds.
 * Connectors run in parallel; a failing one never breaks the others.
 * `onConnector(group)` fires as EACH connector settles (for live streaming and
 * progress), including empty/error ones; the returned array keeps only the
 * meaningful groups.
 */
export async function runAll(classified, opts = {}) {
  const { parts } = classified;
  const { onConnector } = opts;
  const selected = selectConnectors(classified, opts);

  const groups = [];
  const finish = (g) => {
    if (g.results.length > 0 || g.name === "error") groups.push(g);
    if (onConnector) {
      try {
        onConnector(g);
      } catch {
        /* a failing listener must not break the search */
      }
    }
  };

  await Promise.all(
    selected.map((c) =>
      Promise.resolve()
        .then(() => c.run(parts))
        .then(
          (results) => finish({ name: c.name, results: results || [] }),
          (reason) => finish({ name: "error", results: [], error: String(reason) })
        )
    )
  );
  return groups;
}
