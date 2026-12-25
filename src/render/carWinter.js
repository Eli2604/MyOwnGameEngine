import * as THREE from 'three';
import { PANES, SURFACES } from '../sim/carWinter.js';
import { wiperBlades, bladeAngle } from '../sim/carWipers.js';
import { carToWorld, carRot } from '../sim/carPhysics.js';
import { frostCrystals } from './frostCrystals.js';
import { patchShader } from './shaderPatch.js';
import { ParticleSystem, particlesFor } from './particles.js';
import { mat } from './materials.js';
import { DOOR_GLSL, MAX_DOORS, doorSplit, doorUniform } from './carShape.js';
import { carDoors, doorOpenness } from '../sim/carDoors.js';
import { carShapeOf } from '../sim/carShape.js';
import SNOW_RULES from '../files/rules/snow.json' with { type: 'json' };

/**
 * How far the car's own voxels stand out past a sheet's plane (they are snapped to the grid): from
 * the sheet's middle out along its normal, while they are the car's. (m; 0 off the grid)
 */
function voxelProud(w, c, g) {
  if (!w?.mat || c.owner == null || c.owner < 0) return 0;
  const R = carRot(c.yaw, c.pitch ?? 0, c.roll ?? 0);
  const mid = carToWorld(c, [g.o[0] + (g.eu[0] + g.ev[0]) / 2, g.o[1] + (g.eu[1] + g.ev[1]) / 2, g.o[2] + (g.eu[2] + g.ev[2]) / 2], R);
  const n = [R[0] * g.n[0] + R[1] * g.n[1] + R[2] * g.n[2], R[3] * g.n[0] + R[4] * g.n[1] + R[5] * g.n[2], R[6] * g.n[0] + R[7] * g.n[1] + R[8] * g.n[2]];
  let out = 0;
  for (let k = 0; k <= 8; k++) {
    const d = (k * w.h) / 4;
    const i = w.voxelAt(mid[0] + n[0] * d, mid[1] + n[1] * d, mid[2] + n[2] * d);
    if (i >= 0 && w.mat[i] && w.owner[i] === c.owner) out = d + w.h / 4;
  }
  return out;
}

/**
 * The cars in winter, drawn (sim/carWinter.js, sim/exhaust.js):
 *
 *  - each pane's frost, glaze, snow and mist: a sheet just off its glass (a plain car's: on its
 *    shaped body's glass, sim/carShape.js: the raked windscreen and rear window, the side windows
 *    leaning in, each a trapezoid; the SUV's on its own), its state two small textures of the
 *    pane's cells (frost, ice, snow, mist; where it was scraped, wet). The frost is fern frost
 *    (render/frostCrystals.js: feathers grown from scratches and specks, each pixel when it grew):
 *    thin frost shows only what grew first, the feathers off the scratches and in from the frame
 *    (it grows from the edges), thick frost all of them over a frosted haze and the hoar's fine fur;
 *    thicker at the pane's foot. A second, finer layer of crystals on a better GPU (frostRes). The
 *    scraped patches' edges ragged (the cells' state read through a warp of about a cell, cut
 *    sharp), the blade's lines left across them; the low sun glints on crystals tilted to it. From
 *    a few metres the crystals blur (mipmaps) to a frosted grey, not a white sheet. The mist inside
 *    a milky veil. From inside the car it blinds you as it blinds an AI driver.
 *  - the snow on its roof, bonnet and boot: a cushion of snow (carSnowSeg cells a side: rounder
 *    on a better GPU) laid along the body's own lines there (a plain car's bonnet slopes down to
 *    its nose), rounded at its edges, its depth a uniform; the rime on the plain car's paint is
 *    the paint's own (render/carShape.js), the SUV's this sheet, thin;
 *  - the snow in its nooks (FEAT-362, AAA-16 (5); sim/carWinter.js W.nooks): a cushion along the windscreen's foot
 *    on the cowl (deepest against the glass; the night's and the falling snow it caught, and the snow the wipers
 *    piled at park on the glass's foot rows: sim/carWipers.js), and one packed in each wheel arch's top, round
 *    over the tyre (a shaped car's: its axles and arch, sim/carShape.js); nookCushions;
 *  - the exhaust's plume: puffs off the tailpipe at the rate it gives off water, as white and as
 *    lasting as plumeMist says (thick in a frost, nothing on a mild dry day, lingering low in
 *    damp), grey to black with a diesel's soot. Out of the pipe low and backward, braked by the
 *    air; then they ride the air's wind (its gusts and a swirl of their own: each puff curls),
 *    spread as they mix (growing, thinning) and only rise a little with their warmth, which they
 *    lose; the cold air holds them down. At most `plume` of them (the tier's).
 */

// (a sheet on a door's side glass goes with the door as it swings: FEAT-260, render/carShape.js DOOR_GLSL)
const PANE_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vView;
  ${DOOR_GLSL}
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(carDoorMove(position, false), 1.0);
    vN = normalize(mat3(modelMatrix) * carDoorMove(normal, true));
    vView = cameraPosition - wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
