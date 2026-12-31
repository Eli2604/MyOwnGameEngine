import * as THREE from 'three';
import { SEA_WAVES, OCEAN_RISE_GLSL } from './ocean.js';
import { lod } from './lod.js';
import { NATIONS } from '../ai/nations.js';
import { VillageDrawing, villageMaterial, PALETTE } from './villageDrawing.js';
import { Parts, clean, box, beam, rod, lathe, hoop, ring, lump, merge, rng } from './villageKit.js';
import { buildFrigateHull, frigateHullFiles, loadFrigateHull, gridGeo, wetBandGeometry } from './frigateHull.js';
import { waitingForFile, unwaiting } from './fileWait.js';
import { frigateLayout, DECK_Y, halfBreadth } from '../vehicles/ship/frigateLayout.js';
import { pickObject } from './pickThings.js';
import { driveFrigate, hullFollowsBerth } from './frigateSail.js';
import { tatters, flapShreds, tearMaterial } from './frigateDamage.js';
import { driveCrew } from './frigateCrew.js';
import { F_HIDDEN } from '../sim/world.js';
import { MATERIALS } from '../sim/materials.js';
import { RigPointLight } from './lightRig.js';

import { worldLampCtx, entryLightOn } from '../rig/pieceLightWorld.js';
import { patchShader } from './shaderPatch.js';
import { matUnique } from './materials.js';
import { cullDynamic } from './culling.js';
import { velPrevPositions } from './velocity.js';
import { rigOf } from '../rig/rigFiles.js';

/**
 * Her moving parts are her rig file's joints (FEAT-176: public/examples/rigs/frigate.rig.json frigate.joints): the
 * wheel, the capstan, the rudder about its stock, each yard, the boom and the gaff, the guns' elevation. A value set
 * by her simulation goes through its joint (jointValue: × its scale, + its offset, within its limits; a joint of
 * none of them: the value as it is), the wheel and the capstan placed at its pivot, the rudder about its stock's line.
 */
const SHIP_JOINTS = rigOf('frigate').joints ?? {};
export function jointValue(J, v) {
  if (!J || (J.scale == null && J.offset == null && J.min == null && J.max == null)) return v;
  let x = J.scale != null ? v * J.scale : v;
  if (J.offset != null) x += J.offset;
  if (J.min != null && x < J.min) x = J.min;
  if (J.max != null && x > J.max) x = J.max;
  return x;
}

/**
 * The frigate drawn (library/models/frigate.json; its layout src/vehicles/ship/frigateLayout.js), in the ship's frame
 * (x forward, y up from the waterline, z to port) under one group the props renderer places:
 *
 *  - the hull (render/frigateHull.js: its library files, ships/parts/frigate/hull and the seed's hull-<key>) over its
 *    voxels, following them as they char and burn (render/villageDrawing.js; never shown as voxels far off: it keeps
 *    its modelled look);
 *  - the rig: masts, tops, crosstrees, caps, the bowsprit and jib boom (one merged mesh a
 *    material); the yards, gaff and boom (one instanced mesh: each turns and slides on its own);
 *    every line (standing and running rigging, ratlines, footropes, deadeye lanyards, the anchor
 *    cables, the guns' breechings and tackles) as segments of one instanced tube, each line a
 *    range of it; blocks and deadeyes (instanced); the sails, each a grid of cloth (one mesh, a
 *    range of its vertices each, uv in metres); the ensign and the pennant;
 *  - what moves: the guns on their carriages (instanced barrels and carriages), the port lids
 *    (instanced, hinged), the capstan (its drum and head turn, its bars come out), the wheel, the
 *    rudder and tiller, the two bower anchors, the lanterns' glass.
 *
 * For the simulation (sails, rigging, anchors, guns) and the crew, in the ship's frame:
 *   setYard(id, { y, brace })        hoist or lower a yard (y its height), brace it round (rad about y)
 *   setSpar(id, { swing, peak })     the gaff and boom: swung about the mizzen (rad), the gaff's peak up (rad)
 *   setLine(id, points)              a line along a polyline (its segments resampled over it)
 *   linePoints(id)                   its rest polyline
 *   sailGrid(id)                     { nu, nv, rest: Float32Array, start } its grid (row-major, v down from the head)
 *   setSail(id, positions)           its vertices (nu*nv*3), normals made again
 *   setSailSet(id, amount)           1 set (its rest shape), 0 furled on its yard / handed down / brailed
 *   setGun(id, { run, elevation })   run 1 out, 0 in (back by its recoil); elevation (rad, + up)
 *   setLid(id, open)                 a gun deck port's lid: 0 shut, 1 open (hinged at its head)
 *   setCapstan(angle, bars = true)   the drum and head turned (rad, about y); its bars shipped or not
 *   setWheel(angle) setRudder(angle) the wheel (rad) and the rudder with its tiller (rad, + to port)
 *   setAnchor(id, matrix | null)     an anchor's pose (Matrix4 in the ship's frame; null: at its cathead)
 */

// ------------------------------------------------------------------ materials

/** The ship's palette (render/villageDrawing.js PALETTE): the library's materials, textured in the ship's own frame (it may move). */
export const SHIP_PALETTE = {
  shipCopper: ['steel', { scale: 0.45, color: [0.78, 0.46, 0.3], roughness: 0.7, metalness: 0.85, space: 'object' }],
  shipBlack: ['plaster', { scale: 0.5, color: [0.13, 0.125, 0.12], roughness: 0.8, space: 'object', moss: 0 }],
  shipOchre: ['plaster', { scale: 0.5, color: [0.95, 0.68, 0.3], roughness: 0.85, space: 'object', moss: 0 }],
  shipOchreDark: ['plaster', { scale: 0.5, color: [0.7, 0.5, 0.24], roughness: 0.85, space: 'object', moss: 0 }],
  shipRed: ['plaster', { scale: 0.5, color: [0.62, 0.2, 0.13], roughness: 0.85, space: 'object', moss: 0 }],
  shipBlue: ['plaster', { scale: 0.4, color: [0.17, 0.27, 0.48], roughness: 0.75, space: 'object', moss: 0 }],
  shipDeck: ['timberPlanks', { scale: 0.32, color: [1.05, 0.96, 0.84], space: 'object', moss: 0.2 }],
  shipWood: ['timberPlanks', { scale: 0.3, color: [0.92, 0.8, 0.64], space: 'object', moss: 0 }],
  shipOak: ['timberBeam', { scale: 0.45, color: [0.78, 0.64, 0.5], space: 'object', moss: 0 }],
  shipMast: ['timberBeam', { scale: 0.6, color: [0.9, 0.74, 0.54], space: 'object', moss: 0 }],
  shipPaint: ['plaster', { scale: 0.4, color: [1, 1, 1], space: 'object', moss: 0 }],
  shipIron: ['wroughtIron', { scale: 0.4, color: [0.55, 0.55, 0.57], space: 'object', moss: 0 }],
  shipGilt: ['steel', { scale: 0.3, color: [1.0, 0.72, 0.3], roughness: 0.45, metalness: 1, space: 'object' }],
  shipGlass: ['glass', { transparent: true, opacity: 0.42, color: [0.5, 0.58, 0.58], roughness: 0.05, space: 'object' }],
  shipCabinGlass: ['glass', { transparent: true, opacity: 0.42, color: [0.5, 0.58, 0.58], roughness: 0.05, space: 'object', emissive: 0xffb668, emissiveIntensity: 0.15 }],
  shipBrick: ['brick', { scale: 0.3, space: 'object' }],
  shipPitch: ['char', { scale: 0.3, side: THREE.DoubleSide, space: 'object' }],
  shipRope: ['rope', { scale: 0.7, space: 'object' }],
  shipCloth: ['cloth', { scale: 0.5, side: THREE.DoubleSide, space: 'object', uv: true, moss: 0 }],
  shipFlag: ['cloth', { scale: 0.25, side: THREE.DoubleSide, space: 'object', moss: 0, dirt: 0.2 }],
};
Object.assign(PALETTE, SHIP_PALETTE);

/** Screen sizes (px, the ship's radius) where it drops a level: 1 the fine rigging and detail off; 2 the running rigging, blocks and guns off. */
export const FRIGATE_LOD = [[260, 200], [70, 55]];

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

/** Geometries by material key -> one merged mesh each (vertex colours: their tints). */
class Collect {
  constructor() {
    this.by = new Map();
    this.mats = new Map();
  }
  add(key, geo, tintC = [1, 1, 1]) {
    if (!geo) return;
    const g = clean(geo);
    // (what it belongs to: a mast's spars aloft, for a mast gone over the side: FrigateDrawing.setMastLost)
    if (this.tag) g.userData.tag = this.tag;
    const n = g.attributes.position.count;
    const C = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) C.set(tintC, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(C, 3));
    (this.by.get(key) ?? this.by.set(key, []).get(key)).push(g);
  }
  meshes(name, skip = null, extra = null) {
    const out = [];
    for (const [key, all] of this.by) {
      const list = all.filter((g) => !(skip && g.userData.tag && skip(g.userData.tag))).concat(extra?.[key] ?? []);
      if (!list.length) continue;
      let n = 0;
      for (const g of list) n += g.attributes.position.count;
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3);
      let o = 0;
      for (const g of list) {
        P.set(g.attributes.position.array, o * 3);
        N.set(g.attributes.normal.array, o * 3);
        C.set(g.attributes.color.array, o * 3);
        o += g.attributes.position.count;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
      geo.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n), 1));
      geo.computeBoundingSphere();
      // (its material made once and kept: merged again later, a mast lost or a file in, the same one)
      const mat = this.mats.get(key) ?? this.mats.set(key, villageMaterial(key, true)).get(key);
      const m = new THREE.Mesh(geo, mat);
      m.name = `${name}:${key}`;
      m.castShadow = true;
      m.receiveShadow = true;
      out.push(m);
    }
    return out;
  }
}

/** An instanced mesh of one shape (no colours of its own: each instance's). */
function instanced(geo, key, count, name) {
  const g = clean(geo);
  g.setAttribute('aGlow', new THREE.InstancedBufferAttribute(new Float32Array(count), 1));
  const m = new THREE.InstancedMesh(g, villageMaterial(key, false), count);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  cullDynamic(m, { pad: 1 }); // (its instances move: the sphere round them as they stand; a far line is widened to a pixel)
  return m;
}

/**
 * The rigging's tubes never thinner than ~0.75 px on the screen (far off a line is a few
 * hundredths of a pixel: rasterised it flickers in and out, "sparkling"): each tube widened to
 * that in its vertex shader, by its radius and its depth, and faded by how much it was widened (its
 * coverage), so far off the rig reads as a faint web, not as glitter. LINE_MIN_PX: the width kept.
 */
