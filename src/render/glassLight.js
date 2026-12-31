import * as THREE from 'three';
import { insideOutline, paneAt, STAINED } from '../sim/windowShape.js';
import { zoneWeight } from '../sim/weatherZones.js';
import { dustAt } from '../sim/senses.js';
import { smokeIn } from './lightBeams.js';
import { cullDynamic } from './culling.js';

/**
 * The sunlight through the windows' glass (PLAN3 phase DM; library/models/window.json, sim/windows.js), each
 * glass drawing its light differently where it falls:
 *  - float, tempered: a sharp clear patch (a faint tint of the glass);
 *  - frosted: dimmed, its edges gone soft, a diffused glow spilling round where the patch would be;
 *  - leaded quarries (inlets 'diamonds') and stained glass: the lattice of the cames dark in the
 *    patch; stained glass casts its colours (each piece of glass between the cames its own), pools
 *    of colour that move over the floor with the sun;
 *  - thick and curved glass (a bullseye, rippled): it refracts and focuses: the patch dimmer,
 *    laced with bright caustic lines;
 *  - a laminated pane crazed: milky, dim; a pane broken: the plain sun through the hole (the
 *    shadow map's own: a broken pane casts no shadow).
 * How: the panes cast the sun's shadow (render/windows.js), so behind a window the floor is in its
 * shade; each window's light (a texture over its opening, rgb: what each point of it lets through,
 * the frame and its bars, the mullions and the cames dark, 0 where the pane is broken) is
 * projected along the sun onto the floor behind it (the top of the first solid the sun's ray
 * through the window's middle meets past its wall), clipped to what the wall's reveal lets through
 * (a deep sill and jambs cut the patch at a low or slanting sun), and laid on the shaded floor as
 * × (1 + gain · L): the shade lit by the sun's share through the glass (gain: the sun's light on the
 * floor over the shade's, by its strength and height). Under cloud, at night: nothing.
 *
 * The beams through the air between the glass and the floor are seen only where something in the
 * air scatters the light (the user's rule): outdoors fog, mist, rain, snow, smoke, a sandstorm's
 * dust; indoors a still, dusty room's motes (a weather zone's `dust`: the room's air;
 * sim/senses.js dustAt: a blast's cloud). In clean air no beam is drawn at all. Then SLICES quads
 * between the window and its patch, each the window's light (stained glass: coloured shafts with
 * the came lattice in them), drawn additively, fading toward the floor.
 *
 *   glassTransmission(W)    { L, nu, nv, kind, pad } the window's light (Float32 rgb, 0..2, nu × nv)
 *   revealClip(p, L, W)     the opening's part (u0, u1, v0, v1) the wall's reveal lets the sun through
 *   shaftAir(w, weather, p) the air's scatter for a sun shaft at p (0 clear .. 1.5)
 *   GlassLight              the renderer (one group): setWorld, setQuality(P), update(dt, sunDir, sunK, weather, colour, rh)
 */
const PX = 48; // texels a metre
const SLICES = [0, 6, 10]; // the shafts' slices by tier (quality.js beam: 0, 1, 2)
export const GLASS_LIGHT = { gain: 3.2, shaft: 0.4, pad: 0.35 }; // (shaft: 0.14 was hardly seen in the dusty gallery)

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

