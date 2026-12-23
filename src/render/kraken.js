import { LIVE } from './quality.js';
import * as THREE from 'three';
import { addUnderwater } from './waterSurface.js';
import { patchShader } from './shaderPatch.js';
import { cullDynamic, cullSkinned } from './culling.js';
import { partFigure, partFiguresReady } from './partFigures.js';

/**
 * The kraken drawn (sim/kraken.js: w.krakens).
 *
 *  - Its body and its eyes are its file's (FEAT-200: no model built here): its 📦 library object
 *    (creatures/fantasy/kraken, object.glb and its levels) as its rig file (public/examples/rigs/kraken.rig.json)
 *    says, its frame and its parts, in its own frame (x its side, y its back, z from the head to the
 *    mantle's end; a unit long, scaled by its size): the ring of the arms' roots, the head with the
 *    two brow ridges the eyes sit under, the neck, the sack of the mantle swelling and tapering to
 *    a blunt end, folds along it; it breathes (the mantle swelling and falling, in the shader). It
 *    is edited as that object (📦 Objects); krakenModel loads it once for every kraken.
 *  - Its eyes: the file's two spheres in their sockets, a gold iris with the octopus's level bar of
 *    a pupil, wet (a clear coat), a faint shine of their own in the dark.
 *  - Its arms: simulated chains (sim/kraken.js, their sizes the rig file's body), so their shape is
 *    the simulation's: one mesh for the eight, built again every frame from its points: a
 *    Catmull-Rom curve through them, rings round it (an oval, flatter on the sucker side), the
 *    sucker side turned to what the arm holds (the surface's way out where a point grips: a.cn)
 *    and carried along the arm between (parallel transport from the root, where it faces the
 *    mouth).
 *  - Its suckers: painted on the arms' pale underside in the shader (two rows, smaller to the
 *    tip), and near the eye real ones (one InstancedMesh of cups, ~770): the cup is its file's
 *    (FEAT-200, PLAN3 GY part 5: creatures/fantasy/kraken/figure.glb, a lathe of a rim round a
 *    hollow, its colours by vertex; scripts/creatureFigures/makeKraken.mjs).
 *  - Its skin (skinMaterial): MeshPhysicalMaterial with a clear coat (wet), the colour in the
 *    shader from a noise fixed to the skin (metres along and round it): a dark red-brown back
 *    mottled with darker blotches that swell and shrink (the chromatophores: slowly, faster and
 *    redder when it is roused, K.mood), pale spots, a cream underside; blanched when it flinches
 *    (K.pale); warts as a bump (the normal turned by the noise's slope); under the sea's surface
 *    the water's colour over it by its depth (render/waterSurface.js addUnderwater); at night a
 *    few faint points of cold light along it.
 *  - Its ink (sim/kraken.js ink: w.inkClouds): a black slick spreading on the sea where it went
 *    down and a cloud under it, swelling and thinning as it goes (one instanced mesh of soft
 *    blobs, their edges faded by how square they face the eye; at most 6 clouds, 7 blobs each).
 *  - The sea off it (drawWater): white water on the ocean where an arm or the mantle breaks the
 *    surface (krakenFoam, to the ocean's foam through render/waveSpray.js extraFoam), and the water
 *    running off what is out of it in strings and drops (krakenStreams: one instanced draw).
 *  - Its arms skinned (FEAT-208, PLAN3 HM): a bone at each ring of each arm, set each frame along the
 *    simulation's chain (its centre, its way on, its sucker side, its radius as the bone's scale), the
 *    rings' vertices fixed in their bones (no vertex written per frame). The skin's texture finer towards
 *    the thin tips. Where it curls tighter than it is thick (round a mast) the inside of the curl is
 *    squeezed flat against the centre of the bend in the skin's vertex shader (each ring's bend, its way
 *    and its radius over its own: a texel a bone, uKBend), as the rings written each frame were.
 *  - Level of detail by the eye's distance: near (< 160 m: 128 rings of 16 on an arm, the file's
 *    body and eyes, the cups), mid (< 500 m: 72 by 12, its lod1), far (20 by 6, its lod2; the eyes
 *    of the last level that has them). stats: { lod, calls, triangles, ms }.
 */
const TAU = Math.PI * 2;
const LODS = [
  { name: 'near', within: 160, armR: 128, armV: 16, cups: true },
  { name: 'mid', within: 500, armR: 72, armV: 12, cups: false },
  { name: 'far', within: Infinity, armR: 20, armV: 6, cups: false },
];
const CUPS = 48; // a row
const CUP_ANG = 0.44; // rad off the underside's middle

/**
 * Its look from its file (FEAT-200): its 📦 library object (rig file kraken: `object`, creatures/fantasy/kraken; object.glb
 * and its levels lod1.glb, lod2.glb) and its rig file's frame (where its body's own frame lies in the object) and
 * parts (the regions that are its body and its eyes). Loaded once, shared by every kraken: per level its body and
 * its eyes in its body's frame (a unit its mantle's length), with what the skin's shader reads of a place on it:
 * aS (along it, 0 the arms' roots .. 1 the mantle's end), aUp (round it: 1 its back, −1 its belly), aSkin (the
 * place), and each eye's own frame (aEye: x along the body, y up, z out of it).
 */
let MODEL = null, MODEL_P = null, FAILED = false;
/** The kraken's look, loaded (a promise; once). */
export function krakenModel() {
  return (MODEL_P ??= loadModel().then(
    (m) => (MODEL = m),
    (e) => {
      console.warn('kraken: its file', e);
      MODEL_P = null;
      FAILED = true;
      return null;
    },
  ));
}
/** The kraken's look if it is loaded, else null (and its load started). */
export function krakenModelNow() {
  if (!MODEL) krakenModel();
  return MODEL;
}

async function loadModel() {
  const { rigOf } = await import('../rig/rigFiles.js');
  const { fileModel } = await import('./fileModels.js');
  const R = rigOf('kraken');
  const { levels } = await fileModel(R.object);
  // (its sucker's cup: its figure.glb, render/partFigures.js)
  await partFiguresReady([R.object]);
  const cup = partFigure(R.object)?.geometries?.cup;
  if (!cup) throw new Error(`${R.object}/figure.glb: no cup`);
  const inv = new THREE.Matrix4().fromArray(R.frame).invert();
  const out = [];
  let fit = null;
  for (const L of levels) {
    const b = regionsAsOne(L, R.parts.body), e = regionsAsOne(L, R.parts.eyes);
    const body = b ? bodyFromFile(b, inv) : out.at(-1)?.body;
    if (e && !fit) fit = eyeFit(e, inv);
    const eyes = e && fit ? eyesFromFile(e, inv, fit) : out.at(-1)?.eyes;
    if (body && eyes) out.push({ body, eyes });
  }
  if (!out.length) throw new Error(`${R.object}: no body or eyes (${R.parts.body.join(', ')}; ${R.parts.eyes.join(', ')})`);
  return { levels: out, object: R.object, cup };
}

