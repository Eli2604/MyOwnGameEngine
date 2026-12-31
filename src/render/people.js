import { LIVE } from './quality.js';
import { lod } from './lod.js';
import { archetypeOf, dressedAs, sculptedLooks, sculptKeyOf, SCULPTS, CIVIL_KIT } from '../ai/archetypes.js';
import { seamanOutfit } from '../people/kit/outfits.js';
import { PRIMARY } from '../ai/loadout.js';
import { sideUniform } from '../ai/friendlyFire.js';
import { sideOf } from '../ai/sides.js';
import { agentBodyOf, bodySex } from '../sim/personLooks.js';
import { ownBody, withHands } from '../sim/body.js';

/**
 * One way of drawing people (PLAN3 ED; docs/engine/engine-audit.md §9). Every renderer that draws a
 * person (the soldiers' and townsfolk's render/enemies.js, a car's or a bike's occupants
 * render/cars.js, the boats' crews render/boatCrew.js, the frigate's and the yard's seamen
 * render/frigateCrew.js, a city's far residents render/cityLife.js, the submarine's crew) asks
 * this module three things, so a robe, a harness, a seaman's bare feet look the same from each and
 * one budget holds when they meet:
 *
 *  1. **Which level** (`people.ask(owner, who, d, { crowd })`), by his distance d (m, from the
 *     camera) and the tier (render/quality.js LIVE: figDetail, figFar, figFull, animRates):
 *       0 DETAIL  within figDetail and among the figFull nearest of all the owners' people: the full
 *                 figure with its full sculpt, his clothes by patterns live close up;
 *       1 FIGURE  within figFar (PEOPLE_FAR: in/out, the hysteresis): the full figure on its 'low'
 *                 meshes, his clothes by patterns baked (a robe stays a robe, not the outfit's cone);
 *       2 CROWD   farther, or past the tier's cap of full figures (`cap`: figFull × CAP_PER_FULL, the
 *                 nearest win, across every owner): the instanced low-poly human
 *                 (render/crowdFigures.js) in his clothes' colours and silhouette (farLookOf).
 *     An owner with no far form (crowd: false: a car's driver, a man in a boat, a soldier with his
 *     rifle) gets 0 or 1 and is counted against the cap all the same.
 *  2. **How often he is posed** (`people.every(d)`: frames between his animation and IK updates, the
 *     tier's animRates by the bands figDetail, figFar, 2 figFar; `people.due(state, d)` staggers them).
 *  3. **What he wears** (`dressOf(who, world)`): his own looks and outfit; else his archetype's
 *     outfit and sculpt (a magician's robe, a knight's tabard); else the scene's casting (castOf: a
 *     military scene's soldiers; a 1780s scene's seamen; anyone else a civilian dressed for the day,
 *     ai/archetypes.js dressedAs). Never a default soldier where the scene has none. dressFigure(fig, …)
 *     puts it on an operator figure (operator/rig.js), farLookOf(…) on the crowd's.
 *
 * Nothing to register or remove: a frame's asks settle the next frame's budget (as render/lod.js's).
 *
 *   people.ask(owner, who, d, { crowd, state }) → 0 | 1 | 2
 *   people.every(d) → frames; people.due(state, d) → pose now?
 *   people.count(owner, level, n)   people drawn by an owner without asking (a city's far crowd)
 *   people.stats() → { frame, cap, detail, figure, crowd, owners: { name: [detail, figure, crowd] } }
 *   peopleTier(L) → { detail, far, full, cap, rates }
 */
export const LEVEL = { DETAIL: 0, FIGURE: 1, CROWD: 2 };
/** Beyond this (m; in, out: the hysteresis) a person with a far form is drawn as the crowd (render/qualityApply.js sets it from LIVE.figFar). */
export const PEOPLE_FAR = { in: 23, out: 27 };
/** The most full figures at once across the owners: the tier's figFull (those at full detail) × this. */
export const CAP_PER_FULL = 6;
/** The detail distance's hysteresis (×): finer once nearer than detail × (1 − h), coarser past detail × (1 + h). */
export const DETAIL_HYST = 0.12;

