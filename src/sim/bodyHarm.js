import { SEGMENT, posed, toWorld, stanceOf } from './anatomy.js';
import { thrownHost } from './thrown.js';
import { splatter, addDecal } from './wounds.js';
import { PERSON_KG } from './impact.js';
import { emitSound } from '../ai/perception.js';
import { simRandom } from './rng.js';
import { blastAt, blastReach, tntOf } from './blastLaw.js';

/**
 * What can happen to a body (PLAN3 DF): set on fire, crushed, thrown by a blast, a limb or the head
 * cut off. For every man of the world (w.enemies: a team's soldiers, guards, a city's people);
 * the render (render/bodyHarmFx.js, render/enemies.js) draws what the state says.
 *
 *  - **Burning** (`e.burn`; set going by anything that puts `e.onFire` on him: a fire he walks into,
 *    a fire arrow, the dragon, a fire bolt): the flames per region of his body (sim/bodyWeather.js
 *    BW_REGIONS: his clothes burning, climbing faster than they spread down or round, faster as he
 *    runs, slower wet), his clothes' fuel used up, the skin under charred (`char` per region: drawn as
 *    a soot crust over his skin and clothes: sim/bodyWeather.js, the mud mask's channel). His
 *    harm by the share of him alight. He **panics** first (runs, BURN.panic s; less the better
 *    trained), then **stops, drops and rolls** (rollLeft / rollRight, each roll smothering the
 *    flames), up again once out; water or a downpour puts him out. A dead man burns on till his
 *    clothes are gone (charred). `e.onFire` stays the flag the rest read (the flames drawn, the
 *    sound, the guards fleeing).
 *  - **Crushed** (`crushBody`, from sim/collapse.js's falling masonry): `e.crushed` { zone, k (0..1),
 *    t }: the part under the weight drawn flattened (render/bodyHarmFx.js: its bones squashed),
 *    blood pressed out under him; a head or a chest crushed past what it bears kills.
 *  - **Thrown by a blast** (`blastThrow`, from sim/fragments.js's push on him): past BLAST.throwDv m/s
 *    of Δv he goes as a body (sim/thrown.js, kind 'blast': through the air, off walls, down, rolling,
 *    hurt by what he hits), the dead too; drawn limp (the ragdoll).
 *  - **Severed** (`sever`; a sword's cut, `trySever`; a blast close to a limb, `blastSever`): the limb
 *    or the head off at the cut (`e.severed`: the anatomy's segments gone, his shots pass where it
 *    was: sim/anatomy.js posed), the bones of the figure there folded away (render/bodyHarmFx.js),
 *    the stump showing the cut (skin, fat, muscle, the bone and its marrow, by his anatomy: `cut`),
 *    bleeding hard (the artery's rate: a thigh's femoral, an arm's brachial), and the part a body of
 *    its own (`w.bodyParts`: tumbling, bouncing, rolling to rest, bleeding from its cut, a pool under
 *    it). The head: dead at once.
 *
 *   stepBodyHarm(sim, dt)            catching fire, burning, the parts flying; nothing without either
 *   setOnFire(e, region, now)        start the flames on a region
 *   crushBody(sim, e, zone, E, dir)  masonry on him (E J)
 *   blastThrow(sim, e, J)            an impulse (N·s, [x, y, z]) on him: true if he is thrown
 *   severChance(kind, seg, power)    a blade's chance to take a limb off
 *   trySever(sim, e, seg, kind, dir, o) / sever(sim, e, seg, o) / blastSever(sim, p, E, o)
 */
