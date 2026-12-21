// Username → real name / email, from what the account holder published:
//   - the author line of their public commits on GitHub (git records the name
//     and email configured on the machine; GitHub serves it in every .patch),
//   - the user IDs of the public PGP keys attached to GitHub / GitLab accounts,
//   - the full name on their GitLab and Keybase profiles.
// Web pages and .patch files are used rather than the GitHub API, so this works
// without a token and does not eat the API's 60 requests/hour.
import { safeFetch, makeResult } from "../utils.js";
import { makeProfile } from "../profile.js";

export const name = "Identité (commits & clés)";
export const kinds = ["username"];

const HANDLE_RE = /^[a-z0-9](?:[a-z0-9-]{0,38})$/i;
const MAX_REPOS = 3;

/** Addresses that say nothing about the person. */
export function isPlaceholderEmail(email) {
  return /noreply|no-reply|users\.noreply\.github\.com|example\.(com|org|net)|localhost|\.local$|\(none\)/i.test(
    email
  );
}

/**
 * "From: Name <email>" of a git .patch, decoding RFC 2047 names (=?UTF-8?q?…?=).
 * With `sha`, the patch must start with that commit: the .patch of a merge
 * lists the merged commits, whose authors are other people.
 */
export function parsePatchAuthor(patch, sha) {
  const text = String(patch || "");
  if (sha && !text.startsWith(`From ${sha} `)) return null;
  const m = /^From: (.*?) <([^<>\s]+@[^<>\s]+)>$/m.exec(text);
  if (!m) return null;
  return { name: decodeMimeWords(m[1]).replace(/^"|"$/g, "").trim(), email: m[2].toLowerCase() };
}

function decodeMimeWords(s) {
  return s.replace(/=\?utf-8\?([qb])\?([^?]*)\?=/gi, (_, enc, text) => {
    if (enc.toLowerCase() === "b") return Buffer.from(text, "base64").toString("utf8");
    const bytes = text
      .replace(/_/g, " ")
      .replace(/=([0-9a-f]{2})/gi, (__, h) => String.fromCharCode(parseInt(h, 16)));
    return Buffer.from(bytes, "latin1").toString("utf8");
  });
}

/**
 * User IDs ("Name (comment) <email>") of an ASCII-armored OpenPGP key block,
 * read from its packets (tag 13).
 */
export function pgpUserIds(armored) {
  const text = String(armored || "");
  if (!text.includes("BEGIN PGP PUBLIC KEY BLOCK")) return [];
  const body = text
    .split(/\r?\n\r?\n/)
    .slice(1)
    .join("\n")
    .split(/\r?\n/)
    .filter((l) => /^[A-Za-z0-9+/=]+$/.test(l) && !l.startsWith("=")) // drop the CRC line
    .join("");
  const buf = Buffer.from(body, "base64");
  const ids = [];
  let i = 0;
  while (i < buf.length) {
    const b = buf[i++];
    if (!(b & 0x80)) break; // not a packet header: corrupt input
    let tag;
    let len;
    if (b & 0x40) {
      // New format.
      tag = b & 0x3f;
      const l1 = buf[i++];
      if (l1 < 192) len = l1;
      else if (l1 < 224) len = ((l1 - 192) << 8) + buf[i++] + 192;
      else if (l1 === 255) {
        len = buf.readUInt32BE(i);
        i += 4;
      } else break; // partial lengths never occur in key blocks
    } else {
      // Old format.
      tag = (b >> 2) & 0x0f;
      const lt = b & 3;
      if (lt === 0) len = buf[i++];
      else if (lt === 1) {
        len = buf.readUInt16BE(i);
        i += 2;
      } else if (lt === 2) {
        len = buf.readUInt32BE(i);
        i += 4;
      } else break;
    }
    if (len === undefined || i + len > buf.length) break;
    if (tag === 13) ids.push(buf.subarray(i, i + len).toString("utf8"));
    i += len;
  }
  return [...new Set(ids)];
}

/** "Jane Doe (work) <jane@x.org>" → { name, email } */
export function splitUserId(uid) {
  const m = /^(.*?)\s*(?:\(([^)]*)\))?\s*(?:<([^<>\s]+@[^<>\s]+)>)?$/.exec(uid.trim());
  if (!m) return null;
  return { name: (m[1] || "").trim() || null, email: m[3] ? m[3].toLowerCase() : null };
}

/** Names of the user's own (non-fork) repositories, most recently updated first. */
async function githubRepos(user) {
  const res = await safeFetch(
    `https://github.com/${user}?tab=repositories&type=source&sort=updated`,
    { timeout: 8000, headers: { Accept: "text/html" } }
  );
  if (!res.ok) return [];
  const html = await res.text();
  const re = new RegExp(`href="/${user}/([A-Za-z0-9._-]+)" itemprop="name codeRepository`, "gi");
  return [...new Set([...html.matchAll(re)].map((m) => m[1]))].slice(0, MAX_REPOS);
}