/** The tier's numbers for people (render/quality.js LIVE; the ladder's close rung: faceNear and the figureLadder section). */
export function peopleTier(L = LIVE) {
  const full = L.figFull ?? 4;
  const FL = L.figureLadder ?? {};
  return { detail: L.figDetail ?? 6, far: L.figFar ?? PEOPLE_FAR.in, full, cap: Math.max(6, Math.round(full * CAP_PER_FULL)), rates: L.animRates ?? [1, 2, 4, 8], close: L.faceNear ?? 5, closeN: FL.closeN ?? 4, skin: FL.skin ?? 2, jewel: FL.jewel ?? 1, jiggle: FL.jiggle ?? 1, eyes: FL.eyes ?? 1, teeth: FL.teeth ?? 0, dq: FL.dq ?? 1, subdiv: FL.subdiv ?? 0 };
}

/** Frames between a person's posings at d m (the tier's animRates by figDetail, figFar, 2 figFar). */
export function animEvery(d, T = peopleTier()) {
  const b = [T.detail, T.far, T.far * 2];
  let k = 0;
  while (k < b.length && d >= b[k]) k++;
  return T.rates[Math.min(T.rates.length - 1, k)] ?? 1;
}

export class People {
  constructor() {
    this.frame = 0;
    this.lodFrame = -1;
    this.now = new Map(); // who → { owner, d, crowd, lv } asked this frame
    this.cutDetail = Infinity; // the figFull-th nearest of last frame: nearer may have full detail
    this.cutFull = Infinity; // the cap-th nearest with a far form: nearer may be a full figure
    this.counts = new Map(); // owner → [detail, figure, crowd] of this frame
    this.last = { frame: 0, cap: 0, detail: 0, figure: 0, crowd: 0, close: 0, owners: {} };
    this.stagger = 0;
    // the ladder's close rung (close below): the distances asked this frame, who asked, last frame's cut-off, who had it
    this.closeAsk = [];
    this.closeWho = new Set();
    this.closeN = 0;
    this.cutClose = Infinity;
    this.closeHad = new WeakSet();
    // (a rung forced on everyone, for the tools and the browser check: RUNG.CLOSE … RUNG.CROWD; null: by distance)
    this.force = null;
  }

  /** A new frame: last frame's asks give this one's cut-offs (called by ask when lod's frame moved or someone is asked twice). */
  begin(frame = this.frame + 1) {
    const T = peopleTier();
    const all = [...this.now.values()];
    this.prevAll = all;
    const ds = all.map((a) => a.d).sort((a, b) => a - b);
    this.cutDetail = ds.length > T.full ? ds[T.full - 1] : Infinity;
    const far = all.filter((a) => a.crowd).map((a) => a.d).sort((a, b) => a - b);
    // (those with no far form take their places first: the cap left over is the crowd-able's)
    const fixed = all.length - far.length;
    const room = Math.max(0, T.cap - fixed);
    this.cutFull = far.length > room ? (room > 0 ? far[room - 1] : -1) : Infinity;
    const owners = {};
    let detail = 0, figure = 0, crowd = 0;
    for (const [o, c] of this.counts) {
      owners[o] = c.slice();
      detail += c[0];
      figure += c[1];
      crowd += c[2];
    }
    this.last = { frame: this.frame, cap: T.cap, detail, figure, crowd, close: this.closeN, owners };
    // (the close rung: the closeN-th nearest of those asked last frame)
    const cs = this.closeAsk.sort((a, b) => a - b);
    this.cutClose = cs.length > T.closeN ? (T.closeN > 0 ? cs[T.closeN - 1] : -1) : Infinity;
    this.closeAsk = [];
    this.closeWho.clear();
    this.closeN = 0;
    this.now.clear();
    this.counts.clear();
    this.frame = frame;
  }

  /**
   * This frame's people of an owner, known before any of them is asked (render/enemies.js splitFar: ds their distances):
   * the cut-offs taken over them and last frame's others too, so one new this frame (a scene's first frame, a figure
   * just built) gets the level he will keep, not full detail and the close rung for a frame or two and then less (the
   * armoury's and the arena's figures flickered as they came in: FEAT-262). Only ever tightens last frame's cut-offs.
   */
  plan(owner, ds) {
    this.roll(null);
    if (this.force != null || !ds.length) return;
    const T = peopleTier();
    const all = (this.prevAll ?? []).filter((a) => a.owner !== owner).map((a) => a.d).concat(ds).sort((a, b) => a - b);
    if (all.length > T.full) this.cutDetail = Math.min(this.cutDetail, all[T.full - 1]);
    if (all.length > T.cap) this.cutFull = Math.min(this.cutFull, T.cap > 0 ? all[T.cap - 1] : -1);
    if (all.length > T.closeN) this.cutClose = Math.min(this.cutClose, T.closeN > 0 ? all[T.closeN - 1] : -1);
  }