export const BURN = {
  catchFlame: 0.3, catchRate: 2, // (a flame over CATCH_FLAME in the air at his hips: caught at this rate a second)
  grow: 0.35, spread: 0.25, up: 2.2, down: 0.5, runK: 1.6, // (a region's flames: /s; to a neighbour: /s, up, down; running)
  fuel: 0.03, charClothes: 0.07, charSkin: 0.2, // (clothes used up /s at full flame; the skin charred /s, under clothes and bare)
  dmg: 9, // (health /s with all of him alight)
  panic: [1.2, 4.5], // (s of running: an elite man's .. a recruit's or a civilian's)
  roll: { dur: 1.1, dist: 1.6, put: 0.45 }, // (a roll: s, m, flame taken off each region a second while rolling)
  wet: 3, out: 0.03, // (water: flames off /s; under this a region is out)
  speed: 4.2, // (m/s he runs alight)
};
export const CRUSH = { kill: { head: 600, torso: 1400 }, full: 1500 };
export const BLAST = { throwDv: 2.2, up: 0.45, maxV: 14, severI: 380, severSpan: 650, severMax: 2 };
/** Each part that can come off: the rig's bone folded away, the segments with it, its mass (kg) and size (m), its bleeding (health /s, at once). */
export const PARTS = {
  neck: { bone: 'head', segs: ['head', 'neck'], kind: 'head', mass: 5, len: 0.28, r: 0.1, bleed: 30, dmg: 1e4, name: 'head' },
  upperArmL: { bone: 'upperArmL', segs: ['upperArmL', 'foreArmL', 'handL'], kind: 'arm', mass: 4, len: 0.66, r: 0.055, bleed: 3.5, dmg: 30, name: 'left arm' },
  upperArmR: { bone: 'upperArmR', segs: ['upperArmR', 'foreArmR', 'handR'], kind: 'arm', mass: 4, len: 0.66, r: 0.055, bleed: 3.5, dmg: 30, name: 'right arm' },
  foreArmL: { bone: 'foreArmL', segs: ['foreArmL', 'handL'], kind: 'forearm', mass: 1.8, len: 0.42, r: 0.048, bleed: 1.8, dmg: 20, name: 'left forearm' },
  foreArmR: { bone: 'foreArmR', segs: ['foreArmR', 'handR'], kind: 'forearm', mass: 1.8, len: 0.42, r: 0.048, bleed: 1.8, dmg: 20, name: 'right forearm' },
  handL: { bone: 'handL', segs: ['handL'], kind: 'hand', mass: 0.5, len: 0.18, r: 0.04, bleed: 0.8, dmg: 10, name: 'left hand' },
  handR: { bone: 'handR', segs: ['handR'], kind: 'hand', mass: 0.5, len: 0.18, r: 0.04, bleed: 0.8, dmg: 10, name: 'right hand' },
  thighL: { bone: 'thighL', segs: ['thighL', 'shinL', 'footL'], kind: 'leg', mass: 12, len: 0.92, r: 0.075, bleed: 6, dmg: 45, name: 'left leg' },
  thighR: { bone: 'thighR', segs: ['thighR', 'shinR', 'footR'], kind: 'leg', mass: 12, len: 0.92, r: 0.075, bleed: 6, dmg: 45, name: 'right leg' },
  shinL: { bone: 'shinL', segs: ['shinL', 'footL'], kind: 'shin', mass: 4.5, len: 0.52, r: 0.055, bleed: 2.6, dmg: 30, name: 'left lower leg' },
  shinR: { bone: 'shinR', segs: ['shinR', 'footR'], kind: 'shin', mass: 4.5, len: 0.52, r: 0.055, bleed: 2.6, dmg: 30, name: 'right lower leg' },
};
/** A blade's cut (J: a full swing of it). */
export const CUT_J = { longsword: 130, katana: 140, machete: 120, sword: 130, axe: 170 };
export const MAX_PARTS = 24;

const clamp01 = (x) => Math.max(0, Math.min(1, x));
/** His body's regions (sim/bodyWeather.js BW_REGIONS, the same order: not imported, that module reaches this one). */
export const BW_REGIONS = ['head', 'neck', 'chest', 'belly', 'back', 'seat', 'upperArmL', 'upperArmR', 'foreArmL', 'foreArmR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'];
const RI = Object.fromEntries(BW_REGIONS.map((r, i) => [r, i]));
/** Each region's neighbours: [region, 'up' | 'down' | 'side']. */
const ADJ = (() => {
  const A = {};
  const link = (a, b, dir) => {
    (A[a] ??= []).push([b, dir]);
    (A[b] ??= []).push([a, dir === 'up' ? 'down' : dir === 'down' ? 'up' : 'side']);
  };
  for (const s of ['L', 'R']) {
    link('foot' + s, 'shin' + s, 'up');
    link('shin' + s, 'thigh' + s, 'up');
    link('thigh' + s, 'seat', 'up');
    link('thigh' + s, 'belly', 'up');
    link('hand' + s, 'foreArm' + s, 'up');
    link('foreArm' + s, 'upperArm' + s, 'up');
    link('upperArm' + s, 'chest', 'side');
    link('upperArm' + s, 'back', 'side');
    link('thigh' + s, 'hand' + s, 'side'); // (his hands hang by his thighs)
  }
  link('seat', 'back', 'up');
  link('belly', 'chest', 'up');
  link('belly', 'seat', 'side');
  link('chest', 'back', 'side');
  link('chest', 'neck', 'up');
  link('back', 'neck', 'up');
  link('neck', 'head', 'up');
  return BW_REGIONS.map((r) => (A[r] ?? []).map(([b, d]) => [RI[b], d]));
})();
/** Where a fire starts on him by what lit it. */
export const IGNITE_AT = { ground: ['shinL', 'shinR', 'footL', 'footR'], arrow: ['chest'], dragon: ['chest', 'back', 'head'], bolt: ['shinL', 'thighR'] };

