import { LIVE } from './quality.js';
import { alwaysDrawn } from './culling.js';
import * as THREE from 'three';
import { carrierHullEnds } from './hull.js';
import { WATER_GLSL, WATER_SURFACE_GLSL, WAKE_GLSL, DRY_GLSL } from './waterOptics.js';
import { WATER_UNIFORMS, setWaterSwash } from './waterSurface.js';
import { SWASH } from './waterOptics.js';
import { funnelDepth } from '../sim/stirrers.js';
import { waveSpectrum } from '../sim/buoyancy.js';
import { shoalFactor, shoreWave, SWASH_RUN } from '../sim/seaState.js';
import { SHORE_UNIFORMS, SHORE_GLSL, SWASH_GLSL, ShoreField } from './oceanShore.js';
import { COAST_GLSL, COAST_FOAM, SWASH_FAR, coastDistance, seaGrid } from './coastFoam.js';
import { halfBreadth, stemX, sternX } from '../vehicles/ship/frigateLayout.js';
import { patchShader } from './shaderPatch.js';
import { prevTime, ssrOwn } from './velocity.js';
import { SSR_BLEND_TRACE_UNIFORMS, SSR_BLEND_SEA_GLSL } from './ssr.js';

/**
 * The open sea around a ship or an island.
 *
 *  - Waves: a sum of Gerstner (trochoidal) waves, travelling with the wind. Their
 *    height follows the wind speed of the weather (a fully developed sea:
 *    significant wave height ≈ 0.025·U², capped for the scale of the scenes), with
 *    a low swell even in a calm; longer waves travel faster (deep-water dispersion,
 *    ω = √(g·k)). Small ripples and rain rings are added to the normals only.
 *  - Colour: from the depth of the water down to the real bottom under it (the
 *    voxels: a depth map rebuilt as the ground changes, e.g. when lava runs into
 *    the sea). Shallow water over sand is clear and turquoise (you see the bottom),
 *    deep water is dark blue; out beyond the scene the bottom falls away as a shelf.
 *    The scene (render/waterMirror.js) or the sky is reflected by the Fresnel equations
 *    (n = 1.333), more at grazing angles; a grey sky makes a grey-green sea. Where the
 *    scene behind it is there to be seen, the floor is seen through the water bent by
 *    Snell's law and shifted by the waves' slopes (the floor drawn under the sea is
 *    tinted for its depth already: render/waterSurface.js addUnderwater).
 *  - Against land: the waves shoal (by the depth: Ks = √(c_g0 / c_g), no higher than 0.78 of it),
 *    turn to face the shore (refraction) and break, spilling or plunging by the beach's slope
 *    (render/oceanShore.js, the simulation's sim/seaState.js); foam lies along the waterline. The
 *    tide moves the sea's level (sim/seaState.js stepSeaState): the shoreline and the wet sand with it.
 *  - Against a hull: the waves are damped in its lee and slap against it, with
 *    foam along the waterline of the hull. Whitecaps on the crests in a strong wind.
 *  - Optics (render/waterOptics.js): the light coming back up is the floor's (sand in the
 *    shallows: turquoise, red going first) or the water's own scattered light (deep blue);
 *    turbidity makes it brown-green and less clear, turbulence chops it up (more foam, sediment
 *    stirred up near the shore), grease calms the ripples in glassy patches with a rainbow
 *    sheen and less foam. The sun glitters on the waves (its real direction and strength).
 *  - A whirlpool (sim/stirrers.js): the sea leaves a hole for its funnel (render/stirrers.js)
 *    and its waves die down round it.
 *
 * It is a MeshStandardMaterial with the waves and the colour patched in, so the
 * sun, its shadows, fog and tone mapping work as on everything else.
 */
const MAX_WAVES = 8;
export const SHIP_FOAM = 6; // ships whose waterline and wake the sea draws (setShipFoam)

let FRIGATE_WL = null;
/** The step (m) the sea's mesh follows the camera in: its fine middle's ring spacing (inner m over 60 % of the rings). */
export function oceanSnap(inner, rings) {
  return inner / (0.6 * Math.max(1, rings));
}
/**
 * Where the sea's mesh goes (its position's x and z in the world's frame) to have its fine middle
 * under the camera at cam ([x, y, z]): center the mesh's own middle (the scene's), in steps of snap.
 */
export function oceanOffset(cam, center, snap) {
  const s = snap > 0 ? snap : 1;
  return [Math.round((cam[0] - center[0]) / s) * s, Math.round((cam[2] - center[1]) / s) * s];
}

/** The frigate's waterline (src/vehicles/ship/frigateLayout.js): half her length on it, her half beam, its middle (her frame's x). */
export function frigateWaterline() {
  if (FRIGATE_WL) return FRIGATE_WL;
  const xf = stemX(0), xs = sternX(0);
  let hb = 0;
  for (let k = 0; k <= 60; k++) hb = Math.max(hb, halfBreadth(xs + ((xf - xs) * k) / 60, 0));
  // (her waterline's half breadth along her, as a share of her half beam, at WL_N points (closer at the ends, where she fines fast: u = sin(pi/2 s), s even) from the
  // stern (u = -1) to the stem (u = 1): the sea's foam hugs it, oShipFoam)
  const mid = (xf + xs) / 2, hl = (xf - xs) / 2;
  const prof = Array.from({ length: WL_N }, (_, k) => halfBreadth(mid + hl * Math.sin((Math.PI / 2) * (-1 + (2 * k) / (WL_N - 1))), 0) / hb);
  return (FRIGATE_WL = { halfLength: hl, halfBeam: hb, mid, prof });
}
const WL_N = 25;

/**
 * Her waterline's half breadth (m) at a (m along her from the middle of her waterline, forward):
 * the profile's points joined (as the sea's shader does), for half length L and half beam W.
 */
export function waterlineHalf(a, L, W) {
  const P = frigateWaterline().prof;
  const t = ((Math.asin(Math.min(1, Math.max(-1, a / L))) / (Math.PI / 2) + 1) / 2) * (WL_N - 1);
  const k = Math.min(WL_N - 2, Math.floor(t));
  return W * (P[k] + (P[k + 1] - P[k]) * (t - k));
}

/** How far (m) out of her waterline a point (a along her, b across) lies (as oWLOut): < 0 inside her. */
export function waterlineOut(a, b, L, W) {
  b = Math.abs(b);
  if (Math.abs(a) < L) return b - waterlineHalf(a, L, W);
  const e = waterlineHalf(Math.sign(a) * L, L, W);
  return Math.hypot(Math.abs(a) - L, Math.max(0, b - e));
}

/**
 * The ships afloat for the sea's foam (Ocean.setShipFoam), the nearest to eye ([x, y, z]) first: each
 * { x, z, c, s (her heading's way on the sea), halfLength, halfBeam, speed, mid }. Not a ship sunk
 * (gone under) or one held far off out of the way (the intro's pirate before her beat).
 */
export function shipFoamOf(world, eye = null) {
  const out = [];
  const WL = frigateWaterline();
  for (const F of world?.frigates ?? []) {
    const S = F.ship;
    if (!S?.toWorld || (F.damage?.sunk && (F.damage.sinkT ?? 0) > 20)) continue;
    const o = S.toWorld([0, 0, 0]);
    const f = S.toWorld([1, 0, 0]);
    let c = f[0] - o[0], s = f[2] - o[2];
    const l = Math.hypot(c, s);
    if (!(l > 1e-6) || !Number.isFinite(o[0])) continue;
    c /= l;
    s /= l;
    // (her hull out of the sea or deep under it: no waterline)
    const lv = F.level ?? S.level ?? 0;
    if (Math.abs(o[1] - lv) > 4) continue;
    out.push({ x: o[0], z: o[2], c, s, halfLength: WL.halfLength, halfBeam: WL.halfBeam, speed: Math.abs(S.state?.speed ?? 0), mid: WL.mid, d: eye ? Math.hypot(o[0] - eye[0], o[2] - eye[2]) : 0 });
  }
  out.sort((a, b) => a.d - b.d);
  return out.slice(0, SHIP_FOAM);
}
export const DEEP = 12; // depth (m) the depth map saturates at
export const SHALLOW = 2; // depth (m) the depth map's fine channel saturates at
const SHALLOW_R = 2.5; // m: how far the shallows' depth is smoothed each way (a beach's terraces)
/** The ground's height over the still sea in the depth map's fourth channel: from ELEV[0] (and the water deeper) to ELEV[1] m. */
export const ELEV = [-0.5, 1];

/**
 * The shallows' depth smoothed over the voxels' terraces (a beach's steps a quarter metre high and
 * metres wide): from raw (m per column, 0 on land), nx × nz, a box of r columns each way along x
 * then z, twice (a tent ~4r wide), over the columns not more than 0.6 m deeper or shallower than
 * this one (a quay's wall, a reef's edge kept sharp). Only under SHALLOW m. Returns out[0 .. nx·nz).
 */
export function shallowDepth(raw, nx, nz, r, out = new Float32Array(nx * nz * 2)) {
  const n = nx * nz;
  const A = out.subarray(0, n), B = out.subarray(n, 2 * n);
  for (let k = 0; k < n; k++) A[k] = Math.min(raw[k], SHALLOW + 1);
  const pass = (src, dst, dx, len, other) => {
    for (let o = 0; o < other; o++)
      for (let i = 0; i < len; i++) {
        const k = dx === 1 ? i + nx * o : o + nx * i;
        const c = src[k];
        if (c > SHALLOW + 0.5) {
          dst[k] = c;
          continue;
        }
        let s = 0, m = 0;
        for (let j = Math.max(0, i - r); j <= Math.min(len - 1, i + r); j++) {
          const v = src[dx === 1 ? j + nx * o : o + nx * j];
          if (Math.abs(v - c) > 0.6) continue;
          s += v;
          m++;
        }
        dst[k] = s / m;
      }
  };
  for (let it = 0; it < 2; it++) {
    pass(A, B, 1, nx, nz);
    pass(B, A, nx, nz, nx);
  }
  // (land stays land: the sea meets the sand where the voxels say)
  for (let k = 0; k < n; k++) if (raw[k] <= 0) A[k] = 0;
  return A;
}

/** A height over the still sea (m) as the depth map's fourth channel's byte (ELEV). */
export const elevByte = (e) => Math.round(Math.max(0, Math.min(1, (e - ELEV[0]) / (ELEV[1] - ELEV[0]))) * 255);