  roll(who) {
    if (lod.frame !== this.lodFrame) {
      this.lodFrame = lod.frame;
      this.begin();
    } else if (who != null && this.now.has(who)) this.begin();
  }

  /**
   * The level for this frame of `who` (any object: the person), at d m from the camera, drawn by
   * `owner` (its name: the stats); o.crowd: whether the owner can draw him as the crowd; o.state: an
   * object of his kept between frames (the hysteresis: state.lv).
   */
  ask(owner, who, d, o = {}) {
    this.roll(who);
    const T = peopleTier();
    const st = o.state ?? null;
    const crowd = o.crowd !== false;
    const was = st?.lv ?? -1;
    let lv;
    if (this.force != null) lv = this.force >= RUNG.CROWD && crowd ? LEVEL.CROWD : this.force >= RUNG.FIGURE ? LEVEL.FIGURE : LEVEL.DETAIL;
    else if (crowd && (was >= 0 && was < LEVEL.CROWD ? d > PEOPLE_FAR.out : d > PEOPLE_FAR.in)) lv = LEVEL.CROWD;
    // (past the cap of full figures: the farthest of those with a far form; one that has his keeps it till 10 % past the cut)
    else if (crowd && d > (was >= 0 && was < LEVEL.CROWD ? this.cutFull * 1.1 : this.cutFull)) lv = LEVEL.CROWD;
    else {
      const near = was === LEVEL.DETAIL ? T.detail * (1 + DETAIL_HYST) : T.detail * (1 - DETAIL_HYST);
      lv = d < near && d <= (was === LEVEL.DETAIL ? this.cutDetail * 1.1 : this.cutDetail) ? LEVEL.DETAIL : LEVEL.FIGURE;
    }
    if (st) st.lv = lv;
    this.now.set(who ?? {}, { owner, d, crowd, lv });
    this.count(owner, lv);
    return lv;
  }

  /**
   * The ladder's close rung for `who` this frame (operator/rig.js ladderStep: RUNG.CLOSE): within the tier's close
   * reach (reach, else faceNear m; d as it counts on the reference view: a long lens brings him nearer) and among the closeN
   * nearest of everyone asked (last frame's cut-off). One that had it keeps it to 12 % past the reach and 10 % past
   * the cut (no flicker at either edge).
   */
  close(who, d, reach = null) {
    this.roll(null);
    if (who != null && this.closeWho.has(who)) this.begin();
    const T = peopleTier();
    if (this.force != null) return this.force === RUNG.CLOSE;
    const had = who != null && this.closeHad.has(who);
    if (!(d < (reach ?? T.close) * (had ? 1 + DETAIL_HYST : 1))) {
      if (had) this.closeHad.delete(who);
      return false;
    }
    if (who != null) this.closeWho.add(who);
    this.closeAsk.push(d);
    const ok = d <= (had ? this.cutClose * 1.1 : this.cutClose);
    if (who != null) ok ? this.closeHad.add(who) : this.closeHad.delete(who);
    if (ok) this.closeN++;
    return ok;
  }

  /** People an owner draws without asking (a city's far crowd: level 2), counted in the stats. */
  count(owner, lv, n = 1) {
    if (lv == null) return;
    let c = this.counts.get(owner);
    if (!c) this.counts.set(owner, (c = [0, 0, 0]));
    c[lv] += n;
  }

  /** Frames between his posings at d m. */
  every(d) {
    return animEvery(d);
  }

  /** Whether to pose him this frame (every(d), staggered by a number kept in state.k). */
  due(state, d) {
    const e = this.every(d);
    if (e <= 1) return true;
    state.k ??= ++this.stagger;
    return (lod.frame + state.k) % e === 0;
  }

  /** What was drawn last frame (the levels per owner, the cap): for the tools and the tests. */
  stats() {
    return this.last;
  }
}

/** The one the renderers ask. */
export const people = new People();

/* ---------------------------------------------------------------- the ladder (PLAN3 ET) */