/* ------------------------------------------------------------------ burning */

/** Flames on region(s) of him (his clothes catch there): e.burn made, e.onFire set. */
export function setOnFire(e, regions = IGNITE_AT.ground, now = 0, k = 0.4) {
  const B = (e.burn ??= { r: new Float32Array(BW_REGIONS.length), char: new Float32Array(BW_REGIONS.length), fuel: new Float32Array(BW_REGIONS.length).fill(1), pre: new Float32Array(BW_REGIONS.length), t0: now, lit: false, phase: 'panic', rolls: 0 });
  for (const n of [].concat(regions)) {
    const i = RI[n];
    if (i != null) B.r[i] = Math.max(B.r[i], k);
  }
  if (!B.lit) {
    B.lit = true;
    B.t0 = now;
    B.phase = 'panic';
    // (the better drilled stop sooner: ai/experience.js skills, a civilian or a recruit later)
    const skill = { elite: 0, veteran: 0.25, regular: 0.5, recruit: 0.85 }[e.skill] ?? (e.civilian ? 1 : 0.5);
    B.panicUntil = now + BURN.panic[0] + (BURN.panic[1] - BURN.panic[0]) * skill;
  }
  e.onFire = Math.max(e.onFire ?? 0, 1);
  return B;
}
/** The share of him alight (0..1). */
export function burnArea(B) {
  if (!B) return 0;
  let s = 0;
  for (let i = 0; i < B.r.length; i++) s += B.r[i];
  return s / B.r.length;
}

/** One step of his flames: spread, fuel, char, harm, put out by rolling or water. */
export function stepBurn(e, dt, env = {}, rand = simRandom) {
  const B = e.burn;
  if (!B?.lit) return 0;
  const n = B.r.length;
  const run = env.speed > 2.5 ? BURN.runK : 1;
  const wet = env.wet ?? 0;
  const rolling = B.phase === 'roll';
  for (let i = 0; i < n; i++) {
    const r = B.r[i];
    if (r <= 0) continue;
    const fuel = B.fuel[i];
    // the flames grow on what there is to burn (the clothes; bare skin and fat less)
    const cap = fuel > 0.05 ? 1 : 0.35;
    // (rolling, pressed to the ground: smothered, it does not grow)
    if (!rolling) B.r[i] = Math.min(cap, r + dt * BURN.grow * run * (cap - r) * 2);
    B.fuel[i] = Math.max(0, fuel - dt * BURN.fuel * r * run);
    B.char[i] = Math.min(1, B.char[i] + dt * r * (fuel > 0.3 ? BURN.charClothes : BURN.charSkin));
    // to the neighbours: up fast (the flames climb), round and down slower
    for (const [j, dir] of ADJ[i]) {
      if (B.r[j] > 0 || B.fuel[j] <= 0.02) continue;
      // (heat builds in the cloth next to it till it catches: B.pre)
      const k = BURN.spread * run * r * (dir === 'up' ? BURN.up : dir === 'down' ? BURN.down : 1);
      B.pre[j] += k * dt * (0.75 + 0.5 * rand());
      if (B.pre[j] >= 1) B.r[j] = 0.12;
    }
  }
  // rolling (each region in turn pressed to the ground), water: the flames off
  const off = (rolling ? BURN.roll.put : 0) + wet * BURN.wet;
  let area = 0;
  for (let i = 0; i < n; i++) {
    if (off > 0) B.r[i] = Math.max(0, B.r[i] - off * dt * (rolling ? 0.6 + 0.8 * rand() : 1));
    if (B.r[i] < BURN.out) B.r[i] = 0;
    area += B.r[i];
  }
  area /= n;
  B.area = area;
  if (area <= 0) {
    B.lit = false;
    e.onFire = 0;
    return 0;
  }
  e.onFire = Math.max(e.onFire ?? 0, 1);
  return area;
}

