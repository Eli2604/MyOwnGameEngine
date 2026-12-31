import * as THREE from 'three';
import { matUnique } from './materials.js';
import { cullDynamic } from './culling.js';
import { tiersOf } from './quality.js';
import { patchShader } from './shaderPatch.js';
import { windAt } from '../sim/wind.js';
import { chillOf } from '../sim/bodyWeather.js';
import { FUR_FRAG_COLOUR, FUR_FRAG_LIGHT, CREATURE_WX } from './furShade.js';
import { normalizeTracts, tractsFor, featherCoat, featherOcclusion, occlusionTable, occlusionAt, TRACT_DEFAULTS, hexLinear, featherAmbient, rootCover, featherJitter, FEATHER_AO, FEATHER_JITTER, FEATHER_IRI, FEATHER_TRACE } from '../sim/featherCoat.js';
import { featherTractsOf, loadSpeciesPresets } from '../sim/groomPresets.js';
import { moultLength, shedBurst, shedCount, stepShed, FEATHER_SHED } from '../sim/featherMoult.js';
import { BIRD_PREEN } from '../sim/birdLife.js';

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
  splitHit: 0.8, // a hit: the barbules unhooked, the vanes split open (render: gaps between the barbs)
  splitLand: 0.12, // a hard landing's
  zip: 25, // s: the splits zipped up again (the barbules re-hooking as the bird moves)
  zipPreen: 2.5, // s: as fast while it preens (drawing each feather through its beak)
};

/**
 * A new state: ruffle 0..1+, wet 0..1, fluff 0..1, fold 0..1 (eased), split 0..1 (the vanes open
 * between their barbs), the wind's way through it (wdx, wdz: in the bird's own frame, x to its left,
 * z forward; windK 0..1 how hard), the last seen.
 */
export const featherState = () => ({ ruffle: 0, kick: 0, wet: 0, fluff: 0, fold: 1, split: 0, wdx: 0, wdz: 0, windK: 0, air: null, hurtT: null, wind: 0, phase: Math.random() * TAU });

/**
 * One step of a bird's feathers. inp: { dt, wind (m/s where it is), windDir ([x, z] the way it
 * blows in the bird's own frame, unit), air (in flight), T (°C), wet (0..1: a.wx.wet), hurtT (its
 * last hit's time), now, preen, asleep, alarm, folded, shake }.
 */