/**
 * One level-of-detail ladder for a human (PLAN3 ET): the further away, the less of him is drawn
 * and simulated, rung by rung, each feature by the same rung (no feature with a reach of its own past its rung's):
 *   0 CLOSE   within the close reach (faceNear) and among the tier's closeN nearest of everyone's people: the face
 *             alive (expressions by its muscles, the eyes on what he attends to, saccades, blinks, the mouth with his
 *             voice, the nostrils and ears, tears, red eyes), the skin's fine detail (pores, goosebumps, freckles,
 *             bruises and scars in relief), jewellery and small kit, his fat and muscle swinging against his bones
 *             (PLAN3 FH: operator/rig.js jiggleStep), his hair's strands and cards (the tier's hair),
 *             his clothes and mantle simulated (the tier's cloth within clothNear)
 *   1 NEAR    the full sculpt (people.ask's DETAIL: within figDetail, among figFull): the face blinks only, the skin's
 *             detail baked (freckles, bruises and scars as colour; no pores, no goosebumps), no jewellery, the hair's
 *             shells (no strands), the clothes and mantle skinned (their baked drape on his bones)
 *   2 FIGURE  the figure on its low meshes (people.ask's FIGURE: within figFar): a painted face, no skin detail, the
 *             hair a painted cap, the clothes baked (the loose ones: a robe, a cloak, kept over the painted body)
 *   3 CROWD   the instanced crowd figure (render/crowdFigures.js): the colours and the silhouette only
 * The silhouette at every rung: the helmet, the shield, the weapon, the mantle (render/crowdFigures.js figureLook:
 * the crowd's helmet, shield, hood, coat's skirts and the long arm).
 */
export const RUNG = { CLOSE: 0, NEAR: 1, FIGURE: 2, CROWD: 3 };
export const RUNG_NAMES = ['close', 'near', 'figure', 'crowd'];

/**
 * What a rung allows (T: peopleTier): { face: the face's most (operator/faceAnim.js faceLod: 2 alive, 1 blinks, 0
 * still), skin: 2 fine detail, 1 baked colours, 0 none (capped by the tier's figureLadder.skin), jewel, jiggle (his
 * fat and muscle swinging: the close rung's, the tier's figureLadder.jiggle), hair: the
 * groom's tier at most (sim/groom.js hairLod: 3 strands and cards, 2, 1 shells, 0 painted; the tier's own `hair` the
 * cap), cloth: the cloth's tier at most (sim/clothDrape.js clothLod: 0 skinned or baked), dq: the volume-keeping skinning
 * (operator/dqSkin.js: the close and near rungs where the tier's figureLadder.dq; else linear), subdiv: the close head's
 * smooth subdivision (operator/headSubdiv.js, WP-DISPLACE: the close rung only, the tier's figureLadder.subdiv), silhouette: always }.
 */
export function rungAllows(rung, T = peopleTier(), L = LIVE) {
  const hair = L.hair ?? 1, cloth = L.cloth ?? 1;
  // (eyes: the close eye, FEAT-233: 2 the lash cards, tear line, caruncle and occlusion shell, the tier's figureLadder.eyes; 1 the wedge lashes; 0 none drawn)
  // (teeth: the teeth close up, FEAT-233 T2: 1 a mesh a tooth and the gums, the tier's figureLadder.teeth; 0 the painted strip)
  if (rung <= RUNG.CLOSE) return { face: 2, skin: Math.min(2, T.skin), jewel: !!T.jewel, jiggle: !!(T.jiggle ?? 1), hair, cloth, eyes: T.eyes ?? 1, teeth: T.teeth ?? 0, dq: !!(T.dq ?? 1), subdiv: T.subdiv ?? 0, silhouette: true };
  if (rung === RUNG.NEAR) return { face: 1, skin: Math.min(1, T.skin), jewel: false, jiggle: false, hair: Math.min(1, hair), cloth: 0, eyes: 0, teeth: 0, dq: !!(T.dq ?? 1), subdiv: 0, silhouette: true };
  return { face: 0, skin: 0, jewel: false, jiggle: false, hair: 0, cloth: 0, eyes: 0, teeth: 0, dq: false, subdiv: 0, silhouette: true };
}

/** The rung of a figure: his people level (0 DETAIL, 1 FIGURE, 2 CROWD) and whether he has the close rung. */
export const rungOf = (level, close = false) => (level >= LEVEL.CROWD ? RUNG.CROWD : level >= LEVEL.FIGURE ? RUNG.FIGURE : close ? RUNG.CLOSE : RUNG.NEAR);