/* ------------------------------------------------------------------ crushed, thrown */

/** A piece of masonry of E J on his zone (sim/collapse.js): crushed (drawn so), killed past what it bears. */
export function crushBody(sim, e, zone, E, dir = [0, -1, 0]) {
  const w = sim.world;
  const now = w.time ?? 0;
  const k = clamp01(E / CRUSH.full);
  const C = (e.crushed ??= { zones: {}, k: 0, t: now });
  C.zones[zone] = Math.min(1, (C.zones[zone] ?? 0) + k);
  C.k = Math.max(C.k, C.zones[zone]);
  C.t = now;
  C.dir = dir.slice();
  const kill = CRUSH.kill[zone === 'head' ? 'head' : zone === 'torso' ? 'torso' : 'none'];
  if (kill && E >= kill && !e.dead) {
    sim.ai?.damage ? sim.ai.damage(e, 1e4) : ((e.health = 0), (e.dead = true));
    w.events?.push({ type: 'crushedDead', pos: e.p.slice(), time: now, name: `${e.name ?? 'a man'}: his ${zone === 'head' ? 'skull' : 'chest'} crushed (${Math.round(E)} J)` });
  }
  // blood pressed out of him onto the ground
  if (E > 200 && w.decals) addDecal(w, [e.p[0], e.p[1] + 0.02, e.p[2]], [0, 1, 0], Math.min(0.7, 0.2 + E / 3000), 'blood');
  return C;
}

/**
 * An impulse J (N·s) on him from a blast: past BLAST.throwDv of Δv thrown as a body (sim/thrown.js,
 * kind 'blast'), the dead too. Returns true if thrown.
 */
export function blastThrow(sim, e, J) {
  const w = sim.world;
  if (!e?.p || e.thrown || e.held || e.tkHeld || e.aboard != null || e.mount || e.rope || e.inCar || e.buried) return false;
  const dv = Math.hypot(J[0], J[1], J[2]) / PERSON_KG;
  if (dv < BLAST.throwDv) return false;
  const now = w.time ?? 0;
  // (mostly up from a blast at his feet: he goes up and over, a little out; a blast at his side throws him across)
  const L = Math.hypot(J[0], J[2]) || 1;
  const s = Math.min(BLAST.maxV, dv) / dv;
  const out = Math.max(Math.hypot(J[0], J[2]) / PERSON_KG, 0.5 * dv) * s;
  const v = [(J[0] / L) * out, Math.min(BLAST.maxV * 0.6, Math.max(0, J[1] / PERSON_KG) * s * 0.6 + BLAST.up * dv * s + 0.8), (J[2] / L) * out];
  e.thrown = { kind: 'blast', phase: 'air', at: 0, start: now, dir: [J[0] / L, J[2] / L], c: [e.p[0], e.p[1] + 0.97, e.p[2]], v, power: 1, from: e.p[1], downUntil: now + 2.5 + Math.min(3, dv * 0.4), rolled: 0, walls: 0, landings: 0 };
  e.limp = { v: v.slice() };
  e.knock = { v: v.slice(), until: now + 3, down: true };
  w.events?.push({ type: 'blastThrown', pos: e.p.slice(), time: now, name: `${e.name ?? 'a man'} thrown ${Math.hypot(v[0], v[2]).toFixed(1)} m/s by the blast` });
  return true;
}

/* ------------------------------------------------------------------ severed */