export const LINE_MIN_PX = 0.75;
export function linesNoSparkle(mesh) {
  const m = mesh.material;
  const key = m.customProgramCacheKey();
  const uPx = { value: 800 };
  patchShader(m, 'frigate:151', function (shader) {
    shader.uniforms.uPxPerM = uPx;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
uniform float uPxPerM;
varying float vCover;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
#ifdef USE_INSTANCING
{
  float rr = length(instanceMatrix[0].xyz);
  vec4 axisV = modelViewMatrix * instanceMatrix * vec4(0.0, position.y, 0.0, 1.0);
  float rPx = rr * uPxPerM / max(0.05, -axisV.z);
  float k = max(1.0, ${LINE_MIN_PX.toFixed(2)} / max(rPx, 1e-4));
  transformed.xz *= k;
  vCover = 1.0 / k;
}
#else
vCover = 1.0;
#endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vCover;')
      .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\ndiffuseColor.a *= clamp(pow(vCover, 0.6), 0.0, 1.0);');
  });
  m.customProgramCacheKey = () => `${key}|lines`;
  m.transparent = true;
  m.depthWrite = true;
  // (the pixels a metre makes at a metre: the canvas's height over the lens's)
  const SZ = new THREE.Vector2();
  mesh.onBeforeRender = (renderer, scene, camera) => {
    renderer.getDrawingBufferSize(SZ);
    uPx.value = SZ.y / (2 * Math.tan(((camera.fov ?? 50) * Math.PI) / 360));
  };
  mesh.userData.uPxPerM = uPx;
  return mesh;
}

/** An instanced mesh whose shape carries its own vertex colours (times each instance's). */
function instancedColoured(geo, key, count, name) {
  const g = geo;
  g.setAttribute('aGlow', new THREE.InstancedBufferAttribute(new Float32Array(count), 1));
  const m = new THREE.InstancedMesh(g, villageMaterial(key, true), count);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  cullDynamic(m, { pad: 0.2 });
  return m;
}

/** Colour every vertex of a geometry (for merging shapes of several colours into one). */
function coloured(geo, c) {
  const g = clean(geo);
  const n = g.attributes.position.count;
  const C = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) C.set(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  return g;
}
function mergeColoured(list) {
  let n = 0;
  for (const g of list) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3);
  let o = 0;
  for (const g of list) {
    P.set(g.attributes.position.array, o * 3);
    N.set(g.attributes.normal.array, o * 3);
    C.set(g.attributes.color.array, o * 3);
    o += g.attributes.position.count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
  return geo;
}

const M4 = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const S3 = new THREE.Vector3();
const P3 = new THREE.Vector3();

/** The matrix of a unit piece along +y (0..1) from a to b, radius r. */
function segMatrix(a, b, r, out = new THREE.Matrix4()) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz) || 1e-6;
  Q.setFromUnitVectors(UP, S3.set(dx / len, dy / len, dz / len));
  return out.compose(P3.set(a[0], a[1], a[2]), Q, S3.set(r, len, r));
}

// ------------------------------------------------------------------ the hull drawing

/** The hull over its voxels: all its voxels hidden (not only those under a part); never drawn as voxels far off. */
class FrigateHullDrawing extends VillageDrawing {
  hideOwn(hide) {
    const w = this.world;
    if (!w || !this.own) return super.hideOwn(hide);
    const gone = new Set();
    for (const p of this.parts.list) if (p.state.gone && p.cells) for (const i of p.cells) gone.add(i);
    for (const i of this.own) {
      if (gone.has(i) || w.owner[i] !== this.owner) continue;
      if (hide) w.flags[i] |= F_HIDDEN;
      else w.flags[i] &= ~F_HIDDEN;
    }
    w.geomVersion++;
  }
  /** (its level is the ship's: FrigateDrawing sets it) */
  updateLod() {}

  /**
   * Brought up to its voxels a slice at a time (its 4 400 parts over 260 000 voxels were ~6.5 ms
   * in one frame four times a second): the whole of it every quarter second, spread over the frames.
   */
  update(dt = 0) {
    if (!this.parts || !this.world || !this.bound) return;
    const all = this.parts.list;
    if (!all.length) return; // (bare: her hull's files not in yet)
    this.cursor ??= 0;
    const n = Math.max(1, Math.ceil((all.length * Math.min(dt, 0.25)) / 0.25));
    const slice = [];
    for (let k = 0; k < n && k < all.length; k++) slice.push(all[(this.cursor + k) % all.length]);
    this.cursor = (this.cursor + n) % all.length;
    this.parts.list = slice;
    try {
      this.refresh();
    } finally {
      this.parts.list = all;
    }
    if (this.collapse > 0) {
      this.collapse -= dt;
      if ((this.tick = (this.tick ?? 0) + 1) % 15 === 0) this.sweepFalling();
    }
  }

  /**
   * Tie every part to its voxels (as render/villageDrawing.js does) through a grid of them (1 m
   * cells): thousands of parts over two hundred thousand voxels, each part's box looked up in the
   * grid, not swept cell by cell, and a part with none under it given the nearest.
   */
  bind() {
    const w = this.world;
    const owner = this.pr.owner ?? -1;
    const { p: O, c, s } = this.frame();
    const h = w.h;
    const toL = (x, y, z) => {
      const dx = x - O[0];
      const dz = z - O[2];
      return [c * dx - s * dz, y - O[1], s * dx + c * dz];
    };
    const own = [];
    for (let k = 0; k < w.solidCount; k++) {
      const i = w.solids[k];
      if (w.owner[i] === owner) own.push(i);
    }
    if (!own.length) for (let i = 0; i < w.N; i++) if (w.mat[i] && w.owner[i] === owner) own.push(i);
    this.own = own;
    const G = 1;
    const grid = new Map();
    const gk = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + (z + 512);
    const ownL = new Float32Array(own.length * 3);
    own.forEach((i, k) => {
      const q = toL(...w.center(...w.coords(i)));
      ownL.set(q, k * 3);
      const kk = gk(Math.floor(q[0] / G), Math.floor(q[1] / G), Math.floor(q[2] / G));
      (grid.get(kk) ?? grid.set(kk, []).get(kk)).push(k);
    });
    const nearest = (cx, cy, cz) => {
      const gx = Math.floor(cx / G), gy = Math.floor(cy / G), gz = Math.floor(cz / G);
      let best = -1;
      let bd = Infinity;
      for (let r = 0; r < 16 && best < 0; r++)
        for (let x = gx - r; x <= gx + r; x++)
          for (let y = gy - r; y <= gy + r; y++)
            for (let z = gz - r; z <= gz + r; z++) {
              if (Math.max(Math.abs(x - gx), Math.abs(y - gy), Math.abs(z - gz)) !== r) continue;
              for (const k of grid.get(gk(x, y, z)) ?? []) {
                const d = (ownL[k * 3] - cx) ** 2 + (ownL[k * 3 + 1] - cy) ** 2 + (ownL[k * 3 + 2] - cz) ** 2;
                if (d < bd) {
                  bd = d;
                  best = k;
                }
              }
            }
      return best;
    };
    const e = h * 0.55;
    const B = this.parts;
    for (const p of B.list) {
      if (p.follow != null) continue;
      const b = B.bounds(p);
      const mn = [b.min.x - e, b.min.y - e, b.min.z - e];
      const mx = [b.max.x + e, b.max.y + e, b.max.z + e];
      const cells = [];
      for (let x = Math.floor(mn[0] / G); x <= Math.floor(mx[0] / G); x++)
        for (let y = Math.floor(mn[1] / G); y <= Math.floor(mx[1] / G); y++)
          for (let z = Math.floor(mn[2] / G); z <= Math.floor(mx[2] / G); z++)
            for (const k of grid.get(gk(x, y, z)) ?? []) {
              const lx = ownL[k * 3], ly = ownL[k * 3 + 1], lz = ownL[k * 3 + 2];
              if (lx < mn[0] || lx > mx[0] || ly < mn[1] || ly > mx[1] || lz < mn[2] || lz > mx[2]) continue;
              cells.push(own[k]);
            }
      if (!cells.length && own.length) {
        const k = nearest((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
        if (k >= 0) cells.push(own[k]);
      }
      p.cells = Int32Array.from(cells);
      p.mat0 = Uint8Array.from(cells, (i) => w.mat[i]);
      p.burns = p.mat0.some((m) => !!MATERIALS[m]?.combustible);
    }
    for (const p of B.list) if (p.follow != null) p.lead = B.list[p.follow];
    this.owner = owner;
    this.bound = true;
    this.hideOwn(true);
  }
}

// ------------------------------------------------------------------ the gun, the anchor and the capstan: their files

/**
 * The 18-pounder on its carriage, the bower anchor and the capstan are files of the library (FEAT-200, PLAN3 GW:
 * public/library/objects/ships/parts/ship-gun, ships/parts/bower-anchor, ships/parts/capstan; their files their source): read
 * once for every frigate, each piece in the frame the drawing moves it in: the barrel about its trunnions (the gun's
 * pivot, its rig's 'elevation'), the carriage under it (the trunnions where the layout has them on it), the anchor
 * from its ring (its rig's 'ring'), the capstan about its axis (its rig's 'capstan'). Drawn empty till they are in
 * (FrigateDrawing.fitParts); the scene waits for them (frigatePartsReady: render/props.js filesReady). Her hull's own
 * files (render/frigateHull.js: ships/parts/frigate/hull, the seed's hull-<key>) are read with them, when she is drawn.
 */
/** The barrel's length the layout's guns are scaled from (an 18-pounder's, as its file has it); the anchor's shank, ring to crown. */
const BARREL_LENGTH = 2.75;
const ANCHOR_SHANK = 4.7;
/** The stern lantern's file is the centre one's (0.75 m): the smaller ones at the quarters are it scaled. */
const STERN_LANTERN = 0.75;
/** The files, in the order loadParts reads them. */
const PART_FILES = ['ships/parts/ship-gun', 'ships/parts/bower-anchor', 'ships/parts/capstan', 'ships/parts/port-lid', 'ships/parts/ship-wheel', 'ships/parts/rudder', 'ships/parts/gun-deck-lantern', 'ships/parts/stern-lantern', 'ships/parts/figurehead', 'ships/boats/launch'];
/** The launch's regions as parts of the hull: [region, the palette's material, fine detail]. */
const LAUNCH_REGIONS = [['Hull outside', 'shipBlack', false], ['Hull inside', 'shipWood', false], ['Strakes', 'shipOchre', true], ['Transom', 'shipBlack', false], ['Thwarts', 'shipWood', false], ['Oars', 'shipWood', true]];
let PARTS = null, PARTS_P = null, PARTS_FAILED = false;

/**
 * The shapes (a promise, once), non-indexed, each in the frame the drawing moves it in: { barrel, carriage, anchorIron,
 * anchorStock, drum, hoops, bars, rim, pawls, lid, wheel, wheelHubs, wheelStands, rudderCopper, rudderBlade, tiller,
 * gunLantern, sternLantern, lion, launch } (the lion and the launch: render/frigateHull.js makes them parts of the hull);
 * resolved once her hull's files for that seed are read too.
 */
export function frigateParts(seed = 1) {
  return Promise.all([askParts(), loadFrigateHull({ seed })]).then(([P]) => P);
}
function askParts() {
  PARTS_P ??= loadParts().then(
    (P) => (PARTS = P),
    (e) => {
      PARTS_FAILED = true;
      console.warn('frigate: the gun, anchor or capstan file could not be read', e);
      return null;
    },
  );
  return PARTS_P;
}
/** The shapes if they are in (else null, and asked for). */
export function frigatePartsNow() {
  if (!PARTS) askParts();
  return PARTS;
}
/** In (or never to be: drawn without them). */
export const frigatePartsReady = () => !!PARTS || PARTS_FAILED;
/** Never to be in (drawn without them). */
export const frigatePartsFailed = () => PARTS_FAILED;
// (in a page asked for as this module loads, her fittings' and her default seed's hull files: in long before the world's
// frigates are built, so each is built whole, not bare and built again once the scene has said it is ready; WP-FRIGATEFIX.
// In node read when a frigate is drawn: render/fileModels.js reads them then, at once)
if (typeof window !== 'undefined') frigateParts().catch(() => {}); // (one not read: drawn without it, warned where it is read)

async function loadParts() {
  const { fileModel, pieceGeometry } = await import('./fileModels.js');
  const [G, A, C, Lid, W, Rd, GL, SL, Lion, Ln] = await Promise.all(PART_FILES.map((id) => fileModel(id)));
  const pivot = (M, name) => M.entry.rig?.pivots?.find((p) => p.name === name)?.at ?? [0, 0, 0];
  const piece = (M, only, at, colours = false) => {
    const g = pieceGeometry(M, null, { only: [only], at });
    if (!g.index) throw new Error(`${M.id}: no ${only}`);
    const q = g.toNonIndexed();
    if (!colours) q.deleteAttribute('color');
    q.computeBoundingSphere();
    return q;
  };
  // the gun: the trunnions its pivot; the carriage's frame where the layout's first gun has it under them
  const tr = pivot(G, 'elevation');
  const G0 = frigateLayout().guns.find((g) => g.deck === 'gun');
  const sc = G0.length / BARREL_LENGTH, s = Math.sign(G0.axis[2]);
  const on = [(G0.trunnion[0] - G0.at[0]) / sc, (G0.trunnion[1] - G0.at[1]) / sc, (s * (G0.trunnion[2] - G0.at[2])) / sc];
  const ring = pivot(A, 'ring'), axis = pivot(C, 'capstan');
  const colour = (M, only) => {
    const g = pieceGeometry(M, null, { only: [only] });
    const c = g.attributes.color;
    return c?.count ? [c.getX(0), c.getY(0), c.getZ(0)] : [1, 1, 1];
  };
  const SL_AT = pivot(SL, 'mount');
  return {
    lid: piece(Lid, 'Lid', pivot(Lid, 'hinge'), true),
    wheel: piece(W, 'Wheel', pivot(W, 'wheel'), true),
    wheelHubs: piece(W, 'Hubs', pivot(W, 'wheel'), true),
    wheelStands: piece(W, 'Stands', pivot(W, 'wheel')),
    rudderCopper: piece(Rd, 'Blade (copper)', pivot(Rd, 'rudder'), true),
    rudderBlade: piece(Rd, 'Blade', pivot(Rd, 'rudder'), true),
    tiller: piece(Rd, 'Tiller', pivot(Rd, 'rudder'), true),
    gunLantern: { frame: piece(GL, 'Frame', pivot(GL, 'mount')), glass: piece(GL, 'Glass', pivot(GL, 'mount')) },
    sternLantern: { frame: piece(SL, 'Frame', SL_AT), glass: piece(SL, 'Glass', SL_AT), bracket: piece(SL, 'Bracket', SL_AT), size: STERN_LANTERN },
    lion: piece(Lion, 'Lion', pivot(Lion, 'mount')),
    launch: LAUNCH_REGIONS.map(([name, key, detail]) => ({ name, key, detail, geo: piece(Ln, name, pivot(Ln, 'mount')), tint: colour(Ln, name) })),
    barrel: piece(G, 'Barrel', tr),
    carriage: piece(G, 'Carriage', [tr[0] - on[0], tr[1] - on[1], tr[2] - on[2]], true),
    anchorIron: piece(A, 'Shank and arms', ring),
    anchorStock: piece(A, 'Stock', ring),
    drum: piece(C, 'Drum and head', axis, true),
    hoops: piece(C, 'Hoops', axis, true),
    bars: piece(C, 'Bars', axis, true),
    rim: piece(C, 'Pawl rim', axis),
    pawls: piece(C, 'Pawls', axis),
  };
}

/**
 * A stern lantern's bracket laid from the taffrail to it: the file's (the centre lantern's, size s0: from (0.6, -0.5 s0, 0)
 * to (0.05, -0.75 s0, 0) about its middle) turned and stretched onto this lantern's (from its taffrail, a little in
 * towards the middle, to under it), its section kept.
 */
function bracketMatrix(Lt, s0) {
  const s = Lt.size, [x, y, z] = Lt.at;
  const a0 = V(0.6, -0.5 * s0, 0), b0 = V(0.05, -0.75 * s0, 0);
  const a = V(x + 0.6, y - 0.5 * s, z * 0.85), b = V(x + 0.05, y - 0.75 * s, z);
  const d0 = b0.clone().sub(a0), d = b.clone().sub(a);
  const k = d.length() / d0.length();
  d0.normalize();
  d.normalize();
  // (stretched along its length only: I + (k - 1) d0 d0ᵀ)
  const S = new THREE.Matrix4().set(
    1 + (k - 1) * d0.x * d0.x, (k - 1) * d0.x * d0.y, (k - 1) * d0.x * d0.z, 0,
    (k - 1) * d0.y * d0.x, 1 + (k - 1) * d0.y * d0.y, (k - 1) * d0.y * d0.z, 0,
    (k - 1) * d0.z * d0.x, (k - 1) * d0.z * d0.y, 1 + (k - 1) * d0.z * d0.z, 0,
    0, 0, 0, 1,
  );
  return new THREE.Matrix4().makeTranslation(a.x, a.y, a.z)
    .multiply(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(d0, d)))
    .multiply(S)
    .multiply(new THREE.Matrix4().makeTranslation(-a0.x, -a0.y, -a0.z));
}

/** A shape of nothing (an instanced mesh's till its file is in). */
function noGeometry(colours = false) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(0), 3));
  if (colours) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(0), 3));
  return g;
}

