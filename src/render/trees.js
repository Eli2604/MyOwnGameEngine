import { LIVE } from './quality.js';
import * as THREE from 'three';
import { addCloudShadow } from './clouds.js';
import { MATERIALS } from '../sim/materials.js';
import { F_HIDDEN, F_FALLING } from '../sim/world.js';
import { lod as detail } from './lod.js';
import { GrassFur, FUR_RINGS } from './grassFur.js';
import { material } from './pbr.js';
import { canopyOf, litterAt } from './forestFloor.js';
import { SHAKE_U, SHAKE_GLSL } from './shakeFx.js';
import { SNOW_MAP } from './snow.js';
import { patchShader } from './shaderPatch.js';
import { BARK_LOOK_HEAD, BARK_LOOK_GLSL, barkLookUniforms, barkPbr, barkKey } from './barkLook.js';
import { cullDynamic } from './culling.js';
import { prevTime, withPrevTime } from './velocity.js';
import { overLeaves } from './treeOver.js';
import { ImpostorField, impostorKind, impostorKey, ageClassOf, onImpostor, impostorFade } from './impostors.js';
import CLOSE from '../files/rules/treeClose.json' with { type: 'json' };
import { mossSide } from '../sim/mossLife.js';
import { CROWNS, crownOf, twigsOf, twigIndex, nearestTwig, placeOnTwig, cardTint, grassClump, grassTier, crownTier, crownBox, crownShade } from './crowns.js';

// pushed aside by the people going through (sim/undergrowth.js w.bends: up to four springs, each
// its place, how far it pushes out, its reach): what is round it parts, away from its middle,
// less higher or lower than it; let go it swings back past its rest and settles. (And the shake
// field's, render/shakeFx.js: a rotor's wash, a jet's wake, a blast leaning them out, the ground's
// tremble shivering them: SHAKE_GLSL.)
const PUSH_HEAD = 'uniform vec4 uPush[4];\nuniform float uPushR[4];\n' + SHAKE_GLSL;
// the grass (v its vertex, gH its height share): flattened out from a source, quivering
const SHAKE_GRASS = `{
  vec2 sl = shkLean(gBase.xz);
  float sh = gH * gH * uCardH;
  mvPosition.xz += sl * sh * 1.4;
  mvPosition.y -= min(1.0, dot(sl, sl)) * sh * 0.6;
  mvPosition.xz += vec2(sin(uShkTime * 41.0 + gBase.x * 5.0), cos(uShkTime * 37.0 + gBase.z * 5.0)) * shkTrem(gBase.xz) * gH * 2.0;
}`;
// a tree: leaned out whole (more towards its top), its branches and leaves shivering
const SHAKE_TREE = (leaf) => `{
  vec2 sl = shkLean(uBase.xz);
  tp.xz += sl * 0.07 * uHt * hr * hr;
  tp.y -= 0.02 * dot(sl, sl) * uHt * hr * hr;
  float st = shkTrem(uBase.xz);
  tp += vec3(sin(uShkTime * 29.0 + tp.y * 9.0 + ph), sin(uShkTime * 37.0 + tp.x * 7.0), cos(uShkTime * 31.0 + tp.z * 8.0)) * st * ${leaf ? '(0.6 + rr) * 2.5' : '0.4 * hr'};
}`;
const PUSH_GLSL = (v, grass) => `for (int k = 0; k < 4; k++) {
  vec4 P = uPush[k];
  if (P.w == 0.0) continue;
  vec2 pd = ${v}.xz - P.xz;
  float pl = length(pd) + 1e-4;
  float pf = 1.0 - smoothstep(0.15, uPushR[k], pl);
  ${grass ? 'pf *= gH * gH;' : 'pf *= 1.0 - smoothstep(0.7, 1.4, abs(' + v + '.y - P.y));'}
  ${v}.xz += pd / pl * P.w * pf;
  ${grass ? v + '.y -= abs(P.w) * pf * 0.5 * uCardH;' : ''}
}`;

// the wind in the grass (vertex shader, in place of three.js project_vertex)
const WIND_GLSL = `#ifdef USE_INSTANCING
vec3 gBase = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#else
vec3 gBase = vec3(0.0);
#endif
// detail by distance: further off, fewer tufts (each a little wider), none past ~70 m
float gDist = distance((modelMatrix * vec4(gBase, 1.0)).xyz, cameraPosition);
float gKeep = clamp((70.0 - gDist) / 50.0, 0.0, 1.0);
float gRand = fract(sin(dot(gBase.xz, vec2(12.9898, 78.233))) * 43758.5453);
// (close by, the fur of fine blades is the grass: render/grassFur.js)
if (gDist < uFurR - 3.0 + 3.0 * gRand) {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  return;
}
if (gRand > gKeep) {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  return;
}
// (under the snow lying: render/snow.js SNOW_MAP, a few tufts through it where it is thin)
if (uSnowMapK.y > 0.5) {
  ivec2 gsc = clamp(ivec2(gBase.xz * uSnowMapK.x), ivec2(0), textureSize(uSnowMap, 0) - 1);
  if (texelFetch(uSnowMap, gsc, 0).r > 0.03 + 0.1 * gRand) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
}
vec3 gT = transformed;
gT.xz *= 1.0 + 0.6 * (1.0 - gKeep);
vec4 mvPosition = vec4(gT, 1.0);
#ifdef USE_INSTANCING
mvPosition = instanceMatrix * mvPosition;
#endif
// the wind bends the blades: more at the tips, in gusts that roll across the field
float gH = clamp(position.y / uCardH, 0.0, 1.0);
float gust = 0.65 + 0.35 * sin(dot(gBase.xz, uWindDir) * 0.45 - uTime * 1.9) + 0.18 * sin(gBase.x * 2.1 + uTime * 3.3) * sin(gBase.z * 1.7 - uTime * 2.7);
float flutter = 0.06 * sin(uTime * 6.0 + gBase.x * 9.0 + gBase.z * 7.0);
float bend = (uWindStr * gust + flutter) * gH * gH;
mvPosition.xz += uWindDir * bend * uCardH;
mvPosition.y -= 0.45 * bend * bend * uCardH;
${PUSH_GLSL('mvPosition', true)}
${SHAKE_GRASS}
vGPos = gBase + position;
vGH = gH;
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`;

// the crown's clumps in the wind (AAA-8; src/files/rules/crowns.json light.wind): each cell uClumpK.x m across on its
// own beat (uClumpK.z rad/s), by up to uClumpK.y m × the wind, more towards the top: the clumps move apart, not the
// crown as one ball. The beats are blended between the eight cells round a point (AAA-12, tdClump), so the sway is
// one smooth field in space: a leaf card (by its middle as laid out: its corners move as one) and the twig and the
// small branch it is on (by each point of their bark) move alike, and the leaves never slide off their twigs. It
// grows out from the trunk and up from the crown's foot (CLUMP_REACH), so the bole and the roots stay put
const CLUMP_REACH = { hr: [0.04, 0.2], rr: [0.03, 0.2] };
const CLUMP_HEAD = `
vec3 tdClump(vec3 p, vec3 base, float ht, float t) {
  float hrP = clamp((p.y - base.y) / ht, 0.0, 1.0);
  float rrP = clamp(length(p.xz - base.xz) / (0.5 * ht), 0.0, 1.5);
  float cw = uClumpK.y * (uWindStr + 0.1) * (0.3 + 0.7 * hrP) * smoothstep(${CLUMP_REACH.hr[0].toFixed(2)}, ${CLUMP_REACH.hr[1].toFixed(2)}, hrP) * smoothstep(${CLUMP_REACH.rr[0].toFixed(2)}, ${CLUMP_REACH.rr[1].toFixed(2)}, rrP);
  if (cw <= 0.0) return vec3(0.0);
  vec3 q = p / uClumpK.x - 0.5;
  vec3 i = floor(q), f = q - i;
  f = f * f * (3.0 - 2.0 * f);
  vec3 o = vec3(0.0);
  for (int k = 0; k < 8; k++) {
    vec3 b = vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1));
    vec3 wv = mix(1.0 - f, f, b);
    float cph = fract(sin(dot(i + b, vec3(12.9898, 78.233, 37.719))) * 43758.5453) * 6.2832;
    o += vec3(sin(t * uClumpK.z + cph), 0.35 * sin(t * uClumpK.z * 1.37 + cph * 1.7), cos(t * uClumpK.z * 0.83 + cph * 2.3)) * (wv.x * wv.y * wv.z);
  }
  return o * cw;
}
`;
const CLUMP_WIND_GLSL = (leaf) => `
#ifdef USE_INSTANCING
tp += tdClump(${leaf ? 'instanceMatrix[3].xyz' : 'tClumpP'}, uBase, uHt, uTime);
#endif
`;
/**
 * The clumps' sway (CLUMP_HEAD tdClump's twin, for the tests and tools): the offset (m) at p of a tree with its foot at
 * base and its height ht at time t, by the wind's strength windStr; K: [cell, amp, freq] (crowns.json light.wind).
 */
export function clumpSway(p, base, ht, t, windStr, K = CLUMP_K.value) {
  const sm = (a, b, x) => {
    const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return u * u * (3 - 2 * u);
  };
  const hrP = Math.min(1, Math.max(0, (p[1] - base[1]) / ht));
  const rrP = Math.min(1.5, Math.max(0, Math.hypot(p[0] - base[0], p[2] - base[2]) / (0.5 * ht)));
  const cw = K[1] * (windStr + 0.1) * (0.3 + 0.7 * hrP) * sm(CLUMP_REACH.hr[0], CLUMP_REACH.hr[1], hrP) * sm(CLUMP_REACH.rr[0], CLUMP_REACH.rr[1], rrP);
  if (cw <= 0) return [0, 0, 0];
  const q = p.map((v) => v / K[0] - 0.5);
  const i = q.map(Math.floor), f = q.map((v, k) => v - i[k]).map((v) => v * v * (3 - 2 * v));
  const fr = (x) => x - Math.floor(x);
  const o = [0, 0, 0];
  for (let k = 0; k < 8; k++) {
    const b = [k & 1, (k >> 1) & 1, (k >> 2) & 1];
    const w = b.reduce((m, bb, a) => m * (bb ? f[a] : 1 - f[a]), 1);
    // (GLSL's sin hash in doubles here: the same cells, a near-same phase)
    const cph = fr(Math.sin((i[0] + b[0]) * 12.9898 + (i[1] + b[1]) * 78.233 + (i[2] + b[2]) * 37.719) * 43758.5453) * 6.2832;
    o[0] += Math.sin(t * K[2] + cph) * w;
    o[1] += 0.35 * Math.sin(t * K[2] * 1.37 + cph * 1.7) * w;
    o[2] += Math.cos(t * K[2] * 0.83 + cph * 2.3) * w;
  }
  return o.map((v) => v * cw);
}
// trees in the wind (vertex shader, bark and leaf cards alike, so that the leaves stay on their
// twigs): the whole tree leans with the wind and sways in its gusts, more towards the top;
// the branches swing on their own, more towards their tips; the leaves flutter. Per tree:
// uBase (the foot of the trunk), uHt (its height), uLeafScale (cards scaled up far off)
export const TREE_WIND_GLSL = (leaf) => `vec4 mvPosition = vec4(transformed${leaf ? ' * uLeafScale' : ''}, 1.0);
#ifdef USE_INSTANCING
mvPosition = instanceMatrix * mvPosition;
#endif
vec3 tp = mvPosition.xyz;
vec3 tClumpP = tp;
float hr = clamp((tp.y - uBase.y) / uHt, 0.0, 1.0);
float rr = clamp(length(tp.xz - uBase.xz) / (0.5 * uHt), 0.0, 1.5);
float ph = dot(uBase.xz, vec2(0.37, 0.71));
float sway = uWindStr * (0.55 + 0.45 * sin(uTime * 0.9 + ph)) + 0.06;
vec2 dd = uWindDir * sway * 0.05 * uSwayK * uHt * hr * hr;
dd += vec2(sin(uTime * 2.1 + tp.x * 1.3 + ph), cos(uTime * 1.7 + tp.z * 1.1 + ph)) * 0.03 * uHt * rr * hr * (uWindStr + 0.08);
tp.xz += dd;
tp.y -= 0.3 * dot(dd, dd) / max(uHt * hr, 0.1);
${PUSH_GLSL('tp', false)}
${SHAKE_TREE(leaf)}
${CLUMP_WIND_GLSL(leaf)}
${leaf ? 'tp += vec3(sin(uTime * 9.0 + tp.y * 7.0 + ph), sin(uTime * 11.0 + tp.x * 5.0), cos(uTime * 8.0 + tp.z * 6.0)) * 0.012 * (0.25 + uWindStr);\n// the drops knocking the leaves down and letting them spring back (each its own beat)\ntp.y -= uRain * 0.02 * max(0.0, sin(uTime * 23.0 + ph * 13.0 + tp.x * 17.0) * sin(uTime * 7.0 + ph * 5.0));' : ''}
mvPosition = modelViewMatrix * vec4(tp, 1.0);
gl_Position = projectionMatrix * mvPosition;`;
const TREE_HEAD = 'uniform float uTime, uTimePrev, uWindStr, uHt, uLeafScale, uRain, uSwayK;\nuniform vec2 uWindDir;\nuniform vec3 uBase, uClumpK;\n' + PUSH_HEAD + CLUMP_HEAD;
// (the trees drawn together, render/trees.js TreeBatch: each instance carries its tree's foot and
// height, and its leaf cards' scale, in place of the one tree's uniforms)
const BATCH_HEAD = 'uniform float uTime, uTimePrev, uWindStr, uRain, uSwayK;\nuniform vec2 uWindDir;\nuniform vec3 uClumpK;\nattribute vec4 aTree;\nattribute float aLeafS;\n' + PUSH_HEAD + CLUMP_HEAD;
const BATCH_LOCALS = 'vec3 uBase = aTree.xyz;\nfloat uHt = aTree.w;\nfloat uLeafScale = aLeafS;\n';
// a bark segment's taper (the unit cylinder's radius at its top against its foot's). Batched, per
// instance (aLeafS carries it on the bark): down to the radius of the segment that carries on from
// its top, so a wider segment no longer ends in a step round a narrower one. The unit segment is
// 0.82 at its top (the shadow, drawn without this, and a tree drawn on its own, falling, as before):
// batched, it is scaled from that to the instance's taper
const BARK_TAPER = (batched) => (batched ? 'transformed.xz *= mix(1.0, aLeafS / 0.82, clamp(position.y, 0.0, 1.0));\n' : '');

