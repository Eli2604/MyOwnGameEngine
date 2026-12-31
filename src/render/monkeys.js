import * as THREE from 'three';
import { MBONES, MBI, monkeyBuild, monkeyRest, monkeyNumbers, monkeyVariant, monkeyFiguresSettled, monkeyFace, monkeyPrims } from './monkeyAnatomy.js';
import { sculptCreatureFace, sculptFaceFollow, creatureFaceLod, creatureFaceLight, creatureFaceMood, CREATURE_FACE } from './creatureFace.js';
import { monkeyPoseOf, solveMonkey, blendMonkey, rootPitch } from './monkeyPose.js';
import { LOD_K } from './creatureSculpt.js';
import { requestSculpt, sculptNow, SCULPT_WORKER } from './sculptClient.js';
import { skinGeometry, coatMaterial, dressFur, keyedOver, groomSculptFur, sculptCards } from './apes.js';
import { CoatCardRung, coatsRead } from './coatCards.js';
import { COAT_RULES } from '../sim/coatCards.js';
import { ApeFace, apeFaceState } from './apeFace.js';
import { tiersOf } from './quality.js';
import { cullSkinned } from './culling.js';
import { flatRig } from './boneRig.js';

/**
 * Monkeys drawn (sim/monkeys.js: w.monkeys): sculpted as the great apes are, not tubes (render/
 * monkeyAnatomy.js: the masses of a macaque's, a capuchin's, a langur's body, its slender hands
 * and long grasping feet in proportion, its tail, its figure's sculpt prims: the scene waits for them,
 * filesReady; render/creatureSculpt.js melts and meshes them,
 * off the main thread: render/sculptClient.js), over the apes' skeleton and a tail of five bones,
 * posed by aims (render/monkeyPose.js: the palms flat on the bough, the feet planted as it walks,
 * hand over hand up a trunk, the tail held in its arch).
 *
 *  - Its coat: hair in shells over the skin (render/apes.js coatMaterial, finer strands), its
 *    colours by the build (a macaque's olive-brown, its face and sitting pads pink; a capuchin's
 *    dark coat, its cream face, throat and shoulders under a dark cap; a langur's grey with a
 *    black face, hands and feet); the face, the palms and the soles bare.
 *  - Its face moves (render/apeFace.js, as an ape's): blinks, the brows, the lips, its threat and
 *    its calls, by the distance and the tier.
 *  - Quality scales with the hardware (MONKEY_TIERS): the sculpt's grid, the shells, from how far
 *    each of three levels of detail is kept; the finest for the nearest few only.
 *  - Two draws a monkey near (its skin; its shells, instanced, over the coarsest level); the nearest CAP drawn.
 *
 *   new MonkeyRenderer(parent); update(world, time, dt, eye); setQuality(preset); stats
 *   monkeyTemplate(build, tier)   the sculpt of a build (the tests)
 */
export const MONKEY_TIERS = tiersOf('monkeys'); // (render/quality.js: the presets' `monkeys`)
/** How many monkeys are drawn at most (the nearest). */
export const CAP = 24;
/** Hair: strands a metre (finer than an ape's). */
const DENSITY = 1100;

const TEMPLATES = new Map();
/** A build's sculpt at a tier: its rest, its levels of detail (asked of the worker; made here where there is none). */
export function monkeyTemplate(build, tier = MONKEY_TIERS.high) {
  const key = `${build}|${tier.cell}|${tier.shells}`;
  let T = TEMPLATES.get(key);
  if (T) return T;
  T = { build, B: monkeyNumbers(build), rest: monkeyRest(build), tier, lods: [null, null, null], furs: [null, null, null], data: [null, null, null], pending: [false, false, false] };
  T.sculptLod = (l) => (T.data[l] ??= sculptNow('monkey', build, tier.cell * LOD_K[l]));
  T.ready = (l) => !!T.data[l];
  T.request = (l) => {
    if (T.data[l] || T.pending[l]) return true;
    T.pending[l] = requestSculpt('monkey', build, tier.cell * LOD_K[l], (M) => {
      T.pending[l] = false;
      T.data[l] ??= M;
    });
    return T.pending[l];
  };
  T.geometry = (l) => {
    if (T.lods[l]) return T.lods[l];
    return (T.lods[l] = skinGeometry(T.sculptLod(l), 0, 0.8));
  };
  T.furGeometry = (l) => {
    const n = l === 0 ? tier.shells : l === 1 ? Math.max(2, Math.ceil(tier.shells / 2)) : 0;
    if (!n || !T.data[2]) return null;
    return (T.furs[l] ??= skinGeometry(T.data[2], n, 0.8, true));
  };
  TEMPLATES.set(key, T);
  return T;
}