const PANE_FRAG = /* glsl */ `
  uniform sampler2D uState;  // frost, ice, snow, mist
  uniform sampler2D uState2; // scraped, wet
  uniform sampler2D uCrys;   // render/frostCrystals.js: crystal, when it grew, its tilt, the fur
  uniform vec2 uSize;        // the pane (m)
  uniform vec2 uCells;       // its cells across, up
  uniform float uOct;        // the tier's frostRes
  uniform float uLight;
  uniform float uSeed;
  uniform float uTile;       // m a tile of the crystals
  uniform vec3 uSun;         // towards the sun (world)
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vView;
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
  }
  void main() {
    vec2 m = vUv * uSize;
    // the cells' state read through a warp of about a cell (ragged edges, not the cells' squares)
    vec2 wp = vec2(vnoise(m * 7.0 + uSeed), vnoise(m * 7.0 - uSeed + 7.0)) - 0.5;
    wp += 0.6 * (vec2(vnoise(m * 26.0 + 3.0), vnoise(m * 26.0 - 5.0)) - 0.5);
    vec4 st = texture2D(uState, vUv + wp * 1.4 / uCells);
    vec4 s2 = texture2D(uState2, vUv + wp * 0.8 / uCells);
    float edge = min(min(vUv.x, 1.0 - vUv.x) * uSize.x, min(vUv.y, 1.0 - vUv.y) * uSize.y);
    // the frost: thicker at the pane's foot; cut sharp where it was scraped or melts (a torn edge)
    float fr = clamp(st.r, 0.0, 2.0) * (1.12 - 0.3 * vUv.y);
    fr *= smoothstep(0.03, 0.2, fr + (vnoise(m * 60.0) - 0.5) * 0.16);
    // the crystals grown so far (from the frame in, from the scratches out: what grew first shows first)
    vec4 cr = texture2D(uCrys, m / uTile + vec2(uSeed * 0.37, uSeed * 0.61));
    float grown = fr * 1.2 + 0.35 * exp(-edge / 0.035);
    float feather = cr.r * smoothstep(cr.g - 0.07, cr.g + 0.01, grown);
    float feather2 = 0.0;
    if (uOct > 2.5) {
      vec4 c2 = texture2D(uCrys, m / (uTile * 0.38) + vec2(uSeed * 0.71, uSeed * 0.23));
      feather2 = 0.75 * c2.r * smoothstep(c2.g - 0.07, c2.g + 0.01, grown - 0.12);
    }
    float fur = cr.a * smoothstep(0.35, 1.0, fr);
    // the frosted sheen under the feathers: patchy (thick in drifts, thin between), denser at the frame
    float pch = vnoise(m * 1.6 + uSeed) * 0.6 + vnoise(m * 4.3 - uSeed) * 0.4;
    float haze = smoothstep(0.3, 1.4, fr) * (0.1 + 0.4 * smoothstep(0.25, 0.75, pch)) + 0.22 * fr * exp(-edge / 0.07);
    float frA = clamp(max(max(feather, feather2) * 0.85, haze + fur * 0.22 * smoothstep(0.3, 0.8, pch)), 0.0, 1.0) * step(0.004, fr);
    // the scraper's lines: ridges of frost left along its strokes where it went over
    float ridge = 0.0;
    if (s2.r > 0.04) {
      float q = m.y / 0.016 + vnoise(m * vec2(1.5, 24.0)) * 1.4;
      float r = abs(fract(q) - 0.5);
      ridge = (1.0 - smoothstep(0.02, 0.12, r)) * smoothstep(0.0, 0.18, st.r) * s2.r * 0.7 * (0.4 + 0.6 * vnoise(m * vec2(5.0, 1.0) + 9.0));
      frA = max(frA, ridge);
    }
    float ice = clamp(st.g, 0.0, 1.0) * (0.3 + 0.25 * vnoise(m * 6.0));
    // (snow on the glass: thin, it lies in clumps with the glass between; deep, all over)
    float snN = vnoise(m * 9.0 + 2.0) * 0.6 + vnoise(m * 31.0) * 0.4;
    float sn = max(smoothstep(snN * 0.85, snN * 0.85 + 0.18, clamp(st.b, 0.0, 1.2)), smoothstep(0.6, 0.95, st.b));
    float mist = clamp(st.a, 0.0, 1.0) * (0.75 + 0.25 * vnoise(m * 2.5 + 3.0));
    bool inside = dot(vN, vView) < 0.0;
    float a = 1.0 - (1.0 - frA * 0.93) * (1.0 - ice) * (1.0 - sn) * (1.0 - mist * (inside ? 0.82 : 0.3));
    // (the crystals white, the sheen between them a cool grey: lit by the sun on the side it faces, the sky)
    vec3 cFrost = mix(vec3(0.7, 0.75, 0.82), vec3(0.95, 0.97, 1.0), clamp(max(feather, feather2) * 1.2, 0.0, 1.0));
    // (snow on the glass: grainy, a crust of lumps, sparkling)
    float grain = vnoise(m * 45.0) * 0.5 + vnoise(m * 11.0) * 0.5;
    vec3 cSnow = vec3(0.93, 0.95, 0.99) * (0.78 + 0.22 * grain) + step(0.985, h21(floor(m * 220.0))) * 0.35;
    vec3 cMist = vec3(0.78, 0.8, 0.82);
    vec3 col = mix(cFrost, cSnow, sn);
    col = mix(col, cMist, inside ? mist * 0.7 : mist * 0.2);
    // the low sun glinting on the crystals tilted to it (each its own tilt)
    vec3 V = normalize(vView);
    float tilt = cr.b * 6.2832;
    vec3 Nf = normalize(vN + 0.45 * vec3(cos(tilt), sin(tilt * 1.7), sin(tilt)));
    vec3 Hh = normalize(normalize(uSun) + V);
    float glint = pow(max(0.0, dot(Nf, Hh)), 180.0) * max(feather, fur * 0.6) * (1.0 - sn) * step(0.0, uSun.y);
    float lit = 0.62 + 0.5 * max(0.0, dot(inside ? -vN : vN, normalize(uSun))) * step(0.0, uSun.y);
    col *= lit;
    col += glint * (2.5 + 2.0 * (1.0 - clamp(uSun.y * 2.0, 0.0, 1.0)));
    a = clamp(a + glint * 0.5, 0.0, 1.0);
    gl_FragColor = vec4(col * uLight, a);
  }
`;

