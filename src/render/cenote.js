import * as THREE from 'three';
import { mat } from './materials.js';
import { LIVE } from './quality.js';
import { cullStatic } from './culling.js';
import { setWaterCenote } from './waterSurface.js';
import { cenoteSites } from '../sim/cenote.js';

/**
 * A cenote drawn (PLAN3 EZ; world/gen/terrain/cenote.js builds it, sim/cenote.js steps its weather): what the
 * voxels and the shared renderers do not already draw.
 *
 *  - The roots and vines hanging from its rim (sim/cenote.js cenoteSites: the same sites the drops fall
 *    from): roots as tapering cords down to the water and into it, vines thinner with leaves along
 *    them; one mesh, its bounds its own (render/culling.js cullStatic); glossier while the walls are wet.
 *  - The pours over the lip while it rains (C.wx.streams): a thin fall at each low place of the rim,
 *    from the lip to the pool, as wide as its water (two crossed ribbons, streaked, falling); one mesh,
 *    one draw; hidden while nothing runs.
 *  - The sun in its water (render/waterSurface.js setWaterCenote): where its patch lies on the pool's
 *    floor, the caustics in it; the flooded passage dark between its ends.
 * The pool's surface is the sea's (render/ocean.js), the rings on it the shared wave field's, the
 * drops off the roots the weather's (render/rain.js: w.drips), the mist and the sun's shafts in it the
 * media pass's (render/media.js: its zone), the splash of a jump the shared splash, the bubbles the
 * shared bubbles.
 *
 * By tier (render/quality.js `cenote`): 0 four in ten of what hangs, no pours; 1 six in ten, 3 pours;
 * 2 all that hangs, 6 pours; 3 all 8 pours. A frame's cost: two draws at most (≈ 2.4 k triangles for
 * what hangs, 320 for the pours) and three uniforms; nothing is rebuilt after setWorld.
 */
export const CENOTE_TIERS = { hang: [0.4, 0.6, 1, 1], pours: [0, 3, 6, 8] };
const POUR_SEG = 10;
const MAX_POURS = 8;

const VERT = /* glsl */ `
attribute float aK;
attribute vec2 aUv;
uniform float uFlow[${MAX_POURS}];
uniform float uTime;
varying vec2 vUv;
varying float vF;
#include <common>
#include <fog_pars_vertex>
void main() {
  float f = uFlow[int(aK + 0.5)];
  vF = f;
  vUv = aUv;
  // (as wide as its water: a litre a second ~12 cm; none: folded away)
  float wd = f > 0.0005 ? 0.025 + 0.1 * sqrt(f) : 0.0;
  vec3 p = position + normal * (aUv.x - 0.5) * wd * (1.0 + 0.9 * aUv.y);
  // (it breaks up as it falls: a little sway, more lower down)
  p.xz += normal.zx * vec2(1.0, -1.0) * sin(uTime * 7.0 + aK * 3.1 + aUv.y * 9.0) * 0.012 * aUv.y;
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uCol;
varying vec2 vUv;
varying float vF;
#include <common>
#include <fog_pars_fragment>
float pH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float pN(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(pH(i), pH(i + vec2(1.0, 0.0)), f.x), mix(pH(i), pH(i + vec2(0.0, 1.0)), f.x) * 0.0 + mix(pH(i + vec2(0.0, 1.0)), pH(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  if (vF <= 0.0005) discard;
  // streaks running down it, faster lower (it falls), torn into drops towards its foot
  float y = vUv.y * (3.0 + 5.0 * vUv.y) - uTime * 3.2;
  float st = pN(vec2(vUv.x * 5.0, y * 2.2)) * 0.65 + pN(vec2(vUv.x * 11.0, y * 5.0)) * 0.35;
  float edge = smoothstep(0.0, 0.3, vUv.x) * smoothstep(1.0, 0.7, vUv.x);
  float torn = mix(1.0, smoothstep(0.35, 0.75, st), smoothstep(0.25, 1.0, vUv.y));
  float a = edge * torn * (0.35 + 0.55 * st) * min(1.0, 0.45 + 2.5 * sqrt(vF));
  if (a < 0.02) discard;
  gl_FragColor = vec4(uCol * (0.75 + 0.5 * st), a);
  #include <fog_fragment>
}`;

