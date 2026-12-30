import * as THREE from 'three';
import { MAT_GLOBAL } from './materials.js';
import { barkOf, barkWeather, TREE_DETAIL_TIERS, TREE_DETAIL_SWITCH } from '../sim/treeDetail.js';
import CLOSE from '../files/rules/treeClose.json' with { type: 'json' };
import { SCAN_BASE, scanManifest } from './pbrScans.js';

/**
 * The bark close up, in the trees' own material (render/trees.js barkMaterial; PLAN3 FJ): the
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
 * Close up (AAA-12; numbers: src/files/rules/treeClose.json pom) the relief is marched: within the tier's
 * `reach` m the eye's ray goes into the look's own height field (tdRelief: an oak's deep vertical furrows
 * broken across into blocks, a beech's near-flat skin, a birch's smooth bands with sunken lenticels and the
 * peeled strips, a pine's plates between deep seams, a spruce's small scales, a plane's flakes, a maple's
 * interlacing ridges, a palm's fibres) in the tier's `steps`, refined between the last two, as the terrain's
 * parallax occlusion does (render/pbr.js pbrPom); the look's pattern is read where the ray meets the bark,
 * the bottom of a furrow darkened (`cavity`) and its walls bumped into the normal. Each look's depth (m) is
 * uBarkLook.w; the reach and the steps uBarkPom (barkPom(tier)). Past the reach: as before, nothing marched.
 * Each look has its own scanned CC0 bark (treeClose.json scans: an oak's fissured bark, a beech's smooth grey,
 * a birch's pale bark, a plane's flakes, a maple's ridges, a pine's plates, a spruce's scales (its own since
 * WP-TREES3, the fir's and juniper's too): assets/textures/<layer>/, its source
 * in the manifest and assets/CREDITS.md): within scans.reach m its albedo, normal and height take over the
 * look (by its mix), projected round the trunk (the two level projections, at the set's real size), and its
 * height is what the parallax marches (barkScan(look): the layer and its uniforms; loaded once in a browser).
 *
 * Each tree's own moss (WP-TREES3; sim/mossLife.js t.moss): vTreeMoss (cover, water, its side x, z: render/trees.js
 * barkMaterial, a batch's aMoss or a tree's uTreeMoss) over the world's uBarkMoss and the north; a tree with none
 * (x 0) takes the world's, as before.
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
  // (the parallax's reach m and its steps, AAA-12: barkPom; the moss's cover and water over the days, sim/mossLife.js)
  uBarkPom: { value: new THREE.Vector4(0, 0, 0, 0) },
  uBarkMoss: { value: new THREE.Vector2(1, 0.5) },
};
/** The bark's parallax occlusion on a tier (AAA-12): { reach m, steps } (0: none). */
export function barkPom(name) {
  const P = CLOSE.pom;
  const on = TREE_DETAIL_SWITCH.on;
  const S = CLOSE.scans.reach;
  return { reach: on ? (P.reach[name] ?? P.reach.medium) : 0, steps: on ? (P.steps[name] ?? P.steps.medium) : 0, scan: on ? (S[name] ?? S.medium) : 0 };
}
/**
 * A look's scanned bark (AAA-12): { layer, mix, uniforms: { uBarkScanA, uBarkScanN, uBarkScan (on, 1/tile m, mix, 0) } };
 * the textures load once in a browser (uBarkScan.x 1 when they are in), else the look stays procedural.
 */
const SCANS = new Map();
export function barkScan(look) {
  if (SCANS.has(look)) return SCANS.get(look);
  const layer = CLOSE.scans.layer[look] ?? null;
  const U = { uBarkScanA: { value: null }, uBarkScanN: { value: null }, uBarkScan: { value: new THREE.Vector4(0, 1, layer ? (CLOSE.scans.mix[look] ?? 0.8) : 0, 0) } };
  const S = { layer, mix: U.uBarkScan.value.z, uniforms: U };
  SCANS.set(look, S);
  if (layer && SCAN_BASE && typeof document !== 'undefined' && TREE_DETAIL_SWITCH.on) {
    const load = (file, srgb) =>
      new THREE.TextureLoader().loadAsync(SCAN_BASE + layer + '/' + file).then((t) => {
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 8;
        return t;
      });
    Promise.all([scanManifest(), load('albedo.jpg', true), load('nh.jpg', false)])
      .then(([M, A, N]) => {
        U.uBarkScanA.value = A;
        U.uBarkScanN.value = N;
        const tile = CLOSE.scans.tile[look] ?? M?.[layer]?.tile ?? 1;
        U.uBarkScan.value.set(1, 1 / tile, U.uBarkScan.value.z, 0);
      })
      .catch(() => {});
  }
  return S;
}
/** A kind's bark relief (AAA-12): its look's name and depth (m) of its marched height field. */
export function barkRelief(kind) {
  const L = barkOf(kind);
  return { look: L.name, depth: CLOSE.pom.depth[L.name] ?? 0 };
}
/** The moss's state for the material (sim/mossLife.js: cover 0..max, water 0..1). */
export function setBarkMoss(M) {
  if (M) BARK_U.uBarkMoss.value.set(M.cover ?? 1, M.water ?? 0.5);
}
{
  const P0 = barkPom('medium');
  BARK_U.uBarkPom.value.set(P0.reach, P0.steps, P0.scan, 0);
}