/** A blade's chance (0..1) to take the part at seg off in one cut; power: the hand behind it (1 a regular man). */
export function severChance(kind, seg, power = 1) {
  const P = PARTS[seg];
  const S = SEGMENT[seg];
  const E = (CUT_J[kind] ?? 0) * power;
  if (!P || !S || !E) return 0;
  const frac = S.bone?.fracture ?? 300;
  return clamp01((E - 0.6 * frac) / (1.2 * frac)) * (seg === 'neck' ? 0.6 : 1);
}
/** A cut by a blade at seg: severed by its chance. o: { rand, power }. */
export function trySever(sim, e, seg, kind, dir, o = {}) {
  const P = severChance(kind, seg, o.power ?? 1);
  if (!(P > 0) || e.severed?.[seg]) return null;
  if ((o.rand ?? simRandom)() >= P) return null;
  return sever(sim, e, seg, { dir, cause: kind, speed: 1.5 });
}
/** The cut's anatomy (m): what the stump and the part show, from his segment there. */
export function cutOf(seg) {
  const S = SEGMENT[seg];
  const r = S?.r ?? 0.05;
  const bone = S?.bone?.r ?? r * 0.25;
  return { r, bone, marrow: bone * 0.55, fat: Math.min(r * 0.3, 0.012 + r * 0.12), skin: 0.003, ring: !!S?.bone?.ring };
}

/**
 * Take the part at seg (a PARTS key) off him: the segments gone, the stump bleeding, the part a body
 * of its own in w.bodyParts. o: { dir (the cut's way: the part flies off along it), speed, cause }.
 */
export function sever(sim, e, seg, o = {}) {
  const w = sim.world;
  const P = PARTS[seg];
  if (!P || !e?.p || e.severed?.[seg]) return null;
  const now = w.time ?? 0;
  // where the part is now: its segments' ends, posed as he stands (his own frame → the world)
  const segs = posed(e).filter((q) => P.segs.includes(q.seg.id));
  const S = (e.severed ??= {});
  for (const s of P.segs) S[s] = true;
  (e.cuts ??= []).push({ seg, bone: P.bone, kind: P.kind, cut: cutOf(seg), t: now, cause: o.cause ?? 'cut' });
  const first = segs.find((q) => q.seg.id === (seg === 'neck' ? 'neck' : seg)) ?? segs[0];
  const last = segs[segs.length - 1] ?? first;
  const a = toWorld(e, first?.a ?? [0, 1, 0]);
  const b = seg === 'neck' ? toWorld(e, SEGMENT.head.b) : toWorld(e, last?.b ?? [0, 0.5, 0]);
  const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  let ax = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const L = Math.hypot(...ax) || 1;
  ax = ax.map((x) => x / L);
  const d = o.dir ?? [0, 0.3, 1];
  const dl = Math.hypot(...d) || 1;
  const sp = o.speed ?? 2;
  const v = [(d[0] / dl) * sp + (e.v?.[0] ?? 0), (d[1] / dl) * sp + 1.2, (d[2] / dl) * sp + (e.v?.[2] ?? 0)];
  const spin = [(simRandom() - 0.5) * 10, (simRandom() - 0.5) * 6, (simRandom() - 0.5) * 10];
  const part = { id: (w._partId = (w._partId ?? 0) + 1), of: e, seg, kind: P.kind, segs: P.segs.slice(), c, axis: ax, v, spin, len: P.len, r: P.r, mass: P.mass, t0: now, rest: false, still: 0, bleed: 6, pooled: false, cut: cutOf(seg), look: { cloth: e.looks?.garmentColour ?? e.outfitColor ?? null, skin: e.looks?.skin ?? null, kit: !!e.kit } };
  const list = (w.bodyParts ??= []);
  list.push(part);
  if (list.length > MAX_PARTS) list.shift();
  // the stump: bleeding hard (its artery), the shock of it; a head off: dead
  e.bleed = (e.bleed ?? 0) + P.bleed;
  e.lastHitT = now;
  const zone = SEGMENT[seg]?.zone ?? 'torso';
  (e.wounds ??= {})[zone] = (e.wounds[zone] ?? 0) + 1;
  (e.woundList ??= []).push({ seg, zone, kind: o.cause ?? 'cut', type: 'amputation', at: first?.a ?? [0, 1, 0], dir: d.slice(), severed: true, bleed: P.bleed, vessels: [], organs: [], effects: ['amputation'], t: now });
  if (P.kind === 'arm' || P.kind === 'forearm' || P.kind === 'hand') e.canFire = false;
  if (P.kind === 'leg' || P.kind === 'shin') {
    e.crawling = true;
    e.speedFactor = 0.18;
  }
  if (!e.dead) {
    if (sim.ai?.damage) sim.ai.damage(e, P.dmg);
    else {
      e.health = (e.health ?? 100) - P.dmg;
      if (e.health <= 0) e.dead = true;
    }
  }
  if (sim.rand || w.drops) splatter(sim, a, d.map((x) => x / dl), 2.2);
  w.events?.push({ type: 'severed', pos: a.slice(), time: now, name: `${e.name ?? 'a man'}: his ${P.name} cut off (${o.cause ?? 'a cut'})`, seg });
  emitSound(w, { pos: a, loudness_dB: e.dead ? 50 : 85, kind: e.dead ? 'impact' : 'shout', source: e });
  return part;
}