// how far each kind leans with the wind against a tree's (TREE_WIND_GLSL uSwayK): bamboo's culms are
// a grass's, thin and springy: the whole clump bows (PLAN3 DE)
const SWAY_K = { bamboo: { value: 2.6 } };
const SWAY_ONE = { value: 1 };

/** The bark's unit segment: an open tube of `sides`, its foot at 0 (radius 1), its top at 1 (0.82; batched: the shader's taper). */
export function barkGeometry(sides) {
  return new THREE.CylinderGeometry(0.82, 1, 1, sides, 1, true).translate(0, 0.5, 0);
}

/**
 * Each segment's taper: the radius of the segment carrying on from its top (the widest of those
 * starting there and going on roughly its way) against its own; a tip 0.55. Within [0.3, 1].
 */
export function segTapers(segs, h) {
  const out = new Float32Array(segs.length);
  segs.forEach((s, k) => {
    const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], dz = s.b[2] - s.a[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const r = Math.max(s.r, 0.008);
    const near = Math.max(r, h);
    let best = 0;
    for (const c of segs) {
      if (c === s || Math.hypot(c.a[0] - s.b[0], c.a[1] - s.b[1], c.a[2] - s.b[2]) > near) continue;
      const ex = c.b[0] - c.a[0], ey = c.b[1] - c.a[1], ez = c.b[2] - c.a[2];
      if ((ex * dx + ey * dy + ez * dz) / ((Math.hypot(ex, ey, ez) || 1) * len) < 0.6) continue;
      best = Math.max(best, c.r);
    }
    out[k] = best > 0 ? Math.min(1, Math.max(0.3, best / r)) : 0.55;
  });
  return out;
}

// each kind's bark in the material library (render/pbr.js): the oak's deep furrows, the willow's
// greyer and finer, the pine's scaly plates
// (the cherry's: darker, redder, finer: render/castleCourt.js's avenue)
const BARK_PBR = { oak: ['bark', { scale: 0.8 }], willow: ['bark', { scale: 0.6, color: [0.92, 0.9, 0.84] }], pine: ['barkPine', { scale: 0.9 }], sakura: ['bark', { scale: 0.42, color: [0.6, 0.44, 0.42] }], bamboo: ['plaster', { scale: 0.5, dirt: 0.15, moss: 0.25 }] };

// the simulation on the bark (fragment, in place of the instance colour's multiply): render/trees.js
// shade writes b = 1 - 0.85 char and r - b = 1.5 glow. Charred: the char's alligatored surface over
// the bark, its ridges first; hot: embers in its cracks. Moss and damp up the foot of the trunk.
const BARK_SIM_GLSL = `
float tCh = clamp((1.0 - vColor.b) / 0.85, 0.0, 1.0);
float tGlow = clamp((vColor.r - vColor.b) / 1.5, 0.0, 1.0);
{
  float mn = pbrVN(vPbrP.xz * 5.0 + vPbrP.y * 1.7) * 0.6 + pbrVN(vPbrP.xz * 17.0 - vPbrP.y * 6.0) * 0.4;
  float foot = 1.0 - smoothstep(0.1, 1.6, vTreeUp + 0.9 * mn);
  float moss = foot * smoothstep(0.4, 0.62, mn + (0.5 - pbr.h) * 0.5) * (1.0 - tCh);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.075, 0.02) * (0.75 + 0.6 * pbr.h), moss * 0.85);
  diffuseColor.rgb *= 1.0 - 0.3 * foot * (1.0 - moss);
  pbr.r = mix(pbr.r, 0.97, moss);
}
// (the kind's own bark close up, moss on its north side, lichen, the rain: render/barkLook.js)
${BARK_LOOK_GLSL}
if (tCh > 0.02) {
  PbrS cs = pbrSample(PBR_CHAR, vPbrP, pbrNw, 0.5);
  float k = smoothstep(0.0, 0.55, tCh + (pbr.h - 0.5) * 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, cs.a, k);
  pbr.r = mix(pbr.r, cs.r, k);
  pbr.n = normalize(mix(pbr.n, cs.n, k));
  pbr.h = mix(pbr.h, cs.h, k);
}`;
// bamboo's culm (PLAN3 DE; in place of BARK_SIM_GLSL): smooth and waxy, green, older culms yellower,
// fine streaks along it; its nodes: a raised, darker ring with a pale band of wax just under it. A
// segment is three internodes, its foot on a node (models/tree.js bamboo): vSegY its height in the
// segment (0..1), vSegL its length (m). Charred and glowing as the bark does.
const BAMBOO_SIM_GLSL = `
float tCh = clamp((1.0 - vColor.b) / 0.85, 0.0, 1.0);
float tGlow = clamp((vColor.r - vColor.b) / 1.5, 0.0, 1.0);
{
  float iy = vSegY * 3.0;
  float li = vSegL / 3.0;
  float fn = fract(iy);
  // (m to the node at the internode's foot and to the one at its top)
  float dFoot = fn * li, dTop = (1.0 - fn) * li;
  float ring = 1.0 - smoothstep(0.004, 0.012, min(dFoot, dTop));
  float wax = smoothstep(0.008, 0.016, dTop) * (1.0 - smoothstep(0.016, 0.045, dTop));
  // (each culm its own age: green to olive and yellow; darker and browner low down in the clump's shade)
  float age = fract(sin(dot(floor(vBambooC.xz * 4.0), vec2(12.9898, 78.233))) * 43758.5453);
  vec3 col = mix(vec3(0.2, 0.36, 0.09), vec3(0.46, 0.47, 0.17), age * age);
  float streak = pbrVN(vec2((vPbrP.x + vPbrP.z) * 55.0, vPbrP.y * 1.5)) * 0.6 + pbrVN(vec2((vPbrP.x - vPbrP.z) * 140.0, vPbrP.y * 4.0)) * 0.4;
  col *= 0.86 + 0.28 * streak;
  col = mix(col * vec3(0.8, 0.72, 0.55), col, smoothstep(0.0, 1.4, vTreeUp));
  col = mix(col, col * 1.25 + vec3(0.06, 0.06, 0.05), wax * 0.5);
  col *= 1.0 - 0.45 * ring;
  diffuseColor.rgb = col;
  pbr.r = mix(0.38, 0.6, ring + 0.4 * (1.0 - streak));
  pbr.h = 0.5 + 0.4 * ring;
}
if (tCh > 0.02) {
  PbrS cs = pbrSample(PBR_CHAR, vPbrP, pbrNw, 0.5);
  float k = smoothstep(0.0, 0.55, tCh + (pbr.h - 0.5) * 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, cs.a, k);
  pbr.r = mix(pbr.r, cs.r, k);
  pbr.n = normalize(mix(pbr.n, cs.n, k));
  pbr.h = mix(pbr.h, cs.h, k);
}`;
const BARK_EMBER_GLSL = `#include <emissivemap_fragment>
if (tGlow > 0.0) {
  // (in the deepest cracks, between the char's dark blisters; brighter and wider as it heats)
  float crack = smoothstep(0.42 + 0.12 * tGlow, 0.12, pbr.h);
  float fl = 0.75 + 0.25 * sin(uTime * 7.0 + vPbrP.y * 9.0 + vPbrP.x * 5.0);
  totalEmissiveRadiance += vec3(1.0, 0.3, 0.05) * 3.0 * tGlow * tGlow * crack * fl;
}`;

// under the canopy a trunk's shaded side had only the sky's light (the sun's held off by the
// crowns): near black. Light bounced off the ground and through the leaves fills it, as much as
// the hemisphere's (day and night with it)
const BARK_FILL_GLSL = `#include <lights_fragment_end>
#if NUM_HEMI_LIGHTS > 0
{
  vec3 bounce = mix(hemisphereLights[0].groundColor, hemisphereLights[0].skyColor, 0.45) * vec3(0.95, 1.05, 0.85);
  #ifdef PROBE_GI_FACTOR
  bounce *= PROBE_GI_FACTOR; // (FEAT-343 probeGI: the fill as dark as the probes say under the canopy: render/probeGI.js)
  #endif
  reflectedLight.indirectDiffuse += BRDF_Lambert(diffuseColor.rgb) * bounce * 0.9;
}
#endif`;

/**
 * A tree's own moss for its bark (WP-TREES3; sim/mossLife.js t.moss): cover, water, the side it faces (x, z);
 * none yet: zeros (the material takes the world's). A batch's in aMoss (per instance), a lone tree's in uTreeMoss.
 */
export function treeMossVec(t, out = [0, 0, 0, 0]) {
  const M = t?.moss;
  if (!M) return out.fill(0);
  const sd = mossSide(M);
  out[0] = Math.max(0.01, M.cover);
  out[1] = M.water;
  out[2] = sd[0];
  out[3] = sd[1];
  return out;
}
const MOSS_VERT = (batched) => (batched ? '\nattribute vec4 aMoss;\nvarying vec4 vTreeMoss;' : '\nuniform vec4 uTreeMoss;\nvarying vec4 vTreeMoss;');

/** A tree's bark (batched: one material for every tree of its kind drawn together). */
export function barkMaterial(species, U, batched, kind = species) {
  const [name, o] = barkPbr(species, kind) ?? BARK_PBR[species] ?? BARK_PBR.oak;
  const bark = material(name, o);
  patchShader(bark, 'trees:246', function (sh) {
    // (after the library's surface, render/pbr.js, chained: render/shaderPatch.js; its position the tree's at rest)
    addCloudShadow(sh); // (the clouds' shadows: render/clouds.js)
    // (the clumps' sway on the twigs and small branches too, AAA-12: the leaves stay on them)
    Object.assign(sh.uniforms, U, { uSwayK: SWAY_K[species] ?? SWAY_ONE, uClumpK: CLUMP_K }, SNOW_MAP, barkLookUniforms(species, kind));
    if (!batched && !sh.uniforms.uTreeMoss) sh.uniforms.uTreeMoss = { value: new THREE.Vector4(0, 0, 0, 0) };
    // (bamboo: where in its segment, the segment's length, the culm's foot: its nodes and its age)
    const bam = species === 'bamboo';
    const segV = bam ? '\nvarying float vSegY, vSegL;\nvarying vec3 vBambooC;' : '';
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + (batched ? BATCH_HEAD : TREE_HEAD) + '\nvarying float vTreeUp;\n' + TREE_SNOW_HEAD + segV + MOSS_VERT(batched))
      .replace('#include <project_vertex>', () => (batched ? BATCH_LOCALS : '') + BARK_TAPER(batched) + withPrevTime(TREE_WIND_GLSL(false)) + TREE_SNOW_VERT + (batched ? '\nvTreeMoss = aMoss;' : '\nvTreeMoss = uTreeMoss;') + '\nvTreeUp = (instanceMatrix * vec4(transformed, 1.0)).y - uBase.y;' + (bam ? '\nvSegY = position.y;\nvSegL = length(instanceMatrix[1].xyz);\nvBambooC = instanceMatrix[3].xyz - uBase;' : ''));
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying float vTreeUp;\nvarying float vTreeSnow;' + segV + (bam ? '' : BARK_LOOK_HEAD))
      // (and the snow along the boughs' tops: TREE_SNOW_VERT)
      .replace('#include <color_fragment>', (bam ? BAMBOO_SIM_GLSL : BARK_SIM_GLSL) + `\nif (vTreeSnow > 0.0) {\n  float bs = vTreeSnow * smoothstep(0.25, 0.75, dot(normalize(vNormal), ${SNOW_UP}));\n  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.9, 0.94), bs * 0.92);\n}`)
      .replace('#include <emissivemap_fragment>', BARK_EMBER_GLSL)
      .replace('#include <lights_fragment_end>', BARK_FILL_GLSL);
  });
  bark.customProgramCacheKey = () => (batched ? 'bark-pbr-batch-v6' : 'bark-pbr-v6') + (species === 'bamboo' ? '-bamboo' : '');
  return bark;
}

// the crown lit as a whole (vertex, after the wind): each card's normal bent out from the middle of
// the crown, so its sunny side is bright and its far side in shade instead of every card flat and
// lit alike; both faces of a card the same
const LEAF_NORMAL_GLSL = `
{
  vec3 lc = uBase + vec3(0.0, 0.62 * uHt, 0.0);
  vec3 bent = tp - lc;
  bent.y *= 1.3;
  bent = normalize(bent + vec3(0.0, 0.08 * uHt, 0.0));
  // (never far down: the crown's underside turned to the dark ground of the sky's light went black)
  bent = normalize(vec3(bent.x, max(bent.y, -0.15), bent.z));
  vec3 cn = normalize(mat3(instanceMatrix) * objectNormal);
  cn *= dot(cn, bent) < 0.0 ? -1.0 : 1.0;
  vLeafN = normalize(normalMatrix * normalize(mix(cn, bent, uLeafBend)));
}`;
// leaves are thin: the sun through them from behind (looking towards it under the crown), and a
// little light wrapped round to their shaded side; yellower, as light through a leaf is
// (in the sun's loop, after its shadow: a leaf in another's shade lets nothing through)
const LEAF_TRANS_GLSL = `
{
  float lBack = max(0.0, dot(-geometryViewDir, directLight.direction));
  float lWrap = max(0.0, -dot(geometryNormal, directLight.direction)) * 0.3;
  reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 1.12, 0.5) * directLight.color * (lBack * lBack * lBack * lBack * 0.85 + lWrap) * uLeafTrans;
}`;
// per kind (shared by its leaf materials; tuned live: fire.view.trees.leafLook): the sun through the
// leaves, and how far their normals bend out from the crown (a pine's dense crown seen from under it
// turned to the ground's dark light: less)
// (the numbers: src/files/rules/crowns.json light.families)
const LEAF_LOOK = Object.fromEntries(Object.entries(CROWNS.light.families).map(([k, v]) => [k, { uLeafTrans: { value: v.trans }, uLeafBend: { value: v.bend } }]));
// (the clumps' sway, CLUMP_WIND_GLSL: cell, amp, freq)
const CLUMP_K = { value: [CROWNS.light.wind.cell, CROWNS.light.wind.amp, CROWNS.light.wind.freq] };
const RE_DIR = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';