/** The geometry of what hangs from a cenote's rim: tapering cords, leaves along the vines. { geometry, tris, order (the hangers, roots first) }. */
export function hangerGeometry(C) {
  const S = cenoteSites(C);
  const pos = [], col = [], nor = [], idx = [];
  // (roots first, then vines: a lower tier draws the first share of them)
  const order = [...S.hangers].sort((a, b) => (a.kind === b.kind ? a.seed - b.seed : a.kind === 'root' ? -1 : 1));
  const ends = [];
  const SIDES = 4;
  for (const H of order) {
    const n = Math.max(4, Math.ceil(H.len / 0.4));
    const base = pos.length / 3;
    const root = H.kind === 'root';
    const c0 = root ? [0.3, 0.22, 0.14] : [0.17, 0.27, 0.1];
    // (out from the wall a little, swaying aside on its way down: no two alike)
    const rx = Math.cos(H.a), rz = Math.sin(H.a);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const y = H.top - H.len * t;
      const wob = Math.sin(t * (3 + 5 * H.seed) + H.seed * 20) * (root ? 0.16 : 0.09) * t + Math.sin(t * 13 + H.seed * 7) * (root ? 0.04 : 0.02);
      const out = -0.06 * Math.sin(Math.PI * Math.min(1, t * 1.5)) * (0.5 + H.seed);
      const cx = H.x + rx * out - rz * wob, cz = H.z + rz * out + rx * wob;
      const r = H.thick * (1 - 0.62 * t) * (root ? 1 + 0.25 * Math.sin(t * 17 + H.seed * 9) : 1);
      const shade = 0.8 + 0.3 * Math.sin(t * 9 + H.seed * 30) * 0.5;
      for (let k = 0; k < SIDES; k++) {
        const a = (k / SIDES) * Math.PI * 2 + H.seed * 6;
        const nx = Math.cos(a), nz = Math.sin(a);
        pos.push(cx + nx * r, y, cz + nz * r);
        nor.push(nx, 0, nz);
        col.push(c0[0] * shade, c0[1] * shade, c0[2] * shade);
      }
      if (i < n)
        for (let k = 0; k < SIDES; k++) {
          const a = base + i * SIDES + k, b = base + i * SIDES + ((k + 1) % SIDES);
          idx.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
        }
      // a vine's leaves: a pair every third of a metre, heart-shaped as two triangles each
      if (!root && i > 0 && i % 1 === 0) {
        for (let s = -1; s <= 1; s += 2) {
          const la = H.seed * 40 + i * 2.4 + s;
          const lx = Math.cos(la), lz = Math.sin(la);
          const L = 0.04 + 0.04 * Math.abs(Math.sin(la * 3.3));
          const b0 = pos.length / 3;
          const g = 0.3 + 0.2 * Math.abs(Math.sin(la * 1.7));
          pos.push(cx, y, cz, cx + lx * L - lz * L * 0.5, y - L * 0.5, cz + lz * L + lx * L * 0.5, cx + lx * L + lz * L * 0.5, y - L * 0.5, cz + lz * L - lx * L * 0.5, cx + lx * L * 1.7, y - L * 1.3, cz + lz * L * 1.7);
          for (let q = 0; q < 4; q++) nor.push(lx * 0.4, 0.9, lz * 0.4), col.push(0.1 + 0.08 * g, g, 0.07 + 0.05 * g);
          idx.push(b0, b0 + 1, b0 + 2, b0 + 1, b0 + 3, b0 + 2);
        }
      }
    }
    ends.push(idx.length);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return { geometry: g, tris: idx.length / 3, ends, order };
}