/** The impulse on a body (Pa·s) at d m from E J in the open (sim/blastLaw.js blastAt's Ib). */
const impulseAt = (E, d) => blastAt(tntOf(E), d).Ib;
/**
 * A blast of E J at p on the men round it: a limb close to it torn off by its impulse there (past
 * BLAST.severI Pa·s, surely past severI + severSpan), at most BLAST.severMax each; the head rarely.
 * o: { rand, load (sim/blast.js: the blast's load at a point, its shadow and reflections) }. → the parts made.
 */
export function blastSever(sim, p, E, o = {}) {
  const w = sim.world;
  const rand = o.rand ?? simRandom;
  const out = [];
  const reach = blastReach(tntOf(E) * 4, 'Ib', BLAST.severI) + 1; // (×4: the most its reflections make of it)
  for (const e of w.enemies ?? []) {
    if (!e?.p || e.aboard != null || Math.hypot(e.p[0] - p[0], e.p[2] - p[2]) > reach + 1) continue;
    let n = 0;
    for (const q of posed(e)) {
      const id = q.seg.id;
      const key = id === 'head' ? null : id === 'neck' ? 'neck' : PARTS[id] ? id : null;
      if (!key || e.severed?.[id] || n >= BLAST.severMax) continue;
      const m = toWorld(e, [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2, (q.a[2] + q.b[2]) / 2]);
      const d = Math.hypot(m[0] - p[0], m[1] - p[1], m[2] - p[2]);
      const I = o.load ? o.load(m).Ib : impulseAt(E, d);
      const P = clamp01((I - BLAST.severI) / BLAST.severSpan) * (key === 'neck' ? 0.25 : key.startsWith('thigh') || key.startsWith('upperArm') ? 0.6 : 1);
      if (P > 0 && rand() < P) {
        const dir = [m[0] - p[0], m[1] - p[1] + 0.3, m[2] - p[2]];
        const part = sever(sim, e, key, { dir, speed: Math.min(18, 3 + I / 80), cause: 'blast' });
        if (part) {
          out.push(part);
          n++;
        }
      }
    }
  }
  return out;
}

