import * as THREE from 'three';
import { addUnderwater, WATER_UNIFORMS } from './waterSurface.js';
import { patchShader } from './shaderPatch.js';
import { cullDynamic, cullSkinned } from './culling.js';
import { clipFor, playClip } from '../rig/beastClips.js';
import { seaFilesWanted } from '../models/seaLife.js';

/**
 * Dolphins and whales drawn (sim/cetaceans.js: w.marine.pods, w.marine.whales), and their splashes:
 * the crowns of drops, the blows' mist, the rings and the foam on the water.
 *
 *  - Their bodies: their 📦 library objects (FEAT-200: creatures/sea/dolphin, creatures/sea/whale, the files the source; no
 *    longer lofted here), read with their rig file (public/examples/rigs/cetaceans.rig.json: where the body's own
 *    frame lies in the object, its regions body, fins and pale fins, each fin's shading): cetaceanLook. Their
 *    shapes as they were lofted: the beak and the melon's crease, the tail stock pinched into a keel, the fins
 *    aerofoils (a dolphin's falcate dorsal fin, its flippers, its fluke with the notch; a humpback's long
 *    pectorals with the knobs along their leading edges, the knobs on its head, its small dorsal on a hump,
 *    its fluke with the scalloped trailing edge).
 *  - The material (cetaceanMaterial): MeshPhysicalMaterial with a clear coat (the wet skin's sheen
 *    over a satin skin), its colours put on in the shader by where on the body (aS along it, aUp round
 *    it: −1 the belly, 1 the back): countershaded, a dolphin's dark cape, the wavy line down its flank,
 *    the eye and the dark line to it, the mouth's line, the blowhole; a humpback black over white, its
 *    belly's throat grooves, its white pectorals, the mottling.
 *  - Swimming: a wave travelling back down the body in the vertex shader (up and down: a whale and a
 *    dolphin beat their flukes vertically), growing to the fluke (aFlex / uFlex: its phase from the
 *    simulation, its amplitude, a sideways bend into a turn, an arch lifting the tail stock); the
 *    normals turned with it so the sheen slides along the body.
 *  - Dolphins: one InstancedMesh (the near pods' dolphins only); the whale its own mesh (its file's levels:
 *    the full one near, its levels of detail further off), its pectoral fins on pivots (the pec slap).
 *  - Splashes: a pool of 3000 points (drops: little bright beads falling back on ballistic arcs; mist:
 *    soft, slow, spreading and drifting on the wind) fed from w.splashFx (a crown sized by the splash's
 *    strength, a central jet after a head-first entry; a blow's column of mist, 3–4 m a whale's). The
 *    rings and the foam (w.splashRings, w.splashFoam) to the water's shaders (render/waterOptics.js
 *    wSplashRings, wSplashFoam: the ocean and the water in the voxels).
 */
const TAU = Math.PI * 2;
const G = 9.81;

/* ───────────────────────────── a spine of bones (FEAT-208) ───────────────────────────── */

/**
 * A dolphin's or a whale's skeleton (FEAT-208, PLAN3 HM): a bone every so far down its spine (CET_BONES, spine0 at the
 * nose … at the fluke's tip, by aS: 0 the nose .. 1 the tail), each vertex on the two either side of its aS, so the
 * swimming wave its bones carry runs smoothly down its body; a whale's pectorals each on a bone of its own (its pivot),
 * under the spine's bone at its root. The wave was the vertex shader's, by the simulation's phase (cDyF, cDxF: up and
 * down to the flukes, the bend into a turn, the arch); now its bones are moved by it (cetWave: the same wave at each
 * bone), the shader turning only the normals with it. Its bones keyable: a clip by keys saved under species:dolphin or
 * species:whale plays over the wave (rig/beastClips.js playClip), a 'swim' one by the beat's phase.
 */
export const CET_BONES = 20;
/** (the last bone at the flukes' tips: their aS runs a little past 1) */
const S_END = 1.04;
const cetS = (k) => (k / (CET_BONES - 1)) * S_END;
/** The wave at s along it (F: [phase, amplitude, bend, arch]): the shader's cDyF and cDxF. → [dx, dy] */
export function cetWaveAt(s, F) {
  const sm = Math.min(1, Math.max(0, (s - 0.28) / (1.04 - 0.28)));
  const env = 0.01 + 0.105 * (sm * sm * (3 - 2 * sm)) ** 1.5;
  const a = Math.max(s - 0.45, 0) / 0.55;
  return [F[2] * (s - 0.4) * (s - 0.4) * 0.6, F[1] * env * Math.sin(F[0] - s * 5.2) + F[3] * 0.09 * a * a];
}
/** Its geometry on its spine (and a whale's pectorals on theirs, each in its pivot's frame, appended): made once a level. */
export function cetSkinGeometry(body, pecs = []) {
  const parts = [body, ...pecs];
  const names = Object.keys(body.attributes);
  let nv = 0, ni = 0;
  for (const g of parts) (nv += g.attributes.position.count), (ni += g.index ? g.index.count : g.attributes.position.count);
  const A = Object.fromEntries(names.map((n) => [n, new Float32Array(nv * body.attributes[n].itemSize)]));
  const I = new (nv > 65535 ? Uint32Array : Uint16Array)(ni);
  const si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4);
  let v0 = 0, i0 = 0;
  parts.forEach((g, p) => {
    const n = g.attributes.position.count, S = g.attributes.aS;
    for (const k of names) if (g.attributes[k]) A[k].set(g.attributes[k].array.subarray(0, n * g.attributes[k].itemSize), v0 * body.attributes[k].itemSize);
    for (let v = 0; v < n; v++) {
      if (p > 0) {
        si[(v0 + v) * 4] = CET_BONES + p - 1;
        sw[(v0 + v) * 4] = 1;
        continue;
      }
      const u = Math.min(CET_BONES - 1 - 1e-6, Math.max(0, ((S ? S.getX(v) : 0) / S_END) * (CET_BONES - 1)));
      const k = Math.floor(u), f = u - k;
      si[(v0 + v) * 4] = k;
      si[(v0 + v) * 4 + 1] = k + 1;
      sw[(v0 + v) * 4] = 1 - f;
      sw[(v0 + v) * 4 + 1] = f;
    }
    const idx = g.index?.array;
    for (let k = 0, m = idx ? idx.length : n; k < m; k++) I[i0 + k] = v0 + (idx ? idx[k] : k);
    v0 += n;
    i0 += idx ? idx.length : n;
  });
  const c = new THREE.BufferGeometry();
  for (const n of names) c.setAttribute(n, new THREE.BufferAttribute(A[n], body.attributes[n].itemSize));
  c.setIndex(new THREE.BufferAttribute(I, 1));
  c.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  c.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  c.computeBoundingSphere();
  return c;
}
/** Where a whale's pectorals' pivots are (its unit frame) and the spine's bone they hang from. */
const PEC_AT = [1, -1].map((sd) => ({ sd, p: [sd * 0.075, -0.055, 0.5 - 0.27], bone: Math.round((0.27 / S_END) * (CET_BONES - 1)) }));
/**
 * A dolphin's or a whale's mesh on its own skeleton, in a group of its own (F.root: placed in the world; a SkinnedMesh
 * straight under a renderer's group would never set its bind matrix's inverse, view.js lazyMatrices). geo: from
 * cetSkinGeometry; pecs: a whale's (its pivots, bones too). → F { root, mesh, bones, b, pecs, clipKey, phase }
 */