// snow on the trees (PLAN3 DK): where snow lies on the ground under it (render/snow.js SNOW_MAP, its
// depth where each card or segment stands), on what faces up: the tops of the crown's clumps, the
// upper side of the boughs; a trunk, the crown's underside stay as they are. Before, the crowns took
// the share of the whole scene's ground under snow: a snowy hilltop in a summer valley (2 % of it)
// left its trees green
const TREE_SNOW_HEAD = `uniform sampler2D uSnowMap;
uniform vec2 uSnowMapK;
varying float vTreeSnow;`;
const TREE_SNOW_VERT = `
vTreeSnow = 0.0;
if (uSnowMapK.y > 0.5) {
  ivec2 tsz = textureSize(uSnowMap, 0);
  ivec2 tc = clamp(ivec2(tp.xz * uSnowMapK.x), ivec2(0), tsz - 1);
  vTreeSnow = smoothstep(0.01, 0.1, texelFetch(uSnowMap, tc, 0).r);
}`;
const SNOW_UP = 'normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)';

/** A tree's leaf cards: the season's colours, dew and frost, in the wind. card: whose picture (leafCard: a kind's own, else the family's). */
function leafMaterial(species, U, batched, card = species) {
  const leafMat = new THREE.MeshStandardMaterial({ map: leafTex(card, species), color: 0xffffff, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8 });
  patchShader(leafMat, 'trees:323', (sh) => {
    addCloudShadow(sh); // (the clouds' shadows: render/clouds.js)
    Object.assign(sh.uniforms, U, LEAF_LOOK[species] ?? LEAF_LOOK.oak, { uSwayK: SWAY_K[species] ?? SWAY_ONE, uClumpK: CLUMP_K }, SNOW_MAP);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + (batched ? BATCH_HEAD : TREE_HEAD) + '\nuniform float uLeafBend;\nvarying vec3 vLeafN;\n' + TREE_SNOW_HEAD)
      .replace('#include <project_vertex>', () => (batched ? BATCH_LOCALS : '') + withPrevTime(TREE_WIND_GLSL(true)) + LEAF_NORMAL_GLSL + TREE_SNOW_VERT);
    // (the sun's loop: the first RE_Direct after the directional light's own)
    const d = sh.fragmentShader.indexOf('getDirectionalLightInfo( directionalLight, directLight );');
    const r = sh.fragmentShader.indexOf(RE_DIR, d);
    if (d >= 0 && r >= 0) sh.fragmentShader = sh.fragmentShader.slice(0, r + RE_DIR.length) + LEAF_TRANS_GLSL + sh.fragmentShader.slice(r + RE_DIR.length);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uLeafTint;\nuniform float uLeafAmt, uLeafSnow, uDew, uFrost, uLeafTrans, uRain;\nvarying vec3 vLeafN;\nvarying float vTreeSnow;\nfloat lDrop = 0.0;\nfloat lSnow = 0.0;\nfloat lWet = 0.0;\nfloat lGlint = 0.0;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vLeafN);')
      // dew beads on the leaves (glossy, glinting), hoar frost whitens them, as on the grass
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.28, max(max(uDew * 0.6, lWet * 0.75), lDrop));\nroughnessFactor = mix(roughnessFactor, 0.9, lSnow);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.3, 0.32, 0.35) * lGlint;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // (after the leaf's own colour: the voxel's, drying and charring)
        float leafL = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
        diffuseColor.rgb = mix(diffuseColor.rgb, leafL * uLeafTint * 2.4, uLeafAmt);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.85, 0.87, 0.9) * (0.6 + leafL), uLeafSnow);
        {
          vec2 lq = floor(vMapUv * 48.0);
          float ln = fract(sin(dot(lq, vec2(12.9898, 78.233))) * 43758.5453);
          // (a bead under a couple of pixels across turns to the beads' mean: one cell lit in a
          // thousand at a distance glittered as white specks over the crowns, and shimmered as they moved)
          vec2 lfw = fwidth(vMapUv * 48.0);
          float lSharp = 1.0 - smoothstep(0.25, 0.7, max(lfw.x, lfw.y));
          // (in the rain the leaves are wet through: darker and glossy, the water a film that runs
          // off, its drops knocked off by the next; dew beads sit only on still leaves. Beads drawn
          // white and glowing in the rain stood on the crowns as fixed specks, as if stuck there)
          lWet = max(uRain, 0.6 * uDew);
          float lBead = uDew * (1.0 - uRain);
          float ldrop = mix(0.07 * lBead, step(1.0 - 0.07 * lBead, ln), lSharp);
          diffuseColor.rgb *= 1.0 - 0.25 * lWet;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.92, 0.98), ldrop * 0.4);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.93, 0.97) * (0.7 + 0.5 * leafL), uFrost * 0.55 * (0.8 + 0.2 * ln));
          lGlint = mix(0.06, step(0.94, ln), lSharp) * uFrost * 0.5;
          lDrop = ldrop * lBead + lGlint;
        }
        // snow on the clumps' upper faces where it lies under the tree (TREE_SNOW_VERT), in tufts
        if (vTreeSnow > 0.0) {
          float lt = fract(sin(dot(floor(vMapUv * 5.0), vec2(12.9898, 78.233))) * 43758.5453);
          lSnow = clamp(vTreeSnow * smoothstep(0.2, 0.8, dot(normalize(vLeafN), ${SNOW_UP})) * (0.35 + 0.65 * lt), 0.0, 0.8);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.9, 0.94) * (0.9 + 0.2 * leafL), lSnow);
        }`,
      );
  });
  leafMat.customProgramCacheKey = () => (batched ? 'leaf-season-dew-wind-batch-v5' : 'leaf-season-dew-wind-v9');
  return leafMat;
}

// dew and hoar frost on the blades (fragment shader, after the colour): when the air is at its
// dew point the blades bead with drops (a glossy, glinting wet); below freezing the water
// vapour sets on them as rime instead, white crystals thickest towards the tips
const DEW_GLSL = `#include <color_fragment>
{
  vec3 gq = floor(vGPos * vec3(140.0, 90.0, 140.0));
  float gn = fract(sin(dot(gq, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  // (beads under a couple of pixels: their mean, not specks that glitter: as on the leaves)
  vec3 gfw = fwidth(vGPos * vec3(140.0, 90.0, 140.0));
  float gSharp = 1.0 - smoothstep(0.25, 0.7, max(gfw.x, max(gfw.y, gfw.z)));
  // (in the rain wet through, darker and glossy; beads of dew only when it is not raining, and
  // none of them glowing: as on the leaves)
  float gBead = uDew * (1.0 - uRain);
  float drop = mix(0.1 * gBead, step(1.0 - 0.1 * gBead, gn), gSharp);
  diffuseColor.rgb *= 1.0 - 0.2 * uRain;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.92, 0.98), drop * 0.5);
  float rime = uFrost * (0.3 + 0.6 * vGH) * (0.75 + 0.25 * gn);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.93, 0.97), clamp(rime, 0.0, 0.85));
  gGlint = mix(0.07, step(0.93, gn), gSharp) * uFrost * 0.6;
  gDrop = drop * gBead + gGlint;
}`;

/**
 * Trees drawn as trees. A tree is simulated as voxels (wood that chars and breaks
 * off, foliage that dries and burns); those voxels are hidden and this draws:
 *
 *  - the trunk and every branch as tapered round segments with bark (oak: deep,
 *    dark vertical fissures; willow: grey criss-crossing ridges; pine: reddish
 *    plates in the upper crown, grey below);
 *  - the foliage as leaf cards, one set per leaf voxel: oak clusters of lobed
 *    leaves, willow narrow leaves on hanging strands, pine tufts of needles.
 *
 * A segment is drawn while most of its voxels are there and not falling (a branch
 * that burnt through and broke off falls as voxels); a leaf card while its voxel
 * is there. They darken as the wood or the leaves char, and leaves brown as they
 * dry (their voxel colour).
 */
const WOOD = new Set(['bark', 'oak', 'willow', 'pine', 'deadWood']);
const LEAF = new Set(['leaves', 'needles']);

function canvas(w, h, draw) {
  if (typeof document === 'undefined' || typeof document.createElement('canvas').getContext !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function rnd(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** Leaf cards: a cluster drawn on a transparent canvas (white-ish: tinted per voxel). */
function leafTexture(species) {
  return canvas(512, species === 'willow' ? 1024 : 512, (ctx, w, h) => {
    const r = rnd(species.length * 31 + 7);
    ctx.clearRect(0, 0, w, h);
    if (species === 'grass') {
      // a meadow tuft: many thin tapering blades from the ground up, of every length,
      // some bending over, a few dry and straw-coloured, some seed heads on stalks;
      // darker low down (in the shade of the others)
      for (let k = 0; k < 120; k++) {
        const x = w * (0.04 + 0.92 * r());
        const hgt = h * (0.3 + 0.67 * r() ** 0.7);
        const bend = (r() - 0.5) * (40 + hgt * 0.25);
        const wd = 0.8 + r() * 1.6;
        const dry = r() < 0.12;
        const g = 120 + r() * 110;
        const top = dry ? `rgb(${g * 1.05},${g * 0.95},${g * 0.55})` : `rgb(${g * (0.62 + r() * 0.2)},${g},${g * (0.38 + r() * 0.2)})`;
        const grad = ctx.createLinearGradient(0, h, 0, h - hgt);
        grad.addColorStop(0, 'rgb(40,52,24)');
        grad.addColorStop(0.5, top);
        grad.addColorStop(1, top);
        ctx.fillStyle = grad;
        // the blade: a thin curved sliver, wide at its foot, pointed
        const tx = x + bend;
        const ty = h - hgt;
        const mx = x + bend * 0.35;
        const my = h - hgt * 0.6;
        ctx.beginPath();
        ctx.moveTo(x - wd, h);
        ctx.quadraticCurveTo(mx - wd * 0.6, my, tx, ty);
        ctx.quadraticCurveTo(mx + wd * 0.6, my, x + wd, h);
        ctx.closePath();
        ctx.fill();
      }
      // seed heads
      for (let k = 0; k < 9; k++) {
        const x = w * (0.1 + 0.8 * r());
        const hgt = h * (0.75 + 0.22 * r());
        const bend = (r() - 0.5) * 50;
        ctx.strokeStyle = 'rgb(150,150,95)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x, h);
        ctx.quadraticCurveTo(x + bend * 0.4, h - hgt * 0.5, x + bend, h - hgt);
        ctx.stroke();
        ctx.fillStyle = 'rgb(170,160,110)';
        ctx.beginPath();
        ctx.ellipse(x + bend, h - hgt, 2.2, 9, bend * 0.01, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }
    // (the clusters below: each leaf shaded along itself, its midrib and veins paler, the ones
    // behind darker, as in a real spray; near white, tinted per voxel and season)
    const tone = (v, warm = 0) => `rgb(${Math.round(v * (0.86 + warm + r() * 0.1))},${Math.round(v)},${Math.round(v * (0.66 + r() * 0.16))})`;
    if (species === 'pine') {
      // sprays of needles: a twig, needles in pairs along it every way, longer towards its base,
      // the twig's tip a paler new shoot; sprays behind darker
      const S = w / 256;
      for (let t = 0; t < 8; t++) {
        const depth = t / 7; // (0 behind .. 1 in front; fewer sprays than the card holds: gaps between them)
        const cx = w * (0.15 + 0.7 * r());
        const cy = h * (0.15 + 0.7 * r());
        const a = r() * Math.PI * 2;
        const L = (55 + r() * 40) * S;
        const dx = Math.cos(a), dy = Math.sin(a);
        const x0 = cx - dx * L * 0.5, y0 = cy - dy * L * 0.5;
        const base = 120 + 90 * depth;
        for (let k = 0; k < 110; k++) {
          const s = r();
          const x = x0 + dx * L * s, y = y0 + dy * L * s;
          const side = r() < 0.5 ? -1 : 1;
          const na = a + side * (0.5 + 0.7 * r()) + (r() - 0.5) * 0.3;
          const l = (14 + r() * 14) * S * (1.15 - 0.4 * s);
          const tip = s > 0.88;
          const g = ctx.createLinearGradient(x, y, x + Math.cos(na) * l, y + Math.sin(na) * l);
          g.addColorStop(0, tone(base * 0.75));
          g.addColorStop(1, tip ? tone(Math.min(255, base * 1.25), 0.05) : tone(base));
          ctx.strokeStyle = g;
          ctx.lineWidth = 1.6 * S;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + Math.cos(na) * l * 0.5 + side * dy * 2 * S, y + Math.sin(na) * l * 0.5 - side * dx * 2 * S, x + Math.cos(na) * l, y + Math.sin(na) * l);
          ctx.stroke();
        }
        ctx.strokeStyle = `rgba(${90 + 40 * depth},${75 + 30 * depth},${55 + 20 * depth},0.95)`;
        ctx.lineWidth = 2.6 * S;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0 + dx * L, y0 + dy * L);
        ctx.stroke();
      }
      return;
    }
    // a leaf: its outline (lobed for the oak, a narrow lance for the willow), shaded from its
    // stalk to its tip, a midrib and veins; back ones darker
    const leaf = (x, y, len, wid, a, base, lobes) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      const outline = () => {
        ctx.beginPath();
        ctx.moveTo(0, -len / 2);
        for (let side = 1; side >= -1; side -= 2)
          for (let k = 0; k <= 16; k++) {
            const t = side > 0 ? k / 16 : 1 - k / 16;
            const yy = -len / 2 + len * t;
            const lob = lobes ? 1 + 0.45 * Math.max(0, Math.sin(t * Math.PI * lobes)) : 1;
            ctx.lineTo(side * Math.sin(Math.PI * Math.pow(t, 0.8)) * wid * lob * 0.5, yy);
          }
        ctx.closePath();
      };
      const g = ctx.createLinearGradient(0, len / 2, 0, -len / 2);
      g.addColorStop(0, tone(base * 0.78));
      g.addColorStop(0.6, tone(base));
      g.addColorStop(1, tone(Math.min(255, base * 1.12), 0.03));
      ctx.fillStyle = g;
      outline();
      ctx.fill();
      // the edge a touch darker, the midrib and veins paler
      ctx.strokeStyle = `rgba(40,50,20,0.35)`;
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.strokeStyle = `rgba(255,255,220,0.32)`;
      ctx.lineWidth = Math.max(0.8, wid * 0.06);
      ctx.beginPath();
      ctx.moveTo(0, len / 2 + len * 0.12);
      ctx.lineTo(0, -len / 2 + len * 0.06);
      ctx.stroke();
      ctx.lineWidth = 0.6;
      ctx.strokeStyle = `rgba(255,255,220,0.18)`;
      for (let k = 1; k < 6; k++) {
        const yy = len / 2 - (len * k) / 6;
        ctx.beginPath();
        ctx.moveTo(0, yy);
        ctx.lineTo(wid * 0.38, yy - len * 0.1);
        ctx.moveTo(0, yy);
        ctx.lineTo(-wid * 0.38, yy - len * 0.1);
        ctx.stroke();
      }
      ctx.restore();
    };
    if (species === 'willow') {
      // hanging strands (whips): many fine ones, each from somewhere near the card's top down a
      // length of its own (no line along the card's foot where they all end), its narrow leaves in
      // pairs hanging down and out, smaller and sparser towards its tip, a few at the tip itself;
      // those behind darker; gaps between them (the light comes through the curtain)
      const S = w / 256;
      for (let s = 0; s < 30; s++) {
        const depth = 0.15 + 0.85 * r();
        const x0 = w * (0.05 + 0.9 * r());
        const y0 = h * 0.14 * r();
        const len = (h - y0) * (0.5 + 0.48 * r());
        const sway = (r() - 0.5) * 30 * S;
        const at = (t) => [x0 + sway * 2 * t * (1 - t) + sway * 0.7 * t * t, y0 + len * t];
        ctx.strokeStyle = `rgba(${Math.round(110 + 50 * depth)},${Math.round(105 + 45 * depth)},70,${0.55 + 0.35 * depth})`;
        ctx.lineWidth = 0.7 * S;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        for (let k = 1; k <= 12; k++) ctx.lineTo(...at(k / 12));
        ctx.stroke();
        for (let y = 4 * S; y < len; y += (6 + r() * 5) * S) {
          const t = y / len;
          if (r() < t * 0.45) continue; // (sparser to the tip)
          const [xx, yy] = at(t);
          for (const side of [-1, 1]) {
            const l = (13 + r() * 8) * S * (1 - 0.45 * t);
            const a = Math.PI + side * (0.25 + r() * 0.45); // (its tip down and out: the leaf's tip is its -y)
            leaf(xx + (Math.sin(a) * l) / 2, yy - (Math.cos(a) * l) / 2, l, l * 0.2, a, 105 + 115 * depth * (0.8 + 0.2 * r()), 0);
          }
        }
        const [tx, ty] = at(1);
        for (let k = 0; k < 3; k++) leaf(tx + (r() - 0.5) * 3 * S, ty + 4 * S, (8 + r() * 4) * S, 1.8 * S, Math.PI + (r() - 0.5) * 0.8, 120 + 100 * depth, 0);
      }
      return;
    }
    if (species === 'bamboo') {
      // bamboo's sprays (PLAN3 DE): thin twigs across the card, at each tip a fan of five to nine
      // narrow lance leaves hanging down and out, long and pointed (each ~7 × its width), a pale
      // midrib; the ones behind darker; gaps between the sprays (the light comes through)
      const S = w / 256;
      for (let t = 0; t < 7; t++) {
        const depth = 0.2 + 0.8 * (t / 6);
        const x0 = w * (0.1 + 0.8 * r()), y0 = h * (0.08 + 0.35 * r());
        const ta = Math.PI * 0.5 + (r() - 0.5) * 1.2; // (the twig: down and to one side)
        const tl = (25 + r() * 30) * S;
        const x1 = x0 + Math.cos(ta) * tl, y1 = y0 + Math.sin(ta) * tl;
        ctx.strokeStyle = `rgba(${Math.round(95 + 50 * depth)},${Math.round(100 + 40 * depth)},55,0.9)`;
        ctx.lineWidth = 1.3 * S;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
        const n = 5 + Math.floor(r() * 5);
        for (let k = 0; k < n; k++) {
          // (its tip's direction: the fan spread round straight down, the outer ones more level)
          const a = Math.PI + (k / Math.max(1, n - 1) - 0.5) * (1.6 + 0.6 * r()) + (r() - 0.5) * 0.25;
          const len = (34 + r() * 26) * S;
          const along = r() * 0.25;
          const px = x0 + (x1 - x0) * (0.75 + along), py = y0 + (y1 - y0) * (0.75 + along);
          leaf(px + (Math.sin(a) * len) / 2, py - (Math.cos(a) * len) / 2, len, len * 0.15, a, 100 + 120 * depth * (0.85 + 0.15 * r()), 0);
        }
      }
      return;
    }
    if (species === 'sakura') {
      // cherry blossom: dark twigs branching across the card, along them clusters (umbels) of three to
      // five small five-petalled flowers on short stalks (each flower 3-4 cm across at the card's size,
      // a castle's 0.84 m), each petal notched at its tip, paler at its edge, the eye and its stamens
      // darker; a few young leaves breaking among them; gaps between the sprays (the branches show
      // through); near white, tinted per card (the blossom's pink)
      const S = w / 256;
      const twigPts = [];
      const twig = (x0, y0, a, L, wd, depth) => {
        const bend = (r() - 0.5) * 0.8;
        const pts = [];
        for (let k = 0; k <= 10; k++) {
          const t = k / 10, aa = a + bend * t;
          pts.push([x0 + Math.cos(aa) * L * t, y0 + Math.sin(aa) * L * t]);
        }
        ctx.strokeStyle = 'rgba(62,44,40,0.97)';
        ctx.lineCap = 'round';
        for (let k = 1; k < pts.length; k++) {
          ctx.lineWidth = Math.max(0.6, wd * (1 - (0.7 * k) / pts.length)) * S;
          ctx.beginPath();
          ctx.moveTo(...pts[k - 1]);
          ctx.lineTo(...pts[k]);
          ctx.stroke();
        }
        for (let k = 2; k < pts.length; k++) twigPts.push([...pts[k], depth]);
        return pts;
      };
      for (let t = 0; t < 4; t++) {
        const side = t % 2 ? 1 : -1;
        const x0 = side > 0 ? w * 0.02 : w * 0.98, y0 = h * (0.15 + 0.7 * r());
        const a = (side > 0 ? 0 : Math.PI) + (r() - 0.5) * 1.1;
        const main = twig(x0, y0, a, w * (0.55 + 0.3 * r()), 2.6 + r() * 1.2, t / 3);
        for (let k = 0; k < 3; k++) {
          const p = main[3 + Math.floor(r() * 6)];
          twig(p[0], p[1], a + (r() < 0.5 ? -1 : 1) * (0.5 + 0.6 * r()), w * (0.15 + 0.2 * r()), 1.3, t / 3);
        }
      }
      const flower = (cx, cy, R0, base, turn) => {
        for (let k = 0; k < 5; k++) {
          const a = turn + (k / 5) * Math.PI * 2;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(a);
          const g = ctx.createRadialGradient(0, 0, R0 * 0.1, 0, -R0 * 0.55, R0);
          g.addColorStop(0, `rgb(${base * 0.72},${base * 0.62},${base * 0.66})`);
          g.addColorStop(0.45, `rgb(${base},${base * 0.97},${base * 0.98})`);
          g.addColorStop(1, `rgb(${Math.min(255, base * 1.06)},${Math.min(255, base * 1.05)},${Math.min(255, base * 1.05)})`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.bezierCurveTo(-R0 * 0.55, -R0 * 0.25, -R0 * 0.5, -R0 * 0.95, -R0 * 0.12, -R0);
          ctx.lineTo(0, -R0 * 0.86);
          ctx.lineTo(R0 * 0.12, -R0);
          ctx.bezierCurveTo(R0 * 0.5, -R0 * 0.95, R0 * 0.55, -R0 * 0.25, 0, 0);
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = `rgb(${base * 0.55},${base * 0.42},${base * 0.45})`;
        ctx.beginPath();
        ctx.arc(cx, cy, R0 * 0.18, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(${base * 0.6},${base * 0.45},${base * 0.4},0.9)`;
        ctx.lineWidth = 0.9 * S;
        for (let k = 0; k < 9; k++) {
          const a = r() * Math.PI * 2, l = R0 * (0.3 + 0.15 * r());
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l);
          ctx.stroke();
        }
      };
      // young leaves, a few, darker (behind the flowers)
      for (let k = 0; k < 8; k++) {
        const p = twigPts[Math.floor(r() * twigPts.length)];
        leaf(p[0] + (r() - 0.5) * 10 * S, p[1] + (r() - 0.5) * 10 * S, (13 + r() * 6) * S, (5.5 + r() * 2) * S, r() * Math.PI * 2, 120 + 30 * r(), 0);
      }
      // the umbels: along the twigs, back to front, each flower on its stalk out from the spur
      const spurs = twigPts.filter(() => r() < 0.55).sort((p, q) => p[2] - q[2]);
      for (const [px, py, depth] of spurs) {
        const n = 3 + Math.floor(r() * 3);
        for (let k = 0; k < n; k++) {
          const a = r() * Math.PI * 2, l = (5 + r() * 7) * S;
          const fx = px + Math.cos(a) * l, fy = py + Math.sin(a) * l;
          ctx.strokeStyle = 'rgba(95,70,55,0.9)';
          ctx.lineWidth = 0.6 * S;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(fx, fy);
          ctx.stroke();
          flower(fx, fy, (4.2 + r() * 1.8) * S, 180 + 70 * (0.4 + 0.6 * depth) * (0.8 + 0.2 * r()), r() * 6.28);
        }
      }
      return;
    }
    // oak: lobed leaves in clusters at the twigs' ends, back to front
    const S = w / 256;
    for (let c = 0; c < 9; c++) {
      const cx = w * (0.15 + 0.7 * r()), cy = h * (0.15 + 0.7 * r());
      const depth = c / 8;
      ctx.strokeStyle = `rgba(${80 + 40 * depth},${70 + 30 * depth},${50 + 20 * depth},0.9)`;
      ctx.lineWidth = 2 * S;
      const ta = r() * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx - Math.cos(ta) * 40 * S, cy - Math.sin(ta) * 40 * S);
      ctx.lineTo(cx, cy);
      ctx.stroke();
      for (let k = 0; k < 7; k++) {
        const a = ta + Math.PI / 2 + (r() - 0.5) * 2.6;
        const len = (30 + r() * 16) * S;
        leaf(cx + Math.sin(a) * len * 0.45, cy - Math.cos(a) * len * 0.45, len, len * 0.55, a, 115 + 110 * depth * (0.75 + 0.25 * r()), 4.5);
      }
    }
  });
}

