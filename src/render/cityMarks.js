import * as THREE from 'three';
import { CROSS_W } from '../city/streets.js';

/**
 * A city's road markings as decals (phase AV): the city's grid is a metre, far too coarse for
 * a line 12 cm wide (models/cityStreets.js draws its markings as voxels only on a fine grid), so
 * they are drawn here over the carriageways from the streets (src/city/streets.js, world.city.S):
 * the centre line (dashed on a street, a double solid one on an avenue), the lane lines between
 * lanes going the same way (dashed), the edge lines, a stop line across each lane coming into a
 * junction, and a zebra at each crossing. Thin quads just over the road (its height from the
 * world's columns), one mesh, worn white paint (a noise in its alpha: scuffed where the wheels go).
 *
 *   const M = new CityMarks(parent); M.update(world)   (each frame: builds once a city is there)
 */
const DASH = 3, GAP = 5; // a street's centre and lane lines (m)
const LINE = 0.12; // a line's width (m)

export class CityMarks {
  constructor(parent) {
    this.parent = parent;
    this.mesh = null;
    this.built = null; // the city it was built for
    this.material = new THREE.MeshStandardMaterial({ color: 0xe8e6dc, roughness: 0.62, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.material.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMkP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMkP = (modelMatrix * vec4(position, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vMkP;
float mkH(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float mkN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mkH(i), mkH(i + vec2(1, 0)), f.x), mix(mkH(i + vec2(0, 1)), mkH(i + vec2(1, 1)), f.x), f.y); }`,
        )
        .replace(
          '#include <alphamap_fragment>',
          `#include <alphamap_fragment>
{
  // worn paint: patchy over metres, flecked close up, grimy
  float n = mkN(vMkP.xz * 0.7) * 0.6 + mkN(vMkP.xz * 9.0) * 0.3 + mkN(vMkP.xz * 41.0) * 0.1;
  diffuseColor.a *= smoothstep(0.18, 0.5, n) * 0.92;
  diffuseColor.rgb *= 0.86 + 0.14 * mkN(vMkP.xz * 3.0);
}`,
        );
    };
  }

  update(world) {
    const city = world?.city;
    if (!city?.S || this.built === city) return;
    this.build(world, city);
  }

  build(world, city) {
    this.dispose();
    this.built = city;
    const S = city.S;
    const { nx, nz, h, colTop } = world;
    const pos = [];
    const yAt = (x, z) => {
      const i = Math.floor(x / h), k = Math.floor(z / h);
      if (i < 0 || k < 0 || i >= nx || k >= nz) return S.y + h;
      return (colTop[i + nx * k] + 1) * h + 0.012;
    };
    // a quad: centred at (cx, cz), long along (ux, uz) by len, wide across by wid
    const quad = (cx, cz, ux, uz, len, wid) => {
      const lx = (ux * len) / 2, lz = (uz * len) / 2, wx = (-uz * wid) / 2, wz = (ux * wid) / 2;
      const y = yAt(cx, cz);
      const c = [
        [cx - lx - wx, cz - lz - wz],
        [cx + lx - wx, cz + lz - wz],
        [cx + lx + wx, cz + lz + wz],
        [cx - lx + wx, cz - lz + wz],
      ];
      for (const q of [0, 2, 1, 0, 3, 2]) pos.push(c[q][0], y, c[q][1]);
    };
    // a line along an edge at offset o from its middle, from s0 to s1 (m along), dashed or solid
    const line = (e, A, o, s0, s1, dashed, wid = LINE) => {
      if (s1 - s0 < 0.5) return;
      const px = -e.uz, pz = e.ux;
      if (!dashed) {
        const sm = (s0 + s1) / 2;
        quad(A.x + e.ux * sm + px * o, A.z + e.uz * sm + pz * o, e.ux, e.uz, s1 - s0, wid);
        return;
      }
      for (let s = s0; s < s1; s += DASH + GAP) {
        const t = Math.min(s1, s + DASH);
        const sm = (s + t) / 2;
        quad(A.x + e.ux * sm + px * o, A.z + e.uz * sm + pz * o, e.ux, e.uz, t - s, wid);
      }
    };
    const trimOf = (n, e) => (n.deg >= 3 ? n.trim?.get(e.i) ?? 0 : 0);
    for (const e of S.edges) {
      const A = S.nodes[e.a], B = S.nodes[e.b];
      const ta = trimOf(A, e), tb = trimOf(B, e);
      const s0 = ta, s1 = e.len - tb;
      const avenue = e.kind === 'avenue';
      // the centre line
      if (avenue) for (const o of [-0.16, 0.16]) line(e, A, o, s0, s1, false);
      else line(e, A, 0, s0, s1, true);
      // between the lanes going the same way
      for (let k = 1; k < e.perDir; k++) for (const sg of [-1, 1]) line(e, A, sg * k * e.laneW, s0, s1, true);
      // the edges
      for (const sg of [-1, 1]) line(e, A, sg * (e.halfW - 0.3), s0, s1, false);
      // stop lines: across the lanes coming in (traffic keeps right: into b on the + side of the
      // edge's perpendicular (-uz, ux), into a on the - side), a little back from the crossing
      const px = -e.uz, pz = e.ux;
      if (B.deg >= 3) {
        const s = e.len - tb + 0.25;
        const o = e.halfW / 2;
        quad(A.x + e.ux * s + px * o, A.z + e.uz * s + pz * o, px, pz, e.halfW - 0.3, 0.35);
      }
      if (A.deg >= 3) {
        const s = ta - 0.25;
        const o = e.halfW / 2;
        quad(A.x + e.ux * s - px * o, A.z + e.uz * s - pz * o, px, pz, e.halfW - 0.3, 0.35);
      }
      // the zebras: at each junction's crossing, stripes along the road across its width
      for (const [N, sg, base] of [[A, 1, 0], [B, -1, e.len]]) {
        if (N.deg < 3) continue;
        const cw = N.cw?.get(e.i);
        if (!(cw > 0)) continue;
        const s = base + sg * cw;
        for (let o = -e.halfW + 0.55; o < e.halfW - 0.4; o += 1.0) quad(A.x + e.ux * s + px * o, A.z + e.uz * s + pz * o, e.ux, e.uz, CROSS_W - 0.4, 0.5);
      }
    }
    if (!pos.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const n = new Float32Array(pos.length);
    for (let i = 1; i < n.length; i += 3) n[i] = 1;
    geo.setAttribute('normal', new THREE.BufferAttribute(n, 3));
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.name = 'cityMarks';
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 1;
    this.parent.add(this.mesh);
  }

  dispose() {
    if (!this.mesh) return;
    this.parent.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh = null;
    this.built = null;
  }
}
