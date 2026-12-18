import * as THREE from 'three';
import { OCEAN_RISE_GLSL } from './ocean.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { material } from './pbr.js';
import { addUnderwater } from './waterSurface.js';
import { waterAt } from '../sim/shake.js';
import { CrowdFigures, figureLook } from './crowdFigures.js';
import { people, LEVEL } from './people.js';
import { NATIONS } from '../ship/nations.js';
import { SUB, hullFull, outerTop, outerBottom, sectionShare, hullYAt, pressureR, casingHalf, casingY, sailHalf, innerHalf, subDeckBoxes } from '../sub/subLayout.js';
import { TORPEDO } from '../sub/torpedo.js';
import { RigPointLight } from './lightRig.js';
import { patchShader } from './shaderPatch.js';
import { matUnique } from './materials.js';
import { cullDynamic } from './culling.js';
import { waitingForFile, unwaiting, drawnFirstFrame } from './fileWait.js';

/**
 * Submarines drawn (src/sub/subSim.js, on w.subs; their torpedoes w.torpedoes, the effects w.subFx),
 * the way the kraken is (render/kraken.js: a renderer of the view's, render/view.js).
 *
 * Her outside (SubmarineDrawing, in her own frame under a group posed as she is):
 *  - the hull: one smooth surface, each station a super-ellipse as her simulation's shape
 *    (src/sub/subLayout.js outerHalf), ~170 stations of 56 points, light grey over her waterline
 *    and dark under it (two materials, the library's painted steel: render/pbr.js); under the sea
 *    the water's colour over it by its depth (render/waterSurface.js addUnderwater);
 *  - the casing: its deck of weathered planks, its sides with the rows of flooding holes, its bow
 *    raised and flared; the sail (its plan from sailHalf) with the bridge inside it, the coaming,
 *    the after platform's rail, the periscope standards and the periscopes (raised at periscope
 *    depth), the jumping wires; the deck gun on the casing forward;
 *  - what moves: the bow planes and the stern planes and the rudder (where her planesmen and
 *    helmsman have them), the two bronze screws turning, the hatches' lids opening, the tubes'
 *    outer doors, her ensign on the bridge surfaced.
 * Her inside (within 70 m of the camera): the pressure hull's inside painted cream on its frames,
 * the decks' tread plates, the bulkheads with their oval doors, the ladders, every compartment's
 * fittings (the tubes' breeches and the reloads on their racks, the bunks and the mess tables, the
 * sound room and the radio room, the control room's planes station with its wheels and gauges, the
 * helm, the periscopes, the ballast manifold and its lights, the chart table, the galley, the
 * diesels, the motors, the battery, the pumps), the pipes along the deckhead, the lamps: white
 * surfaced, red dived (and the view's lights near the camera inside her). Her crew: the instanced
 * figures (render/crowdFigures.js) at their stations, climbing the ladders, on the bridge.
 *
 * The world's (SubmarineFx): the torpedoes running (instanced), the bubbles (the screws' wash, the
 * tanks blown and vented, the torpedoes' trails, the launch's burst, a hull leaking, the blast's
 * gas), the explosions (the flash, the white dome on the sea, the column of water and its fall),
 * and the camera's: inside a submarine's dry spaces the sea is not drawn (it is outside her);
 * under the sea the view is the water's (its colour and its murk, darker deeper).
 *
 *   new SubmarineFx(parent); fx.update(world, time, dt, camera, { sea, scene, scale })
 */
export const SUB_LOD = { interior: 70, crew: 140, far: 3500 };

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const M4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ------------------------------------------------------------------ materials

let MATS = null;
/** The water's colour over a material where it is under the sea (her outside). */
function underwater(m) {
  patchShader(m, 'submarine:60', function (sh, r) {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSubW;').replace(
      '#include <fog_vertex>',
      `#include <fog_vertex>
{
  vec4 sw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  sw = instanceMatrix * sw;
  #endif
  vSubW = (modelMatrix * sw).xyz;
}`,
    );
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSubW;');
    addUnderwater(sh, 'vSubW');
  });
  const k = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `${k}|subUW`;
  return m;
}
function mats() {
  if (MATS) return MATS;
  const o = { space: 'object' };
  MATS = {
    // (her topsides a mid naval grey, the plating's texture showing: at 0.47 with the dirt and the
    // steel's own dark albedo she read as a flat near-black shape against the sky, surfaced)
    hull: underwater(material('steel', { ...o, color: [0.66, 0.7, 0.72], roughness: 0.6, metalness: 0.08, scale: 0.5, dirt: 0.4, moss: 0 })),
    bottom: underwater(material('steel', { ...o, color: [0.16, 0.17, 0.18], roughness: 0.72, metalness: 0.1, scale: 0.7, dirt: 0.4, moss: 0 })),
    deck: underwater(material('timberPlanks', { ...o, color: [0.78, 0.74, 0.68], scale: 0.32, dirt: 0.5, moss: 0 })),
    dark: underwater(material('iron', { ...o, color: [0.34, 0.35, 0.36], scale: 0.5, moss: 0 })),
    bronze: underwater(material('steel', { ...o, color: [0.78, 0.55, 0.32], roughness: 0.38, metalness: 0.95, scale: 0.4, moss: 0 })),
    // (a dark recess, lit: pure black they read as black dashes drawn along her casing)
    hole: underwater(material('iron', { ...o, color: [0.07, 0.075, 0.08], roughness: 0.9, metalness: 0, scale: 0.5, moss: 0 })),
    // inside
    paint: material('steel', { ...o, color: [0.86, 0.85, 0.78], roughness: 0.6, metalness: 0.05, scale: 0.5, dirt: 0.5, moss: 0 }),
    paintIn: material('steel', { ...o, color: [0.86, 0.85, 0.78], roughness: 0.6, metalness: 0.05, scale: 0.5, dirt: 0.5, moss: 0, side: THREE.BackSide }),
    plate: material('iron', { ...o, color: [0.52, 0.52, 0.5], scale: 0.22, roughness: 0.7, moss: 0 }),
    machine: material('steel', { ...o, color: [0.36, 0.44, 0.4], roughness: 0.55, metalness: 0.3, scale: 0.4, moss: 0 }),
    grey: material('steel', { ...o, color: [0.5, 0.52, 0.54], roughness: 0.5, metalness: 0.4, scale: 0.4, moss: 0 }),
    brass: material('steel', { ...o, color: [0.92, 0.72, 0.38], roughness: 0.3, metalness: 1, scale: 0.3, moss: 0 }),
    steel: material('steel', { ...o, color: [0.7, 0.72, 0.74], roughness: 0.35, metalness: 0.9, scale: 0.3, moss: 0 }),
    wood: material('timberPlanks', { ...o, color: [0.8, 0.62, 0.44], scale: 0.3, moss: 0 }),
    cloth: material('cloth', { ...o, color: [0.42, 0.44, 0.36], scale: 0.4, moss: 0 }),
    pipeR: material('steel', { ...o, color: [0.62, 0.18, 0.14], roughness: 0.5, metalness: 0.2, moss: 0 }),
    pipeG: material('steel', { ...o, color: [0.24, 0.42, 0.3], roughness: 0.5, metalness: 0.2, moss: 0 }),
    black: material('steel', { ...o, color: [0.08, 0.08, 0.09], roughness: 0.5, metalness: 0.3, moss: 0 }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xfff1d0 }),
    dial: new THREE.MeshBasicMaterial({ color: 0xe8ecd8 }),
    red: new THREE.MeshBasicMaterial({ color: 0xff3020 }),
    green: new THREE.MeshBasicMaterial({ color: 0x30ff60 }),
  };
  return MATS;
}

// ------------------------------------------------------------------ geometry helpers

