import * as THREE from 'three';
import { loadSailorAssets, OperatorFigure, LABELS, MOVING, operatorStub, limbIK, PALM } from '../operator/rig.js';
import { CUSTOM } from '../ai/customReg.js';
import { normalizeClip } from '../ai/customAnims.js';
import { customClipDefs, CREW_CLIPS } from '../ai/crews/crewClips.js';
import { CrowdFigures, FIG_FLAG, seedOf, CROWD_FIG } from './crowdFigures.js';
import { applyBones } from '../operator/ragdoll.js';
import BLANK from '../files/rules/blankPerson.json' with { type: 'json' };
import { FrigateOrders } from '../ui/frigateOrders.js';
import { LIVE } from './quality.js';
import { people, LEVEL } from './people.js';
import { mat } from './materials.js';
import { alwaysDrawn, figureCulled } from './culling.js';
import { fileShape, drawsShapesFrom } from './fileShapes.js';

/**
 * The frigate's crew drawn (src/ai/crews/crew.js: F.crew, stepped with her in src/vehicles/ship/frigateWorld.js),
 * in her own frame (a group under her drawing's: they ride her heave and roll, and go where she
 * goes), each frame from render/frigate.js FrigateDrawing.update:
 *
 *  - near the camera (CREW_LOD.near, the nearest CREW_LOD.full of them): the operator figure
 *    (operator/rig.js) on the seaman's body (loadSailorAssets: the sculpt without the soldier's
 *    shemagh, ear defenders and glasses: his bare head, ears and eyes, shaven, his neck open, his
 *    hands bare) dressed as a seaman (its 'sailor' outfit: the shirt, striped or plain,
 *    knee breeches, a kerchief, a knitted cap or a tarred hat, bare feet), playing his clip (a
 *    walk, the ladders, or one of the Ship clips: src/ai/crews/crewClips.js, installed here as custom
 *    clips, held at the phase the crew's logic has them at) with his hands and feet laid on what
 *    he works (the IK pose: the line, the capstan bar, the rungs, the sponge's staff, the vent),
 *    his body leant and lowered as the logic has it. Built a couple a frame;
 *  - farther: the instanced low-poly seaman (render/crowdFigures.js, kind 'sailor': the loose
 *    shirt with its sleeves rolled, knee breeches, bare calves or stockings, the kerchief, the cap
 *    or the tarred hat's brim) in his colours (a striped shirt as the mix of its two at a
 *    distance; his own skin; his hair under no hat): walking, climbing, leaning back on a line or
 *    into a bar, down when struck;
 *  - a man down (src/vehicles/core/aboard.js m.body): as his body lies (the ragdoll's bones, in the
 *    frame of the ship he lies on, or the world's held in the kraken's arm), the full figure's bones
 *    set from them (operator/ragdoll.js applyBones), the stand-in lying along his torso;
 *  - a pirate crew (src/ai/crews/crew.js pirateLook) in the 'pirate' outfit: rough mixed clothes,
 *    bandanas, sashes, no coats; their stand-ins in its colours (the bandana, the sash);
 *  - beyond CREW_LOD.far: nobody.
 *  - what they hold: the sponge and rammer on their staves (in the bore), the linstock with its
 *    glowing match, the maul, the handspike, the swab, a capstan bar shipped, the fiddle and bow
 *    (placed where the logic has them, between his hands); in a hand (on the figure's hand bone):
 *    a cartridge, a ball; the line hauled, from its lead to his hands.
 *
 *   driveCrew(d, dt)   (render/frigate.js: after driveFrigate)
 */
export const CREW_LOD = { near: 38, full: 18, far: 520, build: 2 };

/**
 * The full figures' animation by their distance (m): within bands[0] posed every frame, within
 * bands[1] every rates[1] frames, … beyond the last every rates[3] (rates: the tier's animRates,
 * render/quality.js LIVE, as a city's figures have them: render/enemies.js FIGURE_LOD), staggered
 * so they are not all posed in the same frame. Between, a man is only moved where he stands (his
 * place and heading); his clip changed, a body, or shown again: posed that frame. Posing (the clip,
 * the IK, his face) was ~5 % of the dock's frame with 18 men posed every frame.
 */
export const CREW_ANIM = { bands: [9, 18, 28] };

/**
 * The tier's reach of the full figures (m): as a city's people (render/quality.js LIVE.figFar:
 * medium 23, high 30, ultra 40; CREW_LOD.near the most), beyond it the instanced stand-ins (a
 * full figure is ~20 draws, ~12 more with the sun's shadow: 18 of them were most of the dock's
 * frame's draws). castShadow: within this × LIVE.figDetail a full figure throws the sun's shadow.
 */
export const CREW_TIER = { castShadow: 2 };
export const crewNear = () => Math.min(CREW_LOD.near + 2, LIVE.figFar ?? CREW_LOD.near);

/** Frames between a full figure's posings at this distance (m). */
export function crewEvery(d, rates = LIVE.animRates, bands = CREW_ANIM.bands) {
  let k = 0;
  while (k < bands.length && d >= bands[k]) k++;
  return rates[Math.min(rates.length - 1, k)] ?? 1;
}

let INSTALLED = false;
/** The crew's clips as custom clips (the figure plays them; the Rig's editor lists them, group 'Ship'). */
export function installCrewClips() {
  if (INSTALLED) return;
  INSTALLED = true;
  for (const d of customClipDefs()) {
    const c = normalizeClip(d);
    CUSTOM[c.id] = c;
    LABELS[c.id] = c.label;
  }
}