/**
 * The named regions of a level (render/fileModels.js readGlbMesh: its points shared, a region its triangles) as
 * one: { pos, nor, idx }, each region's points its own (so the seams between them stay as the file has them).
 * null: it has none of them.
 */
function regionsAsOne(L, names) {
  const list = L.regions.filter((r) => names.includes(r.name) && r.index.length);
  if (!list.length) return null;
  const pos = [], nor = [], idx = [];
  for (const r of list) {
    const map = new Map();
    for (const j of r.index) {
      let k = map.get(j);
      if (k === undefined) {
        map.set(j, (k = pos.length / 3));
        pos.push(L.pos[j * 3], L.pos[j * 3 + 1], L.pos[j * 3 + 2]);
        if (L.nrm) nor.push(L.nrm[j * 3], L.nrm[j * 3 + 1], L.nrm[j * 3 + 2]);
        else nor.push(0, 1, 0);
      }
      idx.push(k);
    }
  }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), idx: new Uint32Array(idx) };
}

/** Its places and normals from the object's frame into its body's. */
function toBody(r, inv) {
  const pos = new Float32Array(r.pos.length), nor = new Float32Array(r.nor.length);
  const v = new THREE.Vector3(), N = new THREE.Matrix3().getNormalMatrix(inv);
  for (let i = 0; i < pos.length; i += 3) {
    v.set(r.pos[i], r.pos[i + 1], r.pos[i + 2]).applyMatrix4(inv);
    (pos[i] = v.x), (pos[i + 1] = v.y), (pos[i + 2] = v.z);
    v.set(r.nor[i], r.nor[i + 1], r.nor[i + 2]).applyMatrix3(N).normalize();
    (nor[i] = v.x), (nor[i + 1] = v.y), (nor[i + 2] = v.z);
  }
  return { pos, nor };
}

/** Its body: its mantle's surface from the file, with aS, aUp, aAng, aSkin. */
function bodyFromFile(r, inv) {
  const { pos, nor } = toBody(r, inv);
  const n = pos.length / 3;
  const aS = new Float32Array(n), aUp = new Float32Array(n), aAng = new Float32Array(n).fill(9);
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    aS[i] = Math.min(1, Math.max(0, (z + 0.16) / 1.08));
    // (round it from its back; its underside flatter: 0.84 of its back's)
    aUp[i] = Math.hypot(x, y) < 1e-4 ? -1 : Math.cos(Math.atan2(x, y < 0 ? y / 0.84 : y));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aS', new THREE.BufferAttribute(aS, 1));
  g.setAttribute('aUp', new THREE.BufferAttribute(aUp, 1));
  g.setAttribute('aAng', new THREE.BufferAttribute(aAng, 1));
  g.setAttribute('aSkin', new THREE.BufferAttribute(pos.slice(), 3));
  g.setIndex(new THREE.BufferAttribute(r.idx, 1));
  return g;
}

/** Each eye's centre, radius and side, found from its file's (its first level's) eyes. */
function eyeFit(r, inv) {
  const { pos } = toBody(r, inv);
  const fit = [];
  for (const sg of [-1, 1]) {
    const c = new THREE.Vector3();
    let n = 0;
    for (let i = 0; i < pos.length; i += 3) if (Math.sign(pos[i]) === sg) c.add(new THREE.Vector3(pos[i], pos[i + 1], pos[i + 2])), n++;
    if (!n) continue;
    c.divideScalar(n);
    let rr = 0;
    for (let i = 0; i < pos.length; i += 3) if (Math.sign(pos[i]) === sg) rr += Math.hypot(pos[i] - c.x, pos[i + 1] - c.y, pos[i + 2] - c.z);
    const o = new THREE.Vector3(c.x, c.y, 0).normalize();
    const ex = new THREE.Vector3(0, 0, 1), ey = new THREE.Vector3().crossVectors(o, ex).multiplyScalar(sg);
    if (ey.y < 0) ey.multiplyScalar(-1);
    fit.push({ sg, c, r: rr / n, ex, ey, o });
  }
  return fit;
}

/** Its eyes: from the file, each vertex's place in its eye's own frame (aEye). */
function eyesFromFile(r, inv, fit) {
  const { pos, nor } = toBody(r, inv);
  const n = pos.length / 3;
  const eye = new Float32Array(n * 3);
  const d = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const F = fit.find((f) => f.sg === Math.sign(pos[i * 3])) ?? fit[0];
    d.set(pos[i * 3] - F.c.x, pos[i * 3 + 1] - F.c.y, pos[i * 3 + 2] - F.c.z).normalize();
    (eye[i * 3] = d.dot(F.ex)), (eye[i * 3 + 1] = d.dot(F.ey)), (eye[i * 3 + 2] = d.dot(F.o));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aEye', new THREE.BufferAttribute(eye, 3));
  g.setIndex(new THREE.BufferAttribute(r.idx, 1));
  return g;
}

/** The eight arms' mesh at a level of detail: its rings' places filled every frame (ArmMesh.fill). */
function armGeometry(nR, nV, len, r0, rad = null) {
  const nv = 8 * (nR + 1) * nV;
  // (each ring's vertices in its bone's frame: x its side × its radius, y its back, z along it; the sucker
  // side flatter, the arm a little wider than deep: the bone's matrix places and sizes it, render/kraken.js update)
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), si4 = new Uint16Array(nv * 4), sw4 = new Float32Array(nv * 4);
  const g = new THREE.BufferGeometry();
  const aS = new Float32Array(nv), aUp = new Float32Array(nv), aAng = new Float32Array(nv), skin = new Float32Array(nv * 3);
  const idx = [];
  let v = 0;
  // (the skin's place along an arm: metres, closer together towards the tip as the arm thins, so its
  // mottling and warts shrink with it instead of stretching into streaks; round it, by its radius there)
  const radAt = (u) => (rad ? rad[Math.min(rad.length - 1, Math.round(u * (rad.length - 1)))] : r0);
  const along = new Float32Array(nR + 1);
  for (let j = 1; j <= nR; j++) along[j] = along[j - 1] + (len / nR) / Math.pow(Math.max(0.05, radAt((j - 0.5) / nR) / r0), 0.6);
  for (let arm = 0; arm < 8; arm++) {
    const base = v;
    for (let j = 0; j <= nR; j++) {
      const u = j / nR;
      const rk = Math.pow(Math.max(0.05, radAt(u) / r0), 0.4);
      for (let k = 0; k < nV; k++, v++) {
        const th = (k / nV) * TAU; // 0: its back; π: the middle of the sucker side
        aS[v] = u;
        aUp[v] = Math.cos(th);
        aAng[v] = Math.atan2(Math.sin(th - Math.PI), Math.cos(th - Math.PI));
        skin[v * 3] = along[j];
        skin[v * 3 + 1] = Math.cos(th) * r0 * 1.4 * rk + arm * 37.3;
        skin[v * 3 + 2] = Math.sin(th) * r0 * 1.4 * rk;
        const co = Math.cos(th), si = Math.sin(th);
        const rr = co < 0 ? 1 - 0.2 * co * co : 1;
        P[v * 3] = si * rr + 0.08 * si;
        P[v * 3 + 1] = co * rr;
        N[v * 3] = si;
        N[v * 3 + 1] = co;
        si4[v * 4] = arm * (nR + 1) + j;
        sw4[v * 4] = 1;
      }
    }
    for (let j = 0; j < nR; j++)
      for (let k = 0; k < nV; k++) {
        const a = base + j * nV + k, b = base + j * nV + ((k + 1) % nV), c = a + nV, d = b + nV;
        idx.push(a, c, b, b, c, d);
      }
  }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si4, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw4, 4));
  g.setAttribute('aS', new THREE.BufferAttribute(aS, 1));
  g.setAttribute('aUp', new THREE.BufferAttribute(aUp, 1));
  g.setAttribute('aAng', new THREE.BufferAttribute(aAng, 1));
  g.setAttribute('aSkin', new THREE.BufferAttribute(skin, 3));
  g.setIndex(idx);
  return g;
}

