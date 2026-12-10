import * as THREE from 'three';
import { matUnique } from './materials.js';
import { cullDynamic } from './culling.js';
import { tiersOf } from './quality.js';
import { patchShader } from './shaderPatch.js';
import { windAt } from '../sim/wind.js';
import { chillOf } from '../sim/bodyWeather.js';

/**
 * Feathers on the birds (PLAN3 FK): one ladder a bird by its distance and the tier
 * (render/quality.js TIER_SECTIONS.feathers), over the birds of render/animals.js (songbirds, the
 * starling, crows, gulls, pigeons, the buzzard and the eagle, the owl, the swallow, poultry):
 *
 *  - close (within `cards` m × √(its length), the nearest `birds` of them): its feathers as cards,
 *    one instanced draw for all of them: on each wing the primaries (fanned out at the hand, the
 *    outer ones notched into fingers), the secondaries and tertials along the arm, the greater and
 *    primary coverts over them; the tail's feathers (fanned by its spread: a soaring buzzard's, a
 *    landing crow's); the contour feathers over the body in overlapping rows, the down under them.
 *    Each card hangs on its bone of the bird (the shoulder, the hand, the tail, the body), so the
 *    flight feathers spread and fold with the wingbeat and stack along the back when it sits. The
 *    wing's panel (render/animals.js featherMaterial) gives up its flight feathers and the tail to
 *    the cards (uFx.x) and keeps its lesser coverts.
 *  - mid (within `shade` m × √length): the panel's feathered shading with the bird's state: dark and
 *    glossy when wet, softer when fluffed, mottled when ruffled (uFx);
 *  - far: the panel as it always was (render/animals.js animalLod: no eyes or toes, no shadow).
 *
 * The state of each bird's feathers (featherStep, pure): ruffled by the wind where it is
 * (sim/wind.js windAt: lifting them on the ground, sleeked in flight) and by force: a gust (the
 * wind rising fast), a hit (a.hurtT), a landing (from the air to the ground), preening, the
 * shake; wet in the rain (the shared weather on it, a.wx.wet: sim/bodyWeather.js
 * stepCreatureWeather), its barbs clumping into strands, darker and shining; fluffed up in the cold
 * (sim/bodyWeather.js chillOf, as a bird feels it: from ~8 °C less the wind and the wet) and asleep,
 * sleeked when alarmed. Plumage by species, sex (a.male; else by its seed) and the winter (the
 * season's coat, w.coatSeason: a starling's white-spotted winter dress, a gull's streaked head):
 * plumageOf, the cards' colours (cardColours).
 *
 * Culling: the pool by cullDynamic (render/culling.js), its sphere round the cards drawn now; empty,
 * no pass draws it. Cost a frame: the card birds' matrices (~150 cards each), two buffers written.
 */
export const FEATHER_DRAW = tiersOf('feathers');

const TAU = Math.PI * 2;
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a, b, k) => a + (b - a) * k;
const KIND = { primary: 0, secondary: 1, tertial: 2, covert: 3, tail: 4, contour: 5, down: 6 };
/** The birds that carry no feathers (a bat on a bird's body: sim/animalLife.js). */
export const FEATHERLESS = new Set(['bat']);

/* ───────────────────────── the ladder ───────────────────────── */

/** The rung of a bird L m long d m off: 0 cards, 1 the shading with its state, 2 as it was. */
export function featherRung(d, L, T) {
  if (!T) return 2;
  const k = Math.sqrt(Math.max(0.05, L));
  if (T.cards > 0 && d < T.cards * k) return 0;
  if (T.shade > 0 && d < T.shade * k) return 1;
  return 2;
}

/** The birds that get cards: entries {d, L, ...} within reach, the nearest first, at most T.birds. */
export function pickCardBirds(entries, T) {
  if (!T || !(T.birds > 0) || !(T.cards > 0)) return [];
  const near = entries.filter((e) => featherRung(e.d, e.L, T) === 0);
  near.sort((a, b) => a.d - b.d);
  return near.slice(0, T.birds);
}

/* ───────────────────────── the feathers' state ───────────────────────── */

export const FEATHER_FX = {
  windK: 12, // m/s of wind on the ground that lifts them fully
  airSleek: 0.2, // in flight: the wind's share (the airflow lays them flat)
  relax: 0.9, // s: a kick dies away over it
  land: 0.55, // a landing's kick
  hit: 1.0, // a hit's
  gust: 0.35, // a gust's (per m/s a second the wind rises past gustRate)
  gustRate: 2.5,
  preen: 0.45, // preening: held while it preens
  shake: 0.8,
  fluffT: 12, // s: fluffing up and down
  coldShift: 6, // °C: a bird fluffs up at ~6 °C warmer than a man feels the chill (chillOf's 14 °C)
  sleep: 0.35, // asleep: fluffed up so much more
};

/** A new state: ruffle 0..1+, wet 0..1, fluff 0..1, fold 0..1 (eased), the last seen. */
export const featherState = () => ({ ruffle: 0, kick: 0, wet: 0, fluff: 0, fold: 1, air: null, hurtT: null, wind: 0, phase: Math.random() * TAU });

/**
 * One step of a bird's feathers. inp: { dt, wind (m/s where it is), air (in flight), T (°C),
 * wet (0..1: a.wx.wet), hurtT (its last hit's time), now, preen, asleep, alarm, folded, shake }.
 */
