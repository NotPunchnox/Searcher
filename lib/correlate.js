// Cross-source scoring. A lone hit from one source stays low; a hit that other
// independent sources corroborate (same picture, links between profiles, same
// display name, matching city or employer…) climbs. Every point awarded comes
// with a human-readable reason, so the ranking can be checked, not trusted.

import { matchesName, nameTokens, normalize } from "./utils.js";
import { extractIdentifiers } from "./profile.js";

const BASE = { high: 55, medium: 35, low: 15 };

/**
 * @typedef {{ id: string, seedIndex: number, group: string, result: any }} Item
 * @param {Item[]} items every result of the search, each with a unique id
 * @param {{ seeds: { parts: object }[], context?: { city?: string, org?: string },
 *           avatarPairs?: { a: string, b: string, distance: number }[] }} opts
 */
export function correlate(items, { seeds, context = {}, avatarPairs = [] }) {
  const byId = new Map(items.map((it) => [it.id, it]));
  const score = new Map(items.map((it) => [it.id, BASE[it.result.confidence] ?? 30]));
  const evidence = new Map(items.map((it) => [it.id, []]));
  const links = [];
  const give = (id, pts, why) => {
    score.set(id, score.get(id) + pts);
    evidence.get(id).push(pts > 0 ? `+${pts} ${why}` : `${pts} ${why}`);
  };
  const label = (it) =>
    it.result.account
      ? `${it.result.account.platform} (${it.result.account.handle})`
      : it.result.title || it.group;

  // 1. Display name equals the searched name.
  for (const it of items) {
    const want = seeds[it.seedIndex]?.parts?.name;
    const shown = it.result.profile?.displayName;
    // A single word ("chris") is a handle searched as a name too, not a full name.
    if (want && nameTokens(want).length >= 2 && shown && it.result.account && matchesName(want, shown)) {
      give(it.id, 20, `nom affiché « ${shown} » identique au nom recherché`);
    }
  }

  // 2. Same profile picture as another result.
  const avatarHits = new Map();
  for (const p of avatarPairs) {
    for (const [x, y] of [[p.a, p.b], [p.b, p.a]]) {
      if (!byId.has(x) || !byId.has(y)) continue;
      const n = avatarHits.get(x) || 0;
      avatarHits.set(x, n + 1);
      if (n < 2) give(x, n === 0 ? 20 : 5, `même photo de profil que ${label(byId.get(y))}`);
    }
    links.push({ from: p.a, to: p.b, label: "même avatar" });
  }

  // 3. Profiles that point at each other, or at the same website / email.
  const accountsByHandle = new Map();
  for (const it of items) {
    const h = it.result.account?.handle?.toLowerCase();
    if (!h) continue;
    if (!accountsByHandle.has(h)) accountsByHandle.set(h, []);
    accountsByHandle.get(h).push(it);
  }
  const identifiers = new Map(); // "type:value" → [{ it, lead }]
  for (const it of items) {
    for (const lead of extractIdentifiers(it.result.profile)) {
      const key = `${lead.type}:${lead.value.toLowerCase()}`;
      if (!identifiers.has(key)) identifiers.set(key, []);
      identifiers.get(key).push({ it, lead });
    }
  }
  const linked = new Set();
  for (const [key, refs] of identifiers) {
    const [type] = key.split(":");
    if (type === "username") {
      const targets = accountsByHandle.get(refs[0].lead.value.toLowerCase()) || [];
      for (const { it, lead } of refs) {
        for (const t of targets) {
          if (t.id === it.id || !platformsAgree(lead.platform, t.result.account.platform)) continue;
          const pair = [it.id, t.id].sort().join("|");
          if (linked.has(pair)) continue;
          linked.add(pair);
          give(it.id, 15, `le profil renvoie vers ${label(t)}`);
          give(t.id, 15, `lié depuis le profil ${label(it)}`);
          links.push({ from: it.id, to: t.id, label: "lien de profil" });
        }
      }
    } else {
      const owners = uniqueBy(refs, (r) => r.it.id);
      if (owners.length < 2) continue;
      const what = type === "email" ? "même email" : "même site web";
      for (const { it } of owners) {
        const others = owners.filter((o) => o.it.id !== it.id).map((o) => label(o.it));
        give(it.id, 10, `${what} (${refs[0].lead.value}) que ${others.slice(0, 2).join(", ")}`);
      }
      for (let i = 1; i < owners.length; i++) {
        links.push({ from: owners[0].it.id, to: owners[i].it.id, label: what });
      }
    }
  }

  // 4. Same display name on several platforms.
  const byShownName = new Map();
  for (const it of items) {
    const shown = it.result.profile?.displayName;
    if (!it.result.account || !shown || nameTokens(shown).length < 2) continue;
    const key = nameTokens(shown).sort().join(" ");
    if (!byShownName.has(key)) byShownName.set(key, []);
    byShownName.get(key).push(it);
  }
  for (const group of byShownName.values()) {
    const platforms = new Set(group.map((it) => it.result.account.platform));
    if (platforms.size < 2) continue;
    for (const it of group) {
      give(it.id, 10, `même nom affiché sur ${platforms.size} plateformes`);
    }
  }

  // 5. One handle confirmed on many platforms. The searched handle itself is
  // excluded: every presence hit shares it by construction, so it proves nothing.
  const searchedHandles = new Set(
    seeds.map((s) => s.parts?.username?.toLowerCase()).filter(Boolean)
  );
  for (const [handle, group] of accountsByHandle) {
    if (searchedHandles.has(handle)) continue;
    const n = new Set(group.map((it) => it.result.account.platform)).size;
    if (n < 3) continue;
    for (const it of group) give(it.id, Math.min(15, 3 * (n - 1)), `pseudo confirmé sur ${n} plateformes`);
  }

  // 6. Context the user supplied (city, employer / school).
  for (const it of items) {
    const text = haystack(it.result);
    for (const [kind, value] of [["ville", context.city], ["organisation", context.org]]) {
      if (!value) continue;
      if (matchesName(value, text)) give(it.id, 20, `${kind} « ${value} » mentionnée`);
    }
    const loc = it.result.profile?.location;
    if (context.city && loc && !matchesName(context.city, loc)) {
      give(it.id, -10, `localisation différente (« ${loc} »)`);
    }
  }

  for (const it of items) {
    it.result.score = Math.max(0, Math.min(100, score.get(it.id)));
    it.result.evidence = evidence.get(it.id);
  }

  const ranking = [...items]
    .sort((a, b) => b.result.score - a.result.score)
    .slice(0, 60)
    .map((it) => ({ ...it.result, id: it.id, group: it.group, seedIndex: it.seedIndex }));

  return { ranking, links, identifiers: collectLeads(identifiers, seeds) };
}