// ------------------------------------------------------------------ the drawing

export class FrigateDrawing {
  /** pr: the prop ({ params, p, heading, owner }); world: the simulation's (none: as built, nothing tied). */
  constructor(pr, world = null) {
    this.pr = pr;
    this.world = world;
    this.L = frigateLayout();
    this.group = new THREE.Group();
    this.group.name = 'frigate';
    this.group.userData.drawing = this;
    const seed = pr.params?.seed ?? 1;
    this.R = rng(seed * 31 + 7);
    // (built while she is under way, or in another place than her own: no voxels of hers there to
    // follow; drawn as built, tied to them once she is berthed: render/frigateSail.js)
    const F = world?.frigates?.find((f) => f.pr === pr);
    const free = !!pr.away || (F && F.mode !== 'berth');
    // (her hull from its files, her lion and launch parts of it from theirs: built bare while they are not in yet,
    // her hull's own files empty, and built again with them once they are, fitParts)
    this.seed = seed;
    const P0 = frigatePartsNow();
    const H0 = buildFrigateHull(seed, P0);
    if (!H0) loadFrigateHull({ seed });
    this.hullBare = !P0 || !H0;
    this.hull = new FrigateHullDrawing({ ...pr, kind: 'frigate' }, free ? null : world, { parts: H0 ?? new Parts(seed) });
    this.group.add(this.hull.group);
    // her side darkened where the sea washes it (render/frigateHull.js wetBandGeometry), and glossy:
    // wet paint mirrors the sky (on her black boot-top a darkening alone could not be seen)
    this.wetBand = new THREE.Mesh(wetBandGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0, envMapIntensity: 1.4, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    // and where the sea meets her side, the white water riding up it: a lacy line at the waves' height
    // there (render/ocean.js SEA_WAVES), seen from low off her side where the sea's own foam lies flat
    patchShader(this.wetBand.material, 'frigate:392', (sh) => wetBandFoam(sh));
    this.wetBand.material.customProgramCacheKey = () => 'frigate-wet-foam2';
    this.wetBand.name = 'frigate:wet band';
    this.wetBand.material.name = 'frigate:wet band';
    this.wetBand.renderOrder = 2;
    this.group.add(this.wetBand);
    this.rig = new THREE.Group();
    this.rig.name = 'frigate:rig';
    this.group.add(this.rig);
    this.lodState = {};
    this.level = -1;
    this.time = 0;
    // (what stands still in the rig, all of it merged: a mesh a material)
    this.still = new Collect();
    this.buildSpars();
    this.buildLines();
    this.buildSails();
    this.buildGuns();
    this.buildCapstan();
    this.buildHelm();
    this.buildAnchors();
    this.buildLanterns();
    this.buildFlags();
    // (at anchor her sails furled; set, their rest shape)
    if ((pr.params?.sails ?? 'set') === 'furled') for (const id of Object.keys(this.sails)) this.setSailSet(id, 0);
    // (drawn empty till their files are in, never culled meanwhile: their materials' programs compile with the rest
    // of the scene, not when the shapes come in after it has said it is ready: unwaiting)
    waitingForFile(this.group);
    this.fitParts(frigatePartsNow());
    this.mergeStill();
    // (its bounds: the hull's and the rig's, for its level of detail)
    this.box = new THREE.Box3(V(-27, -5.5, -12), V(38, 44, 12));
    this.setLevel(0);
    if (world) {
      const S = this.sphere();
      this.setLevel(lod.level(this.lodState, S.x, S.y, S.z, S.r, FRIGATE_LOD));
    }
  }

  // ---------------------------------------------------------------- masts and spars

  buildSpars() {
    const L = this.L;
    const C = this.still;
    const R = this.R;
    const t = (b = 0.05) => [1 + R.jit(b), 1 + R.jit(b), 1 + R.jit(b)];
    this.stumps = {};
    for (const m of L.masts) {
      C.tag = m.id;
      for (const pt of m.parts) {
        const len = pt.b[1] - pt.a[1];
        // (the lower mast broken off a few metres over the deck: what stands when the mast has gone)
        if (pt.kind === 'lower') {
          const h = DECK_Y[m.deck] + 3.4 - pt.a[1];
          const rs = pt.r0 + (pt.r1 - pt.r0) * (h / len);
          this.stumps[m.id] = { geo: clean(lathe([[pt.r0 * 0.9, 0], [pt.r0, 0.02 * h], [rs, h - 0.5], [rs * 0.8, h - 0.15], [rs * 0.45, h], [rs * 0.15, h + 0.35]], 9).translate(pt.a[0], pt.a[1], pt.a[2])), top: pt.a[1] + h };
        }
        // tapered, the hounds swelling under the head, iron hoops down it (the lower mast: fished, its hoops close)
        const prof = [[pt.r0 * 0.9, 0], [pt.r0, 0.02 * len], [pt.r0 * 0.98, 0.3 * len], [pt.r1 * 1.08, 0.82 * len], [pt.r1 * 1.15, 0.86 * len], [pt.r1 * 0.95, 0.9 * len], [pt.r1 * 0.9, len - 0.02], [pt.r1 * 0.6, len]];
        C.add('shipMast', lathe(prof, 12).translate(pt.a[0], pt.a[1], pt.a[2]), t());
        const hoops = pt.kind === 'lower' ? 9 : 3;
        for (let k = 1; k <= hoops; k++) {
          const y = pt.a[1] + 0.25 * len + ((0.55 * len) * k) / (hoops + 1);
          if (y < DECK_Y[m.deck] + 0.3) continue;
          const r = pt.r0 + (pt.r1 - pt.r0) * ((y - pt.a[1]) / len);
          C.add('shipIron', hoop(r * 0.99, y, 0.06, 0.015, 12).translate(pt.a[0], 0, 0));
        }
        // the masthead's cap (a block over the head holding the next mast up)
        if (pt.kind !== 'topgallant') C.add('shipBlack', box(1.25 * (pt.r1 * 3), 0.32, pt.r1 * 3.2, pt.a[0] + pt.r1 * 0.9, pt.b[1] - 0.16, 0));
        // a truck on the topgallant's head
        else C.add('shipBlack', lathe([[0.001, 0], [0.14, 0.02], [0.15, 0.1], [0.001, 0.14]], 10).translate(pt.b[0], pt.b[1], 0));
      }
      // the top: a platform (planks, rounded forward), its rim, a rail on its after edge, trestle and cross trees under it
      const T = m.tops[0];
      const W = L.walkColliders.find((c) => c.kind === 'top' && c.mast === m.id);
      const shape = new THREE.Shape(W.outline.map(([x, z]) => new THREE.Vector2(x, -z)));
      const hole = T.hole;
      shape.holes.push(new THREE.Path([new THREE.Vector2(hole.x0, hole.z), new THREE.Vector2(hole.x1, hole.z), new THREE.Vector2(hole.x1, -hole.z), new THREE.Vector2(hole.x0, -hole.z)]));
      const plat = new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, T.y - 0.1, 0);
      C.add('shipWood', plat, t());
      for (let k = 0; k < W.outline.length - 1; k++) {
        const [x0, z0] = W.outline[k];
        const [x1, z1] = W.outline[k + 1];
        C.add('shipBlack', beam([x0, T.y + 0.04, z0], [x1, T.y + 0.04, z1], 0.08, 0.16, 0.01));
      }
      const xa = T.centre[0] - T.length / 2;
      C.add('shipOak', beam([xa, T.y + 0.85, -T.width / 2 + 0.1], [xa, T.y + 0.85, T.width / 2 - 0.1], 0.08, 0.08, 0.01));
      for (let z = -T.width / 2 + 0.15; z <= T.width / 2 - 0.1; z += 0.45) C.add('shipIron', rod([xa, T.y, z], [xa, T.y + 0.85, z], 0.022, 0.022, 5));
      for (const s of [1, -1]) C.add('shipOak', box(T.length * 0.95, 0.2, 0.14, T.centre[0] + 0.1, T.y - 0.2, s * 0.42));
      for (const dx of [-0.9, 0.0, 0.9]) C.add('shipOak', box(0.14, 0.18, T.width * 0.92, m.x + dx * T.length * 0.32, T.y - 0.33, 0));
      // the crosstrees at the topmast head
      const X = m.tops[1];
      for (const s of [1, -1]) C.add('shipOak', box(1.6, 0.14, 0.1, m.x, X.y - 0.06, s * 0.22));
      for (const dx of [-0.45, 0.25]) C.add('shipOak', box(0.1, 0.12, X.width, m.x + dx, X.y + 0.06, 0));
    }
    C.tag = null;
    // the bowsprit and the jib boom, the bowsprit's cap, the spritsail yard across under it, the martingale (dolphin striker)
    const S = L.spars;
    C.add('shipMast', rod(S.bowsprit.a, S.bowsprit.b, S.bowsprit.r0, S.bowsprit.r1, 12), t());
    C.add('shipMast', rod(S.jibBoom.a, S.jibBoom.b, S.jibBoom.r0, S.jibBoom.r1, 10), t());
    C.add('shipBlack', box(0.7, 0.75, 0.55, S.bowsprit.cap[0], S.bowsprit.cap[1] + 0.12, 0).rotateZ(0).translate(0, 0, 0));
    for (let k = 0; k < 6; k++) {
      const u = 0.1 + k * 0.07;
      const p = S.bowsprit.a.map((v, j) => v + (S.bowsprit.b[j] - v) * u);
      C.add('shipRope', hoop(S.bowsprit.r0 * 1.02, 0, 0.1, 0.035, 10).rotateZ(-Math.PI / 2 + (30 * Math.PI) / 180).translate(p[0], p[1], p[2]));
    }
    const sy = S.bowsprit.a.map((v, j) => v + (S.bowsprit.b[j] - v) * 0.62);
    C.add('shipMast', rod([sy[0], sy[1] - 0.35, -4.2], [sy[0], sy[1] - 0.35, 4.2], 0.11, 0.11, 8), t());
    C.add('shipMast', rod(S.bowsprit.cap, [S.bowsprit.cap[0] + 0.2, S.bowsprit.cap[1] - 2.1, 0], 0.07, 0.05, 6), t());
    // the yards, the gaff and the boom: one instanced spar, each its own matrix
    const unit = lathe(Array.from({ length: 13 }, (_, k) => {
      const y = -0.5 + k / 12;
      const a = Math.abs(y) * 2;
      return [a > 0.94 ? 0.42 : 1 - 0.45 * a * a, y];
    }), 10).rotateX(Math.PI / 2);
    const ids = [...Object.keys(L.yards), 'gaff', 'boom'];
    this.yards = instanced(unit, 'shipMast', ids.length, 'frigate:yards');
    this.yardIdx = {};
    this.yardState = {};
    ids.forEach((id, k) => {
      this.yardIdx[id] = k;
      this.yards.setColorAt(k, new THREE.Color(0.95, 0.95, 0.95));
    });
    for (const id of Object.keys(L.yards)) this.setYard(id, {});
    this.setSpar('gaff', {});
    this.setSpar('boom', {});
    this.rig.add(this.yards);
  }