/** A sucker: a cup (a raised rim round a hollow), its colours in its vertices: its file's (model.cup; its arrays shared). */
function cupGeometry(G) {
  const g = new THREE.BufferGeometry();
  for (const [n, a] of Object.entries(G.attributes)) g.setAttribute(n, new THREE.BufferAttribute(a.array, a.itemSize, a.normalized));
  if (G.index) g.setIndex(new THREE.BufferAttribute(G.index.array, 1));
  return g;
}

const NOISE = /* glsl */ `
float kH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float kN(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(kH(i), kH(i + vec3(1, 0, 0)), f.x), mix(kH(i + vec3(0, 1, 0)), kH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(kH(i + vec3(0, 0, 1)), kH(i + vec3(1, 0, 1)), f.x), mix(kH(i + vec3(0, 1, 1)), kH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float kF(vec3 p) { return 0.55 * kN(p) + 0.3 * kN(p * 2.1 + 3.1) + 0.15 * kN(p * 4.3 + 7.7); }`;

/** Its skin blanched (K.pale 1, as it flinches: × 0.75 of the way there), linear: a pale greyish flesh. */
export const KRAKEN_PALE = [0.46, 0.39, 0.35];

/** Uniforms every part of one kraken shares: the time, its mood, its pallor, its size, the night's glow. */
function makeUniforms() {
  return { uKTime: { value: 0 }, uKMood: { value: 0.2 }, uKPale: { value: 0 }, uKSize: { value: 30 }, uKGlow: { value: 0 }, uKPulse: { value: 0 } };
}

/** The world's place of a fragment (vKW), for the water's colour over what is under the sea. */
function worldVarying(sh) {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vKW;').replace(
    '#include <worldpos_vertex>',
    `#include <worldpos_vertex>
{
  vec4 kw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  kw = instanceMatrix * kw;
  #endif
  vKW = (modelMatrix * kw).xyz;
}`,
  );
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vKW;');
}

