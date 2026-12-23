import * as THREE from 'three';
import { FLAME_GAIN } from './flameLook.js';
import { groundAt } from '../sim/ground.js';
import { cullDynamic } from './culling.js';

/**
 * The spells' areas on the ground (PLAN3 DF; ai/magic.js w.spellAreas, w.spellAim):
 *  - the **targeting circle** while a spell is aimed (yours: player/walk.js, I held): a thin ring
 *    and a faint fill where it will land, its colour the spell's (red when it cannot be cast: out of
 *    focus, not ready), a dashed inner ring turning;
 *  - each **cast area** while it lasts: a disc laid on the ground (its vertices on the voxels'
 *    tops: w.colTop) whose edge is a **fluid** band: domain-warped noise flowing round and outwards
 *    (curls of the spell's colour folding into each other, as ink in water), brightest at the rim,
 *    a faint veil inside; it swells in as it comes and thins as it goes. The gravity and time zones'
 *    spheres keep their shell (render/zoneFx.js, its rim now flowing the same way) and get this disc
 *    under them as well.
 * One material per disc (a pool of POOL); nothing drawn, nothing looked at, without any.
 */
const POOL = 10, SEG = 72, RINGS = 6;
/** Over the voxels' tops (m): above the smoothed ground surface and the grass' shells drawn on it. */
const LIFT = 0.12;
const COLOR = { fireBolt: 0xff7a2a, gust: 0xbfe0ff, ward: 0xf2f2ff, blink: 0xc9a8ff, invisibility: 0x9ff0e8, bookPull: 0xffd36a, forcePush: 0xcfe8ff, shield: 0x8fd8ff, weather: 0x9a7cff, weightless: 0xb69cff, light: 0xc8b8ff, heavy: 0x6a4cc8, lift: 0xd0a8ff, well: 0x7a5ad8, push: 0xe0c8ff, slow: 0x6fb8ff, haste: 0xffa040, stasis: 0xbfefff, dispel: 0xffffff };
const WEATHER = new Set(['rainCall', 'fogCall', 'hailCall', 'snowCall', 'clearSky']);
export const spellColor = (s) => COLOR[s] ?? (WEATHER.has(s) ? COLOR.weather : 0xc0a0ff);