/** The parts flying and lying: tumbling, off the ground and the walls, bleeding from the cut. */
const G = 9.81, SUB = 1 / 60;
function stepParts(sim, dt) {
  const w = sim.world;
  const L = w.bodyParts;
  if (!L?.length || !L.some((q) => !q.rest || q.bleed > 0)) return;
  let host = null;
  for (const q of L) {
    if (q.bleed > 0) {
      q.bleed = Math.max(0, q.bleed - dt);
      // drops from the cut end (the one nearer the stump: -axis)
      if (w.drops && simRandom() < dt * 6 * Math.min(1, q.bleed / 2)) {
        const e0 = [q.c[0] - q.axis[0] * q.len * 0.5, q.c[1] - q.axis[1] * q.len * 0.5, q.c[2] - q.axis[2] * q.len * 0.5];
        w.drops.push({ p: e0, v: [(simRandom() - 0.5) * 0.4, q.rest ? 0 : 0.2, (simRandom() - 0.5) * 0.4], life: 3 });
      }
    }
    if (q.rest) {
      if (!q.pooled && w.decals) {
        q.pooled = true;
        addDecal(w, [q.c[0] - q.axis[0] * q.len * 0.4, q.c[1] - q.r + 0.01, q.c[2] - q.axis[2] * q.len * 0.4], [0, 1, 0], 0.12 + q.mass * 0.015, 'blood');
      }
      continue;
    }
    host ??= thrownHost(sim);
    for (let left = dt; left > 1e-9; left -= SUB) {
      const h = Math.min(SUB, left);
      q.v[1] -= G * h;
      // across: a wall turns it back
      for (const a of [0, 2]) {
        const n = q.c[a] + q.v[a] * h;
        const t = q.c.slice();
        t[a] = n + Math.sign(q.v[a]) * q.r;
        if (host.solid(t[0], t[1], t[2])) q.v[a] *= -0.3;
        else q.c[a] = n;
      }
      q.c[1] += q.v[1] * h;
      // tumbling: the axis turned by the spin
      const s = q.spin, x = q.axis;
      const c = [s[1] * x[2] - s[2] * x[1], s[2] * x[0] - s[0] * x[2], s[0] * x[1] - s[1] * x[0]];
      for (let i = 0; i < 3; i++) x[i] += c[i] * h;
      const l = Math.hypot(...x) || 1;
      for (let i = 0; i < 3; i++) x[i] /= l;
      // the ground under each end: pushed out, bounced, the spin and the slide taken off; lying down along it
      let touch = false;
      for (const sg of [-0.5, 0.5]) {
        const e0 = [q.c[0] + x[0] * q.len * sg, q.c[1] + x[1] * q.len * sg, q.c[2] + x[2] * q.len * sg];
        const fl = host.floor(e0[0], e0[2], e0[1] + 0.3) ?? 0;
        const pen = fl + q.r - e0[1];
        if (pen > 0) {
          touch = true;
          q.c[1] += pen * 0.5;
          if (q.v[1] < 0) q.v[1] = -q.v[1] * 0.25;
          q.v[0] *= 0.82;
          q.v[2] *= 0.82;
          for (let i = 0; i < 3; i++) s[i] *= 0.8;
        }
      }
      if (touch) {
        x[1] *= 0.9;
        const l2 = Math.hypot(...x) || 1;
        for (let i = 0; i < 3; i++) x[i] /= l2;
      }
      const sp = Math.hypot(...q.v) + Math.hypot(...s) * 0.1;
      q.still = touch && sp < 0.25 ? q.still + h : 0;
      if (q.still > 0.4 || now(w) - q.t0 > 20) {
        q.rest = true;
        q.v = [0, 0, 0];
        q.spin = [0, 0, 0];
        break;
      }
    }
  }
}
const now = (w) => w.time ?? 0;

/* ------------------------------------------------------------------ each step */

const CATCH_EVERY = 0.25;
/**
 * Every step: who walks into flames catches fire (looked at every CATCH_EVERY s, staggered), the
 * burning burn (his flames, his panic, his roll), the parts fly. Nothing more than a flame lookup a
 * man every quarter second when nobody burns and nothing flies.
 */
export function stepBodyHarm(sim, dt) {
  const w = sim.world;
  const t = now(w);
  const air = !!(w.flame && sim.airCellAt);
  for (const e of w.enemies ?? []) {
    if (!e?.p || e.aboard != null) continue;
    // walking into fire: caught (his legs first)
    if (air && !e.burn?.lit && (e._fireT = (e._fireT ?? simRandom() * CATCH_EVERY) - dt) <= 0) {
      e._fireT = CATCH_EVERY;
      const a = sim.airCellAt(e.p[0], e.p[1] + 0.6, e.p[2]);
      if (a >= 0 && w.flame[a] > BURN.catchFlame && simRandom() < CATCH_EVERY * BURN.catchRate) setOnFire(e, IGNITE_AT.ground, t);
    }
    // put on fire by someone else (e.onFire set: an arrow, the dragon, a bolt)
    if (e.onFire > 0 && !e.burn?.lit) setOnFire(e, e.fireFrom ? IGNITE_AT[e.fireFrom] ?? IGNITE_AT.ground : e.onFire >= 12 ? IGNITE_AT.dragon : e.onFire >= 10 ? IGNITE_AT.arrow : IGNITE_AT.ground, t);
    if (!e.burn?.lit) {
      if (e.bodyCtl === 'burn') endBurnCtl(e, t);
      continue;
    }
    stepBurning(sim, e, dt, t);
  }
  stepParts(sim, dt);
}

function wetOf(sim, e) {
  const w = sim.world;
  let wet = 0;
  if ((e.wading ?? 0) > 0.6 || e.swimming || e.submerged > 0.3) wet = 3;
  const rain = sim.weather?.rain ?? sim.weather?.rainRate ?? 0;
  if (rain > 20 && !w.indoor) wet = Math.max(wet, 0.15 * Math.min(1, rain / 60));
  return wet;
}

