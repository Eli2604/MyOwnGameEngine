import * as THREE from 'three';
import { addUnderwater } from './waterSurface.js';

/**
 * The kraken drawn (sim/kraken.js: w.krakens).
 *
 *  - Its body: one lofted surface in its own frame (x its side, y its back, z from the head to the
 *    mantle's end; a unit long, scaled by its size): the ring of the arms' roots, the head with the
 *    two brow ridges the eyes sit under, the neck, the sack of the mantle swelling and tapering to
 *    a blunt end, folds along it; it breathes (the mantle swelling and falling, in the shader).
 *  - Its eyes: two spheres in their sockets, a gold iris with the octopus's level bar of a pupil,
 *    wet (a clear coat), a faint shine of their own in the dark.
 *  - Its arms: one mesh for the eight, built again every frame from the simulation's points: a
 *    Catmull-Rom curve through them, rings round it (an oval, flatter on the sucker side), the
 *    sucker side turned to what the arm holds (the surface's way out where a point grips: a.cn)
 *    and carried along the arm between (parallel transport from the root, where it faces the
 *    mouth).
 *  - Its suckers: painted on the arms' pale underside in the shader (two rows, smaller to the
 *    tip), and near the eye real ones (one InstancedMesh of cups, ~770).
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
 *  - Level of detail by the eye's distance: near (< 160 m: 80 rings of 14 on an arm, the body 72
 *    by 48, the cups), mid (< 500 m: 40 by 10, 36 by 24), far (20 by 6, 18 by 12). stats: { lod,
 *    calls, triangles, ms }.
 */
const TAU = Math.PI * 2;
const LODS = [
  { name: 'near', within: 160, armR: 80, armV: 14, bodyS: 72, bodyV: 48, cups: true },
  { name: 'mid', within: 500, armR: 40, armV: 10, bodyS: 36, bodyV: 24, cups: false },
  { name: 'far', within: Infinity, armR: 20, armV: 6, bodyS: 18, bodyV: 12, cups: false },
];
const CUPS = 48; // a row
const CUP_ANG = 0.44; // rad off the underside's middle

const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const PROFILE = [[-0.16, 0.1], [-0.08, 0.135], [0, 0.158], [0.1, 0.14], [0.2, 0.16], [0.35, 0.212], [0.5, 0.236], [0.65, 0.216], [0.78, 0.165], [0.86, 0.11], [0.905, 0.06], [0.92, 0.004]];
function profile(z) {
  for (let i = 1; i < PROFILE.length; i++)
    if (z <= PROFILE[i][0]) {
      const [z0, r0] = PROFILE[i - 1], [z1, r1] = PROFILE[i];
      const t = sm(0, 1, (z - z0) / (z1 - z0));
      return r0 + (r1 - r0) * t;
    }
  return 0.004;
}
const EYE = { z: 0.035, a: 0.8, r: 0.05 };

/** The body's surface at (z along it, a round it from its back): [x, y, z]. */
function bodyPoint(z, a) {
  let r = profile(z);
  const c = Math.cos(a), s = Math.sin(a);
  // the brow ridges over the eyes; the folds of the mantle; the underside flatter
  for (const sg of [-1, 1]) {
    const da = Math.atan2(Math.sin(a - sg * EYE.a), Math.cos(a - sg * EYE.a));
    const d = Math.hypot((z - EYE.z) / 0.075, (da * 0.16) / 0.075);
    r += 0.05 * Math.exp(-d * d);
  }
  const m = sm(0.16, 0.34, z) * (1 - sm(0.8, 0.92, z));
  r += m * (0.0045 * Math.sin(a * 11 + z * 9) * Math.sin(z * 31 + a * 2) + 0.004 * Math.sin(a * 5 - z * 17));
  return [r * s, r * c * (c < 0 ? 0.84 : 1), z];
}