/** The skin: `arm` true for the arms (the suckers painted on the underside; aSkin in metres), false for the body (aSkin × its size). */
export function skinMaterial(U, arm) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0, clearcoat: 0.65, clearcoatRoughness: 0.22, specularIntensity: 0.5 });
  m.customProgramCacheKey = () => `kraken-skin-${arm ? 1 : 0}`;
  // (its colour is its shader's: while that compiles, a stand-in of its deep red-brown, not its white base)
  m.userData.standColor = [0.1, 0.025, 0.015];
  patchShader(m, 'kraken:256', (sh) => {
    Object.assign(sh.uniforms, U);
    worldVarying(sh);
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float aS;
attribute float aUp;
attribute float aAng;
attribute vec3 aSkin;
uniform float uKSize, uKPulse;
${arm ? 'uniform highp sampler2D uKBend;' : ''}
varying float vKS;
varying float vKUp;
varying float vKAng;
varying vec3 vKSkin;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vKS = aS;
vKUp = aUp;
vKAng = aAng;
vKSkin = aSkin${arm ? '' : ' * uKSize'};
${arm ? `#ifdef USE_SKINNING
{
  // (the inside of a curl tighter than the arm is thick pressed flat: its ring's bend, its way in its frame and how far, uKBend)
  vec4 kb = texelFetch(uKBend, ivec2(int(skinIndex.x), 0), 0);
  float inw = dot(normal.xy, kb.xy);
  float rr = dot(transformed.xy - vec2(0.08 * normal.x, 0.0), normal.xy);
  if (inw > 0.05 && rr * inw > kb.z) transformed.xy = normal.xy * (kb.z / inw) + vec2(0.08 * normal.x, 0.0);
}
#endif` : ''}
${arm ? '' : 'transformed.xy *= 1.0 + uKPulse * smoothstep(0.3, 0.5, aS) * (1.0 - smoothstep(0.8, 1.0, aS));'}`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uKTime, uKMood, uKPale, uKGlow;
varying float vKS;
varying float vKUp;
varying float vKAng;
varying vec3 vKSkin;
float kGlow = 0.0;
float kWart = 0.0;
${NOISE}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec3 P = vKSkin;
  float n1 = kF(P * 0.21), n2 = kF(P * 0.8 + 7.0), n3 = kN(P * 3.3);
  // (linear: a deep, saturated red-brown; brighter reds turn salmon-pink in the light)
  vec3 deep = vec3(0.085, 0.02, 0.013), red = vec3(0.2, 0.036, 0.018), dark = vec3(0.022, 0.008, 0.007), pale = vec3(0.3, 0.19, 0.14);
  // the chromatophores: blotches swelling and shrinking, a wave of them running along it (quicker roused)
  float wave = sin(uKTime * (0.5 + 1.3 * uKMood) + n1 * 9.0 + vKS * 5.0);
  float blot = smoothstep(0.4, 0.72, n2 + 0.07 * wave * (0.5 + uKMood));
  vec3 back = mix(deep, red, clamp(n1 * 1.1 + 0.35 * uKMood, 0.0, 1.0));
  back = mix(back, dark, blot * 0.7);
  // a finer grain over it
  back *= 0.8 + 0.4 * n3;
  float spot = smoothstep(0.74, 0.8, kN(P * 1.5 + 3.0));
  back = mix(back, vec3(0.3, 0.16, 0.1), spot * 0.35);
  // the underside paler (a muddy cream, flushed and mottled from the back's colour), only the
  // flat sucker side of an arm: the rest of it the back's
  float belly = ${arm ? "smoothstep(-0.3, -0.75, vKUp + 0.15 * (n3 - 0.5))" : "smoothstep(0.1, -0.5, vKUp + 0.12 * (n3 - 0.5))"};
  vec3 under = mix(pale * (0.8 + 0.3 * n3), back * 1.6 + vec3(0.06, 0.03, 0.02), 0.3 * smoothstep(0.35, 0.75, n2));
  // (the mantle only a little paler under: seen end on, a cream underside made it a two-tone ball)
  vec3 c = mix(back, under, belly * ${arm ? '1.0' : '0.45'});
  // the papillae: little raised warts, their tips paler, scattered over the back
  float wart = smoothstep(0.78, 0.9, kN(P * ${arm ? "2.6" : "1.9"} + 5.0));
  c = mix(c, c * 1.5 + vec3(0.05, 0.025, 0.015), wart * (1.0 - belly) * 0.6);
  kWart = wart;
  // roused: the back flushed red
  c = mix(c, c * vec3(1.7, 0.8, 0.72) + vec3(0.035, 0.0, 0.0), uKMood * 0.3 * (1.0 - belly));
  ${
    arm
      ? `// the suckers: two rows down the underside, smaller to the tip
  if (abs(vKAng) < 1.0) {
    float q = pow(vKS, 0.78) * ${CUPS.toFixed(1)};
    vec2 d2 = vec2(fract(q) - 0.5, (abs(vKAng) - ${CUP_ANG.toFixed(2)}) / 0.62);
    float d = length(d2);
    c = mix(c, vec3(0.42, 0.3, 0.24), smoothstep(0.43, 0.37, d));
    c = mix(c, vec3(0.16, 0.06, 0.05), smoothstep(0.24, 0.15, d));
  }`
      : ''
  }
  // blanched (flinching): a pale, greyish flesh (KRAKEN_PALE), not near-white: at night, under a
  // shot's flash and the film's exposure, white arms blew out into white columns round her hull
  c = mix(c, vec3(${KRAKEN_PALE.map((v) => v.toFixed(3)).join(", ")}), uKPale * 0.75);
  diffuseColor.rgb = c;
  // points of cold light along it in the dark
  kGlow = smoothstep(0.925, 0.955, kN(P * 2.1 + 11.0)) * (1.0 - belly) * (0.45 + 0.55 * sin(uKTime * 1.1 + n1 * 23.0));
}`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
// (the wet skin's roughness: glossier in the creases and on the papillae, duller where it is drying)
roughnessFactor = clamp(roughnessFactor * (0.7 + 0.6 * kN(vKSkin * 0.9 + 2.0)) - 0.15 * kWart, 0.12, 0.9);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  // warts and wrinkles: the normal turned by the slope of the skin's noise
  float h = kF(vKSkin * 1.25) * 0.7 + kN(vKSkin * 5.5) * 0.22 + kWart * 0.5;
  // (an arm's creases: rings of wrinkles across it as it curls)
  ${arm ? 'h += 0.28 * smoothstep(0.55, 1.0, sin(vKSkin.x * 3.1 + 2.5 * kN(vKSkin * 0.7))) * (1.0 - abs(vKUp) * 0.4);' : ''}
  vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
  float dhx = dFdx(h), dhy = dFdy(h);
  vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
  float det = dot(dpx, r1);
  vec3 gr = (dhx * r1 + dhy * r2) * sign(det) / max(abs(det), 1e-7);
  normal = normalize(normal - 0.45 * clamp(gr, -3.0, 3.0));
}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
totalEmissiveRadiance += vec3(0.1, 0.42, 0.38) * kGlow * uKGlow;`,
      );
    addUnderwater(sh, 'vKW');
  });
  return m;
}

function eyeMaterial(U) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.16, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, side: THREE.DoubleSide });
  m.customProgramCacheKey = () => 'kraken-eye';
  patchShader(m, 'kraken:379', (sh) => {
    Object.assign(sh.uniforms, U);
    worldVarying(sh);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aEye;\nvarying vec3 vKEye;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvKEye = aEye;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uKGlow, uKMood;\nvarying vec3 vKEye;\nfloat kEyeGlow = 0.0;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec3 e = normalize(vKEye);
  float r = length(e.xy);
  // the iris (gold, streaked), dark at its rim; the pupil a level bar, its ends drooping a little
  float streak = 0.5 + 0.5 * sin(atan(e.y, e.x) * 34.0 + r * 9.0);
  vec3 iris = mix(vec3(0.75, 0.5, 0.1), vec3(0.95, 0.78, 0.25), streak * 0.6) * (1.0 - 0.6 * smoothstep(0.45, 0.8, r));
  vec3 c = mix(iris, vec3(0.05, 0.02, 0.02), smoothstep(0.78, 0.9, r));
  float bar = max(abs(e.y + 0.1 * e.x * e.x) / 0.13, abs(e.x) / 0.52);
  float pupil = smoothstep(1.0, 0.82, bar);
  c = mix(c, vec3(0.005), pupil);
  // (its lids: the skin closing over its rim)
  c = mix(vec3(0.05, 0.02, 0.025), c, smoothstep(0.25, 0.42, e.z));
  diffuseColor.rgb = c;
  kEyeGlow = (1.0 - pupil) * (1.0 - smoothstep(0.5, 0.85, r)) * step(0.0, e.z);
}`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.6, 0.38, 0.06) * kEyeGlow * (0.05 + uKGlow * 0.5);');
    addUnderwater(sh, 'vKW');
  });
  return m;
}

function cupMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.55, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.3 });
  m.customProgramCacheKey = () => 'kraken-cup';
  patchShader(m, 'kraken:413', (sh) => {
    worldVarying(sh);
    addUnderwater(sh, 'vKW');
  });
  return m;
}

/**
 * Each ring's bend along an arm (its bones b0 … b0 + nR, placed): the change of its way on over the arc to its
 * neighbours (the curvature), as the rings written each frame had it; into out (a texel a bone): its direction in the
 * ring's frame (x its side, y its back) and 0.8 × the bend's radius over the ring's (how far in a vertex may reach).
 */
export function ringBends(bones, b0, nR, out) {
  for (let j = 0; j <= nR; j++) {
    const e = bones[b0 + j].matrixWorld.elements, p = bones[b0 + Math.max(0, j - 1)].matrixWorld.elements, q = bones[b0 + Math.min(nR, j + 1)].matrixWorld.elements;
    const ds = Math.hypot(q[12] - p[12], q[13] - p[13], q[14] - p[14]) || 1e-3;
    const kx = (q[8] - p[8]) / ds, ky = (q[9] - p[9]) / ds, kz = (q[10] - p[10]) / ds;
    const kl = Math.hypot(kx, ky, kz), r = Math.hypot(e[0], e[1], e[2]), o = (b0 + j) * 4;
    if (kl > 1e-5 && r > 1e-6) {
      // (its side's and its back's columns are the ring's frame × its radius)
      out[o] = (kx * e[0] + ky * e[1] + kz * e[2]) / (kl * r);
      out[o + 1] = (kx * e[4] + ky * e[5] + kz * e[6]) / (kl * r);
      out[o + 2] = 0.8 / (kl * r);
    } else (out[o] = out[o + 1] = 0), (out[o + 2] = 1e9);
    out[o + 3] = 0;
  }
}

