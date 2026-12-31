import * as THREE from 'three';
import { patchShader } from './shaderPatch.js';

/**
 * A shore's small things (world.shore: tools/authoring/lands/beach.js beachShore), each kind one instanced mesh:
 *  - marram grass on the dunes: tufts of long, narrow, arching blades (grey-green, straw at the
 *    root, some dead and yellow), bending downwind and springing back in the gusts that roll over
 *    the dunes (the trees' wind: render/trees.js windU);
 *  - wrack along the tide line: clumps of dark seaweed ribbons lying on the sand;
 *  - shells by it: small ribbed domes, white, cream, pink, mussel blue.
 * One material for the three (one shader program: lit as the scene is, fogged), the bending by a
 * vertex's share of it (aBend: 0 at a blade's root .. 1 at its tip, 0 for what lies still).
 *
 * By the graphics quality (render/quality.js `shore`): how many of them are drawn (a quarter at
 * the lowest), how many blades a tuft has (10, 16, or 24 at ultra, where they also cast shadows).
 */

function rnd(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function geometryOf(pos, nor, col, bend, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aBend', new THREE.Float32BufferAttribute(bend, 1));
  g.setIndex(idx);
  return g;
}

/** A tuft of marram 1 m high: n blades from one root, the outer ones leaning out and arching over. */
export function marramTuft(n, seed = 7) {
  const R = rnd(seed);
  const pos = [], nor = [], col = [], bend = [], idx = [];
  const SEG = 4;
  for (let b = 0; b < n; b++) {
    const a = R() * Math.PI * 2;
    const lean = 0.12 + 0.75 * R() * R() + (b % 3 === 0 ? 0.2 : 0);
    const len = 0.62 + 0.38 * R();
    const wid = 0.011 + 0.008 * R();
    const r0 = 0.02 + 0.07 * R();
    const dead = R() < 0.22;
    const dx = Math.cos(a), dz = Math.sin(a);
    const v0 = pos.length / 3;
    for (let k = 0; k <= SEG; k++) {
      const t = k / SEG;
      const rad = r0 + lean * len * t ** 1.5;
      const y = len * t * (1 - 0.38 * lean * t);
      const w = wid * (1 - t ** 1.6) + 0.0015;
      for (const side of [-1, 1]) {
        pos.push(dx * rad - dz * w * side, y, dz * rad + dx * w * side);
        // (lit from above mostly: a blade's two faces are one colour, as thin grass is)
        const nl = Math.hypot(dx * 0.45, 1, dz * 0.45);
        nor.push((dx * 0.45) / nl, 1 / nl, (dz * 0.45) / nl);
        const c = dead ? [0.82, 0.74, 0.46] : t < 0.25 ? [0.7, 0.64, 0.4] : t < 0.8 ? [0.5, 0.6, 0.4] : [0.72, 0.75, 0.5];
        const sh = 0.75 + 0.25 * t; // (darker down in the tuft)
        col.push(c[0] * sh, c[1] * sh, c[2] * sh);
        bend.push(t * len);
      }
    }
    for (let k = 0; k < SEG; k++) {
      const q = v0 + k * 2;
      idx.push(q, q + 1, q + 3, q, q + 3, q + 2);
    }
  }
  return geometryOf(pos, nor, col, bend, idx);
}

/** A clump of wrack, 1 m across: ribbons of seaweed lying over one another on the sand. */
export function wrackClump(seed = 3) {
  const R = rnd(seed);
  const pos = [], nor = [], col = [], bend = [], idx = [];
  const SEG = 5;
  for (let b = 0; b < 9; b++) {
    let a = R() * Math.PI * 2;
    let x = (R() - 0.5) * 0.5, z = (R() - 0.5) * 0.5;
    const len = 0.35 + 0.5 * R();
    const wid = 0.035 + 0.05 * R();
    const lift = 0.015 + 0.05 * R();
    const c = R() < 0.25 ? [0.2, 0.13, 0.07] : [0.17 + 0.1 * R(), 0.16 + 0.08 * R(), 0.06];
    const v0 = pos.length / 3;
    for (let k = 0; k <= SEG; k++) {
      const t = k / SEG;
      const dx = Math.cos(a), dz = Math.sin(a);
      const y = lift * Math.sin(t * Math.PI) * (0.6 + 0.4 * Math.sin(t * 9 + b)) + 0.004 * b;
      const w = wid * (0.5 + Math.sin(t * Math.PI) * 0.6);
      for (const side of [-1, 1]) {
        pos.push(x - dz * w * side, y, z + dx * w * side);
        nor.push(0, 1, 0);
        const sh = 0.8 + 0.4 * R();
        col.push(c[0] * sh, c[1] * sh, c[2] * sh);
        bend.push(0);
      }
      x += (dx * len) / SEG;
      z += (dz * len) / SEG;
      a += (R() - 0.5) * 1.3;
    }
    for (let k = 0; k < SEG; k++) {
      const q = v0 + k * 2;
      idx.push(q, q + 1, q + 3, q, q + 3, q + 2);
    }
  }
  return geometryOf(pos, nor, col, bend, idx);
}

/** A shell 1 m long (a cockle's half: a ribbed dome, its hinge at one end). */
export function shellDome() {
  const pos = [], nor = [], col = [], bend = [], idx = [];
  const NA = 9, NR = 3;
  pos.push(0, 0.42, -0.1);
  nor.push(0, 1, 0);
  col.push(1, 1, 1);
  bend.push(0);
  for (let r = 1; r <= NR; r++)
    for (let k = 0; k < NA; k++) {
      const a = (k / NA) * Math.PI * 2, t = r / NR;
      const y = 0.42 * Math.cos((t * Math.PI) / 2);
      const x = Math.cos(a) * 0.42 * t, z = Math.sin(a) * 0.5 * t - 0.1 * (1 - t);
      pos.push(x, y, z);
      const nl = Math.hypot(x, 0.45, z) || 1;
      nor.push(x / nl, 0.45 / nl, z / nl);
      const rib = k % 2 ? 0.8 : 1; // (its ribs: every other ray darker)
      col.push(rib, rib, rib);
      bend.push(0);
    }
  for (let k = 0; k < NA; k++) idx.push(0, 1 + ((k + 1) % NA), 1 + k);
  for (let r = 1; r < NR; r++)
    for (let k = 0; k < NA; k++) {
      const a = 1 + (r - 1) * NA + k, b = 1 + (r - 1) * NA + ((k + 1) % NA), c = a + NA, d = b + NA;
      idx.push(a, b, d, a, d, c);
    }
  return geometryOf(pos, nor, col, bend, idx);
}

/**
 * A log of driftwood, 1 m long and 1 m thick (scaled to its length and radius): bleached silver-grey,
 * its bark long gone, the grain standing out in dark cracks along it; a little bent, thicker at its
 * root end (a flared, broken stump of roots) than at its top (snapped off, splintered), a branch's
 * stub. Its axis along x, centred.
 */
export function driftLog(seed = 5) {
  const R = rnd(seed);
  const pos = [], nor = [], col = [], bend = [], idx = [];
  const NL = 10, NA = 9;
  const bendY = (R() - 0.5) * 0.25, bendZ = (R() - 0.5) * 0.5;
  const cracks = Array.from({ length: NA }, () => R() < 0.4);
  for (let i = 0; i <= NL; i++) {
    const t = i / NL;
    const x = t - 0.5;
    // (thick at the root, flaring; tapering to the top)
    const rr = 0.42 * (1.15 - 0.45 * t) * (1 + 0.35 * Math.max(0, 0.12 - t) / 0.12);
    const cy = bendY * Math.sin(t * Math.PI), cz = bendZ * Math.sin(t * Math.PI);
    for (let k = 0; k < NA; k++) {
      const a = (k / NA) * Math.PI * 2;
      // (worn lumpy: knots and the grain's ridges; the top's end splintered)
      const lump = 1 + 0.08 * Math.sin(a * 3 + i * 1.7 + seed) + (i === NL ? (R() - 0.5) * 0.5 : 0);
      const r = rr * lump;
      const ny = Math.cos(a), nz = Math.sin(a);
      pos.push(x + (i === NL ? (R() - 0.3) * 0.08 : 0), cy + ny * r, cz + nz * r);
      nor.push(0, ny, nz);
      const g = 0.55 + 0.1 * R() + 0.06 * Math.sin(t * 7 + k);
      const dark = cracks[k] ? 0.55 : 1;
      col.push(g * 1.02 * dark, g * dark, g * 0.92 * dark);
      bend.push(0);
    }
  }
  for (let i = 0; i < NL; i++)
    for (let k = 0; k < NA; k++) {
      const a = i * NA + k, b = i * NA + ((k + 1) % NA), c = a + NA, d = b + NA;
      idx.push(a, c, d, a, d, b);
    }
  // its ends closed: a fan each (the root's end grey, the top's raw and paler)
  for (const [i, sx, g] of [[0, -1, 0.5], [NL, 1, 0.72]]) {
    const c = pos.length / 3;
    const x = i / NL - 0.5;
    pos.push(x + sx * 0.03, bendY * Math.sin((i / NL) * Math.PI), bendZ * Math.sin((i / NL) * Math.PI));
    nor.push(sx, 0, 0);
    col.push(g, g * 0.97, g * 0.88);
    bend.push(0);
    for (let k = 0; k < NA; k++) {
      const a = i * NA + k, b = i * NA + ((k + 1) % NA);
      if (sx < 0) idx.push(c, b, a);
      else idx.push(c, a, b);
    }
  }
  // a branch's stub, out and up from a third of the way along
  const v0 = pos.length / 3;
  const bx = -0.15, by = bendY * 0.85, bz = bendZ * 0.85;
  for (let j = 0; j <= 2; j++) {
    const t = j / 2;
    const rr = 0.2 * (1 - 0.5 * t);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      pos.push(bx + 0.18 * t + Math.cos(a) * rr * 0.5, by + 0.25 + 0.55 * t, bz + 0.35 * t + Math.sin(a) * rr);
      nor.push(Math.cos(a), 0.3, Math.sin(a));
      const g = 0.5 + 0.08 * t;
      col.push(g, g * 0.97, g * 0.9);
      bend.push(0);
    }
  }
  for (let j = 0; j < 2; j++)
    for (let k = 0; k < 6; k++) {
      const a = v0 + j * 6 + k, b = v0 + j * 6 + ((k + 1) % 6), c = a + 6, d = b + 6;
      idx.push(a, c, d, a, d, b);
    }
  return geometryOf(pos, nor, col, bend, idx);
}