/** Geometries by material key → one merged mesh each. */
class Collect {
  constructor() {
    this.by = new Map();
  }
  add(key, geo) {
    if (!geo) return;
    const g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    (this.by.get(key) ?? this.by.set(key, []).get(key)).push(g);
  }
  box(key, min, max) {
    const g = new THREE.BoxGeometry(Math.max(0.01, max[0] - min[0]), Math.max(0.01, max[1] - min[1]), Math.max(0.01, max[2] - min[2]));
    g.translate((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
    this.add(key, g);
  }
  /** A cylinder from a to b (radius r, n sides). */
  rod(key, a, b, r, n = 10, r2 = r) {
    const A = V3(...a), B = V3(...b);
    const d = B.clone().sub(A);
    const L = d.length();
    if (L < 1e-4) return;
    const g = new THREE.CylinderGeometry(r2, r, L, n);
    g.translate(0, L / 2, 0);
    _q.setFromUnitVectors(V3(0, 1, 0), d.normalize());
    g.applyQuaternion(_q);
    g.translate(A.x, A.y, A.z);
    this.add(key, g);
  }
  /** A ring (a wheel, a frame) at c, its axis along `axis`. */
  ring(key, c, axis, R, r, n = 18) {
    const g = new THREE.TorusGeometry(R, r, 6, n);
    _q.setFromUnitVectors(V3(0, 0, 1), V3(...axis).normalize());
    g.applyQuaternion(_q);
    g.translate(...c);
    this.add(key, g);
  }
  disc(key, c, axis, r, t = 0.03, n = 16) {
    this.rod(key, [c[0] - axis[0] * t / 2, c[1] - axis[1] * t / 2, c[2] - axis[2] * t / 2], [c[0] + axis[0] * t / 2, c[1] + axis[1] * t / 2, c[2] + axis[2] * t / 2], r, n);
  }
  meshes(M, name, o = {}) {
    const out = [];
    for (const [k, list] of this.by) {
      const g = mergeGeometries(list, false);
      if (!g) continue;
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, M[k]);
      m.name = `${name}:${k}`;
      m.castShadow = o.shadow ?? true;
      m.receiveShadow = true;
      out.push(m);
    }
    return out;
  }
}

/** The outer hull: super-ellipse stations along her length, closed at the ends; two groups (over her waterline, under it). */
export function buildHullGeometry(nx = 170, nt = 56) {
  const pos = [];
  const xs = [];
  for (let i = 0; i <= nx; i++) {
    // (denser at the ends where the shape turns)
    const t = i / nx;
    const u = 0.5 - 0.5 * Math.cos(Math.PI * t);
    xs.push(SUB.x0 + (SUB.x1 - SUB.x0) * (0.55 * u + 0.45 * t));
  }
  // (her lines' tables: the beam, top and keel at x, and her section's shape; each point at the share e of the way
  // from the axis to the top or keel, as the super-ellipse's angle puts it, so they fall on the section's stations)
  for (const x of xs) {
    const f = Math.max(0.002, hullFull(x));
    const b = SUB.Bo * f, cu = Math.max(0.006, outerTop(x) - SUB.AXIS), cd = (SUB.AXIS - outerBottom(x)) * (f < 0.01 ? f * 100 : 1);
    for (let j = 0; j < nt; j++) {
      const th = (j / nt) * Math.PI * 2;
      const c = Math.cos(th), s = Math.sin(th);
      const e = Math.sign(s) * Math.abs(s) ** 0.8;
      const z = c === 0 ? 0 : b * Math.sign(c) * sectionShare(e);
      const y = SUB.AXIS + (s >= 0 ? cu : cd) * e;
      pos.push(x, y, z);
    }
  }
  const idx = [[], []];
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nt; j++) {
      const a = i * nt + j, b = i * nt + ((j + 1) % nt), c = (i + 1) * nt + j, d = (i + 1) * nt + ((j + 1) % nt);
      const yc = (pos[a * 3 + 1] + pos[d * 3 + 1]) / 2;
      const g = yc > 0.12 ? 0 : 1;
      idx[g].push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex([...idx[0], ...idx[1]]);
  g.addGroup(0, idx[0].length, 0);
  g.addGroup(idx[0].length, idx[1].length, 1);
  g.computeVertexNormals();
  return g;
}

// (where the casing's side meets the hull at x, half-width w: sub/subLayout.js hullYAt, from her lines)

/** The casing: its deck (planked), its sides down to the hull, its bow's front. */
function buildCasing(C) {
  const deck = [], sides = [];
  const x0 = -29.5, x1 = 30.5, dx = 0.5;
  const qd = (a, b, c, d, arr) => arr.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let x = x0; x < x1 - 1e-6; x += dx) {
    const xb = Math.min(x1, x + dx);
    const ya = casingY(x), yb = casingY(xb);
    const wa = casingHalf(x), wb = casingHalf(xb);
    qd([x, ya, wa], [xb, yb, wb], [xb, yb, -wb], [x, ya, -wa], deck);
    for (const s of [1, -1]) {
      const ha = hullYAt(x, wa) - 0.3, hb = hullYAt(xb, wb) - 0.3;
      if (s > 0) qd([x, ha, wa], [xb, hb, wb], [xb, yb, wb], [x, ya, wa], sides);
      else qd([x, ya, -wa], [xb, yb, -wb], [xb, hb, -wb], [x, ha, -wa], sides);
    }
  }
  // its ends: the bow's front and the stern's
  for (const [x, s] of [[x1, 1], [x0, -1]]) {
    const y = casingY(x), w = casingHalf(x), h = hullYAt(x, w) - 0.3;
    if (s > 0) qd([x, h, w], [x, y, w], [x, y, -w], [x, h, -w], sides);
    else qd([x, h, -w], [x, y, -w], [x, y, w], [x, h, w], sides);
  }
  const mk = (arr) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    g.computeVertexNormals();
    return g;
  };
  C.add('deck', mk(deck));
  C.add('hull', mk(sides));
  // the flooding holes along her casing sides, two rows (dark)
  for (let x = -25; x <= 26; x += 0.7) {
    const w = casingHalf(x), y = casingY(x);
    for (const s of [1, -1]) {
      C.box('hole', [x - 0.22, y - 0.62, s * w - 0.012], [x + 0.22, y - 0.5, s * w + 0.012]);
      if (Math.abs(x) < 18) C.box('hole', [x - 0.12, y - 1.02, s * (w + 0.0) - 0.012], [x + 0.12, y - 0.9, s * w + 0.012]);
    }
  }
}

/** The sail: its outer skin (lower aft over the after platform), the coaming's top, its inner skin down to the bridge, the bridge's deck. */
function buildSail(C) {
  const S = SUB.sail;
  const n = 48;
  const pts = [];
  for (let k = 0; k <= n; k++) {
    const x = S.x0 + ((S.x1 - S.x0) * k) / n;
    pts.push([x, sailHalf(x)]);
  }
  // the outline round: port side aft to fore, starboard fore to aft
  const ring = [...pts.map(([x, h]) => [x, h]), ...pts.slice().reverse().map(([x, h]) => [x, -h])];
  const top = (x) => (x < -4.6 ? SUB.bridge + 0.15 + Math.max(0, x + 4.6 + 0.6) * 0 : x < -3.8 ? SUB.bridge + 0.15 + ((x + 4.6) / 0.8) * (S.top - SUB.bridge - 0.15) : S.top);
  const outer = [], rim = [], inner = [];
  const y0 = SUB.deck - 0.1;
  const qd = (a, b, c, d, arr) => arr.push(...a, ...b, ...c, ...a, ...c, ...d);
  const shrink = (x, z, k) => [x - Math.sign(x - (S.x0 + S.x1) / 2) * k * 0.6, z - Math.sign(z) * k];
  for (let i = 0; i < ring.length - 1; i++) {
    const [xa, za] = ring[i], [xb, zb] = ring[i + 1];
    if (Math.abs(xa - xb) < 1e-6 && Math.abs(za - zb) < 1e-6) continue;
    const ta = top(xa), tb = top(xb);
    // (outward: the ring goes round counter-clockwise seen from above)
    qd([xa, y0, za], [xa, ta, za], [xb, tb, zb], [xb, y0, zb], outer);
    const [ia, ka] = shrink(xa, za, 0.09), [ib, kb] = shrink(xb, zb, 0.09);
    qd([xa, ta, za], [ia, ta, ka], [ib, tb, kb], [xb, tb, zb], rim);
    qd([ia, ta, ka], [ia, SUB.bridge, ka], [ib, SUB.bridge, kb], [ib, tb, kb], inner);
  }
  const mk = (arr, flip = false) => {
    const g = new THREE.BufferGeometry();
    if (flip) for (let i = 0; i < arr.length; i += 9) for (let k = 0; k < 3; k++) [arr[i + 3 + k], arr[i + 6 + k]] = [arr[i + 6 + k], arr[i + 3 + k]];
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    g.computeVertexNormals();
    return g;
  };
  C.add('hull', mk(outer, true));
  C.add('hull', mk(rim, true));
  C.add('hull', mk(inner, false));
  // the bridge's deck (planks) and its after platform's rail
  for (let x = -5.2; x < 3.2; x += 0.4) {
    const w = Math.min(sailHalf(x), sailHalf(x + 0.4)) - 0.1;
    if (w > 0.1) C.box('deck', [x, SUB.bridge - 0.06, -w], [x + 0.4, SUB.bridge, w]);
  }
  for (const s of [1, -1]) {
    C.rod('steel', [-5.5, SUB.bridge + 1.0, s * 0.92], [-3.9, SUB.bridge + 1.0, s * 1.3], 0.025, 6);
    for (const x of [-5.5, -4.7]) C.rod('steel', [x, SUB.bridge + 0.1, s * (0.92 + (x + 5.5) * 0.2)], [x, SUB.bridge + 1.0, s * (0.92 + (x + 5.5) * 0.2)], 0.022, 6);
  }
  C.rod('steel', [-5.5, SUB.bridge + 1.0, 0.92], [-5.5, SUB.bridge + 1.0, -0.92], 0.025, 6);
  // the bridge's fittings: the compass binnacle, the voice pipe, the torpedo sight, the windscreen's lip
  C.rod('dark', [1.8, SUB.bridge, 0], [1.8, SUB.bridge + 1.15, 0], 0.13, 12);
  C.rod('brass', [1.8, SUB.bridge + 1.15, 0], [1.8, SUB.bridge + 1.32, 0], 0.16, 14, 0.1);
  C.rod('brass', [2.4, SUB.bridge, -0.4], [2.4, SUB.bridge + 1.1, -0.4], 0.05, 8);
  C.rod('dark', [2.5, SUB.bridge, 0.5], [2.5, SUB.bridge + 1.2, 0.5], 0.06, 8);
  C.box('dark', [2.38, SUB.bridge + 1.2, 0.38], [2.62, SUB.bridge + 1.36, 0.62]);
  for (let x = 1.2; x <= 3.4; x += 0.2) {
    const w = sailHalf(x);
    if (w > 0.1) for (const s of [1, -1]) C.box('hull', [x, S.top, s * w - 0.02], [x + 0.2, S.top + 0.08, s * w + 0.02]);
  }
}

/**
 * The torpedo's look from its file (FEAT-200): the 📦 library object vehicles/military/torpedo (its body: the warhead's ogive,
 * the tail cone; its fins), centred, its axis along x, 7.2 m; faceted as it always was drawn (each triangle its own
 * normal). Loaded once for every torpedo, running or racked; until then they are drawn empty, and the scene waits on it
 * (SubmarineFx.filesReady).
 */