function bodyGeometry(nS, nV) {
  const pos = [], aS = [], aUp = [], aAng = [], skin = [], idx = [];
  for (let i = 0; i <= nS; i++) {
    const u = i / nS;
    const z = -0.16 + 1.08 * (0.5 - 0.5 * Math.cos(Math.PI * (0.06 + 0.94 * u)));
    for (let j = 0; j < nV; j++) {
      const a = (j / nV) * TAU;
      const p = bodyPoint(z, a);
      pos.push(...p);
      aS.push((z + 0.16) / 1.08);
      aUp.push(Math.cos(a));
      aAng.push(9);
      skin.push(p[0], p[1], p[2]);
    }
  }
  for (let i = 0; i < nS; i++)
    for (let j = 0; j < nV; j++) {
      const a = i * nV + j, b = i * nV + ((j + 1) % nV), c = a + nV, d = b + nV;
      idx.push(a, c, b, b, c, d);
    }
  // (the root end closed: under the arms)
  const c0 = pos.length / 3;
  pos.push(0, 0, -0.17);
  aS.push(0);
  aUp.push(-1);
  aAng.push(9);
  skin.push(0, 0, -0.17);
  for (let j = 0; j < nV; j++) idx.push(c0, j, (j + 1) % nV);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aS', new THREE.Float32BufferAttribute(aS, 1));
  g.setAttribute('aUp', new THREE.Float32BufferAttribute(aUp, 1));
  g.setAttribute('aAng', new THREE.Float32BufferAttribute(aAng, 1));
  g.setAttribute('aSkin', new THREE.Float32BufferAttribute(skin, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The two eyes (one geometry): spheres in the sockets, aEye their own frame (x along the body, y up, z out). */
function eyeGeometry(seg = 20) {
  const pos = [], nor = [], eye = [], idx = [];
  for (const sg of [-1, 1]) {
    const a = sg * EYE.a;
    const p = bodyPoint(EYE.z, a);
    const o = new THREE.Vector3(p[0], p[1], 0).normalize();
    const c = new THREE.Vector3(p[0], p[1], p[2]).addScaledVector(o, -EYE.r * 0.62);
    const ex = new THREE.Vector3(0, 0, 1), ey = new THREE.Vector3().crossVectors(o, ex).multiplyScalar(sg);
    if (ey.y < 0) ey.multiplyScalar(-1);
    const base = pos.length / 3;
    for (let i = 0; i <= seg; i++) {
      const th = (i / seg) * Math.PI;
      for (let j = 0; j <= seg; j++) {
        const ph = (j / seg) * TAU;
        const l = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
        const n = new THREE.Vector3().addScaledVector(ex, l[0]).addScaledVector(ey, l[1]).addScaledVector(o, l[2]);
        pos.push(c.x + n.x * EYE.r, c.y + n.y * EYE.r, c.z + n.z * EYE.r);
        nor.push(n.x, n.y, n.z);
        eye.push(...l);
      }
    }
    for (let i = 0; i < seg; i++)
      for (let j = 0; j < seg; j++) {
        const a0 = base + i * (seg + 1) + j, b0 = a0 + 1, c1 = a0 + seg + 1, d1 = c1 + 1;
        idx.push(a0, b0, c1, b0, d1, c1);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aEye', new THREE.Float32BufferAttribute(eye, 3));
  g.setIndex(idx);
  return g;
}

/** The eight arms' mesh at a level of detail: its rings' places filled every frame (ArmMesh.fill). */
function armGeometry(nR, nV, len, r0) {
  const nv = 8 * (nR + 1) * nV;
  const g = new THREE.BufferGeometry();
  const aS = new Float32Array(nv), aUp = new Float32Array(nv), aAng = new Float32Array(nv), skin = new Float32Array(nv * 3);
  const idx = [];
  let v = 0;
  for (let arm = 0; arm < 8; arm++) {
    const base = v;
    for (let j = 0; j <= nR; j++) {
      const u = j / nR;
      for (let k = 0; k < nV; k++, v++) {
        const th = (k / nV) * TAU; // 0: its back; π: the middle of the sucker side
        aS[v] = u;
        aUp[v] = Math.cos(th);
        aAng[v] = Math.atan2(Math.sin(th - Math.PI), Math.cos(th - Math.PI));
        skin[v * 3] = u * len;
        skin[v * 3 + 1] = Math.cos(th) * r0 * 1.4 + arm * 37.3;
        skin[v * 3 + 2] = Math.sin(th) * r0 * 1.4;
      }
    }
    for (let j = 0; j < nR; j++)
      for (let k = 0; k < nV; k++) {
        const a = base + j * nV + k, b = base + j * nV + ((k + 1) % nV), c = a + nV, d = b + nV;
        idx.push(a, c, b, b, c, d);
      }
  }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aS', new THREE.BufferAttribute(aS, 1));
  g.setAttribute('aUp', new THREE.BufferAttribute(aUp, 1));
  g.setAttribute('aAng', new THREE.BufferAttribute(aAng, 1));
  g.setAttribute('aSkin', new THREE.BufferAttribute(skin, 3));
  g.setIndex(idx);
  return g;
}

/** A sucker: a cup (a raised rim round a hollow), its colours in its vertices. */
function cupGeometry() {
  const pts = [[0.001, 0.1], [0.4, 0.08], [0.72, 0.3], [0.95, 0.3], [1.08, 0.0]].map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(pts, 10);
  const p = g.getAttribute('position');
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i));
    const t = sm(0.3, 0.85, r);
    col[i * 3] = 0.42 + 0.44 * t;
    col[i * 3 + 1] = 0.2 + 0.52 * t;
    col[i * 3 + 2] = 0.2 + 0.44 * t;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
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
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.46, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.14, specularIntensity: 0.7 });
  m.customProgramCacheKey = () => `kraken-skin-${arm ? 1 : 0}`;
  m.onBeforeCompile = (sh) => {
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
${NOISE}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  vec3 P = vKSkin;
  float n1 = kF(P * 0.21), n2 = kF(P * 0.8 + 7.0), n3 = kN(P * 3.3);
  vec3 deep = vec3(0.105, 0.03, 0.03), red = vec3(0.24, 0.07, 0.045), dark = vec3(0.028, 0.014, 0.02), pale = vec3(0.62, 0.5, 0.45);
  // the chromatophores: blotches swelling and shrinking, a wave of them running along it (quicker roused)
  float wave = sin(uKTime * (0.5 + 1.3 * uKMood) + n1 * 9.0 + vKS * 5.0);
  float blot = smoothstep(0.4, 0.72, n2 + 0.07 * wave * (0.5 + uKMood));
  vec3 back = mix(deep, red, clamp(n1 * 1.1 + 0.35 * uKMood, 0.0, 1.0));
  back = mix(back, dark, blot * 0.7);
  // a finer grain over it
  back *= 0.8 + 0.4 * n3;
  float spot = smoothstep(0.74, 0.8, kN(P * 1.5 + 3.0));
  back = mix(back, vec3(0.5, 0.33, 0.22), spot * 0.3);
  float belly = smoothstep(0.1, -0.5, vKUp + 0.12 * (n3 - 0.5));
  vec3 c = mix(back, pale * (0.82 + 0.3 * n3), belly);
  // roused: the back flushed red
  c = mix(c, c * vec3(1.7, 0.8, 0.72) + vec3(0.035, 0.0, 0.0), uKMood * 0.3 * (1.0 - belly));
  ${
    arm
      ? `// the suckers: two rows down the underside, smaller to the tip
  if (abs(vKAng) < 1.0) {
    float q = pow(vKS, 0.78) * ${CUPS.toFixed(1)};
    vec2 d2 = vec2(fract(q) - 0.5, (abs(vKAng) - ${CUP_ANG.toFixed(2)}) / 0.62);
    float d = length(d2);
    c = mix(c, vec3(0.74, 0.64, 0.58), smoothstep(0.43, 0.37, d));
    c = mix(c, vec3(0.3, 0.12, 0.12), smoothstep(0.24, 0.15, d));
  }`
      : ''
  }
  // blanched (flinching)
  c = mix(c, vec3(0.74, 0.72, 0.68), uKPale * 0.85);
  diffuseColor.rgb = c;
  // points of cold light along it in the dark
  kGlow = smoothstep(0.925, 0.955, kN(P * 2.1 + 11.0)) * (1.0 - belly) * (0.45 + 0.55 * sin(uKTime * 1.1 + n1 * 23.0));
}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  // warts and wrinkles: the normal turned by the slope of the skin's noise
  float h = kF(vKSkin * 1.25) * 0.7 + kN(vKSkin * 5.5) * 0.22;
  vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
  float dhx = dFdx(h), dhy = dFdy(h);
  vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
  float det = dot(dpx, r1);
  vec3 gr = (dhx * r1 + dhy * r2) * sign(det) / max(abs(det), 1e-7);
  normal = normalize(normal - 0.3 * clamp(gr, -3.0, 3.0));
}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
totalEmissiveRadiance += vec3(0.1, 0.42, 0.38) * kGlow * uKGlow;`,
      );
    addUnderwater(sh, 'vKW');
  };
  return m;
}

function eyeMaterial(U) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.16, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, side: THREE.DoubleSide });
  m.customProgramCacheKey = () => 'kraken-eye';
  m.onBeforeCompile = (sh) => {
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
  };
  return m;
}

function cupMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.4, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.15 });
  m.customProgramCacheKey = () => 'kraken-cup';
  m.onBeforeCompile = (sh) => {
    worldVarying(sh);
    addUnderwater(sh, 'vKW');
  };
  return m;
}

/** One kraken's meshes. */
class KrakenMesh {
  constructor(K, parent) {
    this.K = K;
    this.group = new THREE.Group();
    this.group.name = 'kraken';
    parent.add(this.group);
    this.U = makeUniforms();
    this.U.uKSize.value = K.size;
    const A0 = K.arms[0];
    this.skinB = skinMaterial(this.U, false);
    this.skinA = skinMaterial(this.U, true);
    this.lods = LODS.map((L) => ({ ...L, body: bodyGeometry(L.bodyS, L.bodyV), arms: armGeometry(L.armR, L.armV, A0.len, A0.rad[0]) }));
    this.body = new THREE.Mesh(this.lods[0].body, this.skinB);
    this.eyes = new THREE.Mesh(eyeGeometry(), eyeMaterial(this.U));
    this.arms = new THREE.Mesh(this.lods[0].arms, this.skinA);
    this.cups = new THREE.InstancedMesh(cupGeometry(), cupMaterial(), 8 * 2 * CUPS);
    this.cups.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (const m of [this.body, this.eyes, this.arms, this.cups]) {
      m.frustumCulled = false;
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
    let li = LODS.findIndex((L) => dist < L.within);
    if (li < 0) li = LODS.length - 1;
    const L = this.lods[li];
    if (li !== this.lod) {
      this.lod = li;
      this.body.geometry = L.body;
      this.arms.geometry = L.arms;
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
    // its arms
    const g = L.arms;
    const P = g.getAttribute('position').array, N = g.getAttribute('normal').array;
    const nR = L.armR, nV = L.armV;
    const c = _c, T = _T, D = _D, B = _B;
    const cs = (_cs[nV] ??= Array.from({ length: nV }, (_, k) => [Math.cos((k / nV) * TAU), Math.sin((k / nV) * TAU)]));
    const cupM = this.cups.instanceMatrix.array;
    let v = 0, ci = 0;
    for (const a of K.arms) {
      this.frames(a);
      for (let j = 0; j <= nR; j++) {
        const r = this.at(a, (j / nR) * (a.n - 1), c, T, D, B) * (j === nR ? 0.35 : 1);
        for (let k = 0; k < nV; k++, v += 3) {
          // (θ = 0 its back: −D; the sucker side flatter, the arm a little wider than deep)
          const co = cs[k][0], si = cs[k][1];
          const rr = r * (co < 0 ? 1 - 0.2 * co * co : 1);
          const nx = -co * D[0] + si * B[0], ny = -co * D[1] + si * B[1], nz = -co * D[2] + si * B[2];
          P[v] = c[0] + nx * rr + si * B[0] * r * 0.08;
          P[v + 1] = c[1] + ny * rr + si * B[1] * r * 0.08;
          P[v + 2] = c[2] + nz * rr + si * B[2] * r * 0.08;
          N[v] = nx;
          N[v + 1] = ny;
          N[v + 2] = nz;
        }
      }
      if (!L.cups) continue;
      const ca = Math.cos(CUP_ANG), sa = Math.sin(CUP_ANG);
      for (let j = 0; j < CUPS; j++) {
        const r = this.at(a, this.cupU[j] * (a.n - 1), c, T, D, B);
        const sz = Math.min(0.4 * r, 0.47 * this.cupGap[j]);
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
    g.getAttribute('position').needsUpdate = true;
    g.getAttribute('normal').needsUpdate = true;
    if (L.cups) this.cups.instanceMatrix.needsUpdate = true;
    const tri = (q) => (q.index ? q.index.count : q.getAttribute('position').count) / 3;
    this.stats.lod = L.name;
    this.stats.calls = L.cups ? 4 : 3;
    this.stats.triangles = Math.round(tri(L.body) + tri(this.eyes.geometry) + tri(g) + (L.cups ? tri(this.cups.geometry) * this.cups.count : 0));
    this.stats.ms = performance.now() - t0;
  }

  dispose() {
    this.group.parent?.remove(this.group);
    for (const L of this.lods) {
      L.body.dispose();
      L.arms.dispose();
    }
    this.eyes.geometry.dispose();
    this.cups.geometry.dispose();
    for (const m of [this.skinA, this.skinB, this.eyes.material, this.cups.material]) m.dispose();
    this.cups.dispose();
  }
}

const _c = [0, 0, 0], _T = [0, 0, 0], _D = [0, 0, 0], _B = [0, 0, 0];
const _cs = {};

// ------------------------------------------------------------------ its ink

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
  m.frustumCulled = false;
  m.renderOrder = 3;
  m.setColorAt(0, new THREE.Color(0, 0, 0));
  m.count = 0;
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
    this.drawInk(world);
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
      if (!it) this.items.set(K, (it = new KrakenMesh(K, this.group)));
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
    void dt;
  }

  /** The swells over them for the sea's surface (render/ocean.js setSwells): [{ x, z, r, h }]. */
  swells(world) {
    return (world?.krakens ?? []).map((K) => K.swell).filter((s) => s.h > 0.01);
  }

  dispose() {
    this.clear();
    this.parent.remove(this.group);
  }
}