  /** A yard: hoisted to y (its height), braced round by `brace` (rad about y, + its port arm aft). */
  setYard(id, { y, brace } = {}) {
    const Y = this.L.yards[id];
    if (!Y) return;
    const st = (this.yardState[id] ??= { y: Y.y, brace: 0 });
    if (y != null) st.y = y;
    if (brace != null) st.brace = jointValue(SHIP_JOINTS[id], brace);
    const m = this.L.masts.find((q) => q.id === Y.mast);
    // (it turns about its mast: its centre forward of the mast swings with it)
    const dx = Y.x - m.x;
    const c = Math.cos(st.brace), s = Math.sin(st.brace);
    Q.setFromAxisAngle(UP, st.brace);
    M4.compose(P3.set(m.x + dx * c, st.y, -dx * s), Q, this.lost?.has(Y.mast) ? S3.set(0, 0, 0) : S3.set(Y.radius, Y.radius, Y.length));
    this.yards.setMatrixAt(this.yardIdx[id], M4);
    this.yards.instanceMatrix.needsUpdate = true;
  }

  /** The gaff or the boom: swung about the mizzen by `swing` (rad, + to port), the gaff's peak raised by `peak` (rad). */
  setSpar(id, { swing = 0, peak = 0 } = {}) {
    const S = this.L.spars[id];
    if (!S) return;
    const a = V(...S.a);
    const d = V(...S.b).sub(a);
    const len = d.length();
    d.normalize();
    if (peak) d.applyAxisAngle(V(0, 0, 1), -peak);
    d.applyAxisAngle(UP, jointValue(SHIP_JOINTS[id], swing));
    const mid = a.clone().addScaledVector(d, len / 2);
    const z = d;
    const x = V(0, 1, 0).cross(z).normalize();
    const y = z.clone().cross(x);
    M4.makeBasis(x, y, z).scale(this.lost?.has('mizzen') ? S3.set(0, 0, 0) : S3.set(S.r0, S.r0, len)).setPosition(mid);
    this.yards.setMatrixAt(this.yardIdx[id], M4);
    this.yards.instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------------- lines

  buildLines() {
    const L = this.L;
    const tiers = [[], [], []]; // standing; running, cables, guns; ratlines, lanyards, footropes, stirrups
    const tarred = [0.2, 0.16, 0.12];
    const hemp = [0.78, 0.68, 0.52];
    const add = (tier, id, pts, r, colour, sag) => tiers[tier].push({ id, pts, r, colour, sag });
    for (const R of L.rigging) {
      const pts = [R.from, ...(R.via ?? []), R.to];
      const standing = !R.pin;
      add(standing ? 0 : 1, R.id, pts, Math.max(0.02, R.radius ?? 0.015), standing ? tarred : hemp, standing ? 0.003 : 0.012);
    }
    // the ratlines: a rung across between each pair of neighbouring shrouds every spacing up
    for (const RL of L.ratlines) {
      const S = RL.shrouds.map((id) => L.rigging.find((r) => r.id === id));
      for (let k = 0; k < RL.rungs; k++) {
        const y = RL.y0 + k * RL.spacing;
        const at = (r) => {
          const a = r.to[1] < r.from[1] ? r.to : r.from;
          const b = r.to[1] < r.from[1] ? r.from : r.to;
          const t = (y - a[1]) / (b[1] - a[1]);
          return a.map((v, j) => v + (b[j] - v) * t);
        };
        const pts = S.map(at);
        add(2, `${RL.id}.${k}`, pts, 0.016, tarred, 0.01);
      }
    }
    // the lanyards between each shroud's deadeyes; the footropes under the yards and their stirrups
    this.deadeyes = [];
    for (const R of L.rigging.filter((r) => (r.kind === 'shroud' && r.level === 'lower') || r.kind === 'backstay')) {
      const lo = R.to;
      const d = V(...R.from).sub(V(...lo)).normalize();
      const up = lo.map((v, j) => v + d.getComponent(j) * 0.55);
      this.deadeyes.push({ at: lo, dir: d, side: R.side }, { at: up, dir: d, side: R.side });
      for (const o of [-0.08, 0, 0.08]) add(2, `${R.id}.lanyard.${o}`, [[lo[0] + o, lo[1], lo[2]], [up[0] + o, up[1], up[2]]], 0.008, hemp, 0);
    }
    for (const Y of Object.values(L.yards))
      for (const s of [1, -1]) {
        const hh = Y.length / 2 - 0.3;
        const pts = [];
        for (let k = 0; k <= 4; k++) {
          const z = s * (0.5 + ((hh - 0.5) * k) / 4);
          pts.push([Y.x - 0.42, Y.y - 0.95 - 0.12 * Math.sin((k / 4) * Math.PI), z]);
        }
        add(2, `${Y.id}.footrope.${s > 0 ? 'port' : 'starboard'}`, [[Y.x, Y.y, s * 0.4], ...pts.slice(1), [Y.x, Y.y, s * (hh + 0.2)]], 0.014, tarred, 0);
        for (let k = 1; k < 4; k++) add(2, `${Y.id}.stirrup.${s}.${k}`, [[Y.x - 0.05, Y.y - 0.1, pts[k][2]], pts[k]], 0.01, tarred, 0);
      }
    // the anchors' cables: from the ring in at the hawse, aft along the deck past the bitts to the capstan's drum
    for (const A of L.anchors) {
      const p = A.cable.path;
      add(1, `${A.id}.cable.out`, [p[0], p[1]], A.cable.diameter / 2, [0.42, 0.34, 0.24], 0.06);
      add(1, `${A.id}.cable`, p.slice(2), A.cable.diameter / 2, [0.42, 0.34, 0.24], 0.004);
    }
    // the guns' breechings (a ring bolt either side of the port, round the cascabel) and the side tackles
    for (const G of L.guns) {
      const s = Math.sign(G.axis[2]);
      const zi = Math.abs(G.carriage.front[2]) + 0.05;
      const ry = G.at[1] + 0.45;
      const casc = [G.breech[0], G.breech[1], G.breech[2] - s * 0.12];
      add(1, `${G.id}.breeching`, [[G.at[0] - 0.75, ry, s * zi], [G.at[0] - 0.25, casc[1], casc[2]], [G.at[0] + 0.25, casc[1], casc[2]], [G.at[0] + 0.75, ry, s * zi]], 0.03, hemp, 0.05);
      for (const d of [-1, 1]) add(1, `${G.id}.tackle.${d > 0 ? 'fwd' : 'aft'}`, [[G.at[0] + d * 0.95, ry - 0.15, s * zi], [G.at[0] + d * 0.42, G.at[1] + 0.3, G.carriage.front[2] - s * 0.4]], 0.016, hemp, 0.03);
    }
    this.tiers = tiers.map((t) => t.length);
    const all = tiers.flat();
    // each line: segments by its spans' lengths (long spans sag)
    this.lines = {};
    let n = 0;
    for (const ln of all) {
      const segs = [];
      for (let k = 0; k < ln.pts.length - 1; k++) {
        const len = Math.hypot(...ln.pts[k + 1].map((v, j) => v - ln.pts[k][j]));
        segs.push(ln.sag > 0 ? Math.max(1, Math.min(8, Math.ceil(len / 2.2))) : 1);
      }
      const count = segs.reduce((a, b) => a + b, 0);
      this.lines[ln.id] = { start: n, count, segs, pts: ln.pts, r: ln.r, sag: ln.sag };
      n += count;
    }
    this.tierCounts = [];
    let acc = 0;
    for (const t of tiers) {
      acc += t.reduce((a, ln) => a + this.lines[ln.id].count, 0);
      this.tierCounts.push(acc);
    }
    const unit = clean(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).translate(0, 0.5, 0));
    this.lineMesh = instanced(unit, 'shipRope', n, 'frigate:lines');
    linesNoSparkle(this.lineMesh);
    const c = new THREE.Color();
    for (const ln of all) {
      const L2 = this.lines[ln.id];
      for (let k = 0; k < L2.count; k++) this.lineMesh.setColorAt(L2.start + k, c.setRGB(...ln.colour));
      this.setLine(ln.id, ln.pts);
    }
    this.lineMesh.instanceColor.needsUpdate = true;
    // (her lines move with her yards and sails: the sphere round them made again as they are placed, render/culling.js)
    cullDynamic(this.lineMesh, { pad: 0.5 });
    this.rig.add(this.lineMesh);
    // the blocks (at every lead of the running rigging) and the deadeyes
    const leads = L.rigging.filter((r) => r.pin).flatMap((r) => r.via ?? []);
    this.blocks = instanced(lump(1, [0.7, 1, 0.45], 0.05, Math.random, 1), 'shipOak', leads.length, 'frigate:blocks');
    leads.forEach((p, k) => {
      this.blocks.setMatrixAt(k, M4.compose(P3.set(...p), Q.identity(), S3.set(0.09, 0.13, 0.09)));
      this.blocks.setColorAt(k, c.setRGB(0.7, 0.55, 0.4));
    });
    this.deadeyeMesh = instanced(lathe([[0.001, -0.05], [0.13, -0.05], [0.16, -0.02], [0.16, 0.02], [0.13, 0.05], [0.001, 0.05]], 12), 'shipOak', this.deadeyes.length, 'frigate:deadeyes');
    this.deadeyes.forEach((D, k) => {
      // (its face out from the side: its axis across the shroud, athwartships)
      const z = V(0, 0, D.side === 'port' ? 1 : -1);
      Q.setFromUnitVectors(UP, z);
      this.deadeyeMesh.setMatrixAt(k, M4.compose(P3.set(...D.at), Q, S3.set(1, 1, 1)));
      this.deadeyeMesh.setColorAt(k, c.setRGB(0.35, 0.28, 0.2));
    });
    this.rig.add(this.blocks, this.deadeyeMesh);
  }