const tex = { leaf: {} };
/**
 * The scanned leaves (AAA-12; scripts/fetchLeaves.mjs: each family's card composed from a CC0 ambientCG leaf set, grey,
 * tinted per voxel as the drawn card is): the card drawn on the canvas first, its picture swapped for the scan's once
 * it is in (the same texture: every material on it takes it). A family with none (sakura's blossom, bamboo, grass) keeps
 * its drawn card.
 */
/**
 * A kind's own leaves (WP-TREES3; src/files/rules/treeClose.json leafCards: the birch's, the beech's, the maple's):
 * its card's picture is its own, composed from its own CC0 leaf set by scripts/fetchLeaves.mjs as the families' are;
 * its card's shape, sway and light stay its family's (the birch's the willow's tall card). Any other kind: its family's.
 */
export const LEAF_CARDS = CLOSE.leafCards;
export const leafCard = (t) => LEAF_CARDS[t?.kind] ?? t?.species;
export const LEAF_SCANS = new Set(['oak', 'willow', 'pine', ...Object.values(LEAF_CARDS)]);
const LEAF_SCAN_BASE = (() => {
  try {
    return new URL('../../assets/textures/leaves/', import.meta.url).href;
  } catch {
    return null;
  }
})();
function scannedLeaves(species, t) {
  if (!t || !LEAF_SCANS.has(species) || !LEAF_SCAN_BASE || typeof Image === 'undefined') return t;
  const img = new Image();
  img.onload = () => {
    t.image = img;
    t.needsUpdate = true;
  };
  img.src = LEAF_SCAN_BASE + species + '.png';
  return t;
}
// (a kind's own card is drawn as its family's until its picture is in)
const leafTex = (card, species = card) => (tex.leaf[card] ??= scannedLeaves(card, leafTexture(species)));

/**
 * A tuft of grass as real blades (not a picture on a card): thin tapering curved
 * ribbons of three segments, of different lengths, leaning every way, spread over a
 * voxel's footprint; dark at the foot, lighter towards the tip, a few dry ones.
 * Vertex colours (multiplied by the voxel's colour); y from 0 at the ground up to H.
 */