/**
 * The ground's height over the still sea per column (m; the water: minus its depth, the shallows'
 * smoothed one), the land's tops smoothed over the voxels' terraces as the shallows are (a box of
 * SHALLOW_R each way, twice, over the land's columns not more than 0.6 m off: a wall kept sharp),
 * as the surface's mesh ramps them (render/mesher.js): the ground the swash runs up
 * (render/oceanShore.js). raw: the water's depth per column (0 on land), fine: shallowDepth's;
 * out: nx·nz·2 floats to work in. Returns out[0 .. nx·nz).
 */
export function groundElevation(w, raw, fine, level, out = new Float32Array(w.nx * w.nz * 2)) {
  const { nx, nz, ny, h, mat } = w;
  const n = nx * nz;
  const A = out.subarray(0, n), B = out.subarray(n, 2 * n);
  for (let c = 0; c < n; c++) {
    if (raw[c] > 0) {
      A[c] = -Math.min(fine[c], -ELEV[0] + 0.5);
      continue;
    }
    const cx = c % nx, cz = (c / nx) | 0;
    let y = w.colTop ? w.colTop[c] : ny - 1;
    if (!w.colTop) while (y > 0 && !mat[cx + nx * (y + ny * cz)]) y--;
    A[c] = Math.min(ELEV[1] + 0.5, (y + 1) * h - level);
  }
  const r = Math.max(1, Math.round(SHALLOW_R / h));
  const pass = (src, dst, alongX) => {
    const len = alongX ? nx : nz, other = alongX ? nz : nx;
    for (let o = 0; o < other; o++)
      for (let i = 0; i < len; i++) {
        const k = alongX ? i + nx * o : o + nx * i;
        const v0 = src[k];
        // (the water's: shallowDepth's already; the land's smoothed over the land's columns only)
        if (raw[k] > 0) {
          dst[k] = v0;
          continue;
        }
        // (and over the water's columns next to it: the waterline's voxel steps were a jump from the
        // water's smoothed depth to the land's smoothed top, so the swash's front, crossing it at its
        // low heights, filled the sand in the waterline's squares; across it the ramp runs on: PLAN3 DU)
        let sum = 0, m = 0;
        for (let j = Math.max(0, i - r); j <= Math.min(len - 1, i + r); j++) {
          const kk = alongX ? j + nx * o : o + nx * j;
          const v = src[kk];
          if (Math.abs(v - v0) > 0.6) continue;
          sum += v;
          m++;
        }
        dst[k] = sum / m;
      }
  };
  for (let it = 0; it < 2; it++) {
    pass(A, B, true);
    pass(B, A, false);
  }
  return A;
}

/**
 * How near the water each column is (the shore): from a depth map D (0: land), nx × nz, 255 over
 * the water falling to 0 at `reach` columns inland of it (a chamfer distance, two passes).
 * out: a Float32Array (nx · nz) to work in; returns it holding the bytes' values (0..255).
 */
export function shoreNear(D, nx, nz, reach, out = new Float32Array(nx * nz)) {
  const n = nx * nz;
  for (let k = 0; k < n; k++) out[k] = D[k] > 0 ? 0 : 1e6;
  const c2 = Math.SQRT2;
  for (let z = 0; z < nz; z++)
    for (let x = 0; x < nx; x++) {
      const k = x + nx * z;
      if (!out[k]) continue;
      if (x > 0) out[k] = Math.min(out[k], out[k - 1] + 1);
      if (z > 0) out[k] = Math.min(out[k], out[k - nx] + 1);
      if (x > 0 && z > 0) out[k] = Math.min(out[k], out[k - nx - 1] + c2);
      if (x < nx - 1 && z > 0) out[k] = Math.min(out[k], out[k - nx + 1] + c2);
    }
  for (let z = nz - 1; z >= 0; z--)
    for (let x = nx - 1; x >= 0; x--) {
      const k = x + nx * z;
      if (!out[k]) continue;
      if (x < nx - 1) out[k] = Math.min(out[k], out[k + 1] + 1);
      if (z < nz - 1) out[k] = Math.min(out[k], out[k + nx] + 1);
      if (x < nx - 1 && z < nz - 1) out[k] = Math.min(out[k], out[k + nx + 1] + c2);
      if (x > 0 && z < nz - 1) out[k] = Math.min(out[k], out[k + nx - 1] + c2);
    }
  for (let k = 0; k < n; k++) out[k] = Math.round(255 * Math.max(0, 1 - out[k] / reach));
  return out;
}

/** The cells the floating things (world.floats: the boats) have stamped into the grid, or null. */
function floatCells(w) {
  let s = null;
  for (const f of w.floats ?? []) {
    const B = f.mb;
    if (B) for (let j = 0; j < B.nCells; j++) (s ??= new Set()).add(B.cellList[j]);
    else for (const i of f.own ?? f.voxels ?? []) (s ??= new Set()).add(i);
  }
  return s;
}

/**
 * The sea's waves as uniforms (the Ocean's own: one sea at a time), for what is drawn on it or
 * against it elsewhere: a torpedo's track, the foam at a ship's side (render/frigate.js). uSeaOn: a
 * sea is drawn (0: none, the level stale).
 */
export const SEA_WAVES = {
  uWaves: { value: Array.from({ length: MAX_WAVES }, () => new THREE.Vector4()) },
  uSteep: { value: 0.6 },
  uTime: { value: 0 },
  uLevel: { value: 0 },
  uSeaOn: { value: 0 },
  // (the place's origin in the world of places, its x and z: the waves' phases taken from there, so
  // the sea is one sea across the places: crossing into another with the frigate it does not jump)
  uSeaOrigin: { value: new THREE.Vector2() },
};
/**
 * The white water laid on the sea in spots [x, z, r, s] (render/waveSpray.js setFoam: the waves
 * breaking on a face, the spray falling back, a shot's column, the white water round the kraken's
 * arms): broken white water, not a solid disc (a spot 13 m across round the kraken's mantle was a
 * flat white disc): its edge ragged and holes and streaks through it (two scales of noise in the
 * spot's own frame, its blotches ~a fifth of its radius, drifting), thicker in a ring where it
 * spreads than in its middle. GLSL: float oSprayFoam(vec2 xz) (with oNoise and the uniforms
 * uSprayFoam, uSprayFoamN, uTime); sprayFoamAt is the same in JS (with a noise(x, z) of 0..1).
 */
export const SPRAY_FOAM = { ragged: 0.4, lobes: 0.7, edge: 0.55, middle: 0.55, holes: [0.3, 0.6], blotch: 0.22 };
export const SPRAY_FOAM_GLSL = /* glsl */ `
float oSprayFoam(vec2 xz) {
  float f = 0.0;
  for (int k = 0; k < 24; k++) {
    if (float(k) >= uSprayFoamN) break;
    vec4 F = uSprayFoam[k];
    vec2 dv = xz - F.xy;
    float d = length(dv);
    if (d > F.z * ${(1 + (SPRAY_FOAM.ragged + SPRAY_FOAM.lobes) / 2).toFixed(2)}) continue;
    vec2 q = dv / max(1.2, F.z * ${SPRAY_FOAM.blotch.toFixed(2)}) + F.xy * 0.73;
    float n = oNoise(q + uTime * 0.05) * 0.6 + oNoise(q * 3.1 - uTime * 0.11) * 0.4;
    float rr = d / F.z + (n - 0.5) * ${SPRAY_FOAM.ragged.toFixed(2)} + (oNoise(q * 0.35 + 5.0) - 0.5) * ${SPRAY_FOAM.lobes.toFixed(2)};
    float body = 1.0 - smoothstep(${SPRAY_FOAM.edge.toFixed(2)}, 1.0, rr);
    float ring = mix(${SPRAY_FOAM.middle.toFixed(2)}, 1.0, smoothstep(0.15, 0.75, rr));
    float holes = smoothstep(${SPRAY_FOAM.holes[0].toFixed(2)}, ${SPRAY_FOAM.holes[1].toFixed(2)}, n);
    f = max(f, F.w * body * ring * holes);
  }
  return f;
}`;
/** The same as SPRAY_FOAM_GLSL's oSprayFoam at (x, z) for the spots, at time t; noise(x, z) -> 0..1 (the shader's oNoise). */
export function sprayFoamAt(spots, x, z, t, noise) {
  const S = SPRAY_FOAM;
  const sm = (a, b, v) => {
    const u = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return u * u * (3 - 2 * u);
  };
  let f = 0;
  for (const [fx, fz, r, s] of spots) {
    const dx = x - fx, dz = z - fz;
    const d = Math.hypot(dx, dz);
    if (d > r * (1 + (S.ragged + S.lobes) / 2)) continue;
    const sc = Math.max(1.2, r * S.blotch);
    const qx = dx / sc + fx * 0.73, qz = dz / sc + fz * 0.73;
    const n = noise(qx + t * 0.05, qz + t * 0.05) * 0.6 + noise(qx * 3.1 - t * 0.11, qz * 3.1 - t * 0.11) * 0.4;
    const rr = d / r + (n - 0.5) * S.ragged + (noise(qx * 0.35 + 5, qz * 0.35 + 5) - 0.5) * S.lobes;
    const body = 1 - sm(S.edge, 1, rr);
    const ring = S.middle + (1 - S.middle) * sm(0.15, 0.75, rr);
    const holes = sm(S.holes[0], S.holes[1], n);
    f = Math.max(f, s * body * ring * holes);
  }
  return f;
}
/** Steps of the search for the sea's point drawn over a place (oceanRise, riseOver). */
export const RISE_STEPS = 4;
/**
 * The open sea's Gerstner displacement of its point (x, z) at time t (no shoaling, no hull's lee),
 * as the sea's own vertex shader moves it (oWaves): waves [{ x, y (its way), z (k), w (amplitude) }],
 * steep (uSteep). -> out [dx, dy, dz].
 */
export function gerstnerAt(waves, steep, t, x, z, out = [0, 0, 0], o = SEA_WAVES.uSeaOrigin.value) {
  let dx = 0, dy = 0, dz = 0;
  // (o: the place's origin in the world of places, uSeaOrigin)
  x += o.x;
  z += o.y;
  for (let k = 0; k < waves.length; k++) {
    const w = waves[k];
    const kk = w.z, a = w.w;
    if (!(kk > 0) || !a) continue;
    const ph = kk * (w.x * x + w.y * z) - Math.sqrt(9.81 * kk) * t + k * 1.7;
    const q = Math.min(1, steep / (kk * Math.max(a, 1e-4) * MAX_WAVES));
    const c = Math.cos(ph);
    dx += q * a * w.x * c;
    dy += a * Math.sin(ph);
    dz += q * a * w.y * c;
  }
  out[0] = dx;
  out[1] = dy;
  out[2] = dz;
  return out;
}
const _rise = [0, 0, 0];
/**
 * The drawn sea's height (m over its level) over the place (x, z): the waves move each point of the
 * sea sideways as well as up (Gerstner), so the point drawn over (x, z) is the one whose sideways
 * shift brings it there, found in RISE_STEPS steps (p = x - shift(p)); its rise. As OCEAN_RISE_GLSL
 * oceanRise.
 */