export function featherStep(st, inp) {
  const F = FEATHER_FX;
  const dt = Math.max(0, inp.dt ?? 0);
  const wind = Math.max(0, inp.wind ?? 0);
  // force: a landing, a hit, a gust, the shake
  if (st.air === true && inp.air === false) st.kick += F.land;
  st.air = !!inp.air;
  if (inp.hurtT != null && inp.hurtT !== st.hurtT) {
    if (st.hurtT != null || (inp.now ?? 0) - inp.hurtT < 1) st.kick += F.hit;
    st.hurtT = inp.hurtT;
  }
  if (dt > 0) {
    const rise = (wind - st.wind) / dt;
    if (rise > F.gustRate) st.kick += F.gust * Math.min(2, (rise - F.gustRate) / F.gustRate);
  }
  st.wind = wind;
  if (inp.shake) st.kick = Math.max(st.kick, F.shake);
  st.kick = Math.min(1.5, st.kick) * Math.exp(-dt / F.relax);
  // the wind's own: lifting them on the ground, laid flat by the airflow in flight; preening
  const base = clamp01(wind / F.windK) * (inp.air ? F.airSleek : 1) * 0.7 + (inp.preen ? F.preen : 0);
  const want = Math.max(base, st.kick);
  st.ruffle += (want - st.ruffle) * Math.min(1, dt / 0.25);
  // wet: the weather on it (eased a little: the barbs clump as they soak)
  st.wet += (clamp01(inp.wet ?? 0) - st.wet) * Math.min(1, dt / 1.5);
  // fluffed up in the cold (the wet and the wind make it colder), asleep more; sleeked when alarmed
  let fl = chillOf((inp.T ?? 15) + F.coldShift, inp.air ? 0 : wind, st.wet, 0);
  if (inp.asleep) fl = Math.min(1, fl + F.sleep);
  if (inp.alarm) fl *= 0.3;
  if (inp.air) fl *= 0.25;
  st.fluff += (fl - st.fluff) * Math.min(1, dt / (inp.alarm ? 0.6 : F.fluffT));
  // the wing's fold, eased (the cards fan out and stack again)
  st.fold += ((inp.folded ? 1 : 0) - st.fold) * Math.min(1, dt / 0.18);
  return st;
}

/* ───────────────────────── plumage ───────────────────────── */

const C = (r, g, b) => [r, g, b];
const mixC = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const mulC = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

/**
 * The plumage of a bird: its coat (models/animal.js COATS) with what its feathers wear on top,
 * by species and coat: flight (the flight feathers above), flightU (below), tip, bars (dark bands
 * across them: an owl's, a buzzard's underwing), covertTip (a wing bar), tail, tailTip, outerTail
 * (white outer feathers), gloss (0..1: a crow's, a starling's sheen), fringe (pale edges), spots
 * (a pale spot near each tip), streamers (the outer tail longer: a swallow's, a cock's sickles).
 * male: its sex (a chaffinch hen's dull, a hen's brown, a cock's gold hackles and green-black
 * sickles; a swallow's streamers shorter on the female); winter 0..1 (a starling's white-spotted
 * dress, a gull's grey-streaked head, a robin's fuller).
 */