let TORP = null, TORP_P = null, TORP_FAILED = false;
const NO_TORPEDO = new THREE.BufferGeometry();
export function torpedoLook() {
  return (TORP_P ??= loadTorpedo().then(
    (g) => (TORP = g),
    (e) => {
      console.warn('submarine: the torpedo\'s file', e);
      TORP_P = null;
      TORP_FAILED = true;
      return null;
    },
  ));
}
/** The torpedo's geometry if it is loaded, else null (and its load started). */
export function torpedoLookNow() {
  if (!TORP) torpedoLook();
  return TORP;
}
async function loadTorpedo() {
  const { fileModel, pieceGeometry } = await import('./fileModels.js');
  const M = await fileModel('vehicles/military/torpedo');
  const p0 = pieceGeometry(M, null, {}), g = p0.index ? p0.toNonIndexed() : p0;
  for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
  g.computeBoundingBox();
  const c = g.boundingBox.getCenter(new THREE.Vector3());
  g.translate(-c.x, -c.y, -c.z);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/**
 * Her moving parts' shapes from her file (FEAT-200): the 📦 library object ships/ships/submarine, each part about its
 * pivot (the bow and stern planes, the rudder, the screws, the hatches' lids), as the drawing turns them; the fixed fins
 * ahead of the stern planes a stern plane's foil drawn longer and narrower (a fin is that foil, 1.6 m by 0.9 of its
 * span). Loaded once for every submarine; until then her parts are drawn empty and the scene waits on it
 * (SubmarineFx.filesReady). Shared: a drawing let go does not dispose them.
 */
let PARTS = null, PARTS_P = null, PARTS_FAILED = false;
export function subParts() {
  return (PARTS_P ??= loadSubParts().then(
    (P) => (PARTS = P),
    (e) => {
      console.warn("submarine: her file's parts", e);
      PARTS_FAILED = true;
      return null;
    },
  ));
}
/** Her parts' shapes if they are in (else null, and asked for). */
export function subPartsNow() {
  if (!PARTS) subParts();
  return PARTS;
}
// (in a page, asked for as this module loads: in long before a submarine is built)
if (typeof window !== 'undefined') subParts();
async function loadSubParts() {
  const { fileModel, pieceGeometry } = await import('./fileModels.js');
  const M = await fileModel('ships/ships/submarine');
  const piece = (only, pivot) => {
    const at = M.entry.rig?.pivots?.find((q) => q.name === pivot)?.at;
    if (!at) throw new Error(`ships/ships/submarine: no pivot ${pivot}`);
    const g = pieceGeometry(M, null, { only: [only], at });
    if (!g.index) throw new Error(`ships/ships/submarine: no ${only}`);
    g.deleteAttribute('color');
    g.computeBoundingSphere();
    g.userData.shared = true;
    return g;
  };
  const P = SUB.sternPlanes;
  // (the fin: the stern plane's foil centred (it hangs off its pivot by its hinge and half its span), then sized)
  const fin = piece('Stern plane 1', 'sternPlane1').clone();
  fin.translate(P.chord / 2 - 0.2, 0, -P.span / 2);
  fin.scale(1.6 / P.chord, 1, 0.9);
  fin.computeBoundingSphere();
  fin.userData.shared = true;
  const hatches = M.entry.rig.pivots.filter((q) => /^hatch\d+$/.test(q.name)).map((q, k) => piece(`Hatch ${k + 1}`, q.name));
  return {
    bow: [piece('Bow plane 1', 'bowPlane1'), piece('Bow plane 2', 'bowPlane2')],
    stern: [piece('Stern plane 1', 'sternPlane1'), piece('Stern plane 2', 'sternPlane2')],
    fin,
    rudder: piece('Rudder', 'rudder1'),
    screws: [piece('Screw 1', 'screw1'), piece('Screw 2', 'screw2')],
    hatches,
  };
}

/** Her ensign: a small texture from the nation's colours. */
function flagTexture(nation) {
  const N = NATIONS[nation] ?? NATIONS.britain;
  const w = 32, h = 20;
  const d = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const c = N.ensign((i + 0.5) / w, 1 - (j + 0.5) / h);
      d.set([c[0] * 255, c[1] * 255, c[2] * 255, 255], (j * w + i) * 4);
    }
  const t = new THREE.DataTexture(d, w, h);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// ------------------------------------------------------------------ one submarine

export class SubmarineDrawing {
  constructor(S) {
    this.S = S;
    const sub = S.sub;
    this.L = sub.L;
    const M = mats();
    this.group = new THREE.Group();
    this.group.name = `submarine:${sub.name}`;
    this.group.matrixAutoUpdate = true;
    // the outside
    const hull = new THREE.Mesh(buildHullGeometry(), [M.hull, M.bottom]);
    hull.name = 'submarine:hull';
    hull.castShadow = hull.receiveShadow = true;
    this.group.add(hull);
    const C = new Collect();
    buildCasing(C);
    buildSail(C);
    this.buildFittings(C);
    for (const m of C.meshes(M, 'submarine:outside')) this.group.add(m);
    this.buildMoving(M);
    // (her parts' meshes drawn, empty, with the scene's first frames: their programs compiled with the scene's: unwaiting)
    waitingForFile(this.group);
    this.fitParts();
    // the inside (built when first near)
    this.inside = null;
    this.lampMat = M.lamp.clone();
    // her crew
    this.crew = new CrowdFigures(64);
    this.crew.mesh.name = 'submarine:crew';
    this.group.add(this.crew.mesh);
    this.looks = [figureLook({ outfit: { cloth: [0.15, 0.17, 0.23] }, looks: { skin: 'light' } }), figureLook({ outfit: { cloth: [0.32, 0.33, 0.3] }, looks: { skin: 'medium', hairColour: '#3a2a1a' } }), figureLook({ outfit: { cloth: [0.55, 0.55, 0.52] }, looks: { skin: 'light', hairColour: '#c8b080' } })];
    this.officer = { ...this.looks[0], head: [0.85, 0.85, 0.82] };
  }

  /** What stands still on her outside: the periscope standards, the deck gun, the jumping wires, bollards, the tubes' muzzles, the shafts. */
  buildFittings(C) {
    const B = SUB.bridge;
    // the periscope standards (the shears) over the bridge
    for (const P of SUB.periscopes) C.rod('hull', [P.x, B, P.z], [P.x, SUB.sail.top + 1.4, P.z], 0.2, 12, 0.17);
    C.rod('hull', [-2.4, B, 0], [-2.4, SUB.sail.top + 0.9, 0], 0.09, 8);
    // the deck gun (an 88 mm on its pedestal: the cradle, the barrel, the training gear)
    const g = SUB.gun.x, y = SUB.deck;
    C.rod('dark', [g, y, 0], [g, y + 0.7, 0], 0.28, 14);
    C.box('dark', [g - 0.45, y + 0.7, -0.35], [g + 0.45, y + 1.1, 0.35]);
    C.rod('dark', [g - 0.4, y + 1.0, 0], [g + 4.1, y + 1.0, 0], 0.055, 10, 0.06);
    C.rod('dark', [g - 0.8, y + 1.0, 0], [g - 0.4, y + 1.0, 0], 0.13, 10);
    C.box('dark', [g - 0.3, y + 0.6, 0.38], [g + 0.1, y + 1.3, 0.48]);
    C.ring('dark', [g - 0.2, y + 0.9, -0.5], [0, 0, 1], 0.14, 0.02, 12);
    // the jumping wires: bow to the sail, the sail to the stern
    for (const [a, b] of JUMPING_WIRES()) C.rod('steel', a, b, 0.018, 5);
    // (and each as a line too: thinner than a pixel a few tens of metres off, the rod alone broke
    // into a dotted line, dashes floating against the sky; a line is one pixel wide however far)
    const wl = new THREE.BufferGeometry();
    wl.setAttribute('position', new THREE.Float32BufferAttribute(JUMPING_WIRES().flat(2), 3));
    const wires = new THREE.LineSegments(wl, new THREE.LineBasicMaterial({ color: 0x3c4146, transparent: true, opacity: 0.75 }));
    wires.name = 'submarine:jumping wires';
    wires.userData.noAO = true;
    this.group.add(wires);
    C.rod('steel', [31.8, casingY(31) - 0.2, 0], [31.8, casingY(31) + 0.6, 0], 0.03, 5);
    C.rod('steel', [-30.5, SUB.deck, 0], [-30.5, SUB.deck + 0.6, 0], 0.03, 5);
    // bollards and the capstan forward
    for (const x of [26.5, -24.5, 14, -14]) for (const s of [1, -1]) C.rod('dark', [x, casingY(x), s * 0.9], [x, casingY(x) + 0.28, s * 0.9], 0.08, 8);
    C.rod('dark', [28.5, casingY(28.5), 0], [28.5, casingY(28.5) + 0.25, 0], 0.22, 12);
    // the torpedo tubes' muzzles (their doors are moving parts)
    for (const T of this.L.tubes) {
      const d = T.dir[0];
      C.disc('hole', [T.muzzle[0] - d * 0.08, T.muzzle[1], T.muzzle[2]], [1, 0, 0], 0.3, 0.02);
    }
    // the shafts and their struts to the screws, the stern's skeg
    for (const P of SUB.props) {
      C.rod('dark', [-29.5, P.y + 0.15, P.z * 0.5], [P.x + 0.3, P.y, P.z], 0.12, 10);
      C.rod('dark', [P.x + 1.1, P.y, P.z], [P.x + 1.1, P.y + 0.9, P.z * 0.4], 0.05, 6);
    }
    C.box('dark', [-33.8, -3.7, -0.06], [-31.0, -3.3, 0.06]);
    // the flood ports under the hull (the main ballast tanks' openings): dark slots along her bottom
    for (let x = -18; x <= 18; x += 1.2) for (const s of [1, -1]) C.box('hole', [x - 0.3, -4.55, s * 1.4 - 0.08], [x + 0.3, -4.5, s * 1.4 + 0.08]);
  }

  /** What moves: planes, rudder, screws, hatches, tube doors, periscopes, ensign. */
  buildMoving(M) {
    const G = this.group;
    const mk = (geo, mat, name) => {
      const m = new THREE.Mesh(geo, mat);
      m.name = name;
      m.castShadow = true;
      return m;
    };
    // (the parts from her file, fitted when it is in: subParts; each about its pivot as the file has it)
    const fits = (this._fits = []);
    const part = (mat, name, from) => {
      const m = mk(new THREE.BufferGeometry(), mat, name);
      fits.push([m, from]);
      return m;
    };
    // bow planes: pivot at the hull's side, the blade outboard
    this.bowPlanes = [];
    for (const [k, s] of [1, -1].entries()) {
      const P = SUB.bowPlanes;
      const piv = new THREE.Group();
      piv.position.set(P.x, P.y, s * 2.65);
      piv.add(part(M.dark, 'submarine:bowPlane', (F) => F.bow[k]));
      G.add(piv);
      this.bowPlanes.push(piv);
    }
    this.sternPlanes = [];
    for (const [k, s] of [1, -1].entries()) {
      const P = SUB.sternPlanes;
      const piv = new THREE.Group();
      piv.position.set(P.x + 0.2, P.y, s * 0.55);
      piv.add(part(M.dark, 'submarine:sternPlane', (F) => F.stern[k]));
      G.add(piv);
      this.sternPlanes.push(piv);
      // the fixed stabiliser ahead of it
      const st = part(M.dark, 'submarine:fin', (F) => F.fin);
      st.position.set(P.x + 1.2, P.y, s * (0.55 + (P.span * 0.9) / 2));
      G.add(st);
    }
    {
      const piv = new THREE.Group();
      piv.position.set(SUB.rudder.x + 0.3, 0, 0);
      piv.add(part(M.dark, 'submarine:rudder', (F) => F.rudder));
      G.add(piv);
      this.rudder = piv;
    }
    this.props = [];
    for (const [k, P] of SUB.props.entries()) {
      const m = part(M.bronze, 'submarine:screw', (F) => F.screws[k]);
      m.position.set(P.x, P.y, P.z);
      G.add(m);
      this.props.push(m);
    }
    // the hatches' lids (hinged aft of the opening)
    this.hatches = {};
    for (const [k, H] of this.L.hatches.entries()) {
      const piv = new THREE.Group();
      piv.position.set(H.at[0] - H.r, H.at[1] + 0.05, H.at[2]);
      piv.add(part(M.dark, 'submarine:hatch', (F) => F.hatches[k]));
      const rim = mk(new THREE.CylinderGeometry(H.r + 0.1, H.r + 0.12, 0.22, 18, 1, true), M.dark, 'submarine:hatchRim');
      rim.position.set(H.at[0], H.at[1] - 0.06, H.at[2]);
      G.add(rim);
      G.add(piv);
      this.hatches[H.id] = piv;
    }
    // the tubes' outer doors (swing out from the bow)
    this.doors = {};
    for (const T of this.L.tubes) {
      const d = mk(new THREE.CylinderGeometry(0.32, 0.32, 0.05, 14), M.hull, 'submarine:tubeDoor');
      d.rotation.z = Math.PI / 2;
      const piv = new THREE.Group();
      piv.position.set(T.muzzle[0], T.muzzle[1], T.muzzle[2] + 0.3 * Math.sign(T.muzzle[2] || 1));
      d.position.set(0, 0, -0.3 * Math.sign(T.muzzle[2] || 1));
      piv.add(d);
      G.add(piv);
      this.doors[T.id] = piv;
    }
    // the periscopes (raised and lowered in their standards)
    this.scopes = [];
    for (const P of SUB.periscopes) {
      const g = new THREE.Group();
      const tube = mk(new THREE.CylinderGeometry(0.1, 0.1, 6.0, 10), M.steel, 'submarine:periscope');
      tube.position.y = -3.0;
      g.add(tube);
      const head = mk(new THREE.CylinderGeometry(0.07, 0.1, 0.5, 10), M.dark, 'submarine:periscopeHead');
      head.position.y = 0.25;
      g.add(head);
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.08, 0.08), M.hole);
      win.position.set(0.09, 0.3, 0);
      g.add(win);
      g.position.set(P.x, SUB.sail.top + 1.45, P.z);
      G.add(g);
      this.scopes.push(g);
    }
    // her ensign on its staff aft on the bridge
    const staff = mk(new THREE.CylinderGeometry(0.025, 0.025, 2.2, 6), M.dark, 'submarine:staff');
    staff.position.set(-5.4, SUB.bridge + 1.1, 0);
    G.add(staff);
    this.flag = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.75, 6, 2), matUnique('fabric', { map: flagTexture(this.S.sub.nation), color: 0xffffff, side: THREE.DoubleSide, maps: false }));
    this.flag.position.set(-6.0, SUB.bridge + 1.85, 0);
    this.flag.name = 'submarine:ensign';
    G.add(this.flag);
  }

  /** Her inside: the shell, the decks, the bulkheads, the ladders, the fittings, the lamps. */
  buildInside() {
    const M = mats();
    const L = this.L;
    const C = new Collect();
    const A = SUB.AXIS;
    const main = SUB.main;
    // the pressure hull's inside (painted, seen from within) and its frames
    {
      const prof = [];
      for (let x = -28; x <= 28.001; x += 0.5) prof.push(new THREE.Vector2(Math.max(0.05, pressureR(x) - 0.03), x));
      const g = new THREE.LatheGeometry(prof, 40);
      g.rotateZ(-Math.PI / 2);
      g.translate(0, A, 0);
      const m = new THREE.Mesh(g, M.paintIn);
      m.name = 'submarine:shell';
      m.receiveShadow = true;
      this.insideGroup.add(m);
      for (let x = -27.2; x <= 27.2; x += 0.62) {
        const r = pressureR(x) - 0.08;
        if (r > 0.5) C.ring('paint', [x, A, 0], [1, 0, 0], r, 0.05, 40);
      }
      // the domes' end plates
      for (const s of [1, -1]) C.disc('paint', [s * 27.6, A, 0], [1, 0, 0], pressureR(27.4), 0.06, 32);
      // the conning tower's inside and its top
      const ct = SUB.ct;
      const cg = new THREE.CylinderGeometry(ct.r - 0.02, ct.r - 0.02, ct.y1 - ct.y0, 28, 1, true);
      cg.translate(ct.x, (ct.y0 + ct.y1) / 2, 0);
      const cm = new THREE.Mesh(cg, M.paintIn);
      cm.name = 'submarine:tower';
      this.insideGroup.add(cm);
      for (let y = SUB.tower + 0.6; y < ct.y1; y += 0.7) C.ring('paint', [ct.x, y, 0], [0, 1, 0], ct.r - 0.07, 0.04, 28);
    }
    // the decks (tread plates), the bulkheads with their oval doors, the ladders' treads and rails
    const boxes = subDeckBoxes(L);
    for (const q of boxes) {
      if (q.kind === 'deck' && q.max[1] < 2) C.box('plate', q.min, q.max);
      else if (q.kind === 'sill') C.box('grey', q.min, q.max);
      else if (q.kind === 'step') C.box('plate', [q.min[0], q.max[1] - 0.05, q.min[2]], [q.max[0], q.max[1], q.max[2]]);
    }
    for (const B of L.bulkheads) {
      const r = pressureR(B.x) - 0.05;
      const sh = new THREE.Shape();
      sh.absarc(0, A, r, 0, Math.PI * 2, false);
      const door = new THREE.Path();
      door.absellipse(0, main + 1.02, 0.42, 0.88, 0, Math.PI * 2, true);
      sh.holes.push(door);
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.1, bevelEnabled: false, curveSegments: 28 });
      g.rotateY(Math.PI / 2);
      g.translate(B.x - 0.05, 0, 0);
      C.add('paint', g);
      C.ring('grey', [B.x, main + 1.02, 0], [1, 0, 0], 0.48, 0.06, 20);
      const ring = C.by.get('grey');
      // (the ring as an oval: stretched up)
      const last = ring[ring.length - 1];
      last.translate(-B.x, -(main + 1.02), 0);
      last.scale(1, 1.85, 0.92);
      last.translate(B.x, main + 1.02, 0);
      // the door itself, swung open against the bulkhead
      C.box('grey', [B.x + 0.06, main + 0.2, 0.46], [B.x + 0.12, main + 1.8, 1.25]);
      C.ring('brass', [B.x + 0.14, main + 1.0, 0.85], [1, 0, 0], 0.12, 0.015, 12);
    }
    for (const Ld of L.ladders) {
      if (Ld.id === 'sail') continue;
      const w = Ld.width / 2;
      for (const s of [1, -1]) {
        const a = [Ld.foot[0], Ld.foot[1], Ld.foot[2] + s * w], b = [Ld.top[0], Ld.top[1] + 0.05, Ld.top[2] + s * w];
        C.rod('steel', a, b, 0.03, 6);
        C.rod('steel', [a[0], a[1] + 0.9, a[2]], [b[0], b[1] + 0.9, b[2]], 0.022, 6);
      }
    }
    // the fittings
    for (const f of L.furniture) this.fitting(C, f);
    // the tubes' breeches forward and aft
    for (const T of L.tubes) {
      const d = T.dir[0];
      C.rod('grey', [T.breech[0] + d * 0.1, T.breech[1], T.breech[2]], [T.breech[0] + d * 2.0, T.breech[1], T.breech[2]], 0.33, 16);
      C.disc('brass', [T.breech[0], T.breech[1], T.breech[2]], [1, 0, 0], 0.31, 0.1, 16);
      C.ring('steel', [T.breech[0] - d * 0.07, T.breech[1], T.breech[2]], [1, 0, 0], 0.2, 0.03, 14);
    }
    // the pipes along the deckhead and the cable runs
    for (const [z, y, key, r] of [[1.25, 0.25, 'pipeR', 0.05], [-1.25, 0.25, 'pipeG', 0.06], [0.7, 0.62, 'grey', 0.04], [-0.75, 0.6, 'steel', 0.035], [1.9, -0.25, 'black', 0.08], [-1.95, -0.25, 'black', 0.08]]) {
      C.rod(key, [-27, A + 2.0 + y, z], [27, A + 2.0 + y, z], r, 8);
    }
    // the lamps (their glass lit: white surfaced, red dived)
    this.lampPts = [];
    for (const Lt of L.lights) {
      const y = Lt.at[1] + (Lt.comp === 'tower' ? 0 : 0.05);
      const p = [Lt.at[0], Math.min(y, A + 2.62), 0.0];
      C.box('grey', [p[0] - 0.14, p[1] + 0.06, -0.14], [p[0] + 0.14, p[1] + 0.12, 0.14]);
      const g = new THREE.SphereGeometry(0.1, 10, 6);
      g.translate(p[0], p[1], 0);
      C.add('lampLit', g);
      this.lampPts.push(p);
    }
    const Mi = { ...M, lampLit: this.lampMat };
    for (const m of C.meshes(Mi, 'submarine:inside', { shadow: false })) this.insideGroup.add(m);
    // the reloads on their racks and in the tubes' way (instanced torpedoes)
    this.racked = new THREE.InstancedMesh(torpedoLookNow() ?? NO_TORPEDO, M.grey, 12);
    this.racked.name = 'submarine:reloads';
    cullDynamic(this.racked);
    this.insideGroup.add(this.racked);
  }

  /** One fitting by its kind (its box: the walk's), modelled. */
  fitting(C, f) {
    const [a, b] = [f.min, f.max];
    const cx = (a[0] + b[0]) / 2, cz = (a[2] + b[2]) / 2;
    const y0 = a[1], y1 = b[1];
    switch (f.kind) {
      case 'rack':
        // the rails and their stanchions (the torpedoes on them: instanced)
        for (const dz of [-0.25, 0.25]) C.rod('grey', [a[0], y0 + 0.35, cz + dz], [b[0], y0 + 0.35, cz + dz], 0.04, 6);
        for (let x = a[0] + 0.3; x < b[0]; x += 1.4) C.box('grey', [x - 0.05, y0, cz - 0.3], [x + 0.05, y0 + 0.35, cz + 0.3]);
        break;
      case 'tubeNest':
        C.box('grey', [b[0] - 0.12, y0, a[2]], [b[0], y1, b[2]]);
        C.rod('brass', [a[0] + 0.3, y0 + 1.6, 1.1], [a[0] + 0.3, y0 + 1.9, 1.1], 0.06, 8);
        C.box('dial', [a[0] + 0.25, y0 + 1.5, -1.12], [a[0] + 0.35, y0 + 1.8, -0.92]);
        break;
      case 'bunks':
        for (let k = 0; k < 3; k++) {
          const y = y0 + 0.35 + k * 0.62;
          C.box('grey', [a[0], y, a[2]], [b[0], y + 0.05, b[2]]);
          C.box('cloth', [a[0] + 0.05, y + 0.05, a[2] + 0.05], [b[0] - 0.05, y + 0.17, b[2] - 0.05]);
        }
        for (let x = a[0]; x <= b[0] + 1e-6; x += (b[0] - a[0]) / 3) C.rod('grey', [x, y0, f.side > 0 ? a[2] : b[2]], [x, y1, f.side > 0 ? a[2] : b[2]], 0.025, 6);
        break;
      case 'table':
        C.box('wood', [a[0], y1 - 0.05, a[2]], [b[0], y1, b[2]]);
        C.rod('grey', [cx, y0, cz], [cx, y1 - 0.05, cz], 0.05, 8);
        for (const s of [1, -1]) C.box('wood', [a[0], y0 + 0.42, cz + s * 0.65 - 0.15], [b[0], y0 + 0.47, cz + s * 0.65 + 0.15]);
        break;
      case 'sound':
      case 'radio':
      case 'tdc':
        C.box('machine', a, [b[0], y1 - 0.35, b[2]]);
        C.box('wood', [a[0], y0 + 0.75, a[2]], [b[0], y0 + 0.8, b[2] + 0.25 * Math.sign(-cz || 1)]);
        for (let x = a[0] + 0.25; x < b[0] - 0.1; x += 0.35)
          for (const y of [y0 + 1.05, y0 + 1.35]) C.disc('dial', [x, y, cz > 0 ? a[2] - 0.01 : b[2] + 0.01], [0, 0, 1], 0.08, 0.02, 12);
        if (f.kind === 'sound') C.ring('brass', [cx, y0 + 1.0, cz > 0 ? a[2] - 0.05 : b[2] + 0.05], [0, 0, 1], 0.2, 0.025, 16);
        break;
      case 'planes':
        // the planesmen's station: two wheels, the depth gauges, the bubble inclinometer
        C.box('machine', [a[0], y0, b[2] - 0.45], [b[0], y1, b[2]]);
        for (const x of [a[0] + 0.8, b[0] - 0.8]) {
          C.ring('brass', [x, y0 + 1.15, b[2] - 0.75], [0, 0, 1], 0.38, 0.035, 22);
          C.rod('brass', [x, y0 + 1.15, b[2] - 0.75], [x, y0 + 1.15, b[2] - 0.45], 0.04, 8);
          for (let k = 0; k < 4; k++) {
            const t = (k / 4) * Math.PI * 2;
            C.rod('brass', [x, y0 + 1.15, b[2] - 0.75], [x + Math.cos(t) * 0.38, y0 + 1.15 + Math.sin(t) * 0.38, b[2] - 0.75], 0.015, 5);
          }
        }
        for (let k = 0; k < 3; k++) C.disc('dial', [a[0] + 0.7 + k * 0.8, y0 + 1.7, b[2] - 0.47], [0, 0, 1], 0.17, 0.02, 18);
        C.box('green', [cx - 0.3, y0 + 1.42, b[2] - 0.47], [cx + 0.3, y0 + 1.5, b[2] - 0.46]);
        break;
      case 'helm':
        C.box('machine', [a[0], y0, a[2]], [b[0], y0 + 1.0, b[2]]);
        C.ring('brass', [a[0] - 0.05, y0 + 1.1, cz], [1, 0, 0], 0.36, 0.035, 22);
        for (let k = 0; k < 6; k++) {
          const t = (k / 6) * Math.PI * 2;
          C.rod('brass', [a[0] - 0.05, y0 + 1.1, cz], [a[0] - 0.05, y0 + 1.1 + Math.sin(t) * 0.42, cz + Math.cos(t) * 0.42], 0.016, 5);
        }
        C.disc('dial', [cx, y1 + 0.02, cz], [0, 1, 0], 0.16, 0.02, 16);
        break;
      case 'manifold':
        // the ballast manifold: rows of valve wheels; the hull openings' board, its lights
        C.box('grey', [a[0], y0, a[2]], [b[0], y1, a[2] + 0.2]);
        for (let x = a[0] + 0.3; x < b[0] - 0.2; x += 0.42) for (const y of [y0 + 0.7, y0 + 1.15]) C.ring('pipeR', [x, y, a[2] + 0.42], [0, 0, 1], 0.13, 0.022, 12);
        for (let x = a[0] + 0.3; x < b[0] - 0.2; x += 0.42) C.rod('steel', [x, y0 + 0.4, a[2] + 0.2], [x, y0 + 1.5, a[2] + 0.2], 0.05, 8);
        for (let k = 0; k < 12; k++) C.box(k % 4 === 0 ? 'red' : 'green', [a[0] + 0.25 + k * 0.22, y0 + 1.62, a[2] + 0.21], [a[0] + 0.33 + k * 0.22, y0 + 1.7, a[2] + 0.23]);
        break;
      case 'chart':
        C.box('wood', [a[0], y1 - 0.06, a[2]], [b[0], y1, b[2]]);
        C.box('grey', [a[0] + 0.1, y0, a[2] + 0.1], [b[0] - 0.1, y1 - 0.06, b[2] - 0.1]);
        C.box('dial', [a[0] + 0.3, y1, a[2] + 0.2], [b[0] - 0.4, y1 + 0.005, b[2] - 0.25]);
        break;
      case 'periscope':
        C.rod('steel', [cx, y0, cz], [cx, A_TOP(), cz], 0.12, 14);
        C.box('dark', [cx - 0.22, y0 + 1.45, cz - 0.16], [cx + 0.18, y0 + 1.75, cz + 0.16]);
        for (const s of [1, -1]) C.rod('dark', [cx - 0.05, y0 + 1.55, cz + s * 0.16], [cx - 0.05, y0 + 1.55, cz + s * 0.45], 0.03, 6);
        C.ring('steel', [cx, y0 + 0.02, cz], [0, 1, 0], 0.32, 0.04, 16);
        break;
      case 'galley':
        C.box('steel', a, b);
        for (const dx of [0.25, 0.7]) C.disc('black', [a[0] + dx, y1 + 0.01, cz], [0, 1, 0], 0.16, 0.02, 12);
        break;
      case 'diesel': {
        // a diesel: its block, the row of cylinder heads, the exhaust manifold, the fuel lines
        C.box('machine', [a[0], y0, a[2]], [b[0], y0 + 1.1, b[2]]);
        const zc = cz;
        for (let x = a[0] + 0.6; x < b[0] - 0.4; x += 1.05) {
          C.box('machine', [x - 0.35, y0 + 1.1, zc - 0.42], [x + 0.35, y0 + 1.55, zc + 0.42]);
          C.rod('steel', [x, y0 + 1.55, zc], [x, y0 + 1.75, zc], 0.12, 10);
          C.rod('brass', [x, y0 + 1.3, zc - 0.45 * f.side], [x, y0 + 1.3, zc - 0.62 * f.side], 0.04, 6);
        }
        C.rod('black', [a[0] + 0.2, y0 + 1.6, zc + 0.6 * f.side], [b[0] - 0.2, y0 + 1.6, zc + 0.6 * f.side], 0.13, 10);
        break;
      }
      case 'motor':
        C.rod('machine', [a[0], y0 + 0.6, cz], [b[0], y0 + 0.6, cz], 0.6, 20);
        C.box('grey', [a[0], y0, cz - 0.5], [b[0], y0 + 0.2, cz + 0.5]);
        break;
      case 'tubeAft':
        C.box('grey', [a[0], y0, a[2]], [a[0] + 0.12, y1, b[2]]);
        break;
      case 'battery':
        C.box('black', a, b);
        for (let x = a[0] + 0.2; x < b[0]; x += 0.4) C.box('grey', [x - 0.03, y1, a[2] + 0.1], [x + 0.03, y1 + 0.03, b[2] - 0.1]);
        break;
      case 'pumps':
        C.box('machine', a, [b[0], y0 + 0.8, b[2]]);
        C.rod('machine', [cx, y0 + 0.8, cz], [cx, y1, cz], 0.3, 14);
        C.rod('pipeG', [a[0], y0 + 0.5, b[2] - 0.2], [a[0], y0 + 2.3, b[2] - 0.2], 0.07, 8);
        break;
      case 'gun':
        break;
      default:
        C.box('grey', a, b);
    }
  }

  /** Each frame: her pose, what moves, her inside near the camera, her crew. */
  update(dt, cam, time) {
    if (!this.partsFitted) this.fitParts();
    const S = this.S;
    const sub = S.sub;
    const pose = sub.pose();
    const R = pose.R;
    M4.set(R[0], R[1], R[2], 0, R[3], R[4], R[5], 0, R[6], R[7], R[8], 0, 0, 0, 0, 1);
    this.group.quaternion.setFromRotationMatrix(M4);
    this.group.position.set(pose.p[0], pose.p[1], pose.p[2]);
    const d = cam ? cam.distanceTo(this.group.position) : 0;
    this.group.visible = d < SUB_LOD.far;
    if (!this.group.visible) return;
    const c = sub.ctl;
    for (const p of this.bowPlanes) p.rotation.z = c.bow;
    for (const p of this.sternPlanes) p.rotation.z = -c.stern;
    this.rudder.rotation.y = c.rudder;
    for (const [k, p] of this.props.entries()) p.rotation.x = sub.shaft * (k ? -1 : 1);
    for (const [k, piv] of Object.entries(this.hatches)) piv.rotation.z = (sub.hatch[k] ?? 0) * 1.75;
    for (const tb of sub.tubes) {
      const piv = this.doors[tb.id];
      if (piv) piv.rotation.y = tb.door * 1.3 * Math.sign(tb.def.muzzle[2] || 1) * Math.sign(tb.def.dir[0]);
    }
    // the periscopes: up at periscope depth (or when the player looks), down otherwise
    const depth = sub.depth();
    const up = sub.scopeUp ?? (sub.state !== 'surfaced' && depth < 22) ? 1 : 0;
    this.scopeK = (this.scopeK ?? up) + clamp(up - (this.scopeK ?? up), -dt * 0.5, dt * 0.5);
    for (const g of this.scopes) g.position.y = SUB.sail.top + 1.45 + this.scopeK * 4.2 - (1 - this.scopeK) * 0.4;
    // her ensign: surfaced only, stirring in the wind
    this.flag.visible = sub.state === 'surfaced' && !sub.damage.sunk;
    if (this.flag.visible) {
      const pa = this.flag.geometry.attributes.position;
      for (let i = 0; i < pa.count; i++) {
        const x = pa.getX(i) + 0.6;
        pa.setZ(i, Math.sin(time * 6 + x * 5) * 0.08 * x);
      }
      pa.needsUpdate = true;
    }
    // her inside: near the camera
    const near = d < SUB_LOD.interior;
    if (near && !this.insideGroup) {
      this.insideGroup = new THREE.Group();
      this.insideGroup.name = 'submarine:inside';
      this.group.add(this.insideGroup);
      this.buildInside();
    }
    if (this.insideGroup) this.insideGroup.visible = near;
    if (near) {
      const dived = sub.state !== 'surfaced';
      this.red = dived;
      this.lampMat.color.set(sub.damage.flood > 30 ? (Math.sin(time * 9) > 0 ? 0xff2010 : 0x300000) : dived ? 0xff3a24 : 0xfff0cc);
      // the reloads: on the racks as many as are left; one on its way to a tube being reloaded
      const I = this.racked;
      let n = 0;
      const put = (p, s = 1) => {
        M4.compose(_v.set(p[0], p[1], p[2]), _q.identity(), new THREE.Vector3(s, 1, 1));
        I.setMatrixAt(n++, M4);
      };
      for (const rk of this.L.racks) {
        const left = sub.racks[rk.id] ?? 0;
        for (let k = 0; k < Math.min(left, rk.slots.length); k++) put(rk.slots[k]);
      }
      for (const tb of sub.tubes) {
        if (!tb.reload) continue;
        const rk = this.L.racks.find((r) => r.id === tb.def.rack);
        const from = rk.slots[Math.min(rk.slots.length - 1, tb.reload.slot ?? 0)];
        const k = clamp(tb.reload.t / tb.reload.T, 0, 1);
        const s = Math.sign(tb.def.dir[0]);
        const to = [tb.def.breech[0] - s * 3.4, tb.def.breech[1], tb.def.breech[2]];
        // (lifted off the rack, swung over to the tube's line, run in)
        const k1 = clamp(k / 0.4, 0, 1), k2 = clamp((k - 0.4) / 0.6, 0, 1);
        const p = [from[0] + (to[0] - from[0]) * k1 + s * 3.6 * k2, from[1] + (to[1] - from[1]) * k1 + Math.sin(k1 * Math.PI) * 0.4, from[2] + (to[2] - from[2]) * k1];
        put(p);
      }
      I.count = n;
      I.instanceMatrix.needsUpdate = true;
    }
    // her crew
    if (d < SUB_LOD.crew && S.crew) this.drawCrew(time, d);
    else this.crew.mesh.visible = false;
  }

  drawCrew(time, d) {
    const S = this.S;
    const F = this.crew;
    F.mesh.visible = true;
    F.begin();
    const inside = d < SUB_LOD.interior;
    for (const m of S.crew.men) {
      // (below: drawn only near; topside always)
      if (m.where === 'below' && !m.path && !inside) continue;
      const look = m.role === 'periscope' ? this.officer : this.looks[m.id % this.looks.length];
      const moving = !!m.path;
      F.add(m.p[0], m.p[1], m.p[2], m.yaw + Math.PI / 2, look, { speed: moving && !m.climbing ? 1.3 : 0, pose: m.climbing ? 'climb' : undefined, seed: m.id });
    }
    F.end(time);
    people.count('submarine', LEVEL.CROWD, F.n); // (counted with everyone's people: render/people.js)
  }

  /** Her parts from her file, once it is in (subParts): true when fitted now. */
  fitParts() {
    const F = subPartsNow();
    if (this.partsFitted || !F) return false;
    this.partsFitted = true;
    for (const [m, from] of this._fits) {
      m.geometry.dispose();
      m.geometry = from(F);
    }
    unwaiting(this.group);
    return true;
  }

  dispose() {
    this.group.traverse((o) => {
      // (the torpedoes' geometry and her parts' are their files', shared: kept)
      if (o.geometry && o.geometry !== TORP && !o.geometry.userData.shared) o.geometry.dispose();
    });
    this.group.removeFromParent();
  }
}
const S_x1 = () => SUB.sail.x1;
/** The jumping wires (her frame): bow to the sail, the sail to the stern ([[a, b], ...]). */
export const JUMPING_WIRES = () => [
  [[31.8, casingY(31) + 0.6, 0], [S_x1() - 0.2, SUB.sail.top + 0.4, 0]],
  [[SUB.sail.x0 + 0.4, SUB.bridge + 1.4, 0], [-30.5, SUB.deck + 0.6, 0]],
];
const A_TOP = () => SUB.AXIS + SUB.RP - 0.05;

