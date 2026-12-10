import * as THREE from 'three';
import { MAT } from '../sim/materials.js';
import { waterAt } from '../sim/shake.js';
import { patchShader } from './shaderPatch.js';
import { mat, matUnique } from './materials.js';
import { cullStatic } from './culling.js';

/**
 * The undersea grounds dressed (the Terrain editor's kelp, sea grass, seaweed and coral, PLAN3 CW):
 * on a bed of them under water, what grows there drawn standing up from it, where the voxels alone
 * were a flat tinted floor that could not be seen from above the surface nor below it.
 *
 *  - kelp: tall ribbons, up to most of the water's depth, swaying slowly in the swell;
 *  - sea grass and seaweed: tufts of short blades, swaying;
 *  - coral: clumps of rounded heads and branches in their colours (pink, orange, ochre, violet).
 *
 *   undersea(world, opts) -> { blades: [{ x, y, z, h, w, yaw, kind }], heads: [{ x, y, z, s, yaw, colour }] }
 *     where they stand (seeded by the place: the same every build); capped (opts.max).
 *   const D = new UnderseaDressing(parent); D.setWorld(world); D.update(time)
 */
const KIND = { kelp: 0, seagrass: 1, seaweed: 1, coral: 2 };
const CORAL_COLOURS = [[0.86, 0.42, 0.48], [0.93, 0.55, 0.25], [0.78, 0.66, 0.34], [0.58, 0.42, 0.7], [0.9, 0.78, 0.62]];
const hash = (a, b, c) => {
  let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

export function undersea(world, { max = 12000 } = {}) {
  const { nx, ny, nz, h, mat, colTop } = world;
  const blades = [], heads = [];
  if (!colTop || !mat) return { blades, heads };
  const ids = new Map([[MAT.kelp, 'kelp'], [MAT.seagrass, 'seagrass'], [MAT.seaweed, 'seaweed'], [MAT.coral, 'coral']].filter(([m]) => m != null));
  if (!ids.size) return { blades, heads };
  for (let cz = 0; cz < nz; cz++)
    for (let cx = 0; cx < nx; cx++) {
      // the bed: the column's highest solid that is not water
      let y = colTop[cx + nx * cz];
      let kind = null;
      for (; y >= 0; y--) {
        const m = mat[cx + nx * (y + ny * cz)];
        if (!m) continue;
        kind = ids.get(m) ?? null;
        if (kind || m !== MAT.water) break;
      }
      if (!kind) continue;
      const x0 = cx * h, z0 = cz * h, bed = (y + 1) * h;
      const wa = waterAt(world, x0 + h / 2, z0 + h / 2);
      if (!wa || wa.y < bed + 0.1) continue;
      const depth = wa.y - bed;
      const r = (k) => hash(cx, cz, k);
      if (kind === 'coral') {
        // (a head or two a column, a few tens of centimetres, not out of the water)
        const n = 1 + (r(1) < 0.5 ? 1 : 0);
        for (let k = 0; k < n && heads.length < max; k++)
          heads.push({ x: x0 + h * r(2 + k), y: bed - 0.02, z: z0 + h * r(4 + k), s: Math.min(depth * 0.8, 0.18 + 0.3 * r(6 + k)), yaw: r(8 + k) * 6.283, colour: CORAL_COLOURS[Math.floor(r(10 + k) * CORAL_COLOURS.length)], branchy: r(12 + k) < 0.45 });
      } else {
        const kelp = kind === 'kelp';
        const n = kelp ? (r(1) < 0.6 ? 1 : 2) : 3 + Math.floor(r(1) * 3);
        for (let k = 0; k < n && blades.length < max; k++) {
          const bh = kelp ? Math.min(depth * (0.82 + 0.15 * r(20 + k)), 6) : Math.min(depth * 0.9, 0.25 + 0.4 * r(20 + k));
          blades.push({ x: x0 + h * r(30 + k), y: bed - 0.02, z: z0 + h * r(40 + k), h: bh, w: kelp ? 0.09 + 0.06 * r(50 + k) : 0.025 + 0.015 * r(50 + k), yaw: r(60 + k) * 6.283, kind: KIND[kind] });
        }
      }
    }
  return { blades, heads };
}

const SWAY_HEAD = 'uniform float uSeaT;\nattribute vec4 aBlade;\n'; // x: sway phase, y: kind (0 kelp, 1 grass), z, w: unused
// (bent along its length by a slow swell back and forth, more at its tip; kelp's long sweep, grass quicker)
const SWAY_GLSL = `
{
  float t = clamp(position.y, 0.0, 1.0);
  float kelp = 1.0 - aBlade.y;
  float sw = sin(uSeaT * mix(1.6, 0.55, kelp) + aBlade.x) * mix(0.18, 0.5, kelp) + 0.25 * sin(uSeaT * 1.3 + aBlade.x * 2.7 + t * 3.0) * kelp;
  transformed.x += sw * t * t;
  transformed.z += 0.4 * sw * t * t * cos(aBlade.x);
}`;

export class UnderseaDressing {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'undersea dressing';
    parent.add(this.group);
    this.uniforms = { uSeaT: { value: 0 } };
    // a blade: a ribbon of 6 rows, 1 m high, 1 m wide (scaled per instance), its foot at 0
    const g = new THREE.PlaneGeometry(1, 1, 1, 6).translate(0, 0.5, 0);
    this.bladeGeo = g;
    this.bladeMat = matUnique('foliage', { color: 0xffffff, rough: 0.7, side: THREE.DoubleSide, rain: 0 });
    patchShader(this.bladeMat, 'underseaDressing:87', (sh) => {
      Object.assign(sh.uniforms, this.uniforms);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + SWAY_HEAD).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + SWAY_GLSL);
    });
    this.bladeMat.customProgramCacheKey = () => 'undersea-blade-v1';
    // a coral head: a lumpy rounded mound; a branchy one: a few stubby fingers
    this.headGeo = new THREE.IcosahedronGeometry(0.5, 1).scale(1, 0.7, 1).translate(0, 0.3, 0);
    {
      const p = this.headGeo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const k = 1 + 0.18 * Math.sin(p.getX(i) * 13 + p.getZ(i) * 7) * Math.sin(p.getY(i) * 11);
        p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
      }
      this.headGeo.computeVertexNormals();
    }
    const fingers = [];
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const f = new THREE.CylinderGeometry(0.05, 0.09, 0.8 + 0.2 * (k % 2), 6).translate(0, 0.4, 0);
      f.rotateZ(k ? 0.45 : 0).rotateY(a);
      fingers.push(f);
    }
    this.branchGeo = mergeList(fingers);
    this.coralMat = mat('organic', { color: 0xffffff, rough: 0.85, rain: 0 });
    this.meshes = [];
  }

  setWorld(world) {
    this.clear();
    this.world = world;
    if (!world) return;
    const { blades, heads } = undersea(world);
    this.stats = { blades: blades.length, heads: heads.length };
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    if (blades.length) {
      const geo = this.bladeGeo.clone();
      const a = new Float32Array(blades.length * 4);
      blades.forEach((b, k) => ((a[k * 4] = b.yaw * 3.1 + b.x * 0.7), (a[k * 4 + 1] = b.kind)));
      geo.setAttribute('aBlade', new THREE.InstancedBufferAttribute(a, 4));
      const M = new THREE.InstancedMesh(geo, this.bladeMat, blades.length);
      blades.forEach((b, k) => {
        M.setMatrixAt(k, m.compose(p.set(b.x, b.y, b.z), q.setFromAxisAngle(up, b.yaw), s.set(b.w, b.h, 1)));
        // kelp olive-brown, sea grass green
        c.setRGB(...(b.kind === 0 ? [0.36, 0.3, 0.1] : [0.2, 0.42, 0.14]));
        c.multiplyScalar(0.8 + 0.4 * hash(k, 3, 9));
        M.setColorAt(k, c);
      });
      cullStatic(M, 1.5); // (the blades sway at their tips in the shader)
      this.add(M);
    }
    for (const branchy of [false, true]) {
      const list = heads.filter((H) => H.branchy === branchy);
      if (!list.length) continue;
      const M = new THREE.InstancedMesh(branchy ? this.branchGeo : this.headGeo, this.coralMat, list.length);
      list.forEach((H, k) => {
        M.setMatrixAt(k, m.compose(p.set(H.x, H.y, H.z), q.setFromAxisAngle(up, H.yaw), s.setScalar(H.s * (branchy ? 1.2 : 1))));
        M.setColorAt(k, c.setRGB(...H.colour));
      });
      cullStatic(M, 0.3);
      this.add(M);
    }
  }

  add(M) {
    M.castShadow = false;
    M.receiveShadow = true;
    this.group.add(M);
    this.meshes.push(M);
  }

  update(time) {
    this.uniforms.uSeaT.value = time % 600;
  }

  clear() {
    for (const M of this.meshes) {
      this.group.remove(M);
      if (M.geometry !== this.headGeo && M.geometry !== this.branchGeo) M.geometry.dispose();
      M.dispose();
    }
    this.meshes = [];
  }
}

function mergeList(list) {
  let n = 0;
  for (const g of list) n += g.index ? g.index.count : g.attributes.position.count;
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3);
  let o = 0;
  for (const g0 of list) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    pos.set(g.attributes.position.array, o * 3);
    nrm.set(g.attributes.normal.array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  return out;
}