/** One kraken's meshes. */
class KrakenMesh {
  /** model: its look from its file (krakenModel). */
  constructor(K, parent, model) {
    this.K = K;
    this.group = new THREE.Group();
    this.group.name = 'kraken';
    parent.add(this.group);
    this.U = makeUniforms();
    this.U.uKSize.value = K.size;
    const A0 = K.arms[0];
    this.skinB = skinMaterial(this.U, false);
    this.skinA = skinMaterial(this.U, true);
    // (its body and eyes the file's, at the file's level for each of its own: shared by every kraken, not disposed with one)
    this.lods = LODS.map((L, i) => ({ ...L, ...model.levels[Math.min(i, model.levels.length - 1)], arms: armGeometry(L.armR, L.armV, A0.len, A0.rad[0], A0.rad) }));
    // (each ring's bend for the skin's squeeze, a texel a bone of the level drawn: its way in the ring's frame, x y, and
    // how far in a ring's vertex may reach, z, in its radii: 0.8 × the bend's radius; none: z huge)
    const nb = Math.max(...LODS.map((L) => 8 * (L.armR + 1)));
    this.bend = new Float32Array(nb * 4);
    this.U.uKBend = { value: new THREE.DataTexture(this.bend, nb, 1, THREE.RGBAFormat, THREE.FloatType) };
    this.body = new THREE.Mesh(this.lods[0].body, this.skinB);
    this.eyes = new THREE.Mesh(this.lods[0].eyes, eyeMaterial(this.U));
    // its arms: a skinned mesh a level, a bone at each ring of each arm (placed in the world each frame: not in the scene's graph)
    for (const L of this.lods) {
      const bones = Array.from({ length: 8 * (L.armR + 1) }, () => {
        const b = new THREE.Bone();
        b.matrixAutoUpdate = false;
        return b;
      });
      L.skel = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4()));
      L.mesh = new THREE.SkinnedMesh(L.arms, this.skinA);
      L.mesh.bindMode = THREE.DetachedBindMode;
      L.mesh.bind(L.skel, new THREE.Matrix4());
      L.mesh.visible = false;
      L.mesh.castShadow = L.mesh.receiveShadow = true;
      cullSkinned(L.mesh, { pad: 0.3 });
      this.group.add(L.mesh);
    }
    this.arms = this.lods[0].mesh;
    this.cups = new THREE.InstancedMesh(cupGeometry(model.cup), cupMaterial(), 8 * 2 * CUPS);
    this.cups.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (const m of [this.body, this.eyes, this.cups]) {
      // (the arms and their suckers written every frame; the mantle pulses by 3.5 % of itself; its level changes its geometry: render/culling.js)
      cullDynamic(m, m === this.body ? { grow: 1.06 } : { pad: 0.3 });
      m.castShadow = true;
      m.receiveShadow = true;
      this.group.add(m);
    }
    this.body.matrixAutoUpdate = false;
    this.eyes.matrixAutoUpdate = false;
    // where the cups sit along an arm (0..1), as the shader paints them, and their size by the arm's radius there
    this.cupU = [];
    for (let j = 0; j < CUPS; j++) this.cupU.push(Math.pow((j + 0.5) / CUPS, 1 / 0.78));
    this.cupGap = this.cupU.map((u, j) => (A0.len * (this.cupU[Math.min(CUPS - 1, j + 1)] - this.cupU[Math.max(0, j - 1)])) / (j === 0 || j === CUPS - 1 ? 1 : 2));
    const n = A0.n;
    this.sd = new Float32Array(n * 3); // the sucker side's way at each point
    this.tg = new Float32Array(n * 3);
    this.lod = -1;
    this.m4 = new THREE.Matrix4();
    this.stats = { lod: '', calls: 0, triangles: 0, ms: 0 };
  }

  /** The sucker side's way at every point of an arm (this.sd), and the arm's way on there (this.tg). */
  frames(a) {
    const n = a.n, x = a.x, sd = this.sd, tg = this.tg;
    let dx = -a.ring[0], dy = -a.ring[1], dz = -a.ring[2];
    for (let k = 0; k < n; k++) {
      const i = k * 3, p = Math.max(0, k - 1) * 3, q = Math.min(n - 1, k + 1) * 3;
      let tx = x[q] - x[p], ty = x[q + 1] - x[p + 1], tz = x[q + 2] - x[p + 2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;
      tg[i] = tx;
      tg[i + 1] = ty;
      tg[i + 2] = tz;
      // gripping: towards what it holds
      if (a.cn[i] || a.cn[i + 1] || a.cn[i + 2]) {
        dx += (-a.cn[i] - dx) * 0.8;
        dy += (-a.cn[i + 1] - dy) * 0.8;
        dz += (-a.cn[i + 2] - dz) * 0.8;
      }
      const d = dx * tx + dy * ty + dz * tz;
      dx -= d * tx;
      dy -= d * ty;
      dz -= d * tz;
      const l = Math.hypot(dx, dy, dz);
      if (l < 1e-4) (dx = -a.ring[0]), (dy = -a.ring[1]), (dz = -a.ring[2]);
      else (dx /= l), (dy /= l), (dz /= l);
      sd[i] = dx;
      sd[i + 1] = dy;
      sd[i + 2] = dz;
    }
  }

  /** The arm's curve at t (0..n−1): the place (c), its way on (T), the sucker side (D), its side (B); → its radius. */
  at(a, t, c, T, D, B) {
    const n = a.n, x = a.x;
    const k = Math.min(n - 2, Math.floor(t)), f = t - k;
    const i0 = Math.max(0, k - 1) * 3, i1 = k * 3, i2 = (k + 1) * 3, i3 = Math.min(n - 1, k + 2) * 3;
    const f2 = f * f, f3 = f2 * f;
    const w0 = -0.5 * f3 + f2 - 0.5 * f, w1 = 1.5 * f3 - 2.5 * f2 + 1, w2 = -1.5 * f3 + 2 * f2 + 0.5 * f, w3 = 0.5 * f3 - 0.5 * f2;
    const v0 = -1.5 * f2 + 2 * f - 0.5, v1 = 4.5 * f2 - 5 * f, v2 = -4.5 * f2 + 4 * f + 0.5, v3 = 1.5 * f2 - f;
    for (let q = 0; q < 3; q++) {
      c[q] = w0 * x[i0 + q] + w1 * x[i1 + q] + w2 * x[i2 + q] + w3 * x[i3 + q];
      T[q] = v0 * x[i0 + q] + v1 * x[i1 + q] + v2 * x[i2 + q] + v3 * x[i3 + q];
      D[q] = this.sd[i1 + q] * (1 - f) + this.sd[i2 + q] * f;
    }
    let l = Math.hypot(T[0], T[1], T[2]);
    if (l < 1e-5) (T[0] = this.tg[i1]), (T[1] = this.tg[i1 + 1]), (T[2] = this.tg[i1 + 2]), (l = 1);
    T[0] /= l;
    T[1] /= l;
    T[2] /= l;
    const d = D[0] * T[0] + D[1] * T[1] + D[2] * T[2];
    D[0] -= d * T[0];
    D[1] -= d * T[1];
    D[2] -= d * T[2];
    l = Math.hypot(D[0], D[1], D[2]) || 1;
    D[0] /= l;
    D[1] /= l;
    D[2] /= l;
    B[0] = T[1] * D[2] - T[2] * D[1];
    B[1] = T[2] * D[0] - T[0] * D[2];
    B[2] = T[0] * D[1] - T[1] * D[0];
    return a.rad[k] * (1 - f) + a.rad[k + 1] * f;
  }

  update(time, cam, env) {
    const t0 = performance.now();
    const K = this.K;
    const S = K.size;
    const dist = Math.hypot(cam.x - K.p[0], cam.y - K.p[1], cam.z - K.p[2]);
    let li = LODS.findIndex((L) => dist < L.within * LIVE.creatureLod);
    if (li < 0) li = LODS.length - 1;
    const L = this.lods[li];
    if (li !== this.lod) {
      this.lod = li;
      this.body.geometry = L.body;
      this.eyes.geometry = L.eyes;
      this.arms.visible = false;
      this.arms = L.mesh;
      this.arms.visible = true;
      this.cups.visible = L.cups;
    }
    const U = this.U;
    U.uKTime.value = time;
    U.uKMood.value = K.mood;
    U.uKPale.value = K.pale;
    U.uKGlow.value = env.night ?? 0;
    U.uKPulse.value = 0.035 * Math.sin(time * (0.7 + 0.9 * K.mood));
    // its body: its frame (x its side, y its back, z to the mantle's end), its size
    const m = this.m4;
    m.set(K.Lt[0] * S, K.W[0] * S, K.A[0] * S, K.p[0], K.Lt[1] * S, K.W[1] * S, K.A[1] * S, K.p[1], K.Lt[2] * S, K.W[2] * S, K.A[2] * S, K.p[2], 0, 0, 0, 1);
    this.body.matrix.copy(m);
    this.eyes.matrix.copy(m);
    this.body.matrixWorldNeedsUpdate = true;
    this.eyes.matrixWorldNeedsUpdate = true;
    // its arms: each ring's bone along the chain (x its side × its radius, y its back × its radius, z its way on)
    const g = L.arms;
    const nR = L.armR;
    const c = _c, T = _T, D = _D, B = _B;
    const bones = L.skel.bones;
    const cupM = this.cups.instanceMatrix.array;
    let bi = 0, ci = 0;
    for (const a of K.arms) {
      this.frames(a);
      const b0 = bi;
      for (let j = 0; j <= nR; j++, bi++) {
        const r = this.at(a, (j / nR) * (a.n - 1), c, T, D, B) * (j === nR ? 0.35 : 1);
        const e = bones[bi].matrixWorld.elements;
        e[0] = B[0] * r; e[1] = B[1] * r; e[2] = B[2] * r; e[3] = 0;
        e[4] = -D[0] * r; e[5] = -D[1] * r; e[6] = -D[2] * r; e[7] = 0;
        e[8] = T[0]; e[9] = T[1]; e[10] = T[2]; e[11] = 0;
        e[12] = c[0]; e[13] = c[1]; e[14] = c[2]; e[15] = 1;
      }
      ringBends(bones, b0, nR, this.bend);
      if (!L.cups) continue;
      const ca = Math.cos(CUP_ANG), sa = Math.sin(CUP_ANG);
      for (let j = 0; j < CUPS; j++) {
        const r = this.at(a, this.cupU[j] * (a.n - 1), c, T, D, B);
        const sz = Math.min(0.46 * r, 0.5 * this.cupGap[j]);
        for (const sg of [-1, 1]) {
          // out of the skin there (n), along the arm (T), across (n × T)
          const nx = ca * D[0] + sg * sa * B[0], ny = ca * D[1] + sg * sa * B[1], nz = ca * D[2] + sg * sa * B[2];
          const ox = ny * T[2] - nz * T[1], oy = nz * T[0] - nx * T[2], oz = nx * T[1] - ny * T[0];
          const rr = r * (1 - 0.2 * ca * ca) + r * 0.08 * sa * sa - 0.06 * sz;
          const o = ci * 16;
          cupM[o] = T[0] * sz;
          cupM[o + 1] = T[1] * sz;
          cupM[o + 2] = T[2] * sz;
          cupM[o + 3] = 0;
          cupM[o + 4] = nx * sz;
          cupM[o + 5] = ny * sz;
          cupM[o + 6] = nz * sz;
          cupM[o + 7] = 0;
          cupM[o + 8] = ox * sz;
          cupM[o + 9] = oy * sz;
          cupM[o + 10] = oz * sz;
          cupM[o + 11] = 0;
          cupM[o + 12] = c[0] + nx * rr;
          cupM[o + 13] = c[1] + ny * rr;
          cupM[o + 14] = c[2] + nz * rr;
          cupM[o + 15] = 1;
          ci++;
        }
      }
    }
    if (L.cups) this.cups.instanceMatrix.needsUpdate = true;
    this.U.uKBend.value.needsUpdate = true;
    const tri = (q) => (q.index ? q.index.count : q.getAttribute('position').count) / 3;
    this.stats.lod = L.name;
    this.stats.calls = L.cups ? 4 : 3;
    this.stats.triangles = Math.round(tri(L.body) + tri(this.eyes.geometry) + tri(g) + (L.cups ? tri(this.cups.geometry) * this.cups.count : 0));
    this.stats.ms = performance.now() - t0;
  }

  dispose() {
    this.group.parent?.remove(this.group);
    for (const L of this.lods) (L.arms.dispose(), L.skel.dispose());
    this.cups.geometry.dispose();
    for (const m of [this.skinA, this.skinB, this.eyes.material, this.cups.material]) m.dispose();
    this.U.uKBend.value.dispose();
    this.cups.dispose();
  }
}