/**
 * The ladder for a tier (render/quality.js LIVE, or a preset): a row a rung, { rung, name, reach (m: drawn so out
 * to it), budget (how many figures at once at most; Infinity: no cap), allows } — the docs' table and the tests'.
 */
export function ladderOf(L = LIVE) {
  const T = peopleTier(L);
  return [
    { rung: RUNG.CLOSE, name: 'close', reach: T.close, budget: T.closeN, allows: rungAllows(RUNG.CLOSE, T, L) },
    { rung: RUNG.NEAR, name: 'near', reach: T.detail, budget: T.full, allows: rungAllows(RUNG.NEAR, T, L) },
    { rung: RUNG.FIGURE, name: 'figure', reach: T.far, budget: T.cap, allows: rungAllows(RUNG.FIGURE, T, L) },
    { rung: RUNG.CROWD, name: 'crowd', reach: Infinity, budget: Infinity, allows: rungAllows(RUNG.CROWD, T, L) },
  ];
}

/* ---------------------------------------------------------------- what they wear */

/**
 * The scene's casting (who its people are when nobody said): world.casting { military, era, cold }
 * if the scene gives it; else military when anyone is a squad's man or on a side, the era the
 * world's (world.era: the 1780s docks), cold under 5 °C.
 */
const CAST = new WeakMap();
export function castOf(world) {
  if (!world || typeof world !== 'object') return { military: false, era: null, cold: false };
  const E = world.enemies ?? [];
  const c = CAST.get(world);
  if (c && c.n === E.length && c.casting === world.casting) return c.v;
  const C = world.casting ?? {};
  const military = C.military ?? E.some((e) => (e.squad || e.side) && !e.civilian && (e.archetype ?? 'soldier') === 'soldier' && !e.outfit);
  const era = C.era ?? world.era ?? null;
  const t = world.ambient ?? world.weather?.ambient ?? null;
  const v = { military: !!military, era, cold: C.cold ?? (t != null && t < 5) };
  CAST.set(world, { n: E.length, casting: world.casting, v });
  return v;
}

const seedNum = (s) => {
  if (typeof s === 'number') return Math.abs(s | 0);
  let h = 7;
  for (const ch of String(s ?? '')) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h);
};
const DRESS = new WeakMap();

/**
 * What a person wears: { outfit, looks, kit, bare, source } — source 'own' (his outfit or looks with
 * clothes), 'archetype' (a non-soldier archetype's outfit and sculpt), 'soldier' (a soldier, a squad's
 * man, a military scene's), 'seaman' (a period scene's), 'civilian' (anyone else: dressed for the day).
 * Cached per person (a fresh call after his outfit or looks change: dressOf.forget(who)).
 */
export function dressOf(who, world = null) {
  if (!who || typeof who !== 'object') return { outfit: null, looks: null, kit: null, bare: false, source: 'soldier' };
  const c = DRESS.get(who);
  if (c && c.outfitRef === who.outfit && c.looksRef === who.looks) return c.d;
  const d = dressNow(who, world);
  DRESS.set(who, { d, outfitRef: who.outfit, looksRef: who.looks });
  return d;
}
dressOf.forget = (who) => DRESS.delete(who);