/** The pours' geometry: for each of the lip's low places two crossed ribbons from the lip down to the pool. */
export function pourGeometry(C) {
  const S = cenoteSites(C);
  const pos = [], nor = [], uv = [], ak = [], idx = [];
  S.streams.slice(0, MAX_POURS).forEach((st, k) => {
    const rx = Math.cos(st.a), rz = Math.sin(st.a);
    for (const [ax, az] of [[-rz, rx], [rx, rz]]) {
      const base = pos.length / 3;
      for (let i = 0; i <= POUR_SEG; i++) {
        const t = i / POUR_SEG;
        // (over the lip and out a hand's width, then straight down: it has little speed over the edge)
        const out = -0.1 * Math.min(1, t * 4);
        const y = st.top + 0.02 - (st.top - C.sea) * t;
        for (const u of [0, 1]) {
          pos.push(st.x + rx * out, y, st.z + rz * out);
          nor.push(ax, 0, az);
          uv.push(u, t);
          ak.push(k);
        }
        if (i < POUR_SEG) idx.push(base + i * 2, base + i * 2 + 1, base + i * 2 + 2, base + i * 2 + 1, base + i * 2 + 3, base + i * 2 + 2);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aK', new THREE.Float32BufferAttribute(ak, 1));
  g.setIndex(idx);
  return { geometry: g, per: POUR_SEG * 6 * 2, tris: idx.length / 3 };
}

export class CenoteRenderer {
  constructor(parent) {
    this.parent = parent;
    this.items = [];
    this.world = null;
    this.stats = { draws: 0, tris: 0, pours: 0 };
  }

  setWorld(world) {
    this.clear();
    this.world = world;
    for (const C of world?.cenotes ?? []) {
      const H = hangerGeometry(C);
      const hm = mat('foliage', { color: 0xffffff, vertexColors: true, rough: 0.9, metal: 0, vary: 0, side: THREE.DoubleSide });
      const hang = new THREE.Mesh(H.geometry, hm);
      hang.castShadow = true;
      hang.receiveShadow = true;
      cullStatic(hang, 0.2);
      this.parent.add(hang);
      const P = pourGeometry(C);
      const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uFlow: { value: new Array(MAX_POURS).fill(0) }, uTime: { value: 0 }, uCol: { value: new THREE.Color(0.82, 0.88, 0.92) } }]);
      const pm = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true });
      const pours = new THREE.Mesh(P.geometry, pm);
      pours.renderOrder = 3;
      pours.visible = false;
      cullStatic(pours, 0.3);
      this.parent.add(pours);
      this.items.push({ C, hang, H, pours, P, tier: -1 });
    }
    if (!this.items.length) setWaterCenote(null);
  }

  /** Each frame: the tier's share of it, the pours' water, the walls' wet, the sun in its pool. o: { sunDir (towards the sun), noShadows }. */
  update(time, o = {}) {
    const st = this.stats;
    st.draws = st.tris = st.pours = 0;
    if (!this.items.length) return;
    const tier = Math.max(0, Math.min(3, LIVE.cenote ?? 2));
    for (const it of this.items) {
      const { C, hang, H, pours, P } = it;
      const wx = C.wx;
      if (it.tier !== tier) {
        it.tier = tier;
        const n = Math.max(1, Math.round(H.ends.length * CENOTE_TIERS.hang[tier]));
        hang.geometry.setDrawRange(0, H.ends[n - 1]);
        pours.geometry.setDrawRange(0, P.per * Math.min(MAX_POURS, CENOTE_TIERS.pours[tier]));
      }
      hang.material.roughness = 0.9 - 0.5 * (wx?.wet ?? 0);
      const U = pours.material.uniforms;
      let any = false;
      const nP = CENOTE_TIERS.pours[tier];
      for (let k = 0; k < MAX_POURS; k++) {
        const f = k < nP ? wx?.streams?.[k]?.flow ?? 0 : 0;
        U.uFlow.value[k] = f;
        if (f > 0.0005) (any = true), st.pours++;
      }
      U.uTime.value = time;
      pours.visible = any;
      st.draws += 1 + (any ? 1 : 0);
      st.tris += hang.geometry.drawRange.count / 3 + (any ? pours.geometry.drawRange.count / 3 : 0);
    }
    // the sun in the first one's water (the floors' shader has room for one: render/waterSurface.js)
    const C0 = this.items[0].C;
    setWaterCenote(C0, o.sunDir ?? null, C0.wx?.sun ? (C0.wx.sun.strength > 0 ? Math.max(0.15, C0.wx.sun.strength / Math.max(0.05, C0.wx.sun.lit)) : 0) : 1, !!o.noShadows);
  }

  clear() {
    for (const it of this.items) {
      for (const m of [it.hang, it.pours]) {
        this.parent.remove(m);
        m.geometry.dispose();
        m.material.dispose();
      }
    }
    this.items = [];
  }

  dispose() {
    this.clear();
    setWaterCenote(null);
  }
}