export function plumageOf(species, coatName, coat, { male = true, winter = 0 } = {}) {
  const pl = { ...coat };
  const base = coat.base, stripe = coat.stripe, belly = coat.belly, mane = coat.mane ?? coat.belly;
  const P = {
    flight: mulC(base, 0.82), flightU: mixC(belly, base, 0.5), tip: mulC(base, 0.55), bars: 0, barC: stripe,
    covert: base, covertTip: null, tail: mulC(base, 0.85), tailTip: mulC(base, 0.6), outerTail: null,
    gloss: 0, fringe: 0, fringeC: mixC(base, C(0.8, 0.75, 0.62), 0.45), spots: 0, spotC: belly, streamers: 0,
    back: base, under: belly, breast: belly, head: base, nape: mane, throat: belly,
  };
  switch (coatName) {
    case 'crow':
      Object.assign(P, { flight: base, flightU: mulC(base, 1.3), tip: base, tail: base, tailTip: base, gloss: 0.9, under: mulC(base, 1.1), breast: base, head: base, nape: base, throat: base });
      break;
    case 'gull':
      Object.assign(P, { flight: base, flightU: mixC(base, belly, 0.6), tip: stripe, spots: 1, spotC: belly, covert: base, tail: belly, tailTip: belly, back: base, under: belly, breast: belly, head: belly, nape: belly, throat: belly });
      // (its winter head: streaked grey-brown)
      if (winter > 0) P.nape = mixC(belly, C(0.42, 0.4, 0.38), 0.6 * winter);
      break;
    case 'pigeon':
      Object.assign(P, { flight: mulC(base, 0.78), flightU: mulC(belly, 1.1), tip: stripe, covert: base, covertTip: stripe, tail: mulC(base, 0.9), tailTip: stripe, gloss: 0.35, nape: mane, head: mulC(base, 0.82) });
      break;
    case 'goldenEagle':
      Object.assign(P, { flight: mulC(base, 0.8), flightU: mixC(base, C(0.4, 0.36, 0.3), 0.4), tip: stripe, bars: 6, barC: mulC(base, 0.55), covert: mixC(base, mane, 0.25), tail: mulC(base, 0.9), tailTip: stripe, fringe: 0.6, fringeC: mixC(base, mane, 0.6), nape: mane, head: mixC(base, mane, 0.5), breast: mulC(base, 0.9), under: mulC(base, 0.85), throat: base });
      break;
    case 'buzzard':
      Object.assign(P, { flight: mulC(base, 0.9), flightU: mane, tip: stripe, bars: 8, barC: mixC(stripe, mane, 0.35), covert: base, tail: mulC(base, 1.1), tailTip: stripe, fringe: 0.5, fringeC: mixC(base, mane, 0.5), breast: mixC(belly, base, 0.35), under: belly, throat: belly });
      break;
    case 'tawnyOwl':
      Object.assign(P, { flight: base, flightU: mane, tip: mixC(base, stripe, 0.4), bars: 7, barC: stripe, covert: base, covertTip: mane, tail: base, tailTip: mixC(base, stripe, 0.4), fringe: 0.7, fringeC: mane, breast: belly, under: mane, head: base, nape: base, throat: belly });
      break;
    case 'robin':
      Object.assign(P, { flight: mulC(base, 0.9), flightU: mixC(base, C(0.55, 0.5, 0.42), 0.5), tip: mulC(base, 0.6), covert: base, covertTip: mixC(base, C(0.6, 0.45, 0.25), 0.4), tail: base, tailTip: mulC(base, 0.7), fringe: 0.25, breast: belly, under: C(0.62, 0.6, 0.55), throat: belly, head: base, nape: base });
      break;
    case 'greatTit':
      Object.assign(P, { flight: stripe, flightU: C(0.25, 0.27, 0.3), tip: mulC(stripe, 0.6), covert: mixC(stripe, base, 0.3), covertTip: C(0.82, 0.82, 0.78), tail: stripe, tailTip: mulC(stripe, 0.7), outerTail: C(0.8, 0.8, 0.76), fringe: 0.35, fringeC: C(0.6, 0.65, 0.6), breast: belly, under: belly, head: mane, nape: mane, throat: mane });
      break;
    case 'chaffinch':
      if (male) Object.assign(P, { flight: stripe, flightU: C(0.2, 0.2, 0.2), tip: stripe, covert: C(0.7, 0.68, 0.62), covertTip: C(0.82, 0.8, 0.74), tail: stripe, tailTip: stripe, outerTail: C(0.8, 0.8, 0.76), fringe: 0.5, fringeC: C(0.55, 0.5, 0.3), breast: belly, under: mixC(belly, C(0.7, 0.68, 0.62), 0.4), head: mane, nape: mane, throat: belly });
      // (the hen: olive-brown, a dull buff breast; the same white wing bars)
      else {
        Object.assign(pl, { base: C(0.2, 0.17, 0.1), belly: C(0.42, 0.36, 0.26), mane: C(0.22, 0.2, 0.14) });
        Object.assign(P, { flight: C(0.06, 0.055, 0.04), flightU: C(0.2, 0.2, 0.18), tip: C(0.04, 0.035, 0.03), covert: C(0.3, 0.28, 0.2), covertTip: C(0.78, 0.76, 0.68), tail: C(0.07, 0.06, 0.05), tailTip: C(0.05, 0.045, 0.04), outerTail: C(0.75, 0.74, 0.7), fringe: 0.5, fringeC: C(0.4, 0.36, 0.22), back: C(0.2, 0.17, 0.1), breast: C(0.42, 0.36, 0.26), under: C(0.55, 0.52, 0.44), head: C(0.22, 0.2, 0.14), nape: C(0.22, 0.2, 0.14), throat: C(0.45, 0.4, 0.3) });
      }
      break;
    case 'starling':
      Object.assign(P, { flight: mulC(base, 1.4), flightU: mulC(base, 2), tip: base, covert: base, tail: base, tailTip: base, gloss: 1, fringe: 0.8, fringeC: C(0.45, 0.36, 0.22), breast: base, under: base, head: base, nape: base, throat: base });
      // (the winter dress: each body feather tipped white or buff, the bill dark)
      if (winter > 0) Object.assign(P, { spots: winter, spotC: C(0.85, 0.82, 0.74) });
      break;
    case 'swallow':
      Object.assign(P, { flight: mulC(base, 1.2), flightU: C(0.05, 0.05, 0.06), tip: base, covert: base, tail: base, tailTip: base, outerTail: null, gloss: 0.9, streamers: male ? 1 : 0.55, throat: mane, breast: belly, under: belly, head: base, nape: base });
      break;
    case 'hen':
      Object.assign(P, { flight: mulC(base, 0.75), flightU: mulC(base, 0.9), tip: stripe, covert: base, tail: stripe, tailTip: stripe, fringe: 0.5, fringeC: mixC(base, C(0.75, 0.55, 0.3), 0.5), breast: mixC(base, belly, 0.4), under: belly, head: base, nape: mane, throat: base });
      break;
    case 'rooster':
      Object.assign(P, { flight: C(0.03, 0.025, 0.02), flightU: C(0.05, 0.04, 0.03), tip: C(0.02, 0.02, 0.02), covert: base, covertTip: mane, tail: C(0.012, 0.02, 0.015), tailTip: C(0.01, 0.018, 0.012), gloss: 0.8, streamers: 1.4, back: base, breast: C(0.02, 0.02, 0.018), under: C(0.02, 0.02, 0.018), head: mane, nape: mane, throat: base });
      break;
    default:
      break;
  }
  pl.feathers = P;
  pl.male = male;
  pl.winter = winter;
  return pl;
}

/** A bird's sex: its own (a.male, a cock: the first of a flock of poultry), else by its seed. */
export function maleOf(a) {
  if (a?.male != null) return !!a.male;
  const s = Math.sin((a?.seed ?? 0.37) * 9301 + 49297) * 233280;
  return s - Math.floor(s) < 0.5;
}

/* ───────────────────────── the layout ───────────────────────── */

/** How many of each a bird carries (by its build): primaries, secondaries, tertials, tail feathers. */
export function featherCounts(sp) {
  if (sp === 'eagle' || sp === 'buzzard') return { p: 10, s: 14, t: 3, r: 12 };
  if (sp === 'songbird' || sp === 'swallow' || sp === 'starling') return { p: 9, s: 9, t: 3, r: 12 };
  if (sp === 'chicken') return { p: 10, s: 12, t: 3, r: 14 };
  return { p: 10, s: 11, t: 3, r: 12 };
}

/**
 * The cards of a bird (in metres, in its bones' frames): its build (render/animals.js BUILDS) B, its
 * length L, half its span (to the wing tip) half; contour 0..1 (how many body feathers: the tier's).
 * Each card: { kind, bone ('arm', 'hand', 'tail', 'body'), sgn (its wing's side), x, y, z (its root),
 * yaw (spread), yawFold, pitch, len, wid, k (0..1: where in its row), rest (the body's: its frame) }.
 */