/** One monkey's figure: its bones (set in its own frame by the solve), its skin once a level of it is there, its face. */
function buildMonkey(m, tier) {
  const T = monkeyTemplate(monkeyBuild(m.species, m.coat), tier);
  const root = new THREE.Group();
  const bones = MBONES.map(([n]) => {
    const o = new THREE.Bone();
    o.name = n;
    root.add(o);
    return o;
  });
  const inv = T.rest.map((p) => new THREE.Matrix4().makeTranslation(-p[0], -p[1], -p[2]));
  // (keyable: its bones as a hierarchy for a clip by keys over the solve, kept under its species: FEAT-208, render/apes.js keyedOver)
  const R = flatRig(MBONES.map(([n]) => n), (n) => MBONES[MBI[n]][1]);
  const F = { root, bones, skeleton: new THREE.Skeleton(bones, inv), mesh: null, T, lod: -1, ape: true, P: null, S: null, m, face: new ApeFace(m.seed ?? 0.5), R, b: R.b, clipKey: `species:${monkeyBuild(m.species, m.coat)}`, phase: 0, gait: null };
  // (its face close up as an ape's, WP-ANIMALHEADS3: render/creatureFace.js, rules creatureFace.json under its build)
  const build = monkeyBuild(m.species, m.coat);
  F.close = sculptCreatureFace(F, build, monkeyFace(build), T.rest, monkeyPrims(build)?.head, MBI);
  return F;
}

function skinMonkey(F, l) {
  const g = F.T.geometry(l);
  if (!F.mesh) {
    F.mesh = new THREE.SkinnedMesh(g, F.coatMat ?? coatMaterial(DENSITY));
    F.mesh.bind(F.skeleton, new THREE.Matrix4());
    F.mesh.receiveShadow = true;
    F.root.add(F.mesh);
    cullSkinned(F.mesh, { pad: 0.1 }); // (by its bones: render/culling.js)
  } else F.mesh.geometry = g;
  F.lod = l;
  F.mesh.castShadow = l < 2;
}

const MONKEY_BONE_NAMES = MBONES.map((b) => b[0]);

export class MonkeyRenderer {
  constructor(parent) {
    this.parent = parent;
    this.group = new THREE.Group();
    this.group.name = 'monkeys';
    parent.add(this.group);
    this.figs = new Map();
    this.tier = MONKEY_TIERS.high;
    this.world = null;
    this.stats = { monkeys: 0, drawn: 0, calls: 0, triangles: 0, ms: 0, sculptMs: 0, waiting: 0, faces: 0 };
    // their coats' guard-hair cards close up by the tier (render/coatCards.js; FEAT-334): their share of its budget
    this.coatCards = new CoatCardRung(COAT_RULES.share.monkeys);
  }

  /** The tier's coat cards (src/files/rules/coats.json). */
  setCoatTier(name) {
    this.coatCards.setTier(name);
  }

  setQuality(preset) {
    const t = MONKEY_TIERS[preset?.name] ?? MONKEY_TIERS.high;
    if (t === this.tier) return;
    this.tier = t;
    this.clear();
  }

  clear() {
    for (const F of this.figs.values()) {
      this.group.remove(F.root);
      F.skeleton.dispose();
    }
    this.figs.clear();
    this.asked = null;
  }

  /** The scene ready once its monkeys' figures (their builds' prims) are in, or given up on (render/sceneReady.js). */
  filesReady(world) {
    // (and a troop placed but not yet made: sim/monkeys.js makes it at the first step, after the scene could say ready: FEAT-223)
    const builds = (world?.monkeys ?? []).map((m) => monkeyBuild(m.species, m.coat));
    for (const pr of world?.props ?? []) if (pr.type === 'monkeys' && !pr.troop) builds.push(monkeyBuild(pr.params?.species, pr.params?.coat && pr.params.coat !== 'auto' ? pr.params.coat : pr.params?.species));
    return !builds.length || monkeyFiguresSettled(builds);
  }

  /** Every build of the scene's monkeys asked of the worker at once, coarsest first. */
  prefetch(list) {
    this.asked ??= new Set();
    for (const m of list) {
      const b = monkeyBuild(m.species, m.coat);
      if (this.asked.has(b)) continue;
      this.asked.add(b);
      const T = monkeyTemplate(b, this.tier);
      for (const l of [2, 1, 0]) T.request(l);
    }
  }