export function featherStep(st, inp) {
  const F = FEATHER_FX;
  const dt = Math.max(0, inp.dt ?? 0);
  const wind = Math.max(0, inp.wind ?? 0);
  // force: a landing, a hit, a gust, the shake
  if (st.air === true && inp.air === false) (st.kick += F.land), (st.split = Math.min(1, (st.split ?? 0) + F.splitLand));
  st.air = !!inp.air;
  if (inp.hurtT != null && inp.hurtT !== st.hurtT) {
    if (st.hurtT != null || (inp.now ?? 0) - inp.hurtT < 1) (st.kick += F.hit), (st.split = Math.min(1, (st.split ?? 0) + F.splitHit));
    st.hurtT = inp.hurtT;
  }
  // the splits zip up again, fast while it preens
  st.split = (st.split ?? 0) * Math.exp(-dt / (inp.preen ? F.zipPreen : F.zip));
  // the wind's way through it (eased: it parts them downwind, lifts them where it gets under them)
  const wk = clamp01(wind / F.windK) * (inp.air ? F.airSleek : 1);
  st.windK = (st.windK ?? 0) + (wk - (st.windK ?? 0)) * Math.min(1, dt / 0.4);
  if (inp.windDir && wind > 0.2) {
    const e = Math.min(1, dt / 0.6);
    st.wdx = (st.wdx ?? 0) + (inp.windDir[0] - (st.wdx ?? 0)) * e;
    st.wdz = (st.wdz ?? 0) + (inp.windDir[1] - (st.wdz ?? 0)) * e;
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
 * The plumage of a bird: its coat (library/models/animal.json COATS) with what its feathers wear on top,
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
    back: base, under: belly, breast: belly, head: base, nape: mane, throat: belly, cheek: null,
    // the underwing's coverts; iridescence (structural colour: iri 0..1 on its feathers, iriHue the film's
    // hue; neckIri on the neck and nape, tailIri on the tail alone: a cock's sickles)
    underC: mixC(belly, base, 0.5), iri: 0, iriHue: 0.6, neckIri: 0, neckHue: 0.35, tailIri: 0,
  };
  switch (coatName) {
    // (the Falklands' birds, WP-FALKLANDS2: the gentoo black above and white below, its white cheek patch; the upland
    // gander white-headed, barred black on his grey back; the goose brown, barred)
    case 'gentoo':
      Object.assign(P, { flight: base, flightU: belly, tip: base, covert: base, tail: base, tailTip: base, back: base, head: base, nape: base, throat: base, cheek: mane, breast: belly, under: belly, underC: belly });
      break;
    // (WP-SEABIRDS: both with the white forewing, the black primaries and the dark green speculum of their wing)
    case 'uplandGander':
      Object.assign(P, { flight: stripe, tip: stripe, bars: 5, barC: stripe, covert: belly, back: base, head: mane, nape: mane, throat: mane, breast: belly, under: belly, underC: belly, spec: C(0.02, 0.07, 0.04), specTip: stripe, specIri: 0.6, specHue: 0.36 });
      break;
    case 'uplandGoose':
      Object.assign(P, { flight: stripe, tip: stripe, covert: belly, bars: 5, barC: stripe, head: mane, nape: mane, breast: mixC(belly, stripe, 0.2), under: belly, underC: belly, spec: C(0.02, 0.07, 0.04), specTip: stripe, specIri: 0.6, specHue: 0.36 });
      break;
    case 'crow':
      Object.assign(P, { flight: base, flightU: mulC(base, 1.3), tip: base, tail: base, tailTip: base, gloss: 0.9, under: mulC(base, 1.1), breast: base, head: base, nape: base, throat: base, underC: mulC(base, 1.2), iri: 0.45, iriHue: 0.62 });
      break;
    case 'gull':
      Object.assign(P, { flight: base, flightU: mixC(base, belly, 0.6), tip: stripe, spots: 1, spotC: belly, covert: base, tail: belly, tailTip: belly, back: base, under: belly, breast: belly, head: belly, nape: belly, throat: belly, underC: belly });
      // (its winter head: streaked grey-brown)
      if (winter > 0) P.nape = mixC(belly, C(0.42, 0.4, 0.38), 0.6 * winter);
      break;
    case 'pigeon':
      Object.assign(P, { flight: mulC(base, 0.78), flightU: mulC(belly, 1.1), tip: stripe, covert: base, covertTip: stripe, tail: mulC(base, 0.9), tailTip: stripe, gloss: 0.35, nape: mane, head: mulC(base, 0.82), underC: mulC(belly, 1.1), neckIri: 1, neckHue: 0.32 });
      break;
    case 'goldenEagle':
      Object.assign(P, { flight: mulC(base, 0.8), flightU: mixC(base, C(0.4, 0.36, 0.3), 0.4), tip: stripe, bars: 6, barC: mulC(base, 0.55), covert: mixC(base, mane, 0.25), tail: mulC(base, 0.9), tailTip: stripe, fringe: 0.6, fringeC: mixC(base, mane, 0.6), nape: mane, head: mixC(base, mane, 0.5), breast: mulC(base, 0.9), under: mulC(base, 0.85), throat: base, underC: mixC(base, C(0.3, 0.24, 0.17), 0.3) });
      break;
    case 'buzzard':
      Object.assign(P, { flight: mulC(base, 0.9), flightU: mane, tip: stripe, bars: 8, barC: mixC(stripe, mane, 0.35), covert: base, tail: mulC(base, 1.1), tailTip: stripe, fringe: 0.5, fringeC: mixC(base, mane, 0.5), breast: mixC(belly, base, 0.35), under: belly, throat: belly, underC: mixC(mane, stripe, 0.3) });
      break;
    case 'tawnyOwl':
      Object.assign(P, { flight: base, flightU: mane, tip: mixC(base, stripe, 0.4), bars: 7, barC: stripe, covert: base, covertTip: mane, tail: base, tailTip: mixC(base, stripe, 0.4), fringe: 0.7, fringeC: mane, breast: belly, under: mane, head: base, nape: base, throat: belly, underC: mane });
      break;
    case 'robin':
      Object.assign(P, { flight: mulC(base, 0.9), flightU: mixC(base, C(0.55, 0.5, 0.42), 0.5), tip: mulC(base, 0.6), covert: base, covertTip: mixC(base, C(0.6, 0.45, 0.25), 0.4), tail: base, tailTip: mulC(base, 0.7), fringe: 0.25, breast: belly, under: C(0.62, 0.6, 0.55), throat: belly, head: base, nape: base });
      break;
    case 'greatTit':
      Object.assign(P, { flight: stripe, flightU: C(0.25, 0.27, 0.3), tip: mulC(stripe, 0.6), covert: mixC(stripe, base, 0.3), covertTip: C(0.82, 0.82, 0.78), tail: stripe, tailTip: mulC(stripe, 0.7), outerTail: C(0.8, 0.8, 0.76), fringe: 0.35, fringeC: C(0.6, 0.65, 0.6), breast: belly, under: belly, head: mane, nape: mane, throat: mane, cheek: C(0.86, 0.86, 0.82) });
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
      Object.assign(P, { flight: mulC(base, 1.4), flightU: mulC(base, 2), tip: base, covert: base, tail: base, tailTip: base, gloss: 1, fringe: 0.8, fringeC: C(0.45, 0.36, 0.22), breast: base, under: base, head: base, nape: base, throat: base, underC: mulC(base, 2.5), iri: 0.9, iriHue: 0.78, neckIri: 0.95, neckHue: 0.3 });
      // (the winter dress: each body feather tipped white or buff, the bill dark)
      if (winter > 0) Object.assign(P, { spots: winter, spotC: C(0.85, 0.82, 0.74) });
      break;
    case 'swallow':
      Object.assign(P, { flight: mulC(base, 1.2), flightU: C(0.05, 0.05, 0.06), tip: base, covert: base, tail: base, tailTip: base, outerTail: null, gloss: 0.9, streamers: male ? 1 : 0.55, throat: mane, breast: belly, under: belly, head: base, nape: base, underC: belly, iri: 0.65, iriHue: 0.62 });
      break;
    case 'hen':
      Object.assign(P, { flight: mulC(base, 0.75), flightU: mulC(base, 0.9), tip: stripe, covert: base, tail: stripe, tailTip: stripe, fringe: 0.5, fringeC: mixC(base, C(0.75, 0.55, 0.3), 0.5), breast: mixC(base, belly, 0.4), under: belly, head: base, nape: mane, throat: base });
      break;
    case 'magpie':
      // (WP-BIRDS3: black and white; the wings blue with a green-blue sheen, the long tail green-bronze; white scapulars
      // over the folded wing: the small coverts, smallC; the white belly and flanks; the flight feathers white beneath)
      Object.assign(P, { flight: mulC(base, 1.3), flightU: mixC(belly, base, 0.35), tip: base, covert: base, smallC: belly, tail: mulC(base, 1.2), tailTip: base, gloss: 0.85, back: base, breast: base, under: belly, head: base, nape: base, throat: base, underC: mixC(belly, base, 0.2), iri: 0.25, iriHue: 0.6, wingIri: 0.85, wingHue: 0.58, tailIri: 1, tailHue: 0.42 });
      break;
    case 'mallard':
      // (the drake: the green head's film, a chestnut breast, grey flanks and back, the blue-purple speculum with its
      // white edges on the secondaries; white-edged pale tail)
      Object.assign(P, { flight: C(0.2, 0.19, 0.17), flightU: C(0.55, 0.55, 0.53), tip: C(0.12, 0.11, 0.1), covert: C(0.3, 0.29, 0.27), covertTip: C(0.85, 0.85, 0.83), tail: C(0.55, 0.55, 0.53), tailTip: C(0.8, 0.8, 0.78), gloss: 0.5, back: base, breast: C(0.24, 0.085, 0.035), under: belly, head: mane, nape: mane, throat: mane, underC: C(0.75, 0.75, 0.73), spec: C(0.02, 0.03, 0.12), specTip: C(0.85, 0.85, 0.83), specIri: 0.95, specHue: 0.68, headIri: 1, headHue: 0.36 });
      break;
    case 'mallardHen':
      // (the duck: mottled brown, each feather fringed buff, the same speculum)
      Object.assign(P, { flight: mulC(base, 0.9), flightU: C(0.5, 0.48, 0.44), tip: stripe, covert: base, covertTip: C(0.82, 0.8, 0.76), tail: mulC(base, 1.1), tailTip: C(0.55, 0.45, 0.32), fringe: 0.7, fringeC: C(0.55, 0.42, 0.25), back: base, breast: belly, under: mixC(belly, C(0.45, 0.38, 0.28), 0.4), head: mane, nape: mane, throat: mixC(belly, C(0.5, 0.42, 0.3), 0.5), underC: C(0.7, 0.68, 0.64), spec: C(0.02, 0.03, 0.12), specTip: C(0.85, 0.85, 0.83), specIri: 0.85, specHue: 0.68 });
      break;
    case 'rooster':
      Object.assign(P, { flight: C(0.03, 0.025, 0.02), flightU: C(0.05, 0.04, 0.03), tip: C(0.02, 0.02, 0.02), covert: base, covertTip: mane, tail: C(0.012, 0.02, 0.015), tailTip: C(0.01, 0.018, 0.012), gloss: 0.8, streamers: 1.4, back: base, breast: C(0.02, 0.02, 0.018), under: C(0.02, 0.02, 0.018), head: mane, nape: mane, throat: base, tailIri: 0.9, iriHue: 0.38 });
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
export function featherCounts(sp, T = null) {
  // (its entry's feather tracts, FEAT-334: sim/featherCoat.js; the tertials the build's)
  if (T) return { p: T.primaries.count, s: T.secondaries.count, t: 3, r: T.tail.count };
  if (sp === 'eagle' || sp === 'buzzard') return { p: 10, s: 14, t: 3, r: 12 };
  if (sp === 'songbird' || sp === 'swallow' || sp === 'starling') return { p: 9, s: 9, t: 3, r: 12 };
  if (sp === 'chicken') return { p: 10, s: 12, t: 3, r: 14 };
  if (sp === 'mallard') return { p: 10, s: 14, t: 3, r: 16 };
  return { p: 10, s: 11, t: 3, r: 12 };
}

/**
 * The cards of a bird (in metres, in its bones' frames): its build (render/animals.js BUILDS) B, its
 * length L, half its span (to the wing tip) half; contour 0..1 (how many body feathers: the tier's).
 * extra (the tier's `head`): the small feathers too: the lesser and median coverts over the arm and the
 * hand's leading edge (the panel's stepped shoulder under them hidden), the underwing's coverts, the
 * head's and the neck's contour feathers.
 * Each card: { kind, bone ('arm', 'hand', 'tail', 'body', 'head', 'neck'), sgn (its wing's side), x, y, z
 * (its root), yaw (spread), yawFold, pitch, roll (π: under the wing, its top facing down), len, wid, k
 * (0..1: where in its row), region ('body', 'head', 'neck'), nrm, up, front (a contour feather's), dir0 (a neck feather's
 * way, neckFeather) }. geo: { neckAt (the neck in the body's frame, m), headAt (the head's centre in the neck's) } (neckOf).
 */
export function featherLayout(sp, B, L, half, contour = 1, extra = false, T = null, geo = {}) {
  const n = featherCounts(sp, T);
  const cards = [];
  const aLen = half * 0.42, hLen = half * 0.58;
  const armC = B.arm * L, handC = B.hand * L, tip = B.tipK;
  const leadA = (u) => 0.05 * L * (1 - u * 0.3), trailA = (u) => -armC * (1 - 0.1 * u);
  const leadH = (u) => 0.035 * L * (1 - u) - u * u * handC * 0.25 * tip;
  const trailH = (u) => -handC * (1 - 0.1 * u) * (1 - tip * u ** 2.2) - u * u * handC * 0.25 * tip;
  // (a penguin's flippers, WP-SEABIRDS: no flight feathers, no coverts in rows: their small scale-like feathers the panel's)
  for (const sgn of B.flipper ? [] : [1, -1]) {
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
      if (i % 2 === 0) cards.push({ kind: KIND.covert, bone: 'hand', sgn, x: sgn * u * hLen, y: 0.006 * L, z: zl + 0.08 * (zt - zl), yaw: -sgn * ang * 0.8, yawFold: -sgn * 1.4, pitch: 0.03, len: 0.36 * handC, wid: Math.min((hLen / n.p) * 1.25, 0.36 * handC * 0.55), k });
    }
    // the secondaries along the arm, pointing back; the tertials at its root over them
    for (let i = 0; i < n.s; i++) {
      const k = i / (n.s - 1);
      const u = 0.06 + 0.9 * (1 - k);
      const zl = leadA(u), zt = trailA(u);
      const root = zl + 0.3 * (zt - zl);
      cards.push({ kind: KIND.secondary, bone: 'arm', sgn, x: sgn * u * aLen, y: 0.0012 * L * i, z: root, yaw: -sgn * 0.04 * (1 - k), yawFold: -sgn * (1.38 + 0.04 * k), pitch: 0.02, len: (root - zt) * 1.06 + 0.03 * armC, wid: (aLen / n.s) * 2.2, k });
      // the greater coverts: a row over their roots
      cards.push({ kind: KIND.covert, bone: 'arm', sgn, x: sgn * u * aLen, y: 0.006 * L, z: zl + 0.1 * (zt - zl), yaw: -sgn * 0.04, yawFold: -sgn * 1.4, pitch: 0.03, len: 0.36 * armC, wid: Math.min((aLen / n.s) * 1.3, 0.36 * armC * 0.55), k });
    }
    if (extra) {
      // the median and lesser coverts: rows over the arm's leading part, each row on top of the one behind,
      // smaller to the front; the marginal coverts along the hand's leading edge
      const m = Math.max(4, Math.round(n.s * 0.6));
      for (const [row, at, len, y] of [[0, 0.05, 0.24, 0.0085], [1, 0.0, 0.15, 0.011]])
        for (let i = 0; i < m; i++) {
          const k = i / (m - 1);
          const u = 0.08 + 0.86 * (1 - k) + (row ? 0.5 / m : 0);
          if (u > 0.99) continue;
          const zl = leadA(u), zt = trailA(u);
          const ln = len * armC * (1 - 0.2 * u);
          cards.push({ kind: KIND.covert, bone: 'arm', sgn, x: sgn * u * aLen, y: y * L, z: zl + at * (zt - zl), yaw: -sgn * 0.06, yawFold: -sgn * 1.4, pitch: 0.04, len: ln, wid: Math.min((aLen / m) * 1.5, ln * 0.6), k, small: 1 + row });
        }
      const mh = Math.max(3, Math.round(n.p * 0.6));
      for (let i = 0; i < mh; i++) {
        const k = i / (mh - 1);
        const u = 0.05 + 0.6 * k;
        const zl = leadH(u), zt = trailH(u);
        const ln = 0.2 * handC * (1 - 0.3 * k);
        cards.push({ kind: KIND.covert, bone: 'hand', sgn, x: sgn * u * hLen, y: 0.009 * L, z: zl + 0.02 * (zt - zl), yaw: -sgn * 0.3 * k, yawFold: -sgn * 1.4, pitch: 0.04, len: ln, wid: Math.min((hLen / mh) * 1.2, ln * 0.6), k, small: 2 });
      }
      // the underwing's coverts: rows under the arm and the hand, their top facing down
      for (let i = 0; i < m; i++) {
        const k = i / (m - 1);
        const u = 0.06 + 0.9 * (1 - k);
        const zl = leadA(u), zt = trailA(u);
        for (const [at, len] of [[0.02, 0.42], [0.0, 0.22]]) {
          const ln = len * armC;
          cards.push({ kind: KIND.covert, bone: 'arm', sgn, x: sgn * u * aLen, y: -0.006 * L, z: zl + at * (zt - zl), yaw: -sgn * 0.05, yawFold: -sgn * 1.4, pitch: -0.03, roll: Math.PI, len: ln, wid: Math.min((aLen / m) * 1.5, ln * 0.6), k, under: 1 });
        }
      }
      for (let i = 0; i < mh; i++) {
        const k = i / (mh - 1);
        const u = 0.05 + 0.7 * k;
        const zl = leadH(u), zt = trailH(u);
        const ln = 0.32 * handC * (1 - 0.3 * k);
        cards.push({ kind: KIND.covert, bone: 'hand', sgn, x: sgn * u * hLen, y: -0.005 * L, z: zl + 0.03 * (zt - zl), yaw: -sgn * 0.5 * k, yawFold: -sgn * 1.4, pitch: -0.03, roll: Math.PI, len: ln, wid: Math.min((hLen / mh) * 1.3, ln * 0.6), k, under: 1 });
      }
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
  const rows = Math.round(3 + 5 * contour), around = Math.max(3, Math.round((6 + 10 * contour) * (T ? (T.back.count + T.breast.count) / (8 * 16) : 1)));
  // (the body's egg its figure's: a penguin's spindle, a goose's heavy body, WP-SEABIRDS; the others' 0.11, 0.105, 0.27 × L)
  const BR = B.body ?? [0.11, 0.105, 0.27], EK = B.egg ?? [0.35, 0.05];
  const rx = BR[0] * L, ry = BR[1] * L, rz = BR[2] * L;
  if (contour > 0)
    for (let j = 0; j < rows; j++) {
      const zn = lerp(0.72, -0.7, j / Math.max(1, rows - 1));
      for (let i = 0; i < around; i++) {
        const ph = ((i + (j % 2) * 0.5) / around) * TAU;
        const s = Math.sqrt(Math.max(0, 1 - zn * zn));
        const kz = zn < 0 ? 1 + EK[0] * zn : 1 + EK[1] * zn;
        const x = Math.cos(ph) * s * rx * kz, y = Math.sin(ph) * s * ry * kz, z = zn * rz;
        // (the surface's normal, about)
        const nrm = new THREE.Vector3(x / (rx * rx), y / (ry * ry), z / (rz * rz)).normalize();
        cards.push({ kind: KIND.contour, bone: 'body', sgn: 1, x, y, z, nrm: [nrm.x, nrm.y, nrm.z], len: 0.13 * L * (1 - 0.25 * Math.abs(zn)), wid: 0.11 * L, k: j / Math.max(1, rows - 1), up: nrm.y, front: zn, region: 'body' });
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
    cards.push({ kind: KIND.down, bone: 'body', sgn: 1, x, y, z, nrm: [nrm.x, nrm.y, nrm.z], len: 0.09 * L, wid: 0.09 * L, k: i / Math.max(1, downs - 1), up: nrm.y, front: zn, region: 'body' });
  }
  // (none on a penguin's sleek head, B.headCards false: its markings the figure's, WP-SEABIRDS)
  if (extra && contour > 0 && B.headCards !== false) {
    // the head's small feathers: rows over its egg (render/animals.js buildBird: hr × 0.95, 1, 1.15; its figure's
    // headK), pointing back, none over the eyes or the beak's root
    const HK = B.headK ?? [0.95, 1, 1.15];
    const hr = (B.head ?? 0.07) * L, hx = hr * HK[0], hy = hr * HK[1], hz = hr * HK[2];
    const eyes = [[0.78 * hr, 0.25 * hr, 0.45 * hr], [-0.78 * hr, 0.25 * hr, 0.45 * hr]];
    const hRows = Math.round(3 + 2 * contour), hAround = Math.round(7 + 4 * contour);
    for (let j = 0; j < hRows; j++) {
      const zn = lerp(0.72, -0.5, j / Math.max(1, hRows - 1)); // (not round the back's pole: a card there would stand out; the neck's rings lie there)
      for (let i = 0; i < hAround; i++) {
        const ph = ((i + (j % 2) * 0.5) / hAround) * TAU;
        const s = Math.sqrt(Math.max(0, 1 - zn * zn));
        const x = Math.cos(ph) * s * hx, y = Math.sin(ph) * s * hy, z = zn * hz;
        if (eyes.some((e) => Math.hypot(x - e[0], y - e[1], z - e[2]) < 0.42 * hr)) continue;
        if (zn > 0.55 && y < 0.25 * hr) continue;
        const nrm = new THREE.Vector3(x / (hx * hx), y / (hy * hy), z / (hz * hz)).normalize();
        cards.push({ kind: KIND.contour, bone: 'head', sgn: 1, x, y, z, nrm: [nrm.x, nrm.y, nrm.z], len: 0.5 * hr, wid: 0.42 * hr, k: j / Math.max(1, hRows - 1), up: nrm.y, front: zn, side: Math.abs(nrm.x), region: 'head' });
      }
    }
    // the neck: two rings between the head and the breast (the neck's frame), each feather laid back down the neck to
    // the body's shoulder (WP-FEATHERS2, the crown's stray feathers: the rings' top ones rose from inside the head's egg
    // and, flared up and back, stood out through the back of the crown; now none is rooted inside the head, its root
    // moved back along its way to the egg's surface, under the crown's rear row, and its way follows the nape down
    // to the back, not up)
    const nAround = Math.round(7 + 3 * contour);
    const nk = neckOf(L, hr, { ...geo, headAt: geo.headAt ?? (B.headAt ? [0, B.headAt[0] * L, B.headAt[1] * L] : undefined), headK: HK, bodyR: [rx, ry, rz] });
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < nAround; i++) {
        const ph = ((i + j * 0.5) / nAround) * TAU;
        const r = (0.075 - 0.012 * j) * L;
        const f = neckFeather([Math.cos(ph) * r, Math.sin(ph) * r * 0.95 + 0.02 * L * j, 0.03 * L * j], ph, 0.085 * L, nk);
        if (!f) continue;
        cards.push({ kind: KIND.contour, bone: 'neck', sgn: 1, x: f.root[0], y: f.root[1], z: f.root[2], nrm: f.nrm, dir0: f.dir, len: f.len, wid: 0.06 * L, k: j, up: f.nrm[1], front: 0.8, region: 'neck' });
      }
  }
  for (const c of cards) c.tract = tractOfCard(c);
  if (T) scaleToTracts(cards, T, L);
  return cards;
}

/**
 * Where the head and the body lie in the neck's frame (render/animals.js: the head's centre poseBird's head.position
 * (0, 0.05, 0.05) × L, its egg hr × 0.95, 1, 1.15; the neck at geo.neckAt in the body's frame, its figure's, about
 * (0, 0.06, 0.2) × L; the body's egg rx, ry, rz 0.11, 0.105, 0.27 × L).
 */
export function neckOf(L, hr, geo = {}) {
  const at = geo.neckAt ?? [0, 0.06 * L, 0.2 * L];
  const h = geo.headAt ?? [0, 0.05 * L, 0.05 * L];
  const HK = geo.headK ?? [0.95, 1, 1.15];
  return { head: h, hR: [hr * HK[0], hr * HK[1], hr * HK[2]], body: [-at[0], -at[1], -at[2]], bR: geo.bodyR ?? [0.11 * L, 0.105 * L, 0.27 * L] };
}
/** Where p lies in an egg (centre c, radii R): 1 on its surface. */
const eggR = (p, c, R) => Math.hypot((p[0] - c[0]) / R[0], (p[1] - c[1]) / R[1], (p[2] - c[2]) / R[2]);
/**
 * A neck feather (WP-FEATHERS2): from its place on the ring p (the neck's frame) at angle ph round it, len long: its way
 * laid down the neck to the body's egg (to the body's surface about 0.8 × len behind it), its root moved back along it
 * out of the head's egg (to 1.04 of it: under the crown's rear row), shortened by as much; none if under half is left.
 * → { root, dir, nrm, len } or null.
 */
export function neckFeather(p, ph, len, nk) {
  const { head, hR, body, bR } = nk;
  // (the body's surface at the same angle round, ~0.8 × len behind the ring: its way down the nape, the sides, the throat)
  const zn = Math.max(-0.95, Math.min(0.95, (p[2] - 0.8 * len - body[2]) / bR[2]));
  const s = Math.sqrt(1 - zn * zn);
  const tg = [body[0] + Math.cos(ph) * s * bR[0], body[1] + Math.sin(ph) * s * bR[1], body[2] + zn * bR[2]];
  let d = [tg[0] - p[0], tg[1] - p[1], tg[2] - p[2]];
  let dl = Math.hypot(...d);
  if (dl < 1e-9 || d[2] / dl > -0.3) (d = [0, 0, -1]), (dl = 1);
  d = d.map((v) => v / dl);
  // (out of the head's egg along it: |p + t d − c| / R = 1.04)
  let t = 0;
  const E = 1.04;
  if (eggR(p, head, hR) < E) {
    const q = [0, 1, 2].map((k) => (p[k] - head[k]) / hR[k]), v = [0, 1, 2].map((k) => d[k] / hR[k]);
    const a = v[0] * v[0] + v[1] * v[1] + v[2] * v[2], b = 2 * (q[0] * v[0] + q[1] * v[1] + q[2] * v[2]), c = q[0] * q[0] + q[1] * q[1] + q[2] * q[2] - E * E;
    t = (-b + Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a);
  }
  if (len - t < 0.5 * len) return null;
  // (its face: out from the neck, square to its way)
  const rad = [Math.cos(ph), Math.sin(ph), 0];
  const rd = rad[0] * d[0] + rad[1] * d[1];
  let n = [rad[0] - rd * d[0], rad[1] - rd * d[1], -rd * d[2]];
  const nl = Math.hypot(...n) || 1;
  n = n.map((v) => v / nl);
  return { root: [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t], dir: d, nrm: n, len: len - t };
}

/**
 * The feather tract a card is of (sim/featherCoat.js FEATHER_TRACTS; FEAT-334): its kind, a body feather by its side
 * (the back above, the breast below); the head's and the neck's, the down and the tertials none (no tract's numbers:
 * as they were).
 */
export function tractOfCard(c) {
  switch (c.kind) {
    case KIND.primary:
      return 'primaries';
    case KIND.secondary:
      return 'secondaries';
    case KIND.covert:
      return 'coverts';
    case KIND.tail:
      return 'tail';
    case KIND.contour:
      return c.region === 'body' ? ((c.up ?? 0) >= 0 ? 'back' : 'breast') : null;
    default:
      return null;
  }
}

/** Each tract's cards to its entry's mean length and width (× the bird's length L), their shapes kept. */
function scaleToTracts(cards, T, L) {
  const by = {};
  for (const c of cards) if (c.tract && !c.under && !c.small) (by[c.tract] ??= []).push(c);
  for (const [t, list] of Object.entries(by)) {
    const ml = list.reduce((a, c) => a + c.len, 0) / list.length, mw = list.reduce((a, c) => a + c.wid, 0) / list.length;
    const kl = (T[t].len * L) / ml, kw = (T[t].width * L) / mw;
    for (const c of cards) if (c.tract === t) (c.len *= kl), (c.wid *= kw);
  }
}

/**
 * A card's place in the stack (WP-FEATHERS2; rules coats.json feathers.layers, ao, jitter, iridescence by it): its tract,
 * or tertials, small (the lesser, median and marginal coverts), under (the underwing's), head, neck, down.
 */
export function cardKey(c) {
  if (c.kind === KIND.down) return 'down';
  if (c.region === 'head' || c.region === 'neck') return c.region;
  if (c.under) return 'under';
  if (c.small) return 'small';
  if (c.kind === KIND.tertial) return 'tertials';
  return c.tract ?? 'back';
}

/**
 * Each card's darkening by the layers over it (FEAT-334; WP-FEATHERS2: sim/featherCoat.js featherAmbient), spread and
 * folded: its ambient by its depth in the stack (the top's none, the down under all of it), and on the wing and the
 * tail the cover of the coat by the same tracts posed both ways (each card matched to its feather there: its tract,
 * side, bone, row, place along its row). The body's rows each alike (no bands: their roots' shade is the contact's,
 * the shader's); cover: how much of each from its root lies under the one in front (featherCoat.js rootCover).
 * → { spread: Float32Array, folded: Float32Array, cover: Float32Array }.
 */
export function cardOcclusion(cards, T, L, half) {
  const tables = [0, 1].map((fold) => {
    const F = featherCoat(T, { L, half }, { fold });
    return occlusionTable(F, featherOcclusion(F));
  });
  const out = { spread: new Float32Array(cards.length), folded: new Float32Array(cards.length), cover: new Float32Array(cards.length) };
  cards.forEach((c, i) => {
    const key = cardKey(c);
    out.cover[i] = rootCover(key);
    // (a tertial lies with the greater coverts over the secondaries; the small coverts on top of them, none over them)
    const tract = key === 'tertials' ? 'coverts' : key;
    const wing = c.bone === 'arm' || c.bone === 'hand' || c.bone === 'tail';
    // (the body's: the back's over the breast's blended round the flank by its up, no line along its side)
    if (key === 'back' || key === 'breast') {
      const u = clamp01(((c.up ?? 0) + 0.4) / 0.8);
      return void (out.spread[i] = out.folded[i] = lerp(featherAmbient('breast'), featherAmbient('back'), u * u * (3 - 2 * u)));
    }
    if (!wing || key === 'under' || key === 'small' || key === 'down') return void (out.spread[i] = out.folded[i] = featherAmbient(key));
    const q = { tract, side: c.bone === 'tail' ? 0 : Math.sign(c.sgn), bone: c.bone === 'tail' ? null : c.bone, row: 0, k: c.k };
    out.spread[i] = featherAmbient(key, occlusionAt(tables[0], q));
    out.folded[i] = featherAmbient(key, occlusionAt(tables[1], q));
  });
  return out;
}

/** A card's darkening (0..0.99) and its root's cover (0..1) in one number (aMore.z): cover × 100 whole + the darkening. */
export const packOcclusion = (occ, cover) => Math.round(clamp01(cover) * 100) + Math.min(0.99, Math.max(0, occ));
/** The shader's reading of it (FRAG_COLOUR): { occ, cover }. */
export const unpackOcclusion = (v) => ({ cover: Math.floor(v) / 100, occ: v - Math.floor(v) });

/**
 * Each feather its own (WP-FEATHERS2; sim/featherCoat.js featherJitter, the ranges in rules coats.json feathers.jitter):
 * its length (its width half as much), lift and yaw (a wing's or the tail's in its pitch and spread, folded half; a body
 * feather's lift and lean kept for its matrix: jLift, jYaw), shade (× its colours). seed: the bird's. In place.
 */
export function jitterCards(cards, seed = 0) {
  cards.forEach((c, i) => {
    const j = featherJitter(cardKey(c), seed, i);
    c.len *= 1 + j.len;
    c.wid *= 1 + 0.5 * j.len;
    c.shade = 1 + j.shade;
    if (BODY_BONES.has(c.bone)) (c.jLift = j.lift), (c.jYaw = j.yaw);
    else {
      const s = c.bone === 'tail' ? 1 : -Math.sign(c.sgn || 1);
      c.pitch = (c.pitch ?? 0) + j.lift * (c.under ? -1 : 1);
      c.yaw += s * j.yaw;
      c.yawFold += 0.5 * s * j.yaw;
    }
  });
  return cards;
}

/** A bird's tracts when its entry has none: its build's counts (featherCounts), the rest the defaults. */
export function defaultTracts(sp) {
  const n = featherCounts(sp);
  return { primaries: { count: n.p }, secondaries: { count: n.s }, tail: { count: n.r }, coverts: { count: TRACT_DEFAULTS.coverts.count } };
}

/** Which of the plumage's colours (plumageOf's feathers) a tract's colour is: its entry's colour stands for it. */
export const TRACT_PLUMAGE = { back: 'back', breast: 'breast', coverts: 'covert', primaries: 'flight', secondaries: 'flight', tail: 'tail' };
/** The bars a tract's cards have by the plumage (plumageOf's bars: the flight feathers', the tail's fewer, the breast's half). */
export const tractBarsOf = (P, tract) => (tract === 'primaries' || tract === 'secondaries' ? P.bars : tract === 'tail' ? (P.bars ? Math.round(P.bars * 0.8) : 0) : tract === 'breast' ? (P.bars ? Math.round(P.bars * 0.5) : 0) : 0);

/**
 * Each tract's tint: its entry's colour over the plumage's own (the male's summer dress, the entry's as written) per
 * channel, so a hen's, a winter dress and each card's shade within the tract keep theirs. → { tract: [r, g, b] }.
 */
function tractTints(T, plDefault) {
  const P = plDefault.feathers;
  const out = {};
  for (const [t, key] of Object.entries(TRACT_PLUMAGE)) {
    const c = hexLinear(T[t]?.colour);
    const d = P[key];
    out[t] = c && d ? c.map((x, i) => (d[i] > 0.004 ? Math.min(4, x / d[i]) : 1)) : [1, 1, 1];
  }
  return out;
}
/** A card's colours by its tract: tinted by the entry's colour, its bars the entry's (not under the wing). */
function tractColour(c, T, tint) {
  const t = c.tract;
  if (!t || c.under) return;
  const k = tint[t];
  const K = c.col;
  for (const f of ['top', 'under', 'tip']) K[f] = K[f].map((x, i) => x * k[i]);
  K.bars = T[t].bars;
}

/**
 * The colours of a card: { top, under, tip (rgb), bars, mode (0 tip, 1 fringe, 2 spot), gloss, tipAt,
 * iri (0..1: structural colour, a thin film's), hue (its film's), trans (0..1: light through the vane) }.
 * pl: plumageOf's.
 */
export function cardColours(pl, card) {
  const K = baseColours(pl, card);
  const P = pl.feathers;
  // iridescence: the whole bird's (a starling's, a crow's, a swallow's), the neck's (a pigeon's: the neck,
  // the nape and the breast's top), the tail's (a cock's sickles); where on the bird a film shows (WP-FEATHERS2, rules
  // coats.json feathers.iridescence.where: most on the head, the neck, the back and the coverts, little under the wing,
  // none on the down)
  let iri = P.iri ?? 0, hue = P.iriHue ?? 0.6;
  iri *= FEATHER_IRI.where[cardKey(card)] ?? 1;
  if (card.kind === KIND.down) iri = 0;
  // (WP-BIRDS3: the wing's own film, a magpie's; the speculum's on the secondaries, a mallard's; the tail's own hue)
  if (P.wingIri && card.kind <= KIND.covert && !card.under && !(card.small && P.smallC)) (iri = Math.max(iri, P.wingIri * (FEATHER_IRI.where[cardKey(card)] ?? 1))), (hue = P.wingHue ?? hue);
  if (P.specIri && card.kind === KIND.secondary) (iri = Math.max(iri, P.specIri)), (hue = P.specHue ?? hue);
  if (card.kind === KIND.tail && P.tailIri) (iri = Math.max(iri, P.tailIri)), (hue = P.tailHue ?? hue);
  const neck = card.region === 'neck' || (card.region === 'body' && (card.front ?? 0) > 0.45 && (card.up ?? 0) > -0.35) || (card.region === 'head' && (card.front ?? 0) < -0.3);
  if (neck && P.neckIri) (iri = Math.max(iri * 0.5, P.neckIri)), (hue = P.neckHue ?? hue);
  // (the head's and the neck's film all over: a drake's green head)
  if (P.headIri && (card.region === 'head' || card.region === 'neck')) (iri = Math.max(iri, P.headIri)), (hue = P.headHue ?? hue);
  K.iri = clamp01(iri);
  K.hue = hue;
  K.trans = TRANS[card.kind] * (card.region === 'head' || card.region === 'neck' ? 0.6 : 1);
  return K;
}
/** Light through a vane by its kind (primary, secondary, tertial, covert, tail, contour, down): thin flight feathers most. */
const TRANS = [1, 1, 0.9, 0.6, 0.85, 0.3, 0.15];

function baseColours(pl, card) {
  const P = pl.feathers;
  switch (card.kind) {
    case KIND.primary:
      return { top: P.flight, under: P.flightU, tip: P.tip, bars: P.bars, barC: P.barC, mode: P.spots && pl.feathers.spotC && card.k > 0.6 && !pl.winter ? 2 : P.fringe ? 1 : 0, gloss: P.gloss, tipAt: 0.7, spotC: P.spotC, fringeC: P.fringeC };
    case KIND.secondary:
    case KIND.tertial:
      // (a speculum: the secondaries' own colour and tip, a duck's)
      if (card.kind === KIND.secondary && P.spec) return { top: P.spec, under: P.flightU, tip: P.specTip ?? P.tip, bars: 0, barC: P.barC, mode: 0, gloss: P.gloss, tipAt: 0.85, spotC: P.spotC, fringeC: P.fringeC };
      return { top: card.kind === KIND.tertial ? mixC(P.flight, P.covert, 0.5) : P.flight, under: P.flightU, tip: P.tip, bars: P.bars, barC: P.barC, mode: P.fringe ? 1 : 0, gloss: P.gloss, tipAt: 0.85, spotC: P.spotC, fringeC: P.fringeC };
    case KIND.covert: {
      // (under the wing: its coverts' own colour, the side seen from below; the small ones over the arm plain)
      if (card.under) {
        const u = P.underC ?? P.flightU;
        return { top: u, under: mulC(u, 0.9), tip: u, bars: 0, barC: P.barC, mode: P.fringe ? 1 : 0, gloss: P.gloss * 0.5, tipAt: 1, spotC: P.spotC, fringeC: P.fringeC };
      }
      const small = card.small ? (P.smallC ?? mixC(P.covert, P.back, 0.3)) : P.covert;
      return { top: small, under: P.flightU, tip: card.small ? small : P.covertTip ?? P.covert, bars: 0, barC: P.barC, mode: P.fringe ? 1 : 0, gloss: P.gloss, tipAt: card.small ? 1 : P.covertTip ? 0.72 : 1, spotC: P.spotC, fringeC: P.fringeC };
    }
    case KIND.tail: {
      const outer = P.outerTail && card.outer > 0.8;
      return { top: outer ? P.outerTail : P.tail, under: outer ? P.outerTail : mixC(P.tail, P.flightU, 0.4), tip: P.tailTip, bars: P.bars ? Math.round(P.bars * 0.8) : 0, barC: P.barC, mode: P.fringe ? 1 : 0, gloss: P.gloss, tipAt: 0.82, spotC: P.spotC, fringeC: P.fringeC };
    }
    default: {
      const up = card.up ?? 0, front = card.front ?? 0;
      let c;
      if (card.region === 'head') {
        // the head: its crown and nape above and behind, the throat and the face below in front; a tit's white cheek
        c = mixC(P.throat, P.head, clamp01((up + 0.05) / 0.4 + clamp01(-front) * 0.8));
        if (front < -0.4 && up > 0) c = mixC(c, P.nape, 0.5);
        if (P.cheek && (card.side ?? 0) > 0.55 && up > -0.35 && up < 0.3 && front > -0.45) c = P.cheek;
      } else if (card.region === 'neck') c = mixC(P.throat, P.nape, clamp01((up + 0.2) / 0.5));
      else {
        // the body: the back above, the breast in front below, the belly; the nape and the throat at the front
        c = mixC(front > 0.2 ? P.breast : P.under, P.back, clamp01((up + 0.15) / 0.6));
        // (the nape on top at the front, the throat under it: not the breast between)
        if (front > 0.45 && up > 0.45) c = mixC(c, P.nape, clamp01((front - 0.45) / 0.25) * clamp01((up - 0.45) / 0.3));
        else if (front > 0.55 && up < -0.1) c = mixC(c, P.throat, clamp01((front - 0.55) / 0.2));
      }
      if (card.kind === KIND.down) c = mixC(c, C(0.45, 0.43, 0.4), 0.3);
      const spot = P.spots > 0 && card.kind === KIND.contour && card.region !== 'head';
      return { top: c, under: mulC(c, 0.8), tip: spot ? P.spotC : mulC(c, 0.85), bars: P.bars && up < 0 && card.region === 'body' ? Math.round(P.bars * 0.5) : 0, barC: P.barC, mode: spot ? 2 : P.fringe ? 1 : 0, gloss: P.gloss * (card.kind === KIND.down ? 0 : 1), tipAt: 0.75, spotC: P.spotC, fringeC: P.fringeC };
    }
  }
}

/* ───────────────────────── what the coat's map leaves on a card (WP-FEATHERS, FEAT-197) ───────────────────────── */

/**
 * A stain packed in one float (exact in a float32: 23 bits): its colour as it shows (linear, darker as it dries:
 * × 1 − stainDry × dry; each channel √ in 5 bits) and its amount (8 bits). col: sRGB 0..1 (the map's C). → a float.
 */
export function packStain(col, amount, dry = 0) {
  if (!(amount > 0)) return 0;
  const k = 1 - FEATHER_TRACE.stainDry * clamp01(dry);
  const q = (v) => Math.round(Math.sqrt(clamp01(clamp01(v) ** 2.2 * k)) * 31);
  return ((q(col[0]) * 32 + q(col[1])) * 32 + q(col[2])) * 256 + Math.round(clamp01(amount) * 255);
}
/** The shader's unpacking, as a number (the tests): → { col (linear), amount }. */
export function unpackStain(v) {
  const a = v % 256, rgb = Math.round((v - a) / 256);
  const q = (x) => (x / 31) ** 2;
  return { col: [q(Math.floor(rgb / 1024)), q(Math.floor((rgb % 1024) / 32)), q(rgb % 32)], amount: a / 255 };
}

/**
 * A card's wet and its trace (aState.x, aTrace) from its coat's map close up (map: a SurfaceTrace, t its texel; the
 * same channels as the fur's, render/furGroom.js COAT_VERTEX: wet with the liquid on it, the mud clotting it as wet
 * does, mud, sand, snow lying, the stain), else the bird's one value (one: { wet, snow }; its mud and stains are
 * drawn only by a map). out: [wet, mud, sand, snow, stain packed] (written). → out.
 */
export function cardTrace(map, t, one, out = new Array(5)) {
  if (map && t >= 0) {
    const M = map.M[t];
    out[0] = Math.max(Math.min(1, map.W[t] + map.F[t] * 1.5), FEATHER_TRACE.mudClot * M);
    out[1] = clamp01(M);
    out[2] = clamp01(map.Sd[t]);
    out[3] = clamp01(map.Sn[t]);
    out[4] = packStain([map.C[t * 3], map.C[t * 3 + 1], map.C[t * 3 + 2]], map.St[t], map.Ag[t]);
    return out;
  }
  out[0] = one?.wet ?? 0;
  out[1] = out[2] = out[4] = 0;
  out[3] = clamp01(one?.snow ?? 0);
  return out;
}

/* ───────────────────────── the feathers drawn ───────────────────────── */

/** A card: x across (-½..½), along -z from its root (0..1), 4 × 5 quads (its vane arched across, bent along). */
function cardGeometry() {
  const g = new THREE.BufferGeometry();
  const pos = [], uv = [], nrm = [], idx = [];
  const NA = 4, NL = 5;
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

/*
 * The feather's shader, shared by its colour and its shadow (GLSL). Per card: aTop (rgb, kind), aUnder (rgb,
 * bars), aTip (rgb, mode × 2 + gloss), aMisc (notch, tipAt, hue × 16 + iri, seed), aState (wet, ruffle, the
 * barbs drawn 0..1, split), aMore (rim, light through it, the darkening by the layers over it, shell 0..1), aTrace
 * (its coat's map there, FEAT-197: mud, sand, snow, the stain packed: cardTrace) unpacked into vTrace (mud, sand,
 * snow, the stain's amount) and vStain (its colour, linear).
 */
const VERT_DECL = `attribute vec4 aTop, aUnder, aTip, aMisc, aState, aMore, aTrace;
uniform float uTime, uFeatherTilt;
varying vec2 vCu;
varying vec4 vTop, vUnder, vTip, vMisc, vState, vMore, vTrace;
varying vec3 vStain;
varying float vWr;
// (its vane arched across, x, and bent down along, y: by its kind)
vec2 featherCamber(float k) { return k > 5.5 ? vec2(0.0) : k > 4.5 ? vec2(0.2, 0.08) : k > 3.5 ? vec2(0.08, 0.03) : k > 2.5 ? vec2(0.14, 0.05) : vec2(0.1, 0.05); }`;
/** In begin_vertex: the arch and the bend, a contour feather's lift and flutter, wet narrower and drooping. */
const VERT_BEGIN = `vCu = uv; vTop = aTop; vUnder = aUnder; vTip = aTip; vMisc = aMisc; vState = aState; vMore = aMore;
{
  // (the stain unpacked: render/feathers.js packStain, its colour's channels √ in 5 bits, its amount in 8)
  float tA = mod(aTrace.w, 256.0), tC = floor((aTrace.w - tA) / 256.0 + 0.5);
  vec3 tQ = vec3(floor(tC / 1024.0), floor(mod(tC, 1024.0) / 32.0), mod(tC, 32.0)) / 31.0;
  vStain = tQ * tQ;
  vTrace = vec4(aTrace.xyz, tA / 255.0);
}
{
  float fk = floor(aTop.w + 0.5);
  mat3 fim = mat3(instanceMatrix);
  vWr = length(fim[0]) / max(1e-6, length(fim[1]));
  vec2 cb = featherCamber(fk);
  float s = uv.y, sd = aMisc.w, wet = aState.x, ruf = aState.y;
  transformed.y += cb.x * vWr * (1.0 - 4.0 * position.x * position.x) * (1.0 - 0.5 * wet) - cb.y * s * s;
  float fl = sin(uTime * (6.0 + 5.0 * sd) + sd * 40.0 + s * 3.0) * 0.6 + sin(uTime * 13.0 + sd * 17.0) * 0.4;
  transformed.y += s * s * (ruf * (0.12 + 0.18 * fl) - 0.05 * wet);
  transformed.x *= 1.0 - 0.3 * wet * s;
  transformed.x += s * s * ruf * 0.08 * fl;
}`;
/** After beginnormal_vertex (the colour's only): the arched, bent vane's normal. */
const VERT_NORMAL = `{
  float nk = floor(aTop.w + 0.5);
  mat3 nim = mat3(instanceMatrix);
  float nwr = length(nim[0]) / max(1e-6, length(nim[1]));
  vec2 ncb = featherCamber(nk);
  objectNormal = normalize(vec3(8.0 * ncb.x * nwr * position.x, 1.0, 2.0 * ncb.y * position.z));
  // (each vane tilted a little its own way, by its seed: no two catch the light alike, WP-FEATHERS2; rules coats.json
  // feathers.jitter.tilt)
  objectNormal = normalize(objectNormal + uFeatherTilt * vec3(fract(aMisc.w * 53.17) * 2.0 - 1.0, 0.0, fract(aMisc.w * 97.31) * 2.0 - 1.0));
}`;
/** The view's own axes of the card (the colour's: the barbs' direction for the highlight). */
const VERT_AXES = `vFAx = normalize((modelViewMatrix * (instanceMatrix * vec4(1.0, 0.0, 0.0, 0.0))).xyz);
vFAl = normalize((modelViewMatrix * (instanceMatrix * vec4(0.0, 0.0, -1.0, 0.0))).xyz);`;

const FRAG_DECL = `uniform float uTime;
uniform vec4 uFeatherAO, uFeatherIri;
varying vec2 vCu;
varying vec4 vTop, vUnder, vTip, vMisc, vState, vMore;
varying float vWr;
float fH1(float x) { return fract(sin(x * 127.1 + 0.37) * 43758.5453); }
/*
 * The feather's shape: its kind's outline, its barbs (lines leaving the rachis slanting to the tip, about
 * 45°, curving tipward at the edge) hooked by their barbules into a closed vane, split open here and there
 * (more where ruffled, struck), the tips standing apart at the edge, a contour feather's root loose down,
 * the down all loose strands, wet barbs stuck into clumps; a shell (the nearest birds': as the fur's) only the
 * barbs' own strands. Discards what is not feather. Out: an (0 the rachis .. 1 the vane's edge), tf (across a
 * barb: 0.5 its middle), dk (the barbs drawn, 0..1: by the bird's distance and the barbs' size on screen).
 */
float featherCut(out float an, out float tf, out float dk) {
  float kind = floor(vTop.w + 0.5);
  float s = vCu.y, a = vCu.x * 2.0 - 1.0, sd = vMisc.w;
  float wet = vState.x, ruf = clamp(vState.y, 0.0, 1.5), det = vState.z, split = vState.w, shell = vMore.w;
  float hw;
  if (kind > 5.5) {
    // the down: loose barbs from its root, no barbules to hook them, curling
    vec2 p = vec2(a, s * 1.15 + 0.05);
    float r = length(p);
    float th = atan(p.x, p.y) + 0.35 * r * sin(r * 11.0 + sd * 31.0);
    float q = th * 11.0 / 3.14159 + sd * 7.0;
    float ln = 0.62 + 0.38 * fH1(floor(q) + sd * 13.0);
    tf = fract(q);
    an = r / ln;
    dk = det;
    if (r > ln || abs(tf - 0.5) > mix(0.25, 0.07, clamp(an, 0.0, 1.0)) + (1.0 - det) * 0.22) discard;
    return 1.0;
  }
  if (kind > 4.5) {
    // a contour feather: narrow at its root (under the row in front), widening to a broad rounded tip
    hw = smoothstep(0.0, 0.5, s) * sqrt(max(0.0, 1.0 - pow(max(0.0, s - 0.62) / 0.38, 2.0)));
  } else if (kind > 3.5) {
    // a tail feather: long, the vanes near even, its tip rounded
    hw = (a < 0.0 ? 0.78 : 1.0) * smoothstep(0.0, 0.08, s) * sqrt(max(0.0, 1.0 - pow(max(0.0, s - 0.8) / 0.2, 2.0)));
    if (s < 0.04) hw = 0.07;
  } else if (kind > 2.5) {
    // a covert: shorter, even, widening to a rounded tip
    hw = smoothstep(0.0, 0.3, s) * sqrt(max(0.0, 1.0 - pow(max(0.0, s - 0.55) / 0.45, 2.0)));
  } else {
    // a flight feather: the leading vane narrow, an outer primary's emarginated (stepped in at half its
    // length: the finger), its trailing vane notched too; its tip rounded; the bare quill at its root
    float nt = vMisc.x;
    float lead = a < 0.0 ? (0.6 - 0.2 * nt) * (1.0 - 0.5 * nt * smoothstep(0.4, 0.48, s)) : 1.0 - 0.38 * nt * smoothstep(0.5, 0.6, s);
    hw = lead * smoothstep(0.0, 0.1, s) * sqrt(max(0.0, 1.0 - pow(max(0.0, s - 0.78) / 0.22, 2.0)));
    if (s < 0.05) hw = 0.07;
  }
  an = abs(a) / max(hw, 0.02);
  float nb = kind < 2.5 ? 90.0 : kind < 3.5 ? 46.0 : kind < 4.5 ? 80.0 : 30.0;
  float t = nb * (s - abs(a) * 0.55 * vWr * (1.0 + 0.4 * an));
  float id = floor(t);
  tf = fract(t);
  float side = a < 0.0 ? 1.0 : 0.0;
  dk = det * (1.0 - smoothstep(0.35, 0.8, fwidth(t)));
  // each barb ends at its own length: the edge frayed close up
  if (abs(a) > hw * (1.0 - 0.08 * dk * fH1(id * 1.37 + side * 91.0 + sd * 53.0))) discard;
  // wet: the barbs stuck in clumps, the vane open between them (a few to a vane: seen at any range)
  if (wet > 0.05 && an > 0.15) {
    float nc = kind < 2.5 ? 8.0 : kind < 4.5 ? 6.0 : 4.0;
    if (fract(s * nc - an * 0.9 + sd * 3.0) > 1.0 - 0.45 * wet * smoothstep(0.15, 0.7, an)) discard;
  }
  float bd = abs(tf - 0.5) * 2.0;
  if (dk > 0.01) {
    float sp = fH1(id * 3.1 + side * 17.0 + sd * 71.0);
    float open = sp < 0.03 + 0.22 * ruf * ruf + 0.45 * split ? smoothstep(0.2 + 0.6 * fH1(id + sd * 5.0), 1.0, an) : 0.0;
    float loose = kind > 4.5 ? smoothstep(0.34, 0.1, s) : smoothstep(0.14, 0.03, s) * 0.7;
    float gap = max(max(smoothstep(0.88, 1.0, an) * 0.5, open * 0.7), loose * 0.6 * smoothstep(0.15, 0.6, an));
    gap = max(gap, wet * 0.3 * smoothstep(0.3, 0.9, an));
    if (shell > 0.0) {
      gap = max(gap, 0.5 + 0.3 * shell);
      if (fH1(id * 7.7 + floor(s * 9.0) * 3.3 + sd * 11.0 + shell * 5.0) < 0.35 + 0.4 * shell) discard;
    }
    if (bd > 1.0 - gap * dk) discard;
  } else if (shell > 0.0) discard;
  return hw;
}`;

/** The colour's own: the light's chunks (render/furShade.js) read these, set per fragment, not uniforms. */
const FRAG_COLOUR_DECL = `uniform vec3 uCoatWx;
varying vec3 vFAx, vFAl;
vec2 uFurWx;
vec4 uFurKK;
float uFurRime = 0.0;
vec3 vFurTan;
float vFurUp;
float furGloss = 1.0;
float furWetL = 0.0; // (a strand's own wet: furShade.js FUR_FRAG_COLOUR reads it; feathers take the coat's)
float furSnowL = 0.0; // (its own snow, the same)
float furOut = 1.0;
vec3 fFilm;
float fTransK, fIriK, fRimK;
varying vec4 vTrace;
varying vec3 vStain;`;

const TR = FEATHER_TRACE;
const glv = (c) => `vec3(${c.map((v) => v.toFixed(3)).join(', ')})`;
/** After color_fragment: the feather's colours, its rachis and barbs, light through it, its film; wet and snow (render/furShade.js). */
const FRAG_COLOUR = `{
  float an, tf, dk;
  float hw = featherCut(an, tf, dk);
  float kind = floor(vTop.w + 0.5);
  float s = vCu.y, a = vCu.x * 2.0 - 1.0, sd = vMisc.w;
  float wet = vState.x;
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
  // the rachis: paler, stout on a flight feather and narrowing to the tip, fine on a body feather
  float rw = (kind < 4.5 ? 0.07 : 0.04) * (1.0 - 0.7 * s);
  float shaft = kind > 5.5 ? 0.0 : smoothstep(rw, rw * 0.4, abs(a)) * step(0.02, s);
  c = mix(c, c * 1.3 + 0.03, shaft * (kind < 4.5 ? 0.45 : 0.2));
  // a contour feather's downy root, greyer
  if (kind > 4.5 && kind < 5.5) c = mix(c, vec3(0.5, 0.48, 0.45) * 0.5 + c * 0.5, smoothstep(0.35, 0.0, s) * 0.6);
  // the barbs: far, faint streaks; close, each a strand rounded across, the vane darker between them
  float prof = 1.0 - pow(abs(tf - 0.5) * 2.0, 2.0);
  c *= mix(0.9 + 0.1 * smoothstep(0.0, 0.35, tf), 0.76 + 0.3 * prof, dk);
  // (its coat's map there, FEAT-197 (render/feathers.js cardTrace, rules coats.json feathers.trace; the fur's way,
  // render/furGroom.js COAT_COLOUR): the stain in its colour, mud (dark and clotted wet, pale and caked dry, flaking in
  // patches), sand's grains; its snow lying is the fur's chunk's below)
  if (vTrace.w > 0.0) c = mix(c, mix(c * vStain * ${TR.stainMul.toFixed(3)}, vStain, ${TR.stainCover.toFixed(3)}), clamp(vTrace.w, 0.0, 1.0));
  if (vTrace.x > 0.0) {
    float tPatch = fH1(sd * 91.0 + floor(s * 9.0) * 7.0 + floor(vCu.x * 4.0) * 3.0);
    vec3 tMc = mix(${glv(TR.mudWet)}, ${glv(TR.mudDry)} * (0.8 + 0.3 * tPatch), clamp(1.0 - wet * 2.0, 0.0, 1.0));
    c = mix(c, tMc, clamp(vTrace.x * ${TR.mudK.toFixed(3)}, 0.0, 1.0) * (wet < ${TR.flakeWet.toFixed(3)} ? ${TR.flakeKeep.toFixed(3)} + ${(1 - TR.flakeKeep).toFixed(3)} * step(0.18, tPatch) : 1.0));
  }
  if (vTrace.y > 0.0) {
    float tGrain = fH1(sd * 53.0 + floor(s * 40.0) * 13.0 + floor(vCu.x * 16.0) * 5.0);
    c = mix(c, ${glv(TR.sand)} * (0.8 + 0.4 * tGrain), step(1.0 - vTrace.y * ${TR.sandK.toFixed(3)}, tGrain) * ${TR.sandCover.toFixed(3)});
  }
  // (under the feathers over it, FEAT-334 and WP-FEATHERS2: its ambient by its depth in the stack and the wing's fold
  // now, and the contact shade at its root under the one in front, its edge scalloped by that one's round tip:
  // sim/featherCoat.js featherAmbient, contactShade; aMore.z packed, render/feathers.js packOcclusion)
  float occA = fract(vMore.z), cov = floor(vMore.z + 0.001) / 100.0;
  float cline = cov * (uFeatherAO.z + uFeatherAO.w * a * a);
  float cshade = cov > 0.0 ? uFeatherAO.x * (1.0 - smoothstep(cline - uFeatherAO.y, cline + uFeatherAO.y * 0.5, s)) : 0.0;
  c *= (1.0 - occA) * (1.0 - cshade);
  float lum = dot(c, vec3(0.3, 0.59, 0.11));
  // light through it (thin vanes glow against the sun; dark, melanin-laden feathers far less; the shaft none)
  fTransK = vMore.y * (1.0 - 0.85 * shaft) * (0.2 + 0.8 * smoothstep(0.015, 0.25, lum)) * (1.0 - 0.5 * wet);
  // structural colour: a thin film's by the angle it is seen at (a starling's purple and green, a pigeon's neck)
  vec3 fV = normalize(vViewPosition);
  float ct = abs(dot(normalize(vNormal), fV));
  fFilm = 0.5 + 0.5 * cos(6.2832 * (ct * 1.4 + floor(vMisc.z) / 16.0 + vec3(0.0, 0.33, 0.67)));
  fIriK = fract(vMisc.z) * (1.0 - shaft) * (1.0 - 0.5 * wet);
  c = mix(c, c * 0.65 + fFilm * 0.04, fIriK * uFeatherIri.w);
  fRimK = vMore.x;
  // the barb's way (the anisotropic highlight's, render/furShade.js), along the rachis on it, a down's strand radial
  vFurTan = kind > 5.5 ? normalize(vFAx * a + vFAl * (s + 0.05)) : normalize(mix(normalize(sign(a + 1e-4) * vFAx + vFAl * 1.1 * (1.0 + 0.4 * an)), vFAl, shaft));
  vFurUp = transformDirectionByInverseViewMatrix(normalize(vNormal), viewMatrix).y;
  // (its snow: its map's there close up, else the bird's own one value: render/feathers.js cardTrace)
  uFurWx = vec2(wet, clamp(vTrace.z, 0.0, 1.0));
  uFurKK = vec4(70.0, 0.06 + 0.12 * gloss + 0.12 * fIriK, 0.1, 0.3);
  furOut = 1.0 - 0.5 * shaft;
  diffuseColor.rgb = c;
}`;

/** After lights_fragment_end (after the fur's highlight and scatter): light through the vane, the film's shine, a small bird's rim. */
const FRAG_LIGHT = `
#if NUM_DIR_LIGHTS > 0
{
  vec3 tV = normalize(vViewPosition);
  vec3 tc = diffuseColor.rgb * (0.55 + 1.6 * diffuseColor.rgb);
  for (int ti = 0; ti < NUM_DIR_LIGHTS; ti++) {
    vec3 tL = directionalLights[ti].direction;
    // (the sun on the far side of the vane: through it, most when looking into the light)
    float back = clamp(-dot(normal, tL), 0.0, 1.0);
    float fwd = pow(clamp(dot(-tL, tV), 0.0, 1.0), 3.0);
    reflectedLight.directDiffuse += directionalLights[ti].color * tc * fTransK * (0.75 * back + 1.2 * fwd * (0.3 + 0.7 * back));
    if (fIriK > 0.01) {
      vec3 tH = normalize(tL + tV);
      float nh = clamp(dot(normal, tH), 0.0, 1.0);
      reflectedLight.directSpecular += directionalLights[ti].color * fFilm * fIriK * (uFeatherIri.x * pow(nh, 6.0) + uFeatherIri.y) * clamp(dot(normal, tL), 0.0, 1.0);
    }
  }
}
#endif
#if defined( RE_IndirectDiffuse )
// the film's sheen in the sky's and the ambient's light (WP-FEATHERS2: at dusk and in the shade, where the sun's alone
// shows none; rules coats.json feathers.iridescence sky)
if (fIriK > 0.01) reflectedLight.indirectSpecular += irradiance * RECIPROCAL_PI * fFilm * fIriK * uFeatherIri.z;
#endif
{
  // a small bird: a faint rim of the sky's light round it (read against the grass)
  float rim = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0);
  reflectedLight.indirectDiffuse += fRimK * rim * diffuseColor.rgb * 1.5;
}`;

/** The feather cards' material: shaped, shaded and lit as above (render/materials.js; the fur's light, render/furShade.js). */
function cardMaterial(U) {
  const m = matUnique('organic', { color: 0xffffff, rough: 0.8, metal: 0, vary: 0, maps: false, side: THREE.DoubleSide });
  // (its uniforms, read by its WebGPU port too: render/tslFur.js featherCardNode, WP-WGPU3A)
  m.userData.featherU = { ...U, uCoatWx: CREATURE_WX };
  patchShader(m, 'feathers:card', (sh) => {
    Object.assign(sh.uniforms, U, { uCoatWx: CREATURE_WX });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_DECL}\nvarying vec3 vFAx, vFAl;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${VERT_NORMAL}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_BEGIN}\n${VERT_AXES}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_DECL}\n${FRAG_COLOUR_DECL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_COLOUR}\n${FUR_FRAG_COLOUR}\n#ifdef VEL_OUT\nvelReactive = VEL_R_FEATHER; // (the TAA's reactive mask: less history on a card's thin strands, render/velocity.js)\n#endif`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(0.78 - 0.4 * fract(vTip.w / 2.0) * 2.0, 0.28, vState.x);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${FUR_FRAG_LIGHT}\n${FRAG_LIGHT}`);
  });
  m.customProgramCacheKey = () => 'feather-card-v4';
  return m;
}

/** Its shadow: the same shape (the outline, the splits, the wet clumps; the shells cast none). */
function cardDepthMaterial(U) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  patchShader(m, 'feathers:depth', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT_DECL}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_BEGIN}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_DECL}`).replace(
      '#include <clipping_planes_fragment>',
      `#include <clipping_planes_fragment>