export function featherLayout(sp, B, L, half, contour = 1) {
  const n = featherCounts(sp);
  const cards = [];
  const aLen = half * 0.42, hLen = half * 0.58;
  const armC = B.arm * L, handC = B.hand * L, tip = B.tipK;
  const leadA = (u) => 0.05 * L * (1 - u * 0.3), trailA = (u) => -armC * (1 - 0.1 * u);
  const leadH = (u) => 0.035 * L * (1 - u) - u * u * handC * 0.25 * tip;
  const trailH = (u) => -handC * (1 - 0.1 * u) * (1 - tip * u ** 2.2) - u * u * handC * 0.25 * tip;
  for (const sgn of [1, -1]) {
    // the primaries: from the wrist out, fanned from back to out along the hand; the outer ones notched (fingers)
    for (let i = 0; i < n.p; i++) {
      const k = i / (n.p - 1);
      const u = 0.06 + 0.86 * k;
      const zl = leadH(u), zt = trailH(u);
      const root = zl + 0.22 * (zt - zl);
      const ang = lerp(0.04, 0.95 + 0.4 * (1 - tip), k ** 1.4);
      // (to the panel's trailing outline, about)
      const reach = Math.max(0.3 * handC, (root - zt) / Math.max(0.35, Math.cos(ang)) + 0.06 * handC);
      const len = Math.min(reach, handC * (1.05 - 0.35 * tip * k * k)) * (1 + 0.15 * k * (1 - tip));
      cards.push({ kind: KIND.primary, bone: 'hand', sgn, x: sgn * u * hLen, y: 0.0015 * L * (n.p - i), z: root, yaw: -sgn * ang, yawFold: -sgn * (1.42 - 0.06 * k), pitch: 0.02, len, wid: Math.max(0.05 * handC, (hLen / n.p) * 1.9), k, notch: k > 0.55 ? (k - 0.55) / 0.45 : 0 });
      // the primary coverts over them
      if (i % 2 === 0) cards.push({ kind: KIND.covert, bone: 'hand', sgn, x: sgn * u * hLen, y: 0.006 * L, z: zl + 0.08 * (zt - zl), yaw: -sgn * ang * 0.8, yawFold: -sgn * 1.4, pitch: 0.03, len: 0.36 * handC, wid: (hLen / n.p) * 1.25, k });
    }
    // the secondaries along the arm, pointing back; the tertials at its root over them
    for (let i = 0; i < n.s; i++) {
      const k = i / (n.s - 1);
      const u = 0.06 + 0.9 * (1 - k);
      const zl = leadA(u), zt = trailA(u);
      const root = zl + 0.3 * (zt - zl);
      cards.push({ kind: KIND.secondary, bone: 'arm', sgn, x: sgn * u * aLen, y: 0.0012 * L * i, z: root, yaw: -sgn * 0.04 * (1 - k), yawFold: -sgn * (1.38 + 0.04 * k), pitch: 0.02, len: (root - zt) * 1.06 + 0.03 * armC, wid: (aLen / n.s) * 2.2, k });
      // the greater coverts: a row over their roots
      cards.push({ kind: KIND.covert, bone: 'arm', sgn, x: sgn * u * aLen, y: 0.006 * L, z: zl + 0.1 * (zt - zl), yaw: -sgn * 0.04, yawFold: -sgn * 1.4, pitch: 0.03, len: 0.36 * armC, wid: (aLen / n.s) * 1.3, k });
    }
    for (let i = 0; i < n.t; i++) {
      const k = i / Math.max(1, n.t - 1);
      const u = 0.02 + 0.1 * k;
      const zl = leadA(u), zt = trailA(u);
      cards.push({ kind: KIND.tertial, bone: 'arm', sgn, x: sgn * u * aLen, y: 0.008 * L - 0.001 * L * i, z: zl + 0.25 * (zt - zl), yaw: sgn * (0.12 + 0.08 * k), yawFold: -sgn * 1.3, pitch: 0.03, len: armC * (0.85 - 0.1 * k), wid: armC * 0.26, k });
    }
  }
  // the tail: a fan of feathers from the rump (its spread: the tail's scale across)
  const TL = B.tail * L, TW = B.tailW * L;
  for (let i = 0; i < n.r; i++) {
    const k = i / (n.r - 1);
    const a = k - 0.5;
    const outer = Math.abs(a) * 2;
    const fan = Math.atan(((TW - 0.35 * TW) / 2) / TL) * 2;
    // (a swallow's fork, a cock's sickles: the outer feathers longer, by its streamers)
    const fork = B.fork ? 1 + B.fork * outer ** 3 : 1;
    cards.push({ kind: KIND.tail, bone: 'tail', sgn: 1, x: a * TW * 0.35, y: 0.0015 * L * (n.r / 2 - Math.abs(i - (n.r - 1) / 2)), z: 0.02 * L, yaw: -a * fan, yawFold: -a * fan * 0.3, pitch: 0, len: TL * 1.04 * fork, wid: (TW * 0.35 / n.r) * 3.2, k, outer });
  }
  // the contour feathers: rows over the egg of the body (its top, flanks and belly), each pointing back
  const rows = Math.round(3 + 5 * contour), around = Math.round(6 + 10 * contour);
  const rx = 0.11 * L, ry = 0.105 * L, rz = 0.27 * L;
  if (contour > 0)
    for (let j = 0; j < rows; j++) {
      const zn = lerp(0.72, -0.7, j / Math.max(1, rows - 1));
      for (let i = 0; i < around; i++) {
        const ph = ((i + (j % 2) * 0.5) / around) * TAU;
        const s = Math.sqrt(Math.max(0, 1 - zn * zn));
        const kz = zn < 0 ? 1 + 0.35 * zn : 1 + 0.05 * zn;
        const x = Math.cos(ph) * s * rx * kz, y = Math.sin(ph) * s * ry * kz, z = zn * rz;
        // (the surface's normal, about)
        const nrm = new THREE.Vector3(x / (rx * rx), y / (ry * ry), z / (rz * rz)).normalize();
        cards.push({ kind: KIND.contour, bone: 'body', sgn: 1, x, y, z, nrm: [nrm.x, nrm.y, nrm.z], len: 0.13 * L * (1 - 0.25 * Math.abs(zn)), wid: 0.11 * L, k: j / Math.max(1, rows - 1), up: nrm.y, front: zn });
      }
    }
  // the down under them: puffs on the belly and the flanks, seen when it fluffs up or is ruffled
  const downs = Math.round(8 * contour);
  for (let i = 0; i < downs; i++) {
    const ph = -Math.PI * 0.15 - (i / Math.max(1, downs - 1)) * Math.PI * 0.7;
    const zn = 0.35 - 0.7 * ((i * 0.618) % 1);
    const s = Math.sqrt(1 - zn * zn);
    const x = Math.cos(ph) * s * rx * 0.92, y = Math.sin(ph) * s * ry * 0.92, z = zn * rz;
    const nrm = new THREE.Vector3(x / (rx * rx), y / (ry * ry), z / (rz * rz)).normalize();
    cards.push({ kind: KIND.down, bone: 'body', sgn: 1, x, y, z, nrm: [nrm.x, nrm.y, nrm.z], len: 0.09 * L, wid: 0.09 * L, k: i / Math.max(1, downs - 1), up: nrm.y, front: zn });
  }
  return cards;
}

