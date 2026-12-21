// Places mentioned by results (profile location, birth/death place, company
// seat), geocoded with Photon (OpenStreetMap data, free, no key) so they can be
// shown on a map. Only free-text places already public in the results are used.

import { safeFetch, normalize } from "./utils.js";

const MAX_PLACES = 10;
const PLACE_FIELDS = ["localisation", "location", "lieu de naissance", "lieu de décès", "siège"];
const NOT_A_PLACE = /^(earth|world|worldwide|internet|online|remote|everywhere|nowhere|home|la terre|monde|partout|ici|here|\W+)$/i;

/** Free-text places carried by one result. */
export function placesOf(result) {
  const out = [result.profile?.location];
  for (const k of PLACE_FIELDS) out.push(result.fields?.[k]);
  return [...new Set(
    out
      .filter((v) => typeof v === "string")
      .map((v) => v.trim())
      .filter((v) => v.length >= 2 && v.length <= 80 && /\p{L}/u.test(v) && !NOT_A_PLACE.test(v))
  )];
}

async function geocode(place) {
  const res = await safeFetch(
    `https://photon.komoot.io/api/?q=${encodeURIComponent(place)}&limit=1&lang=fr&osm_tag=place`,
    { timeout: 6000 }
  );
  if (!res.ok) return null;
  const f = (await res.json().catch(() => null))?.features?.[0];
  if (!f?.geometry?.coordinates) return null;
  const [lon, lat] = f.geometry.coordinates;
  const p = f.properties || {};
  return {
    lat,
    lon,
    resolved: [p.name, p.state, p.country].filter(Boolean).join(", "),
  };
}

/**
 * @param {{ id: string, result: any }[]} items
 * @returns {Promise<{ place: string, lat: number, lon: number, resolved: string,
 *   results: { id: string, title: string, source: string }[] }[]>}
 */
export async function locateResults(items) {
  const byPlace = new Map();
  for (const it of items) {
    for (const place of placesOf(it.result)) {
      const key = normalize(place);
      if (!byPlace.has(key)) byPlace.set(key, { place, results: [] });
      byPlace.get(key).results.push({
        id: it.id,
        title: it.result.title,
        source: it.result.source,
      });
    }
  }
  // Places shared by the most results first: they matter most.
  const wanted = [...byPlace.values()]
    .sort((a, b) => b.results.length - a.results.length)
    .slice(0, MAX_PLACES);
  const coords = await Promise.all(wanted.map((w) => geocode(w.place).catch(() => null)));
  return wanted
    .map((w, i) => (coords[i] ? { ...w, ...coords[i] } : null))
    .filter(Boolean);
}