export function cetFigure(geo, mat, kind, pecs = false) {
  const bones = Array.from({ length: CET_BONES }, (_, k) => {
    const b = new THREE.Bone();
    b.name = `spine${k}`;
    b.position.z = 0.5 - cetS(k);
    b.userData.rest = b.position.clone();
    return b;
  });
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.add(...bones);
  const P = pecs
    ? PEC_AT.map(({ sd, p, bone }) => {
        const piv = new THREE.Bone();
        piv.name = sd > 0 ? 'pecL' : 'pecR';
        piv.rotation.order = 'YXZ';
        piv.position.set(p[0], p[1], p[2] - bones[bone].position.z);
        piv.userData.rest = piv.position.clone();
        bones[bone].add(piv);
        return { piv, sd };
      })
    : [];
  mesh.updateMatrixWorld(true);
  const all = [...bones, ...P.map((q) => q.piv)];
  // (the spine's bones: their rest a place down it; a pectoral's vertices in its pivot's own frame)
  const skeleton = new THREE.Skeleton(all, all.map((b, i) => (i < CET_BONES ? new THREE.Matrix4().makeTranslation(0, 0, -b.position.z) : new THREE.Matrix4())));
  mesh.bind(skeleton, new THREE.Matrix4());
  mesh.castShadow = true;
  const root = new THREE.Group();
  root.add(mesh);
  cullSkinned(mesh, { pad: 0.15 });
  const F = { root, mesh, bones, pecs: P, b: Object.fromEntries(all.map((o) => [o.name, o])), kind, clipKey: 'species:' + kind, species: kind, phase: 0, gait: null };
  return F;
}
/** Its swimming wave down its bones now (F4: [phase, amplitude, bend, arch]), then a clip by keys over it (anim: its act). */
export function cetWave(F, F4, t, anim = 'swim') {
  for (let k = 0; k < CET_BONES; k++) {
    const o = F.bones[k], [dx, dy] = cetWaveAt(cetS(k), F4);
    o.position.set(dx, dy, 0.5 - cetS(k));
    o.quaternion.identity();
    o.userData.rest.copy(o.position);
  }
  F.phase = ((F4[0] / TAU) % 1 + 1) % 1;
  F.gait = 'swim';
  const K = F.noClips ? null : clipFor(F.clipKey, anim) ?? clipFor(F.clipKey, 'swim');
  if (K) playClip(F, K.sync || K.id !== 'swim' ? K : { ...K, sync: 'phase' }, t, null);
}
const MAXP = 3000;
const DOLPHIN_DRAW = 160;
/** The nearest dolphins (within NEAR_AT m) drawn on skeletons of their own, their clips by keys over the wave; the rest one instanced draw. */
const NEAR_DOLPHINS = 3, NEAR_AT = 45;

/* ───────────────────────────── the look, from its file ───────────────────────────── */

/**
 * Its look from its file (FEAT-200): its 📦 library object (rig file cetaceans, its rig dolphin or whale: `object`,
 * creatures/sea/dolphin, creatures/sea/whale; object.glb and its levels) and the rig's frame (where its body's own frame, 1 long
 * along +z, the nose at +0.5, lies in the object), parts (the regions that are its body, its fins, its pale fins: the
 * whale's pectorals) and fins (each fin's shading, its top side's and its underside's). Loaded once per kind, shared
 * by every one: per level its body (with its fins) and its pectorals (each in its pivot's own frame), with what the
 * skin's shader reads: aS (along it, 0 the nose .. 1 the tail), aUp (round it: −1 its belly .. 1 its back; a fin its
 * top side's or its underside's), aPart (0 the body, 1 a fin, 2 a pale fin).
 */
const LOOK = {}, LOOK_P = {}, LOOK_FAILED = {}, LOOK_STAGE = {};
/** A kind's look ('dolphin' | 'whale'), loaded (a promise; once). */
export function cetaceanLook(kind) {
  return (LOOK_P[kind] ??= loadLook(kind).then(
    (m) => {
      delete LOOK_STAGE[kind];
      return (LOOK[kind] = m);
    },
    (e) => {
      delete LOOK_STAGE[kind];
      console.warn(`cetaceans: the ${kind}'s file`, e);
      LOOK_P[kind] = null;
      LOOK_FAILED[kind] = Date.now();
      return null;
    },
  ));
}
// (a look whose file failed asked again only after LOOK_RETRY_MS: it was asked again every frame, a fetch and a warning each)
const LOOK_RETRY_MS = 5000;
/** A kind's look if it is loaded, else null (and its load started). */
export function cetaceanLookNow(kind) {
  if (!LOOK[kind] && !(LOOK_FAILED[kind] && Date.now() - LOOK_FAILED[kind] < LOOK_RETRY_MS)) cetaceanLook(kind);
  return LOOK[kind] ?? null;
}
const lookIn = (kind) => !!cetaceanLookNow(kind) || !!LOOK_FAILED[kind];
/** The looks still loading: [{ kind, stage: 'rigFiles' | 'fileModels' | 'model' | 'build', s: seconds out }] (main.js filesPending). */
export function cetaceanLooksPending(now = Date.now()) {
  return Object.entries(LOOK_STAGE).map(([kind, { stage, at }]) => ({ kind, stage, s: Math.round((now - at) / 100) / 10 }));
}
const lookStage = (kind, stage) => (LOOK_STAGE[kind] = { stage, at: LOOK_STAGE[kind]?.at ?? Date.now() });

