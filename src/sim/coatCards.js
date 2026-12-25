/**
 * The furred creatures' coats as cards close up (AAA roadmap A14, FEAT-334): guard-hair cards laid over the shells
 * by the coat's groom (sim/groom.js regions: each region's length, density, colours at the root and the tip, its
 * markings), from the species' coat in its creature's 📦 library entry (FEAT-275: files/creatureCoats.js), so a coat's
 * length, density, colour and pattern vary by the body's region. Pure (no three.js): render/coatCards.js builds the
 * cards' geometry over a creature's skinned mesh, the renderers (render/animals.js, render/dogs.js, render/apes.js)
 * draw them by rung.
 *
 * **The rungs** (src/files/rules/coats.json, per quality tier):
 *  - near (within `near` m × √ its size, the nearest `creatures`): its cards (at most `cards`, fewer on a smaller
 *    creature) over its shells;
 *  - mid (within `mid` m × √ its size): the shells alone;
 *  - far: the coat baked into the body's colour (the hide's colours, the fewest shells), no cards.
 *  All the cards of a frame stay under the tier's `budget`, shared by the renderers (`share`): the crowd's cost
 *  bounded however many creatures are near.
 *
 *   coatTier(name)                         the tier's numbers
 *   coatRung(T, d, size)                   'near' | 'mid' | 'far'
 *   cardsFor(T, length)                    a creature's cards at the tier by its length (m)
 *   pickCoatCards(entries, T, share)       [{ e, cards }]: the near ones, nearest first, within the budget's share
 *   regionOfBone(name)                     a vertex's region by its bone ('leg', 'tail', 'muzzle', 'head', 'mane' or null)
 *   vertexRegion(region, ny, regions)      the region a card takes there (the belly pale, the neck's top a mane)
 *   furCardLayout(samples, regions, n)     the cards: [{ i (its sample), region, len, wid, root, tip, lie, seed }]
 *   hexLinear('#rrggbb')                  an entry's colour (sRGB) as linear rgb
 *   leanDir(n, back, lie)                  a strand's way from its root: out along n, laid back along the surface by lie
 */
import RULES from '../files/rules/coats.json' with { type: 'json' };
import { hexRGB } from './groom.js';

export const COAT_RULES = RULES;
export const COAT_TIERS = RULES.tiers;
const CARD = RULES.card;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);

/** The tier's numbers ({ near, mid, creatures, cards, budget }); an unknown tier: medium's. */
export const coatTier = (name) => RULES.tiers[name] ?? RULES.tiers.medium;

/** The rung of a creature d m off, its size × (its reach × √ its size). */
export function coatRung(T, d, size = 1) {
  const k = Math.sqrt(Math.max(0.05, size));
  if (T.cards > 0 && T.creatures > 0 && T.near > 0 && d < T.near * k) return 'near';
  if (d < T.mid * k) return 'mid';
  return 'far';
}

/** How many cards a creature length m long gets at the tier (a small one fewer, never under minShare). */
export const cardsFor = (T, length = RULES.refLength) => Math.round(T.cards * clamp(length / RULES.refLength, RULES.minShare, 1));

/**
 * The creatures that get cards this frame: entries [{ d, size?, length? }], the near ones nearest first, at most the
 * tier's `creatures`, each its cards (cardsFor) cut to what is left of the budget's share. → [{ e, cards }].
 */
export function pickCoatCards(entries, T, share = 1) {
  let left = Math.floor((T.budget ?? 0) * share);
  if (!(left > 0)) return [];
  const near = entries.filter((e) => coatRung(T, e.d, e.size ?? 1) === 'near').sort((a, b) => a.d - b.d);
  const out = [];
  for (const e of near) {
    if (out.length >= T.creatures || left <= 0) break;
    const n = Math.min(cardsFor(T, e.length ?? RULES.refLength), left);
    if (n <= 0) continue;
    out.push({ e, cards: n });
    left -= n;
  }
  return out;
}

const BONE_RE = RULES.regions.bones.map(([re, r]) => [new RegExp(re, 'i'), r]);
/** A vertex's region by the name of the bone that carries it most (null: the trunk's). */
export function regionOfBone(name) {
  for (const [re, r] of BONE_RE) if (re.test(String(name ?? ''))) return r;
  return null;
}
/** A merged creature's part index (render/animals.js: 0 trunk, 1 leg, 2 head, 3 tail, 4 muzzle) as a region. */
export const regionOfPart = (p) => RULES.regions.parts[p] ?? 'trunk';