function grassTuft(H, foot, blades = 12) {
  const r = rnd(4242);
  const pos = [];
  const col = [];
  const idx = [];
  // (blades: the tier's, src/files/rules/crowns.json grass.tiers; 12 on medium) (the fine blades close by are render/grassFur.js's; these the grass further off)
  for (let b = 0; b < blades; b++) {
    const x0 = (r() - 0.5) * foot * 0.95;
    const z0 = (r() - 0.5) * foot * 0.95;
    const len = H * (0.45 + 0.55 * r());
    const a = r() * Math.PI * 2; // the way it leans
    const lean = 0.15 + 0.5 * r();
    const w0 = 0.016 + 0.018 * r();
    const face = a + Math.PI / 2 + (r() - 0.5) * 0.8; // the blade's flat side
    const dry = r() < 0.1;
    const tip = dry ? [0.95, 0.85, 0.5] : [0.55 + 0.2 * r(), 0.9 + 0.1 * r(), 0.35 + 0.15 * r()];
    const base = [0.25, 0.32, 0.16];
    const n0 = pos.length / 3;
    const segs = 2;
    for (let k = 0; k <= segs; k++) {
      const t = k / segs;
      // a curve: rises, then bends over in the leaning direction
      const out = lean * len * t * t;
      const cx = x0 + Math.cos(a) * out;
      const cz = z0 + Math.sin(a) * out;
      const cy = len * (t - 0.18 * lean * t * t);
      const hw = w0 * (1 - t * 0.92);
      const ox = Math.cos(face) * hw;
      const oz = Math.sin(face) * hw;
      pos.push(cx - ox, cy, cz - oz, cx + ox, cy, cz + oz);
      const c = base.map((v, j) => v + (tip[j] - v) * Math.min(1, t * 1.3));
      col.push(...c, ...c);
      if (k < segs) {
        const q = n0 + k * 2;
        idx.push(q, q + 1, q + 3, q, q + 3, q + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // the blades are lit as the ground under them is (they mostly face up and out)
  const n = g.getAttribute('normal');
  for (let k = 0; k < n.count; k++) {
    const v = new THREE.Vector3(n.getX(k), n.getY(k) + 1.2, n.getZ(k)).normalize();
    n.setXYZ(k, v.x, v.y, v.z);
  }
  return g;
}

export class TreeRenderer {
  constructor(scene) {
    this.windU = { ...SHAKE_U, uFurR: { value: 0 }, uPush: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, uPushR: { value: [1, 1, 1, 1] }, uRain: { value: 0 }, uTime: { value: 0 }, uWindStr: { value: 0.2 }, uWindDir: { value: new THREE.Vector2(1, 0) }, uCardH: { value: 0.4 }, uDew: { value: 0 }, uFrost: { value: 0 } };
    // (the wind's time at the last frame: the velocity target's, every wind program's; render/velocity.js)
    this.windU.uTimePrev = prevTime(this.windU.uTime);
    // the season's colours of the leaves, per species (see setSeason)
    this.leafU = {};
    // the leaf cards' translucency and how far their normals bend out from the crown (shared)
    this.leafLook = LEAF_LOOK;
    this.season = { name: 'summer', snow: 0 };
    this.group = new THREE.Group();
    // the grass close by as a fur of fine blades (render/grassFur.js)
    this.fur = new GrassFur(this.group, this.windU);
    // the far trees as octahedral impostors (render/impostors.js; their atlases from the bake, none before it), swaying
    // in the trees' wind (WP-IMPOSTORS)
    this.impostors = new ImpostorField(this.group, this.windU);
    this.impostors.load();
    scene.add(this.group);
    this.items = [];
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.v = new THREE.Vector3();
    this.s = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
  }

  /**
   * The trees and grass of a world. A world built ahead (prepare: the area you are walking up to, a few
   * ms a frame) or kept from before (the area just left, while `keep` allows: render/quality.js
   * keepPlaces) is shown as it was built, not built again in the frame of the crossing (PLAN3 FU); the
   * world left kept built, hidden. Else built here at once. made: what make(world) built (render/scenery.js
   * builds a place's trees so, a step a frame).
   */
  setWorld(world, made = null) {
    const K = this.kept?.get(world);
    if (K) this.kept.delete(world);
    if (this.world && this.world !== world && this.keep > 0 && this.items.length) this.stash();
    else {
      for (const it of this.items) for (const m of it.meshes) this.group.remove(m);
      for (const b of this.batches ?? []) b.dispose(this.group);
    }
    this.items = [];
    this.batches = [];
    this.world = world;
    this.impostors.set([]); // (the last world's far trees)
    this.impN = 0;
    let st = made?.done && made.world === world ? made : K?.done ? K : null;
    if (K && K !== st) freeMade(K);
    if (!st) {
      const g = this.make(world);
      while (!(st = g.next().value)?.done);
    }
    this.trimKept();
    this.bringBack(st);
    this.fur.setWorld(st.grass ? world : null);
    this.windU.uFurR.value = this.fur.ground ? FUR_RINGS[FUR_RINGS.length - 1].radius : 0; // (its meshes kept across worlds: whether this one has grass)
    this.fur.setSeason(GRASS_SEASON[this.season.name]);
    world.geomVersion++;
  }

  /**
   * The trees and grass of world w built off the scene, a tree or a patch of grass a step (a generator:
   * each step yields null; the last yields the built { world, items, batches, holder, grass, done }).
   */
  *make(w) {
    const st = { world: w, items: [], batches: [], holder: new THREE.Group(), grass: 0, done: false };
    const into = { windU: this.windU, leafUniforms: (sp) => this.leafUniforms(sp), group: st.holder };
    for (const t of w.trees ?? []) {
      st.items.push(this.build(w, t, st.items.length));
      yield null;
    }
    st.batches = batchTrees(into, st.items);
    const grass = [];
    // (under the crowns the floor is litter, render/forestFloor.js: the grass's tufts left out there)
    const canopy = canopyOf(w);
    for (let k = 0; k < w.solidCount; k++) {
      if (k % 200000 === 199999) yield null;
      const i = w.solids[k];
      if (MATERIALS[w.mat[i]].name !== 'grass') continue;
      if (canopy.any) {
        const [x, , z] = w.coords(i);
        if (litterAt(canopy, x + 0.5, z + 0.5) > 0.6) continue;
      }
      grass.push(i);
    }
    st.grass = grass.length;
    yield null;
    // (in chunks of 12 m, each culled when out of the view: one mesh of all of it drew every tuft every frame;
    // a place you are not in, render/scenery.js, in chunks of 48 m: fewer draws, its grass seen as a whole)
    const chunks = new Map();
    for (const i of grass) {
      const [x, , z] = w.coords(i);
      const C = this.grassCell ?? 12;
      const key = Math.floor((x * w.h) / C) + ',' + Math.floor((z * w.h) / C);
      (chunks.get(key) ?? chunks.set(key, []).get(key)).push(i);
    }
    for (const list of chunks.values()) {
      st.items.push(this.buildGrass(w, list, st.holder));
      yield null;
    }
    st.done = true;
    yield st;
  }

  /**
   * Build world w's trees ahead, off the scene (the area beside you that you are walking into: main.js
   * prepareNext), within ms this frame (at least one step); kept until setWorld(w) shows them. Whether
   * they are ready.
   */
  prepare(w, ms = 3) {
    if (!w || w === this.world || !(this.keep > 0)) return false;
    this.kept ??= new Map();
    let K = this.kept.get(w);
    if (K?.done) return true;
    if (!K) {
      K = { world: w, done: false, gen: this.make(w) };
      this.kept.set(w, K);
      this.trimKept();
    }
    const t0 = performance.now();
    do {
      const v = K.gen.next().value;
      if (v?.done) {
        Object.assign(K, v);
        K.gen = null;
        return true;
      }
    } while (performance.now() - t0 < ms);
    return false;
  }

  /** The world now drawn put aside, built (its meshes off the scene, kept by the world). */
  stash() {
    const st = { world: this.world, items: this.items, batches: this.batches ?? [], holder: new THREE.Group(), grass: this.fur.world ? 1 : 0, done: true };
    for (const it of this.items) for (const m of it.meshes) if (m.parent === this.group) st.holder.add(m);
    for (const b of st.batches) st.holder.add(b.bark, b.leaf);
    this.kept ??= new Map();
    this.kept.delete(this.world);
    this.kept.set(this.world, st);
  }

  /** A built world's trees shown (made ahead, kept, or just built). */
  bringBack(st) {
    this.items = st.items;
    this.batches = st.batches;
    for (const m of [...st.holder.children]) this.group.add(m);
    for (const it of this.items) it.w = null;
    for (const b of this.batches) b.stale = true;
  }

  /** At most `keep` worlds kept built (and one being made ahead); the oldest let go first. */
  trimKept() {
    if (!this.kept) return;
    const keep = Math.max(0, this.keep ?? 0);
    while (this.kept.size > keep + 1) {
      const [w, old] = this.kept.entries().next().value;
      freeMade(old);
      this.kept.delete(w);
    }
  }

  build(w, t, nth = this.items.length) {
    const h = w.h;
    // the tree's voxels: wood to its nearest segment, foliage as it is
    const wood = [];
    const leaves = [];
    for (let k = 0; k < w.solidCount; k++) {
      const i = w.solids[k];
      if (w.owner[i] !== t.owner) continue;
      const name = MATERIALS[w.mat[i]].name;
      if (WOOD.has(name)) wood.push(i);
      else if (LEAF.has(name)) leaves.push(i);
    }
    // (its crown past the world's top, FEAT-295: render/treeOver.js; each card set tied to a leaf voxel under it)
    let spare = -1;
    if (t.over?.length) for (const i of wood) if (spare < 0 || Math.floor(i / w.nx) % w.ny > Math.floor(spare / w.nx) % w.ny) spare = i;
    const over = overLeaves(w, t.over, leaves, spare);
    // (in a shuffled order: drawing only the first part of them far off thins the crown evenly)
    let keys = null;
    const centres = new Map();
    if (over.length) {
      const L = [...leaves.map((i) => ({ i, key: i, c: null })), ...over];
      L.sort((a, b) => hash(a.key, 0, 7) - hash(b.key, 0, 7));
      leaves.length = 0;
      keys = [];
      L.forEach((e, j) => {
        leaves.push(e.i);
        keys.push(e.key);
        if (e.c) centres.set(j, e.c);
      });
    } else leaves.sort((a, b) => hash(a, 0, 7) - hash(b, 0, 7));
    const segVox = t.segs.map(() => []);
    for (const i of wood) {
      const c = w.center(...w.coords(i));
      let best = -1;
      let bd = Infinity;
      t.segs.forEach((s, k) => {
        const d = distToSegment(c, s.a, s.b) - s.r;
        if (d < bd) {
          bd = d;
          best = k;
        }
      });
      if (best >= 0 && bd < h * 1.2) segVox[best].push(i);
    }
    t.segs.forEach((s, k) => {
      if (segVox[k].length || !wood.length) return;
      const m = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2, (s.a[2] + s.b[2]) / 2];
      let best = -1;
      let bd = Infinity;
      for (const i of wood) {
        const c = w.center(...w.coords(i));
        const d = (c[0] - m[0]) ** 2 + (c[1] - m[1]) ** 2 + (c[2] - m[2]) ** 2;
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      segVox[k].push(best);
    });
    // --- bark: one instanced, tapered unit cylinder per segment
    // (8 sides, open: its ends are inside the next segment or among the leaves; the caps and 10 sides
    // were 40 triangles a segment, 1.3 M for the great forest's bark in view and its shadow again.
    // Close by, the batch draws 16: TreeBatch.lodSides. The taper is the shader's: BARK_TAPER)
    const geo = (this.segGeo ??= barkGeometry(8));
    const taper = segTapers(t.segs, h);
    // the tree in the wind (TREE_WIND_GLSL): its foot and height; its leaf cards' scale (far off)
    let foot = t.segs[0]?.a ?? [0, 0, 0];
    let top = foot[1] + 1;
    for (const s of t.segs) {
      if (s.a[1] < foot[1]) foot = s.a;
      top = Math.max(top, s.b[1]);
    }
    const TU = { ...this.windU, uBase: { value: new THREE.Vector3(...foot) }, uHt: { value: Math.max(1, top - foot[1]) }, uLeafScale: { value: 1 }, uTreeMoss: { value: new THREE.Vector4(...treeMossVec(t)) } };
    const bark = barkMaterial(t.species, TU, false, t.kind);
    const segMesh = new THREE.InstancedMesh(geo, bark, t.segs.length);
    segMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(t.segs.length * 3).fill(1), 3);
    segMesh.castShadow = true;
    segMesh.receiveShadow = true;
    t.segs.forEach((s, k) => this.placeSeg(segMesh, k, s, h));
    segMesh.instanceMatrix.needsUpdate = true;
    // --- foliage: crossed leaf cards for every leaf voxel
    // (on a coarse grid a leaf voxel is a metre across: two or three cards of its size read as a blob.
    // There a crown keeps the voxel's own tie but is filled with small cards, as a tree's leaves are)
    const coarse = h >= 0.5;
    // (the kind's crown, src/files/rules/crowns.json: its cards a voxel, their size, where on its twigs, their colours)
    const C = crownOf(t.kind ?? t.species);
    const cards = Math.max(1, Math.round((coarse ? (t.species === 'willow' ? 5 : 7) : t.species === 'willow' ? 2 : 3) * C.density));
    const size = (coarse ? Math.min(1.1, h) : Math.max(0.35, h * (t.species === 'pine' ? 2.4 : 2.8))) * C.leafSize;
    const cardGeo = t.species === 'willow' ? new THREE.PlaneGeometry(size * 0.55, size * 1.6) : new THREE.PlaneGeometry(size, size);
    // autumn colours, winter's dead leaves, snow on the crown: the photo's light and shade, the season's hue
    const leafMat = leafMaterial(t.species, { ...this.leafUniforms(t.species), ...TU }, false, leafCard(t));
    const leafMesh = new THREE.InstancedMesh(cardGeo, leafMat, Math.max(1, leaves.length * cards));
    leafMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, leaves.length * cards) * 3), 3);
    leafMesh.castShadow = true;
    leafMesh.receiveShadow = true;
    const e = new THREE.Euler();
    const pos = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    // (the crown grown from its branch graph: each card on the twig nearest its leaf voxel, render/crowns.js; FEAT-333)
    const TI = C.cluster < 1 ? twigIndex(twigsOf(t.segs), 1) : null;
    // (each card's light inside the crown: darker towards its middle and underneath, render/crowns.js crownShade; AAA-8)
    const box = crownBox(leaves.map((i, j) => centres.get(j) ?? w.center(...w.coords(i))));
    const ao = new Float32Array(Math.max(1, leaves.length * cards)).fill(1);
    let n = 0;
    for (let j = 0; j < leaves.length; j++) {
      const i = keys ? keys[j] : leaves[j];
      const c = centres.get(j) ?? w.center(...w.coords(leaves[j]));
      const nt = TI?.twigs.length ? nearestTwig(TI, c, 2 * C.reach) : null;
      for (let k = 0; k < cards; k++) {
        const r1 = hash(i, k, 1);
        const r2 = hash(i, k, 2);
        let sc = one;
        const p = [c[0] + (hash(i, k, 4) - 0.5) * h, c[1] + (hash(i, k, 5) - 0.5) * h, c[2] + (hash(i, k, 6) - 0.5) * h];
        if (t.species === 'pine') p[1] += (hash(i, k, 9) - 0.5) * h * 1.2;
        pos.set(...(nt ? placeOnTwig(p, nt, C, hash(i, k, 10), hash(i, k, 11)) : p));
        if (t.species === 'willow') {
          e.set((r1 - 0.5) * 0.2, r2 * Math.PI * 2, (r1 - 0.5) * 0.15, 'YXZ');
          // (each curtain of whips its own length, hung from about its voxel: their feet not in one line)
          const ys = 0.7 + 0.65 * hash(i, k, 7);
          sc = this.s.set(0.8 + 0.4 * hash(i, k, 8), ys, 1);
          pos.y -= (ys - 0.7) * cardGeo.parameters.height * 0.5;
        } else if (t.species === 'pine') {
          // (a conifer's sprays hang off its branches, near upright and turned every way: from under
          // the crown seen nearly edge on, the branches and the light between them showing, where cards
          // tilted towards the flat closed each whorl's layer of voxels into a slab; each a size of its
          // own, out of the whorl's plane by up to a voxel)
          e.set((r1 - 0.5) * 0.7, r2 * Math.PI * 2, (hash(i, k, 3) - 0.5) * 0.9, 'YXZ');
          const ps = 0.75 + 0.5 * hash(i, k, 8);
          sc = this.s.set(ps, ps, ps);
        } else if (t.species === 'bamboo') {
          // (bamboo's sprays: near upright, drooping a little, turned every way, each a size of its own)
          e.set((r1 - 0.5) * 0.9, r2 * Math.PI * 2, (hash(i, k, 3) - 0.5) * 0.7, 'YXZ');
          const bs = 0.8 + 0.45 * hash(i, k, 8);
          sc = this.s.set(bs, bs * 1.15, bs);
        } else e.set((r1 - 0.5) * 1.6, r2 * Math.PI * 2, (hash(i, k, 3) - 0.5) * 1.2, 'YXZ');
        this.m.compose(pos, this.q.setFromEuler(e), sc);
        if (box) ao[n] = crownShade([pos.x, pos.y, pos.z], box);
        leafMesh.setMatrixAt(n++, this.m);
      }
    }
    leafMesh.count = n;
    leafMesh.instanceMatrix.needsUpdate = true;
    // (each card's place kept: a card the season or the wind took off comes back in spring: sim/foliage.js)
    leafMesh.userData.rest = leafMesh.instanceMatrix.array.slice();
    // (not added to the scene: drawn with the others of its kind nearby, TreeBatch, until it falls)
    for (const i of wood) w.flags[i] |= F_HIDDEN;
    for (const i of leaves) w.flags[i] |= F_HIDDEN;
    // (phase: the trees shaded each on its own beat, not all in the same frame)
    const it = { t, crown: C, ao, segMesh, leafMesh, segVox, leaves, keys, cards, meshes: [segMesh, leafMesh], tick: -1, n, TU, foot, rmin: 0, geo, bark, taper, phase: hash(t.owner ?? nth, 3, 5), leafS: 1, dirty: true, w };
    this.shade(it);
    return it;
  }

  /**
   * Grass: crossed cards of blades standing on every grass voxel. The lowest grass voxels
   * (the turf on the soil) stay visible as the ground, photographed grass on them, and the
   * blades stand on top; higher up in a tall patch the voxels are only the blades. They
   * bend in the wind (its strength and direction, gusts running through), more at their tips.
   */
  buildGrass(w, voxels, parent = this.group) {
    const h = w.h;
    const cards = 1;
    const H = Math.min(h * 1.4, 0.55); // blades up to ~0.5 m
    // (the tier's blades a tuft, and each tuft by its clump: render/crowns.js grassClump; FEAT-333)
    const GT = grassTier(crownTier());
    const geo = grassTuft(H, h, GT.blades);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xffffff, side: THREE.DoubleSide, roughness: 0.85 });
    const U = this.windU;
    U.uCardH.value = H;
    patchShader(mat, 'trees:1010', (sh) => {
      addCloudShadow(sh); // (the clouds' shadows: render/clouds.js)
      Object.assign(sh.uniforms, U, SNOW_MAP);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime, uTimePrev, uWindStr, uCardH, uFurR;\nuniform vec2 uWindDir;\nvarying vec3 vGPos;\nvarying float vGH;\nuniform sampler2D uSnowMap;\nuniform vec2 uSnowMapK;\n' + PUSH_HEAD)
        .replace('#include <project_vertex>', () => withPrevTime(WIND_GLSL)); // (the velocity: the wind at the last frame's time too, render/velocity.js)
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uDew, uFrost, uRain;\nvarying vec3 vGPos;\nvarying float vGH;\nfloat gDrop = 0.0;\nfloat gGlint = 0.0;')
        .replace('#include <color_fragment>', () => DEW_GLSL)
        // wet blades are glossy; the drops catch the light (their gloss), the crystals glint
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.2, max(max(uDew * 0.7, uRain * 0.6), gDrop));')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.35, 0.37, 0.4) * gGlint;');
    });
    mat.customProgramCacheKey = () => 'grass-wind-dew-lod-v7';
    const turf = (i) => {
      const [x, y, z] = w.coords(i);
      if (y === 0) return true;
      const b = w.idx(x, y - 1, z);
      return !w.mat[b] || MATERIALS[w.mat[b]].name !== 'grass';
    };
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, voxels.length * cards));
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, voxels.length * cards) * 3), 3);
    mesh.receiveShadow = true;
    const e = new THREE.Euler();
    const pos = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    let n = 0;
    const isTurf = voxels.map(turf);
    const clump = new Float32Array(voxels.length * 4);
    const qLean = new THREE.Quaternion();
    const axis = new THREE.Vector3();
    for (const [j, i] of voxels.entries()) {
      const [x, y, z] = w.coords(i);
      const G = grassClump((x + 0.5) * h, (z + 0.5) * h, i, { moisture: w.moist?.[i], season: this.season.name, variety: GT.variety });
      clump.set([G.mul[0], G.mul[1], G.mul[2], G.dry], j * 4);
      // on the turf the blades stand on its top; in a patch they fill the voxel
      const y0 = isTurf[j] && H < h * 1.2 ? (y + 1) * h - h * 0.15 : y * h;
      for (let k = 0; k < cards; k++) {
        e.set((hash(i, k, 1) - 0.5) * 0.25, hash(i, k, 2) * Math.PI + k * (Math.PI / 3), 0, 'YXZ');
        // (the tuft turned its own way, then tilted over towards its clump's leanDir by its lean)
        this.q.setFromEuler(e).premultiply(qLean.setFromAxisAngle(axis.set(Math.sin(G.leanDir), 0, -Math.cos(G.leanDir)), G.lean));
        pos.set((x + 0.1 + 0.8 * hash(i, k, 3)) * h, y0, (z + 0.1 + 0.8 * hash(i, k, 4)) * h);
        this.m.compose(pos, this.q, one.set(1, G.height, 1));
        mesh.setMatrixAt(n++, this.m);
      }
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    // (its bounds, for the view's culling: a little more for the blades and the wind)
    mesh.computeBoundingSphere();
    if (mesh.boundingSphere) mesh.boundingSphere.radius += 1;
    parent.add(mesh);
    // the turf is the ground (drawn as a voxel); the rest is blades only
    voxels.forEach((i, j) => {
      if (isTurf[j]) w.flags[i] &= ~F_HIDDEN;
      else w.flags[i] |= F_HIDDEN;
    });
    // (each tuft's standing pose, and its ground column: trodden down it lies over, sim/trails.js)
    const rest = mesh.instanceMatrix.array.slice(0, n * 16);
    const col = Int32Array.from(voxels, (i) => {
      const [x, , z] = w.coords(i);
      return x + w.nx * z;
    });
    const it = { grass: true, clump, leaves: voxels, leafMesh: mesh, cards, meshes: [mesh], tick: -1, owner: null, rest, col, trod: new Set(), w };
    this.shadeLeaves(it);
    return it;
  }

  placeSeg(mesh, k, s, h) {
    const a = this.v.set(...s.a);
    const d = new THREE.Vector3(...s.b).sub(a);
    const len = d.length();
    const r = Math.max(s.r, 0.008);
    this.q.setFromUnitVectors(this.up, d.normalize());
    this.s.set(r, len + Math.min(r, h * 0.5), r);
    this.m.compose(a, this.q, this.s);
    mesh.setMatrixAt(k, this.m);
  }

  /** Colours and what is still there: from the voxels. */
  shade(it) {
    const w = it.w ?? this.world;
    const { t, segMesh, leafMesh, segVox, leaves, cards } = it;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    const col = segMesh.instanceColor.array;
    // (what changed since it was shaded last: its batch packed again and uploaded only then)
    const shown = (it.segShown ??= new Uint8Array(t.segs.length).fill(2));
    let changed = false;
    const set = (a, o, v) => {
      const f = Math.fround(v);
      if (a[o] !== f) {
        a[o] = f;
        changed = true;
      }
    };
    t.segs.forEach((s, k) => {
      const vox = segVox[k];
      let left = 0;
      let ch = 0;
      let hot = 0;
      for (const i of vox)
        if (w.mat[i] && w.owner[i] === t.owner && !(w.flags[i] & F_FALLING)) {
          left++;
          ch += w.char[i];
          hot = Math.max(hot, w.skin[i]);
        }
      const there = vox.length === 0 ? true : left >= vox.length * 0.5;
      // (far off the thin twigs are not drawn: the leaves cover them; felled, the stump is its own)
      const show = !there || (s.r < it.rmin && !s.culm) || it.stumpOnly?.has(k) ? 0 : 1;
      if (show !== shown[k] || it.cutSeg?.has(k)) {
        shown[k] = show;
        changed = true;
        if (!show) segMesh.setMatrixAt(k, zero);
        else this.placeSeg(segMesh, k, it.cutSeg?.get(k) ?? s, w.h);
      }
      const c = left ? 1 - 0.85 * (ch / left) : 1;
      const glow = Math.max(0, Math.min(1, (hot - 450) / 500));
      set(col, k * 3, c + glow * 1.5);
      set(col, k * 3 + 1, c + glow * 0.4);
      set(col, k * 3 + 2, c);
    });
    if (changed) {
      segMesh.instanceMatrix.needsUpdate = true;
      segMesh.instanceColor.needsUpdate = true;
      it.dirty = true;
    }
    this.shadeLeaves(it);
  }

  /**
   * A tuft trodden down (press 0..1, the way walked: dir = atan2(dx, dz)): from its standing pose,
   * squashed a little and laid over towards where the walker went, flat at 1.
   */
  treadTuft(mesh, n, rest, press, dir) {
    const m = this.m.fromArray(rest, n * 16);
    const p = this.v.setFromMatrixPosition(m);
    m.setPosition(0, 0, 0);
    if (press > 0.02) {
      const ax = this.treadAxis ?? (this.treadAxis = new THREE.Vector3());
      ax.set(Math.cos(dir), 0, -Math.sin(dir));
      const R = (this.treadR ??= new THREE.Matrix4()).makeRotationAxis(ax, 1.35 * Math.min(1, press));
      m.premultiply((this.treadS ??= new THREE.Matrix4()).makeScale(1, 1 - 0.25 * press, 1)).premultiply(R);
    }
    m.setPosition(p);
    mesh.setMatrixAt(n, m);
  }

  shadeLeaves(it) {
    const w = it.w ?? this.world;
    const { leafMesh, leaves, cards } = it;
    // (the trodden grass: sim/trails.js)
    const TR = it.grass && it.rest ? w.trails : null;
    const owner = it.t?.owner;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    const lc = leafMesh.instanceColor.array;
    // the tree's leaves and blossom this time of year (sim/foliage.js): how many cards, their colour
    const F = !it.grass ? it.t?.foliage : null;
    const rest = leafMesh.userData.rest;
    const im = leafMesh.instanceMatrix.array;
    // (what changed since it was shaded last: uploaded, and its batch packed again, only then)
    let mch = false;
    let cch = false;
    const set = (o, v) => {
      const f = Math.fround(v);
      if (lc[o] !== f) {
        lc[o] = f;
        cch = true;
      }
    };
    const keys = it.keys;
    // (a card's colour in its kind's range, render/crowns.js cardTint; the grass: each clump's own, it.clump)
    const CR = it.crown;
    const GC = it.clump;
    const tv = [1, 1, 1];
    const AO = it.ao;
    let j = 0;
    const tintOf = (q, k) => {
      if (CR) {
        const v = cardTint(CR, hash(q, k, 9), hash(q, k, 23));
        const a = AO ? AO[j * cards + k] : 1;
        return a === 1 ? v : [v[0] * a, v[1] * a, v[2] * a];
      }
      tv[0] = tv[1] = tv[2] = 0.85 + 0.3 * hash(q, k, 9);
      return tv;
    };
    let n = 0;
    for (j = 0; j < leaves.length; j++) {
      const i = leaves[j];
      // (a card set past the world's top: its proxy voxel's state, its own key's look; render/treeOver.js)
      const q = keys ? keys[j] : i;
      const gone = !w.mat[i] || (owner != null && w.owner[i] !== owner) || (it.grass && MATERIALS[w.mat[i]].name !== 'grass');
      for (let k = 0; k < cards; k++, n++) {
        const off = F && hash(q, k, 13) >= F.leaf + (F.flower ?? 0) * (F.flowerCover ?? 0.35);
        if (gone || off) {
          if (im[n * 16] !== 0 || im[n * 16 + 5] !== 0 || im[n * 16 + 10] !== 0) {
            leafMesh.setMatrixAt(n, zero);
            mch = true;
          }
          continue;
        }
        if (F && rest)
          for (let e = 0; e < 16; e++)
            if (im[n * 16 + e] !== rest[n * 16 + e]) {
              im[n * 16 + e] = rest[n * 16 + e];
              mch = true;
            }
        if (F) {
          // its colour: the season's for its kind (fresh, summer, autumn), or a blossom's
          const v = tintOf(q, k);
          const bloom = F.flower > 0 && F.flowerColour && hash(q, k, 17) < F.flower * (F.flowerShare ?? 0.45);
          // (each leaf turns at its own pace: an autumn crown green, gold and red at once)
          let col = bloom ? F.flowerColour : F.colour;
          if (!bloom && F.autumn > 0 && F.autumn < 1 && F.green && F.turned) {
            const a = Math.min(1, Math.max(0, F.autumn * 1.6 - 0.6 * hash(q, k, 21)));
            col = [0, 1, 2].map((e) => F.green[e] + (F.turned[e] - F.green[e]) * a);
          }
          const c = 1 - 0.9 * w.char[i];
          const keep = bloom ? 0 : 0.12;
          set(n * 3, (col[0] * (1 - keep) + (w.tint[i * 3] / 255) * keep) * c * v[0]);
          set(n * 3 + 1, (col[1] * (1 - keep) + (w.tint[i * 3 + 1] / 255) * keep) * c * v[1]);
          set(n * 3 + 2, (col[2] * (1 - keep) + (w.tint[i * 3 + 2] / 255) * keep) * c * v[2]);
          continue;
        }
        // the voxel's own colour (dries and browns), charred towards black
        const c = 1 - 0.9 * w.char[i];
        const v = tintOf(q, k);
        // (a card set past the world's top tied to the wood under it: its crown's own colour, models/voxelizer.js overTop)
        const own = q !== i && it.t?.overColor && !LEAF.has(MATERIALS[w.mat[i]].name) ? it.t.overColor : null;
        let r = own ? own[0] : w.tint[i * 3] / 255;
        let g = own ? own[1] : w.tint[i * 3 + 1] / 255;
        let b = own ? own[2] : w.tint[i * 3 + 2] / 255;
        // (the grass's clump: its colour against the ground's, dried towards straw where the ground is dry)
        if (GC) {
          const o = j * 4;
          const DC = CROWNS.grass.dry.colour;
          r = r * GC[o] + (DC[0] - r * GC[o]) * GC[o + 3];
          g = g * GC[o + 1] + (DC[1] - g * GC[o + 1]) * GC[o + 3];
          b = b * GC[o + 2] + (DC[2] - b * GC[o + 2]) * GC[o + 3];
        }
        // grass in the season: fresh in spring, straw in winter
        const gs = it.grass ? GRASS_SEASON[this.season.name] : null;
        if (gs) {
          const a = gs[3] * (0.75 + 0.5 * hash(i, k, 11));
          r += (gs[0] - r) * a;
          g += (gs[1] - g) * a;
          b += (gs[2] - b) * a;
        }
        // trodden: laid over, the blades' paler undersides up (sim/trails.js)
        if (it.grass && it.rest) {
          const j = it.col[n / cards | 0];
          const pr = TR ? TR.press[j] : 0;
          if (pr > 0.02 || it.trod.has(n)) {
            this.treadTuft(leafMesh, n, it.rest, pr, TR ? TR.dir[j] : 0);
            mch = true;
            if (pr > 0.02) it.trod.add(n);
            else it.trod.delete(n);
          }
          if (pr > 0.02) {
            const a = 0.45 * pr;
            r += (0.62 - r) * a;
            g += (0.66 - g) * a;
            b += (0.42 - b) * a;
          }
        }
        set(n * 3, r * c * v[0]);
        set(n * 3 + 1, g * c * v[1]);
        set(n * 3 + 2, b * c * v[2]);
      }
    }
    if (mch) leafMesh.instanceMatrix.needsUpdate = true;
    if (cch) leafMesh.instanceColor.needsUpdate = true;
    if (mch || cch) it.dirty = true; // (its batch copies it again: TreeBatch.pack)
  }

  leafUniforms(species) {
    if (!this.leafU[species]) {
      this.leafU[species] = { uLeafTint: { value: new THREE.Color(1, 1, 1) }, uLeafAmt: { value: 0 }, uLeafSnow: { value: 0 } };
      this.tintLeaves(species);
    }
    return this.leafU[species];
  }

  tintLeaves(sp) {
    const U = this.leafU[sp];
    const { name, snow } = this.season;
    // (trees whose foliage the simulation follows through the year are coloured card by card)
    const s = this.foliageDriven ? null : LEAF_SEASON[name]?.[sp];
    U.uLeafAmt.value = s ? s[3] : 0;
    if (s) U.uLeafTint.value.setRGB(s[0], s[1], s[2]);
    U.uLeafSnow.value = Math.min(0.55, snow * (sp === 'pine' ? 0.55 : 0.4));
  }

  /**
   * The season (spring | summer | autumn | winter) and the snow lying (0..1 of the ground
   * covered): the leaves' colours (oaks turn rust and keep their dead brown leaves through
   * the winter, willows go yellow, pines stay), the grass (straw in winter), snow on the crowns.
   */
  /**
   * Dew on the grass and the leaves (0..1) when the air is at its dew point, hoar frost
   * (0..1) when it is so below freezing.
   */
  setDew(dew, frost) {
    this.windU.uDew.value = dew;
    this.windU.uFrost.value = frost;
  }

  setSeason(name, snow = 0) {
    this.season = { name, snow };
    this.fur?.setSeason(GRASS_SEASON[name]);
    for (const sp of Object.keys(this.leafU)) this.tintLeaves(sp);
    for (const it of this.items) it.tick = -1; // re-colour the grass
  }

  /** The rain on the leaves (mm/h): they twitch under the drops (0 when it snows). */
  setRain(rain) {
    this.windU.uRain.value = Math.min(1, Math.sqrt(Math.max(0, rain) / 15));
  }

  /** The wind the grass bends in (m/s, towards +x / +z). */
  setWind(wx, wz) {
    const U = Math.hypot(wx, wz);
    this.windU.uWindStr.value = Math.min(1.25, U / 11);
    if (U > 1e-3) this.windU.uWindDir.value.set(wx / U, wz / U);
  }

  /**
   * Detail by distance (`cam`: the camera, world-local): close up every leaf card and twig;
   * further off fewer, bigger cards (the crown thinned evenly) and only the thicker branches,
   * and no shadows from the leaves far away. (The grass thins out in its shader.) The distance
   * is as it counts on the screen (render/lod.js: field of view, size of the view, detail bias).
   */
  lod(cam) {
    const farTrees = [];
    let impCh = false;
    for (const it of this.items) {
      if (it.grass || !it.foot) continue;
      const d = detail.equivalentDistance(Math.hypot(cam[0] - it.foot[0], cam[1] - it.foot[1], cam[2] - it.foot[2]));
      // (far off, a kind baked for: its impostor, its bark and cards not drawn: TreeBatch.pack; FEAT-333)
      // (AAA-8: the impostor dissolves in over its cards past the switch, impostorFade; the cards go once it is whole)
      const on = this.impostorOf(it, d);
      it.impOn = on;
      const fade = on ? impostorFade(d, crownTier()) : 0;
      const imp = on && fade >= 1;
      if (imp !== !!it.imp) {
        it.imp = imp;
        it.dirty = impCh = true;
      }
      if (on) {
        if (it.impE.fade !== fade) impCh = true;
        it.impE.fade = fade;
        farTrees.push(it.impE);
      }
      // (in steps of √2: the trees drawn together are packed again only when one changes step)
      // (a tenth either way before it changes step: a camera at a step's edge flickered the crown)
      const f = it.leafF != null && it.leafF >= leafShare(d * 1.1) && it.leafF <= leafShare(d / 1.1) ? it.leafF : leafShare(d);
      it.leafF = f;
      const count = Math.max(1, Math.round(it.n * f));
      const leafS = Math.min(2.5, 1 / Math.sqrt(f));
      if (count !== it.leafMesh.count || leafS !== it.leafS) it.dirty = true;
      it.leafMesh.count = count;
      it.TU.uLeafScale.value = it.leafS = leafS;
      // (its leaves' shadow within the tier's leafShadow and the sun's map, render/view.js shadowFit,
      // a tenth further before it goes: at 45 m from the camera the crowns' shadows went off and on as
      // it came and went, the ground under the trees lit and shaded with them: PLAN3 DK)
      const far = Math.min(LIVE.leafShadow ?? 45, this.shadowReach ?? Infinity);
      it.leafMesh.castShadow = d < far * (it.leafMesh.castShadow ? 1.1 : 1);
      // (shaded from its voxels twice a second close by, less often far off: 2 s, 5 s)
      it.shadeEvery = d < 30 ? 1 : d < 80 ? 4 : 10;
      // (the twigs go first, inside the crown, where the leaf cards hide them)
      const rmin = d < 15 ? 0 : Math.min(0.15, (d - 15) * 0.004);
      if (Math.abs(rmin - it.rmin) > 0.005 || (rmin === 0) !== (it.rmin === 0)) {
        it.rmin = rmin;
        it.tick = -1;
      }
    }
    if (impCh || this.impN !== farTrees.length) this.impostors.set(farTrees);
    this.impN = farTrees.length;
  }

  /**
   * Is tree item `it`, at (equivalent) distance d, drawn as its impostor? Only a kind baked for (its atlas loaded:
   * render/impostors.js), its pictures in (ImpostorField.has: until they are, or when one is missing, its cards: the far
   * level unchanged), standing (not falling), past its tier's distance (src/files/rules/crowns.json impostor.tiers).
   */
  impostorOf(it, d) {
    const I = this.impostors;
    if (!I.manifest || it.t?.fall || !it.batch) return false;
    if (it.impKey === undefined) {
      const kind = it.t.kind ?? it.t.species;
      const H = it.TU.uHt.value;
      it.impKey = impostorKind(kind, H) ? impostorKey(kind, ageClassOf(kind, H)) : null;
      const A = it.impKey ? I.manifest.atlases[it.impKey] : null;
      if (!A) it.impKey = null;
      else it.impE = { key: it.impKey, centre: [it.foot[0], it.foot[1] + H * (A.centreK ?? 0.5), it.foot[2]], size: H * (A.sizeK ?? 1.1), yaw: hash(it.t.owner ?? 0, 5, 9) * Math.PI * 2 };
    }
    return !!it.impKey && onImpostor(d, crownTier(), !!it.impOn) && I.has(it.impKey);
  }

  /** The fine grass (render/grassFur.js) at k × its density (0: off; the tufts all the way in). */
  setGrassDetail(k) {
    const on = k > 0.01;
    if (this.fur.enabled === on && Math.abs(this.fur.scale - k) < 1e-3) return;
    this.fur.enabled = on;
    this.fur.scale = Math.max(0.05, k);
    this.fur.dispose(); // (its meshes made again at the new density)
    if (this.world) {
      const grass = this.items.some((it) => it.grass);
      this.fur.setWorld(grass && on ? this.world : null);
      this.windU.uFurR.value = this.fur.ground ? FUR_RINGS[FUR_RINGS.length - 1].radius : 0;
    }
  }

  /** The four bends (sim/undergrowth.js) nearest the camera into the shaders' uPush. */
  pushes(cam) {
    const B = this.world.bends ?? [];
    const P = this.windU.uPush.value, R = this.windU.uPushR.value;
    const near = B.length > 4 && cam ? B.slice().sort((a, b) => Math.hypot(a.p[0] - cam[0], a.p[2] - cam[2]) - Math.hypot(b.p[0] - cam[0], b.p[2] - cam[2])) : B;
    for (let k = 0; k < 4; k++) {
      const b = near[k];
      if (b && Math.abs(b.x) > 1e-3) {
        P[k].set(b.p[0], b.p[1], b.p[2], b.x);
        R[k] = b.r;
      } else P[k].set(0, 0, 0, 0);
    }
  }

  /**
   * A tree felled (sim/trees.js, `t.fall`): its voxels lie where it came down; the drawn tree
   * follows them (their new places), the stump below the cut stands, and the rest topples
   * about the cut, slowly at first and faster (as a falling tree does), and lies still.
   */
  fall(it) {
    const f = it.t.fall;
    const w = this.world;
    if (!it.fallen) {
      it.fallen = true;
      // (drawn on its own from now on: it moves as one, about the cut)
      if (it.batch) {
        it.batch.remove(it);
        this.group.add(it.segMesh, it.leafMesh);
      }
      const m = (i) => f.map.get(i) ?? i;
      it.segVox = it.segVox.map((l) => l.map(m));
      it.leaves = it.leaves.map((i) => f.map.get(i) ?? (Math.floor(i / w.nx) % w.ny < Math.floor(f.cutY / w.h) ? i : -1));
      // the stump: the trunk below the cut, drawn upright (a mesh of its own)
      it.stumpOnly = new Set();
      it.cutSeg = new Map();
      const stump = [];
      it.t.segs.forEach((s, k) => {
        const lo = Math.min(s.a[1], s.b[1]);
        const hi = Math.max(s.a[1], s.b[1]);
        if (hi <= f.cutY) {
          it.stumpOnly.add(k);
          stump.push(s);
        } else if (lo < f.cutY) {
          const u = (f.cutY - s.a[1]) / (s.b[1] - s.a[1]);
          const c = [s.a[0] + (s.b[0] - s.a[0]) * u, f.cutY, s.a[2] + (s.b[2] - s.a[2]) * u];
          stump.push({ ...s, b: c });
          it.cutSeg.set(k, { ...s, a: c });
        }
      });
      if (stump.length) {
        const sm = new THREE.InstancedMesh(it.geo, it.bark, stump.length);
        sm.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(stump.length * 3).fill(0.85), 3);
        stump.forEach((s, k) => this.placeSeg(sm, k, s, w.h));
        sm.castShadow = sm.receiveShadow = true;
        this.group.add(sm);
        it.meshes.push(sm);
      }
      // (lying, it does not sway)
      it.TU.uHt.value = 1e6;
      for (const ms of [it.segMesh, it.leafMesh]) {
        ms.matrixAutoUpdate = false;
        cullDynamic(ms, { pad: 0.5 }); // (lying: its instances' sphere, turned with its matrix)
      }
      it.tick = -1;
    }
    // how far over it is: as a falling tree, the angle grows ~ with the square of the time
    const k = Math.min(1, ((w.time - f.t0) / 2.5) ** 2);
    if (it.fallK === k) return;
    it.fallK = k;
    const P = new THREE.Vector3(...f.pivot);
    const M = new THREE.Matrix4().makeTranslation(P.x, P.y, P.z).multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(...f.axis), f.angle * k)).multiply(new THREE.Matrix4().makeTranslation(-P.x, -P.y, -P.z));
    for (const ms of [it.segMesh, it.leafMesh]) {
      ms.matrix.copy(M);
      ms.matrixWorldNeedsUpdate = true;
    }
  }

  update(time, cam) {
    this.windU.uTime.value = time;
    if (!this.world) return;
    this.pushes(cam);
    this.fur.update(cam);
    const driven = (this.world.trees ?? []).some((t) => t.foliage);
    if (driven !== !!this.foliageDriven) {
      this.foliageDriven = driven;
      for (const sp of Object.keys(this.leafU)) this.tintLeaves(sp);
    }
    if (cam) {
      this.impostors.eye.value.set(cam[0], cam[1], cam[2]);
      this.lod(cam);
    }
    for (const it of this.items) if (it.t?.fall) this.fall(it);
    // (from its voxels, each on its own beat: twice a second close by, see lod. A place you are not in,
    // render/scenery.js, is frozen: shaded again only when asked, tick -1: the season, its detail)
    for (const it of this.items) {
      if (this.frozen && it.tick !== -1) continue;
      const tick = Math.floor((time * 2) / (it.shadeEvery ?? 1) + (it.phase ?? 0));
      if (it.tick === tick) continue;
      it.tick = tick;
      if (it.grass) this.shadeLeaves(it);
      else this.shade(it);
    }
    // (each tree's own moss into its bark, every moss.tree.renderEvery s: it changes over hours; WP-TREES3)
    if (!(time - (this.mossT ?? -1e9) < MOSS_EVERY) || time < (this.mossT ?? 0)) {
      this.mossT = time;
      this.syncMoss();
    }
    for (const b of this.batches ?? []) {
      b.sync(this.castShadows !== false);
      b.lodSides(cam, this.roundBark !== false);
    }
  }

  /** Each tree's moss (sim/mossLife.js t.moss) into its bark: a lone tree's uniform, a batch's aMoss where one changed. */
  syncMoss() {
    const v = [0, 0, 0, 0];
    for (const it of this.items) {
      if (it.grass || !it.TU?.uTreeMoss) continue;
      treeMossVec(it.t, v);
      // (in fortieths of its cover, twentieths of its water and side: one number)
      const q = ((Math.round(v[0] * 40) * 32 + Math.round(v[1] * 20)) * 64 + Math.round(v[2] * 20) + 32) * 64 + Math.round(v[3] * 20) + 32;
      if (q === it.mossQ) continue;
      it.mossQ = q;
      it.TU.uTreeMoss.value.set(v[0], v[1], v[2], v[3]);
      if (it.batch) it.batch.mossStale = true;
    }
    for (const b of this.batches ?? []) if (b.mossStale) b.writeMoss();
  }
}
const MOSS_EVERY = CLOSE.moss.tree.renderEvery;