function dressNow(who, world) {
  const bare = who.body === 'bare';
  if (who.outfit || who.looks?.cloth) return { outfit: who.outfit ?? null, looks: who.looks ?? null, kit: who.kit ?? null, bare, source: 'own' };
  const a = who.archetype && who.archetype !== 'soldier' ? who.archetype : null;
  if (a) {
    const key = sculptKeyOf(who);
    return { outfit: archetypeOf(a).outfit, looks: SCULPTS[key] ? sculptedLooks(key, who.looks ?? null) : who.looks ?? null, kit: who.kit ?? null, bare, source: 'archetype' };
  }
  // a soldier by what he is (a squad's man, a side's, armed) or the scene's
  const C = castOf(world);
  // (what he carries: his loadout, else his kit's primary, else, neither given, a rifle as guards always had: render/enemies.js loadoutOf)
  const P = who.kit ? PRIMARY[who.kit.primary] : null;
  const lo = who.loadout ?? (P ? P.loadout ?? 'rifle' : 'rifle');
  const armed = lo !== 'unarmed' && lo !== 'none';
  // (built from scratch, not the painted soldier with its boots, headset and gloves: his sculpt's body and
  // clothes by patterns, his own looks' fields over them, and only the kit his own file lists: WP-FIT, the armoury)
  if (who.squad || who.side || who.player || armed || (C.military && !who.civilian)) {
    const key = sculptKeyOf(who);
    let looks = !bare && SCULPTS[key] ? sculptedLooks(key, who.looks ?? null) : who.looks ?? null;
    // (a squad's or a side's soldier without looks of his own: his side's uniform as garments, not the soldier's painted
    // uniform with his side's colour over it: FEAT-274 WP-REBASE stage 2, ai/friendlyFire.js sideUniform; the far crowd's
    // colours from the same garments, render/crowdFigures.js garmentLook)
    if (!who.looks && !who.player && (who.squad || who.side) && looks?.cloth) looks = sideUniform(looks, sideOf(who));
    return { outfit: null, looks, kit: who.kit ?? null, bare, source: 'soldier' };
  }
  const k = seedNum(who.id ?? who.name);
  if (C.era != null && C.era < 1900) return { outfit: seamanOutfit(k, { skin: who.looks?.skin ?? 'medium' }), looks: who.looks ?? null, kit: { ...CIVIL_KIT }, bare: true, source: 'seaman' };
  const D = dressedAs(C.cold ? 'winter' : 'home', k);
  return { outfit: D.outfit, looks: { ...D.looks, ...(who.looks ?? {}) }, kit: D.kit, bare, source: 'civilian' };
}

/**
 * Put what he wears (dressOf) on an operator figure (operator/rig.js OperatorFigure): his looks (his
 * face seeded by who he is), his outfit (its pieces, its colours), none of the soldier's kit when he is
 * no soldier. Done once per figure and dress (fig.dressedAs).
 */
export function dressFigure(fig, who, world = null, D = dressOf(who, world)) {
  if (!fig || fig.dressedAs === D) return D;
  fig.dressedAs = D;
  // (WP-PERSON2: a person by default, of his own body's sex where he has one: sim/personLooks.js)
  // (FEAT-435: the scene's wounded (world.casting.wounded: a preset of personLooks.json bandages or a share) where his looks say none: sim/personLooks.js)
  const wounded = D.looks && D.looks.wounded === undefined && world?.casting?.wounded != null ? { wounded: world.casting.wounded } : {};
  fig.setLooks?.(D.looks ? { seed: who?.id ?? who?.name, ...(who?.body && !D.looks.sex ? { sex: bodySex(who.body) } : {}), ...wounded, ...D.looks } : null);
  fig.looksOf = D.looks ?? null;
  // (no body of his own: his seed's person's, one of a few classes: FEAT-349 WP-PERSONBODY, sim/personLooks.js agentBodyOf)
  // (WP-HANDSPLIT: a body of only his hands' anatomy counts as none, his person's worn with those hands: sim/body.js withHands)
  if (who && typeof who === 'object' && !ownBody(who.body) && fig.setBody) {
    const B = withHands(agentBodyOf(who, D.looks ? { seed: who.id ?? who.name, ...D.looks } : null), who.body?.hands, who.body?.headSkin);
    if (fig.bodyOf !== B) (fig.bodyOf = B), fig.setBody(B);
  }
  if (D.outfit && D.outfit.id !== 'soldier') fig.setOutfit?.(D.outfit);
  // (one in his own clothes that are no soldier's: none of the soldier's kit either; PLAN3 ET: a sitter's low meshes wore the carrier)
  // (a civilian of a side (the winter morning's driver: blue, neutral by default) is no soldier: FEAT-300, his helmet far
  // off and his hair close up)
  if (D.source !== 'soldier' && (D.source !== 'own' || (D.outfit && D.outfit.id !== 'soldier' && (who?.civilian || (!who?.squad && !who?.side))))) {
    fig.setArmour?.(false);
    if (fig.parts?.helmet) fig.parts.helmet.visible = false;
    if (fig.parts?.pack) fig.parts.pack.visible = false;
  }
  return D;
}

/**
 * The crowd figure's look (render/crowdFigures.js figureLook's input) for a person: his own outfit,
 * else his archetype's (a robe stays a robe far off), else what the scene casts him as.
 */
export function farDressOf(who, world = null) {
  const D = dressOf(who, world);
  return { ...who, outfit: D.outfit ?? who.outfit ?? archetypeOf(who).outfit, looks: who.looks ?? D.looks };
}