const _c = [0, 0, 0], _T = [0, 0, 0], _D = [0, 0, 0], _B = [0, 0, 0];

// ------------------------------------------------------------------ its ink

/** Each point's time out of the water (W[arm][k], s): 0 while under the level. */
export function tickWet(K, W, level, dt) {
  K.arms.forEach((a, i) => {
    const w = W[i];
    for (let k = 0; k < a.n; k++) w[k] = a.x[k * 3 + 1] > level + 0.1 ? w[k] + dt : 0;
  });
}

/**
 * The white water where it breaks the surface: each place an arm goes through it (between two
 * points on either side of the level), as wide as the arm there and a little more, stronger the
 * faster it moves and the more lately it came out; its mantle awash. → [[x, z, r, s]], the
 * strongest 14.
 */
export function krakenFoam(K, W, level) {
  const out = [];
  K.arms.forEach((a, i) => {
    const x = a.x, v = a.v;
    for (let k = 1; k < a.n; k++) {
      const y0 = x[(k - 1) * 3 + 1] - level, y1 = x[k * 3 + 1] - level;
      if (y0 > 0 === y1 > 0) continue;
      const t = y0 / (y0 - y1);
      const j = (k - 1) * 3;
      const px = x[j] + (x[j + 3] - x[j]) * t, pz = x[j + 2] + (x[j + 5] - x[j + 2]) * t;
      const sp = v ? Math.hypot(v[k * 3], v[k * 3 + 1], v[k * 3 + 2]) : 0;
      const fresh = Math.exp(-Math.max(W[i][k], W[i][k - 1]) / 4);
      out.push([px, pz, 1.4 * a.rad[k] + 1.2 + 0.15 * Math.min(sp, 20), Math.min(0.95, 0.45 + 0.03 * Math.min(sp, 10) + 0.3 * fresh)]);
    }
  });
  // its mantle awash (its top over the level, its middle under): white water all round it
  const S = K.size;
  if (K.p[1] + 0.2 * S > level && K.p[1] - 0.2 * S < level) out.push([K.p[0] + K.A[0] * S * 0.4, K.p[2] + K.A[2] * S * 0.4, 0.45 * S, 0.8]);
  return out.sort((p, q) => q[3] - p[3]).slice(0, 14);
}