export function riseOver(waves, steep, t, x, z, steps = RISE_STEPS) {
  const d = gerstnerAt(waves, steep, t, x, z, _rise);
  for (let i = 0; i < steps; i++) gerstnerAt(waves, steep, t, x - d[0], z - d[2], d);
  return d[1];
}
/**
 * The sea's height at world (x, z) for something drawn on it (the open sea: no shoaling, no hull's
 * lee), with the ocean's uniforms (uWaves, uSteep, uTime, uLevel) shared. GLSL: vec3 oceanDisp(vec2
 * xz) -> the shift of the sea's point xz (oWaves' undamped); float oceanRise(vec2 xz) -> m over the
 * sea's level of the surface drawn over xz (riseOver: the rise straight over the point, without the
 * waves' sideways shift, sat a little off the drawn surface in a steep sea, the ships' wet band and
 * a torpedo's track with it).
 */
export const OCEAN_RISE_GLSL = /* glsl */ `
uniform vec4 uWaves[${MAX_WAVES}];
uniform float uSteep, uTime, uLevel;
uniform vec2 uSeaOrigin;
vec3 oceanDisp(vec2 xz) {
  vec3 d = vec3(0.0);
  for (int k = 0; k < ${MAX_WAVES}; k++) {
    vec4 w = uWaves[k];
    if (w.z <= 0.0) continue;
    float ph = w.z * dot(w.xy, xz + uSeaOrigin) - sqrt(9.81 * w.z) * uTime + float(k) * 1.7;
    float q = min(1.0, uSteep / (w.z * max(w.w, 1e-4) * ${MAX_WAVES.toFixed(1)}));
    float c = cos(ph);
    d += vec3(q * w.w * w.x * c, w.w * sin(ph), q * w.w * w.y * c);
  }
  return d;
}
float oceanRise(vec2 xz) {
  vec3 d = oceanDisp(xz);
  for (int i = 0; i < ${RISE_STEPS}; i++) d = oceanDisp(xz - d.xz);
  return d.y;
}`;

export class Ocean {
  constructor() {
    this.uniforms = {
      // a sheltered water of the sea's inside the land (a cenote's pool, world/gen/terrain/cenote.js): x, z, radius, 1: there the
      // swell is only felt (a third of it) and no swash runs up its walls
      uStill: { value: new THREE.Vector4(0, 0, 0, 0) },
      uTime: SEA_WAVES.uTime,
      // (the waves' clock at the last frame's draw: their motion for the TAA, render/velocity.js)
      uTimePrev: prevTime(SEA_WAVES.uTime),
      uWaves: SEA_WAVES.uWaves,
      uSteep: SEA_WAVES.uSteep,
      uSeaOrigin: SEA_WAVES.uSeaOrigin,
      uHs: { value: 0.3 },
      uWind: { value: 0 },
      uRain: { value: 0 },
      uGrey: { value: 0 },
      uDir: { value: new THREE.Vector2(1, 0) }, // where the wind blows
      uSky: { value: new THREE.Color(0x8fb7dc) },
      uDepthTex: { value: null },
      uDepthBox: { value: new THREE.Vector4(0, 0, 1, 1) },
      uHole: { value: new THREE.Vector4(0, 0, 0, 0) },
      uHasHole: { value: 0 },
      uBathy: { value: null },
      uBathyBox: { value: new THREE.Vector4(0, 0, 1, 1) },
      uHasBathy: { value: 0 },
      uHull: { value: new THREE.Vector4(0, 0, 0, 0) }, // the waterline of the whole ship (foam, damping)
      // the sides of the box the shore's land is carried on past (render/edgeGround.js shoreSkirt: x0, x1, z0, z1):
      // the sea's floor, its shore wave and its swash go on as at the edge there, not falling away
      uSkirt: { value: new THREE.Vector4(0, 0, 0, 0) },
      uLevel: SEA_WAVES.uLevel,
      // the sea frozen over (sim/ice.js): no waves under the ice, and it is drawn instead
      uIceTex: { value: null },
      uHasIce: { value: 0 },
      // whirlpools: [x, z, radius, depth] (render/stirrers.js draws their funnels)
      uVort: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
      uVortN: { value: 0 },
      // swells: the sea lifted over something big coming up under it [x, z, radius, height] (render/kraken.js)
      uSwell: { value: Array.from({ length: 2 }, () => new THREE.Vector4()) },
      // white water where the waves break on what stands in the sea (render/waveSpray.js): [x, z, radius, strength]
      uSprayFoam: { value: Array.from({ length: 24 }, () => new THREE.Vector4()) },
      uSprayFoamN: { value: 0 },
      // the ships under way (setShipFoam): [x, z, cos, sin of her heading] and [half length, half beam, speed, bow offset]
      uShipA: { value: Array.from({ length: SHIP_FOAM }, () => new THREE.Vector4()) },
      uShipB: { value: Array.from({ length: SHIP_FOAM }, () => new THREE.Vector4()) },
      uShipN: { value: 0 },
      // the sea's mesh's layout (render/coastFoam.js seaGrid: inner, rings, segments, ln(R / inner)): the swash far off
      uSeaGrid: { value: new THREE.Vector4(12, 230, 300, 4) },
      ...SHORE_UNIFORMS,
    };
    this.shore = new ShoreField();
    this.material = this.makeMaterial();
    this.weather = { windSpeed: 3, windDir: 0, rain: 0, fog: 0 };
  }

  /** The mesh: a polar grid around the scene, dense near the middle, out to the horizon. */
  build(world, diag) {
    SEA_WAVES.uSeaOn.value = 1;
    const [sx, , sz] = world.size;
    const cx = sx / 2;
    const cz = sz / 2;
    const { g, center, snap, grid } = this.geoFor(world, diag, this.extent ?? 0);
    this.center = center;
    this.snap = snap;
    this.uniforms.uSeaGrid.value.set(...grid);
    const mesh = new THREE.Mesh(g, this.material);
    alwaysDrawn(mesh, 'the sea: laid out round the camera, its swell made by the shader');
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    this.world = world;
    this.mesh = mesh;
    const s = world.sea;
    const [x0, z0, x1, z1] = s.box;
    const cn = world.cenotes?.[0];
    this.uniforms.uStill.value.set(cn?.c[0] ?? 0, cn?.c[2] ?? 0, cn ? cn.rBelow + 1.5 : 0, cn ? 1 : 0);
    this.uniforms.uHasHole.value = x1 - x0 > 0.01 && z1 - z0 > 0.01 ? 1 : 0;
    this.uniforms.uHole.value.set(x0, z0, x1, z1);
    // a drawn ship round the simulated slice (render/hull.js): its waterline, for the foam
    const ship = (world.props ?? []).find((q) => q.type === 'carrierHull');
    if (ship) {
      // (where render/hull.js ends it: foam all round it and in its lee, none out on the open sea)
      const { xStern, xStem } = carrierHullEnds(ship);
      this.uniforms.uHull.value.set(ship.p[0] + xStern, ship.p[2] - ship.hz, ship.p[0] + xStem, ship.p[2] + ship.hz);
    } else this.uniforms.uHull.value.set(x0, z0, x1, z1);
    this.uniforms.uLevel.value = s.level;
    this.uniforms.uDepthBox.value.set(0, 0, sx, sz);
    this.depthStamp = -1;
    const A = this.ahead;
    this.ahead = null;
    if (A?.done && A.world === world) {
      // (made ahead: its buffers and texture now the sea's; the old ones let go)
      if (this.depthTex !== A.B.depthTex) this.depthTex?.dispose();
      Object.assign(this, A.B);
      this.depthStamp = A.stamp;
      this.depthBathy = A.bathy;
      this.showDepth(A.swash);
    } else this.updateDepth(true);
    this.setWeather(this.weather, this.uniforms.uSky.value, this.uniforms.uGrey.value);
    return mesh;
  }

