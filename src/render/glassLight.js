import * as THREE from 'three';
import { insideOutline, paneAt, STAINED } from '../models/window.js';
import { zoneWeight } from '../sim/weatherZones.js';
import { dustAt } from '../sim/senses.js';
import { smokeIn } from './lightBeams.js';

/**
 * The sunlight through the windows' glass (PLAN3 phase DM; models/window.js, sim/windows.js), each
 * glass drawing its light differently where it falls:
 *  - float, tempered: a sharp clear patch (a faint tint of the glass);
 *  - frosted: the patch dimmed and its edges gone soft, a diffused glow spilling round it;
 *  - leaded quarries (inlets 'diamonds') and stained glass: the lattice of the cames drawn dark
 *    in the patch; stained glass casts its colours (each piece of glass between the cames its own),
 *    pools of colour that move over the floor with the sun;
 *  - thick and curved glass (a bullseye, rippled): it refracts and focuses: the patch dimmer,
 *    laced with bright caustic lines;
 *  - a laminated pane crazed: milky; a pane broken: the plain sun through the hole.
 * How: the panes don't stop the sun's shadow map, so the opening's sunlit patch is there; each
 * window's transmission (a texture over its opening, rgb: what each point of the glass lets
 * through) is projected along the sun onto the floor behind it (the ground's top there) and laid
 * over the patch in two passes: × T (a multiply: the colour, the cames, the dimming) and
 * × (1 + B) (the brightening: a frosted pane's glow round the patch, the caustics). Its strength
 * goes with the sun's (its height, the sunshine): under cloud, nothing.
 *
 * The beams through the air between the glass and the floor are seen only where something in the
 * air scatters the light (the coordinator's and the user's rule): outdoors fog, mist, rain, snow,
 * smoke, a sandstorm's dust; indoors a still, dusty room's motes (a weather zone's `dust`: the
 * room's air; sim/senses.js dustAt: a blast's cloud). In clean air no beam is drawn at all. Then
 * SLICES quads between the window and its patch, each the window's colour (stained glass: coloured
 * shafts with the came lattice in them), drawn additively, fading toward the floor.
 *
 *   glassTransmission(W)    { T, B, nu, nv } the window's transmission (Float32 rgb grids, nu × nv)
 *   shaftAir(w, weather, p) the air's scatter for a sun shaft at p (0 clear .. 1.5)
 *   GlassLight              the renderer (one group): setWorld, setQuality(P), update(sunDir, sunK, weather)
 */
const PX = 48; // texels a metre
const SLICES = [0, 6, 10]; // the shafts' slices by tier (quality.js beam: 0, 1, 2)

const hash = (a, b) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** The kind of light a window's glass makes: clear | frosted | leaded | stained | thick. */
export function glassLightKind(p) {
  if (p.glass === 'stained') return 'stained';
  if (p.glass === 'frosted' || p.surface === 'frosted') return 'frosted';
  if (p.glass === 'thick') return 'thick';
  if (p.inlets === 'diamonds') return 'leaded';
  return 'clear';
}