export function setBarkTier(name) {
  const T = TREE_DETAIL_TIERS[name] ?? TREE_DETAIL_TIERS.medium;
  BARK_U.uBarkLod.value.x = TREE_DETAIL_SWITCH.on ? T.bark : 0;
  const P = barkPom(TREE_DETAIL_TIERS[name] ? name : 'medium');
  BARK_U.uBarkPom.value.set(P.reach, P.steps, P.scan, 0);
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
  // (w: the look's relief depth m, marched close up: AAA-12; a cherry's own surface keeps the ridged look's)
  if (!u) LOOK_U.set(key, (u = { value: new THREE.Vector4(id, species === 'bamboo' ? 0 : L.moss, species === 'bamboo' ? 0 : L.lichen, species === 'bamboo' ? 0 : (CLOSE.pom.depth[OWN_FAMILY.has(species) ? 'ridged' : L.name] ?? 0)) }));
  // (its scan: a cherry's and bamboo's own surface none)
  const scan = barkScan(OWN_FAMILY.has(species) ? 'none' : L.name).uniforms;
  return { ...BARK_U, uMatWx: MAT_GLOBAL.uMatWx, uBarkLook: u, ...scan };
}

export const BARK_LOOK_HEAD = /* glsl */ `
uniform vec2 uBarkLod;
uniform vec4 uBarkEnv;
uniform vec2 uBarkWind;
uniform vec4 uBarkLook;
uniform vec4 uMatWx;
uniform vec4 uBarkPom;
uniform vec2 uBarkMoss;
varying vec4 vTreeMoss;
uniform sampler2D uBarkScanA;
uniform sampler2D uBarkScanN;
uniform vec4 uBarkScan;
// the scanned bark round a trunk (AAA-12): its two level projections (x: zy, z: xy) weighted by the level normal nh;
// gx, gy: the point's screen derivatives (taken outside any loop)
vec4 tdScan(sampler2D T, vec3 P, vec3 nh, vec3 gx, vec3 gy) {
  float k = uBarkScan.y;
  vec2 wv = pow(abs(nh.xz), vec2(4.0));
  wv /= max(wv.x + wv.y, 1e-4);
  vec4 c = vec4(0.0);
  if (wv.x > 0.02) c += textureGrad(T, vec2(P.z * sign(nh.x), P.y) * k, vec2(gx.z, gx.y) * k, vec2(gy.z, gy.y) * k) * wv.x;
  if (wv.y > 0.02) c += textureGrad(T, vec2(-P.x * sign(nh.z), P.y) * k, vec2(gx.x, gx.y) * k, vec2(gy.x, gy.y) * k) * wv.y;
  return c;
}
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
// a thin line along the iso-contour 0.5 of a noise (a seam between plates): 1 on it, 0 away
float tdSeam(float v, float w) { return 1.0 - smoothstep(0.0, w, abs(v - 0.5)); }
// the look's own relief (AAA-12), 0 the bottom of a furrow .. 1 the bark's outer face; vTreeUp: up the tree (m)
float tdRelief(vec3 P, float id, float up) {
  if (id < 0.5) {
    // an oak's: deep vertical furrows between broad ridges, the ridges broken across into blocks
    float f = tdN3(P * vec3(11.0, 1.1, 11.0)) * 0.7 + tdN3(P * vec3(26.0, 2.6, 26.0)) * 0.3;
    float ridge = smoothstep(0.3, 0.62, f);
    float brk = tdSeam(tdN3(P * vec3(3.5, 7.0, 3.5) + 4.0), 0.05);
    return ridge * (1.0 - 0.6 * brk) * (0.85 + 0.15 * tdN3(P * 60.0));
  } else if (id < 1.5) {
    // a beech's: near flat, its fine wrinkles across
    return 0.8 + 0.2 * smoothstep(0.74, 0.6, tdN3(P * vec3(7.0, 90.0, 7.0)));
  } else if (id < 2.5) {
    // a birch's: smooth bands, sunken lenticels across them, the peeled strips lower; its foot furrowed
    float l1 = tdN3(P * vec3(9.0, 120.0, 9.0)), l2 = tdN3(P * vec3(5.0, 40.0, 5.0) + 3.1);
    float lent = smoothstep(0.64, 0.72, l1) * smoothstep(0.38, 0.6, l2);
    float under = smoothstep(0.56, 0.6, tdN3(P * vec3(3.0, 16.0, 3.0) + 5.0));
    float band = 1.0 - 0.9 * lent - 0.35 * under;
    float foot = smoothstep(1.5, 0.25, up);
    float fur = smoothstep(0.3, 0.6, tdN3(P * vec3(14.0, 1.6, 14.0)));
    return mix(band, fur, foot);
  } else if (id < 3.5) {
    // a pine's: plates between deep seams, each plate its own height
    vec3 c = P * vec3(5.5, 2.2, 5.5);
    float s = max(tdSeam(tdN3(c), 0.045), tdSeam(tdN3(c * 1.7 + 9.0), 0.05));
    return (1.0 - s) * (0.7 + 0.3 * tdN3(c * 0.9 + 2.0));
  } else if (id < 4.5) {
    // a spruce's: small scales
    vec3 c = P * vec3(24.0, 17.0, 24.0);
    return smoothstep(0.15, 0.7, tdN3(c)) * (1.0 - 0.8 * tdSeam(tdN3(c * 0.6 + 3.0), 0.06));
  } else if (id < 5.5) {
    // a plane's: the flakes' edges, the fresh bark under them lower
    vec3 c = P * vec3(5.0, 2.6, 5.0);
    float cell = tdN3(c) * 0.62 + tdN3(c * 2.3 + 4.0) * 0.38;
    return 0.4 + 0.3 * smoothstep(0.42, 0.435, cell) + 0.3 * smoothstep(0.565, 0.58, cell);
  } else if (id < 6.5) {
    // a maple's, an apple's: shallow interlacing ridges
    float f = tdN3(P * vec3(9.0, 2.5, 9.0)) * 0.6 + tdN3(P * vec3(18.0, 4.0, 18.0)) * 0.4;
    return smoothstep(0.0, 0.16, abs(f - 0.5)) * 0.9 + 0.1;
  }
  // a palm's fibres
  return 0.5 + 0.5 * tdN3(P * vec3(40.0, 3.0, 40.0));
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
    // parallax occlusion close up (AAA-12): the eye's ray marched into the look's relief, the pattern read where it meets it
    vec3 gX = dFdx(vPbrP), gY = dFdy(vPbrP);
    bool scanOn = uBarkScan.x > 0.5 && uBarkPom.z > 0.0;
    float scanK = scanOn ? clamp((uBarkPom.z - bD) / (uBarkPom.z * ${CLOSE.pom.fadeShare.toFixed(3)}), 0.0, 1.0) * (1.0 - tCh) * uBarkScan.z : 0.0;
    float pomK = uBarkPom.x > 0.0 && uBarkPom.y > 0.5 ? clamp((uBarkPom.x - bD) / (uBarkPom.x * ${CLOSE.pom.fadeShare.toFixed(3)}), 0.0, 1.0) * (1.0 - tCh) : 0.0;
    float relD = uBarkLook.w * pomK;
    float relH = 1.0;
    if (relD > 1e-4) {
      vec3 V = normalize(cameraPosition - P);
      float vn = max(dot(V, pbrNw), 0.2);
      vec3 dir = -(V - pbrNw * dot(V, pbrNw)) / vn * relD;
      int n = int(uBarkPom.y + 0.5);
      float stepD = 1.0 / float(n);
      float d = 0.0, prevD = 0.0, prevGap = 0.0;
      for (int i = 0; i <= n; i++) {
        float gap = (1.0 - (scanOn ? tdScan(uBarkScanN, P + dir * d, nh, gX, gY).b : tdRelief(P + dir * d, id, vTreeUp))) - d;
        if (gap <= 0.0) {
          d = i == 0 ? 0.0 : mix(prevD, d, prevGap / max(prevGap - gap, 1e-5));
          break;
        }
        prevD = d; prevGap = gap;
        d = min(1.0, d + stepD);
      }
      P += dir * d;
      relH = scanOn ? tdScan(uBarkScanN, P, nh, gX, gY).b : tdRelief(P, id, vTreeUp);
    }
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
    // the scanned bark over the look close up (AAA-12): its albedo, its height, its normal round the trunk
    vec3 scanN = pbrNw;
    if (scanK > 0.0) {
      vec3 sa = tdScan(uBarkScanA, P, nh, gX, gY).rgb;
      vec4 sn = tdScan(uBarkScanN, P, nh, gX, gY);
      alb = mix(alb, sa, scanK);
      hgt = mix(hgt, sn.b, scanK);
      vec2 t = sn.rg * 2.0 - 1.0;
      vec2 wv = pow(abs(nh.xz), vec2(4.0));
      wv /= max(wv.x + wv.y, 1e-4);
      // (each projection's tangent: x's along z and up, z's along -x and up)
      scanN = normalize(pbrNw + vec3(0.0, t.y, t.x * sign(nh.x)) * wv.x + vec3(-t.x * sign(nh.z), t.y, 0.0) * wv.y);
      flatK = mix(flatK, 0.0, scanK);
    }
    // moss: the north and shaded side, the boughs' tops; thicker low down, by the damp
    // (the tree's own: its cover and water, the side it faces most, WP-TREES3; none, x 0: the world's and the north)
    bool ownMoss = vTreeMoss.x > 0.0;
    vec2 mossCW = ownMoss ? vTreeMoss.xy : uBarkMoss;
    float shade = clamp(dot(nh.xz, ownMoss ? vTreeMoss.zw : uBarkEnv.xy), 0.0, 1.0);
    float topk = smoothstep(0.35, 0.8, pbrNw.y);
    float low = 1.0 - smoothstep(0.4, 5.0, vTreeUp);
    float mn = tdN3(P * vec3(6.0, 4.0, 6.0)) * 0.6 + tdN3(P * vec3(21.0, 16.0, 21.0)) * 0.4;
    float mossAmt = clamp(uBarkLook.y * mossCW.x * (0.35 + 0.65 * uBarkEnv.z) * (shade * (0.3 + 0.7 * low) + topk * 0.55), 0.0, 1.0);
    float mth = 1.0 - 0.8 * mossAmt;
    float fuzz = tdN3(P * 70.0);
    float tuft = tdN3(P * vec3(160.0, 110.0, 160.0));
    // (its edge ragged by the fine tufts: a mat, not a blot)
    float moss = smoothstep(mth, mth + 0.05, mn + (0.5 - hgt) * 0.22 + (tuft - 0.5) * 0.09) * step(0.02, mossAmt);
    vec3 mossC = mix(vec3(0.07, 0.12, 0.022), vec3(0.2, 0.29, 0.06), fuzz * 0.6 + tuft * 0.4) * (0.8 + 0.4 * uBarkEnv.z);
    // (dried over dry days: browner, greyer, paler; sim/mossLife.js water)
    mossC = mix(vec3(0.2, 0.18, 0.1) * (0.8 + 0.4 * fuzz), mossC, smoothstep(0.05, 0.45, mossCW.y));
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
    vec3 nn = normalize(mix(mix(pbr.n, pbrNw, flatK), scanN, scanK));
    if (bD < 14.0) nn = tdBump(nn, vPbrP, bh * 1.6);
    if (relD > 1e-4) {
      // (the relief's walls into the normal, the bottom of a furrow darker: its own shadow and less sky)
      nn = tdBump(nn, vPbrP, relH * relD);
      alb *= mix(1.0, ${(1 - CLOSE.pom.cavity).toFixed(3)} + ${CLOSE.pom.cavity.toFixed(3)} * relH, pomK * (1.0 - moss * 0.7));
      hgt = mix(hgt, relH, pomK * 0.6);
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, alb, bk);
    pbr.r = mix(pbr.r, rough, bk);
    pbr.h = mix(pbr.h, hgt, bk);
    pbr.n = normalize(mix(pbr.n, nn, bk));
  }
}
`;