/** Identifiers found in profiles that the user has not already searched. */
function collectLeads(identifiers, seeds) {
  const searched = new Set(
    seeds.flatMap((s) =>
      [s.parts?.username, s.parts?.email, s.parts?.domain].filter(Boolean).map((v) => v.toLowerCase())
    )
  );
  const out = [];
  for (const refs of identifiers.values()) {
    const { lead } = refs[0];
    if (searched.has(lead.value.toLowerCase())) continue;
    out.push({
      type: lead.type,
      value: lead.value,
      platform: lead.platform || null,
      from: uniqueBy(refs, (r) => r.it.id).map((r) =>
        r.it.result.account
          ? `${r.it.result.account.platform} (${r.it.result.account.handle})`
          : r.it.result.title
      ),
    });
  }
  return out.slice(0, 40);
}

function platformsAgree(leadPlatform, accountPlatform) {
  if (!leadPlatform) return true;
  const a = normalize(leadPlatform);
  const b = normalize(accountPlatform);
  return a.includes(b) || b.includes(a) || a.split(/[\s/()]+/)[0] === b.split(/[\s/()]+/)[0];
}

function haystack(r) {
  const p = r.profile || {};
  return [
    r.title,
    r.subtitle,
    ...Object.values(r.fields || {}).map((v) => (v == null ? "" : String(v))),
    p.location,
    p.company,
    p.bio,
  ]
    .filter(Boolean)
    .join(" ");
}

function uniqueBy(arr, key) {
  const seen = new Set();
  return arr.filter((x) => {
    const k = key(x);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