/**
 * The water streaming off what of its arms is out of the sea: from every other point over the
 * surface, a ribbon from the arm's underside down to the sea, as wide as the arm, its wetness by
 * how long ago that point came out. Fills top (xyz) and dims (len, width, wet, seed) from n; → n.
 */
export function krakenStreams(K, W, level, top, dims, n, max) {
  K.arms.forEach((a, i) => {
    for (let k = 2; k < a.n && n < max; k += 2) {
      const r = a.rad[k];
      const under = a.x[k * 3 + 1] - 0.75 * r;
      if (under < level + 0.4) continue;
      const wet = Math.exp(-W[i][k] / 3.5);
      if (wet < 0.06) continue;
      top[n * 3] = a.x[k * 3];
      top[n * 3 + 1] = under;
      top[n * 3 + 2] = a.x[k * 3 + 2];
      dims[n * 4] = Math.min(30, under - level + 0.3);
      dims[n * 4 + 1] = 1.7 * r + 0.3;
      dims[n * 4 + 2] = wet;
      dims[n * 4 + 3] = ((i * 37 + k * 11) % 97) / 97;
      n++;
    }
  });
  return n;
}

const INK_BLOBS = 7;
const _im = new THREE.Matrix4(), _ip = new THREE.Vector3(), _iq = new THREE.Quaternion(), _is = new THREE.Vector3(), _ic = new THREE.Color();
/** The ink's blobs: soft (faded at the edges as they turn from the eye), black with a little sepia; instanceColor.r its thickness. */
export function inkMesh(max = 6 * INK_BLOBS) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(0.025, 0.018, 0.022) }, uOpacity: { value: 0.92 } },
    vertexShader: /* glsl */ `
      varying float vF; varying vec3 vN; varying vec3 vV;
      void main() {
        mat4 m = modelMatrix * instanceMatrix;
        vec4 wp = m * vec4(position, 1.0);
        vN = normalize(mat3(m) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        vF = instanceColor.r;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uOpacity;
      varying float vF; varying vec3 vN; varying vec3 vV;
      void main() {
        float f = abs(dot(normalize(vN), normalize(vV)));
        gl_FragColor = vec4(uColor, pow(f, 1.6) * vF * uOpacity);
      }`,
    transparent: true,
    depthWrite: false,
  });
  const m = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 10), mat, max);
  m.name = 'kraken:ink';
  cullDynamic(m);
  m.renderOrder = 3;
  m.setColorAt(0, new THREE.Color(0, 0, 0));
  m.count = 0;
  m.visible = false;
  return m;
}

// ------------------------------------------------------------------ the sea off its arms

const STREAMS = 160; // water streaming off its arms (instances)
/**
 * The sea running off its arms where they come up out of it: strings of water falling from an
 * arm's underside to the surface, thick as it comes out and thinning to a few drips over a few
 * seconds (each point's time out of the water). One instanced draw of camera-facing vertical
 * ribbons; their streaks scroll down in the shader and break into drops near the sea.
 */