async function loadLook(kind) {
  lookStage(kind, 'rigFiles');
  const { rigOf } = await import('../rig/rigFiles.js');
  lookStage(kind, 'fileModels');
  const { fileModel } = await import('./fileModels.js');
  const R = rigOf('cetaceans', kind);
  lookStage(kind, 'model');
  const M = await fileModel(R.object);
  lookStage(kind, 'build');
  const inv = new THREE.Matrix4().fromArray(R.frame).invert();
  const fins = Object.keys(R.fins ?? {}).filter((n) => !(R.parts.pale ?? []).includes(n));
  const bodyNames = [...R.parts.body, ...fins];
  // (level 0 read exactly; a level made from it (decimated) takes each point's shading from level 0's nearest of its region)
  const ref = { body: null, pecs: [] };
  const levels = [];
  for (const L of M.levels) {
    let P = regionPoints(L, bodyNames, inv);
    if (!P.pos.length) P = regionPoints(M.levels[0], bodyNames, inv);
    const body = withLook(P, R, ref.body);
    ref.body ??= body.userData.look;
    const pecs = (R.pecs ?? []).map((pc, i) => {
      const Q = pecPoints(L, inv, pc);
      if (!Q) return levels.at(-1)?.pecs[i] ?? null;
      const g = withLook(Q, R, ref.pecs[i] ?? null);
      ref.pecs[i] ??= g.userData.look;
      return g;
    });
    levels.push({ body, pecs });
  }
  return { levels, R, object: R.object };
}

/** A level's regions by these names, each its points its own, into the body's frame: { pos, nor, idx, of (its region) }. */
function regionPoints(L, names, inv) {
  const pos = [], nor = [], idx = [], of = [];
  const v = new THREE.Vector3(), N = new THREE.Matrix3().getNormalMatrix(inv);
  for (const r of L.regions) {
    if (!names.includes(r.name) || !r.index.length) continue;
    const map = new Map();
    for (const j of r.index) {
      let k = map.get(j);
      if (k === undefined) {
        map.set(j, (k = pos.length / 3));
        v.set(L.pos[j * 3], L.pos[j * 3 + 1], L.pos[j * 3 + 2]).applyMatrix4(inv);
        pos.push(v.x, v.y, v.z);
        if (L.nrm) v.set(L.nrm[j * 3], L.nrm[j * 3 + 1], L.nrm[j * 3 + 2]).applyMatrix3(N).normalize();
        else v.set(0, 1, 0);
        nor.push(v.x, v.y, v.z);
        of.push(r.name);
      }
      idx.push(k);
    }
  }
  return { pos, nor, idx, of };
}

/** A pectoral's points in its pivot's own frame (the rig's pecs: { part, at, rest: its rest turn, YXZ }). null: none. */
function pecPoints(L, inv, pc) {
  const Q = regionPoints(L, [pc.part], inv);
  if (!Q.pos.length) return null;
  const back = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pc.rest[0], pc.rest[1], pc.rest[2], 'YXZ')).invert();
  const v = new THREE.Vector3();
  for (let i = 0; i < Q.pos.length; i += 3) {
    v.set(Q.pos[i] - pc.at[0], Q.pos[i + 1] - pc.at[1], Q.pos[i + 2] - pc.at[2]).applyMatrix4(back);
    (Q.pos[i] = v.x), (Q.pos[i + 1] = v.y), (Q.pos[i + 2] = v.z);
    v.set(Q.nor[i], Q.nor[i + 1], Q.nor[i + 2]).transformDirection(back);
    (Q.nor[i] = v.x), (Q.nor[i + 1] = v.y), (Q.nor[i + 2] = v.z);
  }
  return Q;
}

const q5 = (v) => Math.round(v * 1e5);

/**
 * Round the body: its rings (its points at one place along it), each ring's axis where it is widest, its top and
 * bottom from there: a point's aUp its height over the axis, of the top's (under it, of the bottom's).
 */
function bodyUps(P, list, out) {
  const rings = new Map();
  for (const i of list) {
    const z = q5(P.pos[i * 3 + 2]);
    if (!rings.has(z)) rings.set(z, []);
    rings.get(z).push(i);
  }
  for (const ring of rings.values()) {
    let wx = -1, cy = 0, top = -Infinity, bot = Infinity;
    for (const i of ring) {
      const ax = Math.abs(P.pos[i * 3]), y = P.pos[i * 3 + 1];
      if (ax > wx + 1e-7) (wx = ax), (cy = y);
      top = Math.max(top, y);
      bot = Math.min(bot, y);
    }
    for (const i of ring) {
      const y = P.pos[i * 3 + 1] - cy;
      out[i] = ring.length < 3 ? 0 : Math.max(-1, Math.min(1, y > 0 ? y / Math.max(1e-9, top - cy) : y / Math.max(1e-9, cy - bot)));
    }
  }
}

/**
 * A fin's sides: its points paired across it (the same place on its plane, its own up n apart; n's x mirrored on the
 * left when F.mirror), the one further along n its top side's shade, the other its underside's; a point alone (its
 * leading and trailing edges, its tip) its top's.
 */