/**
 * The share of a tree's leaf cards drawn at an (equivalent) distance d: all within 20 m, fewer
 * further off (each card bigger), in steps of √2 (at least an eighth).
 */
export function leafShare(d, n = LIVE.leafNear) {
  // (n: 20 m on the laptop; further on the higher tiers: render/quality.js leafNear)
  if (d < n) return 1;
  const f = Math.max(0.12, (n / d) ** 1.5);
  return Math.max(0.125, 2 ** (Math.round(Math.log2(f) * 2) / 2));
}

/** The size of the cells (m) the trees standing in one are drawn together in. */
export const TREE_BATCH_CELL = 64;
/** Within this (m) of a batch's bounds its bark is drawn round (16 sides). */
export const BARK_ROUND_M = 8;

/** The trees of a renderer in batches: by their kind and the cell (TREE_BATCH_CELL) their foot is in. */
function batchTrees(R, items) {
  const by = new Map();
  for (const it of items) {
    if (it.grass || !it.foot) continue;
    const key = `${it.t.species}|${leafCard(it.t)}|${barkKey(it.t.species, it.t.kind)}|${Math.floor(it.foot[0] / TREE_BATCH_CELL)},${Math.floor(it.foot[2] / TREE_BATCH_CELL)}`;
    (by.get(key) ?? by.set(key, []).get(key)).push(it);
  }
  return [...by.values()].map((list) => new TreeBatch(R, list));
}