if (vMore.w > 0.0) discard;
{ float an, tf, dk; featherCut(an, tf, dk); }`,
    );
  });
  m.customProgramCacheKey = () => 'feather-depth-v2';
  return m;
}
/** The feathers' shader chunks (for the tests: what each material is patched with). */
export const FEATHER_GLSL = { VERT_DECL, VERT_BEGIN, VERT_NORMAL, FRAG_DECL, FRAG_COLOUR, FRAG_LIGHT };

/** The feathers' shared uniforms: the time; the vanes' tilt, the occlusion's contact shade, the film's strengths (rules coats.json feathers). */
export function featherUniforms() {
  const C = FEATHER_AO.contact, I = FEATHER_IRI;
  return {
    uTime: { value: 0 },
    uFeatherTilt: { value: FEATHER_JITTER.tilt },
    uFeatherAO: { value: new THREE.Vector4(C.k, C.soft, C.scallop[0], C.scallop[1]) },
    uFeatherIri: { value: new THREE.Vector4(I.spec, I.base, I.sky, I.darken) },
  };
}

/** Cards a bird at most (a big one at the full contour, with its small feathers: coverts, the head's, the neck's). */
export const MAX_CARDS = 400;
/** The shells' reach over a contour feather (× the bird's length). */
const SHELL_H = 0.012;
/** How much each kind lifts with the ruffle (the flight feathers little). */
const RUF = [0.25, 0.25, 0.25, 0.6, 0.25, 1, 1];
const _m = new THREE.Matrix4(), _t = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3(), _a = new THREE.Vector3(), _z = new THREE.Vector3(), _b = new THREE.Matrix4(), _v = new THREE.Vector3();
const _rr = new THREE.Matrix4(), _ctInv = new THREE.Matrix4();
const _tr = new Array(5);
/** The ray of a wing's hand nearest a card at x along it (render/animals.js birdBones: w.rayX, each ray's place along the hand). */
const nearestRay = (w, x) => w.rayX.reduce((best, rx, i) => (Math.abs(rx - x) < Math.abs(w.rayX[best] - x) ? i : best), 0);
const _wind = {};
const _x1 = new THREE.Vector3(1, 0, 0), _y1 = new THREE.Vector3(0, 1, 0);
const BODY_BONES = new Set(['body', 'head', 'neck']);

/** The instances a tier's pools hold: its birds' cards; the nearest ones' shells (a pool of their own: they cast no shadow). */
export const featherCap = (T) => ({ cards: Math.max(1, T?.birds ?? 0) * MAX_CARDS + FEATHER_SHED.cap, shells: Math.max(1, (T?.near ?? 0) * (T?.shells ?? 0) * 220) });

/**
 * The feathers drawn: the pool of cards (one instanced draw, its shadow on high and ultra) and the panel's
 * state (uFx) on each bird by its rung. Built by render/animals.js AnimalRenderer; update(world, figs, eye,
 * dt, t, sim) after the birds are posed.
 */
export class FeatherRenderer {
  constructor(parent) {
    this.parent = parent;
    this.tier = 'medium';
    this.T = FEATHER_DRAW.medium;
    this.U = featherUniforms();
    this.geo = cardGeometry();
    this.material = cardMaterial(this.U);
    this.depth = cardDepthMaterial(this.U);
    this.mesh = null;
    this.shellMesh = null;
    this.slots = []; // each card bird in its place in the pools: { F, off, so, key, shells }
    this.stats = { birds: 0, cards: 0, shells: 0, near: 0, shaded: 0, ms: 0 };
    this.alloc(featherCap(this.T));
    // (the birds' feather tracts from their library entries, FEAT-334: read once; till then the builds' own)
    loadSpeciesPresets().catch(() => {});
  }
  /** The tier (render/quality.js TIER_SECTIONS.feathers). */
  setTier(name) {
    if (!FEATHER_DRAW[name]) return;
    this.tier = name;
    this.T = FEATHER_DRAW[name];
    const cap = featherCap(this.T);
    if ((this.mesh?.userData.cap ?? 0) < cap.cards || (this.shellMesh?.userData.cap ?? 0) < cap.shells) this.alloc(cap);
    this.mesh.castShadow = !!this.T.shadows;
    this.slots.length = 0;
  }
  alloc(cap) {
    for (const m of [this.mesh, this.shellMesh])
      if (m) {
        this.parent.remove(m);
        m.dispose?.();
      }
    const pool = (n, name) => {
      const geo = this.geo.clone();
      const at = (k) => geo.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage));
      for (const k of ['aTop', 'aUnder', 'aTip', 'aMisc', 'aState', 'aMore', 'aTrace']) at(k);
      const mesh = new THREE.InstancedMesh(geo, this.material, n);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.name = name;
      mesh.receiveShadow = true;
      mesh.userData.cap = n;
      cullDynamic(mesh, { pad: 0.05 });
      this.parent.add(mesh);
      return mesh;
    };
    this.mesh = pool(cap.cards, 'feathers');
    // (each feather's own shadow on the tiers that have it: the same shape, render: cardDepthMaterial; the shells none)
    this.mesh.customDepthMaterial = this.depth;
    this.mesh.castShadow = !!this.T.shadows;
    this.shellMesh = pool(cap.shells, 'featherShells');
    this.shellMesh.castShadow = false;
    this.slots.length = 0;
  }

  /** The cards and plumage of a bird F (built once for the tier's contour and small feathers, kept on it). */
  cardsOf(F, a) {
    // (its tracts from its library entry once they are read, FEAT-334; till then the build's own)
    const raw = featherTractsOf(F.species);
    // (its moult now, WP-BIRDS3: sim/animalLife.js a.moultK, in steps; -1 none)
    const mq = (a?.moultK ?? -1) >= 0 ? Math.round(a.moultK * 40) : -1;
    const key = `${this.T.contour}|${this.T.head ? 1 : 0}|${raw ? 't' : '-'}|${mq}`;
    if (F.featherCards && F.featherCards.key === key) return F.featherCards;
    const T = tractsFor(normalizeTracts(raw ?? defaultTracts(F.species)), F.coat);
    const geo = F.neck?.position ? { neckAt: F.neck.position.toArray() } : {};
    const cards = featherLayout(F.species, F.B, F.L, F.half, this.T.contour, !!this.T.head, raw ? T : null, geo).slice(0, MAX_CARDS);
    // (each its own: its lift, yaw, length and shade by the bird's seed, WP-FEATHERS2)
    jitterCards(cards, a?.seed ?? 0.37);
    if (mq >= 0) moultCards(cards, mq / 40, a?.seed ?? 0.37, F.species);
    const pl = F.plumage ?? plumageOf(F.species, F.coat, F.pl ?? {}, { male: maleOf(a) });
    const tint = raw ? tractTints(T, plumageOf(F.species, F.coat, F.pl ?? {}, { male: true, winter: 0 })) : null;
    for (const c of cards) {
      c.col = cardColours(pl, c);
      if (tint) tractColour(c, T, tint);
    }
    // (the shells: over the body's, the head's and the neck's feathers and the down)
    const shell = [];
    cards.forEach((c, i) => (c.kind === KIND.contour || c.kind === KIND.down) && shell.push(i));
    F.featherCards = { cards, key, contour: this.T.contour, shell, occ: cardOcclusion(cards, T, F.L, F.half) };
    return F.featherCards;
  }

  /** Write a bird's colours into the pools: its cards from off, its shells (shells deep) from so. */
  paint(off, so, F, lay, shells) {
    const arrays = (g) => ({ top: g.attributes.aTop.array, under: g.attributes.aUnder.array, tip: g.attributes.aTip.array, misc: g.attributes.aMisc.array, more: g.attributes.aMore.array });
    const G = this.mesh.geometry, GS = this.shellMesh.geometry;
    const rim = clamp01((0.32 - F.L) / 0.2);
    let A = arrays(G);
    const put = (o, c, i, shell) => {
      const K = c.col;
      // (each feather a little its own shade, by its seed within its tract's range: jitterCards)
      const h = c.shade ?? 1;
      A.top.set([K.top[0] * h, K.top[1] * h, K.top[2] * h, c.kind], o * 4);
      A.under.set([K.under[0] * h, K.under[1] * h, K.under[2] * h, K.bars ?? 0], o * 4);
      // (mode × 2 + gloss: the fringe, a spot; the sheen)
      A.tip.set([K.tip[0] * h, K.tip[1] * h, K.tip[2] * h, (K.mode ?? 0) * 2 + Math.min(0.99, K.gloss ?? 0)], o * 4);
      // (the film: its hue × 16 + how much)
      A.misc.set([c.notch ?? 0, K.tipAt ?? 0.8, Math.floor((K.hue ?? 0) * 16) + Math.min(0.99, K.iri ?? 0), Math.abs(Math.sin(i * 12.9898 + 78.233) * 43758.5453) % 1], o * 4);
      A.more.set([rim, K.trans ?? 0.5, 0, shell], o * 4);
    };
    lay.cards.forEach((c, i) => put(off + i, c, i, 0));
    // (the darkening by the layers over each: written each frame by its fold, update)
    for (const k of ['aTop', 'aUnder', 'aTip', 'aMisc', 'aMore']) G.attributes[k].needsUpdate = true;
    if (!shells) return;
    A = arrays(GS);
    let o = so;
    for (let s = 1; s <= shells; s++) for (const i of lay.shell) put(o++, lay.cards[i], i, s / shells);
    for (const k of ['aTop', 'aUnder', 'aTip', 'aMisc', 'aMore']) GS.attributes[k].needsUpdate = true;
  }

  /**
   * Every frame, after the birds are posed: world (w.animals, w.coatSeason), figs (render/animals.js:
   * the animal's figure), eye (the camera), dt, t (s), sim (its weather: the air's temperature, the wind).
   */
  update(world, figs, eye, dt, t, sim = null) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    this.tick = (this.tick ?? 0) + 1;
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
        let w = 0, dir = null;
        if (sim || world) {
          const o = windAt(sim ?? { world, weather: W }, a.p[0], a.p[1] + 0.5, a.p[2], _wind, { gusts: true });
          w = o.speed;
          // (the wind's way in the bird's own frame: x to its left, z forward)
          if (w > 0.2) {
            _v.set(o.vx, 0, o.vz).applyQuaternion(_q2.copy(F.root.quaternion).invert());
            const h = Math.hypot(_v.x, _v.z) || 1;
            dir = [_v.x / h, _v.z / h];
          }
        }
        featherStep(st, { dt, wind: w, windDir: dir, air: !!a.air, T: airT, wet: a.wx?.wet ?? 0, hurtT: a.hurtT ?? null, now, preen: a.anim === 'preen', asleep: !!a.asleep, alarm: a.anim === 'alert' || (a.air && a.flight?.kind === 'wheel'), folded: (F.wings?.[0]?.mats?.[0]?.userData?.U?.uFold?.value ?? 1) > 0.5, shake: (a.wx?.shake ?? 0) > 0 });
        birds.push({ a, F, d, L: F.L });
      }
      this.fx(F, rung, F.feather);
    }
    // the card birds: the nearest within reach; the nearest few of them with their barbs and shells
    const pick = pickCardBirds(birds, T);
    const keep = new Set(pick.map((e) => e.F));
    for (const e of birds) if (!keep.has(e.F)) this.fx(e.F, 1, e.F.feather);
    const cap = this.mesh.userData.cap, capS = this.shellMesh.userData.cap;
    const S = this.mesh.geometry.attributes.aState.array, SS = this.shellMesh.geometry.attributes.aState.array;
    const MO = this.mesh.geometry.attributes.aMore.array, MOS = this.shellMesh.geometry.attributes.aMore.array;
    const TRA = this.mesh.geometry.attributes.aTrace.array, TRS = this.shellMesh.geometry.attributes.aTrace.array;
    const M = this.mesh.instanceMatrix.array, MS = this.shellMesh.instanceMatrix.array;
    let off = 0, so = 0, nCards = 0, nShells = 0, nNear = 0, done = 0;
    for (let k = 0; k < pick.length; k++) {
      const { F, a, d } = pick[k];
      const lay = this.cardsOf(F, a);
      const det = barbDetail(k, d, F.L, T);
      let shells = det > 0 ? T.shells ?? 0 : 0;
      if (so + shells * lay.shell.length > capS) shells = 0;
      const n = lay.cards.length, ns = shells * lay.shell.length;
      if (off + n > cap) break;
      const sl = this.slots[k];
      if (!sl || sl.F !== F || sl.off !== off || sl.so !== so || sl.key !== lay.key || sl.shells !== shells) {
        this.slots[k] = { F, off, so, key: lay.key, shells };
        this.paint(off, so, F, lay, shells);
      }
      this.fx(F, 0, F.feather);
      F.root.updateMatrixWorld(true);
      F.featherFresh = (this.tick + k) % 3 === 0;
      const st = F.feather;
      const fr = this.frames(F);
      const split = st.split ?? 0;
      // (close up its coat's own map, render/coatTraceFx.js (FEAT-197): each card its texel by its root, its own wet,
      // mud, sand, snow and stain (cardTrace); else the bird's one value: its wet (eased), its own snow)
      const CT = F.coatTrace?.map ?? null;
      if (CT && lay.ctMap !== CT) (lay.ctMap = CT), (lay.ctT = new Int32Array(n).fill(-1));
      if (CT) _ctInv.copy(F.root.matrixWorld).invert();
      const fo = clamp01(st.fold ?? 1);
      const one = { wet: st.wet, snow: a.wx?.snow ?? CREATURE_WX.value.y };
      const state = (o, c, A = S, i = -1, MA = MO, TA = TRA) => {
        // (its darkening by the layers over it, spread to folded: FEAT-334; and how much of it from its root lies under
        // the one in front, its contact shade's: packed, cover × 100 whole + the darkening, WP-FEATHERS2 packOcclusion)
        if (i >= 0 && lay.occ) MA[o * 4 + 2] = packOcclusion(lerp(lay.occ.spread[i], lay.occ.folded[i], fo), lay.occ.cover[i]);
        const t = CT && i >= 0 ? lay.ctT[i] : -1;
        cardTrace(t >= 0 ? CT : null, t, one, _tr);
        A[o * 4] = _tr[0];
        TA[o * 4] = _tr[1];
        TA[o * 4 + 1] = _tr[2];
        TA[o * 4 + 2] = _tr[3];
        TA[o * 4 + 3] = _tr[4];
        A[o * 4 + 1] = st.ruffle * RUF[c.kind];
        A[o * 4 + 2] = det;
        A[o * 4 + 3] = split;
      };
      // (preening: the feather the beak is drawn through, lifted from its root and drawn out, WP-BIRDS3)
      const pi = F.preen ? preenCard(lay, F.preen) : -1;
      for (let i = 0; i < n; i++) {
        const c = lay.cards[i];
        if (!this.cardMatrix(F, c, st, _m, fr)) _m.makeScale(0, 0, 0);
        else if (CT && lay.ctT[i] < 0) lay.ctT[i] = CT.texelAt(_v.setFromMatrixPosition(_m).applyMatrix4(_ctInv).toArray());
        if (i === pi) {
          const lift = F.preen.on ? BIRD_PREEN_LIFT * Math.sin(Math.PI * F.preen.k) : 0;
          _m.multiply(_t.makeRotationX(lift)).multiply(_t.makeTranslation(0, 0, -0.08 * lift));
        }
        _m.toArray(M, (off + i) * 16);
        state(off + i, c, S, i);
      }
      // the shells: each a copy of its card lifted along its normal (the fur's way: render/furGroom.js)
      let o = so;
      for (let sh = 1; sh <= shells; sh++)
        for (const i of lay.shell) {
          const c = lay.cards[i];
          _m.fromArray(M, (off + i) * 16).multiply(_t.makeTranslation(0, (SHELL_H * F.L * sh) / shells / c.len, 0));
          _m.toArray(MS, o * 16);
          state(o++, c, SS, i, MOS, TRS);
        }
      so = o;
      off += n;
      nCards += n;
      nShells += ns;
      if (det > 0) nNear++;
      done = k + 1;
    }
    this.slots.length = done;
    // the feathers shed by hits, loose after the birds' (WP-BIRDS3)
    off += this.looseFeathers(world, figs, eye, dt, sim, W, off, cap);
    for (const [m, n] of [[this.mesh, off], [this.shellMesh, so]]) {
      m.count = n;
      if (n > 0) {
        m.instanceMatrix.needsUpdate = true;
        m.geometry.attributes.aState.needsUpdate = true;
        m.geometry.attributes.aMore.needsUpdate = true;
        m.geometry.attributes.aTrace.needsUpdate = true;
      }
      m.visible = n > 0;
    }
    this.stats.birds = done;
    this.stats.cards = nCards;
    this.stats.shells = nShells;
    this.stats.near = nNear;
    this.stats.shaded = birds.length;
    this.stats.ms = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
    return this.stats;
  }

  /**
   * The feathers shed by a hit (WP-BIRDS3; sim/featherMoult.js, rules coats.json feathers.shed): a burst off each bird
   * whose hurtT changes within near m of the eye (its own feathers' colours: the body's and the coverts'), each falling,
   * rocking and drifting with the wind, then lying where it came down a while and fading. Drawn in the cards' pool at
   * off (room up to cap). → how many drawn.
   */
  looseFeathers(world, figs, eye, dt, sim, W, off, cap) {
    const SH = FEATHER_SHED;
    const L = (this.loose ??= []);
    for (const [a, F] of figs) {
      if (F.kind !== 'bird' || FEATHERLESS.has(F.species)) continue;
      const h = a.hurtT ?? null;
      // (first seen: an old hit sheds nothing)
      if (F.shedT === undefined) {
        F.shedT = h;
        continue;
      }
      if (h == null || h === F.shedT) continue;
      F.shedT = h;
      const d = eye ? Math.hypot(eye.x - a.p[0], eye.y - a.p[1], eye.z - a.p[2]) : 0;
      if (d > SH.near) continue;
      const ground = a.air ? a.groundY ?? a.home?.[1] ?? a.p[1] : a.p[1];
      const from = [a.p[0], a.p[1] + 0.35 * F.L, a.p[2]];
      const burst = shedBurst(shedCount(a.kg ?? 0.5, !!a.dead), from, (a.seed ?? 0.37) * 31 + (h % 97), { ground, vel: a.vel ?? [0, 0, 0] });
      const pl = F.plumage ?? plumageOf(F.species, F.coat, F.pl ?? {}, { male: maleOf(a) });
      for (const f of burst) {
        const card = f.contour ? { kind: KIND.contour, region: 'body', up: f.i % 2 ? 0.4 : -0.5, front: 0 } : { kind: KIND.covert, k: 0.5 };
        f.col = cardColours(pl, card);
        f.kind = card.kind;
        f.len = (f.contour ? 0.13 : 0.18) * F.L;
        f.wid = (f.contour ? 0.1 : 0.06) * F.L;
        L.push(f);
      }
      this.looseRev = (this.looseRev ?? 0) + 1;
    }
    while (L.length > SH.cap) L.shift(), (this.looseRev = (this.looseRev ?? 0) + 1);
    if (!L.length) return 0;
    // (each this step: the wind where it is while it falls)
    for (let i = L.length - 1; i >= 0; i--) {
      const f = L[i];
      let wv = [0, 0];
      if (f.down < 0 && (sim || world)) {
        const o = windAt(sim ?? { world, weather: W }, f.p[0], f.p[1], f.p[2], _wind, { gusts: true });
        wv = [o.vx ?? 0, o.vz ?? 0];
      }
      if (!stepShed(f, dt, wv)) L.splice(i, 1), (this.looseRev = (this.looseRev ?? 0) + 1);
    }
    const n = Math.min(L.length, Math.max(0, cap - off));
    if (!n) return 0;
    const G = this.mesh.geometry, M = this.mesh.instanceMatrix.array;
    const S = G.attributes.aState.array, MO = G.attributes.aMore.array, TR = G.attributes.aTrace.array;
    // (their colours written when they or their place change)
    const repaint = this.loosePaint?.off !== off || this.loosePaint?.rev !== this.looseRev || this.loosePaint?.n !== n;
    for (let i = 0; i < n; i++) {
      const f = L[i], o = off + i;
      const k = 1 - (f.fade ?? 0);
      const rock = f.rock ?? 0;
      // (falling: rocking side to side and tumbling a little; down: flat on the ground)
      _e.set(f.down >= 0 ? 0.04 : 0.35 * rock + 0.2 * Math.sin(f.t * f.tumble), f.yaw, f.down >= 0 ? 0 : 0.5 * rock, 'YXZ');
      _q.setFromEuler(_e);
      _p.set(f.p[0], f.p[1] + (f.down >= 0 ? 0.003 : 0), f.p[2]);
      _m.compose(_p, _q, _s.set(f.wid * k, f.len * k, f.len * k));
      _m.toArray(M, o * 16);
      S.fill(0, o * 4, o * 4 + 4);
      TR.fill(0, o * 4, o * 4 + 4);
      if (repaint) {
        const K = f.col;
        G.attributes.aTop.array.set([K.top[0], K.top[1], K.top[2], f.kind], o * 4);
        G.attributes.aUnder.array.set([K.under[0], K.under[1], K.under[2], 0], o * 4);
        G.attributes.aTip.array.set([K.tip[0], K.tip[1], K.tip[2], (K.mode ?? 0) * 2 + Math.min(0.99, K.gloss ?? 0)], o * 4);
        G.attributes.aMisc.array.set([0, K.tipAt ?? 0.8, Math.floor((K.hue ?? 0) * 16) + Math.min(0.99, K.iri ?? 0), (f.i * 0.618) % 1], o * 4);
      }
      MO.set([0, K_TRANS_LOOSE, 0, 0], o * 4);
    }
    if (repaint) {
      for (const k of ['aTop', 'aUnder', 'aTip', 'aMisc']) G.attributes[k].needsUpdate = true;
      this.loosePaint = { off, rev: this.looseRev, n };
      // (the birds' slots after them painted again next time: their colours were not moved)
    }
    this.stats.loose = n;
    return n;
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
   * and hand's scale, the fluff, the ruffle, the wet, the wind's way: a key in steps) stays: a frame is then one
   * product.
   */
  cardMatrix(F, c, st, out, frames = null) {
    // (dropped in its moult: not there)
    if (c.gone) return false;
    const fr = frames ?? this.frames(F);
    const fold = st.fold;
    const q40 = (x) => Math.round(x * 40), q20 = (x) => Math.round(x * 20);
    let frame, key;
    const w = c.bone === 'arm' || c.bone === 'hand' ? F.wings[c.sgn > 0 ? 0 : 1] : null;
    if (c.bone === 'arm') (frame = fr.shoulder[c.sgn > 0 ? 0 : 1]), (key = q40(fold) + 64 * q40(w.arm.scale.x) + 4096 * q40(w.arm.scale.z));
    else if (c.bone === 'hand') (frame = (fr.ray?.[c.sgn > 0 ? 0 : 1]?.[(c.ray ??= nearestRay(w, c.x))]) ?? fr.hand[c.sgn > 0 ? 0 : 1]), (key = q40(fold) + 64 * q40(w.handM.scale.z));
    else if (c.bone === 'tail') (frame = fr.tail), (key = q40(fold) + 64 * q40(F.tail.scale.x));
    else {
      frame = fr[c.bone] ?? fr.body;
      const wa = (Math.round(Math.atan2(st.wdz ?? 0, st.wdx ?? 0) / (TAU / 16)) + 16) % 16;
      key = q20(st.fluff) + 64 * q20(st.ruffle) + 4096 * q20(st.wet) + 262144 * (wa + 16 * Math.round((st.windK ?? 0) * 10));
    }
    if (!frame) return false;
    // (a body feather's lift follows the ruffle and the wind: kept a frame or two when it changes, a bird's turn
    // every third frame, F.featherFresh; the bones' own frames each frame)
    if (c.lk !== key && (F.featherFresh !== false || !c.lm || !BODY_BONES.has(c.bone))) {
      c.lk = key;
      c.show = this.localMatrix(F, c, st, (c.lm ??= new THREE.Matrix4()), w);
    }
    if (!c.show) return false;
    out.multiplyMatrices(frame, c.lm);
    return true;
  }

  /** The frames of a bird's bones in the world now: its shoulders, its hands, the tail (unscaled), the body, the head, the neck. */
  frames(F) {
    const f = (F.featherFrames ??= { shoulder: [new THREE.Matrix4(), new THREE.Matrix4()], hand: [new THREE.Matrix4(), new THREE.Matrix4()], tail: new THREE.Matrix4(), body: new THREE.Matrix4(), head: new THREE.Matrix4(), neck: new THREE.Matrix4() });
    F.wings.forEach((w, k) => {
      f.shoulder[k].copy(w.shoulder.matrixWorld);
      f.hand[k].copy(w.hand.matrixWorld);
      // (its hand's feathers on its rays, a bone a ray: render/animals.js birdBones; a card on the hand is carried by the
      // ray nearest it, as the panel under it is: the ray's place × its rest's inverse, back in the hand's frame)
      if (w.rays) {
        const R = ((f.ray ??= [null, null])[k] ??= w.rays.map(() => new THREE.Matrix4()));
        const S = w.handM.scale;
        w.rays.forEach((r, i) => R[i].copy(r.matrixWorld).multiply(_rr.makeScale(1 / S.x, 1 / S.y, 1 / S.z).setPosition(-w.rayX[i], 0, 0)));
      }
    });
    _b.compose(F.tail.position, F.tail.quaternion, _s.set(1, 1, 1));
    f.tail.multiplyMatrices(F.body.matrixWorld, _b);
    f.body.copy(F.body.matrixWorld);
    f.head.copy((F.head ?? F.body).matrixWorld);
    f.neck.copy((F.neck ?? F.body).matrixWorld);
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
      _e.set(c.pitch + (c.kind === KIND.covert ? 0.02 : 0), lerp(c.yaw, c.yawFold, fold), c.roll ?? 0, 'YXZ');
      _q.setFromEuler(_e);
      const shorter = c.kind === KIND.primary ? 1 - 0.22 * fold : 1;
      _s.set(c.wid * (1 - 0.3 * fold), c.len * shorter, c.len * shorter);
      // (the underwing's coverts tucked away folded)
      if (c.under && fold > 0.7) return false;
    } else if (c.bone === 'tail') {
      const spread = F.tail.scale.x;
      _p.set(c.x * spread, c.y, c.z);
      _e.set(c.pitch, c.yaw * spread * (1 - 0.6 * fold), 0, 'YXZ');
      _q.setFromEuler(_e);
      _s.set(c.wid, c.len, c.len);
    } else {
      // the body, the head, the neck: tangent to it, pointing back; lifted by the fluff and the ruffle (the down
      // under them, seen when they lift); the wind lifts the feathers it gets under (blowing from their tips to
      // their roots) and lays them over downwind
      const grow = c.bone === 'body' ? 1 + 0.14 * st.fluff : 1 + 0.08 * st.fluff;
      _p.set(c.x * grow, c.y * grow, c.z * grow);
      if (!c.q0) {
        _n.fromArray(c.nrm);
        // (its way back along the body; a neck feather's its own, down the nape: neckFeather)
        if (c.dir0) _z.set(-c.dir0[0], -c.dir0[1], -c.dir0[2]).addScaledVector(_n, c.dir0[0] * _n.x + c.dir0[1] * _n.y + c.dir0[2] * _n.z);
        else _z.set(0, 0, 1).addScaledVector(_n, -_n.z);
        if (_z.lengthSq() < 1e-6) _z.set(0, 1, 0);
        _z.normalize();
        _a.crossVectors(_n, _z).normalize();
        _b.makeBasis(_a, _n, _z);
        c.q0 = new THREE.Quaternion().setFromRotationMatrix(_b);
        c.tipDir = [-_z.x, -_z.y, -_z.z];
        c.sideDir = [_a.x, _a.y, _a.z];
      }
      _n.fromArray(c.nrm);
      const down = c.kind === KIND.down;
      const wk = st.windK ?? 0;
      const under = wk > 0.01 ? Math.max(0, -((st.wdx ?? 0) * c.tipDir[0] + (st.wdz ?? 0) * c.tipDir[2])) : 0;
      const lean = (wk > 0.01 ? -((st.wdx ?? 0) * c.sideDir[0] + (st.wdz ?? 0) * c.sideDir[2]) * 0.6 * wk : 0) + (c.jYaw ?? 0);
      const kickR = Math.max(0, st.ruffle - 0.7 * wk);
      const rnd = 0.5 + 0.5 * Math.sin(c.k * 17 + c.x * 300 + c.y * 170);
      const small = c.bone === 'body' ? 1 : 0.3;
      const lift = down ? 0.9 : small * (0.06 + 0.3 * st.fluff + 0.35 * kickR * rnd + wk * (0.06 + 0.6 * under) * (0.6 + 0.4 * rnd) * (1 - 0.6 * st.wet)) - 0.08 * st.wet + (c.jLift ?? 0);
      _q.setFromAxisAngle(_x1, lift).premultiply(_q2.setFromAxisAngle(_y1, lean)).premultiply(c.q0);
      const show = down ? Math.min(1, 0.6 * st.ruffle + 0.3 * st.fluff + 0.4 * wk * under) * (1 - 0.6 * st.wet) : 1;
      if (show <= 0.05) return false;
      _s.set(c.wid * show, c.len * show, c.len * show);
      _p.addScaledVector(_n, down ? -0.02 * F.L : (c.bone === 'body' ? 0.004 : 0.0015) * F.L);
    }
    out.compose(_p, _q, _s);
    return true;
  }
}

/**
 * How much of its barbs a card bird gets drawn (0..1): the nearest `near` of them (k: its place, nearest
 * first) within `barbs` m × √ its length, faded over the last 30 %.
 */
export function barbDetail(k, d, L, T) {
  if (!T || !(T.barbs > 0) || k >= (T.near ?? 0)) return 0;
  const reach = T.barbs * Math.sqrt(Math.max(0.05, L));
  return d < reach ? clamp01((reach - d) / (0.3 * reach)) : 0;
}

/** How much light a loose feather lets through. */
const K_TRANS_LOOSE = 0.4;
/** The lift (rad) of the feather the beak is drawn through (rules birds.json preen.lift). */
const BIRD_PREEN_LIFT = BIRD_PREEN.lift;

/**
 * Each card's moult now (WP-BIRDS3; sim/featherMoult.js moultLength, rules coats.json feathers.moult): a dropped one
 * gone (c.gone), a growing one shorter and narrower (a pin feather), the down kept. m: how far through the moult (0..1).
 */
export function moultCards(cards, m, seed = 0.37, species = null) {
  for (const c of cards) {
    if (c.kind === KIND.down) continue;
    const f = moultLength(c, m, seed, species);
    if (f <= 0) c.gone = true;
    else if (f < 1) (c.len *= f), (c.wid *= 0.45 + 0.55 * f);
  }
  return cards;
}

/**
 * The card the beak is drawn through now (preening: sim/birdLife.js preenStroke's side and which): of the folded wing's
 * tertials and secondaries on that side, along their row. → its index, or -1.
 */
export function preenCard(lay, st) {
  const side = st.side > 0 ? 1 : -1;
  const list = ((lay.preenList ??= {})[side] ??= lay.cards.map((c, i) => [c, i]).filter(([c]) => (c.kind === KIND.tertial || c.kind === KIND.secondary) && Math.sign(c.sgn) === side && !c.gone).sort((p, q) => p[0].kind - q[0].kind || q[0].k - p[0].k).map(([, i]) => i));
  return list.length ? list[Math.min(list.length - 1, Math.floor(st.which * Math.min(list.length, 6)))] : -1;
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