function finUps(P, list, F, out) {
  const groups = new Map();
  const d = new Map();
  for (const i of list) {
    const x = P.pos[i * 3], y = P.pos[i * 3 + 1], z = P.pos[i * 3 + 2];
    let [a, b, c] = F.n ?? [0, 1, 0];
    if (F.mirror && x < 0) a = -a;
    const l = Math.hypot(a, b, c) || 1;
    (a /= l), (b /= l), (c /= l);
    const t = x * a + y * b + z * c;
    d.set(i, t);
    const k = `${q5(x - a * t)},${q5(y - b * t)},${q5(z - c * t)}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(i);
  }
  for (const g of groups.values()) {
    const mean = g.reduce((s, i) => s + d.get(i), 0) / g.length;
    for (const i of g) out[i] = g.length < 2 || d.get(i) >= mean - 1e-7 ? F.up[0] : F.up[1];
  }
}

/** The nearest of level 0's points of that region: its shade (a decimated level's point). */
function nearestUp(ref, name, x, y, z) {
  let best = 0, bd = Infinity;
  const p = ref.pos;
  for (let k = 0; k < ref.up.length; k++) {
    if (ref.of[k] !== name) continue;
    const e = (p[k * 3] - x) ** 2 + (p[k * 3 + 1] - y) ** 2 + (p[k * 3 + 2] - z) ** 2;
    if (e < bd) (bd = e), (best = ref.up[k]);
  }
  return best;
}

/** Those points as a geometry with what the skin's shader reads: aS, aUp, aPart. ref: level 0's (null: this is it). */
function withLook(P, R, ref) {
  const n = P.pos.length / 3;
  const aS = new Float32Array(n), aUp = new Float32Array(n), aPart = new Float32Array(n);
  const body = new Set(R.parts.body), pale = new Set(R.parts.pale ?? []);
  const byName = new Map();
  for (let i = 0; i < n; i++) {
    const name = P.of[i];
    if (!byName.has(name)) byName.set(name, []);
    byName.get(name).push(i);
    aS[i] = R.fins?.[name]?.s ?? 0.5 - P.pos[i * 3 + 2];
    aPart[i] = body.has(name) ? 0 : pale.has(name) ? 2 : 1;
  }
  if (ref) for (let i = 0; i < n; i++) aUp[i] = nearestUp(ref, P.of[i], P.pos[i * 3], P.pos[i * 3 + 1], P.pos[i * 3 + 2]);
  else
    for (const [name, list] of byName) {
      if (body.has(name)) bodyUps(P, list, aUp);
      else if (R.fins?.[name]) finUps(P, list, R.fins[name], aUp);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(P.nor, 3));
  g.setAttribute('aS', new THREE.BufferAttribute(aS, 1));
  g.setAttribute('aUp', new THREE.BufferAttribute(aUp, 1));
  g.setAttribute('aPart', new THREE.BufferAttribute(aPart, 1));
  g.setIndex(P.idx);
  g.computeBoundingSphere();
  // (level 0's shading, for the levels made from it; not kept past the load)
  if (!ref) g.userData.look = { pos: P.pos, of: P.of, up: aUp };
  return g;
}

/* ───────────────────────────── the material ───────────────────────────── */

/**
 * The skin: MeshPhysicalMaterial (a satin skin under a wet clear coat), its colours by where on the
 * body, its vertices flexed (the wave down the body). kind 'dolphin' | 'whale'; instanced: aFlex
 * per instance, else uFlex.
 */
export function cetaceanMaterial(kind = 'dolphin', instanced = true) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: kind === 'whale' ? 0.5 : 0.4, metalness: 0, clearcoat: 1, clearcoatRoughness: kind === 'whale' ? 0.18 : 0.1, specularIntensity: 0.6, sheen: 0 });
  const U = { uFlex: { value: new THREE.Vector4(0, 1, 0, 0) }, uWhale: { value: kind === 'whale' ? 1 : 0 } };
  m.userData.U = U;
  m.customProgramCacheKey = () => `cetacean-${kind}-${instanced ? 1 : 0}`;
  const FLEX = /* glsl */ `
  float cS = aS;
  float cDy = cDyF(cS, cF), cDx = cDxF(cS, cF);
  float cDyDs = (cDyF(cS + 0.01, cF) - cDyF(cS - 0.01, cF)) * 50.0;
  float cDxDs = (cDxF(cS + 0.01, cF) - cDxF(cS - 0.01, cF)) * 50.0;`;
  patchShader(m, 'cetaceans:340', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float aS;
attribute float aUp;
attribute float aPart;
${instanced ? 'attribute vec4 aFlex;' : 'uniform vec4 uFlex;'}
varying float vCS;
varying float vCUp;
varying float vCPart;
varying vec3 vCL;
varying vec3 vCetW;
// the wave down the body (F: its phase, amplitude, the bend into a turn, the arch): up and down (the
// flukes beat vertically), growing to the fluke; the arch lifting the tail stock (a whale sounding)
float cDyF(float s, vec4 F) {
  float env = 0.01 + 0.105 * pow(smoothstep(0.28, 1.04, s), 1.5);
  float a = max(s - 0.45, 0.0) / 0.55;
  return F.y * env * sin(F.x - s * 5.2) + F.w * 0.09 * a * a;
}
float cDxF(float s, vec4 F) { return F.z * (s - 0.4) * (s - 0.4) * 0.6; }`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
vec4 cF = ${instanced ? 'aFlex' : 'uFlex'};
${FLEX}
// (z runs back as s runs: d/dz = -d/ds) the normals turned with the bend
objectNormal = normalize(objectNormal + vec3(0.0, 0.0, objectNormal.y * cDyDs + objectNormal.x * cDxDs));`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vCS = aS;
vCUp = aUp;
vCPart = aPart;
vCL = position;
#ifndef USE_SKINNING
transformed.y += cDy;
transformed.x += cDx;
#endif`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
{
  vec4 cw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  cw = instanceMatrix * cw;
  #endif
  vCetW = (modelMatrix * cw).xyz;
}`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uWhale;
varying float vCS;
varying float vCUp;
varying float vCPart;
varying vec3 vCL;
varying vec3 vCetW;
float cH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float cN(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cH(i), cH(i + vec2(1.0, 0.0)), f.x), mix(cH(i + vec2(0.0, 1.0)), cH(i + vec2(1.0, 1.0)), f.x), f.y);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float cRough = 0.0;
{
  float s = vCS, up = vCUp;
  vec3 c;
  if (uWhale < 0.5) {
    // a bottlenose: a dark grey cape over grey flanks, a pale belly; the line between them wavy
    vec3 back = vec3(0.19, 0.22, 0.26), flank = vec3(0.43, 0.47, 0.52), belly = vec3(0.86, 0.85, 0.84);
    float wav = 0.1 * sin(s * 14.0) + 0.06 * sin(s * 31.0 + 1.0);
    c = mix(belly, flank, smoothstep(-0.62, -0.25, up + wav * 0.6));
    c = mix(c, back, smoothstep(0.05, 0.55, up + wav));
    // the cape: darker down the back from the melon to behind the dorsal fin
    c = mix(c, back * 0.7, smoothstep(0.5, 0.8, up) * smoothstep(0.1, 0.2, s) * smoothstep(0.7, 0.52, s));
    // the beak paler beneath, the eye and the dark line from it to the flipper; the mouth's line; the blowhole
    if (vCPart < 0.5) {
      float side = abs(vCL.x);
      vec2 eye = vec2(0.5 - 0.118, -0.006);
      float de = length(vec2(vCL.z - eye.x, vCL.y - eye.y) / vec2(1.0, 1.2));
      float isSide = smoothstep(0.02, 0.035, side);
      c = mix(c, vec3(0.04), smoothstep(0.0075, 0.005, de) * isSide);
      c = mix(c, back * 0.8, smoothstep(0.02, 0.008, de) * 0.5 * isSide);
      float lineY = -0.012 - (vCL.z - 0.5 + 0.2) * 0.35;
      c = mix(c, back * 0.9, smoothstep(0.006, 0.0, abs(vCL.y - lineY)) * step(0.5 - 0.2, vCL.z) * step(vCL.z, eye.x) * 0.45 * isSide);
      float mouthY = -0.028 + 0.08 * max(0.0, (0.5 - vCL.z) - 0.02);
      c = mix(c, vec3(0.1, 0.1, 0.12), smoothstep(0.0025, 0.0, abs(vCL.y - mouthY)) * step(0.5 - 0.105, vCL.z) * step(0.0, up + 0.05) * (1.0 - step(0.6, up)) * 0.8);
      float bh = length(vec2(vCL.z - (0.5 - 0.19), vCL.x * 1.6));
      c = mix(c, vec3(0.05), smoothstep(0.009, 0.005, bh) * step(0.9, up));
    } else c = mix(flank * 0.9, back, smoothstep(0.3, 0.8, up));
  } else {
    // a humpback: black over white, the white mottled, the throat grooves, the white pectorals
    vec3 back = vec3(0.06, 0.065, 0.075), belly = vec3(0.82, 0.82, 0.8);
    float mot = cN(vCL.zy * 90.0 + vCL.x * 40.0) * 0.6 + cN(vCL.zx * 260.0) * 0.4;
    float wav = 0.25 * (cN(vec2(s * 22.0, 1.0)) - 0.5);
    float pale = 1.0 - smoothstep(-0.75, -0.35, up + wav);
    pale *= smoothstep(0.85, 0.5, s) * 0.85 + 0.15;
    if (vCPart > 1.5) pale = mix(0.85, 0.35, step(0.0, up)) * (0.6 + 0.4 * smoothstep(0.35, 0.6, mot));
    else if (vCPart > 0.5) pale = up < 0.0 ? 0.8 * smoothstep(0.35, 0.6, mot + 0.15) : 0.0;
    c = mix(back, belly, pale * smoothstep(0.25, 0.55, mot + 0.25));
    // the throat grooves: pleats from the chin to the navel, down the belly
    if (vCPart < 0.5) {
      float a = atan(vCL.y, vCL.x);
      float pl = smoothstep(0.7, 0.98, abs(sin(a * 22.0))) * step(up, -0.25) * smoothstep(0.02, 0.06, s) * smoothstep(0.5, 0.42, s);
      c *= 1.0 - 0.45 * pl;
      cRough = 0.25 * pl;
    }
    // the barnacles and knobs: paler flecks on the head
    c = mix(c, vec3(0.55, 0.55, 0.5), step(0.93, cN(vCL.zx * 600.0)) * smoothstep(0.25, 0.1, s) * 0.6);
  }
  diffuseColor.rgb = c;
}`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = min(1.0, roughnessFactor + cRough);');
    addUnderwater(sh, 'vCetW');
  });
  return m;
}

