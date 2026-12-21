// Offline unit tests: `npm test`. No network access.
import { test } from "node:test";
import assert from "node:assert/strict";
import { matchesName, extraNameWords, classifyQuery } from "../lib/utils.js";
import { deriveHandles } from "../lib/connectors/name-handles.js";
import { leadFromUrl, extractIdentifiers, makeProfile } from "../lib/profile.js";
import { dHashFromPixels, hamming } from "../lib/avatars.js";
import { correlate } from "../lib/correlate.js";
import { placesOf } from "../lib/geo.js";

test("matchesName requires every word, any order, accent-insensitive", () => {
  assert.ok(matchesName("Jean Dupont", "DUPONT Jean Marcel"));
  assert.ok(matchesName("Hélène Lefèvre", "helene LEFEVRE"));
  assert.ok(!matchesName("Jean Dupont", "Jean Dupond"));
  assert.ok(!matchesName("Jean Dupont", "Jeanne Dupont"));
  assert.ok(!matchesName("Victor Hugo", "Chad Lail"));
});

test("extraNameWords ranks the exact name first", () => {
  assert.equal(extraNameWords("Victor Hugo", "Victor Hugo"), 0);
  assert.equal(extraNameWords("Victor Hugo", "Victor Clement Hugo"), 1);
});

test("deriveHandles builds usual handle shapes from a full name", () => {
  const h = deriveHandles("Jean Dupont");
  for (const want of ["jeandupont", "jean.dupont", "jean_dupont", "jdupont", "dupontjean"]) {
    assert.ok(h.includes(want), want);
  }
  assert.deepEqual(deriveHandles("Cher"), []);
});

test("classifyQuery: email also yields a username, a full name is a name", () => {
  const e = classifyQuery("jane.doe@example.org");
  assert.deepEqual(e.kinds.sort(), ["email", "username"]);
  const n = classifyQuery("Jean Dupont 29200");
  assert.ok(n.kinds.includes("name"));
  assert.equal(n.parts.name, "Jean Dupont");
  assert.equal(n.parts.postalCode, "29200");
});

test("leadFromUrl tells social accounts from personal websites", () => {
  assert.deepEqual(leadFromUrl("https://github.com/octocat"), { type: "username", value: "octocat", platform: "GitHub" });
  assert.deepEqual(leadFromUrl("https://www.linkedin.com/in/jdupont/"), { type: "username", value: "jdupont", platform: "LinkedIn" });
  assert.equal(leadFromUrl("https://bsky.app/profile/alice.bsky.social").value, "alice");
  assert.equal(leadFromUrl("https://bsky.app/starter-pack/x/y"), null);
  assert.deepEqual(leadFromUrl("jdupont.fr"), { type: "domain", value: "jdupont.fr" });
  assert.equal(leadFromUrl("https://t.co/abc"), null);
  assert.equal(leadFromUrl("https://fosstodon.org/@jean").platform, "Mastodon (fosstodon.org)");
});

test("extractIdentifiers finds emails and links in a profile, skips noreply", () => {
  const ids = extractIdentifiers(
    makeProfile({
      bio: "Dev — contact: jean@dupont.fr — noreply@github.com",
      website: "https://dupont.fr",
      links: ["https://twitter.com/jdupont"],
    })
  );
  const keys = ids.map((i) => `${i.type}:${i.value}`).sort();
  assert.deepEqual(keys, ["domain:dupont.fr", "email:jean@dupont.fr", "username:jdupont"]);
});

test("dHash: same picture matches, flat placeholder is ignored", () => {
  const ramp = Array.from({ length: 72 }, (_, i) => (i * 37) % 256);
  const a = dHashFromPixels(ramp);
  const b = dHashFromPixels(ramp.map((v) => Math.min(255, v + 3))); // re-encoded copy
  assert.ok(a && b);
  assert.ok(hamming(a, b) <= 6);
  assert.equal(dHashFromPixels(new Array(72).fill(128)), null);
});

function item(id, result, seedIndex = 0) {
  return { id, seedIndex, group: result.source, result: { fields: {}, ...result } };
}

test("correlate rewards corroboration and context, explains every point", () => {
  const seeds = [{ parts: { name: "Jean Dupont" } }];
  const items = [
    item("gh", {
      source: "GitHub",
      title: "Jean Dupont",
      confidence: "medium",
      account: { platform: "GitHub", handle: "jdupont" },
      profile: makeProfile({ displayName: "Jean Dupont", location: "Brest, France", links: ["https://twitter.com/jdup29"] }),
    }),
    item("tw", {
      source: "Maigret",
      title: "Twitter",
      confidence: "medium",
      account: { platform: "Twitter", handle: "jdup29" },
      profile: makeProfile({ displayName: "Jean Dupont" }),
    }),
    item("other", {
      source: "Chess.com",
      title: "Chess.com",
      confidence: "medium",
      account: { platform: "Chess.com", handle: "jeandupont" },
      profile: makeProfile({ displayName: "J. D.", location: "Lyon" }),
    }),
  ];
  const { ranking, links } = correlate(items, {
    seeds,
    context: { city: "Brest" },
    avatarPairs: [{ a: "gh", b: "tw", distance: 0 }],
  });
  const score = Object.fromEntries(ranking.map((r) => [r.id, r.score]));
  assert.ok(score.gh > score.other && score.tw > score.other);
  assert.equal(ranking[0].id, "gh");
  assert.ok(ranking[0].evidence.some((e) => e.includes("Brest")));
  assert.ok(ranking.find((r) => r.id === "other").evidence.some((e) => e.startsWith("-10")));
  assert.ok(links.some((l) => l.label === "lien de profil"));
  assert.ok(links.some((l) => l.label === "même avatar"));
});

test("correlate: a single-word query is not treated as a confirmed full name", () => {
  const { ranking } = correlate(
    [item("a", { source: "x", title: "x", confidence: "high", account: { platform: "Dev.to", handle: "chris" }, profile: makeProfile({ displayName: "Chris" }) })],
    { seeds: [{ parts: { name: "chris", username: "chris" } }] }
  );
  assert.equal(ranking[0].score, 55);
});

test("placesOf keeps real places only", () => {
  assert.deepEqual(placesOf({ profile: { location: "Brest" }, fields: { "lieu de naissance": "Quimper 29000" } }), ["Brest", "Quimper 29000"]);
  assert.deepEqual(placesOf({ profile: { location: "Earth" }, fields: {} }), []);
});
