import * as THREE from 'three';
import { MAT_GLOBAL } from './materials.js';
import { barkOf, barkWeather, TREE_DETAIL_TIERS, TREE_DETAIL_SWITCH } from '../sim/treeDetail.js';

/**
 * The bark close up, in the trees' own material (render/trees.js barkMaterial; TODO 33, PLAN3 FJ): the
 * mid rung of a tree's ladder (sim/treeDetail.js). Past `bark` m (render/quality.js
 * TIER_SECTIONS.treeDetail) the chunk is skipped whole: the bark as it always was, at its old cost.
 * Within it, fading in over the outer third (no step to see), each kind gets its own bark over the
 * family's texture (BARK_LOOKS, the look's id in uBarkLook.x):
 *
 *   0 furrowed  an oak's: the furrows deeper and darker, the ridges' tops greyer
 *   1 smooth    a beech's: a silver-grey skin, fine wrinkles across it, dark eyes where boughs were
 *   2 peeling   a birch's: white paper, dark lenticels across it, strips curling off over a tan
 *               underlayer, black scars; the foot dark and rough
 *   3 plated    a pine's: dark seams between the plates, orange and flaky higher up the stem
 *   4 scaly     a spruce's: small grey-brown scales
 *   5 flaking   a plane's: patches of olive, cream and tan where the bark has come off
 *   6 ridged    a maple's, an apple's: shallow interlacing ridges
 *   7 fibrous   a palm's (the family's own)
 *
 * and over any of them: moss on the north and shaded side (-z: sim/clock.js) and on the boughs' tops,
 * thicker low down, greener the damper the air; an algae film round it; lichen crusts, grey-green,
 * yellow on the lit side; and the rain (render/materials.js MAT_GLOBAL uMatWx.x, the scene's wetness,
 * the same every made surface takes): dark and shining, more on the side the wind drives it onto and
 * on what faces up, in streaks down the stem. The relief is the texture's normal, flattened where the
 * look is smooth, and the look's own height bumped in (lenticels, peeling edges, the moss raised).
 * Real displacement is the round trunk's own (16 sides close by) and the roots (render/treeDetail.js).
 *
 *   BARK_LOOK_HEAD      the fragment shader's uniforms and functions
 *   BARK_LOOK_GLSL      the chunk (after the library's surface, before the char): reads and writes
 *                       diffuseColor, pbr (n, r, h); reads pbrNw, vPbrP, vTreeUp, tCh
 *   barkLookUniforms(kind)  the material's uniforms (the shared ones and its look's)
 *   barkPbr(species, kind)  the library layer and options for the kind's bark (null: the family's)
 *   barkKey(species, kind)  which trees can share a bark material (render/trees.js batches by it)
 *   setBarkTier(name), setBarkWeather(W)   render/view.js: the tier's reach, the day's north, wind and damp
 */

/** Shared by every bark material: x the mid rung's reach (m; 0 off); the weather's north (xy), damp (z), frost (w); the rain's side. */
export const BARK_U = {
  uBarkLod: { value: new THREE.Vector2(TREE_DETAIL_SWITCH.on ? TREE_DETAIL_TIERS.medium.bark : 0, 0) },
  uBarkEnv: { value: new THREE.Vector4(0, -1, 0.5, 0) },
  uBarkWind: { value: new THREE.Vector2(0, 0) },
};

export function setBarkTier(name) {
  const T = TREE_DETAIL_TIERS[name] ?? TREE_DETAIL_TIERS.medium;
  BARK_U.uBarkLod.value.x = TREE_DETAIL_SWITCH.on ? T.bark : 0;
  return T;
}
export function setBarkWeather(W) {
  const B = barkWeather(W ?? {});
  BARK_U.uBarkEnv.value.set(B.north[0], B.north[1], B.damp, B.frost);
  BARK_U.uBarkWind.value.set(B.wind[0], B.wind[1]);
  return B;
}