// ------------------------------------------------------------------ the world's: torpedoes, bubbles, blasts, the camera

const BUBBLE_VS = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
varying float vA;
uniform float uScale;
void main() {
  vA = aAlpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uScale / max(0.1, -mv.z), 1.0, 96.0);
}`;
const BUBBLE_FS = /* glsl */ `
varying float vA;
uniform vec3 uColor;
uniform float uRing;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r = dot(c, c);
  if (r > 1.0) discard;
  // a bubble: a bright rim, a clear middle, a highlight; spray: a soft blob
  float rim = mix(1.0 - r, smoothstep(0.45, 1.0, r) + 0.6 * smoothstep(0.12, 0.0, dot(c - vec2(-0.35, -0.35), c - vec2(-0.35, -0.35))), uRing);
  gl_FragColor = vec4(uColor, vA * rim);
}`;

class Particles {
  constructor(max, color, ring) {
    this.max = max;
    this.n = 0;
    this.p = new Float32Array(max * 3);
    this.v = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.age = new Float32Array(max);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.kind = new Uint8Array(max);
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage);
    this.sz = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.al = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    g.setAttribute('aSize', this.sz);
    g.setAttribute('aAlpha', this.al);
    g.setDrawRange(0, 0);
    this.uniforms = { uScale: { value: 800 }, uColor: { value: new THREE.Color(color) }, uRing: { value: ring } };
    this.mat = new THREE.ShaderMaterial({ vertexShader: BUBBLE_VS, fragmentShader: BUBBLE_FS, uniforms: this.uniforms, transparent: true, depthWrite: false });
    this.points = new THREE.Points(g, this.mat);
    cullDynamic(this.points, { pad: 2 }); // (the bubbles alive)
    this.points.renderOrder = 3;
  }
  emit(p, v, life, size, kind = 0) {
    let k = this.n;
    if (k >= this.max) {
      // (full: the oldest goes)
      let best = 0, ba = -1;
      for (let i = 0; i < this.max; i += 7) if (this.age[i] / this.life[i] > ba) (ba = this.age[i] / this.life[i]), (best = i);
      k = best;
    } else this.n++;
    this.p.set(p, k * 3);
    this.v.set(v, k * 3);
    this.life[k] = life;
    this.age[k] = 0;
    this.size[k] = size;
    this.kind[k] = kind;
    this.alpha[k] = 0;
  }
  /** kind 0: a bubble (rises, wobbles, grows; gone at the surface); 1: spray (falls, slows; gone in the sea). */
  step(dt, level) {
    let i = 0;
    while (i < this.n) {
      this.age[i] += dt;
      const k3 = i * 3;
      const bubble = this.kind[i] === 0;
      if (bubble) {
        const rise = 0.25 + this.size[i] * 1.6;
        this.v[k3 + 1] += (rise - this.v[k3 + 1]) * Math.min(1, dt * 2);
        this.v[k3] *= 1 - dt * 1.5;
        this.v[k3 + 2] *= 1 - dt * 1.5;
        this.p[k3] += (this.v[k3] + Math.sin(this.age[i] * 7 + i) * 0.08) * dt;
        this.p[k3 + 1] += this.v[k3 + 1] * dt;
        this.p[k3 + 2] += (this.v[k3 + 2] + Math.cos(this.age[i] * 6 + i) * 0.08) * dt;
        this.size[i] *= 1 + dt * 0.02;
      } else {
        this.v[k3 + 1] -= 9.81 * dt;
        const dr = 1 - dt * 0.35;
        this.v[k3] *= dr;
        this.v[k3 + 2] *= dr;
        this.p[k3] += this.v[k3] * dt;
        this.p[k3 + 1] += this.v[k3 + 1] * dt;
        this.p[k3 + 2] += this.v[k3 + 2] * dt;
        this.size[i] *= 1 + dt * 0.25;
      }
      const a = this.age[i] / this.life[i];
      const gone = a >= 1 || (bubble ? this.p[k3 + 1] > level - 0.05 : this.p[k3 + 1] < level - 0.5 && this.v[k3 + 1] < 0);
      if (gone) {
        const j = --this.n;
        if (i !== j) {
          this.p.copyWithin(k3, j * 3, j * 3 + 3);
          this.v.copyWithin(k3, j * 3, j * 3 + 3);
          this.life[i] = this.life[j];
          this.age[i] = this.age[j];
          this.size[i] = this.size[j];
          this.kind[i] = this.kind[j];
          this.alpha[i] = this.alpha[j];
        }
        continue;
      }
      this.alpha[i] = (bubble ? 0.75 : 0.85) * Math.min(1, this.age[i] * 6) * (1 - a * a);
      i++;
    }
    this.points.geometry.setDrawRange(0, this.n);
    this.pos.needsUpdate = this.sz.needsUpdate = this.al.needsUpdate = true;
  }
}

// a torpedo's track on the sea: its exhaust's bubbles coming up behind it, a lane of white water
// (each corner of a patch on the waves where it is, not the patch flat at its middle's height: a
// crest running through a patch of several metres cut it off)
const TRACK_VS = /* glsl */ `
attribute float aFade;
varying vec2 vUv;
varying float vF;
uniform float uOnWaves;
${OCEAN_RISE_GLSL}
void main() {
  vUv = uv;
  vF = aFade;
  vec4 p = instanceMatrix * vec4(position, 1.0);
  if (uOnWaves > 0.5) p.y = uLevel + oceanRise(p.xz) + 0.08;
  gl_Position = projectionMatrix * modelViewMatrix * p;
}`;
const TRACK_FS = /* glsl */ `
varying vec2 vUv;
varying float vF;
float th(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float tn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(th(i), th(i + vec2(1, 0)), u.x), mix(th(i + vec2(0, 1)), th(i + vec2(1, 1)), u.x), u.y);
}
void main() {
  vec2 c = vUv * 2.0 - 1.0;
  float r = length(c);
  if (r > 1.0) discard;
  // lacy: the bubbles bursting, thick in the middle and thinning out at its edge
  float lace = 0.45 + 0.55 * tn(vUv * 9.0 + vF * 3.0);
  float a = smoothstep(1.0, 0.25, r) * lace * vF;
  gl_FragColor = vec4(vec3(0.9, 0.95, 0.96), a);
}`;

/**
 * The torpedoes' tracks on the sea (SubmarineFx.track): a patch of white water each, where a
 * trail point's bubbles come up (only a torpedo shallow enough to show one), growing and fading
 * over TRACK.life seconds; flat on the sea and riding its waves.
 */
// (gap: the most between two patches of one torpedo's track, m; fillMax: a longer jump is not filled)
export const TRACK = { max: 1800, life: 26, rise: 1.5, deep: 12, size: 1.6, grow: 0.09, gap: 1.2, fillMax: 40 };

class Track {
  constructor() {
    const g = new THREE.PlaneGeometry(1, 1, 6, 6).rotateX(-Math.PI / 2);
    this.fade = new THREE.InstancedBufferAttribute(new Float32Array(TRACK.max), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aFade', this.fade);
    // (the ocean's waves: its uniforms, Track.setOcean)
    this.uniforms = { uOnWaves: { value: 0 }, uWaves: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uSteep: { value: 0 }, uTime: { value: 0 }, uLevel: { value: 0 } };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: TRACK_VS, fragmentShader: TRACK_FS, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mat.name = 'submarine:torpedo track';
    this.mesh = new THREE.InstancedMesh(g, this.mat, TRACK.max);
    this.mesh.name = 'submarine:torpedo track';
    this.mesh.count = 0;
    cullDynamic(this.mesh, { pad: 14 }); // (laid on the sea: lifted by the waves in the shader)
    this.mesh.renderOrder = 2;
    // each: x, z, its turn, its age, its size
    this.items = [];
  }
  /** The ocean the patches lie on (render/ocean.js: its waves' uniforms shared), or null: flat at the height waveAt gives. */
  setOcean(ocean) {
    const U = this.uniforms, O = ocean?.uniforms;
    if (O?.uWaves && O.uWaves.value.length === U.uWaves.value.length) {
      U.uWaves = O.uWaves;
      U.uSteep = O.uSteep;
      U.uTime = O.uTime;
      U.uLevel = O.uLevel;
      this.mat.uniforms = U;
    }
    U.uOnWaves.value = O?.uWaves ? 1 : 0;
  }
  /** A patch where a trail point's bubbles break the surface (depth: the torpedo's, m). */
  add(p, depth) {
    if (depth > TRACK.deep) return;
    if (this.items.length >= TRACK.max) this.items.shift();
    // (deeper: its bubbles come up later, spread wider, fainter)
    const k = depth / TRACK.deep;
    this.items.push({ x: p[0] + (Math.random() - 0.5) * 0.6, z: p[2] + (Math.random() - 0.5) * 0.6, a: Math.random() * Math.PI * 2, age: -TRACK.rise * k, size: TRACK.size * (1 + k) * (0.8 + 0.4 * Math.random()), s: 1 - 0.55 * k });
  }
  step(dt, level, waveAt) {
    const L = this.items;
    let j = 0;
    for (const it of L) {
      it.age += dt;
      if (it.age < TRACK.life) L[j++] = it;
    }
    L.length = j;
    const M = this.mesh;
    let n = 0;
    for (const it of L) {
      if (it.age < 0) continue;
      const y = level + (waveAt ? waveAt(it.x, it.z) : 0) + 0.06;
      const s = it.size * (1 + it.age * TRACK.grow);
      _q.setFromAxisAngle(_up, it.a);
      M4.compose(_v.set(it.x, y, it.z), _q, _sc.set(s * 1.4, 1, s));
      M.setMatrixAt(n, M4);
      const t = it.age / TRACK.life;
      this.fade.array[n] = it.s * Math.min(1, it.age / 1.2) * (1 - t) * (1 - t);
      n++;
    }
    M.count = n;
    M.instanceMatrix.needsUpdate = true;
    this.fade.needsUpdate = true;
  }
}
const _up = new THREE.Vector3(0, 1, 0);
const _sc = new THREE.Vector3();

export class SubmarineFx {
  constructor(parent) {
    this.parent = parent;
    this.group = new THREE.Group();
    this.group.name = 'submarines';
    parent.add(this.group);
    this.drawings = new Map();
    this.items = this.drawings;
    this.torps = new THREE.InstancedMesh(torpedoLookNow() ?? NO_TORPEDO, mats().grey, 32);
    this.torps.name = 'submarine:torpedoes';
    this.torps.count = 0;
    cullDynamic(this.torps, { pad: 0.5 });
    this.group.add(this.torps);
    this.bubbles = new Particles(5000, 0xdff4ff, 1);
    this.bubbles.points.name = 'submarine:bubbles';
    this.group.add(this.bubbles.points);
    this.spray = new Particles(3000, 0xf4f8fa, 0);
    this.spray.points.name = 'submarine:spray';
    this.group.add(this.spray.points);
    this.track = new Track();
    this.group.add(this.track.mesh);
    // (what is drawn now and then compiled with the scene: drawn once, empty, the first frame: fileWait.js)
    for (const o of [this.torps, this.bubbles.points, this.spray.points, this.track.mesh]) drawnFirstFrame(o);
    // (the lights: only once a scene has a submarine; a light more in a scene recompiles every material)
    this.flash = null;
    this.domes = [];
    this.lights = [];
    this.seenFx = 0;
    this.trailSeen = 0;
    this.active = false;
    this.under = null;
  }

  /** The torpedo's file in (the scene's readiness waits on it, main.js figuresStatus): true when none are about. */
  filesReady(world) {
    // (her sim is made from her prop at the first step, sub/subWorld.js stepSubs, and her drawing at the next frame: the
    // scene not ready before, or it said ready with nothing of hers drawn and all she is made of compiled after)
    if ((world?.props ?? []).some((pr) => pr.type === 'submarine' && !pr.sub)) return false;
    if ((world?.subs ?? []).some((S) => !this.drawings.has(S))) return false;
    if (!world?.subs?.length && !world?.torpedoes?.length) return true;
    if (!(torpedoLookNow() || TORP_FAILED)) return false;
    return !world?.subs?.length || !!subPartsNow() || PARTS_FAILED;
  }

  update(world, time, dt, camera, o = {}) {
    // (the torpedoes drawn from their file once it is in)
    const T = torpedoLookNow();
    if (T && this.torps.geometry !== T) this.torps.geometry = T;
    if (T) for (const D of this.drawings.values()) if (D.racked && D.racked.geometry !== T) D.racked.geometry = T;
    const w = world;
    const subs = w?.subs ?? [];
    this.active = subs.length > 0 || (w?.torpedoes?.length ?? 0) > 0;
    if (this.active && !this.flash) {
      this.flash = new RigPointLight(0xffd8a0, 0, 260, 1.6);
      this.group.add(this.flash);
      for (let k = 0; k < 3; k++) {
        const L = new RigPointLight(0xfff0d0, 0, 9, 1.8);
        L.name = 'submarine:lamp';
        this.lights.push(L);
        this.group.add(L);
      }
    }
    if (!this.torps.material) this.torps.material = mats().grey;
    // one drawing a submarine
    for (const S of subs)
      if (!this.drawings.has(S)) {
        const D = new SubmarineDrawing(S);
        this.drawings.set(S, D);
        this.group.add(D.group);
      }
    for (const [S, D] of this.drawings)
      if (!subs.includes(S)) {
        D.dispose();
        this.drawings.delete(S);
      }
    const cam = camera?.position;
    for (const D of this.drawings.values()) D.update(dt, cam, time);
    const level = w?.sea?.level ?? 0;
    this.torpedoes(w, dt);
    this.emitters(w, dt, level);
    this.events(w, time, level);
    this.trails(w);
    const sc = o.scale ?? 800;
    this.bubbles.uniforms.uScale.value = sc * 0.5;
    this.spray.uniforms.uScale.value = sc * 0.5;
    this.bubbles.step(dt, level);
    this.spray.step(dt, level);
    if (o.ocean !== this.trackOcean) this.track.setOcean((this.trackOcean = o.ocean ?? null));
    this.track.step(dt, level, w?.waveAt ?? null);
    for (const D of this.domes) {
      D.t += dt;
      const k = D.t / D.life;
      D.mesh.scale.set(D.r * (0.4 + k * 1.6), D.h * Math.sin(Math.min(1, k * 2.2) * Math.PI * 0.5) * (1 - k * k), D.r * (0.4 + k * 1.6));
      D.mesh.material.opacity = 0.85 * (1 - k);
      if (k >= 1) D.mesh.removeFromParent();
    }
    this.domes = this.domes.filter((D) => D.t < D.life);
    if (this.flash) this.flash.intensity = Math.max(0, this.flash.intensity - dt * 4e5);
    if (camera) this.cameraWater(w, camera, o, level, time);
  }

  /** The torpedoes running: instanced, along their way. */
  torpedoes(w, dt) {
    const I = this.torps;
    let n = 0;
    for (const T of w?.torpedoes ?? []) {
      if (T.state !== 'run' || n >= I.count + 32) continue;
      _q.setFromEuler(new THREE.Euler(0, T.yaw, T.pitch, 'YXZ'));
      M4.compose(_v.set(T.p[0], T.p[1], T.p[2]), _q, new THREE.Vector3(1, 1, 1));
      I.setMatrixAt(n++, M4);
      if (n >= 32) break;
    }
    I.count = n;
    I.instanceMatrix.needsUpdate = true;
  }

  /** The bubbles off the submarines: the screws' wash, the tanks blown and vented, a leak, the launch. */
  emitters(w, dt, level) {
    const B = this.bubbles;
    for (const S of w?.subs ?? []) {
      const sub = S.sub;
      if (sub.damage.sunk && !(sub.damage.flood < 1300)) continue;
      const rnd = Math.random;
      // the screws' wash (under the sea)
      const th = Math.abs(sub.ctl.throttle);
      if (th > 0.12 && !sub.damage.sunk) {
        const nE = Math.min(6, Math.floor(th * 40 * dt + rnd()));
        for (const P of SUB.props) {
          for (let k = 0; k < nE; k++) {
            const p = sub.toWorld([P.x - 0.6 - rnd() * 0.6, P.y + (rnd() - 0.5) * P.r * 1.5, P.z + (rnd() - 0.5) * P.r * 1.5]);
            if (p[1] > level - 0.3) continue;
            const s = Math.sign(sub.ctl.throttle);
            const v = sub.toWorld([P.x - 6 * s, P.y, P.z]);
            const o = sub.toWorld([P.x, P.y, P.z]);
            B.emit(p, [(v[0] - o[0]) * 0.6 + sub.body.vx * 0.3, 0, (v[2] - o[2]) * 0.6 + sub.body.vz * 0.3], 3 + rnd() * 4, 0.03 + rnd() * 0.05);
          }
        }
      }
      // blowing: the air out of the tanks' flood ports when they are nearly empty, the boil of it
      const V = sub.valves;
      if ((V.blow > 0 || V.lp || V.negBlow) && sub.depth() > SUB.draught + 0.3) {
        const nB = Math.floor((V.blow > 1 ? 40 : 18) * dt + rnd());
        for (let k = 0; k < nB; k++) {
          const x = (rnd() - 0.5) * 50;
          const p = sub.toWorld([x, -4.5, (rnd() < 0.5 ? 1 : -1) * 1.4]);
          if (p[1] < level - 0.3) B.emit(p, [(rnd() - 0.5) * 0.6, 0.5, (rnd() - 0.5) * 0.6], 20, 0.12 + rnd() * 0.2);
        }
      }
      // venting under the sea: the air out of the vents on top as she floods
      if (V.vents && sub.mbtShare() < 0.99) {
        const nB = Math.floor(30 * dt + rnd());
        for (let k = 0; k < nB; k++) {
          const p = sub.toWorld([(rnd() - 0.5) * 54, 0.8, (rnd() - 0.5) * 1.4]);
          if (p[1] < level - 0.2) B.emit(p, [0, 0.8, 0], 8, 0.1 + rnd() * 0.15);
        }
      }
      // a leak: her air escaping where the sea comes in
      for (const Lk of sub.damage.leaks) {
        if (sub.damage.flood > 1300) break;
        const nB = Math.floor(Math.min(30, 20 * Lk.A) * dt + rnd());
        for (let k = 0; k < nB; k++) {
          const p = sub.toWorld([Lk.q[0] + (rnd() - 0.5), Lk.q[1] + 2.5, Lk.q[2] + (rnd() - 0.5)]);
          if (p[1] < level - 0.3) B.emit(p, [(rnd() - 0.5) * 0.4, 0.6, (rnd() - 0.5) * 0.4], 25, 0.06 + rnd() * 0.18);
        }
      }
    }
  }

  /** The torpedoes' trails (their exhaust's bubbles: w.subTrail). */
  trails(w) {
    const L = w?.subTrail;
    if (!L?.length) return;
    // (new since the last frame: by time)
    const t0 = this.trailSeen;
    let last = t0;
    for (const e of L) {
      if (e.t <= t0) continue;
      last = Math.max(last, e.t);
      for (let k = 0; k < 5; k++) this.bubbles.emit([e.p[0] + (Math.random() - 0.5) * 0.5, e.p[1] + (Math.random() - 0.5) * 0.3, e.p[2] + (Math.random() - 0.5) * 0.5], [(Math.random() - 0.5) * 0.3, 0.3, (Math.random() - 0.5) * 0.3], 24, 0.06 + Math.random() * 0.09);
      // (and its track on the sea: the bubbles breaking the surface behind it; a lane, not a
      // row of spots: the gap from the same torpedo's last point filled, TRACK.gap apart)
      const lv = w.sea?.level ?? 0;
      const prev = e.id != null ? (this.trackLast ??= new Map()).get(e.id) : null;
      if (prev) {
        const d = Math.hypot(e.p[0] - prev[0], e.p[2] - prev[2]);
        const n = d < TRACK.fillMax ? Math.floor(d / TRACK.gap) : 0;
        for (let j = 1; j <= n; j++) {
          const f = j / (n + 1);
          const q = [prev[0] + (e.p[0] - prev[0]) * f, prev[1] + (e.p[1] - prev[1]) * f, prev[2] + (e.p[2] - prev[2]) * f];
          this.track.add(q, lv - q[1]);
        }
      }
      if (e.id != null) this.trackLast.set(e.id, e.p);
      this.track.add(e.p, lv - e.p[1]);
    }
    this.trailSeen = last;
  }

  /** The launches' bursts and the explosions (w.subFx). */
  events(w, time, level) {
    const L = w?.subFx;
    if (!L?.length) return;
    const t0 = this.seenFx;
    let last = t0;
    for (const e of L) {
      if (e.t <= t0) continue;
      last = Math.max(last, e.t);
      if (e.kind === 'launch') {
        for (let k = 0; k < 70; k++) this.bubbles.emit([e.p[0] + e.dir[0] * k * 0.06 + (Math.random() - 0.5) * 0.8, e.p[1] + (Math.random() - 0.5) * 0.8, e.p[2] + e.dir[2] * k * 0.06 + (Math.random() - 0.5) * 0.8], [e.dir[0] * 3 * Math.random(), 0.6, e.dir[2] * 3 * Math.random()], 14, 0.1 + Math.random() * 0.25);
      } else if (e.kind === 'explosion' || e.kind === 'implosion') this.blast(e, level);
    }
    this.seenFx = last;
  }

  /** A warhead gone off: the flash, the gas bubble's boil, the dome on the sea and the column of water. */
  blast(e, level) {
    const p = e.p;
    const big = e.kind === 'explosion';
    this.flash?.position.set(p[0], Math.min(level + 2, p[1]), p[2]);
    if (this.flash) this.flash.intensity = big ? 2.5e5 : 6e4;
    const n = big ? 500 : 160;
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * (big ? 6 : 3);
      this.bubbles.emit([p[0] + Math.cos(a) * r, p[1] + (Math.random() - 0.5) * 4, p[2] + Math.sin(a) * r], [Math.cos(a) * 3, 2 + Math.random() * 3, Math.sin(a) * 3], 30, 0.15 + Math.random() * 0.5);
    }
    const shallow = clamp(1 - (e.depth ?? 0) / 30, 0, 1);
    if (!big || shallow <= 0) return;
    // the dome of white water, the column and its fall
    const mat = new THREE.MeshStandardMaterial({ color: 0xf3f7f8, roughness: 0.9, transparent: true, opacity: 0.85, depthWrite: false });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat);
    dome.position.set(p[0], level, p[2]);
    dome.renderOrder = 2;
    this.group.add(dome);
    this.domes.push({ mesh: dome, t: 0, life: 7, r: 14 * shallow + 4, h: 7 * shallow + 2 });
    const m = Math.round(1400 * shallow);
    for (let k = 0; k < m; k++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() ** 0.5 * 7;
      const up = (18 + Math.random() * 22) * shallow * (1 - (r / 7) * 0.5);
      this.spray.emit([p[0] + Math.cos(a) * r, level + 0.5, p[2] + Math.sin(a) * r], [Math.cos(a) * (1 + r * 0.6), up, Math.sin(a) * (1 + r * 0.6)], 7 + Math.random() * 3, 0.6 + Math.random() * 1.6, 1);
    }
  }

  /**
   * The camera's water: inside a submarine's dry spaces the sea is not drawn (it is the other side
   * of her hull), her lamps lit near it; under the sea (not inside one) the water's murk.
   */
  cameraWater(w, camera, o, level, time) {
    const cp = camera.position;
    const p = [cp.x, cp.y, cp.z];
    let inside = null;
    for (const S of w?.subs ?? []) if (S.sub.dryAt(p)) inside = S;
    if (o.sea) o.sea.visible = !inside;
    // her lamps' light near the camera (three of the nearest), red dived
    const D = inside ? this.drawings.get(inside) : null;
    if (D?.lampPts) {
      const sub = inside.sub;
      const q = sub.toShip(p);
      const near = D.lampPts.map((l) => [l, Math.hypot(l[0] - q[0], l[1] - q[1], l[2] - q[2])]).sort((a, b) => a[1] - b[1]);
      const col = sub.state !== 'surfaced' ? 0xff3a28 : 0xfff0d0;
      for (const [k, L] of this.lights.entries()) {
        const l = near[k]?.[0];
        if (!l) {
          L.intensity = 0;
          continue;
        }
        const wp = sub.toWorld([l[0], l[1] - 0.15, l[2]]);
        L.position.set(wp[0], wp[1], wp[2]);
        L.color.set(col);
        L.intensity = sub.state !== 'surfaced' ? 9 : 7;
      }
    } else for (const L of this.lights) L.intensity = 0;
    // under the sea: the water's murk (not inside a submarine)
    const sc = o.scene;
    const wave = w?.waveAt ? w.waveAt(cp.x, cp.z) : 0;
    const seaUnder = !!(w?.sea && !inside && cp.y < level + wave - 0.05);
    // (or under a lake's, a lagoon's water: voxel water over the camera's column; clear and green-blue,
    // the bed, its weed and its coral seen some metres off, where it was an empty pale void)
    const inl = !seaUnder && w?.colTop && !inside ? waterAt(w, cp.x, cp.z) : null;
    const lake = !!inl && !inl.sea && cp.y < inl.y - 0.03 && cp.y > inl.y - inl.depth - 0.5;
    const under = seaUnder || lake;
    if (sc) {
      if (lake) {
        if (!this.under) this.under = { fog: sc.fog ? { color: sc.fog.color.clone(), density: sc.fog.density } : null, bg: sc.background };
        const col = new THREE.Color().setRGB(0.07, 0.3, 0.3);
        if (!sc.fog || !sc.fog.isFogExp2) sc.fog = new THREE.FogExp2(col, 0.08);
        sc.fog.color.copy(col);
        sc.fog.density = 0.09;
        sc.background = col;
        o.sky?.setUnderwater(col);
      } else if (under) {
        if (!this.under) this.under = { fog: sc.fog ? { color: sc.fog.color.clone(), density: sc.fog.density } : null, bg: sc.background };
        const depth = level - cp.y;
        const k = clamp(depth / 80, 0, 1);
        const col = new THREE.Color().setRGB(0.04 + 0.06 * (1 - k), 0.17 + 0.16 * (1 - k), 0.2 + 0.12 * (1 - k));
        if (!sc.fog || !sc.fog.isFogExp2) sc.fog = new THREE.FogExp2(col, 0.03);
        sc.fog.color.copy(col);
        sc.fog.density = 0.028 + 0.012 * k;
        sc.background = col;
        o.sky?.setUnderwater(col);
      } else if (this.under) {
        o.sky?.setUnderwater(null);
        if (this.under.fog && sc.fog) {
          sc.fog.color.copy(this.under.fog.color);
          sc.fog.density = this.under.fog.density;
        }
        sc.background = this.under.bg;
        this.under = null;
      }
    }
  }
}