function stepBurning(sim, e, dt, t) {
  const B = e.burn;
  const area = stepBurn(e, dt, { speed: e.bodyCtl === 'burn' && B.phase === 'panic' ? BURN.speed : e.speed ?? 0, wet: wetOf(sim, e) });
  if (!e.dead) {
    if (area > 0) sim.ai?.damage ? sim.ai.damage(e, BURN.dmg * area * dt) : (e.health = (e.health ?? 100) - BURN.dmg * area * dt);
    if ((e.health ?? 100) <= 0) e.dead = true;
  }
  if (!B.lit) {
    sim.world.events?.push({ type: 'fireOut', pos: e.p.slice(), time: t, name: `${e.name ?? 'a man'}: the flames on him out${B.rolls ? ` after ${B.rolls} rolls` : ''}` });
    endBurnCtl(e, t);
    return;
  }
  // the dead, the downed, a man thrown or held: he burns where he is
  if (e.dead || e.down || e.thrown || e.held || e.tkHeld || e.buried || e.rope) {
    if (e.bodyCtl === 'burn') e.bodyCtl = null;
    return;
  }
  e.bodyCtl = 'burn';
  e.state = e.squad && !e.guard ? e.state : 'flee';
  if (B.phase === 'panic' && t >= B.panicUntil) {
    B.phase = 'roll';
    B.rollT = t;
    B.rollSide = simRandom() < 0.5 ? 1 : -1;
    sim.world.events?.push({ type: 'stopDropRoll', pos: e.p.slice(), time: t, name: e.name ?? 'a man' });
  }
  if (B.phase === 'panic') {
    // running, mindless: on along where he faces, turning off what is in the way
    B.dir ??= (e.yaw ?? 0) + (simRandom() - 0.5) * 2;
    if (!moveOn(sim, e, Math.sin(B.dir), Math.cos(B.dir), BURN.speed * dt)) B.dir += Math.PI * (0.5 + simRandom());
    e.yaw = B.dir;
    e.moving = true;
    e.speed = BURN.speed;
    if (e.anim !== 'run') {
      e.anim = 'run';
      e.animT = t;
    }
    if (simRandom() < dt * 0.8) emitSound(sim.world, { pos: [e.p[0], e.p[1] + 1.6, e.p[2]], loudness_dB: 90, kind: 'shout', source: e });
    return;
  }
  // stop, drop and roll: a roll to one side, then back
  e.moving = false;
  e.speed = 0;
  const k = (t - B.rollT) / BURN.roll.dur;
  if (k >= 1 || e.anim !== (B.rollSide > 0 ? 'rollLeft' : 'rollRight')) {
    if (k >= 1) {
      B.rollSide = -B.rollSide;
      B.rolls++;
    }
    B.rollT = t;
    e.anim = B.rollSide > 0 ? 'rollLeft' : 'rollRight';
    e.animT = t;
    e.animDur = BURN.roll.dur;
  }
  // (sideways along the ground, to his left or right)
  const sx = Math.cos(e.yaw ?? 0) * B.rollSide, sz = -Math.sin(e.yaw ?? 0) * B.rollSide;
  moveOn(sim, e, sx, sz, (BURN.roll.dist / BURN.roll.dur) * dt);
}

function endBurnCtl(e, t) {
  if (e.bodyCtl !== 'burn') return;
  e.bodyCtl = null;
  e.moving = false;
  if (e.burn) {
    e.burn.phase = 'out';
    e.burn.dir = null;
  }
  if (!e.dead && !e.down) {
    e.anim = 'getUp';
    e.animT = t;
    e.stunnedUntil = Math.max(e.stunnedUntil ?? 0, t + 1);
  }
}

/** A step of d m along (x, z): on the ground, not into a wall (the guards' rules where there are). */
function moveOn(sim, e, x, z, d) {
  const nx = e.p[0] + x * d, nz = e.p[2] + z * d;
  const ai = sim.ai;
  if (ai?.blocked && ai.blocked(nx, nz, e.p[1])) return false;
  const fl = ai?.floorAt ? ai.floorAt(nx, nz, e.p[1] + 0.6) : e.p[1];
  if (fl == null || Math.abs(fl - e.p[1]) > 0.6) return false;
  e.p[0] = nx;
  e.p[2] = nz;
  e.p[1] = fl;
  return true;
}

/** (for the render and tests) his stance for the parts: as sim/anatomy.js has it. */
export const stanceFor = (e) => stanceOf(e);