  /** A line along a polyline: its segments spread over the polyline's spans (sagging as it was built to). */
  setLine(id, pts) {
    const ln = this.lines[id];
    if (!ln) return false;
    if (ln.gone) {
      for (let k = ln.start; k < ln.start + ln.count; k++) this.lineMesh.setMatrixAt(k, M4.makeScale(0, 0, 0));
      this.lineMesh.instanceMatrix.needsUpdate = true;
      return true;
    }
    let k = ln.start;
    const spans = pts.length - 1;
    // (the same number of segments whatever the new polyline: spread over its spans as evenly as they go)
    const per = spans === ln.segs.length ? ln.segs : Array.from({ length: spans }, (_, j) => Math.floor(ln.count / spans) + (j < ln.count % spans ? 1 : 0));
    for (let j = 0; j < spans; j++) {
      const a = pts[j];
      const b = pts[j + 1];
      const n = per[j];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const sag = ln.sag * len;
      let prev = a;
      for (let q = 1; q <= n; q++) {
        const t = q / n;
        const cur = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), a[2] + (b[2] - a[2]) * t];
        if (k < ln.start + ln.count) this.lineMesh.setMatrixAt(k++, segMatrix(prev, cur, ln.r, M4));
        prev = cur;
      }
    }
    while (k < ln.start + ln.count) this.lineMesh.setMatrixAt(k++, M4.makeScale(0, 0, 0));
    this.lineMesh.instanceMatrix.needsUpdate = true;
    return true;
  }

  linePoints(id) {
    return this.lines[id]?.pts ?? null;
  }

  // ---------------------------------------------------------------- sails

  buildSails() {
    const L = this.L;
    this.sails = {};
    const pos = [];
    const uvs = [];
    const idx = [];
    let base = 0;
    for (const S of L.sails) {
      const square = S.kind === 'square';
      const nu = square ? 15 : 11;
      const nv = square ? 13 : 12;
      const C = S.corners;
      const rest = new Float32Array(nu * nv * 3);
      const uvA = [];
      const V3 = (a) => V(...a);
      let corners;
      if (square) corners = [V3(C.headL), V3(C.headR), V3(C.footL), V3(C.footR)];
      else if (S.shape === 'triangle') corners = [V3(C.head), V3(C.head), V3(C.tack), V3(C.clew)];
      else corners = [V3(C.throat), V3(C.peak), V3(C.tack), V3(C.clew)];
      const [a, b, c, d] = corners; // a b along the head (luff to leech), c d along the foot
      const width = Math.max(a.distanceTo(b), c.distanceTo(d));
      const height = Math.max(a.distanceTo(c), b.distanceTo(d));
      // its belly: a square sail full forward, a fore-and-aft one to port; the course's foot cut up in a curve (its gore)
      const n = square ? V(1, 0, 0) : V(0, 0, 1);
      const depth = square ? 0.085 * width : 0.07 * Math.max(width, height);
      for (let j = 0; j < nv; j++)
        for (let i = 0; i < nu; i++) {
          const u = i / (nu - 1);
          const v = j / (nv - 1);
          const top = a.clone().lerp(b, u);
          const bot = c.clone().lerp(d, u);
          const p = top.lerp(bot, v);
          const bell = Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, v * 0.85 + 0.12));
          p.addScaledVector(n, depth * bell);
          if (square && !S.below) p.y += 0.6 * Math.sin(Math.PI * u) * v * v;
          if (square && S.below) p.y += 0.25 * Math.sin(Math.PI * u) * v * v;
          rest.set([p.x, p.y, p.z], (j * nu + i) * 3);
          uvA.push(u * width, v * height);
        }
      for (let j = 0; j < nv - 1; j++)
        for (let i = 0; i < nu - 1; i++) {
          const q0 = base + j * nu + i;
          idx.push(q0, q0 + nu, q0 + 1, q0 + 1, q0 + nu, q0 + nu + 1);
        }
      pos.push(...rest);
      uvs.push(...uvA);
      this.sails[S.id] = { start: base, nu, nv, rest, sail: S, set: 1, width, height };
      base += nu * nv;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.length).fill(1), 3));
    geo.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(pos.length / 3), 1));
    geo.setIndex(idx);
    // the cloths' seams (a darker line every 0.6 m across, the reef bands): in the colours
    const C = geo.attributes.color;
    const UV = geo.attributes.uv;
    for (let k = 0; k < C.count; k++) {
      const v = UV.getY(k);
      const shade = 0.96 + 0.04 * Math.cos(v * 1.3);
      C.setXYZ(k, 0.97 * shade, 0.94 * shade, 0.86 * shade);
    }
    const mat = villageMaterial('shipCloth', true);
    this.sailMesh = new THREE.Mesh(geo, mat);
    // (shot holes and tears cut in its shader: render/frigateDamage.js)
    tearMaterial(this, mat);
    this.sailMesh.name = 'frigate:sails';
    this.sailMesh.castShadow = true;
    this.sailMesh.receiveShadow = true;
    // (the sails belly, brace round and furl: the sphere round them made again as they are written, render/culling.js;
    // the shreds and tatters its shader and the wind move stay within the pad)
    cullDynamic(this.sailMesh, { pad: 3 });
    velPrevPositions(this.sailMesh); // (their last frame's points: the TAA's motion of the sails, render/velocity.js)
    for (const id of Object.keys(this.sails)) this.sailNormals(id);
    geo.computeBoundingSphere();
    this.rig.add(this.sailMesh);
  }

  /** Whether a sail went over the side with its mast. */
  sailGone(id) {
    if (!this.lost?.size) return false;
    const S = this.sails[id]?.sail;
    // (the headsails, set on the stays to the foremast, go with it)
    const mast = S?.mast ?? this.L.yards[S?.yard]?.mast ?? (S ? (/^main/.test(S.id) ? 'main' : /^mizzen/.test(S.id) ? 'mizzen' : 'fore') : null);
    return !!mast && this.lost.has(mast);
  }
  hideSail(id) {
    const s = this.sails[id];
    s.hidden = true;
    const P = this.sailMesh.geometry.attributes.position.array;
    const a = s.rest;
    for (let k = 0; k < s.nu * s.nv; k++) P.set([a[0], a[1], a[2]], (s.start + k) * 3);
    this.sailMesh.geometry.attributes.position.needsUpdate = true;
    return true;
  }

  /**
   * A mast gone over the side (src/vehicles/ship/damage.js rigStruck: ship.mastLost): its spars aloft, its yards,
   * its sails and the rigging that went up to it gone; a stump of the lower mast left standing, broken off a
   * few metres over the deck. (Only when one goes: the still parts are merged again without it.)
   */
  setMastLost(id, lost = true) {
    if (!this.L.masts.some((q) => q.id === id) || !!this.lost?.has(id) === lost) return false;
    this.lost ??= new Set();
    if (lost) this.lost.add(id);
    else this.lost.delete(id); // (stepped again: a shipyard's new mast, src/world/transport/sea/shipyard.js)
    // the still parts merged again: without the lost masts' spars, with their stumps
    this.mergeStill();
    // the yards (and the mizzen's gaff and boom)
    for (const yid of Object.keys(this.L.yards)) this.setYard(yid, {});
    this.setSpar('gaff', {});
    this.setSpar('boom', {});
    // the sails: gone with their mast, or furled on the new one
    for (const [sid, s] of Object.entries(this.sails)) {
      if (this.sailGone(sid)) this.hideSail(sid);
      else if (s.hidden) this.setSailSet(sid, 0);
      s.hidden = this.sailGone(sid);
    }
    // the rigging that went up to a lost mast (its own lines, its yards', any whose highest point is at it over the stump)
    const R = new Map(this.L.rigging.map((r) => [r.id, r]));
    const masts = this.L.masts.filter((m) => this.lost.has(m.id));
    const aloft = (p, m) => p[1] > (this.stumps[m.id]?.top ?? 9) + 1 && Math.abs(p[0] - m.x) < 3.5;
    // (nothing hangs higher than what still stands: the tallest standing mast's head, or the stumps)
    const standing = this.L.masts.filter((m) => !this.lost.has(m.id));
    const ceiling = standing.length ? Math.max(...standing.flatMap((m) => m.parts.map((pt) => pt.b[1]))) + 1 : Math.max(...masts.map((m) => this.stumps[m.id]?.top ?? 9)) + 1;
    for (const [lid, ln] of Object.entries(this.lines)) {
      let hi = ln.pts[0];
      for (const p of ln.pts) if (p[1] > hi[1]) hi = p;
      const gone = masts.some((m) => R.get(lid)?.mast === m.id || lid.startsWith(m.id + '.') || Object.values(this.L.yards).some((Y) => Y.mast === m.id && lid.startsWith(Y.id + '.')) || aloft(hi, m)) || (masts.length > 0 && hi[1] > ceiling);
      if (gone !== !!ln.gone || gone) {
        ln.gone = gone;
        this.setLine(lid, ln.pts);
      }
    }
    // the colours: the ensign at the gaff's peak (the mizzen), the pennant at the main's truck
    this.flagsGone = this.lost.has('mizzen') && this.lost.has('main');
    if (this.flagMesh) this.flagMesh.visible = !this.flagsGone;
    // the blocks aloft on them
    if (this.blocks) {
      const leads = this.L.rigging.filter((r) => r.pin).flatMap((r) => r.via ?? []);
      leads.forEach((p, k) => this.blocks.setMatrixAt(k, masts.some((m) => aloft(p, m)) ? M4.makeScale(0, 0, 0) : M4.compose(P3.set(...p), Q.identity(), S3.set(0.09, 0.13, 0.09))));
      this.blocks.instanceMatrix.needsUpdate = true;
    }
    return true;
  }

  sailGrid(id) {
    const s = this.sails[id];
    return s ? { nu: s.nu, nv: s.nv, start: s.start, rest: s.rest } : null;
  }

  /** A sail's vertices (nu × nv × 3, row-major from its head): its normals made again. */
  setSail(id, positions) {
    const s = this.sails[id];
    if (!s) return false;
    if (this.sailGone(id)) return this.hideSail(id);
    // (torn: its shreds flap; shot away: its tatters hang from its head row: render/frigateDamage.js)
    s.stamp = this.time;
    if (s.away || s.flaps?.length) {
      if (positions !== s.last) (s.last ??= new Float32Array(positions.length)).set(positions);
      if (s.away) {
        (s.work ??= new Float32Array(positions.length)).set(s.last);
        positions = tatters(s.work, s, this.time, this.wind ?? [0, 0, 0]);
      }
    }
    this.sailMesh.geometry.attributes.position.array.set(positions, s.start * 3);
    this.sailNormals(id);
    if (s.flaps?.length && !s.away) {
      const o = s.start * 3, n = s.nu * s.nv * 3;
      const G = this.sailMesh.geometry.attributes;
      flapShreds(G.position.array.subarray(o, o + n), G.normal.array.subarray(o, o + n), s, this.time);
    }
    this.sailMesh.geometry.attributes.position.needsUpdate = true;
    return true;
  }

  /** Torn sails' shreds and shot-away sails' tatters moving (each frame, near): their last shape again, now. */
  stirTorn() {
    for (const [id, s] of Object.entries(this.sails)) if ((s.away || s.flaps?.length) && !s.asNet && s.last && s.stamp !== this.time && !this.sailGone(id)) this.setSail(id, s.last);
  }

  sailNormals(id) {
    const s = this.sails[id];
    const P = this.sailMesh.geometry.attributes.position.array;
    const N = this.sailMesh.geometry.attributes.normal.array;
    const { nu, nv, start } = s;
    const at = (i, j) => (start + j * nu + i) * 3;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const i0 = at(Math.max(0, i - 1), j), i1 = at(Math.min(nu - 1, i + 1), j);
        const j0 = at(i, Math.max(0, j - 1)), j1 = at(i, Math.min(nv - 1, j + 1));
        const ux = P[i1] - P[i0], uy = P[i1 + 1] - P[i0 + 1], uz = P[i1 + 2] - P[i0 + 2];
        const vx = P[j1] - P[j0], vy = P[j1 + 1] - P[j0 + 1], vz = P[j1 + 2] - P[j0 + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l;
        ny /= l;
        nz /= l;
        const o = at(i, j);
        N[o] = nx;
        N[o + 1] = ny;
        N[o + 2] = nz;
      }
    this.sailMesh.geometry.attributes.normal.needsUpdate = true;
  }

  /**
   * Set or furl a sail (1 set: its rest shape; 0: a square sail rolled up on top of its yard, a
   * headsail handed down its stay to the tack, the spanker brailed in to the mast).
   */
  setSailSet(id, amount) {
    const s = this.sails[id];
    if (!s) return false;
    if (this.sailGone(id)) return this.hideSail(id);
    const S = s.sail;
    const t = Math.max(0, Math.min(1, amount));
    s.set = t;
    const out = new Float32Array(s.rest.length);
    const { nu, nv, rest } = s;
    const Y = S.kind === 'square' ? this.L.yards[S.yard] : null;
    const st = Y ? this.yardState[S.yard] ?? { y: Y.y, brace: 0 } : null;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const o = (j * nu + i) * 3;
        const u = i / (nu - 1);
        const v = j / (nv - 1);
        const R = [rest[o], rest[o + 1], rest[o + 2]];
        let F;
        if (Y) {
          // rolled on the yard's top: each row wound a little further round a roll, fatter in the bunt
          const bunt = 1 + 0.9 * (1 - Math.abs(2 * u - 1)) ** 2;
          const r = (0.1 + 0.12 * v) * bunt;
          const ang = v * Math.PI * 3.2 + 0.3;
          const zc = R[2];
          F = [Y.x + 0.05 + r * Math.cos(ang), st.y + Y.radius * 0.8 + r * (1 + Math.sin(ang)) * 0.7, zc * (0.97 - 0.02 * v)];
        } else if (S.shape === 'triangle') {
          // down the stay to the tack, bunched
          const C = S.corners;
          const k = 0.1 + 0.05 * v;
          F = [C.tack[0] + (R[0] - C.tack[0]) * k, C.tack[1] + (R[1] - C.tack[1]) * k + 0.15 * Math.sin(u * Math.PI), C.tack[2] + (R[2] - C.tack[2]) * k];
        } else {
          // brailed in to the mast along the gaff
          const C = S.corners;
          const lx = C.tack[0] + (C.throat[0] - C.tack[0]) * (1 - v);
          F = [lx - 0.15 - 0.4 * u, R[1] * 0.85 + (C.tack[1] + (C.throat[1] - C.tack[1]) * (1 - v)) * 0.15, R[2] + 0.12 * Math.sin(u * 9)];
        }
        for (let q = 0; q < 3; q++) out[o + q] = F[q] + (R[q] - F[q]) * t;
      }
    return this.setSail(id, out);
  }

  // ---------------------------------------------------------------- guns and port lids

  buildGuns() {
    const L = this.L;
    // the barrel (an 18-pounder; the 8-pounders scaled) and its carriage: their file's (ships/parts/ship-gun), fitted
    // once it is in (fitParts); the barrel's frame at the trunnions, the muzzle along +z
    const nG = L.guns.length;
    this.gunBarrels = instanced(noGeometry(), 'shipIron', nG, 'frigate:gun barrels');
    this.gunCarriages = instancedColoured(noGeometry(true), 'shipPaint', nG, 'frigate:gun carriages');
    this.gunIdx = {};
    this.gunState = {};
    const c = new THREE.Color(1, 1, 1);
    L.guns.forEach((G, k) => {
      this.gunIdx[G.id] = k;
      this.gunBarrels.setColorAt(k, c.setRGB(0.42, 0.42, 0.44));
      this.gunCarriages.setColorAt(k, c.setRGB(1, 1, 1));
      this.setGun(G.id, {});
    });
    this.rig.add(this.gunBarrels, this.gunCarriages);
    // the port lids (the gun deck's): their file's (ships/parts/port-lid: the outer face the band's ochre, inside red),
    // hinged at the head (its pivot)
    this.lidGuns = L.guns.filter((G) => G.deck === 'gun');
    this.lids = instancedColoured(noGeometry(true), 'shipPaint', this.lidGuns.length, 'frigate:port lids');
    this.lidIdx = {};
    this.lidGuns.forEach((G, k) => {
      this.lidIdx[G.id] = k;
      this.lids.setColorAt(k, c.setRGB(1, 1, 1));
      this.setLid(G.id, 1);
    });
    this.rig.add(this.lids);
  }

  /** A gun: run (1 out, 0 in: back by its recoil), elevation (rad, + the muzzle up). */
  setGun(id, { run, elevation } = {}) {
    const G = this.L.guns.find((g) => g.id === id);
    const k = this.gunIdx[id];
    if (!G || k == null) return false;
    const st = (this.gunState[id] ??= { run: 1, elevation: 0 });
    if (run != null) st.run = run;
    if (elevation != null) st.elevation = jointValue(SHIP_JOINTS.guns, elevation);
    const s = Math.sign(G.axis[2]);
    const sc = G.length / BARREL_LENGTH;
    const back = (1 - st.run) * G.recoil;
    const ry = s > 0 ? 0 : Math.PI;
    // the carriage: at its place, back by the recoil
    Q.setFromAxisAngle(UP, ry);
    M4.compose(P3.set(G.at[0], G.at[1], G.at[2] - s * back), Q, S3.set(sc, sc, sc));
    this.gunCarriages.setMatrixAt(k, M4);
    // the barrel: on its trunnions, elevated
    const e = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -st.elevation);
    Q.setFromAxisAngle(UP, ry).multiply(e);
    M4.compose(P3.set(G.trunnion[0], G.trunnion[1], G.trunnion[2] - s * back), Q, S3.set(sc, sc, sc));
    this.gunBarrels.setMatrixAt(k, M4);
    this.gunBarrels.instanceMatrix.needsUpdate = true;
    this.gunCarriages.instanceMatrix.needsUpdate = true;
    return true;
  }

  /** A port's lid: 0 shut, 1 open (swung up and out on its hinge at the port's head). */
  setLid(id, open) {
    const k = this.lidIdx[id];
    if (k == null) return false;
    const G = this.lidGuns[k];
    const s = Math.sign(G.axis[2]);
    const ang = Math.max(0, Math.min(1, open)) * 1.75;
    const h = G.port.lid.hinge;
    Q.setFromAxisAngle(UP, s > 0 ? 0 : Math.PI).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -ang));
    this.lids.setMatrixAt(k, M4.compose(P3.set(h[0], h[1], h[2]), Q, S3.set(1, 1, 1)));
    this.lids.instanceMatrix.needsUpdate = true;
    return true;
  }

  // ---------------------------------------------------------------- the capstan

  buildCapstan() {
    // its drum and head with their hoops and its bars (they turn), the pawls' rim and the pawls (they do not):
    // its file's (ships/parts/capstan), fitted once it is in (fitParts)
    this.capstan = new THREE.Group();
    this.capstan.name = 'frigate:capstan';
    this.capstan.position.set(...(SHIP_JOINTS.capstan?.pivot ?? this.L.capstan.at));
    const own = (key, name) => {
      const m = new THREE.Mesh(noGeometry(true), villageMaterial(key, true));
      m.name = name;
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    };
    this.capstanDrum = own('shipOak', 'frigate:capstan:shipOak');
    this.capstanHoops = own('shipIron', 'frigate:capstan:shipIron');
    this.capstanBars = own('shipWood', 'frigate:capstan bars');
    this.capstan.add(this.capstanDrum, this.capstanHoops, this.capstanBars);
    this.rig.add(this.capstan);
    // (the pawls' rim and the pawls' materials made with the drawing too: merged with what stands still once in)
    for (const key of ['shipOak', 'shipIron']) this.still.mats.has(key) || this.still.mats.set(key, villageMaterial(key, true));
    this.capstanAngle = 0;
  }

  setCapstan(angle, bars = true) {
    this.capstanAngle = angle;
    this.capstan.rotation.y = jointValue(SHIP_JOINTS.capstan, angle);
    this.capstanBars.visible = !!bars;
    this.capstan.updateMatrix();
    this.capstan.updateMatrixWorld(true);
  }

  // ---------------------------------------------------------------- wheel, rudder, tiller

  buildHelm() {
    // the double wheel on its drum, its stands; the rudder on its pintles with the tiller from its head forward in the
    // cabin: their files' (ships/parts/ship-wheel, ships/parts/rudder; fitted once in: fitParts), each about its pivot
    const L = this.L;
    const mesh = (key, name) => {
      const m = new THREE.Mesh(noGeometry(true), villageMaterial(key, true));
      m.name = name;
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    };
    this.wheel = new THREE.Group();
    this.wheel.name = 'frigate:wheel';
    this.wheel.position.set(...(SHIP_JOINTS.wheel?.pivot ?? L.wheel.centre));
    this.wheelMeshes = [mesh('shipOak', 'frigate:wheel:shipOak'), mesh('shipGilt', 'frigate:wheel:shipGilt')];
    this.wheel.add(...this.wheelMeshes);
    this.rig.add(this.wheel);
    const Rd = L.rudder;
    // (about its stock: the joint's line, else the layout's)
    const stock = SHIP_JOINTS.rudder?.stock ?? Rd.axis;
    const a = V(...stock[0]);
    this.rudderAxis = V(...stock[1]).sub(a).normalize();
    this.rudder = new THREE.Group();
    this.rudder.name = 'frigate:rudder';
    this.rudder.position.copy(a);
    this.rudderMeshes = [mesh('shipCopper', 'frigate:rudder:shipCopper'), mesh('shipBlack', 'frigate:rudder:shipBlack'), mesh('shipOak', 'frigate:rudder:shipOak')];
    this.rudder.add(...this.rudderMeshes);
    this.rig.add(this.rudder);
    for (const key of ['shipGilt', 'shipIron']) this.still.mats.has(key) || this.still.mats.set(key, villageMaterial(key, true));
  }

  setWheel(angle) {
    this.wheel.rotation.x = jointValue(SHIP_JOINTS.wheel, angle);
  }

  setRudder(angle) {
    this.rudder.quaternion.setFromAxisAngle(this.rudderAxis, jointValue(SHIP_JOINTS.rudder, angle));
  }

  // ---------------------------------------------------------------- anchors

  buildAnchors() {
    const L = this.L;
    // an anchor in its own frame (its file's, ships/parts/bower-anchor; fitted once it is in: fitParts): the ring at the
    // origin, the shank down -y, the arms in the x-y plane, the stock along z
    this.anchorIron = instanced(noGeometry(), 'shipIron', L.anchors.length, 'frigate:anchors');
    this.anchorStock = instanced(noGeometry(), 'shipOak', L.anchors.length, 'frigate:anchor stocks');
    this.anchorIdx = {};
    L.anchors.forEach((A, k) => {
      this.anchorIdx[A.id] = k;
      this.anchorIron.setColorAt(k, new THREE.Color(0.35, 0.35, 0.36));
      this.anchorStock.setColorAt(k, new THREE.Color(0.8, 0.7, 0.55));
      this.setAnchor(A.id, null);
    });
    this.rig.add(this.anchorIron, this.anchorStock);
  }

  /** The stowed pose: hung from the cathead by its ring, its shank down the bow to the crown. */
  anchorStowed(A) {
    const ring0 = V(...A.anchor.ring);
    const crown = V(...A.anchor.crown);
    const down = crown.clone().sub(ring0).normalize(); // -y of the anchor
    const y = down.clone().negate();
    const out = V(0, 0, Math.sign(A.anchor.ring[2]));
    const x = out.clone().sub(y.clone().multiplyScalar(out.dot(y))).normalize(); // the arms out from the bow
    const z = x.clone().cross(y);
    const m = new THREE.Matrix4().makeBasis(x, y, z);
    // (the shank's length from the ring to the crown, as the layout gives)
    const scale = ring0.distanceTo(crown) / ANCHOR_SHANK;
    m.scale(V(scale, scale, scale)).setPosition(ring0);
    return m;
  }

  setAnchor(id, matrix) {
    const k = this.anchorIdx[id];
    if (k == null) return false;
    const A = this.L.anchors[k];
    const m = matrix ?? this.anchorStowed(A);
    this.anchorIron.setMatrixAt(k, m);
    this.anchorStock.setMatrixAt(k, m);
    this.anchorIron.instanceMatrix.needsUpdate = true;
    this.anchorStock.instanceMatrix.needsUpdate = true;
    return true;
  }

  // ---------------------------------------------------------------- the files' shapes

  /**
   * The gun's, the anchor's and the capstan's shapes from their files (frigateParts), once they are in: the
   * instanced barrels, carriages, anchors and stocks and the capstan's meshes given theirs (their materials made
   * with the drawing: none made late); the pawls' rim and the pawls merged with the rest of what stands still.
   */
  fitParts(P = PARTS) {
    if (this.partsFitted || !P) return false;
    // (and her hull's files: fitted with them)
    if (this.hullBare && !frigateHullFiles({ seed: this.seed })) return false;
    this.partsFitted = true;
    if (this.hullBare) this.rebuildHull(P);
    const give = (m, g) => {
      const q = g.clone();
      q.setAttribute('aGlow', new THREE.InstancedBufferAttribute(new Float32Array(m.count), 1));
      m.geometry.dispose();
      m.geometry = q;
    };
    give(this.gunBarrels, P.barrel);
    give(this.gunCarriages, P.carriage);
    give(this.anchorIron, P.anchorIron);
    give(this.anchorStock, P.anchorStock);
    const own = (m, g) => {
      const q = g.clone();
      q.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(q.attributes.position.count), 1));
      m.geometry.dispose();
      m.geometry = q;
    };
    own(this.capstanDrum, P.drum);
    own(this.capstanHoops, P.hoops);
    own(this.capstanBars, P.bars);
    const [x, y, z] = this.L.capstan.at;
    this.still.add('shipOak', P.rim.clone().translate(x, y, z));
    this.still.add('shipIron', P.pawls.clone().translate(x, y, z));
    // the port lids, the wheel and its stands, the rudder and tiller
    give(this.lids, P.lid);
    own(this.wheelMeshes[0], P.wheel);
    own(this.wheelMeshes[1], P.wheelHubs);
    this.still.add('shipOak', P.wheelStands.clone().translate(...this.L.wheel.centre));
    [P.rudderCopper, P.rudderBlade, P.tiller].forEach((g, k) => own(this.rudderMeshes[k], g));
    // the lanterns: each at its place (a stern lantern scaled to its size, its bracket laid from the taffrail to it)
    const glass = [];
    for (const Lt of this.L.lanterns) {
      const gun = Lt.deck === 'gun', F = gun ? P.gunLantern : P.sternLantern;
      const k = gun ? 1 : Lt.size / F.size;
      const m = new THREE.Matrix4().compose(V(...Lt.at), Q.identity(), S3.set(k, k, k));
      this.still.add(gun ? 'shipIron' : 'shipGilt', F.frame.clone().applyMatrix4(m));
      glass.push(F.glass.clone().applyMatrix4(m));
      if (!gun) this.still.add('shipIron', F.bracket.clone().applyMatrix4(bracketMatrix(Lt, F.size)));
    }
    this.lanternGlass.geometry.dispose();
    this.lanternGlass.geometry = merge(glass);
    if (this.stillBuilt) this.mergeStill();
    unwaiting(this.group);
    return true;
  }

  /** What stands still in the rig merged (again): a mesh a material; a mast gone over the side without its spars, with its stump. */
  mergeStill() {
    for (const o of [...this.rig.children])
      if (o.name?.startsWith('frigate:rig:')) {
        this.rig.remove(o);
        o.geometry.dispose();
      }
    const lost = this.lost ?? new Set();
    const stumps = [...lost].map((q) => this.stumps[q]?.geo).filter(Boolean);
    for (const g of stumps) if (!g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(0.85), 3));
    for (const mesh of this.still.meshes('frigate:rig', lost.size ? (tag) => lost.has(tag) : null, stumps.length ? { shipMast: stumps } : null)) this.rig.add(mesh);
    this.stillBuilt = true;
  }

  // ---------------------------------------------------------------- lanterns and flags

  buildLanterns() {
    // the gun deck's lanterns and the stern's (gilt, six-sided, on iron brackets from the taffrail): their files'
    // (ships/parts/gun-deck-lantern, ships/parts/stern-lantern; fitted once in: fitParts), their frames with what stands
    // still, their glass one mesh
    const gm = matUnique('glass', { color: 0xffe0b0, emissive: 0xffa040, emissiveIntensity: 0.35, rough: 0.15, opacity: 0.8 });
    this.lanternGlass = new THREE.Mesh(noGeometry(), gm);
    this.lanternGlass.name = 'frigate:lantern glass';
    this.lanternGlass.userData.noShadow = true;
    this.rig.add(this.lanternGlass);
    // the stern lantern's light on her quarterdeck, her sails and the sea round her stern (one light a
    // ship, no shadows: lit by night, dark by day; setLanterns)
    const top = this.L.lanterns.find((q) => q.deck !== 'gun');
    if (top) {
      this.lanternLight = new RigPointLight(0xffb468, 0, 22, 1.6);
      this.lanternLight.position.set(top.at[0] + 0.6, top.at[1] - 0.2, top.at[2]);
      this.lanternLight.name = 'frigate:stern lantern';
      this.rig.add(this.lanternLight);
    }
  }

  /** The lanterns lit (their glass glowing: 0.35 by day, ~2.5 at night; the stern lantern's light with it). */
  setLanterns(glow, lit = glow > 1) {
    this.lanternGlass.material.emissiveIntensity = glow;
    if (this.lanternLight) this.lanternLight.intensity = lit ? Math.max(0, glow - 0.35) * 2.6 * (0.94 + 0.06 * Math.sin(this.time * 7.3) * Math.sin(this.time * 3.1)) : 0;
  }

  buildFlags() {
    // the ensign at the gaff's peak (red, yellow, red: the Spanish navy's of 1785), a long pennant from the main topgallant's truck
    const L = this.L;
    const peak = L.spars.gaff.b;
    const flags = [];
    const add = (anchor, w, hgt, nu, nv, colour, kind) => {
      const start = flags.reduce((a, f) => a + f.nu * f.nv, 0);
      flags.push({ anchor, w, h: hgt, nu, nv, colour, start, kind });
    };
    // (her flag's: src/ai/nations.js; the colour at (u along it from the hoist, v down it))
    const N = NATIONS[this.pr.params?.nation ?? 'spain'] ?? NATIONS.spain;
    const flagAt = (fn) => (v, u) => fn(u, v);
    add([peak[0] - 0.1, peak[1] - 0.15, 0], 3.6, 2.4, 10, 7, flagAt(N.ensign), 'ensign');
    const mm = L.masts.find((m) => m.id === 'main');
    add([mm.x - 0.15, mm.parts[2].b[1] - 0.25, 0], 9, 0.4, 16, 3, flagAt(N.pennant), 'pennant');
    this.flagHoist = 1;
    let n = 0;
    for (const f of flags) n += f.nu * f.nv;
    const P = new Float32Array(n * 3), C = new Float32Array(n * 3), idx = [];
    for (const f of flags) {
      for (let j = 0; j < f.nv; j++)
        for (let i = 0; i < f.nu; i++) {
          const k = f.start + j * f.nu + i;
          C.set(f.colour(j / (f.nv - 1), i / (f.nu - 1)), k * 3);
        }
      for (let j = 0; j < f.nv - 1; j++)
        for (let i = 0; i < f.nu - 1; i++) {
          const q = f.start + j * f.nu + i;
          idx.push(q, q + 1, q + f.nu, q + 1, q + f.nu + 1, q + f.nu);
        }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
    geo.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n), 1));
    geo.setIndex(idx);
    this.flags = flags;
    this.flagMesh = new THREE.Mesh(geo, villageMaterial('shipFlag', true));
    this.flagMesh.name = 'frigate:flags';
    cullDynamic(this.flagMesh, { pad: 0.1 }); // (waved on the CPU: the sphere round the cloth as written)
    this.rig.add(this.flagMesh);
    this.flagWind = [-1, 0, 0];
    this.waveFlags(0);
  }

  /** The flags streaming out downwind (dir: the wind's direction in the ship's frame, x and z), flapping. */
  waveFlags(t) {
    const P = this.flagMesh.geometry.attributes.position.array;
    const [dx, , dz] = this.flagWind;
    const l = Math.hypot(dx, dz) || 1;
    const ux = dx / l, uz = dz / l;
    for (const f of this.flags) {
      // (struck: hauled down, the ensign to the taffrail, the colours down the mast: flagHoist 1 → 0)
      const down = (1 - (this.flagHoist ?? 1)) * (f.kind === 'pennant' ? f.anchor[1] - 9 : f.anchor[1] - 8.5);
      // (its mast gone over the side, the colours on it with it: the pennant the main's, the ensign the mizzen's gaff)
      if (this.lost?.has(f.kind === 'pennant' ? 'main' : 'mizzen')) {
        for (let k = f.start * 3; k < (f.start + f.nu * f.nv) * 3; k += 3) (P[k] = f.anchor[0]), (P[k + 1] = -50), (P[k + 2] = f.anchor[2]);
        continue;
      }
      for (let j = 0; j < f.nv; j++)
        for (let i = 0; i < f.nu; i++) {
          const u = i / (f.nu - 1);
          const v = j / (f.nv - 1);
          const k = (f.start + j * f.nu + i) * 3;
          const a = u * f.w;
          const wave = Math.sin(u * 7 - t * 6 + v) * 0.09 * f.w * u * 0.35;
          P[k] = f.anchor[0] + ux * a - uz * wave;
          P[k + 1] = f.anchor[1] - down - v * f.h - u * u * 0.12 * f.w * 0.3;
          P[k + 2] = f.anchor[2] + uz * a + ux * wave;
        }
    }
    this.flagMesh.geometry.attributes.position.needsUpdate = true;
    this.flagMesh.geometry.computeVertexNormals();
  }

  // ---------------------------------------------------------------- level of detail

  frame() {
    const p = this.pr.p ?? [0, 0, 0];
    const a = this.pr.heading ?? 0;
    return { p, c: Math.cos(a), s: Math.sin(a) };
  }

  sphere() {
    if (!this._sph) {
      const c = this.box.getCenter(V());
      const { p, c: cs, s } = this.frame();
      this._sph = { x: p[0] + cs * c.x + s * c.z, y: p[1] + c.y, z: p[2] - s * c.x + cs * c.z, r: this.box.getSize(V()).length() / 2 };
    }
    return this._sph;
  }

  /**
   * The hull built again from its files with the lion and the launch (built before they were in): over the same voxels, with
   * the bare hull's materials (none made late: a material compiling draws plain meanwhile), at its level, as tied.
   */
  rebuildHull(P) {
    const old = this.hull;
    const h = new FrigateHullDrawing(old.pr, old.world, { parts: buildFrigateHull(this.seed, P) ?? new Parts(this.seed), mats: old.mats });
    if (old.world) h.bound = old.bound;
    h.setLevel(old.level);
    // (in the bare hull's place among her children, drawn in the same order)
    const at = this.group.children.indexOf(old.group);
    this.group.remove(old.group);
    this.group.add(h.group);
    if (at >= 0 && at < this.group.children.length - 1) {
      this.group.children.pop();
      this.group.children.splice(at, 0, h.group);
    }
    for (const m of old.meshes ?? []) m.geometry.dispose();
    this.hull = h;
    this.hullBare = false;
    // (her launch looked for again in the new hull: none was found in the bare one, frigateDamage.js launchParts, launchModel)
    this._launchParts = undefined;
    if (this._launchModel === null) this._launchModel = undefined;
  }

  /** 0 everything; 1 no ratlines, lanyards or footropes, the hull's fine detail off, no shadow from the lines; 2 the running rigging, blocks, deadeyes and guns off too. */
  setLevel(lv) {
    if (lv === this.level) return;
    this.level = lv;
    this.hull.setLevel(Math.min(1, lv));
    this.lineMesh.count = this.tierCounts[lv === 0 ? 2 : lv === 1 ? 1 : 0];
    this.lineMesh.castShadow = lv === 0;
    this.blocks.visible = lv < 2;
    this.deadeyeMesh.visible = lv < 2;
    for (const m of [this.gunBarrels, this.gunCarriages]) m.visible = lv < 2;
    this.capstan.visible = lv < 2;
    this.flagMesh.visible = !this.flagsGone;
    this.sailMesh.castShadow = lv < 2;
  }

  /**
   * Drawn on in another place's world (render/props.js FRIGATE_DRAWN: she was carried there with you
   * aboard, src/vehicles/ship/frigateWorld.js carryFrigate): her simulation looked up there again; her hull
   * stays as it is (unbound under way, tied to her voxels again once she is berthed at home).
   */
  rehome(world) {
    if (this.world === world) return;
    this.world = world;
    this._sim = null;
  }

  update(dt = 0) {
    this.time += dt;
    if (!this.partsFitted && PARTS) this.fitParts();
    // (her hull follows her voxels only while she is berthed over them: looked at before it is brought up to them)
    if (this.world?.frigates) hullFollowsBerth(this);
    this.hull.update(dt);
    if (this.world) {
      const S = this.sphere();
      this.setLevel(lod.level(this.lodState, S.x, S.y, S.z, S.r, FRIGATE_LOD));
    }
    if (this.level < 2 && dt > 0) this.waveFlags(this.time);
    // (lit by their piece schedules and the world's light state: sim/lightWhen.js)
    const ctx = worldLampCtx(this.world);
    const gunLit = entryLightOn('ships/parts/gun-deck-lantern', /glass/i, ctx, 'night');
    const sternLit = entryLightOn('ships/parts/stern-lantern', /glass/i, ctx, 'night');
    this.setLanterns(gunLit || sternLit ? 2.55 : 0.35, sternLit);
    // (the great cabin's windows: their own schedule, from their piece light data)
    const cabinLit = entryLightOn('ships/parts/frigate-cabin-light', /glass/i, ctx, 'night');
    const cabin = this.hull.mats?.get('shipCabinGlass|true');
    if (cabin) cabin.emissiveIntensity = cabinLit ? 2.1 : 0.15;
    // (her simulation, when the world has one: her pose, sails, rigging, guns, anchors: render/frigateSail.js)
    if (this.world?.frigates) driveFrigate(this, dt);
    // (her crew, in her frame: render/frigateCrew.js)
    if (this.world?.frigates) driveCrew(this, dt);
  }

  /** A click on it: the ship. */
  pick(ray) {
    return pickObject(ray, this.group, null, null, { kind: 'frigate' });
  }

  /** Draw calls as drawn now (its visible meshes). */
  drawCalls() {
    let n = 0;
    this.group.traverseVisible((o) => {
      if (o.isMesh) n++;
    });
    return n;
  }
}