/**
 * The region a card takes at a vertex: its bone's (or 'trunk'), the belly pale (its normal's y under paleBelow) where
 * the coat has a pale region, the neck's top a mane (y over maneAbove) and the rest of the neck the trunk's.
 */
export function vertexRegion(region, ny, regions) {
  const r = region ?? 'trunk';
  if (r === 'mane') return ny > RULES.regions.maneAbove && regions?.mane ? 'mane' : 'trunk';
  if (r === 'trunk' && ny < RULES.regions.paleBelow && regions?.pale) return 'pale';
  return regions?.[r] ? r : 'trunk';
}

/** A strand's way from its root: out along the normal n, laid back along the surface (back, projected) by lie 0..1. */
export function leanDir(n, back, lie) {
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (v) => Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  const normalize = (v) => [v[0] / norm(v), v[1] / norm(v), v[2] / norm(v)];
  const d = dot(back, n);
  let t = [back[0] - d * n[0], back[1] - d * n[1], back[2] - d * n[2]];
  if (norm(t) < 1e-6) {
    const perp = Math.abs(n[0]) < 0.5 ? cross(n, [1, 0, 0]) : cross(n, [0, 0, 1]);
    t = normalize(perp);
  } else t = normalize(t);
  const r = [n[0] * (1 - lie) + t[0] * lie, n[1] * (1 - lie) + t[1] * lie, n[2] * (1 - lie) + t[2] * lie];
  return norm(r) < 1e-6 ? t : normalize(r);
}

/** A colour '#rrggbb' (sRGB, as an entry has it) as linear rgb 0..1 (a vertex colour's, the shader's); null when none. */
export function hexLinear(h) {
  const c = hexRGB(h);
  return c ? c.map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)) : null;
}

/** A seeded random 0..1 (mulberry32). */
export function seeded(seed) {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MARKS = new Set(['spots', 'stripes', 'brindle', 'saddle']);
const darker = (c, k) => c.map((x) => x * k);
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);

/** Whether a region carries cards: long enough and of some density. */
export const regionFurred = (r) => !!r && (r.dens ?? 0) > 0 && (r.len ?? 0) >= CARD.minLen;

/**
 * The cards of a coat: samples (the region of each vertex they may stand on: an array of region names, null where
 * none may), regions (the groom's: sim/groom.js resolveGroom's, each { len, dens, lie, root, tip, pattern, patCol }),
 * n (at most). Each region's share by its density × √ its length; none on a bare region (shorter than card.minLen, no
 * density): a bare hide (the elephant's) none at all. Their order random: the first k of them are k spread over the
 * whole coat (a tier's fewer drawn by the count). fallback: the colour where a region has none of its own.
 * → [{ i, region, len, wid, root: [r, g, b], tip: [r, g, b] (linear), lie, seed }].
 */
export function furCardLayout(samples, regions, n, { seed = 1, fallback = [0.36, 0.3, 0.24] } = {}) {
  const idx = [];
  const w = [];
  let total = 0;
  for (let i = 0; i < samples.length; i++) {
    const r = regions?.[samples[i]];
    if (!regionFurred(r)) continue;
    const x = r.dens * Math.sqrt(r.len);
    idx.push(i);
    w.push((total += x));
  }
  if (!idx.length || !(n > 0)) return [];
  const rnd = seeded(seed);
  const out = [];
  for (let k = 0; k < n; k++) {
    // (weighted by the region: a binary search of the running sum)
    const u = rnd() * total;
    let lo = 0, hi = w.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (w[m] < u) lo = m + 1;
      else hi = m;
    }
    const i = idx[lo];
    const name = samples[i];
    const r = regions[name];
    const len = r.len * CARD.len * (1 + CARD.lenJitter * (rnd() - 0.5) * 2);
    let root = hexLinear(r.root) ?? hexLinear(r.tip) ?? fallback;
    let tip = hexLinear(r.tip) ?? root;
    // (its markings: a tipped coat's darker tips; spots, stripes, brindle, a saddle: some of its cards the mark's colour)
    const pc = hexLinear(r.patCol) ?? darker(root.map((x, j) => Math.min(x, tip[j])), 0.45);
    if (r.pattern === 'tipped') tip = mix(tip, pc, 0.7);
    else if (MARKS.has(r.pattern) && rnd() < 0.3) (root = mix(root, pc, 0.8)), (tip = mix(tip, pc, 0.8));
    out.push({ i, region: name, len, wid: len * CARD.width, root, tip, lie: r.lie ?? 0.6, seed: rnd() });
  }
  return out;
}