const SHELL_TINTS = [[0.95, 0.93, 0.88], [0.92, 0.85, 0.72], [0.9, 0.72, 0.68], [0.28, 0.3, 0.42], [0.85, 0.62, 0.42], [0.97, 0.96, 0.94]];

/** How many of n things are drawn at a shore detail d (render/quality.js `shore`), and a tuft's blades. */
export const shoreShare = (n, d) => Math.round(n * Math.max(0, Math.min(1, d)));
export const tuftBlades = (d) => (d > 1.1 ? 24 : d >= 1 ? 16 : 10);

export class ShoreRenderer {
  /** windU: the trees' wind uniforms (uTime, uWindStr, uWindDir: render/trees.js). */
  constructor(root, windU) {
    this.root = root;
    this.detail = 1;
    this.meshes = [];
    const U = windU ?? { uTime: { value: 0 }, uWindStr: { value: 0.2 }, uWindDir: { value: new THREE.Vector2(1, 0) } };
    this.material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    patchShader(this.material, 'shore:224', (sh) => {
      sh.uniforms.uTime = U.uTime;
      sh.uniforms.uWindStr = U.uWindStr;
      sh.uniforms.uWindDir = U.uWindDir;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime, uWindStr;\nuniform vec2 uWindDir;\nattribute float aBend;')
        .replace(
          '#include <project_vertex>',
          `vec4 mvPosition = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
mvPosition = instanceMatrix * mvPosition;
// (a blade bends downwind by the square of its height: the gusts roll over the dunes)
vec2 sr = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
float sg = 0.65 + 0.35 * sin(dot(sr, uWindDir) * 0.45 - uTime * 1.9) + 0.18 * sin(sr.x * 2.1 + uTime * 3.3) * sin(sr.y * 1.7 - uTime * 2.7);
float sb = (uWindStr * sg * 0.55 + 0.03 * sin(uTime * 4.1 + sr.x * 5.0 + sr.y * 3.0)) * aBend * aBend * length(instanceMatrix[1].xyz);
mvPosition.xz += uWindDir * sb;
mvPosition.y -= 0.4 * sb * aBend * uWindStr;
#endif
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`,
        );
      // (a blade is lit the same from both its faces: thin grass, not a sheet with a dark back)
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
    });
    this.material.customProgramCacheKey = () => 'shore-v2';
  }