/** SHAs of commits in a repo authored by the account (GitHub's own attribution). */
async function githubCommitShas(user, repo) {
  const res = await safeFetch(
    `https://github.com/${user}/${repo}/commits/HEAD/?author=${encodeURIComponent(user)}`,
    { timeout: 8000, headers: { Accept: "text/html" } }
  );
  if (!res.ok) return [];
  const html = await res.text();
  const m =
    /<script type="application\/json" data-target="react-app\.embeddedData">([\s\S]*?)<\/script>/.exec(
      html
    );
  if (!m) return [];
  let data;
  try {
    data = JSON.parse(m[1]);
  } catch {
    return [];
  }
  const shas = [];
  const lower = user.toLowerCase();
  (function walk(o) {
    if (!o || typeof o !== "object" || shas.length >= 5) return;
    if (
      typeof o.oid === "string" &&
      Array.isArray(o.authors) &&
      // Sole author: co-authored commits name other people too.
      o.authors.length === 1 &&
      String(o.authors[0]?.login).toLowerCase() === lower &&
      !/^Merge /.test(o.shortMessage || "")
    ) {
      shas.push(o.oid);
    }
    for (const v of Object.values(o)) walk(v);
  })(data);
  return [...new Set(shas)];
}

async function githubCommitAuthors(user) {
  const found = new Map(); // email → { name, email, repos:Set }
  const repos = await githubRepos(user);
  await Promise.all(
    repos.map(async (repo) => {
      const shas = await githubCommitShas(user, repo);
      // Two commits per repo: enough to catch a second address, few requests.
      for (const sha of shas.slice(0, 2)) {
        const res = await safeFetch(`https://github.com/${user}/${repo}/commit/${sha}.patch`, {
          timeout: 8000,
        });
        if (!res.ok) continue;
        const a = parsePatchAuthor(await res.text(), sha);
        if (!a || isPlaceholderEmail(a.email)) continue;
        const cur = found.get(a.email) || { ...a, repos: new Set() };
        cur.repos.add(repo);
        found.set(a.email, cur);
      }
    })
  );
  return [...found.values()];
}

async function keyUserIds(url) {
  const res = await safeFetch(url, { timeout: 8000 });
  if (!res.ok) return [];
  return pgpUserIds(await res.text())
    .map(splitUserId)
    .filter((u) => u && (u.name || u.email) && !(u.email && isPlaceholderEmail(u.email)));
}

async function gitlabName(user) {
  const res = await safeFetch(
    `https://gitlab.com/api/v4/users?username=${encodeURIComponent(user)}`,
    { timeout: 8000 }
  );
  if (!res.ok) return null;
  const [u] = (await res.json().catch(() => [])) || [];
  return u?.name && u.name.toLowerCase() !== user.toLowerCase() ? u.name : null;
}

async function keybaseName(user) {
  const res = await safeFetch(
    `https://keybase.io/_/api/1.0/user/lookup.json?usernames=${encodeURIComponent(user)}&fields=profile`,
    { timeout: 8000 }
  );
  if (!res.ok) return null;
  const d = await res.json().catch(() => null);
  return d?.them?.[0]?.profile?.full_name || null;
}

function identityResult({ title, subtitle, url, displayName, email, origin, confidence }) {
  const fields = { origine: origin };
  if (displayName) fields.nom = displayName;
  if (email) fields.email = email;
  return makeResult({
    source: name,
    title,
    subtitle,
    url,
    fields,
    confidence,
    // Exposed as a profile so the email becomes a lead (and a deep-search pivot).
    profile: makeProfile({ displayName, links: email ? [`mailto:${email}`] : [] }),
  });
}

export async function run(parts) {
  const user = parts.username;
  if (!user || !HANDLE_RE.test(user)) return [];

  const settle = (p) => p.catch(() => null);
  const [commits, ghKeys, glKeys, glName, kbName] = await Promise.all([
    settle(githubCommitAuthors(user)),
    settle(keyUserIds(`https://github.com/${user}.gpg`)),
    settle(keyUserIds(`https://gitlab.com/${user}.gpg`)),
    settle(gitlabName(user)),
    settle(keybaseName(user)),
  ]);

  const results = [];
  for (const c of commits || []) {
    const repos = [...c.repos];
    results.push(
      identityResult({
        title: c.name && c.name !== user ? `${c.name} <${c.email}>` : c.email,
        subtitle: `auteur de commits publics de ${user} sur GitHub (${repos.join(", ")})`,
        url: `https://github.com/${user}/${repos[0]}/commits/HEAD/?author=${user}`,
        displayName: c.name && c.name !== user ? c.name : null,
        email: c.email,
        origin: "commits GitHub",
        // GitHub attributes the commit to the account; the address is the one
        // configured in git, so it is the person's own (or their employer's).
        confidence: "high",
      })
    );
  }
  for (const [keys, platform, url] of [
    [ghKeys, "GitHub", `https://github.com/${user}.gpg`],
    [glKeys, "GitLab", `https://gitlab.com/${user}.gpg`],
  ]) {
    for (const k of keys || []) {
      results.push(
        identityResult({
          title: [k.name, k.email && `<${k.email}>`].filter(Boolean).join(" "),
          subtitle: `identité de la clé PGP publique du compte ${platform}`,
          url,
          displayName: k.name,
          email: k.email,
          origin: `clé PGP ${platform}`,
          confidence: "high",
        })
      );
    }
  }
  if (glName) {
    results.push(
      identityResult({
        title: glName,
        subtitle: "nom complet du profil GitLab",
        url: `https://gitlab.com/${user}`,
        displayName: glName,
        origin: "profil GitLab",
        confidence: "medium",
      })
    );
  }
  if (kbName) {
    results.push(
      identityResult({
        title: kbName,
        subtitle: "nom complet du profil Keybase",
        url: `https://keybase.io/${user}`,
        displayName: kbName,
        origin: "profil Keybase",
        confidence: "medium",
      })
    );
  }
  return results;
}