  /** eye: the camera's position in the world's frame. */
  update(world, time, dt, eye) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    if (world !== this.world) {
      this.world = world;
      this.clear();
    }
    const all = world?.monkeys ?? [];
    const st = this.stats;
    st.monkeys = all.length;
    st.drawn = st.calls = st.triangles = st.waiting = st.faces = 0;
    st.sculptMs = 0;
    if (!all.length && !this.figs.size) return;
    // (drawn once their builds' figures are read: the prims the sculpts are made of, render/monkeyAnatomy.js)
    for (const m of all) if (!monkeyVariant(monkeyBuild(m.species, m.coat))) return;
    const tier = this.tier;
    if (SCULPT_WORKER.on) this.prefetch(all);
    const dist = (m) => (eye ? Math.hypot(eye.x - m.p[0], eye.y - m.p[1], eye.z - m.p[2]) : 0);
    // (the nearest CAP of them drawn; the finest level for the nearest few)
    const ds = all.map(dist);
    const sorted = [...ds].sort((a, b) => a - b);
    const list = all.length > CAP ? all.filter((m, i) => ds[i] <= sorted[CAP - 1]).slice(0, CAP) : all;
    const nearCut = all.length > tier.near ? sorted[tier.near - 1] : Infinity;
    const live = new Set(list);
    for (const [m, F] of this.figs)
      if (!live.has(m)) {
        this.group.remove(F.root);
        F.skeleton.dispose();
        this.figs.delete(m);
      }
    const k = Math.min(1, Math.max(0, dt || 0.016) * 9);
    let sculpted = false;
    const coatNear = [];
    for (const m of list) {
      const d = dist(m);
      let F = this.figs.get(m);
      if (m.hidden || d > tier.far) {
        if (F) F.root.visible = false;
        continue;
      }
      if (!F) {
        F = buildMonkey(m, tier);
        this.figs.set(m, F);
        this.group.add(F.root);
      }
      const sz = m.size ?? 1;
      const want = d < tier.lod[0] * sz && d <= nearCut ? 0 : d < tier.lod[1] * sz ? 1 : 2;
      if (want !== F.lod) {
        const T = F.T;
        let l = -1;
        if (T.ready(want) || T.lods[want]) l = want;
        else if (T.request(want)) {
          st.waiting++;
          for (const c of want === 0 ? [1, 2] : want === 1 ? [0, 2] : [1, 0]) if (l < 0 && T.ready(c)) l = c;
          if (l < 0) l = F.lod;
        } else if (!sculpted || F.lod < 0) {
          // (no worker: the coarsest first, there at once; the finer ones as it comes near, one a frame)
          const tg = F.lod < 0 && !T.lods[want] ? 2 : want;
          const s0 = typeof performance !== 'undefined' ? performance.now() : 0;
          if (!T.lods[tg]) sculpted = true;
          T.geometry(tg);
          st.sculptMs += (typeof performance !== 'undefined' ? performance.now() : 0) - s0;
          l = tg;
        } else l = F.lod;
        if (l >= 0 && l !== F.lod) skinMonkey(F, l);
      }
      F.root.visible = !!F.mesh;
      if (!F.mesh) continue;
      // where it is, its frame turned by the sim's pitch (a slope, a leap, a swing); its pose eased, solved
      F.root.position.set(m.p[0], m.p[1], m.p[2]);
      F.root.rotation.set(rootPitch(m), m.yaw ?? 0, 0, 'YXZ');
      F.root.scale.setScalar(sz);
      const aim = monkeyPoseOf(m, time);
      const cyclic = m.anim === 'walk' || m.anim === 'run' || m.anim === 'climb';
      if (!F.P) F.P = aim;
      else blendMonkey(F.P, aim, F.anim === m.anim && cyclic ? Math.min(1, k * 3) : k);
      F.P.tailT = aim.tailT;
      F.anim = m.anim;
      // its face, by the distance and the tier (not on the coarsest level)
      const jaw0 = F.P.jaw;
      const fc = F.lod < 2 && F.mesh.geometry.userData.face ? F.face.update(m, time, dt || 0.016, d, 0.4 * (F.T.B.head ?? 1) * sz) : null;
      F.P.face = fc ? fc.bones : null;
      if (fc) (F.P.jaw = jaw0 + fc.jaw * 0.8), st.faces++;
      F.S = solveMonkey(F.T.rest, F.P, F.S);
      F.P.jaw = jaw0;
      F.root.rotation.z = F.P.rootRoll ?? 0;
      for (let i = 0; i < F.bones.length; i++) {
        const b = F.bones[i], p = F.S.pos[i], q = F.S.quat[i];
        b.position.set(p[0], p[1], p[2]);
        b.quaternion.set(q[0], q[1], q[2], q[3]);
      }
      keyedOver(F, m, time);
      // (its face close up on its eyes' bones as posed, at the close levels only; its pupils by the light: WP-ANIMALHEADS3)
      if (F.close) {
        creatureFaceLod(F.close, F.lod);
        sculptFaceFollow(F.close);
        // (WP-ANIMALFACE2: its pupils by its expression's mood too: creatureFace.json mood.expressions)
        creatureFaceMood(F.close, { mood: CREATURE_FACE.mood?.expressions?.[apeFaceState(m, time)] ?? null }, dt || 0);
        creatureFaceLight(F.close, dt || 0);
        if (F.close.face.on) st.calls += F.close.face.extras.length;
      }
      st.drawn++;
      coatNear.push({ F, m, d, size: 1, length: 0.6 });
      const furT = dressFur(F, coatMaterial(DENSITY));
      groomSculptFur(F.T, m.species ?? 'macaque', MONKEY_BONE_NAMES, F);
      st.calls += 1 + (furT ? 1 : 0);
      st.triangles += (F.mesh.geometry.userData.triangles ?? 0) + furT;
    }
    // (the near ones' coat cards over the coarsest sculpt: by its species' coat in its entry, FEAT-334)
    this.coatStats = this.coatCards.apply(coatNear, (F, e) => coatsRead() && sculptCards(F, e.m.species ?? 'macaque', MONKEY_BONE_NAMES));
    st.ms = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
  }

  dispose() {
    this.clear();
    this.parent.remove(this.group);
  }
}