/** The window's light over its opening (u across from its middle, v up from its sill): L, rgb 0..2 (0: none through). */
export function glassTransmission(W) {
  const p = W.params;
  const nu = Math.max(8, Math.round(p.width * PX)), nv = Math.max(8, Math.round(p.height * PX));
  const L = new Float32Array(nu * nv * 3);
  const kind = glassLightKind(p);
  const tint = p.tint ? new THREE.Color(p.tint) : new THREE.Color(0.86, 0.92, 0.94);
  const step = p.inlets === 'diamonds' ? 0.14 : 0.1, came = 0.011;
  const fw = (p.frameWidth ?? 0.07) / 2, bar = fw * 0.6;
  const bars = W.layout?.bars ?? [];
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const u = -p.width / 2 + ((i + 0.5) / nu) * p.width, v = ((j + 0.5) / nv) * p.height;
      const o = (i + nu * j) * 3;
      if (!insideOutline(p, u, v)) continue;
      // (the frame round it, its bars: their own shadows)
      if (!insideOutline(p, u - fw, v) || !insideOutline(p, u + fw, v) || !insideOutline(p, u, v - fw) || !insideOutline(p, u, v + fw)) continue;
      let onBar = false;
      for (const b of bars) {
        const dx = b.b[0] - b.a[0], dy = b.b[1] - b.a[1];
        const t = Math.max(0, Math.min(1, ((u - b.a[0]) * dx + (v - b.a[1]) * dy) / (dx * dx + dy * dy || 1)));
        if (Math.hypot(u - b.a[0] - dx * t, v - b.a[1] - dy * t) < bar) {
          onBar = true;
          break;
        }
      }
      if (onBar) continue;
      const k = W.layout ? paneAt(W.layout, p, u, v) : -1;
      const P = k >= 0 ? W.panes?.[k] : null;
      if (P?.broken) continue; // (the hole: the sun's own, no pane's shadow there)
      let r = 0.9 * (0.75 + 0.25 * tint.r), g = 0.9 * (0.75 + 0.25 * tint.g), b = 0.9 * (0.75 + 0.25 * tint.b);
      if (P?.crazed) r = g = b = 0.3;
      else if (kind === 'stained') {
        // (each piece between the cames its own colour, round the pane's; the light through it saturated)
        const a = Math.floor((u - v) / step), c = Math.floor((u + v) / step);
        const base = P?.colour ?? STAINED[0];
        const alt = STAINED[Math.floor(hash(a, c) * STAINED.length)];
        const m = hash(c, a) < 0.55 ? 0 : 0.6;
        r = 1.2 * (base[0] * (1 - m) + alt[0] * m);
        g = 1.2 * (base[1] * (1 - m) + alt[1] * m);
        b = 1.2 * (base[2] * (1 - m) + alt[2] * m);
      } else if (kind === 'frosted') r = g = b = 0.45;
      else if (kind === 'thick') {
        // (a bullseye's rings and the ripples of crown glass: the light gathered into bright lines)
        const cx = u - Math.round(u / 0.25) * 0.25, cy = v - (Math.floor(v / 0.25) + 0.5) * 0.25;
        const rr = Math.hypot(cx, cy);
        const w1 = Math.sin(rr * 80 + 2 * Math.sin(u * 9 + v * 7)), w2 = Math.sin(u * 41 + Math.sin(v * 23) * 2.2) * Math.sin(v * 37 + Math.sin(u * 19) * 2);
        const caustic = Math.pow(Math.max(0, w1), 12) + 0.7 * Math.pow(Math.max(0, w2), 10);
        r = g = b = 0.45 + 1.4 * caustic;
        g *= 1.04;
      }
      // the lead cames: a diamond lattice (quarries), or the stained glass's
      if (kind === 'leaded' || kind === 'stained') {
        const d1 = Math.abs((u - v) / step - Math.round((u - v) / step)) * step;
        const d2 = Math.abs((u + v) / step - Math.round((u + v) / step)) * step;
        if (Math.min(d1, d2) < came) r = g = b = 0.02;
      }
      L[o] = Math.min(2, r);
      L[o + 1] = Math.min(2, g);
      L[o + 2] = Math.min(2, b);
    }
  return { L, nu, nv, kind, pad: kind === 'frosted' ? GLASS_LIGHT.pad : 0 };
}

/**
 * The part of the opening (u0, u1, v0, v1) the wall's reveal lets the sun through (Ld toward the
 * sun): the glass sits in the middle of the wall's depth; its outer and inner faces' openings,
 * carried along the sun to the glass's plane, overlap only so far.
 */
export function revealClip(p, Ld, W) {
  const t = Math.min(p.wall || 0.3, 0.5);
  const ko = Ld[0] * W.out[0] + Ld[2] * W.out[2];
  const ka = Ld[0] * W.across[0] + Ld[2] * W.across[2];
  const d = Math.max(0.05, Math.abs(ko));
  const du = Math.abs((t * ka) / d) / 2, dv = Math.abs((t * Ld[1]) / d) / 2;
  return { u0: -p.width / 2 + du, u1: p.width / 2 - du, v0: dv, v1: p.height - dv };
}