  /**
   * The sea's mesh for a world of its size (a polar grid round its middle, out to the horizon), kept by
   * its sizes: an area walked into again, or made ahead (prepare), not laid out again (PLAN3 FU).
   * { g, center, snap }.
   */
  geoFor(world, diag, extent = 0) {
    const [sx, , sz] = world.size;
    const cx = sx / 2;
    const cz = sz / 2;
    const key = [sx, sz, diag.toFixed(2), extent, LIVE.oceanSeg].join('|');
    this.geos ??= new Map();
    const got = this.geos.get(key);
    if (got) {
      this.geos.delete(key);
      this.geos.set(key, got);
      return got;
    }
    // out to the horizon, beyond the island group round it (render/archipelago.js)
    const R = Math.max(diag * 12, extent * 2.5);
    const rings = Math.round(230 * LIVE.oceanSeg); // (more on the higher tiers: render/quality.js)
    const segs = Math.round(300 * LIVE.oceanSeg);
    const inner = Math.max(diag * 0.75, 12); // fine grid out to here
    // (in typed arrays: as plain arrays pushed to, ~40 ms on the laptop)
    const pos = new Float32Array((1 + rings * segs) * 3);
    const idx = new Uint32Array(segs * 3 + (rings - 1) * segs * 6);
    let p = 0;
    let q = 0;
    pos[p++] = cx;
    pos[p++] = -cz;
    pos[p++] = 0;
    const cs = Float64Array.from({ length: segs }, (_, j) => Math.cos((j / segs) * Math.PI * 2));
    const sn = Float64Array.from({ length: segs }, (_, j) => Math.sin((j / segs) * Math.PI * 2));
    for (let i = 1; i <= rings; i++) {
      const t = i / rings;
      // linear to `inner` over the first 60 % of the rings, then growing fast to R
      const r = t < 0.6 ? (inner * t) / 0.6 : inner * Math.pow(R / inner, (t - 0.6) / 0.4);
      for (let j = 0; j < segs; j++) {
        pos[p++] = cx + cs[j] * r;
        pos[p++] = -(cz + sn[j] * r);
        pos[p++] = 0;
      }
    }
    for (let j = 0; j < segs; j++) (idx[q++] = 0), (idx[q++] = 1 + j), (idx[q++] = 1 + ((j + 1) % segs));
    for (let i = 1; i < rings; i++) {
      const a0 = 1 + (i - 1) * segs;
      const b0 = 1 + i * segs;
      for (let j = 0; j < segs; j++) {
        const j1 = (j + 1) % segs;
        idx[q++] = a0 + j;
        idx[q++] = b0 + j;
        idx[q++] = b0 + j1;
        idx[q++] = a0 + j;
        idx[q++] = b0 + j1;
        idx[q++] = a0 + j1;
      }
    }
    // (its fine middle follows the camera: OCEAN_SNAP; a ship far out from the scene's box, as the
    // sea battle's a mile off, sat on cells 10-40 m across, her waterline cut by their straight edges
    // into a jagged dark band and the waves under her hardly drawn)
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const nrm = new Float32Array(pos.length);
    for (let k = 2; k < nrm.length; k += 3) nrm[k] = 1;
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, -cz, 0), R * 1.1);
    const out = { g, center: [cx, cz], snap: oceanSnap(inner, rings), grid: seaGrid(inner, rings, segs, R) };
    this.geos.set(key, out);
    // (three at most: the oldest let go, unless it is the one drawn)
    for (const [k, o] of this.geos) {
      if (this.geos.size <= 3) break;
      if (o.g === this.mesh?.geometry) continue;
      o.g.dispose();
      this.geos.delete(k);
    }
    return out;
  }

  /** Where the sea is frozen over (sim/ice.js): per column, over the zone's depth map. */
  updateIce(ice) {
    const w = this.world;
    const u = this.uniforms;
    if (!ice || !w || ice.top.length !== w.nx * w.nz) {
      u.uHasIce.value = 0;
      return;
    }
    if (ice === this.iceSeen && ice.version === this.iceVersion) return;
    this.iceSeen = ice;
    this.iceVersion = ice.version;
    const { nx, nz } = w;
    if (!this.iceData || this.iceData.length !== nx * nz) {
      this.iceTex?.dispose();
      this.iceData = new Uint8Array(nx * nz);
      this.iceTex = new THREE.DataTexture(this.iceData, nx, nz, THREE.RedFormat, THREE.UnsignedByteType);
      this.iceTex.unpackAlignment = 1; // (a row of bytes need not be a multiple of 4)
      this.iceTex.magFilter = THREE.LinearFilter;
      this.iceTex.minFilter = THREE.LinearFilter;
      u.uIceTex.value = this.iceTex;
    }
    let any = 0;
    for (let c = 0; c < nx * nz; c++) {
      const v = ice.top[c] === -2 && ice.thick[c] > 0.003 ? 255 : 0;
      this.iceData[c] = v;
      any |= v;
    }
    this.iceTex.needsUpdate = true;
    u.uHasIce.value = any ? 1 : 0;
  }

  /** The island group's sea floor round the zone (render/archipelago.js), or null. */
  setBathy(info) {
    const u = this.uniforms;
    u.uHasBathy.value = info ? 1 : 0;
    // (made again only if it was made the other way: the depth made ahead for the area walked into is made
    // with the island group's floor as it is now, and was thrown away here, 26 ms in the crossing's frame; PLAN3 GF)
    if (this.depthBathy !== !!info) this.updateDepth(true);
    if (!info) return;
    u.uBathy.value = info.depthTex;
    u.uBathyBox.value.set(...info.box);
  }

  dispose() {
    SEA_WAVES.uSeaOn.value = 0;
    // (its geometry kept by its sizes: geoFor)
    this.depthTex?.dispose();
    this.shore.dispose();
    this.mesh = null;
  }

  /**
   * The depth of the water down to the first solid under the sea surface, per column
   * (0 where there is land). Bytes: depth / DEEP · 255, sampled with linear filtering.
   * Its second channel: the shore, 255 over the water and down to 0 at SWASH.near metres inland
   * of it (shoreNear: the ground the swash and the ripple marks are drawn on, render/waterSurface.js).
   * Its third: the shallows' depth finer (0..SHALLOW m) and smoothed over the voxels' terraces
   * (shallowDepth: a gentle beach's steps a quarter metre high and metres wide), for the sea's
   * own colour and its foam where it meets the sand: a thin line, not a white field per terrace.
   */
  updateDepth(force = false) {
    const w = this.world;
    if (!w?.sea) return;
    if (!force && (w.time ?? 0) - this.depthStamp < 3) return;
    this.depthStamp = w.time ?? 0;
    this.depthBathy = this.uniforms.uHasBathy.value > 0.5;
    const g = this.depthSteps(w, this, this.depthBathy);
    let r;
    while (!(r = g.next()).done);
    this.showDepth(r.value);
  }

  /** The depth's buffers (B: this, or one made ahead) for a world of nx × nz columns. */
  depthBuffers(B, nx, nz) {
    if (B.depthData && B.depthData.length === nx * nz * 4) return;
    if (B === this) this.depthTex?.dispose();
    B.depthData = new Uint8Array(nx * nz * 4);
    B.depthOnly = new Uint8Array(nx * nz);
    B.nearBuf = new Float32Array(nx * nz);
    B.depthTex = new THREE.DataTexture(B.depthData, nx, nz, THREE.RGBAFormat, THREE.UnsignedByteType);
    B.depthTex.magFilter = THREE.LinearFilter;
    B.depthTex.minFilter = THREE.LinearFilter;
    B.depthTex.wrapS = B.depthTex.wrapT = THREE.ClampToEdgeWrapping;
    // (the coast's distance to the waterline: render/coastFoam.js; drawn from the shore's texture, render/oceanShore.js)
    B.coastBuf = new Float32Array(nx * nz);
  }

  /** The depth just made shown: its texture sent again, the swash on the shore on or off. */
  showDepth(swash) {
    this.uniforms.uDepthTex.value = this.depthTex;
    WATER_UNIFORMS.uWSwash.value.w = swash ? 1 : 0;
    this.depthTex.needsUpdate = true;
    // (the shore's wave field and the coast's distance in its fourth channel: render/oceanShore.js)
    this.shore.update(this.world, this.coastOn ? this.coastBuf : null);
  }

  /**
   * The depth of world w into B's buffers (this, or a world's made ahead: prepare), a few rows a step
   * (a generator; its value at the end: whether there is a shore for the swash). bathy: the island
   * group's sea floor goes on outside (no made-up shelf).
   */
  *depthSteps(w, B, bathy) {
    const { nx, ny, nz, h, mat } = w;
    this.depthBuffers(B, nx, nz);
    const level = w.sea.level;
    const yTop = Math.min(ny - 1, Math.floor((level + 0.25) / h));
    const D = B.depthOnly, RG = B.depthData;
    // a ship at sea: open water under and around it (its hull is not the bottom); the open sea's
    // place likewise (library/models/openSea.json: its sand is only the simulation's floor)
    if (w.sea.box[2] - w.sea.box[0] > 0.01 || w.sea.deep) {
      D.fill(255);
      for (let k = 0; k < nx * nz; k++) (RG[k * 4] = 255), (RG[k * 4 + 1] = 0), (RG[k * 4 + 2] = 255), (RG[k * 4 + 3] = 0); // (no shore out here)
      B.coastOn = false;
      return 0;
    }
    // (what floats on it is not its bottom: a boat's own voxels read as the sea floor at the
    // surface flattened the waves under it to 12 % (shoaling), a calm patch of its own size that
    // it then drifted off the edge of every 3 s: full waves under one side, none under the other,
    // and the launches in seaSpray rolled over in a moderate sea; heightAt is what they float on)
    const afloat = floatCells(w);
    const raw = (B.rawBuf?.length === nx * nz ? B.rawBuf : (B.rawBuf = new Float32Array(nx * nz)));
    for (let z = 0; z < nz; z++) {
      if (z % 24 === 23) yield;
      for (let x = 0; x < nx; x++) {
        let d = DEEP;
        for (let y = yTop; y >= 0; y--)
          if (mat[x + nx * (y + ny * z)] && !afloat?.has(x + nx * (y + ny * z))) {
            d = Math.max(0, level - (y + 1) * h);
            break;
          }
        D[x + nx * z] = Math.round((Math.min(d, DEEP) / DEEP) * 255);
        raw[x + nx * z] = d;
      }
    }
    yield;
    // the sea floor drops away from the shore (a shelf of ~30 %): the bottom the voxels give
    // is only the first metres, flat out to the edge of the scene
    const dist = (B.distBuf ??= new Float32Array(nx * nz));
    if (dist.length !== nx * nz) B.distBuf = new Float32Array(nx * nz);
    const dd = B.distBuf;
    for (let k = 0; k < nx * nz; k++) dd[k] = D[k] === 0 ? 0 : 1e6;
    const c1 = 1;
    const c2 = Math.SQRT2;
    for (let z = 0; z < nz; z++)
      for (let x = 0; x < nx; x++) {
        const k = x + nx * z;
        if (x > 0) dd[k] = Math.min(dd[k], dd[k - 1] + c1);
        if (z > 0) dd[k] = Math.min(dd[k], dd[k - nx] + c1);
        if (x > 0 && z > 0) dd[k] = Math.min(dd[k], dd[k - nx - 1] + c2);
        if (x < nx - 1 && z > 0) dd[k] = Math.min(dd[k], dd[k - nx + 1] + c2);
      }
    for (let z = nz - 1; z >= 0; z--)
      for (let x = nx - 1; x >= 0; x--) {
        const k = x + nx * z;
        if (x < nx - 1) dd[k] = Math.min(dd[k], dd[k + 1] + c1);
        if (z < nz - 1) dd[k] = Math.min(dd[k], dd[k + nx] + c1);
        if (x < nx - 1 && z < nz - 1) dd[k] = Math.min(dd[k], dd[k + nx + 1] + c2);
        if (x > 0 && z < nz - 1) dd[k] = Math.min(dd[k], dd[k + nx - 1] + c2);
      }
    for (let k = 0; k < nx * nz; k++) {
      if (bathy) break; // the island group's sea floor goes on outside: no made-up shelf
      if (D[k] === 0 || dd[k] >= 1e6) continue;
      // (a beach's banks are its real floor: the shelf starts beyond them, sea.shelfFrom)
      const d = (D[k] / 255) * DEEP + Math.max(0, dd[k] * h - (w.sea.shelfFrom ?? 2)) * 0.3;
      D[k] = Math.round((Math.min(d, DEEP) / DEEP) * 255);
    }
    yield;
    const near = shoreNear(D, nx, nz, SWASH.near / h, B.nearBuf);
    const fine = shallowDepth(raw, nx, nz, Math.round(SHALLOW_R / h), (B.fineBuf = B.fineBuf?.length === nx * nz * 2 ? B.fineBuf : new Float32Array(nx * nz * 2)));
    // (the ground's height over the still sea near it, the beach's terraces smoothed as the mesh's
    // ramp lays them: the swash runs up it, render/oceanShore.js)
    yield;
    const elev = groundElevation(w, raw, fine, level, (B.elevBuf = B.elevBuf?.length === nx * nz * 2 ? B.elevBuf : new Float32Array(nx * nz * 2)));
    for (let k = 0; k < nx * nz; k++) (RG[k * 4] = D[k]), (RG[k * 4 + 1] = near[k]), (RG[k * 4 + 2] = Math.round(Math.min(1, fine[k] / SHALLOW) * 255)), (RG[k * 4 + 3] = elevByte(elev[k]));
    yield;
    // the coast's distance to the waterline over the same smoothed ground: the foam line along it (render/coastFoam.js)
    coastDistance(elev, nx, nz, h, B.coastBuf);
    B.coastOn = true;
    return 1;
  }


  /**
   * The sea of the area you are walking into made ahead (main.js prepareNext, PLAN3 FU), within ms this
   * frame (at least a step): its mesh (geoFor) and its depth (depthSteps into buffers of its own), taken
   * by build(w) instead of made in the frame of the crossing. Whether it is ready.
   */
  prepare(w, diag, extent = 0, ms = 3) {
    if (!w?.sea || w === this.world) return false;
    const A = this.ahead?.world === w ? this.ahead : (this.ahead = { world: w, done: false, gen: null, B: {}, swash: 0 });
    if (A.done) return true;
    const t0 = performance.now();
    if (!A.geo) {
      A.geo = this.geoFor(w, diag, extent);
      if (performance.now() - t0 > ms) return false;
    }
    A.bathy ??= this.uniforms.uHasBathy.value > 0.5;
    A.gen ??= this.depthSteps(w, A.B, A.bathy);
    do {
      const r = A.gen.next();
      if (r.done) {
        A.swash = r.value;
        A.done = true;
        A.stamp = w.time ?? 0;
        return true;
      }
    } while (performance.now() - t0 < ms);
    return false;
  }

  /** The whirlpools on the sea (up to 4: sim/stirrers.js). */
  setVortices(list) {
    const u = this.uniforms;
    this.vort = (list ?? []).slice(0, 4);
    this.vort.forEach((s, k) => u.uVort.value[k].set(s.p[0], s.p[2], s.radius, s.depth));
    u.uVortN.value = this.vort.length;
  }

  /** The sea lifted over what comes up under it (up to 2: the kraken's swell, sim/kraken.js K.swell { x, z, r, h }). */
  setSwells(list) {
    const u = this.uniforms.uSwell.value;
    for (let k = 0; k < 2; k++) {
      const s = list?.[k];
      if (s) u[k].set(s.x, s.z, Math.max(1, s.r), s.h);
      else u[k].set(0, 0, 1, 0);
    }
  }

  /** The white water round the faces the waves break on, and where the spray falls back (up to 24: [x, z, r, s]). */
  setSprayFoam(list) {
    const u = this.uniforms;
    const n = Math.min(24, list.length);
    for (let k = 0; k < n; k++) u.uSprayFoam.value[k].set(list[k][0], list[k][1], list[k][2], list[k][3]);
    u.uSprayFoamN.value = n;
  }

  /**
   * The ships afloat (up to SHIP_FOAM, the nearest first): the white water where her hull meets the
   * sea all round her waterline, her bow wave, and under way her wake: the churned water astern
   * and the two arms of the Kelvin wake spreading from her bow. list: shipFoamOf(...) entries.
   */
  setShipFoam(list) {
    const u = this.uniforms;
    const n = Math.min(SHIP_FOAM, list?.length ?? 0);
    for (let k = 0; k < n; k++) {
      const s = list[k];
      u.uShipA.value[k].set(s.x, s.z, s.c, s.s);
      u.uShipB.value[k].set(s.halfLength, s.halfBeam, s.speed, s.mid ?? 0);
    }
    u.uShipN.value = n;
  }

  /** Waves from the wind: their height, length, direction and spread. */
  setWeather(weather, sky, grey) {
    this.weather = weather;
    // (the spectrum: sim/buoyancy.js waveSpectrum, the same waves the boats ride in the simulation)
    const sp = waveSpectrum(weather);
    const { U, dir, Hs } = sp;
    const turb = Math.max(0, Math.min(1, weather.waterTurbulence ?? 0));
    const u = this.uniforms;
    sp.waves.forEach((wv, k) => k < MAX_WAVES && u.uWaves.value[k].set(wv.dx, wv.dz, wv.k, wv.amp));
    u.uHs.value = Hs;
    u.uWind.value = U;
    u.uSteep.value = 0.35 + 0.45 * Math.min(1, U / 12) + 0.3 * turb; // choppier in a strong wind
    u.uTp.value = sp.Tp; // (the shore's waves' period: render/oceanShore.js)
    this.spec = sp;
    u.uRain.value = Math.min(1, (weather.rain ?? 0) / 20);
    if (sky) u.uSky.value.copy(sky);
    u.uGrey.value = grey ?? 0;
    u.uDir.value.set(Math.cos(dir), Math.sin(dir));
    setWaterSwash(Hs, dir, sp.Tp); // (the swash on the shore: render/oceanShore.js, render/waterSurface.js addUnderwater)
  }

  update(time) {
    this.uniforms.uTime.value = time;
    // (the tide: the sea's level moves, sim/seaState.js)
    if (this.world?.sea && !this.world.sea.ship) this.uniforms.uLevel.value = this.world.sea.level;
    this.updateDepth();
  }

  /**
   * The sea's fine middle over the camera (cam: [x, y, z] in the world's frame; the mesh's parent's,
   * with the sea's rotation: local x = x, local y = -z): moved in steps of its fine cells (snap), not
   * smoothly, so the waves it samples stay put between the steps (the vertices still land a little
   * apart from where they were: a step is a fine cell, a shift far below what the cells show).
   * slopeX, slopeZ: a sea tilted against a settling ship (view.updateSea): its origin kept on its plane.
   */
  follow(cam, slopeX = 0, slopeZ = 0) {
    if (!this.mesh || !cam || !this.center) return;
    const [ox, oz] = oceanOffset(cam, this.center, this.snap);
    this.mesh.position.x = ox;
    this.mesh.position.z = oz;
    this.mesh.position.y += slopeX * ox + slopeZ * oz;
  }

  /**
   * Height of the waves (m, relative to the still sea level) at world (x, z) now: the same
   * waves as the shader (their vertical part), lower in shallow water and in a hull's lee.
   * A swimmer rides on them. t: the waves' clock (s), the drawn one (uTime) by default; the
   * simulation asks at its own time (render/view.js world.waveAt), not at the frame's.
   */
  heightAt(x, z, t = this.uniforms.uTime.value) {
    const u = this.uniforms;
    if (!this.mesh) return 0;
    const o = SEA_WAVES.uSeaOrigin.value;
    const b = u.uDepthBox.value;
    let dep = DEEP;
    if (this.depthData && this.world) {
      const { nx, nz } = this.world;
      const ix = Math.floor(((x - b.x) / (b.z - b.x)) * nx);
      const iz = Math.floor(((z - b.y) / (b.w - b.y)) * nz);
      if (ix >= 0 && iz >= 0 && ix < nx && iz < nz) dep = (this.depthOnly[ix + nx * iz] / 255) * DEEP;
    }
    const Hs = u.uHs.value;
    // (shoaling and breaking by the depth: sim/seaState.js shoalFactor, as the shader's oShoalDamp)
    const shoal = shoalFactor(dep, Hs, u.uTp.value);
    let damp = shoal;
    if (u.uHasHole.value > 0.5) {
      const hb = u.uHull.value;
      const qx = Math.abs(x - (hb.x + hb.z) / 2) - (hb.z - hb.x) / 2;
      const qz = Math.abs(z - (hb.y + hb.w) / 2) - (hb.w - hb.y) / 2;
      const d = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
      const s = Math.min(1, Math.max(0, (d + 1) / (7 + 3 * Hs)));
      damp *= 0.6 + 0.4 * s * s * (3 - 2 * s);
    }
    if (this.world?.ice?.at(this.world, x, z)?.sea) return 0;
    // round a whirlpool: calm, and down into its funnel
    let dip = 0;
    for (const s of this.vort ?? []) {
      const r = Math.hypot(x - s.p[0], z - s.p[2]);
      const t = Math.min(1, Math.max(0, (r - 0.7 * s.radius) / (0.9 * s.radius)));
      damp *= t * t * (3 - 2 * t);
      dip += funnelDepth(s, r);
    }
    let y = -dip;
    u.uWaves.value.forEach((wv, k) => {
      const om = Math.sqrt(9.81 * wv.z);
      y += wv.w * damp * Math.sin(wv.z * (wv.x * (x + o.x) + wv.y * (z + o.y)) - om * t + k * 1.7);
    });
    // near the shore: its own wave, turned to face it (render/oceanShore.js oShore)
    if (u.uShoreOn.value > 0.5 && this.spec) {
      const S = shoreWave(this.world.seaFloor, this.spec, x, z, t);
      if (S && S.m > 0) y = (1 - S.m) * y - S.m * 0.5 * S.H * Math.sin(S.phase);
    }
    return y;
  }

  makeMaterial() {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.07, metalness: 0.0, transparent: true, side: THREE.DoubleSide, depthWrite: true });
    const U = this.uniforms;
    // (the WebGPU path's port reads the sea's uniforms from here: render/tslMaterials.js; not enumerable, nothing else sees it)
    Object.defineProperty(m.userData, 'seaU', { value: U });
    // (WP-SSR2: its own screen-space reflection along its waves' normal, over the copy of the opaque scene its draw takes:
    // render/ssr.js SSR_BLEND_GLSL; the pass not to trace the floor seen through it as well: ssrOwn; WP-DARKWALLS: the copy read
    // as its refraction's uWBehind, uWBehindDepth, not two samplers more: SSR_BLEND_SEA_GLSL)
    ssrOwn(m);
    patchShader(m, 'ocean:805', (shader) => {
      Object.assign(shader.uniforms, U, WATER_UNIFORMS, SSR_BLEND_TRACE_UNIFORMS);
      const common = /* glsl */ `
uniform float uTime, uTimePrev, uSteep, uHs, uWind, uRain, uGrey, uLevel, uHasHole;
uniform vec4 uStill;
uniform vec2 uDir, uSeaOrigin;
uniform vec4 uWaves[${MAX_WAVES}];
uniform vec3 uSky;
uniform sampler2D uDepthTex;
uniform vec4 uDepthBox, uHole, uHull, uBathyBox, uSkirt;
// a point past a side the shore's land is carried on past (render/edgeGround.js shoreSkirt): as at the
// edge (the beach's cross-section goes on along the coast), its uv pulled back in along that axis
vec2 oSkirtUv(vec2 uv) {
  if ((uv.x < 0.0 && uSkirt.x > 0.5) || (uv.x > 1.0 && uSkirt.y > 0.5)) uv.x = clamp(uv.x, 0.0, 1.0);
  if ((uv.y < 0.0 && uSkirt.z > 0.5) || (uv.y > 1.0 && uSkirt.w > 0.5)) uv.y = clamp(uv.y, 0.0, 1.0);
  return uv;
}
uniform sampler2D uBathy;
uniform float uHasBathy;
uniform sampler2D uIceTex;
uniform float uHasIce;
uniform vec4 uVort[4];
uniform float uVortN;
uniform vec4 uSwell[2];
uniform vec4 uSprayFoam[24];
uniform float uSprayFoamN;
uniform vec4 uShipA[${SHIP_FOAM}], uShipB[${SHIP_FOAM}];
uniform float uShipN;
${WATER_GLSL}
// a frigate's waterline: its half breadth along her as a share of her half beam (frigateWaterline)
const float oWLP[${WL_N}] = float[${WL_N}](${frigateWaterline().prof.map((v) => v.toFixed(4)).join(', ')});
float oWLHalf(float a, float L, float W) {
  float t = (asin(clamp(a / L, -1.0, 1.0)) * 0.63662 + 1.0) * ${((WL_N - 1) / 2).toFixed(1)};
  int k = min(${WL_N - 2}, int(floor(t)));
  return W * mix(oWLP[k], oWLP[k + 1], t - float(k));
}
// how far (m) out of her waterline (< 0 inside her): a along her, b across (>= 0); as waterlineOut
float oWLOut(float a, float b, float L, float W) {
  float e = oWLHalf(a, L, W);
  // (one return: D3D's compiler warned of an uninitialised result with two)
  return abs(a) < L ? b - e : length(vec2(abs(a) - L, max(0.0, b - e)));
}
// the white water round the ships afloat: along the waterline, the bow wave, the wake astern
float oShipFoam(vec2 xz, float t) {
  float f = 0.0;
  for (int k = 0; k < ${SHIP_FOAM}; k++) {
    if (float(k) >= uShipN) break;
    vec4 A = uShipA[k], B = uShipB[k];
    vec2 d = xz - A.xy;
    float a = dot(d, A.zw) - B.w;        // along her, forward
    float b = abs(dot(d, vec2(-A.w, A.z))); // across her
    float L = B.x, W = B.y, v = B.z;
    float run = clamp(v / 3.0, 0.0, 1.0);
    // the distance out of her waterline (her own: full amidships, fining to the stem and the
    // transom; the lens it was lay inside her planking, so the foam line was hidden by her side)
    float u = clamp(a / L, -1.0, 1.0);
    float oo = oWLOut(a, b, L, W);
    if (oo < -0.35 || oo > 150.0 + L) continue;
    // the line where her side meets the sea, always (the slop of the waves against her): lacy
    // white hugging her side, thickening and thinning as the waves run along it
    float slop = 0.55 + 0.45 * sin(t * 2.3 + a * 0.9) * sin(t * 1.1 - a * 0.37 + 1.3);
    // (a metre or so of it: seen low from off her side, a narrower band was a few pixels behind the waves)
    float band = (0.8 + 0.4 * uHs + 0.9 * run) * (0.75 + 0.5 * slop);
    float line = max(1.0 - smoothstep(0.0, band, oo), 0.45 * (1.0 - smoothstep(band, 2.6 * band, oo))) * mix(0.75, 1.0, slop);
    // the bow wave: higher and wider forward, the faster the more
    float bow = smoothstep(0.35, 0.95, u) * (1.0 - smoothstep(0.0, band * (1.4 + 3.0 * run), oo)) * (0.3 + 0.7 * run);
    // astern: the churned water of her wake, widening and fading
    float s = -a - L;
    float wake = 0.0;
    if (s > -2.0) {
      float w = W * (0.7 + 0.05 * max(s, 0.0));
      wake = (1.0 - smoothstep(0.45 * w, w, b)) * exp(-max(s, 0.0) / (18.0 + 10.0 * v)) * run * 0.9;
    }
    // the Kelvin wake's arms (19.5 degrees off her way), from her bow aft
    float sb = L - a;
    float arm = 0.0;
    if (sb > 0.0 && oo > 0.0) {
      float r = W * 0.5 + sb * 0.354;
      float wid = 0.5 + sb * 0.035;
      arm = exp(-pow((b - r) / wid, 2.0)) * exp(-sb / (30.0 + 12.0 * v)) * run * 0.75;
    }
    f = max(f, max(max(line, bow), max(wake, arm)));
  }
  return f;
}
// round a whirlpool the waves die down (1: none near)
float oVortCalm(vec2 xz) {
  float c = 1.0;
  for (int k = 0; k < 4; k++) {
    if (float(k) >= uVortN) break;
    c *= smoothstep(0.7 * uVort[k].z, 1.6 * uVort[k].z, length(xz - uVort[k].xy));
  }
  return c;
}
// the sea frozen over here (0..1)
float oIce(vec2 xz) {
  if (uHasIce < 0.5) return 0.0;
  vec2 uv = (xz - uDepthBox.xy) / (uDepthBox.zw - uDepthBox.xy);
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  return texture2D(uIceTex, uv).r;
}
// (a hash without sin: sin of a large argument loses its digits on a GPU, the noise in squares far out: PLAN3 DU)
float oHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float oNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(oHash(i), oHash(i + vec2(1, 0)), u.x), mix(oHash(i + vec2(0, 1)), oHash(i + vec2(1, 1)), u.x), u.y);
}
${SPRAY_FOAM_GLSL}
uniform vec4 uWSwash;
${SWASH_GLSL}
${SHORE_GLSL}
${COAST_GLSL}
// depth of the water at world (x, z): the map inside the scene, a shelf falling away outside it
float oDepth(vec2 xz) {
  vec2 uv = (xz - uDepthBox.xy) / (uDepthBox.zw - uDepthBox.xy);
  vec4 dt = texture2D(uDepthTex, clamp(uv, 0.0, 1.0));
  float d = dt.r * ${DEEP.toFixed(1)};
  // (the shallows: the finer, smoothed channel)
  d = mix(dt.b * ${SHALLOW.toFixed(1)}, d, smoothstep(${(SHALLOW * 0.7).toFixed(2)}, ${SHALLOW.toFixed(2)}, d));
  vec2 size = uDepthBox.zw - uDepthBox.xy;
  // (past a side the shore is carried on past: as at the edge, no falling away)
  uv = oSkirtUv(uv);
  vec2 o = max(max(-uv, uv - 1.0), 0.0) * size;
  // the bottom falls away towards the edge of the scene (the voxels stop there): no square shelf
  vec2 inside = min(uv, 1.0 - uv) * size;
  inside.x = (uSkirt.x > 0.5 && uv.x < 0.5) || (uSkirt.y > 0.5 && uv.x >= 0.5) ? 1e3 : inside.x;
  inside.y = (uSkirt.z > 0.5 && uv.y < 0.5) || (uSkirt.w > 0.5 && uv.y >= 0.5) ? 1e3 : inside.y;
  float edge = max(0.0, 5.0 - min(inside.x, inside.y));
  if (uHasBathy > 0.5) {
    // the island group's sea floor (render/archipelago.js) outside the zone, blending into
    // the voxels' own depth over the last metres inside it
    vec2 ub = (xz - uBathyBox.xy) / (uBathyBox.zw - uBathyBox.xy);
    float b = texture2D(uBathy, clamp(ub, 0.0, 1.0)).r;
    if (d > ${(DEEP - 0.5).toFixed(1)}) return b; // no ground of the zone's own here (its edge, or under a ship)
    if (length(o) > 0.0) return b;
    return mix(b, d, smoothstep(0.0, 6.0, min(inside.x, inside.y)));
  }
  return d + edge * edge * 0.45 + length(o) * 0.6;
}
// the ground's height over the still sea at (x, z) (the depth map's fourth channel, ELEV: at its
// low end the water deeper), its slope
float oElev(vec2 xz) {
  vec2 uv = oSkirtUv((xz - uDepthBox.xy) / (uDepthBox.zw - uDepthBox.xy));
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return -0.5;
  return -0.5 + texture2D(uDepthTex, uv).a * 1.5;
}
vec2 oElevGrad(vec2 xz) {
  float e = 0.25;
  return vec2(oElev(xz + vec2(e, 0.0)) - oElev(xz - vec2(e, 0.0)), oElev(xz + vec2(0.0, e)) - oElev(xz - vec2(0.0, e))) / (2.0 * e);
}
// the swash (render/oceanShore.js): the sea's surface run up the sand on the same wave. e: the
// ground's height over the still sea; sw: swashAt's. Its height over the still sea, and the share
// it takes over from the waves (blend: 0 out at sea, 1 on the sand and the last decimetres of water)
float oSwash(float e, vec4 sw, out float blend) {
  blend = smoothstep(-0.4, -0.12, e);
  return e + swThick(sw.x - e, sw.y);
}
// distance (m) from the hull's footprint (0 inside it), large without a hull
float oHull(vec2 xz) {
  if (uHasHole < 0.5) return 1e4;
  vec2 c = 0.5 * (uHull.xy + uHull.zw), e = 0.5 * (uHull.zw - uHull.xy);
  vec2 q = abs(xz - c) - e;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
}
// waves are lower and steeper in shallow water, and damped in the lee of a hull
float oDamp(vec2 xz, float depth) {
  float shoal = oShoalDamp(depth); // (render/oceanShore.js: Ks by the depth, broken at 0.78 of it)
  float hull = smoothstep(-1.0, 6.0 + 3.0 * uHs, oHull(xz));
  return shoal * mix(0.6, 1.0, hull) * oVortCalm(xz);
}
// Gerstner waves at world (x, z): displacement (x, y, z) and the normal
vec3 oWaves(vec2 xz, float damp, out vec3 n) {
  vec3 d = vec3(0.0);
  vec3 dx = vec3(1.0, 0.0, 0.0), dz = vec3(0.0, 0.0, 1.0);
  for (int k = 0; k < ${MAX_WAVES}; k++) {
    vec4 w = uWaves[k];
    float kk = w.z, a = w.w * damp;
    float om = sqrt(9.81 * kk);
    float ph = kk * dot(w.xy, xz + uSeaOrigin) - om * uTime + float(k) * 1.7;
    float s = sin(ph), c = cos(ph);
    float q = uSteep / (kk * max(w.w, 1e-4) * ${MAX_WAVES.toFixed(1)});
    q = min(q, 1.0);
    d += vec3(q * a * w.x * c, a * s, q * a * w.y * c);
    float wa = kk * a;
    dx += vec3(-q * w.x * w.x * wa * s, w.x * wa * c, -q * w.x * w.y * wa * s);
    dz += vec3(-q * w.x * w.y * wa * s, w.y * wa * c, -q * w.y * w.y * wa * s);
  }
  n = normalize(cross(dz, dx));
  return d;
}
// the same waves' displacement alone at time t (the TAA's motion: where the point was at the last frame's clock)
vec3 oWavesAt(vec2 xz, float damp, float t) {
  vec3 d = vec3(0.0);
  for (int k = 0; k < ${MAX_WAVES}; k++) {
    vec4 w = uWaves[k];
    float kk = w.z, a = w.w * damp;
    float ph = kk * dot(w.xy, xz + uSeaOrigin) - sqrt(9.81 * kk) * t + float(k) * 1.7;
    float q = min(uSteep / (kk * max(w.w, 1e-4) * ${MAX_WAVES.toFixed(1)}), 1.0);
    d += vec3(q * a * w.x * cos(ph), a * sin(ph), q * a * w.y * cos(ph));
  }
  return d;
}
varying vec3 vOWorld;
varying vec2 vOLocal;
varying float vOCrest;
varying vec3 vOK;
`;
      shader.vertexShader = shader.vertexShader
        // (the wake's and the blood's textures read in the vertex shader only: sim/waterWake.js, sim/bloodWater.js)
        .replace('#include <common>', '#include <common>\n' + common + WAKE_GLSL)
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `#include <begin_vertex>

vec3 oW = (modelMatrix * vec4(position, 1.0)).xyz;
float oDep = oDepth(oW.xz);
vec3 oN;
float oDampW = oDamp(oW.xz, oDep) * (1.0 - oIce(oW.xz));
vec3 oD = oWaves(oW.xz, oDampW, oN);
// (the open sea's waves' share of what moves the point: their motion for the TAA, below)
float oGs = 1.0;
#ifdef VEL_ON
vec3 oDg = oD;
#endif
// near the shore its own wave takes over: turned to face it, shoaling, breaking (render/oceanShore.js)
{
  vec3 sN; float sB, sM;
  vec3 sD = oShore(oW.xz, oDep, sN, sB, sM);
  sM *= 1.0 - oIce(oW.xz);
  oGs = 1.0 - sM;
  oD = mix(oD, sD, sM);
  oN = normalize(mix(oN, sN, sM));
}
// the swash: where the wave reaches the waterline its water runs on up the sand as a thin sheet and
// drains back (render/oceanShore.js): the surface lifted onto the sand under it, sunk under the sand
// past its front (hidden), the waves and their sway fading out into it
float oSwB = 0.0;
// (a cenote's pool: the sea's swell only felt in it, no swash up its walls)
bool oStill = uStill.w > 0.5 && distance(oW.xz, uStill.xy) < uStill.z;
if (oStill) { oD *= 0.3; oGs *= 0.3; }
{
  float e = oElev(oW.xz);
  if (!oStill && uWSwash.w > 0.5 && e > -0.45 && e < 1.2) {
    // (far off, where the mesh is coarse: its finest ragged edge left to the pixels, and the vertices just past the
    // front lifted over the sand, so the pixels cut the edge, not the triangles: render/coastFoam.js oSwashFar)
    float sp = oGridStep(distance(oW.xz, cameraPosition.xz));
    swFar = smoothstep(${SWASH_FAR.lod[0].toFixed(3)}, ${SWASH_FAR.lod[1].toFixed(3)}, sp);
    vec4 sw = swashAt(oW.xz, uTime);
    float y = oSwashFar(oSwash(e, sw, oSwB), e, sw.x - e, sp);
    oD.xz *= 1.0 - oSwB;
    oD.y = mix(oD.y, y, oSwB);
  }
}
// local frame of the sea plane: x = world x, y = -world z, z = up
// a swell over something coming up under the sea: lifted there, its slope in the normal
for (int k = 0; k < 2; k++) {
  vec4 sw = uSwell[k];
  if (sw.w <= 0.0) continue;
  vec2 sd = oW.xz - sw.xy;
  float se = sw.w * exp(-dot(sd, sd) / (sw.z * sw.z));
  oD.y += se;
  oN = normalize(oN + vec3(sd.x, 0.0, sd.y) * (2.0 * se / (sw.z * sw.z)));
}
// the waves of bodies moving through it near the eye (sim/waterWake.js): a real height
oD.y += wWakeH(oW.xz);
vOK = wWakeVary(oW.xz);
transformed += vec3(oD.x, -oD.z, oD.y);
#ifdef VEL_ON
// the open sea's waves at the last frame's clock (the shore's wave, the swash and the wakes as standing still): where
// this point was (render/velocity.js; the mesh itself laid out round the camera is no motion: alwaysDrawn)
{
  vec3 oDm = (oDg - oWavesAt(oW.xz, oDampW, uTimePrev)) * oGs * (1.0 - oSwB);
  velPrev = transformed - vec3(oDm.x, -oDm.z, oDm.y);
  velBase = transformed;
}
#endif
vOCrest = oD.y / max(uHs * 0.5, 0.05) * (1.0 - oSwB); // (the swash's sheet on the sand is no crest)
vOWorld = oW + oD;
// (the world's x and -z: the hole is in the world, the mesh follows the camera)
vOLocal = vec2(oW.x, -oW.z);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + common + WATER_SURFACE_GLSL + DRY_GLSL + SSR_BLEND_SEA_GLSL)
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
// the hull's footprint: no sea inside the ship
if (uHasHole > 0.5 && vOLocal.x > uHole.x && vOLocal.x < uHole.z && -vOLocal.y > uHole.y && -vOLocal.y < uHole.w) discard;
// no sea inside an open hull (a boat dipping: FEAT-320, render/waterOptics.js DRY_GLSL; the water let in drawn up to its level)
if (wDry(vOWorld)) discard;
// frozen over: the ice is drawn there (render/ice.js), not the sea
if (oIce(vOWorld.xz) > 0.5) discard;
// a whirlpool's funnel is drawn there (render/stirrers.js)
for (int k = 0; k < 4; k++) {
  if (float(k) >= uVortN) break;
  if (length(vOWorld.xz - uVort[k].xy) < uVort[k].z * 0.9) discard;
}
vec2 oxz = vOWorld.xz;
// an oil film: calm, glassy patches
float oSlick = wSlick(oxz);
float oDep = oDepth(oxz);
float oHd = oHull(oxz);
float oDmp = oDamp(oxz, oDep);
vec3 oN;
oWaves(oxz, oDmp, oN);
float oSB, oSM;
{
  vec3 sN;
  oShore(oxz, oDep, sN, oSB, oSM);
  oN = normalize(mix(oN, sN, oSM));
}
// the swash (render/oceanShore.js): past its front no water (the sand); on the sand a sheet as deep
// as it is, lying as the sand does; the bore's foam carried up and back on it, a lacy line at its front
float oSwB = 0.0, oSwFoam = 0.0, oSheet = 0.0, oSwRun = -1.0;
// how much ground a pixel covers (m): far off the finest noise is faded to its mean (render/coastFoam.js SWASH_FAR.px)
float oPx = length(fwidth(oxz));
float oFar = smoothstep(${SWASH_FAR.px[0].toFixed(3)}, ${SWASH_FAR.px[1].toFixed(3)}, oPx);
// (the ground's height and how much of it a pixel spans, out of the branches: derivatives in uniform flow)
float oEl = oElev(oxz);
float oElW = fwidth(oEl);
{
  float e = oEl;
  if (uWSwash.w > 0.5 && e > -0.45 && e < 1.2) {
    swFar = oFar;
    vec4 sw = swashAt(oxz, uTime);
    float y = oSwash(e, sw, oSwB);
    float s = sw.x - e;
    // (the run-down too: the front drawn back under the still level bares the beach's face as it
    // goes, its ragged lobed edge; cut only above −0.2 m the edge was that depth's contour, a straight
    // line along the beach in a backwash frame)
    if (s < 0.0 && e > -0.42) discard;
    // (and where the mesh between its vertices dips under the sand: the edge where the sand says, not along the triangles)
    if (e > -0.05 && vOWorld.y - uLevel < e - 0.004) discard;
    oSheet = max(0.0, mix(oDep + vOWorld.y - uLevel, y - e, oSwB));
    vec2 g = oElevGrad(oxz);
    float gl = length(g);
    oN = normalize(mix(oN, normalize(vec3(-g.x, 1.0, -g.y)), oSwB * smoothstep(0.0, 0.05, s)));
    float run = clamp(sw.x / max(sw.z, 1e-3), 0.0, 1.0);
    oSwRun = run;
    float up = step(sw.y, ${SWASH_RUN.up.toFixed(3)});
    float lace = oNoise(oxz * 5.0 + uTime * 0.25) * 0.6 + mix(oNoise(oxz * 14.0), 0.5, oFar) * 0.4;
    // (the front: a band a few cm deep behind it, thick going up, thinning as it drains back; far off at least
    // a couple of pixels deep, its brightness kept as it widens: no line breaking into dashes)
    float bw0 = 0.03 + 0.05 * lace;
    float aw = oElW;
    float bw = max(bw0, 0.006 + ${SWASH_FAR.aa.toFixed(1)} * aw);
    float band = (1.0 - smoothstep(0.006, bw, s)) * smoothstep(0.0, max(0.004, aw), s) * mix(1.0, bw0 / bw, ${SWASH_FAR.keep.toFixed(2)});
    band *= mix(0.25 + 0.6 * run, 1.0, up) * smoothstep(0.25, 0.55, lace + 0.3 * band);
    // (the bore's white water on the sheet, carried up and back with it and fading as it drains:
    // the pattern moved up the sand's slope with the front)
    vec2 inl = gl > 1e-4 ? g / gl : vec2(0.0);
    vec2 fp = oxz - inl * (sw.x / max(gl, 0.04)) * 0.6;
    float carried = exp(-sw.y * 3.0) * smoothstep(0.42, 0.78, oNoise(fp * 3.0) * 0.6 + mix(oNoise(fp * 9.0), 0.5, oFar) * 0.4);
    oSwFoam = max(band, carried * smoothstep(0.0, 0.02, s)) * oSwB;
  }
}
// ripples (wind) and rain rings: only in the normal
float rip = (0.02 + 0.012 * min(uWind, 12.0) + 0.05 * uRain) * (1.0 + 2.5 * uWTurb) * (1.0 - 0.85 * oSlick);
vec2 p1 = oxz * 1.7 + vec2(uTime * 0.6, uTime * 0.2);
vec2 p2 = oxz * 4.3 - vec2(uTime * 0.3, -uTime * 0.7);
float e = 0.05;
float r0 = oNoise(p1) + 0.5 * oNoise(p2);
float rx = oNoise(p1 + vec2(e, 0.0)) + 0.5 * oNoise(p2 + vec2(e, 0.0));
float rz = oNoise(p1 + vec2(0.0, e)) + 0.5 * oNoise(p2 + vec2(0.0, e));
oN = normalize(oN + vec3(-(rx - r0) / e, 0.0, -(rz - r0) / e) * rip);
if (uRain > 0.0) {
  vec2 cell = floor(oxz * 3.0);
  float t0 = oHash(cell);
  float age = fract(uTime * 1.3 + t0);
  vec2 ctr = (cell + vec2(oHash(cell + 3.1), oHash(cell + 7.7))) / 3.0;
  float rr = length(oxz - ctr);
  float ring = exp(-pow((rr - age * 0.22) * 40.0, 2.0)) * (1.0 - age) * step(t0, uRain);
  oN = normalize(oN + vec3((oxz - ctr) / max(rr, 1e-3), 0.0).xzy * ring * 0.4);
}
// the rings of people wading in it (sim/wading.js)
vec3 oBub = wBubblePatch(oxz); // (a breath's bubbles boiling up: PLAN3 EO)
{
  vec2 wr = wWadeRings(oxz) + wSplashRings(oxz) + vOK.xy + oBub.yz; // (and a splash's: sim/cetaceans.js)
  oN = normalize(oN + vec3(wr.x, 0.0, wr.y));
}
vec3 oV = normalize(cameraPosition - vOWorld);
float oCos = abs(dot(oN, oV));
float oFres = wFresnel(oCos);
// water colour by depth (render/waterOptics.js): the light that comes back up, off the sandy
// floor in the shallows (red absorbed first: turquoise), scattered by the water itself deep down
// (dark blue; brown-green when turbid, stirred up near the shore when turbulent)
// (in the shallows the smoothed ground's depth: a column flush with the still level no square: render/coastFoam.js)
float dep = max(mix(oFoamDepth(oDep, oEl), oSheet, oSwB), 0.0);
// (no island group's floor, and deeper than the depth map: the open ocean)
float depO = uHasBathy > 0.5 ? dep : dep + smoothstep(8.0, 11.5, dep) * 400.0;
float oT = wTurbidAt(depO);
vec3 wcol = wSeenK(vec3(0.6, 0.53, 0.38), depO, oT, wPath(normalize(cameraPosition - vOWorld)));
// under a grey sky the sea goes grey-green
wcol = mix(wcol, vec3(0.16, 0.22, 0.23) * (0.6 + 0.4 * (1.0 - exp(-dep / 3.0))), uGrey * 0.55);
// light scattered in the crests (thin water lit through)
wcol += vec3(0.02, 0.10, 0.09) * clamp(vOCrest, 0.0, 1.0) * (1.0 - uGrey * 0.6) * (1.0 - 0.6 * oT);
// blood in it (sim/bloodWater.js): reddened by how much is over each square metre
wcol = wBloodTint(wcol, vOK.z, wPath(normalize(cameraPosition - vOWorld)), vec3(1.0));
// foam: surf breaking on the shore, along the waterline, against the hull, whitecaps
float fn = oNoise(oxz * 2.2 + uTime * 0.15) * 0.6 + oNoise(oxz * 7.0 - uTime * 0.3) * 0.4;
float surf = 0.0;
if (dep < 1.4 * max(0.6, uHs)) {
  float band = sin(dep * 7.0 / max(0.5, uHs) + uTime * 1.5 - fn * 2.0);
  // (lines of surf running in, lacy, not white water over the whole of the shallows)
  surf = smoothstep(0.8, 1.0, band) * (1.0 - dep / (1.4 * max(0.6, uHs))) * 0.85 * (1.0 - oSwB);
}
// where the sea meets the land: a lacy line along the coast's distance field (render/coastFoam.js: its edge the
// smoothed waterline's, not the columns'), out with the swash where one runs, breathing with the waves elsewhere (the
// swash's foam carries on up the sand from it, render/waterSurface.js)
float oBeat = sin(uTime * ${COAST_FOAM.beat.toFixed(2)} + fn * 4.0);
float oCd = oCoast(oxz);
float edge = oCoastFoam(oxz, oCd, oSwRun >= 0.0 ? oSwRun : 0.5 + 0.5 * oBeat, oBeat) * (1.0 - oSwB);
float hull = (1.0 - smoothstep(0.0, 0.8 + 0.6 * uHs, oHd)) * (0.55 + 0.45 * sin(uTime * 1.9 + oxz.x * 0.7 + oxz.y * 0.5));
// whitecaps: on the steepest crests, streaked along the wind
// (turbulent water breaks as in a stronger wind)
float capW = uWind + 10.0 * uWTurb;
float caps = smoothstep(0.75, 1.25, vOCrest + 0.35 * (fn - 0.5)) * smoothstep(5.0, 12.0, capW);
// foam is lacy: bubbles and streaks, thinning out at its edges
float lace = smoothstep(0.42, 0.78, oNoise(oxz * 5.0 + uTime * 0.2) * 0.65 + mix(oNoise(oxz * 17.0 - uTime * 0.4), 0.5, oFar) * 0.35);
// spindrift: in a gale the wind tears the foam off the crests into long streaks along it
float along = dot(oxz, uDir), across = dot(oxz, vec2(-uDir.y, uDir.x));
// (broken up: patches of streaks that come and go, not lines across the whole sea)
float drift = smoothstep(0.66, 0.92, oNoise(vec2(along * 0.12 - uTime * 0.9, across * 2.6)) * 0.7 + oNoise(vec2(along * 0.4, across * 7.0)) * 0.3) * smoothstep(0.45, 0.75, oNoise(oxz * 0.08 + uTime * 0.05)) * smoothstep(12.0, 20.0, uWind);
caps = max(caps, smoothstep(0.55, 1.1, vOCrest) * smoothstep(14.0, 22.0, capW));
// turbulent water: patches of churned foam everywhere
float chop = uWTurb * smoothstep(0.5, 0.85, fn + 0.25 * clamp(vOCrest, 0.0, 1.0));
// (the shore's wave breaking, spilling or plunging: render/oceanShore.js; its surf over the lines' above)
surf = mix(surf, oShoreFoam(oxz, oDep, oSB, oSM), uShoreOn * smoothstep(0.0, 0.3, oSM));
float cover = max(max(surf, edge), max(max(hull * 0.9, caps), max(drift * 0.8, chop * 0.8)));
cover = max(cover, oSprayFoam(oxz));
cover = max(cover, oShipFoam(oxz, uTime)); // (round the ships afloat: their waterline, bow wave and wake)
cover = max(cover, wSplashFoam(oxz)); // (round a dolphin's splash, a whale's: sim/cetaceans.js)
cover = max(cover, oSwFoam); // (the swash's: render/oceanShore.js)
float foam = clamp(cover * mix(lace, 1.0, cover * cover * 0.6) * smoothstep(0.3, 0.6, fn + 0.2), 0.0, 1.0) * 0.9 * (1.0 - 0.75 * oSlick);
// (the sea washing over the land, a crest over the causeway: its white thinning out where it is thin over the
// ground's smoothed top, not cut off white at each voxel's edge it meets: render/coastFoam.js)
foam *= oWashK(vOWorld.y - uLevel - max(oEl, 0.0), oCd);
foam = max(foam, oBub.x * 0.95); // (a breath's bubbles boiling up: render/waterOptics.js wBubblePatch)
diffuseColor.rgb = mix(wcol, vec3(0.92, 0.95, 0.96), foam);
// clear where it is shallow (you see the bottom), opaque deep down and at grazing angles
// (over the island group's sea floor, drawn everywhere, the water is clear: you see the
// bottom down to ~25-30 m, a sandy bank under an anchored ship; without it, opaque below 5 m)
// (how far down you see: render/waterOptics.js; turbid water is milky even where shallow)
float oVis = wVis(oT);
float alpha = uHasBathy > 0.5 ? mix(0.22 + 0.4 * oT, 1.0, pow(smoothstep(0.0, oVis, dep), 0.75)) : mix(0.3 + 0.35 * oT, 1.0, pow(smoothstep(0.0, min(5.0, oVis), dep), 0.6));
alpha = min(1.0, alpha + 0.06 * uWGrease + 0.08 * uWTurb);
diffuseColor.a = clamp(max(alpha + oFres * 0.5, foam), 0.0, 1.0);
vOFoam = foam;
vOAlpha = alpha;
vONw = oN;
vOFres = oFres;`,
        )
        .replace('varying vec3 vOWorld;', 'varying vec3 vOWorld;\nvec3 vONw; float vOFoam; float vOFres; float vOAlpha;')
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `#include <normal_fragment_maps>
normal = normalize((viewMatrix * vec4(vONw, 0.0)).xyz) * (gl_FrontFacing ? 1.0 : -1.0);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          /* glsl */ `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor + 0.08 * uRain, 0.9, vOFoam);`,
        )
        .replace(
          '#include <opaque_fragment>',
          /* glsl */ `// the scene or the sky mirrored in the water (Fresnel), not on the foam