// (the polar place from the vertex itself, round uC: no attribute of its own)
const vert = /* glsl */ `
  uniform vec3 uC;
  varying vec2 vQ;
  void main() {
    vQ = position.xz - uC.xz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
// (vP: (r / R, angle); the fluid: fbm of a domain warped by another, flowing round and out)
const frag = /* glsl */ `
  uniform vec3 uColor; uniform float uAlpha; uniform float uTime; uniform float uR; uniform float uAim; uniform float uBad;
  varying vec2 vQ;
  float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int k = 0; k < 4; k++) { s += a * n(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
  void main() {
    vec2 q = vQ;
    float r = length(q) / uR, ang = atan(q.y, q.x);
    vec3 col = mix(uColor, vec3(1.0, 0.25, 0.2), uBad);
    if (uAim > 0.5) {
      // the targeting circle: a crisp ring, a faint fill, a dashed inner ring turning
      float ring = smoothstep(0.93, 0.975, r) * (1.0 - smoothstep(0.985, 1.0, r));
      float dash = step(0.5, fract(ang * 6.0 / 3.14159 + uTime * 0.6)) * smoothstep(0.6, 0.63, r) * (1.0 - smoothstep(0.65, 0.68, r));
      float crs = (1.0 - smoothstep(0.0, 0.02, abs(q.x) / uR)) + (1.0 - smoothstep(0.0, 0.02, abs(q.y) / uR));
      float a = ring * 0.9 + dash * 0.45 + 0.07 + crs * step(r, 0.12) * 0.6;
      gl_FragColor = vec4(col * (0.7 + 0.6 * ring), a * uAlpha);
      return;
    }
    // the fluid edge: the noise's domain warped by itself and carried round (swirling) and out
    vec2 p = q * (1.6 / max(0.6, sqrt(uR))) ;
    float t = uTime * 0.35;
    vec2 wv = vec2(fbm(p + vec2(t, -t * 0.7)), fbm(p + vec2(-t * 0.8, t) + 5.2));
    float f = fbm(p + 2.6 * wv + vec2(cos(t), sin(t)) * 0.8);
    // its edge wanders in and out with the fluid; a band of curls round it
    float edge = 0.86 + 0.12 * (f - 0.5) * 2.0;
    float d = r - edge;
    float band = exp(-d * d / 0.004) * (0.55 + 0.9 * f);
    float curls = smoothstep(0.45, 0.75, f) * smoothstep(edge - 0.28, edge - 0.02, r) * (1.0 - smoothstep(edge, edge + 0.04, r));
    float veil = 0.08 * (0.5 + f) * (1.0 - smoothstep(edge - 0.05, edge + 0.02, r));
    float a = band + curls * 0.5 + veil;
    vec3 c = col * (0.6 + 0.9 * band + 0.4 * curls) + vec3(0.12) * band;
    gl_FragColor = vec4(c, clamp(a, 0.0, 1.0) * uAlpha);
  }`;

/** A disc of SEG × RINGS on the ground (its polar attribute: r / R, angle). */
function discGeometry() {
  const n = SEG * (RINGS + 1) + 1;
  const pos = new Float32Array(n * 3), pol = new Float32Array(n * 2);
  const idx = [];
  pol[0] = 0;
  for (let j = 1; j <= RINGS + 1; j++)
    for (let i = 0; i < SEG; i++) {
      const k = 1 + (j - 1) * SEG + i;
      pol[k * 2] = j / (RINGS + 1);
      pol[k * 2 + 1] = (i / SEG) * Math.PI * 2;
    }
  for (let i = 0; i < SEG; i++) idx.push(0, 1 + i, 1 + ((i + 1) % SEG));
  for (let j = 1; j <= RINGS; j++)
    for (let i = 0; i < SEG; i++) {
      const a = 1 + (j - 1) * SEG + i, b = 1 + (j - 1) * SEG + ((i + 1) % SEG), c = a + SEG, d = b + SEG;
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aPolar', new THREE.BufferAttribute(pol, 2));
  g.setIndex(idx);
  return g;
}

export class SpellAreas {
  constructor(parent) {
    this.root = new THREE.Group();
    this.root.name = 'spellAreas';
    parent.add(this.root);
    this.discs = Array.from({ length: POOL }, () => {
      const mat = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: { uC: { value: new THREE.Vector3() }, uColor: { value: new THREE.Color() }, uAlpha: { value: 0 }, uTime: { value: 0 }, uR: { value: 1 }, uAim: { value: 0 }, uBad: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const m = new THREE.Mesh(discGeometry(), mat);
      cullDynamic(m, { pad: 0.1 }); // (laid on the ground on the CPU)
      m.visible = false;
      m.renderOrder = 6;
      this.root.add(m);
      return { m, key: null };
    });
    this.world = null;
    this.t = 0;
    this.stats = { drawn: 0 };
  }

  setWorld(w) {
    this.world = w;
  }

  /** The ground's height (m) at (x, z) (sim/ground.js, the water's top too; or y0 where there is none). */
  groundY(x, z, y0) {
    const w = this.world;
    if (!w?.mat) return y0;
    const y = groundAt(w, x, z, { from: y0 + 2.5, liquid: true })?.y;
    if (y == null) return y0;
    // (not a roof far over the circle's point: its own height there)
    return Math.abs(y - y0) < 2.5 ? y : y0;
  }

  /** Lay a disc of radius r round c on the ground (its vertices on the voxels' tops), when it moved. */
  lay(D, c, r) {
    const key = `${c[0].toFixed(2)},${c[1].toFixed(2)},${c[2].toFixed(2)},${r.toFixed(2)}`;
    if (D.key === key) return;
    D.key = key;
    const g = D.m.geometry;
    const P = g.attributes.position.array, Q = g.attributes.aPolar.array;
    const n = P.length / 3;
    const y0 = this.groundY(c[0], c[2], c[1]);
    for (let k = 0; k < n; k++) {
      const rr = Q[k * 2] * r, a = Q[k * 2 + 1];
      const x = c[0] + Math.cos(a) * rr, z = c[2] + Math.sin(a) * rr;
      P[k * 3] = x;
      P[k * 3 + 1] = this.groundY(x, z, y0) + LIFT;
      P[k * 3 + 2] = z;
    }
    g.attributes.position.needsUpdate = true;
  }

  update(dt) {
    this.t += dt;
    const w = this.world;
    for (const D of this.discs) D.m.visible = false;
    this.stats.drawn = 0;
    if (!w || (!w.spellAreas?.length && !w.spellAim?.at && !w.zoneSpells?.length)) return;
    const now = w.time ?? 0;
    let k = 0;
    const draw = (c, r, spell, alpha, aim, bad = 0) => {
      if (k >= POOL || !c || !(r > 0)) return;
      const D = this.discs[k++];
      this.lay(D, c, r);
      const U = D.m.material.uniforms;
      U.uC.value.set(c[0], c[1], c[2]);
      // (self-lit: by the flames' gain against the scene's light, PLAN3 DY/EB: a white ward's ring was a
      // white line over the bloom in the sun; as it was at night)
      U.uColor.value.setHex(spellColor(spell)).multiplyScalar(FLAME_GAIN.k);
      U.uAlpha.value = alpha;
      U.uTime.value = this.t;
      U.uR.value = r;
      U.uAim.value = aim ? 1 : 0;
      U.uBad.value = bad;
      D.m.visible = true;
    };
    if (w.spellAim?.at) draw(w.spellAim.at, w.spellAim.r, w.spellAim.spell, 0.9, true, w.spellAim.ok ? 0 : 1);
    for (const a of w.spellAreas ?? []) {
      const u = Math.min(1, (now - a.t0) / 0.5), out = Math.min(1, Math.max(0, (a.until - now) / 0.8));
      draw(a.c, a.r * (0.7 + 0.3 * u), a.spell, 0.85 * Math.min(u, out), false);
    }
    // (the gravity and time zones cast without a circle: their disc under the sphere too)
    for (const q of w.zoneSpells ?? []) if (!(w.spellAreas ?? []).some((a) => a.c[0] === q.Z.c[0] && a.c[2] === q.Z.c[2])) draw(q.Z.c, q.Z.params.width / 2, q.spell, 0.7 * (q.Z.fade ?? 1), false);
    this.stats.drawn = k;
  }
}