/**
 * The trees of one kind in one cell, drawn together: their bark segments one instanced draw, their
 * leaf cards another (and the same again for the sun's shadow), where each tree was two of its own.
 * Each tree keeps its own instanced meshes, off the scene, as the record its shading and its level
 * of detail write to (render/pick.js picks on them); the batch copies them in when one has changed
 * (`it.dirty`), each instance with its tree's foot and height (the wind) and its cards' scale. A tree
 * that falls leaves its batch and is drawn on its own (it moves as one about the cut).
 */
export class TreeBatch {
  constructor(R, members) {
    this.members = members.slice();
    const first = members[0];
    const sp = first.t.species;
    const windU = R.windU;
    const segCap = members.reduce((s, it) => s + it.segMesh.instanceMatrix.count, 0);
    const leafCap = members.reduce((s, it) => s + it.leafMesh.instanceMatrix.count, 0);
    const make = (geo, mat, cap) => {
      const g = geo.clone();
      g.setAttribute('aTree', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4));
      g.setAttribute('aLeafS', new THREE.InstancedBufferAttribute(new Float32Array(cap).fill(1), 1));
      // (the bark's: each tree's own moss, WP-TREES3)
      g.setAttribute('aMoss', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4));
      const m = new THREE.InstancedMesh(g, mat, cap);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      m.castShadow = m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      m.matrixWorldNeedsUpdate = true;
      m.count = 0;
      return m;
    };
    this.bark = make(first.geo, barkMaterial(sp, { ...windU }, true, first.t.kind), segCap);
    this.leaf = make(first.leafMesh.geometry, leafMaterial(sp, { ...windU, ...R.leafUniforms(sp) }, true, leafCard(first.t)), leafCap);
    this.bark.userData.treeBatch = this.leaf.userData.treeBatch = this;
    // (its bounds: its trees', with room for the wind)
    const box = new THREE.Box3();
    const s = new THREE.Sphere();
    for (const it of members)
      for (const m of [it.segMesh, it.leafMesh]) {
        // (all its cards, not only the share its level of detail draws now)
        const cnt = m.count;
        m.count = m.instanceMatrix.count;
        m.computeBoundingSphere();
        m.count = cnt;
        if (m.boundingSphere) box.union(s.copy(m.boundingSphere).getBoundingBox(new THREE.Box3()));
      }
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    // (room for the wind, and for the cards far off: fewer and up to 2.5 × as big (lod): a crown at the
    // frame's edge was culled while its grown cards still reached into the picture)
    const card = first.leafMesh.geometry.parameters ?? {};
    sphere.radius += 1.5 + 0.75 * Math.hypot(card.width ?? 1, card.height ?? 1);
    this.bark.boundingSphere = sphere;
    this.leaf.boundingSphere = sphere.clone();
    for (const it of members) it.batch = this;
    R.group.add(this.bark, this.leaf);
    this.stale = true;
  }

  /**
   * Close by (the camera within BARK_ROUND_M of the batch's bounds) its bark is drawn with 16 sides,
   * round, instead of 8 (a trunk's silhouette was an octagon close up); the same instances, the
   * same draw. Off on the low qualities (render/view.js setQuality: `trees.roundBark`).
   */
  lodSides(cam, on) {
    const S = this.bark.boundingSphere;
    const hi = on && !!cam && Math.hypot(cam[0] - S.center.x, cam[1] - S.center.y, cam[2] - S.center.z) - S.radius < BARK_ROUND_M;
    if (hi === !!this.barkHiOn) return;
    this.barkHiOn = hi;
    if (hi && !this.barkHiGeo) {
      const lo = this.bark.geometry;
      const g = barkGeometry(16);
      g.setAttribute('aTree', lo.attributes.aTree);
      g.setAttribute('aLeafS', lo.attributes.aLeafS);
      g.setAttribute('aMoss', lo.attributes.aMoss);
      this.barkLoGeo = lo;
      this.barkHiGeo = g;
    }
    if (this.barkHiGeo) this.bark.geometry = hi ? this.barkHiGeo : this.barkLoGeo;
  }

  /** A tree no longer drawn with these (fallen). */
  remove(it) {
    this.members = this.members.filter((m) => m !== it);
    it.batch = null;
    this.stale = true;
  }

  /** Copied again when a tree has changed; the leaves' shadow while one of them casts it. */
  sync(shadows = true) {
    let dirty = this.stale;
    let leafShadow = false;
    for (const it of this.members) {
      if (it.dirty) dirty = true;
      if (it.leafMesh.castShadow) leafShadow = true;
    }
    this.bark.castShadow = shadows;
    this.leaf.castShadow = shadows && leafShadow;
    if (dirty) this.pack();
  }

  /** The members' instances (bark: every segment; leaves: as many as each draws now) copied in. */
  pack() {
    this.stale = false;
    const changed = [false, false];
    [this.bark, this.leaf].forEach((B, j) => {
      const M = B.instanceMatrix.array;
      const C = B.instanceColor.array;
      const T = B.geometry.attributes.aTree.array;
      const S = B.geometry.attributes.aLeafS.array;
      let n = 0;
      let ch = false;
      for (const it of this.members) {
        it.dirty = false;
        const src = j ? it.leafMesh : it.segMesh;
        // (a tree on its impostor: none of its own; render/impostors.js)
        const cnt = it.imp ? 0 : j ? src.count : src.instanceMatrix.count;
        const sm = src.instanceMatrix.array;
        const sc = src.instanceColor.array;
        const fx = it.foot[0], fy = it.foot[1], fz = it.foot[2], ht = it.TU.uHt.value, ls0 = it.leafS ?? 1, tap = it.taper;
        // (written only where it differs: a tree shaded again as it was uploads nothing)
        for (let k = 0; k < cnt; k++, n++) {
          const a = n * 16, b = k * 16;
          for (let e = 0; e < 16; e++)
            if (M[a + e] !== sm[b + e]) {
              M[a + e] = sm[b + e];
              ch = true;
            }
          for (let e = 0; e < 3; e++)
            if (C[n * 3 + e] !== sc[k * 3 + e]) {
              C[n * 3 + e] = sc[k * 3 + e];
              ch = true;
            }
          const t = n * 4;
          // (the leaves: their cards' scale; the bark: each segment's taper)
          const ls = j ? ls0 : Math.fround(tap?.[k] ?? 0.82);
          if (T[t] !== fx || T[t + 1] !== fy || T[t + 2] !== fz || T[t + 3] !== ht || S[n] !== ls) {
            T[t] = fx;
            T[t + 1] = fy;
            T[t + 2] = fz;
            T[t + 3] = ht;
            S[n] = ls;
            ch = true;
          }
        }
      }
      if (B.count !== n) ch = true;
      B.count = n;
      if (ch) {
        B.instanceMatrix.needsUpdate = true;
        B.instanceColor.needsUpdate = true;
        B.geometry.attributes.aTree.needsUpdate = true;
        B.geometry.attributes.aLeafS.needsUpdate = true;
      }
      changed[j] = ch;
    });
    this.writeMoss();
    return changed;
  }

  /** Each member's moss (its uTreeMoss, render: syncMoss) on its bark's instances, in pack's order. */
  writeMoss() {
    this.mossStale = false;
    const A = this.bark.geometry.attributes.aMoss;
    if (!A) return;
    const D = A.array;
    let n = 0;
    for (const it of this.members) {
      const cnt = it.imp ? 0 : it.segMesh.instanceMatrix.count;
      const v = it.TU?.uTreeMoss?.value;
      for (let k = 0; k < cnt && n < D.length / 4; k++, n++) {
        D[n * 4] = v?.x ?? 0;
        D[n * 4 + 1] = v?.y ?? 0;
        D[n * 4 + 2] = v?.z ?? 0;
        D[n * 4 + 3] = v?.w ?? 0;
      }
    }
    A.needsUpdate = true;
  }

  dispose(group) {
    if (this.barkHiGeo) {
      this.bark.geometry = this.barkLoGeo;
      this.barkHiGeo.dispose();
    }
    for (const m of [this.bark, this.leaf]) {
      group.remove(m);
      m.geometry.dispose();
      m.material.dispose();
      m.dispose();
    }
  }
}