  setWorld(world) {
    this.world = world;
    this.build();
  }

  /** The graphics quality's shore detail (0.25 .. 1.3). */
  setDetail(d) {
    if (d === this.detail) return;
    const blades = tuftBlades(this.detail) !== tuftBlades(d);
    this.detail = d;
    if (blades) this.build();
    else this.apply();
  }

  clear() {
    for (const m of this.meshes) {
      this.root.remove(m);
      m.geometry.dispose();
      m.dispose();
    }
    this.meshes = [];
  }

  build() {
    this.clear();
    const S = this.world?.shore;
    if (!S) return;
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), SC = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), C = new THREE.Color();
    const make = (list, geo, each) => {
      if (!list?.length) return geo.dispose();
      const mesh = new THREE.InstancedMesh(geo, this.material, list.length);
      // (in an order of their own, so a share of them thins the whole shore evenly)
      const order = list.map((q, k) => [Math.sin(q[0] * 12.9898 + q[2] * 78.233 + k) * 43758.5453, q]).sort((a, b) => (a[0] - Math.floor(a[0])) - (b[0] - Math.floor(b[0])));
      order.forEach(([, q], k) => {
        const r = Math.abs(Math.sin(q[4] * 91.7 + q[0]));
        each(q, r, SC, C);
        M.compose(V.set(q[0], q[1], q[2]), Q.setFromAxisAngle(UP, q[4]), SC);
        mesh.setMatrixAt(k, M);
        mesh.setColorAt(k, C);
      });
      mesh.userData.all = list.length;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      this.root.add(mesh);
      this.meshes.push(mesh);
      return mesh;
    };
    this.tufts = make(S.marram, marramTuft(tuftBlades(this.detail)), (q, r, sc, c) => {
      sc.set(q[3] * (0.85 + 0.4 * r), q[3], q[3] * (0.85 + 0.4 * r));
      c.setRGB(0.88 + 0.24 * r, 0.9 + 0.2 * r, 0.85 + 0.2 * r);
    });
    make(S.wrack, wrackClump(), (q, r, sc, c) => {
      sc.set(q[3] * 1.5, q[3] * 1.3, q[3] * 1.5);
      c.setRGB(0.65 + 0.3 * r, 0.7 + 0.3 * r, 0.65 + 0.3 * r);
    });
    make(S.shells, shellDome(), (q, r, sc, c) => {
      sc.set(q[3], q[3], q[3]);
      const t = SHELL_TINTS[Math.floor(r * 5.99)];
      c.setRGB(t[0], t[1], t[2]);
    });
    // driftwood (tools/authoring/lands/beach.js: [x, y, z, length, turn, radius], its axis's middle)
    make(S.drift, driftLog(), (q, r, sc, c) => {
      sc.set(q[3], (q[5] ?? 0.12) * 2, (q[5] ?? 0.12) * 2);
      c.setRGB(0.95 + 0.12 * r, 0.95 + 0.1 * r, 0.95 + 0.08 * r);
    });
    this.apply();
  }

  apply() {
    for (const m of this.meshes) {
      m.count = shoreShare(m.userData.all, this.detail);
      m.castShadow = m === this.tufts && this.detail > 1.1;
    }
  }
}