export function streamMesh(max = STREAMS) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const top = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const dims = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); // len, width, wet, seed
  g.setAttribute('aTop', top);
  g.setAttribute('aDims', dims);
  g.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uLight: { value: new THREE.Color(0.9, 0.93, 0.95) } },
    vertexShader: /* glsl */ `
      attribute vec3 aTop; attribute vec4 aDims;
      varying vec2 vUv; varying float vWet; varying float vSeed; varying float vLen;
      void main() {
        vec3 V = cameraPosition - aTop;
        vec3 side = normalize(vec3(-V.z, 0.0, V.x) + 1e-5);
        vec3 wp = aTop + side * position.x * aDims.y - vec3(0.0, position.y * aDims.x, 0.0);
        vUv = vec2(position.x + 0.5, position.y);
        vWet = aDims.z; vSeed = aDims.w; vLen = aDims.x;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uLight;
      varying vec2 vUv; varying float vWet; varying float vSeed; varying float vLen;
      float h1(float n) { return fract(sin(n) * 43758.5453); }
      float n1(float x) { float i = floor(x), f = fract(x); return mix(h1(i), h1(i + 1.0), f * f * (3.0 - 2.0 * f)); }
      void main() {
        // strings of water side by side across the ribbon, each its own speed; broken into drops lower down
        float lanes = 5.0;
        float lane = floor(vUv.x * lanes);
        float lx = fract(vUv.x * lanes) - 0.5;
        float on = step(1.0 - vWet * 0.95, h1(lane * 7.1 + vSeed * 13.0));
        float y = vUv.y * vLen;
        float sp = 9.0 + 5.0 * h1(lane + vSeed);
        float drops = n1(y * 1.6 - uTime * sp + lane * 3.7 + vSeed * 9.0);
        float broken = smoothstep(0.05, 0.6, vUv.y * min(1.0, vLen / 6.0));
        float str = mix(1.0, smoothstep(0.55, 0.85, drops), broken);
        float wdt = mix(0.42, 0.18, broken) * (0.6 + 0.6 * h1(lane * 3.3 + vSeed));
        float a = on * str * (1.0 - smoothstep(wdt * 0.3, wdt, abs(lx))) *smoothstep(0.0, 0.06, vUv.y) * (1.0 - smoothstep(0.85, 1.0, vUv.y));
        a *= (0.2 + 0.5 * vWet) * (1.0 - 0.5 * smoothstep(8.0, 30.0, vLen));
        if (a < 0.01) discard;
        // (lit: bright at its edges where the sky catches it, a little darker in its middle)
        // (both kept in range: drawn into the half-float target a value out of it is not clamped,
        // and the bloom and the lens spread it into white blobs round the arms)
        vec3 c = clamp(uLight, 0.0, 1.0) * (0.75 + 0.35 * smoothstep(0.0, 0.5, abs(lx)));
        gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(g, mat);
  m.name = 'kraken:streams';
  cullDynamic(m, { attr: 'aTop', pad: 40 }); // (each falls from its top to the sea: no longer than an arm reaches up)
  m.renderOrder = 4;
  m.visible = false;
  return m;
}

export class KrakenRenderer {
  constructor(parent) {
    this.parent = parent;
    this.group = new THREE.Group();
    this.group.name = 'krakens';
    parent.add(this.group);
    this.items = new Map();
    this.world = null;
    this.stats = { krakens: 0, lod: '', calls: 0, triangles: 0, ms: 0 };
    this.ink = inkMesh();
    this.group.add(this.ink);
    this.streams = streamMesh();
    this.group.add(this.streams);
    this.wet = new Map(); // K → per arm, each point's time out of the water (s; 0 in it)
    this.foam = [];
  }

  /**
   * The sea where its arms break the surface (and its mantle): the time each point has been out of
   * the water (tickWet); white water where an arm goes through the surface and round the mantle
   * awash (krakenFoam: for the ocean's foam, render/waveSpray.js extraFoam); the water streaming
   * off what is out (krakenStreams).
   */
  drawWater(world, time, dt) {
    const level = world?.sea?.level;
    const list = world?.krakens ?? [];
    this.foam.length = 0;
    const M = this.streams;
    let n = 0;
    if (level == null) {
      M.visible = false;
      return 0;
    }
    const top = M.geometry.getAttribute('aTop'), dims = M.geometry.getAttribute('aDims');
    for (const K of list) {
      let W = this.wet.get(K);
      if (!W) this.wet.set(K, (W = K.arms.map((a) => new Float32Array(a.n))));
      tickWet(K, W, level, dt);
      for (const f of krakenFoam(K, W, level)) this.foam.push(f);
      n = krakenStreams(K, W, level, top.array, dims.array, n, STREAMS);
    }
    for (const K of [...this.wet.keys()]) if (!list.includes(K)) this.wet.delete(K);
    M.geometry.instanceCount = n;
    M.visible = n > 0;
    M.material.uniforms.uTime.value = time;
    if (n) {
      top.needsUpdate = true;
      dims.needsUpdate = true;
    }
    return n;
  }

  /** Its ink clouds (w.inkClouds): a slick on the sea and blobs under it each, spreading and thinning. */
  drawInk(world) {
    const M = this.ink;
    const list = world?.inkClouds ?? [];
    let n = 0;
    const now = world?.time ?? 0;
    for (const c of list) {
      const t = now - c.t0;
      if (t < 0 || t > c.life) continue;
      const k = t / c.life;
      // (spreading fast at first, then slower; thick, then thinning out)
      const r = c.r0 * (1 + 2.2 * Math.sqrt(t / 6));
      const fade = Math.min(1, t / 0.8) * (1 - k) ** 1.4;
      let s = ((c.seed | 0) % 2147483646) + 1;
      const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let j = 0; j < INK_BLOBS && n < M.instanceMatrix.count; j++) {
        if (j === 0) {
          // the slick on the sea
          _im.compose(_ip.set(c.at[0], c.level + 0.06, c.at[2]), _iq.identity(), _is.set(r * 1.25, 0.04, r * 1.1));
        } else {
          const a = R() * TAU, rr = r * 0.6 * R();
          const y = Math.max(c.at[1] - 2 - 7 * R(), c.at[1] - 12);
          _im.compose(_ip.set(c.at[0] + Math.cos(a) * rr, Math.min(c.level - 0.8, y + 0.8 * k * 6), c.at[2] + Math.sin(a) * rr), _iq.identity(), _is.set(r * (0.4 + 0.4 * R()), r * (0.25 + 0.2 * R()), r * (0.4 + 0.4 * R())));
        }
        M.setMatrixAt(n, _im);
        M.setColorAt(n, _ic.setRGB(fade * (j === 0 ? 0.9 : 0.75), 0, 0));
        n++;
      }
    }
    M.count = n;
    M.visible = n > 0;
    if (n) {
      M.instanceMatrix.needsUpdate = true;
      M.instanceColor.needsUpdate = true;
    }
    return n;
  }

  clear() {
    for (const it of this.items.values()) it.dispose();
    this.items.clear();
  }

  /** env: { night (0 day .. 1 dark: the points of light on it, its eyes' shine) }. */
  update(world, time, dt, cam, env = {}) {
    if (world !== this.world) {
      this.clear();
      this.world = world;
    }
    const list = world?.krakens ?? [];
    // (the water off its arms lit as the scene is: a fixed white glowed at night, the strings
    // streaming off an arm blown out into bright columns and, out of focus, discs)
    if (env.light) this.streams.material.uniforms.uLight.value.copy(env.light);
    this.drawInk(world);
    this.drawWater(world, time, dt);
    if (!list.length && !this.items.size) return;
    for (const [K, it] of this.items)
      if (!list.includes(K)) {
        it.dispose();
        this.items.delete(K);
      }
    const st = this.stats;
    st.krakens = list.length;
    st.calls = st.triangles = st.ms = 0;
    for (const K of list) {
      let it = this.items.get(K);
      // (its look is its file's: drawn once that is loaded, krakenModel)
      const model = krakenModelNow();
      if (!model) continue;
      if (!it) this.items.set(K, (it = new KrakenMesh(K, this.group, model)));
      // (far under and far off: not drawn)
      const deep = (world.sea?.level ?? K.level) - K.p[1] > 4 * K.size && !K.visible;
      it.group.visible = !deep;
      if (deep) continue;
      it.update(time, cam, env);
      st.lod = it.stats.lod;
      st.calls += it.stats.calls;
      st.triangles += it.stats.triangles;
      st.ms += it.stats.ms;
    }
  }

  /**
   * Its file in (the scene's readiness waits on it, main.js figuresStatus): true when the world has no kraken, or its
   * look is loaded (or its file could not be read: nothing to wait for then). Starts the load.
   */
  filesReady(world) {
    // (and one placed but not yet made: sim/kraken.js makes it at the first step: FEAT-223)
    if (!world?.krakens?.length && !world?.props?.some((pr) => pr.type === 'kraken' && !pr.kraken)) return true;
    return !!krakenModelNow() || FAILED;
  }

  /** The white water round its arms and its mantle where they break the sea's surface: [[x, z, r, s]]. */
  foamSpots() {
    return this.foam;
  }

  /** The swells over them for the sea's surface (render/ocean.js setSwells): [{ x, z, r, h }]. */
  swells(world) {
    return (world?.krakens ?? []).map((K) => K.swell).filter((s) => s.h > 0.01);
  }

  dispose() {
    this.clear();
    this.streams.geometry.dispose();
    this.streams.material.dispose();
    this.parent.remove(this.group);
  }
}
