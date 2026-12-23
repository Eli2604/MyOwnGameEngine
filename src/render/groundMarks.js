import * as THREE from 'three';
import { softPoints } from './softPoints.js';
import { MARK_CELL, MARK_TILE, MARK_KINDS } from '../sim/groundMarks.js';
import { tiersOf } from './quality.js';
import { cullDynamic } from './culling.js';

/**
 * The ground's marks drawn (sim/groundMarks.js, PLAN3 DT): one renderer for every scene's ruts,
 * berms, tracks, prints, crushed grass, the rain in the ruts and the dust settled on them.
 *
 *  - The field: each tile of it near the eye (MARKS_TIERS: how far, how many) a 64² texture of its
 *    cells (height off the ground, water, crush, dust) on a patch draped over the drawn ground (its
 *    voxel steps laid on their ramps, render/mesher.js rampAt). Its shader works the relief out per
 *    pixel (the height's slope: the light on the walls of a rut, the shade inside it, the sun's
 *    shadow across it, a few steps along the sun), loose clods where the ground was worked, the damp
 *    darker soil in the ruts, the fresh lighter soil heaped in the berms, grass laid flat or torn to
 *    the soil, water standing in them, dust laid on them, and multiplies the ground under it by that
 *    (the ground's own texture shows through: the marks change its light and its colour, they are not
 *    a painted strip over it).
 *  - The prints: each its sole's shape worked out in the shader (a boot's lugs, a shoe's, a bare
 *    foot's toes and arch, a hoof's rim, a paw's pads; left and right mirrored), its depth by the
 *    weight and the ground, heel or toe deeper by the gait, the rim of soil pushed up round it,
 *    smeared where he turned or fought; lit the same way. The nearest of them (MARKS_TIERS prints).
 *  - The spray thrown off spinning wheels on wet ground (mud, slush, water) and the splashes of
 *    puddles: points, each its material's colour; a boat's wake: foam on the water.
 */

/** By quality level: radius (m) the field is drawn to, tiles at most, prints at most, sun-shadow steps. */
export const MARKS_TIERS = tiersOf('marks'); // (render/quality.js: the presets' `marks`)

/** How each kind of ground answers a mark in the shader: [damp (rut darker), loose (berm lighter), grass (crush paler, torn to soil), hard (a wet mark)]. */
const KIND_SHADE = {
  soil: [0.34, 0.1, 0, 0], soilWet: [0.3, 0.06, 0, 0], mud: [0.28, 0.02, 0, 0], sand: [0.12, 0.08, 0, 0], sandWet: [0.24, 0.05, 0, 0],
  gravel: [0.08, 0.04, 0, 0], grass: [0.3, 0.06, 1, 0], grassWet: [0.3, 0.04, 1, 0], tephra: [0.15, 0.05, 0, 0], snow: [0.05, 0.03, 0, 0],
  slush: [0.1, 0, 0, 0], asphalt: [0, 0, 0, 1], cobbles: [0, 0, 0, 1], tiles: [0, 0, 0, 1],
};
const shadeOf = (k) => KIND_SHADE[k] ?? [0.25, 0.06, 0, 0];

const COMMON = /* glsl */ `
float gmHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gmNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(gmHash(i), gmHash(i + vec2(1, 0)), u.x), mix(gmHash(i + vec2(0, 1)), gmHash(i + vec2(1, 1)), u.x), u.y);
}
// (clods and grit on worked ground: two octaves of lumps, m)
float gmMicro(vec2 p) { return (gmNoise(p * 26.0) - 0.5) * 0.007 + (gmNoise(p * 71.0 + 13.0) - 0.5) * 0.0025; }
// the light on a surface of normal n over what it is on the flat ground (nG): the factor its colour is multiplied by
float gmShade(vec3 n, vec3 nG, vec3 L, float sunK, float shadow) {
  float amb = 1.0 - sunK;
  float lit = amb * (0.8 + 0.2 * n.y) + sunK * max(dot(n, L), 0.0) * shadow;
  float lit0 = amb + sunK * max(dot(nG, L), 0.0);
  return lit / max(lit0, 0.06);
}
`;