const SKIN = { light: [0.86, 0.69, 0.58], medium: [0.74, 0.55, 0.42], tan: [0.6, 0.42, 0.3], dark: [0.34, 0.23, 0.16] };
const _c = new THREE.Color();
const lin = (rgb) => (_c.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace), [_c.r, _c.g, _c.b]);
const V = () => new THREE.Vector3();
const _a = V(), _b = V(), _d = V(), _Y = new THREE.Vector3(0, 1, 0);
const _c3 = V(), _e = V(), _up = V(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();

/**
 * On her deck as she heels and pitches: upright: how much of the way a man stands to the world's
 * vertical (1) rather than square to her deck (0), his feet put on the sloping deck by the IK
 * (operator/rig.js groundFeet).
 */
export const CREW_DECK = { upright: 0.92 };
/** A climber's left (THREE.Vector3s): he faces in against `out` (his back to it), `up` along his climb: out × up. */
export const climbLeft = (out, up) => new THREE.Vector3().crossVectors(out, up).normalize();

/** Whether he stands on her deck (his feet on it: not aloft, climbing, on a ladder, seated or down). */
export function onDeck(m, P) {
  if (m.aloft || m.body?.bones || m.dead) return false;
  if (P.kind !== 'stand' && P.kind !== 'work' && P.kind !== 'walk') return false;
  if (P.torso || P.out || P.standIn?.sit || P.standIn?.down || P.standIn?.climb) return false;
  // (the ladders, the shrouds, a seat, the boarders' jump and swing: not on the deck's plane)
  return !/^stairs|climb|ladder|sit|seat|board|vault|jump|swing|zip|fall/i.test(P.clip ?? '');
}

/**
 * precompile(obj) -> Promise: the figures' shaders compiled ahead, off the scene (render/view.js sets
 * it, as for the soldiers: render/enemies.js warmUp). Until it settles the crew stays the stand-ins
 * and the page keeps running; drawn at once, the first full figure froze it while its program compiled.
 */
export const crewHooks = { precompile: null };

/**
 * Whether a crew's drawing is done loading (main.js figuresStatus): it has run with a camera, and
 * either no man is near enough for a full figure or the figures are loaded and every near man has his.
 * (A crew that has not started loading because it has not looked yet is not ready.)
 */
export function crewReady(c, now = performance.now()) {
  // (one no longer driven (a place frozen while away) waits on nothing)
  if (c?.updatedAt != null && now - c.updatedAt > 2000) return true;
  if (!c || !(c.frame > 0) || !c.looked) return false;
  if (!c.wanted) return true;
  return !!c.A && !c.pendingNear;
}

export function driveCrew(d, dt) {
  const F = d._sim;
  if (!F?.crew) return;
  if (!d._crew) d._crew = new CrewDrawing(d, F);
  d._crew.update(dt);
}

const _fq = new THREE.Quaternion(), _fe = new THREE.Euler(), _fv = new THREE.Vector3(), _tv = new THREE.Vector3();

export class CrewDrawing {
  /** o.orders false: no orders panel (the shipyard's men: render/shipyardDrawing.js); o.name: its group's. */
  constructor(d, F, o = {}) {
    installCrewClips();
    this.d = d;
    this.F = F;
    this.crew = F.crew;
    this.group = new THREE.Group();
    this.group.name = o.name ?? 'frigate:crew';
    this.group.userData.crew = this; // (for the tools: the drawing, F.crew)
    d.group.add(this.group);
    this.far = new CrowdFigures(80, { kind: 'sailor' });
    this.far.mesh.name = 'frigate:crew far';
    this.group.add(this.far.mesh);
    this.figs = new Map(); // man → { fig, seen }
    this.looks = new Map();
    this.props = new Props(this.group);
    // (the camera that draws her: a speck that is never seen tells us which, as it is drawn)
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
    this.probe = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    alwaysDrawn(this.probe, 'a speck never seen: its onBeforeRender tells which cameras draw the ship this frame');
    // (a water mirror's camera is drawn too, under the sea: the highest of this frame's is the eye)
    this.cams = new Map();
    this.probe.onBeforeRender = (r, sc, cam) => {
      if (!cam.isArrayCamera) this.cams.set(cam, this.frame);
    };
    this.frame = 0;
    this.group.add(this.probe);
    this.A = null;
    this.time = 0;
    this.cost = { ms: 0, avg: 0, full: 0, far: 0 };
    this.orders = o.orders !== false && typeof document !== 'undefined' ? new FrigateOrders(F) : null;
  }

  assets() {
    if (this.A) return this.A;
    if (!this.loading && typeof window !== 'undefined' && typeof Worker !== 'undefined') {
      this.loading = true;
      this.times = { t0: performance.now() };
      // (the figures' program compiling beside the sculpt, not after it: operator/rig.js operatorStub)
      const stub = crewHooks.precompile ? operatorStub() : null;
      if (stub) Promise.resolve(crewHooks.precompile(stub)).catch(() => {});
      loadSailorAssets({ lod: 'game' })
        .then((a) => this.warmUp(a))
        .then((a) => (this.A = a), () => (this.loading = false));
    }
    return null;
  }

  /** The figure's programs compiled before the first is drawn (crewHooks.precompile); never fails. */
  async warmUp(A) {
    if (this.times) this.times.loaded = Math.round(performance.now() - this.times.t0);
    const pre = crewHooks.precompile;
    const m0 = this.crew.men[0];
    if (!pre || !m0) return A;
    try {
      const fig = this.build(A, m0);
      fig.group.parent?.remove(fig.group);
      await pre(fig.group);
      fig.dispose?.();
    } catch {
      // (compiled when first drawn, then)
    }
    if (this.times) this.times.ready = Math.round(performance.now() - this.times.t0);
    return A;
  }

  lookOf(m) {
    let L = this.looks.get(m);
    if (!L) {
      const k = m.look;
      // (as the full figure has them: the shirt sRGB (its shader's uCloth); the breeches, the kerchief,
      // the cap and the hat linear (rig.js setOutfit's materials); his hair a '#rrggbb': Color.set makes it linear)
      const head = k.hat === 'bandana' && k.bandana ? lin(k.bandana) : k.hat === 'knit' ? (k.cap ?? [0.32, 0.04, 0.035]) : k.hat === 'tarred' || k.hat === 'cocked' || k.hat === 'tricorne' ? [0.06, 0.06, 0.07] : _c.set(k.hairColour ?? '#2a1c12').toArray();
      // (a striped shirt reads from afar as the mix of its cloth and its stripe)
      // (a coat or a leather apron over it: what shows from afar)
      const shirt = k.coat ?? (k.apron ? k.shirt.map((v, i) => v * 0.5 + k.apron[i] * 0.5) : k.waistcoat ? k.shirt.map((v, i) => v * 0.45 + k.waistcoat[i] * 0.55) : k.stripe ? k.shirt.map((v, i) => v * 0.6 + k.stripe[i] * 0.4) : k.shirt);
      // (each a little his own: the cloth's shade varies as worn and washed)
      const wash = 0.9 + 0.2 * ((seedOf(m.id) * 0.618) % 1);
      L = { cloth: lin(shirt.map((v) => Math.min(1, v * wash))), legs: k.breeches.slice(), skin: lin(SKIN[k.skin] ?? SKIN.medium), head, extra: (k.sash ? lin(k.sash) : k.kerchief ?? [0.7, 0.1, 0.1]).slice(), flags: (k.barefoot ? FIG_FLAG.bare : 0) | (k.hat === 'tarred' ? FIG_FLAG.brim : k.hat === 'cocked' || k.hat === 'tricorne' ? FIG_FLAG.tri : 0) | (k.coat ? FIG_FLAG.coat : 0) };
      this.looks.set(m, L);
    }
    return L;
  }

  update(dt) {
    const t0 = performance.now();
    this.time += dt;
    const d = this.d;
    const w = d.world;
    this.group.updateWorldMatrix(true, false); // (her frame only: the men's own are updated as they are posed, and by the frame's pass; all of them here was every figure's bones a third time)
    // the camera in her frame
    this.frame++;
    this.camera = null;
    for (const [cam, f] of this.cams) {
      if (f < this.frame - 3) this.cams.delete(cam);
      else if (!this.camera || cam.matrixWorld.elements[13] > this.camera.matrixWorld.elements[13]) this.camera = cam;
    }
    const eye = this.camera ? this.group.worldToLocal(this.camera.getWorldPosition(_a)).clone() : w?.eye ? this.group.worldToLocal(_a.set(w.eye[0], w.eye[1], w.eye[2])).clone() : null;
    const men = this.crew.men;
    const dist = new Map(men.map((m) => [m, eye ? Math.hypot(m.p[0] - eye.x, m.p[1] - eye.y, m.p[2] - eye.z) : 1e9]));
    const vis = d.group.visible !== false && (d.level ?? 0) < 3;
    const reach = crewNear();
    const cand = vis ? men.filter((m) => dist.get(m) < reach * (this.figs.get(m)?.fig.group.visible ? 1.1 : 1)).sort((a, b) => dist.get(a) - dist.get(b)).slice(0, CREW_LOD.full) : [];
    // (each asked of render/people.js: the cap of full figures is everyone's, a crew's and a riot's together, and
    // his full sculpt only among the nearest of all; the rest the stand-ins)
    const pst = (this.pst ??= new WeakMap());
    let askedFar = 0;
    const near = cand.filter((m) => {
      let st = pst.get(m);
      if (!st) pst.set(m, (st = {}));
      const far = people.ask(this.group.name === 'frigate:crew' ? 'crew' : 'yard', m, dist.get(m), { crowd: true, state: st }) === LEVEL.CROWD;
      askedFar += far ? 1 : 0;
      return !far;
    });
    const A = near.length ? this.assets() : this.A;
    this.looked ||= !!eye;
    this.updatedAt = performance.now();
    this.wanted = near.length > 0;
    const full = new Set();
    let built = 0;
    for (const m of near) {
      let it = this.figs.get(m);
      if (!it && A && built < CREW_LOD.build) {
        it = { fig: this.build(A, m) };
        this.figs.set(m, it);
        built++;
      }
      if (!it) continue;
      full.add(m);
      // (his full sculpt or the low one: render/people.js, not his own distance rule)
      it.fig.autoDetail = false;
      it.fig.setDetail?.(pst.get(m)?.lv === LEVEL.DETAIL);
      const shown = it.fig.group.visible && it.posedAt != null;
      it.fig.group.visible = true;
      it.k ??= this.stagger = (this.stagger ?? 0) + 1;
      it.dt = (it.dt ?? 0) + dt;
      const every = crewEvery(dist.get(m));
      // (his shadow: near only)
      const cast = dist.get(m) < CREW_TIER.castShadow * LIVE.figDetail;
      if (it.cast !== cast) {
        it.casters ??= [];
        if (it.cast === undefined) it.fig.group.traverse((o) => o.isMesh && o.castShadow && it.casters.push(o));
        it.cast = cast;
        for (const o of it.casters) o.castShadow = cast;
      }
      if (!shown || every <= 1 || m.body?.bones || it.fig.shown !== (m.pose?.clip ?? 'idle') || (this.frame + it.k) % every === 0) {
        this.pose(it.fig, m, it.dt);
        it.dt = 0;
        it.posedAt = this.frame;
      } else this.place(it.fig, m);
    }
    this.pendingNear = near.length - full.size;
    for (const [m, it] of this.figs) {
      if (full.has(m)) continue;
      it.fig.group.visible = false;
      it.posedAt = null;
      it.idle = (it.idle ?? 0) + dt;
      if (it.idle > 60 && this.figs.size > 30) {
        this.group.remove(it.fig.group);
        it.fig.dispose?.();
        this.figs.delete(m);
      }
    }
    // the stand-ins
    const F = this.far;
    F.begin();
    if (vis)
      for (const m of men) {
        if (full.has(m) || dist.get(m) > CREW_LOD.far) continue;
        const P = m.pose ?? {};
        const S = P.standIn ?? {};
        // (a body: lying along his torso where it lies)
        const bb = m.body?.bones ? this.bodyLocal(m) : null;
        if (bb) {
          F.add(bb.hips.x, bb.hips.y, bb.hips.z, m.yaw, this.lookOf(m), { quat: [bb.spine.x, bb.spine.y, bb.spine.z, bb.spine.w], pivot: CROWD_FIG.hip, scale: m.look.height, seed: m.id });
          continue;
        }
        // (sitting or kneeling on the deck: his hips down on it, or on his heels)
        const sit = S.sit ?? 0;
        const y = sit ? m.p[1] + (S.kneel ? 0.42 : 0.1) - CROWD_FIG.seatHip * m.look.height : m.p[1];
        F.add(m.p[0], y, m.p[2], P.yaw ?? m.yaw, this.lookOf(m), { speed: S.speed ?? (P.kind === 'walk' ? P.speed ?? 1.3 : 0), pose: P.kind === 'climb' || S.climb ? 'climb' : null, sit: sit ? 1 : 0, lean: S.lean ?? 0, down: !!S.down, scale: m.look.height, seed: m.id });
      }
    F.end(this.time);
    people.count(this.group.name === 'frigate:crew' ? 'crew' : 'yard', LEVEL.CROWD, Math.max(0, F.n - askedFar));
    // what they hold (near: placed; far: the long tools only)
    this.props.begin();
    if (vis)
      for (const m of men) {
        if (dist.get(m) > 140) continue;
        const it = full.has(m) ? this.figs.get(m) : null;
        for (const p of m.pose?.props ?? []) this.props.add(p, it?.fig, this.group, this.time, m.pose?.yaw ?? m.yaw, m.pose?.hands);
        const ln = m.pose?.line;
        if (ln) this.props.add({ kind: 'line', a: ln.from, b: ln.through }, null, this.group, this.time);
      }
    this.props.end();
    this.orders?.update(eye ? Math.hypot(eye.x, eye.z) : 1e9);
    const ms = performance.now() - t0;
    this.cost = { ms, avg: this.cost.avg + (ms - this.cost.avg) * 0.05, max: Math.max((this.cost.max ?? 0) * 0.995, ms), full: full.size, far: F.n, props: this.props.n };
    if (typeof window !== 'undefined') window[this.orders === null && this.group.name !== 'frigate:crew' ? '__yardDrawCost' : '__crewDrawCost'] = this.cost;
  }

  build(A, m) {
    const fig = new OperatorFigure(A, { zones: false, loadout: 'unarmed' });
    figureCulled(fig, 'crew'); // (his parts by their bones; behind a quay's sheds as the eye sees him: not drawn, render/culling.js)
    fig.autoFlash = false;
    // (the blank person with a seaman's kit, FEAT-274 WP-REBASE stage 2: src/files/rules/blankPerson.json everyday, as a
    // voyage's seamen carry; nothing of the soldier's, no armour, knife's sheath, flash-bang or torch on his belt: it was
    // those pieces hidden one by one)
    fig.setLoadout(BLANK.everyday);
    const k = m.look;
    // (WP-PERSON2: a person by his id, a man: the crew's bodies are men's)
    fig.setLooks({ skin: k.skin, hair: k.hat === 'none' ? k.hair : 'none', hairColour: k.hairColour, seed: m.id, sex: 'man' });
    if (k.outfit === 'pirate') fig.setOutfit({ id: 'pirate', cloth: k.shirt, mix: 1, breeches: k.breeches, stripe: k.stripe, hat: k.hat, bandana: k.bandana, sash: k.sash, waistcoat: k.waistcoat, baldric: k.baldric, earring: k.earring, boots: k.boots, skin: k.skin, ...(k.cap ? { cap: k.cap } : {}) });
    else fig.setOutfit({ id: 'sailor', cloth: k.shirt, mix: 1, breeches: k.breeches, stripe: k.stripe, kerchief: k.kerchief, hat: k.hat, skin: k.skin, barefoot: k.barefoot, ...(k.cap ? { cap: k.cap } : {}), ...(k.apron ? { apron: k.apron } : {}), ...(k.coat ? { coat: k.coat } : {}), ...(k.facings ? { facings: k.facings } : {}) });
    fig.group.scale.setScalar(k.height);
    // (no headset's microphone on a seaman)
    fig.headFrame?.traverse((o) => { if (o.geometry === A.mic || o.geometry === A.foam) o.visible = false; }); // (in the mic's own group: operator/rig.js parts.mic)
    fig.group.name = `${this.group.name} ${m.name}`;
    this.group.add(fig.group);
    return fig;
  }

  /**
   * A body's bones (src/vehicles/core/aboard.js m.body: in the frame of the ship it lies on, body.on; the
   * world's when on is null) in the world: Map bone → { position, quaternion } (operator/ragdoll.js applyBones).
   */
  bodyWorld(m) {
    const b = m.body;
    const M = new Map();
    const own = !b.on || b.on === this.F ? (b.on ? this.group.matrixWorld : null) : null;
    let R = null, qOn = null;
    if (b.on && b.on !== this.F) {
      // (the other ship: her pose now)
      const pose = b.on.ship.pose();
      const r = pose.R;
      R = new THREE.Matrix4().set(r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, 0, 0, 0, 1);
      qOn = new THREE.Quaternion().setFromRotationMatrix(R);
    }
    const qG = own ? this.group.getWorldQuaternion(new THREE.Quaternion()) : null;
    for (const [bone, v] of Object.entries(b.bones)) {
      const p = new THREE.Vector3(v.p[0], v.p[1], v.p[2]);
      const q = new THREE.Quaternion(v.q[0], v.q[1], v.q[2], v.q[3]);
      if (own) {
        p.applyMatrix4(own);
        q.premultiply(qG);
      } else if (qOn) {
        const w = b.on.ship.toWorld(v.p);
        p.set(w[0], w[1], w[2]);
        q.premultiply(qOn);
      }
      M.set(bone, { position: [p.x, p.y, p.z], quaternion: [q.x, q.y, q.z, q.w] });
    }
    return M;
  }

  /** A body's hips and spine in her frame (the crew's group): for the stand-in lying along it. */
  bodyLocal(m) {
    const W = this.bodyWorld(m);
    const h = W.get('hips'), s = W.get('spine') ?? h;
    if (!h) return null;
    this.group.updateMatrixWorld();
    const hips = this.group.worldToLocal(new THREE.Vector3(...h.position));
    const qG = this.group.getWorldQuaternion(new THREE.Quaternion()).invert();
    const spine = new THREE.Quaternion(...s.quaternion).premultiply(qG);
    return { hips, spine };
  }

  /** Between his posings (crewEvery): only where he stands and his heading. */
  place(fig, m) {
    fig.group.position.set(m.p[0], m.p[1], m.p[2]);
    this.turn(fig.group, m.pose?.yaw ?? m.yaw, onDeck(m, m.pose ?? {}));
    if (m.pose?.float) this.floatFaceDown(fig.group, m.pose.float);
  }

  /**
   * A dead man afloat (src/ai/commanders/naval.js, src/sim/shipWreck.js floatDrowned: FEAT-312): face down on
   * the waves, along his heading (world), pitched and rolled as they are under him; his middle where his
   * body floats (g.position, in her frame), his feet half his height behind it. Upright to the world, not to her.
   */
  floatFaceDown(g, f) {
    this.group.updateMatrixWorld();
    const qG = this.group.getWorldQuaternion(_fq).invert();
    _fe.set(Math.PI / 2 + (f.pitch ?? 0), f.yaw ?? 0, f.roll ?? 0, 'YXZ');
    g.quaternion.setFromEuler(_fe).premultiply(qG);
    // (his feet back from his middle along his length: the figure's origin is at his feet)
    _fv.set(0, 0.88, 0).applyQuaternion(g.quaternion);
    g.position.sub(_fv);
  }

  /**
   * His heading in her frame; standing on her deck, upright to the world as she heels and pitches (a
   * seaman stands to the vertical, not square to the deck: CREW_DECK.upright of it), about his feet
   * (the IK puts them on the sloping deck: CrewDrawing.ik ground).
   */
  turn(g, yaw, deck) {
    if (!deck) {
      g.rotation.set(0, yaw, 0);
      return;
    }
    // (the world's up in her frame: the crew's group's world turn undone)
    const qW = this.group.getWorldQuaternion(_q1).invert();
    _up.set(0, 1, 0).applyQuaternion(qW);
    _q2.setFromUnitVectors(_Y, _up);
    _q1.identity().slerp(_q2, CREW_DECK.upright);
    g.quaternion.setFromAxisAngle(_Y, yaw).premultiply(_q1);
  }

  /**
   * After the IK: each hand that has a point moved on by as far as its palm is from its wrist (the IK
   * puts the wrist on the point), so the hand closes round the staff, the line, the bar there.
   */
  palms(fig, o) {
    if (!o?.hands) return;
    const B = fig.bones;
    const g = fig.group;
    const fwd = _a.set(0, 0, 1).transformDirection(g.matrixWorld).clone();
    const up = _b.set(0, 1, 0).transformDirection(g.matrixWorld).clone();
    for (const s of ['L', 'R']) {
      const T = o.hands[s];
      if (!T) continue;
      const hand = B['hand' + s];
      hand.updateWorldMatrix(true, false);
      const wrist = hand.getWorldPosition(_d);
      const palm = hand.localToWorld(_c3.copy(PALM[s]));
      const off = palm.sub(wrist);
      if (off.lengthSq() < 1e-6) continue;
      const out = _e.set(s === 'L' ? 1 : -1, 0, 0).transformDirection(g.matrixWorld);
      const pole = o.elbow?.[s] ?? out.clone().multiplyScalar(0.8).addScaledVector(up, -0.6).addScaledVector(fwd, -0.3);
      for (const b of [B['upperArm' + s], B['foreArm' + s]]) fig.keepBone?.(b);
      limbIK(B['upperArm' + s], B['foreArm' + s], hand, T.clone().sub(off), pole);
    }
  }

  /**
   * His hands' contacts (the logic's, her frame: { L: { p, n, kind }, R }: on a ladder's hand ropes or rungs) in the
   * world, for operator/handReach.js (fig.handTouch; its objects kept on the figure). null: none.
   */
  touchWorld(fig, T) {
    if (!T) return null;
    const M = this.group.matrixWorld;
    const W = (fig._touchW ??= { L: null, R: null });
    for (const s of ['L', 'R']) {
      const c = T[s];
      if (!c) {
        W[s] = null;
        continue;
      }
      const o = (W[s] = fig._touchC?.[s] ?? { p: [0, 0, 0], n: [0, 1, 0], kind: c.kind, until: Infinity });
      (fig._touchC ??= {})[s] = o;
      _tv.set(c.p[0], c.p[1], c.p[2]).applyMatrix4(M).toArray(o.p);
      _tv.set(c.n[0], c.n[1], c.n[2]).transformDirection(M).toArray(o.n);
      o.kind = c.kind;
    }
    return W.L || W.R ? W : null;
  }

  /** His figure where the crew's logic has him: his clip at its phase, his hands and feet on what he works. */
  pose(fig, m, dt) {
    const P = m.pose ?? {};
    const g = fig.group;
    // (his hands on what the logic says they touch (a ladder's hand ropes or rungs), his hands only: operator/handReach.js, AAA-23)
    fig.handNear = true;
    fig.handTouch = null;
    if (m.body?.bones) {
      // a body (fallen, thrown, held by the kraken): every part where its ragdoll has it, blended in over a moment
      const W = this.bodyWorld(m);
      const h = W.get('hips')?.position;
      if (h) {
        const lp = this.group.worldToLocal(new THREE.Vector3(h[0], h[1], h[2]));
        g.position.set(lp.x, lp.y - 0.97, lp.z);
      }
      if (fig.shown !== 'idle') fig.play('idle', { fade: 0 });
      fig.setPhase(null);
      g.updateMatrixWorld(true);
      fig.setIKPose(null);
      fig.setFaceState(m.dead ? 'dead' : 'pain');
      fig.update(dt);
      fig.bodyT = fig.bodyOf === m.body ? (fig.bodyT ?? 0) + dt : 0;
      fig.bodyOf = m.body;
      applyBones(fig, W, Math.min(1, fig.bodyT / 0.15));
      return;
    }
    g.position.set(m.p[0], m.p[1], m.p[2]);
    const deck = onDeck(m, P);
    this.turn(g, P.yaw ?? m.yaw, deck);
    if (P.float) this.floatFaceDown(g, P.float);
    const clip = P.clip ?? 'idle';
    const custom = !!CREW_CLIPS[clip];
    if (fig.shown !== clip) fig.play(clip, { fade: 0.25 });
    if (custom) fig.setPhase(P.u ?? 0);
    else if (P.phase != null) fig.setPhase(P.phase); // (in step with something: a boat's oars)
    else {
      fig.setPhase(null);
      if (MOVING[clip] && P.speed) fig.setSpeed(P.speed / MOVING[clip]);
    }
    // (his head bowed or raised: reading the papers in his hands)
    fig.setLook?.(P.pitch ?? 0);
    g.updateMatrixWorld(true);
    const o = this.ik(P, deck ? m.p : null);
    fig.setIKPose(o);
    fig.handTouch = this.touchWorld(fig, P.touch);
    // his face (operator/faceAnim.js): a line of his said (m.speech: { text, dur }), knocked down, hauling
    if (m.speech) fig.say(m.speech);
    fig.setFaceState(m.dead ? 'dead' : m.hurt ? 'pain' : P.strain || P.line ? 'strain' : 'calm');
    fig.update(dt);
    // (his palms on what he holds, not his wrists)
    this.palms(fig, o);
  }

  /**
   * The logic's pose (her frame) as the figure's IK pose (the world). deck: where he stands on her
   * deck (her frame): the feet the clip leaves free put on it as she heels and pitches (operator/rig.js
   * groundFeet: the deck's plane through it, square to her up).
   */
  ik(P, deck = null) {
    if (!P.hands && !P.feet && !P.hips && !P.torso && !P.lean && !deck) return null;
    const M = this.group.matrixWorld;
    const pt = (p) => (p ? new THREE.Vector3(p[0], p[1], p[2]).applyMatrix4(M) : null);
    const dir = (p) => (p ? new THREE.Vector3(p[0], p[1], p[2]).transformDirection(M) : null);
    const o = { hands: { L: pt(P.hands?.L), R: pt(P.hands?.R) }, feet: { L: pt(P.feet?.L), R: pt(P.feet?.R) } };
    if (deck) o.ground = { p: pt(deck), n: dir([0, 1, 0]) };
    // (his feet only (a ladder's rungs: the shipyard's men, AAA-23 stage 4), or his back leant (at her rail, WP-REACH): his
    // hands left to the contact hook, operator/handReach.js)
    if (!P.hands && !P.torso && !P.out) o.handsFree = true;
    if (P.torso) {
      o.torso = dir(P.torso);
      o.hips = pt(P.hips);
      o.twist = P.twist ?? 0;
    } else if (P.lean) o.lean = P.lean;
    if (P.out) {
      // (climbing: the elbows and knees out from the shrouds; he faces in, against `out`, so his left is
      // out × up: FEAT-241, it was up × out, his right, and his elbows and knees were bent across him)
      const out = dir(P.out);
      const up = dir(P.torso ?? [0, 1, 0]);
      const left = climbLeft(out, up);
      o.elbow = { L: left.clone().multiplyScalar(0.6).addScaledVector(out, 1).addScaledVector(up, -0.4), R: left.clone().multiplyScalar(-0.6).addScaledVector(out, 1).addScaledVector(up, -0.4) };
      o.knee = { L: left.clone().multiplyScalar(0.5).addScaledVector(out, 0.8), R: left.clone().multiplyScalar(-0.5).addScaledVector(out, 0.8) };
    }
    return o;
  }

  dispose() {
    for (const it of this.figs.values()) it.fig.dispose?.();
    this.figs.clear();
    this.group.parent?.remove(this.group);
    this.orders?.dispose();
  }
}

// ------------------------------------------------------------------ what they hold

const MAT = {
  wood: mat('wood', { color: 0x7a5a38, wear: 0.3 }),
  dark: mat('woodDark', { color: 0x2a2420, rough: 0.85 }),
  iron: mat('iron', { color: 0x1c1c1e }),
  wool: mat('fabric', { color: 0x4a4038 }),
  flannel: mat('fabric', { color: 0xd8cfb0 }),
  rope: mat('rope', { color: 0x9a7f55 }),
  horn: mat('bone', { color: 0xc8b890, rough: 0.5 }),
  match: new THREE.MeshBasicMaterial({ color: 0xffa040 }),
  glow: new THREE.SpriteMaterial({ color: 0xff8a30, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
  swab: mat('fabric', { color: 0xb8ab88, dirt: 0.4 }),
  pale: mat('woodPale', { color: 0xc9a777 }),
  blade: mat('steel', { color: 0x8a8d90, rough: 0.4, side: THREE.DoubleSide, maps: false }),
  tar: mat('soot', { color: 0x0c0b0a, rough: 0.35, wet: 0.3 }),
  paper: mat('paper', { color: 0xf4f0e4, rough: 0.85 }), // (white sheets that read as paper in the evening's warm light)
};
/** The writing on the top sheet: a heading, lines of a hand, a list of names with sums against them. */
function writtenMat() {
  if (MAT.written) return MAT.written;
  if (typeof document === 'undefined') return (MAT.written = MAT.paper);
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 176;
  const x = c.getContext('2d');
  x.fillStyle = '#e9e0c8';
  x.fillRect(0, 0, 128, 176);
  // (turned half round: the box's top face has its v toward him and its u to his left)
  x.translate(128, 176);
  x.rotate(Math.PI);
  x.strokeStyle = 'rgba(40, 28, 18, 0.85)';
  x.lineCap = 'round';
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const line = (x0, y, len, w) => {
    x.lineWidth = w;
    x.beginPath();
    x.moveTo(x0, y);
    for (let t = x0; t < x0 + len; t += 3) x.lineTo(t, y + (rnd() - 0.5) * 2.2);
    x.stroke();
  };
  line(34, 16, 60, 2.2); // the heading
  for (let k = 0; k < 13; k++) {
    const y = 34 + k * 10;
    line(12, y, 52 + rnd() * 30, 1.1);
    if (k > 2) line(102, y, 14, 1.1); // a sum against a name
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return (MAT.written = mat('paper', { map: t, rough: 0.9 }));
}
/** The match's glow: a soft round spot (its texture drawn once, where there is a canvas). */
function glowMat() {
  if (!MAT.glow.map && typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,230,180,1)');
    g.addColorStop(0.25, 'rgba(255,150,60,0.7)');
    g.addColorStop(1, 'rgba(255,90,20,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
    MAT.glow.map = new THREE.CanvasTexture(c);
    MAT.glow.color.set(0xffffff);
    MAT.glow.needsUpdate = true;
  }
  return MAT.glow;
}
/**
 * The heads, ends and things held are a library file (WP-L): kit/tools/ship-tools, made by git e0001b44:scripts/makeRenderFiles.mjs
 * from the code that made them here (git e0001b44:scripts/renderFiles/frigateCrew.mjs), a piece each (render/fileShapes.js: asked
 * for now, the scene waits for it); the staves stay made here (a rod or a blade scaled to the staff's length).
 */
export const CREW_TOOLS = 'kit/tools/ship-tools';
drawsShapesFrom(CREW_TOOLS);
const NONE = new THREE.BufferGeometry();
/** A piece of the tools' file (shared); NONE till it is read. */
const tool = (name) => fileShape(CREW_TOOLS, name) ?? NONE;
/** A mesh of a piece, its shape set again once the file is in (made before: NONE). */
const toolMesh = (name, material) => {
  const m = new THREE.Mesh(tool(name), material);
  m.userData.tool = name;
  return m;
};
const fitTool = (m) => {
  if (m.userData.tool && m.geometry === NONE) m.geometry = tool(m.userData.tool);
  return m;
};
/** The cannon ball's radius in the file (scaled to p.r). */
const BALL_R = 0.066;
const unitRod = (r) => new THREE.CylinderGeometry(r, r, 1, 8).translate(0, 0.5, 0);
/** Each kind of tool: its staff (radius), its head (a piece of the tools' file, material) and what it is made of. */
const KIND = {
  sponge: { r: 0.022, mat: 'wood', head: ['Sponge head', 'wool'] },
  rammer: { r: 0.022, mat: 'wood', head: ['Rammer head', 'wood'] },
  linstock: { r: 0.016, mat: 'wood', tip: true },
  maul: { r: 0.02, mat: 'wood', end: ['Maul head', 'iron'] },
  handspike: { r: 0.028, mat: 'wood' },
  swab: { r: 0.018, mat: 'wood', end: ['Swab head', 'swab'] },
  bar: { r: 0.05, mat: 'wood' },
  pricker: { r: 0.006, mat: 'iron' },
  bow: { r: 0.006, mat: 'wood' },
  fiddle: { r: 0.08, mat: 'wood' },
  line: { r: 0.014, mat: 'rope' },
  // the shipwrights' (src/world/transport/sea/shipyard.js): the adze, the caulking mallet and its iron, the pit saw, the tar brush, the pump's brake; a plank or a roll of canvas on the shoulder
  adze: { r: 0.018, mat: 'wood', end: ['Adze blade', 'iron'] },
  mallet: { r: 0.016, mat: 'wood', end: ['Mallet head', 'pale'] },
  iron: { r: 0.008, mat: 'iron' },
  saw: { geo: new THREE.BoxGeometry(0.004, 1, 0.17).translate(0, 0.5, 0), mat: 'blade', head: ['Saw top handle', 'wood'], end: ['Saw bottom handle', 'wood'] },
  tarBrush: { r: 0.014, mat: 'wood', end: ['Tar brush', 'tar'] },
  brake: { r: 0.026, mat: 'wood' },
  plank: { geo: new THREE.BoxGeometry(0.24, 1, 0.045).translate(0, 0.5, 0), mat: 'pale' },
  canvas: { r: 0.11, mat: 'flannel' },
};
/** The things at a point or in a hand: a piece of the tools' file, material. */
const POINT = {
  ball: ['Ball', 'iron'],
  cartridge: ['Cartridge', 'flannel'],
  wad: ['Wad', 'rope'],
  horn: ['Powder horn', 'horn'],
  coil: ['Coil', 'rope'],
  // (boarders' cutlasses: src/ai/commanders/naval.js; a curved blade's straight stand-in, up from the hand)
  cutlass: ['Cutlass', 'iron'],
  // (a boarding pistol: its long barrel forward from the hand, the butt under it)
  pistol: ['Pistol', 'iron'],
  // (the shipyard: a captain's papers, a jack plane)
  papers: ['Papers', 'paper'],
  plane: ['Plane', 'wood'],
};

/** The staves that run in a gun's bore (their head there: turned about it, not moved off it). */
const IN_BORE = new Set(['sponge', 'rammer', 'pricker']);
/** A hand's point is on the staff when it lies within this of its line (m). */
export const GRIP_ON = 0.09;

/** A palm in her frame (the figure's hand bone, operator/rig.js PALM). */
export function palmAt(fig, s, frame, out = new THREE.Vector3()) {
  const hand = fig.bones['hand' + s];
  hand.updateWorldMatrix(true, false);
  return frame.worldToLocal(hand.localToWorld(out.copy(PALM[s])));
}

/**
 * A staff (p: { kind, a: its head, b: its end }, her frame) as his hands hold it now: through his
 * palms where the IK has put them (the logic gives the points; an arm that cannot reach, or the
 * clip's swing between posings, leaves the hand short of it). The hands whose points (hands: the
 * logic's, her frame) lie on the staff grip it: two, the staff along the line through both palms,
 * their places along it kept (its length too); in the bore (a sponge, a rammer) turned about its
 * head towards them; one, the staff carried with that palm. → { a, b } or null (no hand on it).
 */
export function staffInHands(p, fig, frame, hands) {
  const a = new THREE.Vector3(...p.a), b = new THREE.Vector3(...p.b);
  const ab = b.clone().sub(a);
  const L = ab.length();
  if (!(L > 0.05)) return null;
  const e = ab.clone().divideScalar(L);
  const grips = [];
  for (const s of ['L', 'R']) {
    const h = hands?.[s];
    if (!h) continue;
    const q = new THREE.Vector3(...h);
    const t = q.clone().sub(a).dot(e);
    if (t < -0.1 || t > L + 0.1) continue;
    if (q.distanceTo(a.clone().addScaledVector(e, t)) > GRIP_ON) continue;
    grips.push({ s, t, palm: palmAt(fig, s, frame) });
  }
  if (!grips.length) return null;
  if (grips.length === 1 || Math.abs(grips[1].t - grips[0].t) < 0.08) {
    // (one hand on it: carried with that palm)
    const g = grips[0];
    const d = g.palm.clone().sub(a.clone().addScaledVector(e, g.t));
    return { a: a.add(d).toArray(), b: b.add(d).toArray() };
  }
  const [g0, g1] = grips[0].t < grips[1].t ? grips : [grips[1], grips[0]];
  if (IN_BORE.has(p.kind)) {
    // (its head stays in the bore: the staff turned about it to pass between his palms)
    const mid = g0.palm.clone().add(g1.palm).multiplyScalar(0.5);
    const u = mid.sub(a);
    if (u.lengthSq() < 1e-6) return null;
    u.normalize();
    return { a: a.toArray(), b: a.clone().addScaledVector(u, L).toArray() };
  }
  const u = g1.palm.clone().sub(g0.palm);
  if (u.lengthSq() < 1e-6) return null;
  u.normalize();
  const a2 = g0.palm.clone().addScaledVector(u, -g0.t);
  return { a: a2.toArray(), b: a2.clone().addScaledVector(u, L).toArray() };
}

/** The tools in use this frame, from pools by kind (meshes kept, shown or hidden). */
class Props {
  constructor(parent) {
    this.parent = parent;
    this.pool = {};
    this.used = {};
    this.n = 0;
    this.geo = {};
  }
  begin() {
    this.used = {};
    this.n = 0;
  }
  take(key, make) {
    const P = (this.pool[key] ??= []);
    const i = (this.used[key] = (this.used[key] ?? 0) + 1) - 1;
    if (!P[i]) {
      P[i] = make();
      this.parent.add(P[i]);
    }
    P[i].visible = true;
    this.n++;
    return P[i];
  }
  end() {
    for (const [k, P] of Object.entries(this.pool)) for (let i = this.used[k] ?? 0; i < P.length; i++) P[i].visible = false;
  }
  /** One tool: a staff from a to b (its head at a), a thing at a point, or a thing in his hand (on the figure: its hand bone). */
  add(p, fig, frame, time, yaw = 0, hands = null) {
    const K = KIND[p.kind];
    if (K && p.a && p.b) {
      const rod = this.take(p.kind, () => {
        const m = new THREE.Mesh((this.geo[p.kind] ??= K.geo ?? unitRod(K.r)), MAT[K.mat]);
        m.castShadow = true;
        return m;
      });
      // (in his hands: the staff through his palms where the IK has put them, staffInHands)
      const fit = fig && hands ? staffInHands(p, fig, frame, hands) : null;
      _a.set(...(fit?.a ?? p.a));
      _b.set(...(fit?.b ?? p.b));
      _d.subVectors(_b, _a);
      const L = _d.length();
      rod.position.copy(_a);
      rod.quaternion.setFromUnitVectors(_Y, _d.normalize());
      rod.scale.set(1, Math.max(0.01, L), 1);
      if (K.head) {
        const h = fitTool(this.take(p.kind + ':head', () => toolMesh(K.head[0], MAT[K.head[1]])));
        h.position.copy(_a);
        h.quaternion.copy(rod.quaternion);
      }
      if (K.end) {
        const h = fitTool(this.take(p.kind + ':end', () => toolMesh(K.end[0], MAT[K.end[1]])));
        h.position.copy(_b);
        h.quaternion.copy(rod.quaternion);
      }
      if (K.tip) {
        // the linstock's match, smouldering: a glowing coal and its glow
        const c = fitTool(this.take('match', () => toolMesh('Match', MAT.match)));
        c.position.copy(_b);
        const s = this.take('glow', () => new THREE.Sprite(glowMat()));
        s.position.copy(_b);
        s.scale.setScalar(0.12 + 0.04 * Math.sin(time * 23) + 0.03 * Math.sin(time * 7.3));
      }
      return;
    }
    const Pt = POINT[p.kind];
    if (Pt) {
      const m = this.take(p.kind, () => {
        // (the papers: the sheets, and the top one's written face in its writing)
        const q = p.kind === 'papers' ? new THREE.Group().add(toolMesh('Papers', MAT.paper), toolMesh('Writing', writtenMat())) : toolMesh(Pt[0], MAT[Pt[1]]);
        q.traverse((o) => o.isMesh && (o.castShadow = true));
        return q;
      });
      m.traverse((o) => o.isMesh && fitTool(o));
      // (tilted to his eyes about his facing: a captain's papers)
      if (p.tilt != null) m.rotation.set(-p.tilt, yaw, 0, 'YXZ');
      if (fig && p.hand && p.at && p.kind === 'papers') {
        // in his hands (on the bones: where the IK put them): between them, or by its edge in his left
        const B = fig.bones;
        B.handL.getWorldPosition(_a);
        if (p.hand === 'both') _a.lerp(B.handR.getWorldPosition(_b), 0.5);
        frame.worldToLocal(_a);
        const c = Math.cos(yaw), s = Math.sin(yaw);
        // (forward a little, past the wrist to the fingers; by one hand, the sheet to his right of it)
        const side = p.hand === 'both' ? 0 : -0.09;
        m.position.set(_a.x + s * 0.06 + c * side, _a.y + 0.01, _a.z + c * 0.06 - s * side);
      } else if (p.at) m.position.set(p.at[0], p.at[1], p.at[2]);
      else if (fig && p.hand) {
        // in his hand, in its palm (both hands: between them)
        palmAt(fig, 'R', frame, _a);
        if (p.hand === 'both') _a.lerp(palmAt(fig, 'L', frame, _b), 0.5);
        m.position.copy(_a);
      } else {
        m.visible = false;
        this.n--;
        return;
      }
      m.scale.setScalar(p.kind === 'ball' ? (p.r ?? 0.066) / BALL_R : 1);
      if (p.kind === 'linstock') m.visible = false;
      return;
    }
    if (p.kind === 'linstock' && fig && p.hand) {
      // carried upright in his hand (in his palm)
      palmAt(fig, 'R', frame, _a);
      this.add({ kind: 'linstock', a: [_a.x, _a.y - 0.25, _a.z], b: [_a.x, _a.y + 0.75, _a.z] }, null, frame, time);
    }
  }
}

export { FIG_FLAG };