/**
 * The snow on a car's roof, bonnet and boot: a lit, standard material (the scene's sun, sky light and
 * shadows on it as on the snow on the ground; drawn by its own unlit shader it came out a dark blue
 * slab in the dawn light), its cushion's shape set on the CPU when its depth changes (a few hundred
 * vertices), its edge ragged where it thins out, the rime a thin grainy sheet.
 */
function snowMaterial() {
  const U = { uDepth: { value: 0 }, uFrost: { value: 0 } };
  const m = new THREE.MeshStandardMaterial({ color: 0xf2f5fa, roughness: 0.82, metalness: 0 });
  m.userData.snow = U;
  patchShader(m, 'carWinter:155', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aProf;
varying float vProf;
varying vec2 vXZ;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vProf = aProf;
vXZ = position.xz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uDepth;
uniform float uFrost;
varying float vProf;
varying vec2 vXZ;
float csH(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`)
      .replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
  {
    // the snow's cover: all of it where it is deep, thinning out ragged at its edges; the rime grainy
    float cover = clamp(uDepth / 0.01, 0.0, 1.0) * smoothstep(0.0, 0.25, vProf + (csH(floor(vXZ * 40.0)) - 0.5) * 0.2);
    float rime = uFrost * 0.55 * (0.7 + 0.3 * csH(floor(vXZ * 90.0)));
    float k = max(cover, rime);
    if (k < 0.5 * csH(floor(vXZ * 120.0)) + 0.02) discard;
    // (the rime greyer: the paint shows between its crystals)
    diffuseColor.rgb *= mix(0.72, 1.0, clamp(cover * 1.5, 0.0, 1.0));
  }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor -= 0.4 * step(0.993, csH(floor(vXZ * 260.0)));`);
  });
  m.customProgramCacheKey = () => 'carSnow1';
  return m;
}



/** The frost's crystals (render/frostCrystals.js), one texture per size, mipmapped (from afar: a frosted grey). */
const crystalTex = new Map();
function crystals(N) {
  if (!crystalTex.has(N)) {
    const { data, size } = frostCrystals(N, 7);
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    crystalTex.set(N, t);
  }
  return crystalTex.get(N);
}

/**
 * A pane's sheet: over its quad (a plain car's shaped glass: a trapezoid, sim/carShape.js) or its
 * parallelogram (o, eu, ev), divided so the trapezoid's uv runs smooth, off the glass by `off` along n.
 */
export function paneSheet(g, off) {
  const nu = g.quad ? 6 : 1, nv = g.quad ? 4 : 1;
  const pos = [], nrm = [], uv = [], idx = [];
  const n = g.n;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv;
      let p;
      if (g.quad) {
        const [a, b, c, d] = g.quad;
        p = [0, 1, 2].map((k) => (1 - v) * ((1 - u) * a[k] + u * b[k]) + v * ((1 - u) * d[k] + u * c[k]));
      } else p = [0, 1, 2].map((k) => g.o[k] + g.eu[k] * u + g.ev[k] * v);
      pos.push(p[0] + n[0] * off, p[1] + n[1] * off, p[2] + n[2] * off);
      nrm.push(...n);
      uv.push(u, v);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = i + (nu + 1) * j, b = a + 1, d = a + nu + 1, e = d + 1;
      idx.push(a, b, e, a, e, d);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

/**
 * A surface's snow cushion's grid (car frame): along its line (a plain car's: the body's height
 * and half width along x, the bonnet sloping to its nose, a little domed across), else flat over
 * o, eu, ev lifted `lift`. → { pos, prof, nu, nv }
 */
export function snowCushion(g, seg, lift = 0) {
  const nu = seg, nv = Math.max(2, Math.round((seg * g.h) / Math.max(0.3, g.w)));
  const pos = [], prof = [];
  const at = (x) => {
    const L = g.line;
    if (x <= L[0][0]) return L[0];
    for (let k = 1; k < L.length; k++)
      if (x <= L[k][0]) {
        const f = (x - L[k - 1][0]) / Math.max(1e-9, L[k][0] - L[k - 1][0]);
        return [x, L[k - 1][1] + (L[k][1] - L[k - 1][1]) * f, L[k - 1][2] + (L[k][2] - L[k - 1][2]) * f];
      }
    return L[L.length - 1];
  };
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv;
      if (g.line) {
        const x = g.o[0] + g.eu[0] * u;
        const [, y, hw] = at(x);
        const z = (2 * v - 1) * hw;
        pos.push(x, y + 0.012 * (1 - (2 * v - 1) ** 2) + lift, z);
      } else pos.push(g.o[0] + g.eu[0] * u + g.ev[0] * v, g.o[1] + lift, g.o[2] + g.eu[2] * u + g.ev[2] * v);
      // a cushion: full in the middle, rounded off to nothing at its edges, a little uneven
      const e = Math.min(u * g.w, (1 - u) * g.w, v * g.h, (1 - v) * g.h);
      const r = Math.min(1, e / 0.12);
      const bump = 1 + 0.12 * Math.sin(u * 17.3 + v * 5.1) * Math.sin(v * 13.7 - u * 3.3);
      prof.push(Math.sqrt(Math.max(0, r * (2 - r))) * bump);
    }
  return { pos, prof, nu, nv };
}