/** The air's scatter for a shaft of sunlight at p (0 in clear air .. 1.5): fog, mist, rain, snow, smoke, dust (a room's: a zone's `dust`). */
export function shaftAir(w, weather = {}, p = null, rh = 0.5) {
  let fog = weather.fog ?? 0, dust = weather.dust ?? 0;
  if (p)
    for (const Z of w?.weatherZones ?? []) {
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

function dataTex(arr, nu, nv) {
  const D = new Uint8Array(nu * nv * 4);
  for (let k = 0; k < nu * nv; k++) {
    D[k * 4] = Math.round(127.5 * Math.min(2, arr[k * 3]));
    D[k * 4 + 1] = Math.round(127.5 * Math.min(2, arr[k * 3 + 1]));
    D[k * 4 + 2] = Math.round(127.5 * Math.min(2, arr[k * 3 + 2]));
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

// the patch: the shaded floor × (1 + gain · L), L the window's light at this point of the opening
// (uUv: the opening's part the reveal lets through; uPad: a frosted pane's glow round it, blurred)
const PATCH_VERT = `varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const PATCH_FRAG = `uniform sampler2D uT;\nuniform float uGain, uPad, uBlur;\nuniform vec4 uUv;\nvarying vec2 vUv;
vec3 lightAt(vec2 q) {
  vec2 s = uUv.xy + q * (uUv.zw - uUv.xy);
  float inside = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
  return inside * texture2D(uT, s).rgb * 2.0;
}
void main() {
  vec2 q = (vUv - uPad) / (1.0 - 2.0 * uPad);
  vec3 t;
  if (uBlur > 0.0) {
    vec3 s = vec3(0.0);
    for (int i = -3; i <= 3; i++) for (int j = -3; j <= 3; j++) s += lightAt(q + vec2(float(i), float(j)) * uBlur);
    t = s / 49.0;
  } else t = lightAt(q);
  gl_FragColor = vec4(t * uGain, 1.0);
}`;
// the shafts: additive, the window's light, fading toward the floor
const SHAFT_FRAG = `uniform sampler2D uT;\nuniform float uAir, uF;\nuniform vec3 uSunC;\nuniform vec4 uUv;\nvarying vec2 vUv;
void main() {
  vec3 t = texture2D(uT, uUv.xy + vUv * (uUv.zw - uUv.xy)).rgb * 2.0;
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
      for (const it of this.items) it.ver = -1;
    }
  }

  clear() {
    for (const it of this.items) {
      this.undress(it);
      this.group.remove(it.g);
    }
    this.items = [];
    this.built = false;
  }

  undress(it) {
    it.g.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose?.();
    });
    it.g.clear();
    it.tex?.dispose();
  }

  build() {
    for (const W of this.world.windows ?? []) {
      if (!W.layout) continue;
      const it = { W, ver: -1, g: new THREE.Group() };
      this.group.add(it.g);
      this.items.push(it);
    }
    this.built = true;
  }

  /** The window's texture and meshes, anew (once, and when a pane breaks or crazes). */
  dress(it) {
    this.undress(it);
    const X = glassTransmission(it.W);
    it.X = X;
    it.tex = dataTex(X.L, X.nu, X.nv);
    const quad = () => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      return g;
    };
    const frosted = X.kind === 'frosted';
    it.uUv = new THREE.Vector4(0, 0, 1, 1);
    it.patch = new THREE.Mesh(
      quad(),
      new THREE.ShaderMaterial({
        uniforms: { uT: { value: it.tex }, uGain: { value: 0 }, uPad: { value: X.pad / (1 + 2 * X.pad) }, uBlur: { value: frosted ? 0.07 : 0 }, uUv: { value: it.uUv } },
        vertexShader: PATCH_VERT,
        fragmentShader: PATCH_FRAG,
        transparent: true,
        depthWrite: false,
        // (dst × src + dst: the shaded floor lit by the light through the glass)
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.DstColorFactor,
        blendDst: THREE.OneFactor,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        side: THREE.DoubleSide,
      }),
    );
    it.patch.renderOrder = 4;
    cullDynamic(it.patch, { pad: 0.05 }); // (its corners written as the sun moves)
    it.g.add(it.patch);
    it.shafts = [];
    for (let s = 0; s < this.slices; s++) {
      const m = new THREE.Mesh(quad(), new THREE.ShaderMaterial({ uniforms: { uT: { value: it.tex }, uAir: { value: 0 }, uF: { value: s / Math.max(1, this.slices) }, uSunC: { value: new THREE.Color(1, 0.96, 0.88) }, uUv: { value: it.uUv } }, vertexShader: PATCH_VERT, fragmentShader: SHAFT_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      cullDynamic(m, { pad: 0.05 });
      m.renderOrder = 6;
      it.g.add(m);
      it.shafts.push(m);
    }
  }

  /**
   * Each frame (laid anew four times a second): sunDir (toward the sun, the world's frame), sunK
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
    const Ld = [sunDir[0], sunDir[1], sunDir[2]];
    const n = Math.hypot(Ld[0], Ld[1], Ld[2]) || 1;
    for (let k = 0; k < 3; k++) Ld[k] /= n;
    const on = sunK > 0.02 && Ld[1] > 0.03;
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
      const at = (u, vv) => [W.origin[0] + W.across[0] * u, W.origin[1] + vv, W.origin[2] + W.across[2] * u];
      const mid = at(0, p.height / 2);
      const floorY = this.floorUnder(w, mid, Ld, W);
      const C = revealClip(p, Ld, W);
      if (floorY == null || C.u1 <= C.u0 || C.v1 <= C.v0) {
        it.g.visible = false;
        continue;
      }
      it.uUv.set((C.u0 + p.width / 2) / p.width, C.v0 / p.height, (C.u1 + p.width / 2) / p.width, C.v1 / p.height);
      const proj = (q) => {
        const t = (q[1] - floorY) / Ld[1];
        return [q[0] - Ld[0] * t, floorY + 0.012, q[2] - Ld[2] * t];
      };
      const win = [at(C.u0, C.v0), at(C.u1, C.v0), at(C.u1, C.v1), at(C.u0, C.v1)];
      const flo = win.map(proj);
      // (frosted: the quad padded round the patch on the floor, its glow blurred over it)
      const s = 1 + 2 * it.X.pad;
      const cx = (flo[0][0] + flo[2][0]) / 2, cz = (flo[0][2] + flo[2][2]) / 2;
      setQuad(it.patch, s === 1 ? flo : flo.map((q) => [cx + (q[0] - cx) * s, q[1], cz + (q[2] - cz) * s]));
      it.patch.material.uniforms.uGain.value = GLASS_LIGHT.gain * sunK * Math.min(1, 0.3 + Ld[1]);
      // the shafts: slices from the glass to the floor, as bright as the air scatters (nothing in clean air)
      const air = shaftAir(w, weather, [(mid[0] + cx) / 2, (mid[1] + floorY) / 2, (mid[2] + cz) / 2], rh);
      const strength = air * sunK * GLASS_LIGHT.shaft * (it.X.kind === 'frosted' ? 0.5 : 1);
      for (let k = 0; k < it.shafts.length; k++) {
        const m = it.shafts[k];
        m.visible = strength > 0.002;
        if (!m.visible) continue;
        const f = (k + 0.5) / it.shafts.length;
        setQuad(m, win.map((q, j) => [q[0] + (flo[j][0] - q[0]) * f, q[1] + (flo[j][1] - q[1]) * f, q[2] + (flo[j][2] - q[2]) * f]));
        m.material.uniforms.uAir.value = strength;
        if (sunColor) m.material.uniforms.uSunC.value.copy(sunColor);
      }
    }
    this.ms = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
  }

  /** The floor's height behind the window, where the sun through its middle comes down (or null: none, it goes on out of the world). */
  floorUnder(w, mid, Ld, W) {
    const h = w.h;
    // (marched down the sun's ray from the window's middle: the first solid top under it past the wall)
    for (let s = 0.3; s < 30; s += h * 0.75) {
      const x = mid[0] - Ld[0] * s, y = mid[1] - Ld[1] * s, z = mid[2] - Ld[2] * s;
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