/**
 * The colours of a card: { top, under, tip (rgb), bars, mode (0 tip, 1 fringe, 2 spot), gloss, tipAt }.
 * pl: plumageOf's.
 */
export function cardColours(pl, card) {
  const P = pl.feathers;
  switch (card.kind) {
    case KIND.primary:
      return { top: P.flight, under: P.flightU, tip: P.tip, bars: P.bars, barC: P.barC, mode: P.spots && pl.feathers.spotC && card.k > 0.6 && !pl.winter ? 2 : P.fringe ? 1 : 0, gloss: P.gloss, tipAt: 0.7, spotC: P.spotC, fringeC: P.fringeC };
    case KIND.secondary:
    case KIND.tertial:
      return { top: card.kind === KIND.tertial ? mixC(P.flight, P.covert, 0.5) : P.flight, under: P.flightU, tip: P.tip, bars: P.bars, barC: P.barC, mode: P.fringe ? 1 : 0, gloss: P.gloss, tipAt: 0.85, spotC: P.spotC, fringeC: P.fringeC };
    case KIND.covert:
      return { top: P.covert, under: P.flightU, tip: P.covertTip ?? P.covert, bars: 0, barC: P.barC, mode: P.fringe ? 1 : 0, gloss: P.gloss, tipAt: P.covertTip ? 0.72 : 1, spotC: P.spotC, fringeC: P.fringeC };
    case KIND.tail: {
      const outer = P.outerTail && card.outer > 0.8;
      return { top: outer ? P.outerTail : P.tail, under: outer ? P.outerTail : mixC(P.tail, P.flightU, 0.4), tip: P.tailTip, bars: P.bars ? Math.round(P.bars * 0.8) : 0, barC: P.barC, mode: P.fringe ? 1 : 0, gloss: P.gloss, tipAt: 0.82, spotC: P.spotC, fringeC: P.fringeC };
    }
    default: {
      // the body: the back above, the breast in front below, the belly; the nape and the throat at the front
      const up = card.up ?? 0, front = card.front ?? 0;
      let c = mixC(front > 0.2 ? P.breast : P.under, P.back, clamp01((up + 0.15) / 0.6));
      // (the nape on top at the front, the throat under it: not the breast between)
      if (front > 0.45 && up > 0.45) c = mixC(c, P.nape, clamp01((front - 0.45) / 0.25) * clamp01((up - 0.45) / 0.3));
      else if (front > 0.55 && up < -0.1) c = mixC(c, P.throat, clamp01((front - 0.55) / 0.2));
      if (card.kind === KIND.down) c = mixC(c, C(0.45, 0.43, 0.4), 0.3);
      const spot = P.spots > 0 && card.kind === KIND.contour;
      return { top: c, under: mulC(c, 0.8), tip: spot ? P.spotC : mulC(c, 0.85), bars: P.bars && up < 0 ? Math.round(P.bars * 0.5) : 0, barC: P.barC, mode: spot ? 2 : P.fringe ? 1 : 0, gloss: P.gloss * (card.kind === KIND.down ? 0 : 1), tipAt: 0.75, spotC: P.spotC, fringeC: P.fringeC };
    }
  }
}

/* ───────────────────────── the cards drawn ───────────────────────── */