// (the looks that keep the family's texture as it is: an oak's furrows, a palm's fibre)
const FAMILY_PBR = new Set(['furrowed', 'fibrous']);
const OWN_FAMILY = new Set(['sakura', 'bamboo']);
export function barkPbr(species, kind) {
  if (OWN_FAMILY.has(species) || !TREE_DETAIL_SWITCH.on) return null;
  const L = barkOf(kind ?? species);
  return FAMILY_PBR.has(L.name) ? null : L.pbr;
}
export function barkKey(species, kind) {
  if (OWN_FAMILY.has(species) || !TREE_DETAIL_SWITCH.on) return 'own';
  const L = barkOf(kind ?? species);
  return FAMILY_PBR.has(L.name) ? 'own' : L.name;
}
const LOOK_U = new Map();
export function barkLookUniforms(species, kind) {
  const L = barkOf(kind ?? species);
  // (a cherry's and bamboo's own surface: no look over it, only the moss, the lichen and the wet; bamboo not even those)
  const id = OWN_FAMILY.has(species) ? 7 : L.id;
  const key = species === 'bamboo' ? 'bamboo' : `${id}|${L.name}`;
  let u = LOOK_U.get(key);
  if (!u) LOOK_U.set(key, (u = { value: new THREE.Vector4(id, species === 'bamboo' ? 0 : L.moss, species === 'bamboo' ? 0 : L.lichen, 0) }));
  return { ...BARK_U, uMatWx: MAT_GLOBAL.uMatWx, uBarkLook: u };
}

export const BARK_LOOK_HEAD = /* glsl */ `
uniform vec2 uBarkLod;
uniform vec4 uBarkEnv;
uniform vec2 uBarkWind;
uniform vec4 uBarkLook;
uniform vec4 uMatWx;
float tdH3(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
// value noise in space (0..1): on a trunk's surface it has no seam, and its scale is the world's
float tdN3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(tdH3(i), tdH3(i + vec3(1.0, 0.0, 0.0)), f.x), mix(tdH3(i + vec3(0.0, 1.0, 0.0)), tdH3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(tdH3(i + vec3(0.0, 0.0, 1.0)), tdH3(i + vec3(1.0, 0.0, 1.0)), f.x), mix(tdH3(i + vec3(0.0, 1.0, 1.0)), tdH3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}
// a height (m) bumped into a normal, from its screen derivatives
vec3 tdBump(vec3 n, vec3 P, float hgt) {
  vec3 dpx = dFdx(P), dpy = dFdy(P);
  float hx = dFdx(hgt), hy = dFdy(hgt);
  vec3 r1 = cross(dpy, n), r2 = cross(n, dpx);
  float det = dot(dpx, r1);
  vec3 g = sign(det) * (hx * r1 + hy * r2);
  return normalize(abs(det) * n - g);
}
`;