/** The window's transmission over its opening (u across from its middle, v up from its sill): T (× the patch), B (its brightening). */
export function glassTransmission(W) {
  const p = W.params;
  const nu = Math.max(8, Math.round(p.width * PX)), nv = Math.max(8, Math.round(p.height * PX));
  const T = new Float32Array(nu * nv * 3).fill(1), B = new Float32Array(nu * nv * 3);
  const kind = glassLightKind(p);
  const tint = p.tint ? new THREE.Color(p.tint) : new THREE.Color(0.86, 0.92, 0.94);
  const step = p.inlets === 'diamonds' ? 0.14 : 0.1, came = 0.011;
  let anyB = false;
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const u = -p.width / 2 + ((i + 0.5) / nu) * p.width, v = ((j + 0.5) / nv) * p.height;
      const o = (i + nu * j) * 3;
      if (!insideOutline(p, u, v)) continue;
      const k = W.layout ? paneAt(W.layout, p, u, v) : -1;
      const P = k >= 0 ? W.panes?.[k] : null;
      if (P?.broken) continue; // (the hole: the plain sun)
      let r = 0.9 * (0.75 + 0.25 * tint.r), g = 0.9 * (0.75 + 0.25 * tint.g), b = 0.9 * (0.75 + 0.25 * tint.b);
      if (P?.crazed) r = g = b = 0.35;
      else if (kind === 'stained') {
        // (each piece between the cames its own colour, round the pane's)
        const a = Math.floor((u - v) / step), c = Math.floor((u + v) / step);
        const base = P?.colour ?? STAINED[0];
        const alt = STAINED[Math.floor(hash(a, c) * STAINED.length)];
        const m = hash(c, a) < 0.55 ? 0 : 0.6;
        r = 1.15 * (base[0] * (1 - m) + alt[0] * m);
        g = 1.15 * (base[1] * (1 - m) + alt[1] * m);
        b = 1.15 * (base[2] * (1 - m) + alt[2] * m);
      } else if (kind === 'frosted') r = g = b = 0.42;
      else if (kind === 'thick') {
        // (a bullseye's rings and the ripples of crown glass: the light focused into bright lines)
        const cx = u - Math.round(u / 0.25) * 0.25, cy = v - (Math.floor(v / 0.25) + 0.5) * 0.25;
        const rr = Math.hypot(cx, cy);
        const w1 = Math.sin(rr * 80 + 2 * Math.sin(u * 9 + v * 7)), w2 = Math.sin(u * 41 + Math.sin(v * 23) * 2.2) * Math.sin(v * 37 + Math.sin(u * 19) * 2);
        const caustic = Math.pow(Math.max(0, w1), 12) + 0.7 * Math.pow(Math.max(0, w2), 10);
        r = g = b = 0.5;
        g *= 1.04;
        B[o] = B[o + 1] = B[o + 2] = 1.6 * caustic;
        anyB = true;
      }
      // the lead cames: a diamond lattice (quarries), or the stained glass's
      if (kind === 'leaded' || kind === 'stained') {
        const d1 = Math.abs(((u - v) / step) - Math.round((u - v) / step)) * step;
        const d2 = Math.abs(((u + v) / step) - Math.round((u + v) / step)) * step;
        if (Math.min(d1, d2) < came) r = g = b = 0.05;
      }
      T[o] = Math.min(1, r);
      T[o + 1] = Math.min(1, g);
      T[o + 2] = Math.min(1, b);
    }
  // frosted: the patch's edge blurred (the light scattered by the etched face), a glow round it
  let pad = 0;
  if (kind === 'frosted') {
    pad = 0.35;
    anyB = true;
  }
  return { T, B: anyB ? B : null, nu, nv, kind, pad };
}

/** The air's scatter for a shaft of sunlight at p (0 in clear air .. ~1.5): fog, mist, rain, snow, smoke, dust (a room's: a zone's `dust`). */
export function shaftAir(w, weather = {}, p = null, rh = 0.5) {
  let fog = weather.fog ?? 0, dust = weather.dust ?? 0;
  if (p) for (const Z of w?.weatherZones ?? []) {
    const f = zoneWeight(Z, p[0], p[2]);
    if (f <= 0) continue;
    if (Z.params.fog >= 0) fog += (Z.params.fog - fog) * f;
    if (Z.params.dust >= 0) dust += (Z.params.dust - dust) * f;
  }
  if (p && w) dust = Math.max(dust, dustAt(w, p));
  const smoke = p && w?.smoke ? smokeIn(w, p[0], p[1], p[2]) : 0;
  const cold = (weather.ambient ?? 15) <= 0.5;
  const mist = 0.35 * Math.max(0, Math.min(1, (rh - 0.88) / 0.1));
  const c = (x) => Math.max(0, Math.min(1, x || 0));
  return Math.min(1.5, 1.2 * c(fog + mist) + (cold ? 0.5 * c((weather.rain ?? 0) / 8) : 0.3 * c((weather.rain ?? 0) / 15)) + 0.9 * c(dust) + 1.4 * c(smoke));
}