/** A card: x across (-½..½), along -z from its root (0..1), 2 × 6 quads (it bends along). */
function cardGeometry() {
  const g = new THREE.BufferGeometry();
  const pos = [], uv = [], nrm = [], idx = [];
  const NA = 2, NL = 6;
  for (let j = 0; j <= NL; j++)
    for (let i = 0; i <= NA; i++) {
      pos.push(i / NA - 0.5, 0, -j / NL);
      uv.push(i / NA, j / NL);
      nrm.push(0, 1, 0);
    }
  for (let j = 0; j < NL; j++)
    for (let i = 0; i < NA; i++) {
      const a = j * (NA + 1) + i, b = a + NA + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/** The feather cards' material: the outline, the shaft and barbs, its colours, wet clumps, the ruffle's flutter. */
function cardMaterial(U) {
  const m = matUnique('organic', { color: 0xffffff, rough: 0.8, metal: 0, vary: 0, maps: false, side: THREE.DoubleSide });
  patchShader(m, 'feathers:card', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aTop, aUnder, aTip, aMisc, aState;
uniform float uTime;
varying vec2 vCu;
varying vec4 vTop, vUnder, vTip, vMisc, vState;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vCu = uv; vTop = aTop; vUnder = aUnder; vTip = aTip; vMisc = aMisc; vState = aState;
{
  float s = uv.y, sd = aMisc.w;
  float wet = aState.x, ruf = aState.y;
  // (a contour feather's lift and flutter, a flight feather's flex; wet: narrower, drooping)
  float fl = sin(uTime * (6.0 + 5.0 * sd) + sd * 40.0 + s * 3.0) * 0.6 + sin(uTime * 13.0 + sd * 17.0) * 0.4;
  transformed.y += s * s * (ruf * (0.12 + 0.18 * fl) - 0.05 * wet);
  transformed.x *= 1.0 - 0.3 * wet * s;
  transformed.x += s * s * ruf * 0.08 * fl;
}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uTime;
varying vec2 vCu;
varying vec4 vTop, vUnder, vTip, vMisc, vState;
float fhC(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float fWet = vState.x;
{
  float kind = floor(vTop.w + 0.5);
  float s = vCu.y;
  float a = vCu.x * 2.0 - 1.0;
  float sd = vMisc.w;
  bool flight = kind < 4.5;
  // the outline: a flight feather's long vane, narrow in front of its shaft (the leading vane), its tip
  // rounded; a primary's outer ones notched (the emargination: its fingers); a contour feather's
  // rounded fan; down, a puff of loose barbs
  float hw;
  if (kind > 5.5) {
    float r = length(vec2(a, (s - 0.5) * 2.0));
    float strand = fhC(floor(vec2(atan(a, s - 0.5) * 9.0, sd * 50.0)));
    if (r > 0.55 + 0.45 * strand) discard;
    hw = 1.0;
  } else if (kind > 4.5 || (kind > 2.5 && kind < 3.5)) {
    // (a contour feather's or a covert's: broad, rounded, the covert longer and more pointed)
    hw = sqrt(max(0.0, s * (1.0 - s) * 4.0)) * (kind < 3.5 ? 1.0 - 0.35 * s * s : 0.85 + 0.15 * s);
    if (abs(a) > hw) discard;
  } else {
    float lead = a < 0.0 ? 0.62 - 0.25 * vMisc.x : 1.0;
    float notch = 1.0 - vMisc.x * 0.45 * smoothstep(0.45, 0.7, s);
    hw = lead * notch * smoothstep(0.0, 0.1, s) * sqrt(max(0.0, 1.0 - pow(max(0.0, s - 0.78) / 0.22, 2.0)));
    if (s < 0.05) hw = 0.08;
    if (abs(a) > hw) discard;
  }
  // wet: the barbs stuck together into strands (gaps between them, more the wetter); the down plastered
  float an = abs(a) / max(hw, 0.05);
  if (fWet > 0.05 && kind < 6.5) {
    float cl = fract(s * (flight ? 7.0 : 5.0) - an * 0.9 + sd * 3.0);
    if (an > 0.18 && cl > 1.0 - 0.42 * fWet * smoothstep(0.1, 0.6, an)) discard;
  }
  // the barbs (slanting out to the tip), the shaft
  float barb = 0.86 + 0.14 * smoothstep(0.0, 0.35, fract(s * (flight ? 46.0 : 24.0) - an * 2.2 + sd * 7.0));
  vec3 c = gl_FrontFacing ? vTop.rgb : vUnder.rgb;
  // bars across it (an owl's, a buzzard's, the barred tail)
  if (vUnder.w > 0.5) c = mix(c, c * 0.42, step(0.62, fract(s * vUnder.w + 0.2)) * 0.8 * step(0.12, s));
  float mode = floor(vTip.w / 2.0 + 0.001);
  float gloss = fract(vTip.w / 2.0) * 2.0;
  // its tip: darker (a gull's black wing tip), a pale fringe round its edge, or a pale spot near the tip
  float tipAt = vMisc.y;
  c = mix(c, vTip.rgb, smoothstep(tipAt, min(1.0, tipAt + 0.08), s) * (mode > 1.5 ? 0.0 : 1.0));
  if (mode > 0.5 && mode < 1.5) c = mix(c, vec3(dot(c, vec3(0.3)) * 1.6 + 0.04), 0.35 * smoothstep(0.75, 0.97, an) * smoothstep(0.2, 0.5, s));
  if (mode > 1.5) c = mix(c, vTip.rgb, smoothstep(0.22, 0.12, length(vec2(an * 0.6, s - 0.8))));
  // the shaft, paler; the barbs; the down at a contour feather's root, greyer
  float shaft = smoothstep(0.07, 0.0, abs(a)) * step(0.02, s);
  c = mix(c, c * 1.25 + 0.01, shaft * (kind < 5.5 ? 0.35 : 0.15));
  if (kind > 4.5 && kind < 5.5) c = mix(c, vec3(0.5, 0.48, 0.45) * 0.5 + c * 0.5, smoothstep(0.35, 0.0, s) * 0.6);
  c *= barb;
  // wet: darker
  c *= 1.0 - 0.5 * fWet;
  // a crow's, a starling's sheen: blue to purple to green by how the light falls (the barbules)
  if (gloss > 0.05) {
    vec3 V = normalize(vViewPosition);
    float f = 1.0 - abs(dot(normalize(vNormal), V));
    c += gloss * f * 0.06 * vec3(0.35 + 0.3 * sin(f * 9.0 + sd), 0.4 + 0.3 * sin(f * 9.0 + 2.1), 0.8);
  }
  diffuseColor.rgb = c;
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(0.82 - 0.35 * fract(vTip.w / 2.0) * 2.0, 0.32, fWet);`);
  });
  m.customProgramCacheKey = () => 'feather-card-v1';
  return m;
}

const PER = 260; // cards a bird at most (a big one at the full contour)
const _m = new THREE.Matrix4(), _f = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3(), _a = new THREE.Vector3(), _z = new THREE.Vector3(), _b = new THREE.Matrix4();
const _wind = {};
const _x1 = new THREE.Vector3(1, 0, 0);

/**
 * The feathers drawn: the pool of cards (one instanced draw) and the panel's state (uFx) on each bird
 * by its rung. Built by render/animals.js AnimalRenderer; update(world, figs, eye, dt, t, sim) after
 * the birds are posed.
 */
export class FeatherRenderer {
  constructor(parent) {
    this.parent = parent;
    this.tier = 'medium';
    this.T = FEATHER_DRAW.medium;
    this.U = { uTime: { value: 0 } };
    this.geo = cardGeometry();
    this.material = cardMaterial(this.U);
    this.mesh = null;
    this.slots = []; // the bird in each slot of PER cards
    this.stats = { birds: 0, cards: 0, shaded: 0, ms: 0 };
    this.alloc(this.T.birds);
  }
  /** The tier (render/quality.js TIER_SECTIONS.feathers). */
  setTier(name) {
    if (!FEATHER_DRAW[name]) return;
    this.tier = name;
    this.T = FEATHER_DRAW[name];
    if ((this.mesh?.userData.cap ?? 0) < this.T.birds * PER) this.alloc(this.T.birds);
    this.slots.length = 0;
  }
  alloc(birds) {
    const cap = Math.max(1, birds) * PER;
    if (this.mesh) {
      this.parent.remove(this.mesh);
      this.mesh.dispose?.();
    }
    const geo = this.geo.clone();
    const at = (name) => geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage));
    for (const k of ['aTop', 'aUnder', 'aTip', 'aMisc', 'aState']) at(k);
    const mesh = new THREE.InstancedMesh(geo, this.material, cap);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.name = 'feathers';
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.userData.cap = cap;
    cullDynamic(mesh, { pad: 0.05 });
    this.parent.add(mesh);
    this.mesh = mesh;
    this.slots.length = 0;
  }

  /** The cards and plumage of a bird F (built once, kept on it). */
  cardsOf(F, a) {
    if (F.featherCards && F.featherCards.contour === this.T.contour) return F.featherCards;
    const cards = featherLayout(F.species, F.B, F.L, F.half, this.T.contour).slice(0, PER);
    const pl = F.plumage ?? plumageOf(F.species, F.coat, F.pl ?? {}, { male: maleOf(a) });
    for (const c of cards) c.col = cardColours(pl, c);
    F.featherCards = { cards, contour: this.T.contour };
    return F.featherCards;
  }

  /** Write a bird's colours into its slot. */
  paint(slot, F, a) {
    const { cards } = this.cardsOf(F, a);
    const g = this.mesh.geometry;
    const A = { top: g.attributes.aTop.array, under: g.attributes.aUnder.array, tip: g.attributes.aTip.array, misc: g.attributes.aMisc.array };
    for (let i = 0; i < PER; i++) {
      const o = (slot * PER + i) * 4;
      const c = cards[i];
      if (!c) continue;
      const K = c.col;
      A.top.set([K.top[0], K.top[1], K.top[2], c.kind], o);
      A.under.set([K.under[0], K.under[1], K.under[2], K.bars ?? 0], o);
      // (mode × 2 + gloss: the fringe, a spot; the sheen)
      A.tip.set([K.tip[0], K.tip[1], K.tip[2], (K.mode ?? 0) * 2 + Math.min(0.99, K.gloss ?? 0)], o);
      A.misc.set([c.notch ?? 0, K.tipAt ?? 0.8, 0, (Math.sin(i * 12.9898 + slot * 78.233) * 43758.5453) % 1], o);
    }
    for (const k of ['aTop', 'aUnder', 'aTip', 'aMisc']) g.attributes[k].needsUpdate = true;
  }

  /**
   * Every frame, after the birds are posed: world (w.animals, w.coatSeason), figs (render/animals.js:
   * the animal's figure), eye (the camera), dt, t (s), sim (its weather: the air's temperature, the wind).
   */
  update(world, figs, eye, dt, t, sim = null) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    const T = this.T;
    this.U.uTime.value = t;
    const W = sim?.weather ?? world?.weather ?? {};
    const airT = world?.ambient ?? W.ambient ?? 15;
    const now = world?.time ?? t;
    const birds = [];
    for (const [a, F] of figs) {
      if (F.kind !== 'bird' || FEATHERLESS.has(F.species) || !F.root.visible) continue;
      const d = eye ? Math.hypot(eye.x - a.p[0], eye.y - a.p[1], eye.z - a.p[2]) : 0;
      // the state of its feathers (only for the near ones: past the shading's reach it is not seen)
      const rung = featherRung(d, F.L, T);
      if (rung < 2) {
        const st = (F.feather ??= featherState());
        const w = sim || world ? windAt(sim ?? { world, weather: W }, a.p[0], a.p[1] + 0.5, a.p[2], _wind, { gusts: true }).speed : 0;
        featherStep(st, { dt, wind: w, air: !!a.air, T: airT, wet: a.wx?.wet ?? 0, hurtT: a.hurtT ?? null, now, preen: a.anim === 'preen', asleep: !!a.asleep, alarm: a.anim === 'alert' || (a.air && a.flight?.kind === 'wheel'), folded: (F.wings?.[0]?.mats?.[0]?.userData?.U?.uFold?.value ?? 1) > 0.5, shake: (a.wx?.shake ?? 0) > 0 });
        birds.push({ a, F, d, L: F.L });
      }
      this.fx(F, rung, F.feather);
    }
    // the card birds: the nearest within reach
    const pick = pickCardBirds(birds, T);
    const keep = new Set(pick.map((e) => e.F));
    for (const e of birds) if (!keep.has(e.F)) this.fx(e.F, 1, e.F.feather);
    let n = 0;
    const cap = this.mesh.userData.cap / PER;
    pick.length = Math.min(pick.length, cap);
    const S = this.mesh.geometry.attributes.aState.array;
    const M = this.mesh.instanceMatrix.array;
    pick.forEach((e, slot) => {
      const { F, a } = e;
      if (this.slots[slot] !== F || F.featherCards?.contour !== T.contour) {
        this.slots[slot] = F;
        this.paint(slot, F, a);
      }
      this.fx(F, 0, F.feather);
      F.root.updateMatrixWorld(true);
      const cards = F.featherCards.cards;
      const st = F.feather;
      const fr = this.frames(F);
      for (let i = 0; i < PER; i++) {
        const o = slot * PER + i;
        const c = cards[i];
        if (!c || !this.cardMatrix(F, c, st, _m, fr)) {
          _m.makeScale(0, 0, 0);
        }
        _m.toArray(M, o * 16);
        S[o * 4] = st.wet;
        S[o * 4 + 1] = c ? st.ruffle * (c.kind === KIND.contour || c.kind === KIND.down ? 1 : c.kind === KIND.covert ? 0.6 : 0.25) : 0;
        S[o * 4 + 2] = 0;
        S[o * 4 + 3] = 0;
      }
      n = (slot + 1) * PER;
    });
    this.slots.length = pick.length;
    this.mesh.count = n;
    if (n > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.mesh.geometry.attributes.aState.needsUpdate = true;
    }
    this.mesh.visible = n > 0;
    this.stats.birds = pick.length;
    this.stats.cards = pick.reduce((s, e) => s + e.F.featherCards.cards.length, 0);
    this.stats.shaded = birds.length;
    this.stats.ms = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
    return this.stats;
  }

  /** The panel's state on a bird by its rung (render/animals.js featherMaterial uFx: cards, wet, fluff, ruffle). */
  fx(F, rung, st) {
    const mats = (F.featherMats ??= collectFeatherMats(F));
    for (const m of mats) {
      const v = m.userData.U?.uFx?.value;
      if (!v) continue;
      if (rung >= 2 || !st) v.set(0, 0, 0, 0);
      else v.set(rung === 0 ? 1 : 0, st.wet, st.fluff, st.ruffle);
    }
    // fluffed up: the body rounder
    if (F.bodyM) F.bodyM.scale.setScalar(1 + 0.14 * (rung < 2 && st ? st.fluff : 0));
  }

  /**
   * A card's matrix in the world now (its bone's frame, the fold, the spread, the lift), into out; false: not
   * drawn. Its matrix in its bone's frame is kept (c.lm) while what shapes it (the fold, the spread, the arm's
   * and hand's scale, the fluff, the ruffle, the wet: a key in steps of 1/40) stays: a frame is then one product.
   */
  cardMatrix(F, c, st, out, frames = null) {
    const fr = frames ?? this.frames(F);
    const fold = st.fold;
    const q40 = (x) => Math.round(x * 40);
    let frame, key;
    const w = c.bone === 'arm' || c.bone === 'hand' ? F.wings[c.sgn > 0 ? 0 : 1] : null;
    if (c.bone === 'arm') (frame = fr.shoulder[c.sgn > 0 ? 0 : 1]), (key = q40(fold) + 64 * q40(w.arm.scale.x) + 4096 * q40(w.arm.scale.z));
    else if (c.bone === 'hand') (frame = fr.hand[c.sgn > 0 ? 0 : 1]), (key = q40(fold) + 64 * q40(w.handM.scale.z));
    else if (c.bone === 'tail') (frame = fr.tail), (key = q40(fold) + 64 * q40(F.tail.scale.x));
    else (frame = fr.body), (key = q40(st.fluff) + 64 * q40(st.ruffle) + 4096 * q40(st.wet));
    if (!frame) return false;
    if (c.lk !== key) {
      c.lk = key;
      c.show = this.localMatrix(F, c, st, (c.lm ??= new THREE.Matrix4()), w);
    }
    if (!c.show) return false;
    out.multiplyMatrices(frame, c.lm);
    return true;
  }

  /** The frames of a bird's bones in the world now: its shoulders, its hands, the tail (unscaled), the body. */
  frames(F) {
    const f = (F.featherFrames ??= { shoulder: [new THREE.Matrix4(), new THREE.Matrix4()], hand: [new THREE.Matrix4(), new THREE.Matrix4()], tail: new THREE.Matrix4(), body: new THREE.Matrix4() });
    F.wings.forEach((w, k) => {
      f.shoulder[k].copy(w.shoulder.matrixWorld);
      f.hand[k].copy(w.hand.matrixWorld);
    });
    _b.compose(F.tail.position, F.tail.quaternion, _s.set(1, 1, 1));
    f.tail.multiplyMatrices(F.body.matrixWorld, _b);
    f.body.copy(F.body.matrixWorld);
    return f;
  }

  /** A card's matrix in its bone's frame (see cardMatrix); false: not drawn now. */
  localMatrix(F, c, st, out, w) {
    const fold = st.fold;
    if (c.bone === 'arm' || c.bone === 'hand') {
      // folded, the flight feathers turn to lie along the wing as it lies along the back (its span
      // points back then), their roots drawn together, the primaries stacked under the tertials
      if (c.bone === 'arm') _p.set(c.x * w.arm.scale.x, c.y, c.z * w.arm.scale.z);
      else _p.set(c.x * (1 - 0.8 * fold), c.y, c.z * w.handM.scale.z);
      _e.set(c.pitch + (c.kind === KIND.covert ? 0.02 : 0), lerp(c.yaw, c.yawFold, fold), 0, 'YXZ');
      _q.setFromEuler(_e);
      const shorter = c.kind === KIND.primary ? 1 - 0.22 * fold : 1;
      _s.set(c.wid * (1 - 0.3 * fold), c.len * shorter, c.len * shorter);
    } else if (c.bone === 'tail') {
      const spread = F.tail.scale.x;
      _p.set(c.x * spread, c.y, c.z);
      _e.set(c.pitch, c.yaw * spread * (1 - 0.6 * fold), 0, 'YXZ');
      _q.setFromEuler(_e);
      _s.set(c.wid, c.len, c.len);
    } else {
      // the body: tangent to it, pointing back; lifted by the fluff and the ruffle (the down under them, seen
      // when they lift)
      const grow = 1 + 0.14 * st.fluff;
      _p.set(c.x * grow, c.y * grow, c.z * grow);
      if (!c.q0) {
        _n.fromArray(c.nrm);
        _z.set(0, 0, 1).addScaledVector(_n, -_n.z);
        if (_z.lengthSq() < 1e-6) _z.set(0, 1, 0);
        _z.normalize();
        _a.crossVectors(_n, _z).normalize();
        _b.makeBasis(_a, _n, _z);
        c.q0 = new THREE.Quaternion().setFromRotationMatrix(_b);
      }
      _n.fromArray(c.nrm);
      const down = c.kind === KIND.down;
      const lift = down ? 0.9 : 0.1 + 0.55 * st.fluff + 0.35 * st.ruffle * (0.5 + 0.5 * Math.sin(c.k * 17 + c.x * 300)) - 0.08 * st.wet;
      _q.setFromAxisAngle(_x1, lift).premultiply(c.q0);
      const show = down ? Math.min(1, 0.6 * st.ruffle + 0.3 * st.fluff) * (1 - 0.6 * st.wet) : 1;
      if (show <= 0.05) return false;
      _s.set(c.wid * show, c.len * show, c.len * show);
      _p.addScaledVector(_n, down ? -0.02 * F.L : 0.004 * F.L);
    }
    out.compose(_p, _q, _s);
    return true;
  }
}

/** A bird's feather materials (its merged one, or each part's). */
function collectFeatherMats(F) {
  const out = new Set();
  F.root.traverse((o) => {
    if (o.isMesh && o.material?.userData?.feather) out.add(o.material);
  });
  for (const w of F.wings ?? []) for (const m of w.mats ?? []) if (m?.userData?.feather) out.add(m);
  return [...out];
}