export const BARK_LOOK_GLSL = /* glsl */ `
{
  float bD = distance(cameraPosition, vPbrP);
  float bk = uBarkLod.x > 0.0 ? clamp((uBarkLod.x - bD) / (uBarkLod.x * 0.34), 0.0, 1.0) * (1.0 - tCh) : 0.0;
  if (bk > 0.0) {
    float id = uBarkLook.x;
    vec3 P = vPbrP;
    vec3 nh = normalize(vec3(pbrNw.x, 0.0, pbrNw.z) + vec3(1e-4, 0.0, 0.0));
    vec3 alb = diffuseColor.rgb;
    float rough = pbr.r;
    float hgt = pbr.h;
    float flatK = 0.0; // (how far the texture's relief is smoothed away)
    float bh = 0.0; // (the look's own height, m)
    if (id < 0.5) {
      float fur = smoothstep(0.5, 0.15, pbr.h);
      alb *= 1.0 - 0.5 * fur;
      alb = mix(alb, alb * vec3(1.12, 1.1, 1.04), smoothstep(0.6, 0.9, pbr.h) * 0.6);
    } else if (id < 1.5) {
      float big = tdN3(P * vec3(1.3, 0.6, 1.3));
      float wr = tdN3(P * vec3(7.0, 90.0, 7.0));
      float streak = tdN3(P * vec3(30.0, 2.5, 30.0));
      vec3 skin = mix(vec3(0.36, 0.35, 0.31), vec3(0.5, 0.49, 0.43), big) * (0.9 + 0.2 * streak);
      float wrk = smoothstep(0.6, 0.74, wr);
      skin *= 1.0 - 0.2 * wrk;
      float eye = smoothstep(0.8, 0.87, tdN3(P * vec3(3.0, 5.0, 3.0) + 7.3));
      skin = mix(skin, vec3(0.1, 0.095, 0.085), eye * 0.85);
      alb = mix(skin, skin * (0.8 + 0.4 * pbr.h), 0.15);
      flatK = 0.85;
      bh = -0.0015 * wrk - 0.004 * eye;
      hgt = 0.55 - 0.1 * wrk - 0.3 * eye;
      rough = 0.7;
    } else if (id < 2.5) {
      float foot = smoothstep(1.5, 0.25, vTreeUp + 0.7 * tdN3(P * vec3(4.0, 1.5, 4.0)));
      float big = tdN3(P * vec3(2.0, 1.0, 2.0));
      vec3 paper = mix(vec3(0.66, 0.65, 0.6), vec3(0.86, 0.85, 0.8), big);
      float l1 = tdN3(P * vec3(9.0, 120.0, 9.0));
      float l2 = tdN3(P * vec3(5.0, 40.0, 5.0) + 3.1);
      float lent = smoothstep(0.64, 0.72, l1) * smoothstep(0.38, 0.6, l2);
      float scar = smoothstep(0.76, 0.83, tdN3(P * vec3(3.5, 4.5, 3.5) + 11.0));
      float pe = tdN3(P * vec3(3.0, 16.0, 3.0) + 5.0);
      float under = smoothstep(0.56, 0.6, pe);
      float edge = smoothstep(0.035, 0.0, abs(pe - 0.56));
      paper = mix(paper, vec3(0.62, 0.45, 0.32) * (0.8 + 0.4 * l2), under * 0.55);
      paper = mix(paper, vec3(0.92, 0.91, 0.87), edge * 0.7);
      paper = mix(paper, vec3(0.05, 0.047, 0.043), max(lent * 0.92, scar));
      vec3 dark = alb * vec3(0.3, 0.29, 0.28) * (1.0 - 0.5 * smoothstep(0.5, 0.15, pbr.h));
      alb = mix(paper, dark, foot);
      flatK = 0.92 * (1.0 - foot);
      bh = (0.0025 * edge - 0.001 * under - 0.0018 * max(lent, scar)) * (1.0 - foot);
      hgt = mix(0.55 + 0.2 * edge - 0.25 * max(lent, scar), pbr.h, foot);
      rough = mix(0.5 + 0.3 * under, pbr.r, foot);
    } else if (id < 3.5) {
      float seam = smoothstep(0.45, 0.2, pbr.h);
      alb *= 1.0 - 0.45 * seam;
      float upk = smoothstep(2.5, 6.0, vTreeUp + 1.5 * tdN3(P * vec3(1.5, 0.7, 1.5)));
      alb = mix(alb, alb * vec3(1.45, 0.98, 0.66), upk * 0.75);
      alb = mix(alb, alb * vec3(1.16, 0.92, 0.84), smoothstep(0.6, 0.85, pbr.h) * 0.45);
    } else if (id < 4.5) {
      float sc = tdN3(P * vec3(24.0, 17.0, 24.0));
      alb *= 0.82 + 0.36 * sc;
      alb = mix(alb, alb * vec3(1.06, 0.9, 0.9), 0.45);
      alb *= 1.0 - 0.4 * smoothstep(0.45, 0.2, pbr.h);
    } else if (id < 5.5) {
      vec3 c = P * vec3(5.0, 2.6, 5.0);
      float cell = tdN3(c) * 0.62 + tdN3(c * 2.3 + 4.0) * 0.38;
      float e1 = smoothstep(0.42, 0.435, cell), e2 = smoothstep(0.565, 0.58, cell);
      vec3 col = mix(mix(vec3(0.62, 0.6, 0.45), vec3(0.27, 0.29, 0.2), e1), vec3(0.42, 0.34, 0.24), e2);
      float rim = smoothstep(0.02, 0.0, abs(cell - 0.4275)) + smoothstep(0.02, 0.0, abs(cell - 0.5725));
      col *= (0.86 + 0.28 * tdN3(P * vec3(40.0, 6.0, 40.0))) * (1.0 - 0.3 * rim);
      alb = mix(col, col * (0.7 + 0.6 * pbr.h), 0.3 * e2);
      flatK = 0.9 - 0.5 * e2;
      bh = 0.0012 * e1 + 0.002 * e2;
      hgt = 0.42 + 0.12 * e1 + 0.2 * e2;
      rough = 0.62 + 0.2 * e2;
    } else if (id < 6.5) {
      alb *= 1.0 - 0.35 * smoothstep(0.5, 0.2, pbr.h);
      flatK = 0.2;
    }
    // moss: the north and shaded side, the boughs' tops; thicker low down, by the damp
    float shade = clamp(dot(nh.xz, uBarkEnv.xy), 0.0, 1.0);
    float topk = smoothstep(0.35, 0.8, pbrNw.y);
    float low = 1.0 - smoothstep(0.4, 5.0, vTreeUp);
    float mn = tdN3(P * vec3(6.0, 4.0, 6.0)) * 0.6 + tdN3(P * vec3(21.0, 16.0, 21.0)) * 0.4;
    float mossAmt = clamp(uBarkLook.y * (0.35 + 0.65 * uBarkEnv.z) * (shade * (0.3 + 0.7 * low) + topk * 0.55), 0.0, 1.0);
    float mth = 1.0 - 0.8 * mossAmt;
    float fuzz = tdN3(P * 70.0);
    float tuft = tdN3(P * vec3(160.0, 110.0, 160.0));
    // (its edge ragged by the fine tufts: a mat, not a blot)
    float moss = smoothstep(mth, mth + 0.05, mn + (0.5 - hgt) * 0.22 + (tuft - 0.5) * 0.09) * step(0.02, mossAmt);
    vec3 mossC = mix(vec3(0.07, 0.12, 0.022), vec3(0.2, 0.29, 0.06), fuzz * 0.6 + tuft * 0.4) * (0.8 + 0.4 * uBarkEnv.z);
    float algae = clamp(mossAmt * 1.4, 0.0, 1.0) * smoothstep(0.25, 0.65, mn);
    alb = mix(alb, alb * vec3(0.66, 0.95, 0.5), algae * 0.55);
    alb = mix(alb, mossC, moss * 0.94);
    bh += 0.004 * moss * (0.6 + 0.4 * fuzz);
    hgt = mix(hgt, 0.75 + 0.2 * fuzz, moss);
    rough = mix(rough, 0.98, moss);
    flatK = max(flatK, moss * 0.85);
    // lichen: crusts, grey-green, yellow on the lit side
    if (uBarkLook.z > 0.01) {
      // (colonies: where a slow field is high, a crust of small grains, each with a paler rim; never a flat blot)
      float ln = tdN3(P * 7.0 + 17.0) * 0.7 + tdN3(P * 23.0 + 3.0) * 0.3;
      float lf = tdN3(P * 90.0 + 5.0);
      float lg = tdN3(P * 260.0 + 1.0);
      float lth = 0.74 - 0.12 * uBarkLook.z;
      float col = smoothstep(lth, lth + 0.12, ln);
      float lich = col * smoothstep(0.62 - 0.3 * col, 0.72 - 0.3 * col, lf * 0.65 + lg * 0.35) * (1.0 - moss);
      float yel = smoothstep(0.66, 0.72, tdN3(P * 2.3 + 9.0)) * (1.0 - shade);
      vec3 lichC = mix(vec3(0.27, 0.29, 0.2), vec3(0.38, 0.31, 0.08), yel) * (0.7 + 0.6 * lg);
      alb = mix(alb, lichC, lich * 0.8);
      bh += 0.0006 * lich * lg;
      rough = mix(rough, 0.95, lich);
    }
    // the rain: dark and shining, on the windward side and what faces up, in streaks down the stem
    float wet = uMatWx.x * (1.0 - uBarkEnv.w);
    if (wet > 0.01) {
      float side = max(clamp(0.6 + 0.6 * dot(nh.xz, uBarkWind), 0.3, 1.0), topk);
      float st = tdN3(P * vec3(15.0, 0.8, 15.0));
      float wk = clamp(wet * side * (0.6 + 0.8 * st) + wet * 0.25 * (1.0 - hgt), 0.0, 1.0);
      alb *= 1.0 - (0.55 - 0.3 * moss) * wk;
      alb = mix(alb, alb * vec3(0.8, 1.1, 0.7), moss * wk * 0.5);
      rough = mix(rough, 0.22 + 0.4 * moss, wk * 0.9);
    }
    vec3 nn = normalize(mix(pbr.n, pbrNw, flatK));
    if (bD < 14.0) nn = tdBump(nn, P, bh * 1.6);
    diffuseColor.rgb = mix(diffuseColor.rgb, alb, bk);
    pbr.r = mix(pbr.r, rough, bk);
    pbr.h = mix(pbr.h, hgt, bk);
    pbr.n = normalize(mix(pbr.n, nn, bk));
  }
}
`;