/** A world's trees made or kept and no longer wanted: their meshes and batches freed. */
function freeMade(st) {
  for (const b of st.batches ?? []) b.dispose(st.holder);
  for (const it of st.items ?? [])
    for (const m of it.meshes) {
      m.parent?.remove(m);
      if (it.grass) {
        m.geometry.dispose();
        m.material.dispose();
      }
      m.dispose?.();
    }
  st.items = st.batches = null;
}

function hash(a, b, c) {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function distToSegment(p, a, b) {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const abz = b[2] - a[2];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby + (p[2] - a[2]) * abz) / (abx * abx + aby * aby + abz * abz || 1)));
  return Math.hypot(p[0] - a[0] - abx * t, p[1] - a[1] - aby * t, p[2] - a[2] - abz * t);
}

// leaves through the year: [r, g, b] of the hue and how much of it (summer: the photo's own)
const LEAF_SEASON = {
  spring: { oak: [0.42, 0.62, 0.2, 0.35], willow: [0.5, 0.66, 0.22, 0.4] },
  summer: {},
  autumn: { oak: [0.62, 0.32, 0.1, 0.8], willow: [0.72, 0.62, 0.18, 0.75], pine: [0.3, 0.38, 0.2, 0.2] },
  winter: { oak: [0.42, 0.27, 0.14, 0.9], willow: [0.55, 0.5, 0.32, 0.8], pine: [0.22, 0.3, 0.2, 0.3] },
};
// grass: [r, g, b, share]
const GRASS_SEASON = {
  spring: [0.36, 0.6, 0.2, 0.3],
  summer: null,
  autumn: [0.55, 0.52, 0.28, 0.4],
  winter: [0.66, 0.6, 0.42, 0.7],
};