/* ───────────────────────────── the splash pool ───────────────────────────── */

const PVERT = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
attribute float aKind;
uniform float uScale;
varying float vAlpha;
varying float vKind;
void main() {
  vAlpha = aAlpha;
  vKind = aKind;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aAlpha <= 0.002 ? 0.0 : clamp(aSize * uScale / -mv.z, 1.0, 600.0);
  gl_Position = projectionMatrix * mv;
}`;
const PFRAG = /* glsl */ `
uniform vec3 uSunCol;
uniform vec3 uAmb;
varying float vAlpha;
varying float vKind;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r = dot(q, q);
  if (r > 1.0) discard;
  // a drop: a bright bead with a rim; mist: a soft puff
  float a = vKind < 0.5 ? smoothstep(1.0, 0.55, r) : (1.0 - r) * (1.0 - r);
  // (mist lit as a cloud is, under the bloom's threshold: piled up in a blast's plume, the sun's 1.2
  // over the sky's light made a white blob glowing past the threshold, its column lost in the bloom)
  vec3 col = vKind < 0.5 ? uAmb + uSunCol * (0.85 + 0.4 * smoothstep(0.5, 0.0, length(q + vec2(0.3, -0.3)))) : min(uAmb + uSunCol * 0.75, vec3(0.8));
  gl_FragColor = vec4(col, a * vAlpha);
}`;

/** Drops and mist: a fixed pool of particles (position, velocity, age, life, size, kind, drag, growth). */
export class SplashPool {
  constructor(max = MAXP) {
    this.max = max;
    this.n = 0;
    this.p = new Float32Array(max * 3);
    this.v = new Float32Array(max * 3);
    this.age = new Float32Array(max);
    this.life = new Float32Array(max);
    this.size = new Float32Array(max);
    this.kind = new Uint8Array(max);
    this.drag = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.floor = new Float32Array(max);
  }
  add(x, y, z, vx, vy, vz, life, size, kind = 0, drag = 0.05, grow = 0, floor = -1e9) {
    let i = this.n;
    if (i >= this.max) i = Math.floor(Math.random() * this.max); // (full: one taken over)
    else this.n++;
    this.p[i * 3] = x;
    this.p[i * 3 + 1] = y;
    this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx;
    this.v[i * 3 + 1] = vy;
    this.v[i * 3 + 2] = vz;
    this.age[i] = 0;
    this.life[i] = life;
    this.size[i] = size;
    this.kind[i] = kind;
    this.drag[i] = drag;
    this.grow[i] = grow;
    this.floor[i] = floor;
  }
  /** One frame: drops fall (and die on the water), mist drifts on the wind slowing, spreading. */
  step(dt, wind = [0, 0]) {
    let j = 0;
    for (let i = 0; i < this.n; i++) {
      const a = (this.age[i] += dt);
      const k = this.kind[i];
      let vx = this.v[i * 3], vy = this.v[i * 3 + 1], vz = this.v[i * 3 + 2];
      const dr = Math.exp(-this.drag[i] * dt);
      if (k === 0) {
        vy -= G * dt;
        vx *= dr;
        vy *= dr;
        vz *= dr;
      } else {
        // mist: carried by the wind, the column's push dying away, sinking a little as it cools
        vx = wind[0] + (vx - wind[0]) * dr;
        vz = wind[1] + (vz - wind[1]) * dr;
        vy = -0.15 + (vy + 0.15) * dr;
      }
      const x = this.p[i * 3] + vx * dt, y = this.p[i * 3 + 1] + vy * dt, z = this.p[i * 3 + 2] + vz * dt;
      if (a >= this.life[i] || (k === 0 && y < this.floor[i] && vy < 0)) continue;
      this.p[j * 3] = x;
      this.p[j * 3 + 1] = y;
      this.p[j * 3 + 2] = z;
      this.v[j * 3] = vx;
      this.v[j * 3 + 1] = vy;
      this.v[j * 3 + 2] = vz;
      this.age[j] = a;
      this.life[j] = this.life[i];
      this.size[j] = this.size[i] * (1 + this.grow[i] * dt);
      this.kind[j] = k;
      this.drag[j] = this.drag[i];
      this.grow[j] = this.grow[i];
      this.floor[j] = this.floor[i];
      j++;
    }
    this.n = j;
  }
}

/**
 * A splash's crown (sim/cetaceans.js splashAt: S its strength, v the speed, L the body's size, flat
 * a body coming down on its side): drops thrown out and up from a ring round where it went in, a
 * jet straight up after a clean head-first entry, mist off the top of a big one.
 */
export function spawnCrown(pool, f, rnd = Math.random) {
  const { S, v, L, flat = 1 } = f;
  const [x, y, z] = f.p;
  const big = L > 5;
  const n = Math.min(big ? 900 : 260, Math.round(16 + 8 * S));
  const r0 = 0.12 * Math.pow(L, 0.8) * Math.sqrt(flat);
  const up = (1.2 + 0.42 * v) * (big ? 1.45 : 1) * (flat > 1 ? 1.1 : 1);
  const out = (0.8 + 0.14 * v) * (flat > 1 ? 1.5 : 1) * (big ? 1.6 : 1);
  const ds = big ? 0.09 : 0.045;
  for (let k = 0; k < n; k++) {
    const a = rnd() * TAU;
    const jet = flat <= 1 && f.kind !== 'exit' && rnd() < 0.14;
    const rr = jet ? r0 * 0.2 * rnd() : r0 * (0.6 + 0.6 * rnd());
    const vr = jet ? 0.25 * rnd() : out * (0.3 + 0.9 * rnd());
    const vy = jet ? up * (1.1 + 0.5 * rnd()) : up * (0.35 + 0.75 * Math.sqrt(rnd()));
    pool.add(x + Math.cos(a) * rr, y + 0.02, z + Math.sin(a) * rr, Math.cos(a) * vr, vy, Math.sin(a) * vr, 3, ds * (0.5 + rnd()), 0, 0.08, 0, y - 0.05);
  }
  // spray mist off a big one
  const nm = Math.min(big ? 160 : 24, Math.round(S * (big ? 1.2 : 0.8)));
  for (let k = 0; k < nm; k++) {
    const a = rnd() * TAU, rr = r0 * (0.4 + rnd());
    pool.add(x + Math.cos(a) * rr, y + 0.2 + rnd() * up * 0.2, z + Math.sin(a) * rr, Math.cos(a) * out * 0.4, up * (0.3 + 0.5 * rnd()), Math.sin(a) * out * 0.4, (big ? 3.5 : 1.4) + rnd(), (big ? 0.9 : 0.3) * (0.6 + rnd()), 1, 1.6, big ? 0.7 : 0.9);
  }
}

/** A blow: a column of mist h m high (bushy: a whale's spreading at the top), thrown up and slowing, drifting off on the wind. */
export function spawnBlow(pool, f, rnd = Math.random) {
  const { h, L } = f;
  const [x, y, z] = f.p;
  const big = L > 5;
  const n = big ? 220 : 26;
  const drag = big ? 1.4 : 2.2;
  for (let k = 0; k < n; k++) {
    const a = rnd() * TAU;
    const reach = h * (0.55 + 0.5 * rnd());
    const vy = reach * drag * 1.05;
    const spread = (big ? 0.45 : 0.15) * (0.3 + rnd());
    pool.add(x + Math.cos(a) * 0.05 * L ** 0.5, y + 0.05, z + Math.sin(a) * 0.05 * L ** 0.5, Math.cos(a) * spread, vy, Math.sin(a) * spread, big ? 4 + 2.5 * rnd() : 1.2 + 0.6 * rnd(), (big ? 0.35 : 0.12) * (0.6 + rnd()), 1, drag, big ? 0.55 : 0.8);
  }
  // and a few drops falling back round it
  for (let k = 0; k < (big ? 60 : 8); k++) {
    const a = rnd() * TAU, vr = 0.4 + rnd();
    pool.add(x, y + 0.1, z, Math.cos(a) * vr, h * (1.2 + rnd()), Math.sin(a) * vr, 2.5, big ? 0.06 : 0.03, 0, 0.6, 0, y - 0.05);
  }
}

/* ───────────────────────────── the renderer ───────────────────────────── */

export class CetaceanRenderer {
  constructor(parent) {
    this.parent = parent;
    this.group = new THREE.Group();
    this.group.name = 'cetaceans';
    parent.add(this.group);
    this.world = null;
    this.dolphins = null;
    this.whales = new Map();
    this.pool = new SplashPool();
    this.seen = 0;
    this.m4 = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler(0, 0, 0, 'YXZ');
    this.v = new THREE.Vector3();
    this.s = new THREE.Vector3();
    this.stats = { dolphins: 0, whales: 0, particles: 0, ms: 0 };
    // the drops and the mist
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(new Float32Array(MAXP * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(new Float32Array(MAXP), 1).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.BufferAttribute(new Float32Array(MAXP), 1).setUsage(THREE.DynamicDrawUsage);
    this.aKind = new THREE.BufferAttribute(new Float32Array(MAXP), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos);
    g.setAttribute('aSize', this.aSize);
    g.setAttribute('aAlpha', this.aAlpha);
    g.setAttribute('aKind', this.aKind);
    g.setDrawRange(0, 0);
    this.pmat = new THREE.ShaderMaterial({ vertexShader: PVERT, fragmentShader: PFRAG, transparent: true, depthWrite: false, uniforms: { uScale: { value: 600 }, uSunCol: { value: new THREE.Color(1, 1, 1) }, uAmb: { value: new THREE.Color(0.35, 0.4, 0.45) } } });
    this.points = new THREE.Points(g, this.pmat);
    cullDynamic(this.points, { pad: 3 }); // (the spouts' and splashes' sprites: the sphere round those alive)
    this.points.renderOrder = 3;
    this.group.add(this.points);
  }

  clear() {
    if (this.dolphins) {
      this.group.remove(this.dolphins);
      this.dolphins.geometry.dispose();
      this.dolphins.material.dispose();
      this.dolphins = null;
    }
    for (const W of this.whales.values()) {
      // (its geometries made once from its file's, shared: kept)
      this.group.remove(W.root);
      W.mat.dispose();
      W.mesh.skeleton.dispose();
    }
    this.whales.clear();
    for (const D of this.near ?? []) {
      this.group.remove(D.root);
      D.mesh.material.dispose();
      D.mesh.skeleton.dispose();
    }
    this.near = [];
    this.pool.n = 0;
  }

  build(M) {
    this.clear();
    const nd = (M.pods ?? []).reduce((a, p) => a + p.n, 0);
    if (nd) {
      // (its file's near level, one geometry for every dolphin: an instance each)
      const g = cetaceanLookNow('dolphin').levels[0].body.clone();
      const flex = new THREE.InstancedBufferAttribute(new Float32Array(nd * 4), 4).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aFlex', flex);
      this.dolphins = new THREE.InstancedMesh(g, cetaceanMaterial('dolphin', true), nd);
      this.dolphins.count = 0;
      cullDynamic(this.dolphins, { pad: 1.5 }); // (placed every frame; the body's bend in the shader is a share of its length)
      this.dolphins.castShadow = true;
      this.flex = flex;
      this.group.add(this.dolphins);
      // (the nearest few on a spine of bones of their own, their clips by keys over the wave: cetFigure)
      this.dolphinSkin ??= cetSkinGeometry(cetaceanLookNow('dolphin').levels[0].body);
      this.near = Array.from({ length: Math.min(NEAR_DOLPHINS, nd) }, () => {
        const F = cetFigure(this.dolphinSkin, cetaceanMaterial('dolphin', false), 'dolphin');
        F.root.visible = false;
        this.group.add(F.root);
        return F;
      });
    }
    if ((M.whales ?? []).length) {
      // (its file's levels: near, then its levels of detail further off; shared by every whale, not disposed)
      this.whaleGeo = cetaceanLookNow('whale').levels;
      // (a level's body and its pectorals one skinned geometry: the pectorals on their pivots' bones, low on its sides a
      // quarter back; one draw a whale, were three)
      this.whaleSkin ??= this.whaleGeo.map((L, i) => cetSkinGeometry(L.body, [0, 1].map((k) => L.pecs?.[k] ?? this.whaleGeo[0].pecs[k])));
      for (const wh of M.whales) {
        const mat = cetaceanMaterial('whale', false);
        const F = cetFigure(this.whaleSkin[0], mat, 'whale', true);
        this.group.add(F.root);
        this.whales.set(wh, { ...F, mat });
      }
    }
  }

  /**
   * Each frame. world: its marine (sim/cetaceans.js) and its splash records; eye: the camera (the
   * world's frame); opts: { scale (the points' pixels per metre at 1 m), sun: { color, intensity },
   * amb (a Color), wind: [x, z] m/s }.
   */
  /**
   * Their files in (the scene's readiness waits on it, main.js figuresStatus): true when the world has none of them, or
   * their looks are loaded (or a file could not be read: nothing to wait for then). Starts the loads.
   */
  filesReady(world) {
    // (what its areas will lay out too: a near-only area's dolphins asked for from the start, FEAT-223)
    const M = world?.marine, W = seaFilesWanted(world);
    if ((W.dolphins || M?.pods?.length) && !lookIn('dolphin')) return false;
    if ((W.whales || M?.whales?.length) && !lookIn('whale')) return false;
    return true;
  }

  update(world, time, dt, eye, opts = {}) {
    const t0 = performance.now();
    const M = world?.marine;
    // (drawn once their files are in: render/cetaceans.js cetaceanLook)
    const has = !!(M && ((M.pods?.length ?? 0) || (M.whales?.length ?? 0))) && (!M.pods?.length || !!cetaceanLookNow('dolphin')) && (!M.whales?.length || !!cetaceanLookNow('whale'));
    if (world !== this.world || (has && !this.built) || (!has && this.built)) {
      this.world = world;
      this.built = has;
      if (has) this.build(M);
      else this.clear();
      this.seen = world?.splashSeq ?? 0;
    }
    if (!world) return;
    const ex = eye?.x ?? 0, ey = eye?.y ?? 0, ez = eye?.z ?? 0;
    const dist = (p) => Math.hypot(p[0] - ex, p[1] - ey, p[2] - ez);
    const m4 = this.m4, q = this.q, e = this.e, v = this.v, s = this.s;
    // the dolphins near the eye
    let n = 0, nn = 0;
    if (this.dolphins) {
      const F = this.flex.array;
      // (the nearest few within NEAR_AT on their own skeletons: cetFigure)
      const close = [];
      for (const pod of M.pods) if (pod.members && dist(pod.c) < NEAR_AT + 40) for (const d of pod.members) if (dist(d.p) < NEAR_AT) close.push(d);
      close.sort((a, b) => dist(a.p) - dist(b.p)).length = Math.min(close.length, this.near.length);
      const own = new Set(close);
      this.near.forEach((D, i) => {
        const d = close[i];
        D.root.visible = !!d;
        if (!d) return;
        D.root.position.set(d.p[0], d.p[1], d.p[2]);
        D.root.rotation.set(d.pitch ?? 0, d.yaw ?? 0, d.roll ?? 0, 'YXZ');
        D.root.scale.setScalar(d.len);
        const F4 = [d.ph ?? 0, d.amp ?? 1, Math.max(-0.6, Math.min(0.6, -(d.turnRate ?? 0) * 0.25)), 0];
        D.mesh.material.userData.U.uFlex.value.fromArray(F4);
        cetWave(D, F4, time, d.anim ?? 'swim');
        nn++;
      });
      for (const pod of M.pods) {
        if (!pod.members || dist(pod.c) > DOLPHIN_DRAW + 10) continue;
        for (const d of pod.members) {
          if (own.has(d)) continue;
          e.set(d.pitch ?? 0, d.yaw ?? 0, d.roll ?? 0);
          q.setFromEuler(e);
          m4.compose(v.set(d.p[0], d.p[1], d.p[2]), q, s.set(d.len, d.len, d.len));
          this.dolphins.setMatrixAt(n, m4);
          F[n * 4] = d.ph ?? 0;
          F[n * 4 + 1] = d.amp ?? 1;
          F[n * 4 + 2] = Math.max(-0.6, Math.min(0.6, -(d.turnRate ?? 0) * 0.25));
          F[n * 4 + 3] = 0;
          n++;
        }
      }
      this.dolphins.count = n;
      this.dolphins.instanceMatrix.needsUpdate = true;
      this.flex.needsUpdate = true;
    }
    // the whales: the finer mesh near
    let nw = 0;
    for (const [wh, W] of this.whales) {
      const d = dist(wh.p);
      W.root.visible = d < 900;
      if (!W.root.visible) continue;
      nw++;
      // (its file's levels: near within 120 m, its first level to 300 m, its last past that)
      const lv = Math.min(this.whaleGeo.length - 1, d < 120 ? 0 : d < 300 ? 1 : 2);
      if (W.level !== lv) {
        W.level = lv;
        W.mesh.geometry = this.whaleSkin[lv];
      }
      W.root.position.set(wh.p[0], wh.p[1], wh.p[2]);
      W.root.rotation.set(wh.pitch ?? 0, wh.yaw ?? 0, wh.roll ?? 0, 'YXZ');
      W.root.scale.setScalar(wh.len);
      const F4 = [wh.ph ?? 0, wh.mode === 'air' ? 0.3 : 0.8, 0, wh.arch ?? 0];
      W.mat.userData.U.uFlex.value.fromArray(F4);
      // its spine by the wave; the pecs: held out and down, swept back; a pec slap lifts the upper one up over the body
      for (const P of W.pecs) {
        const upper = Math.sign(wh.roll || 0) === -P.sd;
        const lift = upper ? (wh.pec ?? 0) : 0;
        const beat = 0.06 * Math.sin((wh.ph ?? 0) + (P.sd > 0 ? 0 : 0.5));
        P.piv.rotation.set(0, P.sd * 0.5, P.sd * (-0.55 + beat) + P.sd * lift * 2.1, 'YXZ');
        P.piv.userData.rest.copy(P.piv.position);
      }
      cetWave(W, F4, time, wh.mode ?? 'swim');
    }
    // the splashes and blows the simulation made since the last frame
    for (const f of world.splashFx ?? []) {
      if (f.id <= this.seen) continue;
      this.seen = f.id;
      if (dist(f.p) > 600) continue;
      if (f.kind === 'blow') spawnBlow(this.pool, f);
      else spawnCrown(this.pool, f);
    }
    // (on the world's clock: held when it is, faster when it runs faster)
    const simDt = Math.max(0, Math.min(0.1, (world.time ?? 0) - (this.lastT ?? world.time ?? 0)));
    this.lastT = world.time ?? 0;
    this.pool.step(simDt, opts.wind ?? [0, 0]);
    this.fillPoints(opts);
    this.setWater(world);
    this.stats = { dolphins: n + nn, dolphinsSkinned: nn, whales: nw, particles: this.pool.n, ms: performance.now() - t0 };
  }

  /** The pool into the points (alpha by age: drops fading late, mist thinning as it spreads). */
  fillPoints(opts) {
    const P = this.pool;
    const pa = this.aPos.array, sz = this.aSize.array, al = this.aAlpha.array, kd = this.aKind.array;
    for (let i = 0; i < P.n; i++) {
      pa[i * 3] = P.p[i * 3];
      pa[i * 3 + 1] = P.p[i * 3 + 1];
      pa[i * 3 + 2] = P.p[i * 3 + 2];
      sz[i] = P.size[i];
      const u = P.age[i] / P.life[i];
      al[i] = P.kind[i] === 0 ? 0.9 * (1 - u * u) : 0.32 * (1 - u) * Math.min(1, P.age[i] * 6);
      kd[i] = P.kind[i];
    }
    this.points.geometry.setDrawRange(0, P.n);
    for (const a of [this.aPos, this.aSize, this.aAlpha, this.aKind]) {
      a.needsUpdate = true;
      a.clearUpdateRanges?.();
      a.addUpdateRange?.(0, P.n * a.itemSize);
    }
    const U = this.pmat.uniforms;
    U.uScale.value = opts.scale ?? 600;
    if (opts.sun) U.uSunCol.value.copy(opts.sun.color ?? U.uSunCol.value).multiplyScalar(Math.min(1.2, 0.55 * (opts.sun.intensity ?? 1)));
    if (opts.amb) U.uAmb.value.copy(opts.amb);
  }

  /** The rings and the foam to the water's shaders (the newest eight of each). */
  setWater(w) {
    const now = w.time ?? 0;
    const R = w.splashRings ?? [], U = WATER_UNIFORMS.uWSplash.value, UW = WATER_UNIFORMS.uWSplashW.value;
    for (let k = 0; k < 8; k++) {
      const r = R[R.length - 1 - k];
      if (r && now - r.t < r.life) {
        U[k].set(r.p[0], r.p[2], Math.max(0, now - r.t), r.amp);
        UW[k].set(r.lam, r.c, r.life, 0);
      } else U[k].set(0, 0, 0, 0);
    }
    const F = w.splashFoam ?? [], UF = WATER_UNIFORMS.uWSplashFoam.value;
    for (let k = 0; k < 8; k++) {
      const f = F[F.length - 1 - k];
      const a = f ? (now - f.t0) / f.dur : 1;
      if (f && a < 1) UF[k].set(f.x, f.z, f.r0 + f.grow * (now - f.t0), f.s * (1 - a) * Math.min(1, (now - f.t0) * 5));
      else UF[k].set(0, 0, 0, 0);
    }
  }

  dispose() {
    this.clear();
    this.points.geometry.dispose();
    this.pmat.dispose();
    this.parent.remove(this.group);
  }
}
/**
 * A dolphin or a whale alone, for the Rig's stand-in (FEAT-208, PLAN3 HM; rig/creatureStandIns.js): its figure as the
 * sea builds a near one (its file's look, its spine's bones, a whale's pectorals on their pivots), held in place and
 * swimming on the spot (its wave by its beat's phase, a clip saved under its species over it, as in the sea).
 * → { F, root, tall, pose(anim, t, dt) }
 */
export async function cetStandIn(kind = 'dolphin') {
  const L = await cetaceanLook(kind);
  if (!L) return null;
  const whale = kind === 'whale', lv = L.levels[0];
  const mat = cetaceanMaterial(kind, false);
  const F = cetFigure(cetSkinGeometry(lv.body, whale ? [0, 1].map((k) => lv.pecs?.[k]) : []), mat, kind, whale);
  const len = whale ? 12 : 2.4, beat = whale ? 0.25 : 1.4;
  F.root.scale.setScalar(len);
  F.root.position.y = whale ? 1.6 : 0.4;
  let ph = 0;
  const pose = (anim, t, dt) => {
    ph = (ph + TAU * beat * (dt || 0)) % TAU;
    const F4 = [ph, whale ? (anim === 'air' ? 0.3 : 0.8) : 1, 0, 0];
    mat.userData.U.uFlex.value.fromArray(F4);
    for (const P of F.pecs) {
      const lift = anim === 'pecslap' && P.sd > 0 ? 0.6 + 0.4 * Math.sin(t * 3) : 0;
      P.piv.rotation.set(0, P.sd * 0.5, P.sd * (-0.55 + 0.06 * Math.sin(ph + (P.sd > 0 ? 0 : 0.5))) + P.sd * lift * 2.1, 'YXZ');
      P.piv.userData.rest.copy(P.piv.position);
    }
    cetWave(F, F4, t, anim);
  };
  // (its height for the stage's framing: by its length, it lies along the ground)
  return { F, root: F.root, tall: (whale ? 0.4 : 0.45) * len, pose };
}