const TILE_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vN;
varying vec3 vW;
void main() {
  vUv = uv;
  vN = normalize(mat3(modelMatrix) * normal);
  // (vW in the world's own coordinates, the root's: as the eye and the sun are given)
  vW = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
const TILE_FRAG = /* glsl */ `
uniform sampler2D uTex;
uniform float uTexel, uCell, uSunK, uFar, uMicro, uRelief;
uniform vec3 uSun, uCam;
uniform vec4 uKind;
uniform int uShadow;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vW;
${COMMON}
float hAt(vec2 uv, vec2 wp, float k) {
  return texture2D(uTex, uv).r;
}
void main() {
  vec4 t = texture2D(uTex, vUv);
  float h = t.r, water = t.g, crush = t.b, dust = t.a;
  if (abs(h) < 0.00015 && water < 0.0001 && crush < 0.01 && dust < 0.01) discard;
  float dist = distance(uCam, vW);
  float far = smoothstep(uFar * 0.72, uFar, dist);
  if (far >= 1.0) discard;
  vec2 wp = vW.xz;
  float e = uTexel;
  vec2 dx = vec2(e, 0.0), dz = vec2(0.0, e);
  float hx = (hAt(vUv + dx, wp + vec2(uCell, 0.0), 1.0) - hAt(vUv - dx, wp - vec2(uCell, 0.0), 1.0)) / (2.0 * uCell);
  float hz = (hAt(vUv + dz, wp + vec2(0.0, uCell), 1.0) - hAt(vUv - dz, wp - vec2(0.0, uCell), 1.0)) / (2.0 * uCell);
  // clods and grit where the ground was worked: the micro relief's slope (forward differences)
  if (uMicro > 0.0) {
    float wk = clamp(abs(h) / 0.006, 0.0, 1.0);
    if (wk > 0.0) {
      float m0 = gmMicro(wp);
      hx += wk * (gmMicro(wp + vec2(0.01, 0.0)) - m0) / 0.01;
      hz += wk * (gmMicro(wp + vec2(0.0, 0.01)) - m0) / 0.01;
    }
  }
  vec3 nG = normalize(vN);
  vec3 n = normalize(nG + vec3(-hx, 0.0, -hz) * uRelief);
  // the sun's shadow across the marks: a few steps towards it over the heights
  float shadow = 1.0;
  float sl = length(uSun.xz);
  if (uShadow > 0 && sl > 0.01 && uSun.y > 0.0) {
    vec2 sd = uSun.xz / sl;
    float tanE = uSun.y / sl;
    float h0 = hAt(vUv, wp, 1.0);
    for (int k = 1; k <= 6; k++) {
      if (k > uShadow) break;
      float d = float(k) * uCell * 1.3;
      float hk = hAt(vUv + sd * d * uTexel / uCell, wp + sd * d, 1.0);
      shadow = min(shadow, 1.0 - 0.85 * clamp((hk - h0 - d * tanE) / 0.006, 0.0, 1.0));
    }
  }
  float shade = gmShade(n, nG, uSun, uSunK, shadow);
  // the inside of a deep rut: the sky shut off by its walls
  shade *= 1.0 - 0.22 * clamp(-h / 0.12, 0.0, 1.0);
  float deep = clamp(-h / 0.035, 0.0, 1.0);
  // (pressed at all: compacted, smoother, darker: a tyre's line shows on hard dry ground too)
  float pressed = clamp(-h / 0.003, 0.0, 1.0);
  float berm = clamp(h / 0.012, 0.0, 1.0);
  float worked = clamp(abs(h) / 0.01, 0.0, 1.0);
  vec3 f = vec3(1.0);
  // damp, pressed soil in the ruts (darker), loose fresh soil heaped in the berms (lighter, drier)
  f *= mix(vec3(1.0), vec3(1.0 - uKind.x, 1.0 - uKind.x * 1.05, 1.0 - uKind.x * 1.1), max(deep, pressed * 0.55));
  f *= mix(vec3(1.0), vec3(1.0 + uKind.y), berm);
  // grass: laid flat (paler, yellower) where pressed; torn to the soil where it was worked
  f *= mix(vec3(1.0), vec3(1.16, 1.1, 0.84), crush * uKind.z * (1.0 - worked));
  f *= mix(vec3(1.0), vec3(0.95, 0.74, 0.55), worked * uKind.z);
  // tarmac: a wet tyre's mark (darker)
  f *= mix(vec3(1.0), vec3(0.74, 0.76, 0.8), crush * uKind.w);
  // water standing in it: dark and grey-blue, its relief drowned
  float wk = clamp(water / 0.008, 0.0, 1.0);
  shade = mix(shade, 1.0, wk * 0.75);
  f *= mix(vec3(1.0), vec3(0.42, 0.47, 0.55), wk);
  // dust laid on it: paler
  f = mix(f, f * vec3(1.22, 1.16, 1.06), clamp(dust, 0.0, 1.0));
  f *= shade;
  f = mix(f, vec3(1.0), far);
  gl_FragColor = vec4(f, 1.0);
}
`;

const PRINT_VERT = /* glsl */ `
attribute vec3 iPos;
attribute vec4 iRot;   // cos, sin of its heading; side (±1); shape
attribute vec4 iSize;  // length, width (m); depth (m); scuff
attribute vec4 iGait;  // heel, toe, crush, wet
attribute vec4 iKind;  // damp, loose, grass, hard
attribute vec3 iSlope; // the ground's dy/dx, dy/dz; scuff's side
attribute vec2 iTread; // the sole's tread pattern (0 lugs, 1 blocks, 2 ribs, 3 knobby, 4 smooth); its groove depth (×)
varying vec2 vQ;
varying vec3 vW;
varying vec4 vRot, vSize, vGait, vKind;
varying vec3 vSlope;
varying vec2 vTread;
void main() {
  // (the quad round the sole: room for its rim and its smear)
  vec2 q = position.xz * vec2(1.5 + iSize.w * 0.6, 1.9 + iSize.w * 1.6);
  vQ = q;
  float a = q.x * iSize.x, b = q.y * iSize.y;
  // heading: atan2(dx, dz) (x = sin, z = cos); across: to its right
  vec2 fwd = vec2(iRot.y, iRot.x), right = vec2(iRot.x, -iRot.y);
  vec2 xz = iPos.xz + fwd * a + right * b;
  float y = iPos.y + iSlope.x * (xz.x - iPos.x) + iSlope.y * (xz.y - iPos.z) + 0.006;
  vec4 wp = modelMatrix * vec4(xz.x, y, xz.y, 1.0);
  vW = vec3(xz.x, y, xz.y);
  vRot = iRot; vSize = iSize; vGait = iGait; vKind = iKind; vSlope = iSlope; vTread = iTread;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
const PRINT_FRAG = /* glsl */ `
uniform vec3 uSun, uCam;
uniform float uSunK, uFar;
uniform int uShadow;
varying vec2 vQ;
varying vec3 vW;
varying vec4 vRot, vSize, vGait, vKind;
varying vec3 vSlope;
varying vec2 vTread;
${COMMON}
float sdE(vec2 p, vec2 r) { float k = length(p / r); return (k - 1.0) * min(r.x, r.y); }
float smin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
// the sole's signed distance (q: x along, −0.5 heel .. 0.5 toe; y across, the inside of the foot +), and its tread (0..1 pressed deeper)
vec2 sole(vec2 q, float shape) {
  float d, tread = 0.0;
  if (shape < 2.5) {
    if (shape > 1.5) {
      // a bare foot: the ball, the heel, the outer edge (no arch inside), the toes
      float ball = sdE(q - vec2(0.12, 0.02), vec2(0.2, 0.42));
      float heel = sdE(q - vec2(-0.3, -0.03), vec2(0.17, 0.33));
      float edge = sdE(q - vec2(-0.08, -0.22), vec2(0.28, 0.16));
      d = smin(smin(ball, heel, 0.06), edge, 0.05);
      for (int i = 0; i < 5; i++) {
        float fi = float(i);
        vec2 c = vec2(0.4 - fi * 0.025 - fi * fi * 0.006, 0.3 - fi * 0.16);
        d = min(d, sdE(q - c, vec2(0.055, 0.1) * (1.0 - fi * 0.1) * (i == 0 ? 1.35 : 1.0)));
      }
    } else {
      // a boot or a shoe: the sole's outline, its waist
      float ball = sdE(q - vec2(0.15, 0.0), vec2(0.36, 0.5));
      float heel = sdE(q - vec2(-0.31, 0.0), vec2(0.2, 0.44));
      d = smin(ball, heel, 0.12);
      // the sole's own tread: its pattern and how deep its grooves press (footwear, sim/groundMarks.js)
      float tr = vTread.x, td = vTread.y;
      if (td > 0.01) {
        if (tr < 0.5) {
          // lugs: chevrons across the sole, a gap at the waist
          float c = fract(q.x * 8.5 + abs(q.y) * 2.4);
          tread = step(0.5, c) * step(0.06, abs(q.x + 0.12) - 0.04) * td;
        } else if (tr < 1.5) {
          // small blocks
          float c = fract(q.x * 13.0) * fract(q.y * 6.0 + 0.5);
          tread = step(0.35, c) * 0.6 * td;
        } else if (tr < 2.5) {
          // ribs across the sole
          tread = step(0.45, fract(q.x * 9.0)) * 0.85 * td;
        } else if (tr < 3.5) {
          // knobby: deep staggered lugs
          float c = fract(q.x * 7.0 + abs(q.y) * 3.0);
          tread = step(0.55, c) * td;
        }
      }
    }
  } else if (shape < 3.5) {
    // a hoof: the wall's rim (a shoe's), open at the heel, the frog's V inside
    float o = sdE(q - vec2(0.02, 0.0), vec2(0.48, 0.48));
    float i = sdE(q - vec2(-0.04, 0.0), vec2(0.34, 0.3));
    d = max(o, -i);
    d = max(d, -(q.x + 0.38));
    float frog = sdE(q - vec2(-0.12, 0.0), vec2(0.25, 0.12));
    d = min(d, frog + 0.02);
    tread = 1.0 - smoothstep(-0.02, 0.06, o) * 0.0;
  } else {
    // a paw: the main pad and four toes
    d = sdE(q - vec2(-0.15, 0.0), vec2(0.24, 0.32));
    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      d = min(d, sdE(q - vec2(0.22 + (abs(fi - 1.5) < 1.0 ? 0.08 : 0.0), (fi - 1.5) * 0.26), vec2(0.11, 0.1)));
    }
  }
  return vec2(d, tread);
}
// the print's height (m) at q
float printH(vec2 q) {
  float side = vRot.z;
  // (the inside of the foot: towards the walker's middle, mirrored left and right)
  vec2 p = vec2(q.x, -q.y * side);
  float depth = vSize.z;
  float scuff = vSize.w;
  float shape = vRot.w;
  vec2 s = sole(p, shape);
  // smeared where he turned on it: the sole dragged sideways, more at its toe
  if (scuff > 0.05) {
    float sd = vSlope.z;
    for (int k = 1; k <= 3; k++) {
      float t = float(k) / 3.0 * scuff * 0.55;
      vec2 s2 = sole(p - vec2(0.0, sd * t * (0.4 + max(p.x, 0.0) * 1.6)), shape);
      s.x = min(s.x, s2.x + 0.03 * float(k));
    }
  }
  float mask = 1.0 - smoothstep(-0.03, 0.02, s.x);
  float along = smoothstep(-0.35, 0.3, p.x);
  float prof = mix(vGait.x, vGait.y, along);
  float h = -depth * mask * prof * (0.82 + 0.3 * s.y);
  // the rim: what the sole pushed out round it (soft ground), heaped more on the scuff's side
  float rim = exp(-pow(max(s.x, 0.0) / 0.07, 2.0)) * smoothstep(-0.01, 0.03, s.x);
  h += depth * vKind.y * 3.0 * rim * (1.0 + scuff * 1.5);
  return h;
}
void main() {
  float dist = distance(uCam, vW);
  float far = smoothstep(uFar * 0.72, uFar, dist);
  if (far >= 1.0) discard;
  vec2 q = vQ;
  float h = printH(q);
  float shape = vRot.w;
  vec2 s0 = sole(vec2(q.x, -q.y * vRot.z), shape);
  float inside = 1.0 - smoothstep(-0.03, 0.02, s0.x);
  if (abs(h) < 0.0002 && vGait.z * inside < 0.02 && vGait.w * inside < 0.02) discard;
  // the slope of it (m per m): along and across, into the world's x and z
  float ea = 0.02, L = vSize.x, W = vSize.y;
  float ha = 1.6 * (printH(q + vec2(ea, 0.0)) - h) / (ea * L);
  float hb = 1.6 * (printH(q + vec2(0.0, ea)) - h) / (ea * W);
  vec2 fwd = vec2(vRot.y, vRot.x), right = vec2(vRot.x, -vRot.y);
  vec2 g = fwd * ha + right * hb;
  vec3 nG = normalize(vec3(-vSlope.x, 1.0, -vSlope.y));
  vec3 n = normalize(nG + vec3(-g.x, 0.0, -g.y));
  float shadow = 1.0;
  float sl = length(uSun.xz);
  if (uShadow > 0 && sl > 0.01 && uSun.y > 0.0) {
    vec2 sd = uSun.xz / sl;
    // (the sun's way in the print's own frame)
    vec2 sq = vec2(dot(sd, fwd) / L, dot(sd, right) / W);
    float tanE = uSun.y / sl;
    for (int k = 1; k <= 3; k++) {
      if (k > uShadow) break;
      float d = float(k) * 0.016;
      float hk = printH(q + sq * d);
      shadow = min(shadow, 1.0 - 0.85 * clamp((hk - h - d * tanE) / 0.004, 0.0, 1.0));
    }
  }
  float shade = gmShade(n, nG, uSun, uSunK, shadow);
  float deep = clamp(-h / 0.025, 0.0, 1.0);
  vec3 f = vec3(1.0);
  f *= mix(vec3(1.0), vec3(1.0 - vKind.x, 1.0 - vKind.x * 1.05, 1.0 - vKind.x * 1.1), deep);
  f *= mix(vec3(1.0), vec3(1.0 + vKind.y), clamp(h / 0.01, 0.0, 1.0));
  // grass laid flat in the sole's shape; a wet print (mud: glossy dark; tarmac: a wet sole's mark)
  f *= mix(vec3(1.0), vec3(1.15, 1.1, 0.85), vGait.z * inside);
  f *= mix(vec3(1.0), vec3(0.8, 0.8, 0.82), vGait.w * inside * (vKind.w > 0.5 ? 1.0 : 0.4));
  f *= shade;
  f = mix(f, vec3(1.0), far);
  gl_FragColor = vec4(f, 1.0);
}
`;

const WAKE_VERT = /* glsl */ `
attribute float aAlpha;
varying vec2 vUv;
varying float vAlpha;
void main() {
  vUv = uv;
  vAlpha = aAlpha;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;
const WAKE_FRAG = /* glsl */ `
varying vec2 vUv;
varying float vAlpha;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec2 p = vUv - 0.5;
  float r = length(p) * 2.0;
  if (r > 1.0) discard;
  // a ring of foam, broken up
  float ring = smoothstep(0.35, 0.8, r) * (1.0 - smoothstep(0.85, 1.0, r));
  float n = hash(floor(vUv * 18.0));
  float a = vAlpha * (0.35 * (1.0 - r) + ring) * (0.55 + 0.45 * n);
  gl_FragColor = vec4(0.93, 0.96, 0.97, a);
}
`;
const MAX_SPRAY = 1500;
const MAX_WAKE = 600;
const MULTIPLY = { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, transparent: true, depthWrite: false };

/**
 * The drawn ground's height at column (cx, cz) (m): its top laid on the ramp of its terrace, as
 * render/mesher.js rampTop and sim/snow.js groundRamps do it (from the next column a voxel lower
 * along x or z to the next a voxel higher); flat ground, a ridge, a cliff its own top. t(cx, cz): the
 * column's top in voxels (or -1e6).
 */
export function rampAt(t, nx, nz, h, cx, cz, R = 24) {
  const tc = t(cx, cz);
  if (tc < -1e5) return -1;
  let sw = 0, sf = 0;
  for (let ax = 0; ax < 2; ax++) {
    let up = 0, dn = 0, flat = 0;
    for (const sg of [-1, 1]) {
      let d = 1;
      for (; d <= R; d++) {
        const X = ax ? cx : cx + sg * d, Z = ax ? cz + sg * d : cz;
        const u = X < 0 || Z < 0 || X >= nx || Z >= nz ? -1e6 : t(X, Z);
        if (u === tc) continue;
        if (u === tc + 1 && !up) up = d;
        else if (u === tc - 1 && !dn) dn = d;
        else d = -1;
        break;
      }
      if (d > R) flat++;
      if (d < 0) up = dn = -1;
    }
    if (up > 0 && dn > 0 && flat === 0) {
      sw += 1 / (up + dn - 1);
      sf += (dn - 0.5) / (up + dn - 1) / (up + dn - 1);
    } else if (up > 0 && dn === 0 && flat === 1) {
      const span = up + R;
      sw += 1 / span;
      sf += (R + 0.5) / span / span;
    } else if (dn > 0 && up === 0 && flat === 1) {
      const span = dn + R;
      sw += 1 / span;
      sf += (dn - 0.5) / span / span;
    }
  }
  return (sw > 0 ? tc + sf / sw - 0.5 : tc) * h + h;
}

const SEG = 16; // a tile's patch: SEG² quads (20 cm) draped on the ground

export class GroundMarksRenderer {
  constructor(root) {
    this.root = root;
    this.tier = MARKS_TIERS.medium;
    this.group = new THREE.Group();
    this.group.renderOrder = 1;
    root.add(this.group);
    this.sun = new THREE.Vector3(0.4, 0.8, 0.3).normalize();
    this.sunK = 0.6;
    this.cam = [0, 0, 0];
    this.baseTile = new THREE.ShaderMaterial({
      vertexShader: TILE_VERT, fragmentShader: TILE_FRAG, ...MULTIPLY, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      uniforms: { uTex: { value: null }, uTexel: { value: 1 / MARK_TILE }, uCell: { value: MARK_CELL }, uSunK: { value: 0.6 }, uFar: { value: 40 }, uMicro: { value: 1 }, uRelief: { value: 1.8 }, uSun: { value: this.sun }, uCam: { value: new THREE.Vector3() }, uKind: { value: new THREE.Vector4() }, uShadow: { value: 4 } },
    });
    this.tiles = new Map(); // key → { mesh, tex, data, v, geomV }
    // the prints
    const pg = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    quad.rotateX(-Math.PI / 2);
    // (the rotation leaves the triangles clockwise as seen from above: flip one axis so they are front-facing)
    quad.scale(1, 1, -1);
    pg.index = quad.index;
    pg.setAttribute('position', quad.getAttribute('position'));
    this.printMax = 4000;
    this.pAttr = {};
    for (const [name, n] of [['iPos', 3], ['iRot', 4], ['iSize', 4], ['iGait', 4], ['iKind', 4], ['iSlope', 3], ['iTread', 2]]) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(this.printMax * n), n).setUsage(THREE.DynamicDrawUsage);
      pg.setAttribute(name, a);
      this.pAttr[name] = a;
    }
    pg.instanceCount = 0;
    this.printU = { uSun: { value: this.sun }, uCam: { value: new THREE.Vector3() }, uSunK: { value: 0.6 }, uFar: { value: 40 }, uShadow: { value: 3 } };
    this.prints = new THREE.Mesh(pg, new THREE.ShaderMaterial({ vertexShader: PRINT_VERT, fragmentShader: PRINT_FRAG, uniforms: this.printU, ...MULTIPLY, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    cullDynamic(this.prints, { attr: 'iPos', pad: 3 }); // (each print's quad laid out round its place in the shader)
    this.prints.renderOrder = 2;
    root.add(this.prints);
    this.printsKey = '';
    // spray
    const g = new THREE.BufferGeometry();
    this.sprayPos = new Float32Array(MAX_SPRAY * 3);
    this.sprayCol = new Float32Array(MAX_SPRAY * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.sprayPos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.sprayCol, 3).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    // (round, soft-edged clods and grains, held to ~22 px near the camera: they drew as hard square pixels)
    this.spray = new THREE.Points(g, softPoints(new THREE.PointsMaterial({ size: 0.08, vertexColors: true, sizeAttenuation: true, transparent: true, opacity: 0.9, depthWrite: false }), { maxPx: 22, minPx: 1.5, soft: 1.6, key: 'spray' }));
    cullDynamic(this.spray, { pad: 0.3 });
    root.add(this.spray);
    // the wake
    const wq = new THREE.PlaneGeometry(1, 1);
    wq.rotateX(-Math.PI / 2);
    this.wakeAlpha = new THREE.InstancedBufferAttribute(new Float32Array(MAX_WAKE), 1).setUsage(THREE.DynamicDrawUsage);
    wq.setAttribute('aAlpha', this.wakeAlpha);
    this.wake = new THREE.InstancedMesh(wq, new THREE.ShaderMaterial({ vertexShader: WAKE_VERT, fragmentShader: WAKE_FRAG, transparent: true, depthWrite: false }), MAX_WAKE);
    this.wake.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.wake.count = 0;
    cullDynamic(this.wake, { pad: 0.2 });
    this.wake.renderOrder = 3;
    root.add(this.wake);
    this.m = new THREE.Matrix4();
    this.world = null;
    this.stats = { tiles: 0, uploads: 0, prints: 0, ms: 0 };
  }

  /** The quality level's reach and counts (render/view.js setQuality). */
  setTier(level) {
    this.tier = MARKS_TIERS[level] ?? MARKS_TIERS.medium;
    this.printsKey = '';
  }

  setWorld(world) {
    this.world = world;
    this.clearTiles();
    this._ramp = this._rampW = null; // (the last world's ramps: it was kept alive by them)
    this.prints.geometry.instanceCount = 0;
    this.printsKey = '';
    this.wake.count = 0;
    this.spray.geometry.setDrawRange(0, 0);
  }

  clearTiles() {
    for (const t of this.tiles.values()) this.dropTile(t);
    this.tiles.clear();
  }

  dropTile(t) {
    this.group.remove(t.mesh);
    t.mesh.geometry.dispose();
    t.mesh.material.dispose();
    t.tex.dispose();
  }

  /**
   * The drawn ground under (x, z) near height y0 (its step's top): [y, dy/dx, dy/dz], bilinear over
   * the columns' ramps (rampAt); its step's top where the ground there is not ramped ground.
   */
  groundAt(w, x, z, y0) {
    const { nx, nz, h, colTop } = w;
    if (!colTop || !h) return [y0, 0, 0];
    if (this._rampGeom !== w.geomVersion || this._rampW !== w) (this._ramp = new Map()), (this._rampGeom = w.geomVersion), (this._rampW = w);
    const ref = Math.round(y0 / h) - 1;
    const t = (X, Z) => {
      const v = colTop[X + nx * Z];
      return v < 0 || Math.abs(v - ref) > 2 ? -1e6 : v;
    };
    const col = (X, Z) => {
      X = Math.max(0, Math.min(nx - 1, X));
      Z = Math.max(0, Math.min(nz - 1, Z));
      const k = X + nx * Z;
      let v = this._ramp.get(k);
      if (v === undefined) this._ramp.set(k, (v = rampAt(t, nx, nz, h, X, Z)));
      return v;
    };
    const px = x / h - 0.5, pz = z / h - 0.5;
    const x0 = Math.floor(px), z0 = Math.floor(pz);
    const fx = px - x0, fz = pz - z0;
    const q = [col(x0, z0), col(x0 + 1, z0), col(x0, z0 + 1), col(x0 + 1, z0 + 1)];
    // (not all ramped ground round it, or a step more than half a voxel off its own: its own top)
    if (q.some((v) => v < 0 || Math.abs(v - y0) > h * 0.75)) {
      // (a steep or stepped edge, e.g. a shore: still drape the print on the local ground, clamped)
      const xi = Math.max(0, Math.min(nx - 1, Math.floor(px)));
      const zi = Math.max(0, Math.min(nz - 1, Math.floor(pz)));
      const ci = xi + nx * zi;
      const c = colTop[ci];
      if (c >= 0) {
        const left = xi > 0 ? colTop[ci - 1] : c;
        const right = xi < nx - 1 ? colTop[ci + 1] : c;
        const up = zi > 0 ? colTop[ci - nx] : c;
        const down = zi < nz - 1 ? colTop[ci + nx] : c;
        const y = (c + 1) * h;
        if (left >= 0 && right >= 0 && up >= 0 && down >= 0) {
          const gx = Math.max(-2, Math.min(2, (right - left) / 2));
          const gz = Math.max(-2, Math.min(2, (down - up) / 2));
          return [y, gx, gz];
        }
        return [y, 0, 0];
      }
      return [y0, 0, 0];
    }
    const y = (q[0] * (1 - fx) + q[1] * fx) * (1 - fz) + (q[2] * (1 - fx) + q[3] * fx) * fz;
    const gx = ((q[1] - q[0]) * (1 - fz) + (q[3] - q[2]) * fz) / h;
    const gz = ((q[2] - q[0]) * (1 - fx) + (q[3] - q[1]) * fx) / h;
    return [y, gx, gz];
  }

  /** A tile's patch: SEG² quads draped on the drawn ground (its height where the tile was marked). */
  tileGeometry(w, T) {
    const size = MARK_CELL * MARK_TILE;
    const x0 = T.tx * size, z0 = T.tz * size;
    const n = SEG + 1;
    const pos = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2);
    // (the ground's top where it was marked: the cells' y0, else the tile's mean)
    let ysum = 0, yn = 0;
    for (let j = 0; j < T.y0.length; j += 37) if (T.y0[j]) (ysum += T.y0[j]), yn++;
    const ym = yn ? ysum / yn : 0;
    const per = MARK_TILE / SEG;
    for (let k = 0; k < n; k++)
      for (let i = 0; i < n; i++) {
        const x = x0 + (i / SEG) * size, z = z0 + (k / SEG) * size;
        const ci = Math.min(MARK_TILE - 1, i * per), ck = Math.min(MARK_TILE - 1, k * per);
        const y0 = T.y0[ci + MARK_TILE * ck] || ym;
        const g = this.groundAt(w, x, z, y0);
        const q = i + n * k;
        pos[q * 3] = x;
        pos[q * 3 + 1] = g[0] + 0.004;
        pos[q * 3 + 2] = z;
        uv[q * 2] = i / SEG;
        uv[q * 2 + 1] = k / SEG;
      }
    const idx = [];
    for (let k = 0; k < SEG; k++)
      for (let i = 0; i < SEG; i++) {
        const a = i + n * k, b = a + 1, c = a + n, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }

  /** A tile's texture again from its cells: height, water, crush, dust (half floats). */
  upload(t, T) {
    const H = THREE.DataUtils.toHalfFloat;
    const D = t.data;
    const counts = new Map();
    for (let j = 0; j < T.dh.length; j++) {
      const o = j * 4;
      const dh = T.dh[j];
      D[o] = dh ? H(dh * 1e-4) : 0;
      D[o + 1] = T.water[j] ? H(T.water[j] * 1e-4) : 0;
      D[o + 2] = T.crush[j] ? H(T.crush[j] / 255) : 0;
      D[o + 3] = T.dust[j] ? H(T.dust[j] / 255) : 0;
      if (dh || T.crush[j]) {
        const k = T.kind[j];
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
    }
    t.tex.needsUpdate = true;
    // the tile's ground: the kind most of its marks are in
    let best = 0, kind = 1;
    for (const [k, c] of counts) if (c > best) (best = c), (kind = k);
    t.mesh.material.uniforms.uKind.value.fromArray(shadeOf(MARK_KINDS[kind]));
    t.v = T.v;
  }

  /** The field's tiles near the eye: made, draped, their textures updated as they change (a few a frame). */
  updateTiles(w, M) {
    const cam = this.cam;
    const size = MARK_CELL * MARK_TILE;
    const R = this.tier.radius;
    const near = [];
    for (const T of M.tiles.values()) {
      const cx = (T.tx + 0.5) * size, cz = (T.tz + 0.5) * size;
      const d = Math.hypot(cx - cam[0], cz - cam[2]) - size * 0.7;
      if (d < R) near.push([d, T]);
    }
    near.sort((a, b) => a[0] - b[0]);
    if (near.length > this.tier.tiles) near.length = this.tier.tiles;
    const want = new Set();
    let uploads = 0;
    for (const [, T] of near) {
      const key = `${T.tx},${T.tz}`;
      want.add(key);
      let t = this.tiles.get(key);
      if (!t) {
        const data = new Uint16Array(MARK_TILE * MARK_TILE * 4);
        const tex = new THREE.DataTexture(data, MARK_TILE, MARK_TILE, THREE.RGBAFormat, THREE.HalfFloatType);
        tex.magFilter = tex.minFilter = THREE.LinearFilter;
        tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
        const mat = this.baseTile.clone();
        mat.uniforms.uTex.value = tex;
        mat.uniforms.uSun = this.baseTile.uniforms.uSun;
        mat.uniforms.uCam = this.baseTile.uniforms.uCam;
        mat.uniforms.uSunK = this.baseTile.uniforms.uSunK;
        mat.uniforms.uFar = this.baseTile.uniforms.uFar;
        mat.uniforms.uShadow = this.baseTile.uniforms.uShadow;
        mat.uniforms.uMicro = this.baseTile.uniforms.uMicro;
        mat.uniforms.uRelief = this.baseTile.uniforms.uRelief;
        const mesh = new THREE.Mesh(this.tileGeometry(w, T), mat);
        mesh.renderOrder = 1;
        mesh.receiveShadow = false;
        this.group.add(mesh);
        t = { mesh, tex, data, v: -1, geomV: w.geomVersion, T };
        this.tiles.set(key, t);
      }
      if (t.geomV !== w.geomVersion && uploads < 4) {
        t.mesh.geometry.dispose();
        t.mesh.geometry = this.tileGeometry(w, T);
        t.geomV = w.geomVersion;
        uploads++;
      }
      const now = performance.now();
      if (t.v !== T.v && uploads < 3 && !(now - (t.at ?? -1e9) < 300)) {
        this.upload(t, T);
        t.at = now;
        uploads++;
      }
    }
    for (const [key, t] of this.tiles)
      if (!want.has(key)) {
        this.dropTile(t);
        this.tiles.delete(key);
      }
    this.stats.tiles = this.tiles.size;
    this.stats.uploads = uploads;
  }

  /** The prints near the eye into the instances (when they change, or the eye has moved a few metres). */
  updatePrints(w, M) {
    const P = M.prints ?? [];
    const cam = this.cam;
    const key = `${M.printsV}|${Math.round(cam[0] / 3)}|${Math.round(cam[2] / 3)}|${w.geomVersion}`;
    if (key === this.printsKey) return;
    this.printsKey = key;
    const R = this.tier.radius;
    let list = [];
    for (const p of P) {
      const d = Math.hypot(p.x - cam[0], p.z - cam[2]);
      if (d < R) list.push([d, p]);
    }
    const max = Math.min(this.printMax, this.tier.prints);
    if (list.length > max) {
      list.sort((a, b) => a[0] - b[0]);
      list.length = max;
    }
    const A = this.pAttr;
    let n = 0;
    for (const [, p] of list) {
      // (on the drawn ground: its ramp and slope, once; a print in snow on the packed snow where it was made: sim/groundMarks.js stampMark)
      if (p.gv !== w.geomVersion) {
        p.g = p.kind === 'snow' ? [p.y, 0, 0] : this.groundAt(w, p.x, p.z, p.y);
        p.gv = w.geomVersion;
      }
      const ks = shadeOf(p.kind);
      A.iPos.setXYZ(n, p.x, p.g[0], p.z);
      A.iRot.setXYZW(n, Math.cos(p.yaw), Math.sin(p.yaw), p.side, p.shape);
      A.iSize.setXYZW(n, p.L, p.W, p.d, p.scuff ?? 0);
      A.iGait.setXYZW(n, p.heel ?? 1, p.toe ?? 1, p.crush ?? 0, p.wet ?? 0);
      A.iKind.setXYZW(n, ks[0], ks[1], ks[2], ks[3]);
      A.iSlope.setXYZ(n, p.g[1], p.g[2], p.sdir ?? 1);
      A.iTread.setXY(n, p.tread ?? (p.shape === 1 ? 1 : p.shape === 0 ? 0 : 4), p.groove ?? (p.shape === 0 || p.shape === 1 ? 1 : 0));
      n++;
    }
    for (const a of Object.values(A)) a.needsUpdate = true;
    this.prints.geometry.instanceCount = n;
    this.stats.prints = n;
  }

  update(cam = null) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    const w = this.world;
    if (cam) this.cam = cam;
    const L = Math.max(0.03, Math.min(1, this.light ?? 1));
    this.spray.material.color.setScalar(L);
    const U = this.baseTile.uniforms;
    U.uCam.value.fromArray(this.cam);
    this.printU.uCam.value.fromArray(this.cam);
    U.uSunK.value = this.printU.uSunK.value = this.sunK;
    U.uFar.value = this.printU.uFar.value = this.tier.radius;
    U.uShadow.value = this.printU.uShadow.value = this.tier.shadow;
    U.uMicro.value = this.tier.micro;
    const M = w?.groundMarks;
    if (!M?.tiles) {
      if (this.tiles.size) this.clearTiles();
      this.prints.geometry.instanceCount = 0;
      this.wake.count = 0;
      this.spray.geometry.setDrawRange(0, 0);
      return;
    }
    this.updateTiles(w, M);
    this.updatePrints(w, M);
    // spray
    const sp = M.spray;
    const n = Math.min(MAX_SPRAY, sp.length);
    for (let k = 0; k < n; k++) {
      const s = sp[k];
      this.sprayPos[k * 3] = s.p[0];
      this.sprayPos[k * 3 + 1] = s.p[1];
      this.sprayPos[k * 3 + 2] = s.p[2];
      this.sprayCol[k * 3] = s.color[0];
      this.sprayCol[k * 3 + 1] = s.color[1];
      this.sprayCol[k * 3 + 2] = s.color[2];
    }
    const g = this.spray.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    g.setDrawRange(0, n);
    // the wake
    const wk = M.wake;
    const m = Math.min(MAX_WAKE, wk.length);
    for (let k = 0; k < m; k++) {
      const p = wk[k];
      const d = 2 * p.r;
      this.m.makeScale(d, 1, d);
      this.m.setPosition(p.x, p.y, p.z);
      this.wake.setMatrixAt(k, this.m);
      this.wakeAlpha.array[k] = p.k * Math.max(0, 1 - p.age / p.life) * 0.8;
    }
    this.wake.count = m;
    this.wake.instanceMatrix.needsUpdate = true;
    this.wakeAlpha.needsUpdate = true;
    if (t0) this.stats.ms = this.stats.ms * 0.9 + (performance.now() - t0) * 0.1;
  }
}