/**
 * The cushions of a car's nooks (car frame; FEAT-362, AAA-16 (5)): the cowl along the windscreen's foot (P.ws: its
 * foot corners; deepest against the glass) and, on a shaped car, one in each wheel arch's top (an arc round the
 * axle under the arch, pressed in towards the wheel). → [{ id, pos, prof, dir (null: up) }]
 */
export function nookCushions(c, P, seg) {
  const R = SNOW_RULES.car;
  const out = [];
  const ws = P.ws;
  const f0 = ws.quad ? ws.quad[0] : ws.o, f1 = ws.quad ? ws.quad[1] : [ws.o[0] + ws.eu[0], ws.o[1] + ws.eu[1], ws.o[2] + ws.eu[2]];
  const eu = [f1[0] - f0[0], 0, f1[2] - f0[2]];
  const g = { o: [f0[0] + 0.01, Math.min(f0[1], f1[1]) - 0.01, f0[2]], eu, ev: [R.cowl.width, 0, 0], w: Math.hypot(...eu), h: R.cowl.width };
  const cw = snowCushion(g, seg, 0);
  // (a wedge: full against the glass, thin where it runs out over the bonnet)
  for (let j = 0, k = 0; j <= cw.nv; j++)
    for (let i = 0; i <= cw.nu; i++, k++) {
      const u = i / cw.nu, v = j / cw.nv;
      const r = Math.min(1, (Math.min(u, 1 - u) * g.w) / 0.12);
      cw.prof[k] = Math.sqrt(r * (2 - r)) * (1 - 0.75 * v * v);
    }
  out.push({ id: 'cowl', pos: cw.pos, prof: cw.prof, dir: null, nu: cw.nu, nv: cw.nv });
  if (c.spec?.dyn === 'multibody') return out;
  const S = carShapeOf(c);
  const A = (R.arch.angle * Math.PI) / 180;
  const nu = Math.max(4, Math.round(seg / 2)), nv = 2;
  const hw = S.W / 2;
  let k = 0;
  for (const ax of S.axles)
    for (const side of [-1, 1]) {
      const pos = [], prof = [], dir = [];
      const r = S.arch - 0.02;
      for (let j = 0; j <= nv; j++)
        for (let i = 0; i <= nu; i++) {
          const t = -A + (2 * A * i) / nu, v = j / nv;
          const z = side * (hw - 0.02 - (S.ww + 0.04) * v);
          pos.push(ax + r * Math.sin(t), S.wr + r * Math.cos(t), z);
          dir.push(-Math.sin(t), -Math.cos(t), 0);
          // (fullest at the arch's top and mid-tread, to nothing at its ends and edges)
          prof.push(Math.cos((t / A) * Math.PI * 0.5) * Math.sin(v * Math.PI) ** 0.5);
        }
      out.push({ id: `arch${k++}`, arch: k - 1, pos, prof, dir, nu, nv });
    }
  return out;
}