vec3 oRefl = wReflection(vOWorld, vONw, uSky * 0.95);
// (WP-SSR2: what is on the screen where the ray off its wave meets it, over the planar mirror or the sky: render/ssr.js)
if (gl_FrontFacing) oRefl = ssrOverW(oRefl, vOWorld, vONw);
if (wRefrOn() > 0.5 && gl_FrontFacing && oV.y > 0.0) {
  // the floor where the bent ray meets it, under the water's own scattered light (its opacity by
  // the depth), the reflection over it all: one opaque colour
  vec3 oSeen = wBloodTint(wRefracted(vOWorld, vONw, oV, dep), vOK.z, 2.0, vec3(1.0));
  outgoingLight = mix(oSeen, outgoingLight, clamp(max(vOAlpha, vOFoam), 0.0, 1.0));
  outgoingLight = mix(outgoingLight, oRefl, vOFres * (1.0 - vOFoam));
  diffuseColor.a = 1.0;
} else outgoingLight = mix(outgoingLight, oRefl, vOFres * (1.0 - vOFoam) * 0.85);
// the sun glittering on the waves, an oil film's rainbow
outgoingLight += (wGlint(vONw, oV, oxz, oSlick) + wSheen(vONw, oV, oxz, oSlick) * uSky) * (1.0 - vOFoam);
#include <opaque_fragment>`,
        );
    });
    m.customProgramCacheKey = () => 'ocean-v8';
    return m;
  }
}
