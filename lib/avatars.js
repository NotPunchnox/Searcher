// Avatar matching: the same profile picture on two platforms is one of the
// strongest signals that two accounts belong to the same person, even when the
// handles differ. We compare a perceptual hash (dHash), so re-encoded or resized
// copies of one image still match.

import { safeFetch } from "./utils.js";

const MAX_AVATARS = 30;
// Hamming distance (out of 64 bits) under which two images count as the same.
export const SAME_IMAGE_MAX_DISTANCE = 6;

// Platform placeholders shared by many accounts: matching them proves nothing.
const DEFAULT_AVATAR = /missing\.png|default|placeholder|blank|no[-_]?avatar|avatar[-_]?default|d=mp\b|d=mm\b|\/avatars\/original\.png/i;

let sharpPromise;
function loadSharp() {
  if (!sharpPromise) {
    sharpPromise = import("sharp").then((m) => m.default || m).catch(() => null);
  }
  return sharpPromise;
}

export function hamming(a, b) {
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let n = 0;
  while (x) {
    n += Number(x & 1n);
    x >>= 1n;
  }
  return n;
}

/**
 * 64-bit difference hash of 9×8 grayscale pixels, as 16 hex chars.
 * Returns null for near-uniform images (blank or single-colour placeholders).
 * @param {number[]|Uint8Array} px 72 grayscale values, row-major 9 wide
 */
export function dHashFromPixels(px) {
  const mean = px.reduce((s, v) => s + v, 0) / px.length;
  const sd = Math.sqrt(px.reduce((s, v) => s + (v - mean) ** 2, 0) / px.length);
  if (sd < 6) return null;
  let bits = 0n;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      bits = (bits << 1n) | (px[y * 9 + x] < px[y * 9 + x + 1] ? 1n : 0n);
    }
  }
  return bits.toString(16).padStart(16, "0");
}

async function hashImage(url) {
  const sharp = await loadSharp();
  if (!sharp) return null;
  const res = await safeFetch(url, { timeout: 6000, headers: { Accept: "image/*" } });
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 100) return null;
  const { data } = await sharp(buf, { failOn: "none" })
    .flatten({ background: "#ffffff" })
    .grayscale()
    .resize(9, 8, { fit: "fill" })
    .raw()
    .toBuffer({ resolveWithObject: true });
  return dHashFromPixels(data);
}

/**
 * Find results that share a profile picture.
 * @param {{ id: string, avatar?: string|null, account?: object|null }[]} items
 * @returns {Promise<{ a: string, b: string, distance: number }[]>} pairs of item ids
 */
export async function matchAvatars(items) {
  const candidates = items
    .filter((it) => it.avatar && /^https?:\/\//.test(it.avatar) && !DEFAULT_AVATAR.test(it.avatar))
    .slice(0, MAX_AVATARS);
  if (candidates.length < 2) return [];

  const hashes = await Promise.all(
    candidates.map((it) => hashImage(it.avatar).catch(() => null))
  );
  const hashed = candidates
    .map((it, i) => ({ it, h: hashes[i] }))
    .filter((x) => x.h);

  // An image shared by many unrelated results is a placeholder we didn't know.
  const freq = new Map();
  for (const { h } of hashed) freq.set(h, (freq.get(h) || 0) + 1);

  const pairs = [];
  for (let i = 0; i < hashed.length; i++) {
    for (let j = i + 1; j < hashed.length; j++) {
      const A = hashed[i];
      const B = hashed[j];
      if (freq.get(A.h) > 5) continue;
      // Two results for the same account (e.g. two connectors) are no evidence.
      if (sameAccount(A.it, B.it)) continue;
      const d = hamming(A.h, B.h);
      if (d <= SAME_IMAGE_MAX_DISTANCE) pairs.push({ a: A.it.id, b: B.it.id, distance: d });
    }
  }
  return pairs;
}

function sameAccount(a, b) {
  if (!a.account || !b.account) return false;
  return (
    a.account.platform.toLowerCase() === b.account.platform.toLowerCase() &&
    a.account.handle.toLowerCase() === b.account.handle.toLowerCase()
  );
}