/** The panes' and surfaces' sheets of one car. */
function buildCar(c, P, q, world) {
  const group = new THREE.Group();
  group.rotation.order = 'YZX';
  const W = c.winter;
  const shaped = !!P.ws.quad;
  const panes = {};
  const cry = crystals(q.frostTex ?? 256);
  for (const id of PANES) {
    const S = W.panes[id];
    const g = P[id];
    // (a plain car's shaped glass: its voxels hidden under it; else off the voxels standing out)
    let geo = paneSheet(g, 0.012 + (shaped ? 0 : voxelProud(world, c, g)));
    // (a side window's sheet over a door: each part of it on its door, FEAT-260)
    const doors = shaped && (id === 'sideL' || id === 'sideR') ? carDoors(c) : null;
    if (doors) geo = doorSplit(geo, doors, (D, x, y, z) => Math.sign(z) === D.side && x > D.x0 && x < D.x1);
    const data = new Uint8Array(S.nu * S.nv * 4), data2 = new Uint8Array(S.nu * S.nv * 4);
    const tex = new THREE.DataTexture(data, S.nu, S.nv, THREE.RGBAFormat);
    const tex2 = new THREE.DataTexture(data2, S.nu, S.nv, THREE.RGBAFormat);
    for (const t of [tex, tex2]) {
      t.magFilter = THREE.LinearFilter;
      t.minFilter = THREE.LinearFilter;
      t.needsUpdate = true;
    }
    const mat = new THREE.ShaderMaterial({
      vertexShader: PANE_VERT, fragmentShader: PANE_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: {
        uState: { value: tex }, uState2: { value: tex2 }, uCrys: { value: cry }, uSize: { value: new THREE.Vector2(g.w, g.h) }, uCells: { value: new THREE.Vector2(S.nu, S.nv) },
        uOct: { value: q.frostRes }, uLight: { value: 1 }, uSeed: { value: Math.random() * 10 }, uTile: { value: 1.1 }, uSun: { value: new THREE.Vector3(0.4, 0.3, 0.2) },
        uDoor: { value: Array.from({ length: MAX_DOORS }, () => new THREE.Vector4()) },
      },
    });
    if (doors) mat.userData.doors = (geo.userData.doors ?? []).map((k) => doors[k]);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 3;
    group.add(mesh);
    panes[id] = { mesh, tex, tex2, data, data2, seen: -1 };
  }
  const surfs = {};
  for (const id of SURFACES) {
    const g = P[id];
    const { pos, prof, nu, nv } = snowCushion(g, q.carSnowSeg, g.line ? 0 : voxelProud(world, c, g));
    const idx = [];
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = i + (nu + 1) * j, b = a + 1, d = a + nu + 1, e = d + 1;
        idx.push(a, d, b, b, d, e);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aProf', new THREE.Float32BufferAttribute(prof, 1));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = snowMaterial();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    // (the cushion's base, the depth it is raised to now: raised again when it changes by a millimetre)
    surfs[id] = { mesh, mat, base: Float32Array.from(pos), prof: Float32Array.from(prof), d: -1 };
  }
  // its nooks' cushions (FEAT-362): the cowl, the wheel arches
  const nooks = [];
  for (const N of nookCushions(c, P, q.carSnowSeg)) {
    const idx = [];
    for (let j = 0; j < N.nv; j++)
      for (let i = 0; i < N.nu; i++) {
        const a = i + (N.nu + 1) * j, b = a + 1, d = a + N.nu + 1, e = d + 1;
        idx.push(a, d, b, b, d, e);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(N.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aProf', new THREE.Float32BufferAttribute(N.prof, 1));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = snowMaterial();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 2;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.visible = false;
    group.add(mesh);
    nooks.push({ id: N.id, arch: N.arch, mesh, mat, base: Float32Array.from(N.pos), prof: Float32Array.from(N.prof), dir: N.dir ? Float32Array.from(N.dir) : null, d: -1 });
  }
  return { group, panes, surfs, nooks, q, shaped };
}

/**
 * A nook's snow as drawn (m): the cowl's (sim/carWinter.js W.nooks.cowl) and pile × the snow the wipers piled on the
 * windscreen's foot row (sim/carWipers.js: at park), at most cowl.max; an arch's (W.nooks.arch[k]).
 */
export function nookDepth(W, id) {
  const N = W?.nooks;
  if (!N) return 0;
  if (id !== 'cowl') return N.arch[Number(String(id).replace('arch', ''))] ?? 0;
  const C = SNOW_RULES.car.cowl;
  const P = W.panes?.ws;
  let foot = 0;
  if (P) {
    for (let q = 0; q < P.nu; q++) foot += P.snow[q];
    foot /= P.nu;
  }
  return Math.min(C.max, N.cowl + C.pile * foot);
}

export class CarWinterRenderer {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.items = new Map();
    this.q = { frostRes: 3, carSnowSeg: 16, plume: 1400, frostTex: 256 };
    this.wind = null; // the weather's wind at the ground ([x, 0, z] m/s: render/view.js), under the air's
    this.light = 1;
    this.makePuffs(4000);
  }

  makePuffs(cap) {
    this.cap = cap;
    this.pos = new Float32Array(cap * 3);
    this.vel = new Float32Array(cap * 3);
    this.age = new Float32Array(cap);
    this.life = new Float32Array(cap);
    this.s0 = new Float32Array(cap);
    this.a0 = new Float32Array(cap);
    this.rise = new Float32Array(cap);
    this.ph = new Float32Array(cap); // (its swirl's phase)
    this.tint = new Float32Array(cap * 3);
    this.size = new Float32Array(cap);
    this.col = new Float32Array(cap * 4);
    this.n = 0;
    // drawn by the one particle system (render/particles.js: a stream of 'steam', lit as a matt thing,
    // forward scattering against the sun, soft against the ground and the car; PLAN3 EB): their motion
    // (the jet braked to the air sampled where they are, the curl, the warmth's rise) is worked out here
    this.fx = null;
    this.stream = null;
  }

  /** The stream the puffs are drawn in (the view's system; one of its own off the view). */
  puffStream() {
    if (this.stream) return this.stream;
    this.fx = particlesFor(this.root);
    this.ownFx = !this.fx;
    if (this.ownFx) this.fx = new ParticleSystem(this.root, { cap: { glow: 16, lit: 16 } });
    return (this.stream = this.fx.stream('carExhaust', 'steam', this.cap));
  }

  /** The tier's detail (render/quality.js: frostRes, carSnowSeg, plume). */
  setQuality(P) {
    const q = { frostRes: P?.frostRes ?? 3, carSnowSeg: P?.carSnowSeg ?? 16, plume: Math.min(this.cap, P?.plume ?? 1400), frostTex: P?.frostTex ?? 256 };
    const rebuild = q.carSnowSeg !== this.q.carSnowSeg || q.frostTex !== this.q.frostTex;
    this.q = q;
    for (const [c, m] of this.items) {
      for (const k in m.panes) m.panes[k].mesh.material.uniforms.uOct.value = q.frostRes;
      if (rebuild) this.drop(c);
    }
  }

  drop(c) {
    const m = this.items.get(c);
    if (!m) return;
    this.root.remove(m.group);
    m.group.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose();
    });
    for (const k in m.panes) {
      m.panes[k].tex.dispose();
      m.panes[k].tex2.dispose();
    }
    this.items.delete(c);
  }

  clear() {
    for (const c of [...this.items.keys()]) this.drop(c);
    this.n = 0;
    this.col.fill(0);
  }

  /** air(p): { T, RH, wind } at a point (render/view.js updateBreath's). */
  update(dt, world, uScale, air, sun) {
    void uScale;
    const live = new Set();
    for (const c of world?.cars ?? []) {
      const W = c.winter;
      if (W) live.add(c);
      if (W && this.showsWinter(W)) this.drawCar(c, W, sun, world);
      else if (this.items.has(c)) this.items.get(c).group.visible = false;
      this.drawWipers(c, W);
      if (c.exhaust?.on) this.emit(c, dt, air);
    }
    for (const c of [...this.items.keys()]) if (!live.has(c)) this.drop(c);
    // (the wipers of a car gone from the world drawn: another place's)
    if (this.wipers) for (const [c, m] of [...this.wipers]) if (!live.has(c)) (this.root.remove(m.group), this.wipers.delete(c));
    this.stepPuffs(dt, air);
  }

  /**
   * The SUV of parts' wipers (sim/carWipers.js: its blades from the rig file's suv family, their angle): an arm with
   * its blade on the glass for each, swept about its pivot, drawn while they run or are not yet parked. (A shaped
   * body draws its own, parked or not: render/carShape.js.)
   */
  drawWipers(c, W) {
    let m = this.wipers?.get(c);
    const S = c.wipers;
    const B = c.spec?.dyn === 'multibody' && S ? wiperBlades(c) : [];
    const on = B.length > 0 && (S.mode !== 'off' || S.f > 0.001 || S.R.f > 0.001);
    if (!on) {
      if (m) m.group.visible = false;
      return;
    }
    void W;
    if (!m) {
      this.wipers ??= new Map();
      this.wiperGeo ??= new THREE.BoxGeometry(1, 0.018, 0.022);
      this.wiperMat ??= mat('gunmetal', { color: 0x141517, rough: 0.55, metal: 0.4 });
      const group = new THREE.Group();
      group.rotation.order = 'YZX';
      const arms = B.map(() => {
        const a = new THREE.Mesh(this.wiperGeo, this.wiperMat);
        a.castShadow = false;
        group.add(a);
        return a;
      });
      this.root.add(group);
      m = { group, arms };
      this.wipers.set(c, m);
    }
    m.group.visible = true;
    m.group.position.set(c.x, c.y, c.z);
    m.group.rotation.set((c.rollG ?? c.roll ?? 0) + (c.rollS ?? 0), c.yaw, (c.pitchG ?? c.pitch ?? 0) + (c.pitchS ?? 0));
    B.forEach((b, k) => {
      const th = bladeAngle(c, b);
      const d = [0, 1, 2].map((i) => b.dir * b.U[i] * Math.cos(th) + b.V[i] * Math.sin(th));
      // (its frame: x along the blade, y off the glass, z across it)
      const X = new THREE.Vector3(...d).normalize(), Y = new THREE.Vector3(...b.N).normalize(), Z = new THREE.Vector3().crossVectors(X, Y).normalize();
      const M = new THREE.Matrix4().makeBasis(X, Y, Z);
      const R = b.arm + b.len / 2;
      const a = m.arms[k];
      a.position.set(b.at[0] + b.N[0] * 0.018 + d[0] * R * 0.5, b.at[1] + b.N[1] * 0.018 + d[1] * R * 0.5, b.at[2] + b.N[2] * 0.018 + d[2] * R * 0.5);
      a.quaternion.setFromRotationMatrix(M);
      a.scale.set(R, 1, 1);
    });
  }

  showsWinter(W) {
    if (W.bodyFrost > 0.02) return true;
    for (const id of SURFACES) if (W.surf[id].d > 0.002) return true;
    if (W.nooks && (nookDepth(W, 'cowl') > 0.002 || W.nooks.arch.some((a) => a > 0.002))) return true;
    for (const id of PANES) {
      const P = W.panes[id];
      for (let i = 0; i < P.clear.length; i += 7) if (P.clear[i] < 0.97) return true;
    }
    return false;
  }

  drawCar(c, W, sun, world) {
    let m = this.items.get(c);
    if (!m) {
      m = buildCar(c, W.geo, this.q, world);
      this.root.add(m.group);
      this.items.set(c, m);
    }
    m.group.visible = true;
    m.group.position.set(c.x, c.y, c.z);
    // (as render/cars.js: the ground's slope, and the body on its springs)
    m.group.rotation.set((c.rollG ?? c.roll ?? 0) + (c.rollS ?? 0), c.yaw, (c.pitchG ?? c.pitch ?? 0) + (c.pitchS ?? 0));
    for (const id of PANES) {
      const S = W.panes[id], R = m.panes[id];
      const U = R.mesh.material.uniforms;
      U.uLight.value = this.light;
      if (sun) U.uSun.value.set(sun[0], sun[1], sun[2]);
      // (its doors as the sim has them open: the sheet on a door's glass with it)
      const DS = R.mesh.material.userData.doors;
      if (DS) DS.forEach((D, k) => doorUniform(D, doorOpenness(c, D.id), U.uDoor.value[k]));
      if (R.seen === S.version) continue;
      R.seen = S.version;
      const d = R.data, d2 = R.data2;
      for (let i = 0; i < S.clear.length; i++) {
        d[i * 4] = Math.min(255, S.frost[i] * 255);
        d[i * 4 + 1] = Math.min(255, S.ice[i] * 255);
        d[i * 4 + 2] = Math.min(255, (S.snow[i] / 0.006) * 255);
        d[i * 4 + 3] = Math.min(255, S.mist[i] * 255);
        d2[i * 4] = Math.min(255, (S.scr?.[i] ?? 0) * 255);
        d2[i * 4 + 1] = Math.min(255, (S.wet[i] / 0.05) * 255);
      }
      R.tex.needsUpdate = true;
      R.tex2.needsUpdate = true;
    }
    for (const id of SURFACES) {
      const R = m.surfs[id];
      const U = R.mat.userData.snow;
      const d = W.surf[id].d;
      U.uDepth.value = d;
      // (a plain car's rime is its paint's own: render/carShape.js)
      U.uFrost.value = m.shaped || (id === 'bonnet' && (c.engineT ?? -99) > 20) ? 0 : W.bodyFrost;
      R.mesh.visible = d > 0.0005 || U.uFrost.value > 0.01;
      if (Math.abs(d - R.d) > 0.001) {
        // the cushion raised to its depth (deepest in its middle, rounded off to nothing at its edges)
        R.d = d;
        const P = R.mesh.geometry.attributes.position;
        for (let i = 0; i < R.prof.length; i++) P.array[i * 3 + 1] = R.base[i * 3 + 1] + d * R.prof[i] + 0.004;
        P.needsUpdate = true;
        R.mesh.geometry.computeVertexNormals();
        R.mesh.geometry.computeBoundingSphere();
      }
    }
    this.drawNooks(m, W);
  }

  /** The nooks' cushions raised to their snow (FEAT-362): the cowl's caught snow and the wipers' pile at park; the arches'. */
  drawNooks(m, W) {
    const N = W.nooks;
    if (!N || !m.nooks) return;
    for (const R of m.nooks) {
      const d = R.id === 'cowl' ? nookDepth(W, 'cowl') : N.arch[R.arch] ?? 0;
      R.mat.userData.snow.uDepth.value = d;
      R.mat.userData.snow.uFrost.value = 0;
      R.mesh.visible = d > 0.002;
      if (!R.mesh.visible || Math.abs(d - R.d) <= 0.001) continue;
      R.d = d;
      const P = R.mesh.geometry.attributes.position;
      for (let i = 0; i < R.prof.length; i++) {
        const k = d * R.prof[i];
        if (R.dir) for (let a = 0; a < 3; a++) P.array[i * 3 + a] = R.base[i * 3 + a] + R.dir[i * 3 + a] * k;
        else P.array[i * 3 + 1] = R.base[i * 3 + 1] + k + 0.004;
      }
      P.needsUpdate = true;
      R.mesh.geometry.computeVertexNormals();
      R.mesh.geometry.computeBoundingSphere();
    }
  }

  /** Puffs off a running car's tailpipe. */
  emit(c, dt, air) {
    const X = c.exhaust;
    const A = air?.(X.p);
    if (!A) return;
    const mist = X.mist;
    const sooty = Math.min(1, X.soot * 4e4);
    const show = Math.max(mist, sooty * 0.8);
    if (show < 0.03) return;
    // puffs a second: with the gas (an idle's ~10, a rev's burst)
    const rate = (8 + X.rate * 2.5e4 + X.puff * 60) * (0.5 + 0.5 * show);
    c._puffAcc = (c._puffAcc ?? 0) + rate * dt;
    const max = this.q.plume;
    const damp = Math.max(0, (A.RH ?? 0.6) - 0.7) / 0.3;
    // (this frame's puffs strung along the way the pipe went since the last frame, each as old as
    // the time since it left it: all put at the pipe's point now, a slow frame's dozen came out as
    // one dense white ball a frame, a burst behind the car (winterPass at a few frames a second))
    const last = c._puffFrom && Math.hypot(X.p[0] - c._puffFrom[0], X.p[2] - c._puffFrom[2]) < 6 ? c._puffFrom : X.p;
    c._puffFrom = X.p.slice();
    const nNew = Math.max(1, Math.floor(c._puffAcc));
    let j = 0;
    while (c._puffAcc >= 1 && this.n < max) {
      c._puffAcc -= 1;
      const i = this.n++;
      const u = Math.min(1, Math.max(0, (j + 0.5 + (Math.random() - 0.5) * 0.6) / nNew));
      j++;
      const sp = 1.2 + 2.5 * X.load + 3 * X.puff;
      for (let k = 0; k < 3; k++) {
        this.pos[i * 3 + k] = last[k] + (X.p[k] - last[k]) * u + (Math.random() - 0.5) * 0.03;
        this.vel[i * 3 + k] = X.dir[k] * sp + (X.v?.[k] ?? 0) * 0.5 + (Math.random() - 0.5) * 0.25;
      }
      this.age[i] = (1 - u) * Math.min(dt, 0.5);
      // (in a frost it hangs: seconds; in mild dry air it is gone at once; damp air holds it longer, low)
      // (a wind mixes it away sooner: in winterPass's 11 m/s its ~9 s carried each puff 100 m, spread
      // too thin to see; it lasts ~2.5 s there, a plume streaming a few metres behind the car)
      const ww = this.wind ? Math.hypot(this.wind[0], this.wind[2]) : 0;
      this.life[i] = (0.8 + 5.5 * mist + 4 * damp * mist + sooty * 2 + Math.random() * 0.8) / (1 + 0.25 * ww);
      // (puffs overlapping into one plume: each wide and faint, not a bright small sprite)
      this.s0[i] = 0.16 + 0.08 * Math.random() + 0.08 * X.puff;
      // (each faint: the vapour is seen where many overlap, a veil, not a lit white ball)
      this.a0[i] = Math.min(0.34, 0.07 + 0.32 * show);
      // (its warmth's rise at the pipe: it fades as it mixes, stepPuffs)
      this.rise[i] = (0.3 + 0.4 * (1 - X.cold)) * (1 - 0.7 * damp);
      this.ph[i] = Math.random() * 6.2832;
      this.size[i] = 0;
      const g = 0.93 - 0.8 * sooty * X.dark;
      this.tint[i * 3] = g;
      this.tint[i * 3 + 1] = g + 0.01;
      this.tint[i * 3 + 2] = g + 0.03;
    }
    if (c._puffAcc > 1) c._puffAcc = 1;
  }

  /**
   * The puffs moved on (dt s; air(p): the air's { wind } at a point). Each is braked from its jet
   * to the wind: the air's horizontal wind where it is (sampled every few puffs; where the air's
   * cells near the ground are calmer than the weather's wind, that wind), not the air's updraft
   * over the warm pipe (its coarse cells would carry every puff straight up); a swirl of its own
   * (eddies growing with it: it curls); its warmth's rise fading as it mixes into the cold air
   * (a few tens of cm, not a column); growing as it spreads, thinning, gone at the end of its life.
   */
  stepPuffs(dt, air) {
    let j = 0;
    // (lit by the particle system as a matt thing: the sun's, the sky's light on it; its colour the vapour's)
    const L = 1;
    const ww = this.wind ?? [0, 0, 0];
    const wW = Math.hypot(ww[0], ww[2]);
    this.time = (this.time ?? 0) + dt;
    const T = this.time;
    for (let i = 0; i < this.n; i++) {
      const age = (this.age[i] += dt);
      if (age >= this.life[i]) continue;
      const k3 = i * 3;
      const px = this.pos[k3], py = this.pos[k3 + 1], pz = this.pos[k3 + 2];
      const A = (i & 7) === 0 || !this._wind ? air?.([px, py, pz]) : null;
      if (A?.wind) {
        // (the air's horizontal wind; topped up towards the weather's where the cells are calmer)
        const ax = A.wind[0], az = A.wind[2], aw = Math.hypot(ax, az);
        const f = wW > 0.05 && aw < 0.7 * wW ? 1 - aw / (0.7 * wW) : 0;
        this._wind = [ax + (ww[0] * 0.8 - ax) * f, 0.04 * (A.wind[1] ?? 0), az + (ww[2] * 0.8 - az) * f];
      } else if (!this._wind) this._wind = [ww[0] * 0.8, 0, ww[2] * 0.8];
      const wv = this._wind;
      // its swirl: eddies the size of it, turning over as it goes (curl of a cheap field)
      const ph = this.ph[i];
      const s = this.size[i] || this.s0[i];
      const k = 1 / Math.max(0.25, s * 1.6);
      const amp = (0.18 + 0.22 * Math.hypot(wv[0], wv[2])) * Math.min(1, age * 1.5);
      const sx = amp * Math.sin(py * k * 3.1 + T * 1.3 + ph);
      const sy = amp * 0.6 * Math.sin(pz * k * 2.3 + T * 1.7 + ph * 1.9) * Math.cos(px * k * 1.7 + ph);
      const sz = amp * Math.cos(px * k * 2.7 - T * 1.1 + ph * 2.3);
      // braked to the air (fast at first: a jet into still air loses its speed in ~0.3 m)
      const brake = Math.exp(-dt * (age < 0.5 ? 3.2 : 1.6));
      const tgt = [wv[0] + sx, wv[1] + sy, wv[2] + sz];
      for (let q = 0; q < 3; q++) {
        this.vel[k3 + q] = tgt[q] + (this.vel[k3 + q] - tgt[q]) * brake;
        this.pos[k3 + q] += this.vel[k3 + q] * dt;
      }
      // its warmth: a rise that fades as it mixes (in frost air in a second or two)
      this.pos[k3 + 1] += this.rise[i] * Math.exp(-age / 1.4) * dt;
      if (this.pos[k3 + 1] < 0.05 + 0.2 * s) this.pos[k3 + 1] = 0.05 + 0.2 * s;
      const t = age / this.life[i];
      this.size[i] = this.s0[i] * (1 + 7 * Math.sqrt(t) + 2 * t);
      // (in within a tenth of a second of the pipe, not a twelfth of its life: a long-lived puff came in
      // metres downwind, the plume's dense start never drawn)
      const a = (this.a0[i] * Math.min(1, age * 10) * (1 - t) ** 1.2) / (1 + 0.5 * t);
      if (j !== i) this.copy(i, j);
      const o = j * 4;
      this.col[o] = this.tint[j * 3] * L;
      this.col[o + 1] = this.tint[j * 3 + 1] * L;
      this.col[o + 2] = this.tint[j * 3 + 2] * L;
      this.col[o + 3] = a;
      j++;
    }
    for (let i = j; i < this.n; i++) this.col[i * 4 + 3] = 0;
    this.n = j;
    const S = this.puffStream();
    S.begin();
    for (let i = 0; i < j; i++) S.add(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2], this.size[i], this.col[i * 4], this.col[i * 4 + 1], this.col[i * 4 + 2], this.col[i * 4 + 3]);
    S.end();
    if (this.ownFx) this.fx.update(dt);
  }

  copy(i, j) {
    for (let k = 0; k < 3; k++) {
      this.pos[j * 3 + k] = this.pos[i * 3 + k];
      this.vel[j * 3 + k] = this.vel[i * 3 + k];
      this.tint[j * 3 + k] = this.tint[i * 3 + k];
    }
    this.age[j] = this.age[i];
    this.life[j] = this.life[i];
    this.s0[j] = this.s0[i];
    this.a0[j] = this.a0[i];
    this.rise[j] = this.rise[i];
    this.size[j] = this.size[i];
    this.ph[j] = this.ph[i];
  }
}