function dataTex(arr, nu, nv, fill = 1) {
  const D = new Uint8Array(nu * nv * 4);
  for (let k = 0; k < nu * nv; k++) {
    D[k * 4] = Math.round(255 * Math.min(1, arr ? arr[k * 3] / fill : 0));
    D[k * 4 + 1] = Math.round(255 * Math.min(1, arr ? arr[k * 3 + 1] / fill : 0));
    D[k * 4 + 2] = Math.round(255 * Math.min(1, arr ? arr[k * 3 + 2] / fill : 0));
    D[k * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(D, nu, nv, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

// the patch's shader: × T (or × (1 + B)), by the sun's strength; a frosted one blurred over its rim
const PATCH_VERT = `varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const PATCH_FRAG = `uniform sampler2D uT;\nuniform float uSun, uPad, uBright, uBlur;\nvarying vec2 vUv;
void main() {
  // (the opening's own uv, inside the padded quad: a frosted pane's glow round it)
  vec2 q = (vUv - uPad) / (1.0 - 2.0 * uPad);
  vec3 t;
  if (uBlur > 0.0) {
    vec3 s = vec3(0.0); float n = 0.0;
    for (int i = -3; i <= 3; i++) for (int j = -3; j <= 3; j++) {
      vec2 o = vec2(float(i), float(j)) * uBlur;
      vec2 qq = q + o;
      float inside = step(0.0, qq.x) * step(qq.x, 1.0) * step(0.0, qq.y) * step(qq.y, 1.0);
      s += inside * texture2D(uT, clamp(qq, 0.0, 1.0)).rgb; n += 1.0;
    }
    t = s / n;
  } else t = (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) ? vec3(uBright > 0.5 ? 0.0 : 1.0) : texture2D(uT, q).rgb;
  if (uBright > 0.5) gl_FragColor = vec4(t * uSun, 1.0);
  else gl_FragColor = vec4(mix(vec3(1.0), t, uSun), 1.0);
}`;
// the shafts: additive, the window's colour, fading toward the floor and at a glancing look
const SHAFT_FRAG = `uniform sampler2D uT;\nuniform float uAir, uF;\nuniform vec3 uSunC;\nvarying vec2 vUv;
void main() {
  vec3 t = texture2D(uT, vUv).rgb;
  float edge = smoothstep(0.0, 0.06, vUv.x) * smoothstep(0.0, 0.06, 1.0 - vUv.x) * smoothstep(0.0, 0.04, vUv.y) * smoothstep(0.0, 0.04, 1.0 - vUv.y);
  gl_FragColor = vec4(uSunC * t * uAir * edge * (1.0 - 0.6 * uF), 1.0);
}`;

export class GlassLight {
  constructor(parent) {
    this.group = new THREE.Group();
    this.group.name = 'glassLight';
    parent.add(this.group);
    this.items = [];
    this.slices = SLICES[1];
    this.acc = 1;
    this.ms = 0;
  }

  setWorld(w) {
    this.world = w;
    this.clear();
  }

  setQuality(P) {
    const s = SLICES[Math.max(0, Math.min(2, Math.round(P?.beam ?? 1)))];
    if (s !== this.slices) {
      this.slices = s;
      this.clear();
    }
  }

  clear() {
    for (const it of this.items) {
      this.group.remove(it.g);
      it.g.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose?.();
      });
      it.tT?.dispose();
      it.tB?.dispose();
    }
    this.items = [];
  }

  build() {
    const w = this.world;
    for (const W of w.windows ?? []) {
      if (!W.layout) continue;
      const it = { W, ver: -1, g: new THREE.Group() };
      this.group.add(it.g);
      this.items.push(it);
    }
    this.built = w.windowsReady;
  }

  /** The window's textures and meshes, anew (once, and when a pane breaks or crazes). */
  dress(it) {
    const { W } = it;
    it.g.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose?.();
    });
    it.g.clear();
    it.tT?.dispose();
    it.tB?.dispose();
    const X = glassTransmission(W);
    it.X = X;
    it.tT = dataTex(X.T, X.nu, X.nv);
    it.tB = X.kind === 'frosted' ? dataTex(X.T.map((x) => (x > 0.99 ? 0 : 1)), X.nu, X.nv) : X.B ? dataTex(X.B, X.nu, X.nv, 2) : null;
    const quad = () => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      return g;
    };
    const patchMat = (tex, bright, pad, blur) =>
      new THREE.ShaderMaterial({
        uniforms: { uT: { value: tex }, uSun: { value: 0 }, uPad: { value: pad }, uBright: { value: bright ? 1 : 0 }, uBlur: { value: blur } },
        vertexShader: PATCH_VERT,
        fragmentShader: PATCH_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.DstColorFactor,
        blendDst: bright ? THREE.OneFactor : THREE.ZeroFactor,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        side: THREE.DoubleSide,
      });
    const frosted = X.kind === 'frosted';
    it.mul = new THREE.Mesh(quad(), patchMat(it.tT, false, 0, frosted ? 0.025 : 0));
    it.mul.renderOrder = 4;
    it.mul.frustumCulled = false;
    it.g.add(it.mul);
    if (it.tB) {
      // (frosted: the glow round the patch, as wide as X.pad each way and blurred; thick: the caustics)
      it.add = new THREE.Mesh(quad(), patchMat(it.tB, true, frosted ? X.pad / (1 + 2 * X.pad) : 0, frosted ? 0.09 : 0));
      it.add.renderOrder = 5;
      it.add.frustumCulled = false;
      it.g.add(it.add);
    } else it.add = null;
    it.shafts = [];
    for (let s = 0; s < this.slices; s++) {
      const m = new THREE.Mesh(quad(), new THREE.ShaderMaterial({ uniforms: { uT: { value: it.tT }, uAir: { value: 0 }, uF: { value: s / Math.max(1, this.slices) }, uSunC: { value: new THREE.Color(1, 0.96, 0.88) } }, vertexShader: PATCH_VERT, fragmentShader: SHAFT_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      m.frustumCulled = false;
      m.renderOrder = 6;
      it.g.add(m);
      it.shafts.push(m);
    }
  }

  /**
   * Each frame (laid anew a few times a second): sunDir (toward the sun, the world's frame), sunK
   * (0..1 its strength on the ground: height, sunshine), the weather (the air for the shafts), the
   * sun's colour, rh (the mist).
   */
  update(dt, sunDir, sunK, weather = {}, sunColor = null, rh = 0.5) {
    const w = this.world;
    if (!w?.windows?.length) return;
    if (!this.built) {
      if (!w.windowsReady) return;
      this.build();
    }
    this.acc += dt;
    if (this.acc < 0.25) return;
    this.acc = 0;
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    const L = [sunDir[0], sunDir[1], sunDir[2]];
    const n = Math.hypot(L[0], L[1], L[2]) || 1;
    for (let k = 0; k < 3; k++) L[k] /= n;
    const on = sunK > 0.02 && L[1] > 0.03;
    for (const it of this.items) {
      const W = it.W;
      const v = W.version ?? 0;
      if (v !== it.ver) {
        it.ver = v;
        this.dress(it);
      }
      it.g.visible = on;
      if (!on) continue;
      const p = W.params;
      // the opening's corners in the world (u across, v up) and where the sun carries each to the floor behind
      const pad = it.X.pad;
      const cornerUV = [[-p.width / 2, 0], [p.width / 2, 0], [p.width / 2, p.height], [-p.width / 2, p.height]];
      const at = (u, vv) => [W.origin[0] + W.across[0] * u, W.origin[1] + vv, W.origin[2] + W.across[2] * u];
      const mid = at(0, p.height / 2);
      const floorY = this.floorUnder(w, mid, L, W);
      if (floorY == null) {
        it.g.visible = false;
        continue;
      }
      const proj = (q) => {
        const t = (q[1] - floorY) / L[1];
        return [q[0] - L[0] * t, floorY + 0.012, q[2] - L[2] * t];
      };
      const win = cornerUV.map(([u, vv]) => at(u, vv));
      const flo = win.map(proj);
      setQuad(it.mul, flo);
      it.mul.material.uniforms.uSun.value = sunK;
      if (it.add) {
        // (frosted: the glow's quad padded round the patch on the floor)
        const c = [0, 1, 2, 3].map((k) => flo[k]);
        const cx = (c[0][0] + c[2][0]) / 2, cz = (c[0][2] + c[2][2]) / 2;
        const s = 1 + 2 * (pad || 0);
        setQuad(it.add, c.map((q) => [cx + (q[0] - cx) * s, q[1] + 0.002, cz + (q[2] - cz) * s]));
        it.add.material.uniforms.uSun.value = sunK * (it.X.kind === 'frosted' ? 0.35 : 1);
      }
      // the shafts: slices from the glass to the floor, as bright as the air scatters (nothing in clean air)
      const air = shaftAir(w, weather, [(mid[0] + (flo[0][0] + flo[2][0]) / 2) / 2, (mid[1] + floorY) / 2, (mid[2] + (flo[0][2] + flo[2][2]) / 2) / 2], rh);
      const strength = air * sunK * 0.08 * (it.X.kind === 'frosted' ? 0.5 : 1);
      for (let s = 0; s < it.shafts.length; s++) {
        const m = it.shafts[s];
        m.visible = strength > 0.002;
        if (!m.visible) continue;
        const f = (s + 0.5) / it.shafts.length;
        setQuad(m, win.map((q, k) => [q[0] + (flo[k][0] - q[0]) * f, q[1] + (flo[k][1] - q[1]) * f, q[2] + (flo[k][2] - q[2]) * f]));
        m.material.uniforms.uAir.value = strength;
        if (sunColor) m.material.uniforms.uSunC.value.copy(sunColor);
      }
    }
    this.ms = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
  }

  /** The floor's height behind the window, where the sun through its middle comes down (or null: none, it goes on out of the world). */
  floorUnder(w, mid, L, W) {
    const h = w.h;
    // (marched down the sun's ray from the window's middle, the first solid top under it past the wall)
    for (let s = 0.3; s < 30; s += h * 0.75) {
      const x = mid[0] - L[0] * s, y = mid[1] - L[1] * s, z = mid[2] - L[2] * s;
      const cx = Math.floor(x / h), cy = Math.floor(y / h), cz = Math.floor(z / h);
      if (cx < 0 || cz < 0 || cx >= w.nx || cz >= w.nz) return null;
      if (cy < 0) return 0;
      const i = w.idx(cx, cy, cz);
      if (w.mat[i] && !(w.owner?.[i] === W.owner)) {
        // (the wall the window is in: on past it)
        const dOut = (x - W.origin[0]) * W.out[0] + (z - W.origin[2]) * W.out[2];
        if (Math.abs(dOut) < (W.params.wall ?? 0.3) / 2 + 0.25) continue;
        return (cy + 1) * h;
      }
    }
    return null;
  }
}

function setQuad(m, P) {
  const a = m.geometry.attributes.position;
  for (let k = 0; k < 4; k++) a.setXYZ(k, P[k][0], P[k][1], P[k][2]);
  a.needsUpdate = true;
}