/** Half the ship's beam at a height (for placing things on its side: re-exported for the tools). */
export const frigateHalfBreadth = halfBreadth;

/** The wet band's shader: the foam where the sea's surface (its waves where she is) meets her side. */
export function wetBandFoam(sh) {
  Object.assign(sh.uniforms, SEA_WAVES);
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWbP;')
    .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWbP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  sh.fragmentShader = sh.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
varying vec3 vWbP;
uniform float uSeaOn;
${OCEAN_RISE_GLSL}
float wbH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wbN(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wbH(i), wbH(i + vec2(1.0, 0.0)), f.x), mix(wbH(i + vec2(0.0, 1.0)), wbH(i + vec2(1.0, 1.0)), f.x), f.y);
}`,
    )
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
if (uSeaOn > 0.5) {
  float wbAbove = vWbP.y - (uLevel + oceanRise(vWbP.xz));
  float wbAlong = vWbP.x * 0.7 + vWbP.z * 0.7;
  // (wet by where the sea is now, not by her still waterline: dark under it and just over it, drying
  // out over half a metre; the white water riding up her side along that line, thick enough to read)
  diffuseColor.a = 0.55 * (1.0 - smoothstep(0.03, 0.6, wbAbove));
  float wbTop = 0.24 + 0.3 * wbN(vec2(wbAlong * 0.9, uTime * 0.8));
  float wbLace = smoothstep(0.3, 0.7, wbN(vec2(wbAlong * 4.0, vWbP.y * 9.0 - uTime * 1.5)) * 0.7 + wbN(vec2(wbAlong * 13.0, vWbP.y * 25.0)) * 0.3);
  float wbF = smoothstep(-0.12, 0.0, wbAbove) * (1.0 - smoothstep(wbTop * 0.45, wbTop, wbAbove)) * mix(0.6, 1.0, wbLace);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 0.96), wbF);
  diffuseColor.a = max(diffuseColor.a, 0.95 * wbF);
}`,
    );
}
