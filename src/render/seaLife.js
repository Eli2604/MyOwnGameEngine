import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SEA_SPECIES } from '../models/seaLife.js';
import { addUnderwater } from './waterSurface.js';

/**
 * Sea life drawn (models/seaLife.js; sim/seaLife.js w.marine), all of it under the water's look
 * (render/waterSurface.js addUnderwater: red going first, bluer and darker deeper, the caustics),
 * so it is seen through the sea from above (the ocean's refraction of what is under it) and from
 * under water alike.
 *
 *  - Plants, instanced, in chunks of 16 m (each culled when out of the view; far ones faded out in
 *    the vertex shader): kelp (a stipe with blades up it, 0.75–0.95 of the depth tall), wrack
 *    (low clumps on the rocks), seagrass (clumps of long thin blades), coral (branching, brain,
 *    fan; pink, orange, purple, yellow, cream). Swaying in the vertex shader in the world's frame:
 *    the waves' to-and-fro (stronger the higher the sea, uWave), more up the plant (∝ height²), and
 *    leant over with the current; seagrass and wrack the same, shorter.
 *  - Fish: one InstancedMesh per kind (sardine, snapper, damselfish, grouper, wrasse): a school of
 *    hundreds is one draw. Only the schools and fish near the camera are written each frame (the
 *    rest not at all); how near and how many of a school's fish by the quality tier (FISH_TIERS:
 *    the laptop's the floor, a better GPU sees more of them from further). Each fish turned along
 *    its own way (sim/fishSchool.js: its own velocity), its body flexing in the vertex shader: a
 *    wave travelling back from the head and widening to the tail, at its own beat (aSwim: its
 *    phase, run on by its speed, so it beats faster as it darts; how hard; its bend into a turn).
 *    Their colours: a dark back, a pale belly, a stripe or a tail of their own.
 *  - Sharks: a body of revolution with its fins, its tail sweeping (the travelling wave down the
 *    body), grey over white. An octopus: a mantle and eight arms curling, in the colour it has
 *    taken (sim: the bed's, or flushed dark red); its ink a dark cloud spreading and fading. Jelly
 *    fish: a translucent bell pulsing, tentacles trailing; crabs: a shell on legs going sideways;
 *    rays: a flat diamond, its wings rippling.
 */
/** The fish by the quality tier (render/quality.js): far (m: drawn within this of the camera), frac (how many of a school's fish). */
export const FISH_TIERS = {
  ultra: { far: 95, frac: 1 },
  high: { far: 70, frac: 1 },
  medium: { far: 55, frac: 0.8 },
  low: { far: 40, frac: 0.55 },
  lowest: { far: 30, frac: 0.35 },
};
const CHUNK = 16;
const T = { value: 0 }; // (seconds: the sway and the wag)
const WAVE = { value: 0.3 }; // (the sea's height: how much the plants sway)
const CUR = { value: new THREE.Vector2(0.05, 0.02) }; // (the current: how the plants lean)

const hash = (x, z) => {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * A material for sea life: MeshStandardMaterial, its vertices placed in the world's frame here (so
 * the sway goes with the current and the waves, whatever the instance's turn), the underwater look.
 * kind: 'plant' (sway by the local height 0..1, amp m at the top), 'fish' (the tail wagging: local
 * z −0.5 tail .. +0.5 nose), 'ray' (the wings rippling), 'jelly' (the bell pulsing), 'none'.
 */
function seaMaterial({ color = 0xffffff, roughness = 0.85, metalness = 0, kind = 'none', amp = 0.3, far = 80, fishCols = null, side = THREE.FrontSide, transparent = false, opacity = 1, vertexColors = false, emissive = 0x000000, wag = 1 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, side, transparent, opacity, vertexColors, emissive, depthWrite: !transparent });
  const U = {
    uSeaT: T,
    uWave: WAVE,
    uCur: CUR,
    uAmp: { value: amp },
    uFar: { value: far },
    uWag: { value: wag },
    uBack: { value: new THREE.Color(...(fishCols?.back ?? [1, 1, 1])) },
    uBelly: { value: new THREE.Color(...(fishCols?.belly ?? [1, 1, 1])) },
    uStripe: { value: new THREE.Color(...(fishCols?.stripe ?? [1, 1, 1])) },
    uPat: { value: fishCols?.pat ?? 0 },
  };
  m.userData.U = U;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uSeaT, uWave, uAmp, uFar, uWag;
uniform vec2 uCur;
#ifdef USE_INSTANCING
attribute vec3 aSwim;
#endif
varying vec3 vSeaP;
varying vec3 vSeaL;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vSeaL = position;
#ifdef USE_INSTANCING
vec3 seaBase = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#else
vec3 seaBase = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#endif
float seaPh = fract(sin(dot(seaBase.xz, vec2(12.9898, 78.233))) * 43758.5453) * 6.2832;
${
  kind === 'fish'
    ? `// the tail: a wave travelling back down the body, wider towards the tail
float seaTail = smoothstep(0.35, -0.5, position.z);
#ifdef USE_INSTANCING
// (one of many: its own beat, aSwim.x its phase, .y how hard it swims; bent into its turn, .z)
transformed.x += sin(aSwim.x - position.z * 5.5) * (0.012 + 0.03 * seaTail + 0.12 * seaTail * seaTail) * aSwim.y + aSwim.z * seaTail * seaTail * 0.3;
#else
transformed.x += sin(uSeaT * 9.0 * uWag + seaPh - position.z * 5.0) * (0.03 + 0.12 * seaTail) * min(uWag, 2.0);
#endif`
    : kind === 'ray'
      ? `// the wings: a ripple out along them
float seaWing = abs(position.x);
transformed.y += sin(uSeaT * 2.6 * uWag + seaPh - seaWing * 3.0) * 0.18 * seaWing * seaWing;`
      : kind === 'jelly'
        ? `// the bell: pulsing (narrower and taller as it beats)
float seaB = 0.5 + 0.5 * sin(uSeaT * 1.6 + seaPh);
transformed.xz *= 1.0 - 0.18 * seaB * smoothstep(-0.2, 0.6, position.y);
transformed.y += 0.08 * seaB * position.y;`
        : ''
}`,
      )
      .replace(
        '#include <project_vertex>',
        `vec4 mvPosition = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
mvPosition = instanceMatrix * mvPosition;
#endif
vec4 seaW = modelMatrix * mvPosition;
${
  kind === 'plant'
    ? `{
  // swaying: the waves' to-and-fro and the current's lean, more up the plant
  float hk = clamp(position.y, 0.0, 1.0);
  #ifdef USE_INSTANCING
  float tall = length(instanceMatrix[1].xyz);
  #else
  float tall = 1.0;
  #endif
  float a = uAmp * min(tall, 6.0) * (0.35 + uWave);
  vec2 wv = vec2(sin(uSeaT * 0.9 + seaPh + hk * 1.7), cos(uSeaT * 0.7 + seaPh * 1.3 + hk * 1.3) * 0.6);
  seaW.xz += (wv * a + uCur * tall * 2.5) * hk * hk;
  seaW.y -= dot(uCur, uCur) * tall * 2.0 * hk * hk;
}`
    : ''
}
vSeaP = seaW.xyz;
mvPosition = viewMatrix * seaW;
// (far off: not drawn)
if (distance(seaBase, cameraPosition) > uFar) mvPosition = vec4(0.0, 0.0, 2.0, 0.0);
gl_Position = projectionMatrix * mvPosition;`,
      );
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <common>',
      `#include <common>
varying vec3 vSeaP;
varying vec3 vSeaL;
uniform vec3 uBack, uBelly, uStripe;
uniform float uPat;`,
    );
    if (fishCols)
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  // a fish's colours: the dark back over the pale belly, its stripe (1 a lateral band, 2 the tail, 3 bars, 4 mottled)
  float up = smoothstep(-0.12, 0.12, vSeaL.y);
  vec3 c = mix(uBelly, uBack, up);
  if (uPat > 0.5 && uPat < 1.5) c = mix(c, uStripe, smoothstep(0.035, 0.01, abs(vSeaL.y + 0.01)) * step(-0.45, vSeaL.z));
  else if (uPat > 1.5 && uPat < 2.5) c = mix(c, uStripe, smoothstep(-0.38, -0.45, vSeaL.z));
  else if (uPat > 2.5 && uPat < 3.5) c = mix(c, uStripe, step(0.6, fract(vSeaL.z * 6.0)) * up);
  else if (uPat > 3.5) c = mix(c, uStripe, step(0.62, fract(sin(dot(floor(vSeaL.zy * 22.0), vec2(12.9898, 78.233))) * 43758.5453)) * 0.7);
  diffuseColor.rgb = c;
}`,
      );
    addUnderwater(sh, 'vSeaP');
  };
  return m;
}

/* ───────────────────────────── geometry ───────────────────────────── */

/** Its triangles with positions and normals only (so parts of different kinds merge). */
const pn = (g) => {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k);
  if (!n.attributes.normal) n.computeVertexNormals();
  return n;
};

/**
 * A fish 1 m long along +z (nose +0.5, the tail fin's tips at −0.64): its body a spindle (fullest a
 * third back from the nose, the head a blunt wedge, slim to the tail's root, flatter sided than
 * round), a forked tail fin, a dorsal fin, an anal fin, the two pectorals out from behind the
 * gills and the pelvics under it.
 */
function fishGeometry(deep = 0.28, wide = 0.12) {
  const body = new THREE.SphereGeometry(0.5, 14, 10);
  const bp = body.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const z = bp.getZ(i), u = z + 0.5; // 0 tail .. 1 nose
    // (its girth along it: the tail's root, the belly's swell, the head's taper)
    const k = (0.2 + 0.8 * THREE.MathUtils.smoothstep(u, 0, 0.55)) * (1 - 0.35 * THREE.MathUtils.smoothstep(u, 0.72, 1));
    const a = Math.atan2(bp.getY(i), bp.getX(i));
    const r = Math.hypot(bp.getX(i), bp.getY(i)) * 2;
    // (flat sided: a superellipse; the belly a little deeper than the back)
    const cx = Math.cos(a), cy = Math.sin(a);
    const e = 1 / Math.pow(Math.pow(Math.abs(cx), 2.6) + Math.pow(Math.abs(cy), 2.6), 1 / 2.6);
    bp.setX(i, cx * e * r * wide * k);
    bp.setY(i, cy * e * r * deep * k * (cy < 0 ? 1.08 : 0.94) - 0.01);
    bp.setZ(i, z * 0.92 + 0.04);
  }
  body.computeVertexNormals();
  const tris = (v) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    return g;
  };
  const d = deep;
  // the tail fin: two lobes from the root, forked
  const tail = tris([0, 0.02, -0.4, 0, d * 1.05, -0.64, 0, d * 0.12, -0.5, 0, -0.02, -0.4, 0, -d * 0.12, -0.5, 0, -d * 1.05, -0.64, 0, 0.02, -0.4, 0, d * 0.12, -0.5, 0, -d * 0.12, -0.5, 0, 0.02, -0.4, 0, -d * 0.12, -0.5, 0, -0.02, -0.4]);
  const dorsal = tris([0, d * 0.86, 0.14, 0, d * 1.38, 0.0, 0, d * 0.8, -0.16, 0, d * 0.8, -0.16, 0, d * 1.38, 0.0, 0, d * 1.02, -0.2]);
  const anal = tris([0, -d * 0.86, -0.1, 0, -d * 1.2, -0.2, 0, -d * 0.6, -0.3]);
  const pect = (s) => tris([s * wide * 0.9, -d * 0.25, 0.2, s * (wide + 0.13), -d * 0.6, 0.06, s * wide * 0.85, -d * 0.42, 0.1]);
  const pelv = (s) => tris([s * wide * 0.3, -d * 0.95, 0.04, s * (wide * 0.3 + 0.05), -d * 1.25, -0.06, s * wide * 0.25, -d * 0.9, -0.05]);
  return mergeGeometries([pn(body), pn(tail), pn(dorsal), pn(anal), pn(pect(1)), pn(pect(-1)), pn(pelv(1)), pn(pelv(-1))]);
}

/** A shark 1 m long along +z: a body of revolution (fuller forward), the dorsal fin, two pectorals, the tall tail. */
function sharkGeometry() {
  const pts = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16; // 0 the tail .. 1 the nose
    const r = 0.11 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.75)), 0.9) + 0.004;
    pts.push(new THREE.Vector2(r, t - 0.5));
  }
  const body = new THREE.LatheGeometry(pts, 12);
  body.rotateX(Math.PI / 2); // (along z)
  body.scale(1, 0.85, 1);
  const tri = (a) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...[a[0], a[1], a[2], a[6], a[7], a[8], a[3], a[4], a[5]]], 3));
    g.computeVertexNormals();
    return g;
  };
  const dorsal = tri([0, 0.08, 0.12, 0, 0.27, -0.02, 0, 0.08, -0.08]);
  const tailUp = tri([0, 0.0, -0.44, 0, 0.26, -0.62, 0, 0.02, -0.52]);
  const tailDn = tri([0, 0.0, -0.44, 0, -0.14, -0.58, 0, -0.01, -0.52]);
  const pecL = tri([0.06, -0.04, 0.16, 0.26, -0.12, -0.02, 0.06, -0.04, 0.02]);
  const pecR = tri([-0.06, -0.04, 0.16, -0.26, -0.12, -0.02, -0.06, -0.04, 0.02]);
  const g = mergeGeometries([body, dorsal, tailUp, tailDn, pecL, pecR].map(pn));
  // grey over white (vertex colours: the counter-shading)
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const k = THREE.MathUtils.smoothstep(pos.getY(i), -0.04, 0.03);
    col[i * 3] = 0.85 - 0.45 * k;
    col[i * 3 + 1] = 0.86 - 0.44 * k;
    col[i * 3 + 2] = 0.86 - 0.4 * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Kelp 1 m tall (y 0..1): a stipe and blades in pairs up it (scaled to its height). */
function kelpGeometry() {
  const parts = [];
  const stipe = new THREE.CylinderGeometry(0.008, 0.012, 1, 5, 8);
  stipe.translate(0, 0.5, 0);
  parts.push(stipe.toNonIndexed());
  for (let k = 0; k < 7; k++) {
    const y = 0.12 + k * 0.125;
    const blade = new THREE.PlaneGeometry(0.05, 0.16, 1, 2);
    blade.translate(0, 0.08, 0);
    blade.rotateZ((k % 2 ? 1 : -1) * 0.9);
    blade.rotateY(k * 1.3);
    blade.translate(0, y, 0);
    parts.push(blade.toNonIndexed());
  }
  const top = new THREE.PlaneGeometry(0.06, 0.12);
  top.translate(0, 0.94, 0);
  parts.push(top.toNonIndexed());
  return mergeGeometries(parts);
}

/** A clump of n blades 1 m tall (y 0..1): seagrass (long thin ones), wrack (fewer, broader, forked). */
function bladeClump(n, width, lean) {
  const parts = [];
  for (let k = 0; k < n; k++) {
    const b = new THREE.PlaneGeometry(width, 1, 1, 3);
    b.translate(0, 0.5, 0);
    const p = b.attributes.position;
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - 0.7 * p.getY(i))); // (tapering)
    b.rotateZ(((k / n) - 0.5) * lean);
    b.rotateY((k * 2.4) % (Math.PI * 2));
    b.translate(Math.sin(k * 1.7) * 0.06, 0, Math.cos(k * 2.3) * 0.06);
    parts.push(b.toNonIndexed());
  }
  return mergeGeometries(parts);
}

/** Coral 1 m (y 0..1): 0 branching (antler), 1 a brain (a lumpy dome), 2 a fan. */
function coralGeometry(form) {
  if (form === 1) {
    const g = new THREE.IcosahedronGeometry(0.5, 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 1 + 0.06 * Math.sin(x * 40) * Math.sin(z * 40) + 0.04 * Math.sin(y * 31);
      p.setXYZ(i, x * k, Math.max(0, y * 0.75 * k) , z * k);
    }
    g.computeVertexNormals();
    return pn(g);
  }
  if (form === 2) {
    const g = new THREE.CircleGeometry(0.5, 12, 0, Math.PI);
    g.translate(0, 0.02, 0);
    return mergeGeometries([g.toNonIndexed(), new THREE.CylinderGeometry(0.02, 0.03, 0.15, 5).translate(0, 0.0, 0).toNonIndexed()]);
  }
  const parts = [];
  const branch = (x, y, z, ax, az, len, r, depth) => {
    const c = new THREE.CylinderGeometry(r * 0.7, r, len, 5);
    c.translate(0, len / 2, 0);
    c.rotateX(ax);
    c.rotateZ(az);
    c.translate(x, y, z);
    parts.push(c.toNonIndexed());
    if (depth > 0) {
      const ex = x - Math.sin(az) * len * Math.cos(ax), ey = y + Math.cos(az) * Math.cos(ax) * len, ez = z + Math.sin(ax) * len;
      branch(ex, ey, ez, ax + 0.45, az - 0.4, len * 0.7, r * 0.7, depth - 1);
      branch(ex, ey, ez, ax - 0.4, az + 0.45, len * 0.7, r * 0.7, depth - 1);
    }
  };
  branch(0, 0, 0, 0.15, 0.1, 0.4, 0.05, 2);
  branch(0, 0, 0, -0.3, -0.35, 0.35, 0.045, 2);
  return mergeGeometries(parts);
}

/* ───────────────────────────── the renderer ───────────────────────────── */

const FISH_KINDS = ['sardine', 'snapper', 'damsel', 'grouper', 'wrasse'];
const FISH_PAT = { sardine: 3, snapper: 1, damsel: 2, grouper: 4, wrasse: 1 };
const CORAL_TONES = [
  [0.9, 0.45, 0.55],
  [0.95, 0.55, 0.25],
  [0.55, 0.3, 0.65],
  [0.9, 0.8, 0.35],
  [0.85, 0.82, 0.72],
];

export class SeaLifeRenderer {
  constructor(parent) {
    this.parent = parent;
    this.group = new THREE.Group();
    this.group.name = 'seaLife';
    parent.add(this.group);
    this.world = null;
    this.version = -1;
    this.plants = [];
    this.fishMesh = {};
    this.tier = FISH_TIERS.high;
    this.swim = new WeakMap(); // (each school's fish: their beat's phase, their last heading)
    this.stats = { fish: 0, drawn: 0, calls: 0, triangles: 0 };
    this.sharks = new Map();
    this.octopi = new Map();
    this.inks = [];
    this.m4 = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler(0, 0, 0, 'YXZ');
    this.v = new THREE.Vector3();
    this.s = new THREE.Vector3();
  }

  /** The quality tier (render/view.js setQuality): how far the fish are drawn, how many of each school. */
  setQuality(preset) {
    this.tier = FISH_TIERS[preset?.name] ?? FISH_TIERS.high;
    for (const m of Object.values(this.fishMesh)) m.material.userData.U.uFar.value = this.tier.far + 5;
  }

  clear() {
    for (const o of [...this.group.children]) {
      this.group.remove(o);
      o.traverse?.((c) => {
        c.geometry?.dispose();
        c.material?.dispose?.();
      });
    }
    this.plants = [];
    this.fishMesh = {};
    this.sharks.clear();
    this.octopi.clear();
    this.inks = [];
    this.small = null;
  }

  /** Build what is laid out (the plants in chunks, the meshes for the creatures). */
  build(M) {
    this.clear();
    const geo = { kelp: kelpGeometry(), wrack: bladeClump(6, 0.1, 1.0), seagrass: bladeClump(9, 0.03, 0.6) };
    const mats = {
      kelp: seaMaterial({ color: 0x8f7a2c, kind: 'plant', amp: 0.18, far: 90, side: THREE.DoubleSide, roughness: 0.7, emissive: 0x120e04 }),
      wrack: seaMaterial({ color: 0x9a8a3c, kind: 'plant', amp: 0.12, far: 45, side: THREE.DoubleSide, emissive: 0x141006 }),
      seagrass: seaMaterial({ color: 0x6da040, kind: 'plant', amp: 0.2, far: 45, side: THREE.DoubleSide, emissive: 0x0c1406 }),
    };
    const chunked = (list, make) => {
      const chunks = new Map();
      for (const it of list) {
        const key = Math.floor(it.p[0] / CHUNK) + ',' + Math.floor(it.p[2] / CHUNK);
        (chunks.get(key) ?? chunks.set(key, []).get(key)).push(it);
      }
      for (const items of chunks.values()) make(items);
    };
    for (const kind of ['kelp', 'wrack', 'seagrass']) {
      chunked(M.plants[kind], (items) => {
        const mesh = new THREE.InstancedMesh(geo[kind], mats[kind], items.length);
        items.forEach((it, i) => {
          const w = kind === 'kelp' ? 1 + 0.4 * hash(it.p[0], it.p[2]) : 1;
          this.e.set(0, it.yaw, 0);
          this.q.setFromEuler(this.e);
          this.m4.compose(this.v.set(...it.p), this.q, this.s.set(w * (kind === 'kelp' ? 1.6 : 1), it.h, w * (kind === 'kelp' ? 1.6 : 1)));
          mesh.setMatrixAt(i, this.m4);
        });
        mesh.computeBoundingSphere();
        mesh.receiveShadow = true;
        this.group.add(mesh);
        this.plants.push(mesh);
      });
    }
    // coral: each form its own mesh, a colour per head
    const coralMat = seaMaterial({ color: 0xffffff, kind: 'none', roughness: 0.9, far: 60 });
    for (const form of [0, 1, 2]) {
      const g = coralGeometry(form);
      chunked(
        M.plants.coral.filter((c) => c.form === form),
        (items) => {
          const mesh = new THREE.InstancedMesh(g, coralMat, items.length);
          const col = new THREE.Color();
          items.forEach((it, i) => {
            this.e.set(0, it.yaw, 0);
            this.q.setFromEuler(this.e);
            const s = form === 1 ? it.h * 1.3 : it.h;
            this.m4.compose(this.v.set(it.p[0], it.p[1] - 0.03, it.p[2]), this.q, this.s.set(s, s, s));
            mesh.setMatrixAt(i, this.m4);
            mesh.setColorAt(i, col.setRGB(...CORAL_TONES[it.tone % CORAL_TONES.length]));
          });
          mesh.computeBoundingSphere();
          mesh.receiveShadow = true;
          this.group.add(mesh);
          this.plants.push(mesh);
        },
      );
    }
    // fish: one instanced mesh per kind, room for all of them (written each frame, only the near ones)
    const need = Object.fromEntries(FISH_KINDS.map((k) => [k, 0]));
    for (const s of M.schools) need[s.species] += s.n;
    for (const f of M.fish) need[f.species] += 1;
    for (const k of FISH_KINDS) {
      if (!need[k]) continue;
      const F = SEA_SPECIES[k];
      const g = k === 'grouper' ? fishGeometry(0.32, 0.16) : k === 'damsel' ? fishGeometry(0.38, 0.1) : fishGeometry(0.24, 0.1);
      const mat = seaMaterial({ kind: 'fish', roughness: k === 'sardine' ? 0.35 : 0.6, metalness: k === 'sardine' ? 0.4 : 0, far: this.tier.far + 5, side: THREE.DoubleSide, fishCols: { back: F.back, belly: F.belly, stripe: F.stripe, pat: FISH_PAT[k] } });
      g.setAttribute('aSwim', new THREE.InstancedBufferAttribute(new Float32Array(need[k] * 3), 3).setUsage(THREE.DynamicDrawUsage));
      const mesh = new THREE.InstancedMesh(g, mat, need[k]);
      mesh.userData.tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.group.add(mesh);
      this.fishMesh[k] = mesh;
    }
    // sharks, octopuses: meshes of their own
    this.sharkGeo = sharkGeometry();
    for (const a of M.sharks) {
      const mat = seaMaterial({ kind: 'fish', vertexColors: true, roughness: 0.55, far: 200 });
      const mesh = new THREE.Mesh(this.sharkGeo, mat);
      mesh.castShadow = true;
      this.group.add(mesh);
      this.sharks.set(a, mesh);
    }
    for (const o of M.octopi) {
      const fig = octopusFigure();
      this.group.add(fig.root);
      this.octopi.set(o, fig);
    }
    // jellyfish, crabs, rays: instanced
    const bell = new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    const tent = bladeClump(8, 0.01, 0.3);
    tent.scale(0.5, -1.2, 0.5);
    const jellyMat = seaMaterial({ color: 0xd8e4f0, kind: 'jelly', transparent: true, opacity: 0.45, roughness: 0.2, emissive: 0x1a2430, side: THREE.DoubleSide, far: 60 });
    const crabG = mergeGeometries([new THREE.SphereGeometry(0.5, 8, 5).scale(1, 0.35, 0.75).translate(0, 0.25, 0).toNonIndexed(), ...[-1, 1].flatMap((sd) => [0, 1, 2].map((k) => new THREE.CylinderGeometry(0.04, 0.03, 0.55, 4).rotateZ(sd * 1.1).translate(sd * 0.45, 0.12, (k - 1) * 0.28).toNonIndexed())), ...[-1, 1].map((sd) => new THREE.SphereGeometry(0.16, 6, 4).scale(1.2, 0.6, 1).translate(sd * 0.3, 0.22, 0.48).toNonIndexed())]);
    const rayG = new THREE.CircleGeometry(0.5, 4);
    rayG.rotateX(-Math.PI / 2);
    rayG.scale(1.25, 1, 1);
    const rayTail = new THREE.CylinderGeometry(0.004, 0.015, 0.8, 4).rotateX(Math.PI / 2).translate(0, 0, -0.75);
    const rayGeo = mergeGeometries([rayG.toNonIndexed(), rayTail.toNonIndexed()]);
    this.small = {
      jelly: new THREE.InstancedMesh(bell, jellyMat, Math.max(1, M.jellies.length)),
      tent: new THREE.InstancedMesh(tent, jellyMat, Math.max(1, M.jellies.length)),
      crab: new THREE.InstancedMesh(crabG, seaMaterial({ color: 0x9a3a1e, roughness: 0.6, far: 40 }), Math.max(1, M.crabs.length)),
      ray: new THREE.InstancedMesh(rayGeo, seaMaterial({ color: 0x6a6050, kind: 'ray', side: THREE.DoubleSide, roughness: 0.8, far: 70 }), Math.max(1, M.rays.length)),
    };
    for (const m of Object.values(this.small)) {
      m.frustumCulled = false;
      m.count = 0;
      this.group.add(m);
    }
    // the ink: dark clouds
    this.inkMat = new THREE.MeshBasicMaterial({ color: 0x0b0806, transparent: true, opacity: 0.6, depthWrite: false });
    this.inkGeo = new THREE.IcosahedronGeometry(1, 1);
  }

  /**
   * Each frame: the fish near the camera, the sharks, the octopuses, the rest. world.marine from
   * sim/seaLife.js; eye the camera (the world's frame); waves: the sea's significant height.
   */
  update(world, time, dt, eye, waves = 0.3) {
    const M = world?.marine;
    if (world !== this.world || (M && !this.small && M) || (!M && this.small)) {
      this.world = world;
      if (M) this.build(M);
      else this.clear();
    }
    if (!M) return;
    T.value = time;
    WAVE.value = Math.min(1.5, waves);
    const cur = world.sea?.current;
    if (cur) CUR.value.set(cur[0] ?? 0, cur[1] ?? 0);
    const ex = eye?.x ?? 0, ey = eye?.y ?? 0, ez = eye?.z ?? 0;
    const near = (p, r) => !eye || Math.hypot(p[0] - ex, p[1] - ey, p[2] - ez) < r;
    // the fish: the schools and the single ones near enough
    const n = Object.fromEntries(FISH_KINDS.map((k) => [k, 0]));
    const st = this.stats;
    st.calls = st.drawn = st.triangles = 0;
    const m4 = this.m4, q = this.q, e = this.e, v = this.v, s = this.s;
    const FISH_DRAW = this.tier.far, frac = this.tier.frac;
    const hdt = Math.min(0.1, Math.max(0, dt || 0));
    let total = 0;
    for (const S of M.schools) {
      total += S.n;
      if (!near(S.c, FISH_DRAW + S.slotR * Math.max(1, S.spread ?? 1) * 2)) continue;
      const mesh = this.fishMesh[S.species];
      if (!mesh) continue;
      const F = SEA_SPECIES[S.species];
      const len = F.length;
      const vx = S.vel[0], vy = S.vel[1], vz = S.vel[2];
      const sw = mesh.geometry.attributes.aSwim.array;
      let K = this.swim.get(S);
      if (!K) this.swim.set(S, (K = { ph: Float32Array.from({ length: S.n }, (_, i) => ((i * 0.618) % 1) * 6.2832), yaw: new Float32Array(S.n).fill(NaN), bend: new Float32Array(S.n) }));
      // (a lower tier: so many of the school's fish, the same ones each frame)
      const draw = Math.max(1, Math.ceil(S.n * frac));
      for (let i = 0; i < draw; i++) {
        const fx = vx + S.fv[i * 3], fy = vy + S.fv[i * 3 + 1], fz = vz + S.fv[i * 3 + 2];
        const sp = Math.hypot(fx, fz);
        const yaw = sp > 0.05 ? Math.atan2(fx, fz) : S.yaw + Math.sin(i * 2.1) * 0.2;
        e.set(Math.max(-0.6, Math.min(0.6, -Math.atan2(fy, Math.max(sp, 0.3)) * 0.8)), yaw, 0);
        q.setFromEuler(e);
        const k = len * (0.85 + 0.3 * ((i * 0.618) % 1));
        m4.compose(v.set(S.c[0] + S.off[i * 3], S.c[1] + S.off[i * 3 + 1], S.c[2] + S.off[i * 3 + 2]), q, s.set(k, k, k));
        const at = n[S.species]++;
        mesh.setMatrixAt(at, m4);
        // its beat: faster the faster it swims (in body lengths a second), harder as it darts; bent into its turn
        const bl = Math.hypot(sp, fy) / k;
        K.ph[i] = (K.ph[i] + hdt * 6.2832 * Math.min(11, 1.3 + 0.8 * bl)) % 6.2832;
        let turn = 0;
        if (hdt > 0 && K.yaw[i] === K.yaw[i]) turn = Math.atan2(Math.sin(yaw - K.yaw[i]), Math.cos(yaw - K.yaw[i])) / hdt;
        K.yaw[i] = yaw;
        K.bend[i] += (Math.max(-1, Math.min(1, turn * 0.25)) - K.bend[i]) * Math.min(1, hdt * 8);
        sw[at * 3] = K.ph[i];
        sw[at * 3 + 1] = Math.min(1.7, 0.55 + 0.12 * bl);
        sw[at * 3 + 2] = K.bend[i];
      }
    }
    for (const f of M.fish) {
      if (!near(f.p, FISH_DRAW)) continue;
      const mesh = this.fishMesh[f.species];
      if (!mesh) continue;
      const sw = mesh.geometry.attributes.aSwim.array, at = n[f.species];
      sw[at * 3] = (time * (f.mode === 'dart' ? 16 : 5) + (f.seed ?? 0) * 6.2832) % 6.2832;
      sw[at * 3 + 1] = f.dead ? 0 : f.mode === 'dart' ? 1.4 : 0.7;
      sw[at * 3 + 2] = 0;
      e.set(f.dead ? 0 : f.pitch ?? 0, f.yaw ?? 0, f.dead ? Math.PI / 2 : 0);
      q.setFromEuler(e);
      const k = f.length ?? 0.6;
      m4.compose(v.set(...f.p), q, s.set(k, k, k));
      mesh.setMatrixAt(n[f.species]++, m4);
    }
    for (const k of FISH_KINDS) {
      const mesh = this.fishMesh[k];
      if (!mesh) continue;
      mesh.count = n[k];
      mesh.instanceMatrix.needsUpdate = true;
      mesh.geometry.attributes.aSwim.needsUpdate = true;
      if (n[k]) (st.calls += 1), (st.drawn += n[k]), (st.triangles += n[k] * mesh.userData.tris);
    }
    st.fish = total;
    // the sharks
    for (const [a, mesh] of this.sharks) {
      mesh.visible = near(a.p, 160);
      if (!mesh.visible) continue;
      mesh.position.set(...a.p);
      mesh.rotation.set(a.dead ? 0 : a.pitch ?? 0, a.yaw ?? 0, a.dead ? Math.PI : a.roll ?? 0, 'YXZ');
      const L = a.length ?? 2.3;
      mesh.scale.set(L, L, L);
      mesh.material.userData.U.uWag.value = a.dead ? 0 : a.anim === 'dash' ? 0.9 : 0.45;
    }
    // the octopuses
    for (const [o, fig] of this.octopi) {
      fig.root.visible = !o.dead && near(o.p, 50);
      if (!fig.root.visible) continue;
      poseOctopus(fig, o, time);
    }
    // jellyfish, crabs, rays
    const put = (mesh, list, place) => {
      let c = 0;
      for (const it of list) {
        if (!near(it.p, 60) || it.dead && mesh === this.small.crab) continue;
        place(it);
        mesh.setMatrixAt(c++, m4);
      }
      mesh.count = c;
      mesh.instanceMatrix.needsUpdate = true;
    };
    const SM = this.small;
    put(SM.jelly, M.jellies, (j) => {
      const k = SEA_SPECIES.jelly.length * (j.size ?? 1);
      m4.compose(v.set(...j.p), q.identity(), s.set(k, k * 0.8, k));
    });
    put(SM.tent, M.jellies, (j) => {
      const k = SEA_SPECIES.jelly.length * (j.size ?? 1);
      m4.compose(v.set(...j.p), q.identity(), s.set(k, k, k));
    });
    put(SM.crab, M.crabs, (c) => {
      e.set(0, c.yaw ?? 0, 0);
      q.setFromEuler(e);
      const k = SEA_SPECIES.crab.length * (c.size ?? 1);
      const bob = c.anim === 'scuttle' ? 0.004 * Math.sin(time * 30 + (c.seed ?? 0) * 9) : 0;
      m4.compose(v.set(c.p[0], c.p[1] + bob, c.p[2]), q, s.set(k, k, k));
    });
    put(SM.ray, M.rays, (r) => {
      e.set(r.pitch ?? 0, r.yaw ?? 0, r.roll ?? 0);
      q.setFromEuler(e);
      const k = SEA_SPECIES.ray.length * (r.size ?? 1);
      m4.compose(v.set(...r.p), q, s.set(k, k, k));
    });
    SM.ray.material.userData.U.uWag.value = M.rays.some((r) => r.anim === 'flap') ? 2.2 : 1;
    // the ink
    while (this.inks.length < M.inks.length) {
      const m = new THREE.Mesh(this.inkGeo, this.inkMat.clone());
      this.group.add(m);
      this.inks.push(m);
    }
    this.inks.forEach((m, i) => {
      const k = M.inks[i];
      m.visible = !!k;
      if (!k) return;
      m.position.set(...k.p);
      m.scale.setScalar(k.r);
      m.material.opacity = 0.75 * k.a;
    });
  }

  dispose() {
    this.clear();
    this.parent.remove(this.group);
  }
}

/** An octopus: its mantle (a bag behind the head), eyes, eight arms (each a tapered tube of segments curling). */
function octopusFigure() {
  const root = new THREE.Group();
  const mat = seaMaterial({ color: 0xffffff, roughness: 0.75, far: 60 });
  const mantle = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8).scale(1, 1.2, 1.35).translate(0, 0.2, -0.25), mat);
  mantle.scale.setScalar(0.18);
  mantle.position.y = 0.08;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 6), mat);
  head.scale.setScalar(0.13);
  head.position.set(0, 0.07, 0.04);
  const eyeM = new THREE.MeshStandardMaterial({ color: 0xd9c45a, roughness: 0.3 });
  const eyes = [-1, 1].map((sd) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 4), eyeM);
    m.position.set(sd * 0.05, 0.11, 0.07);
    return m;
  });
  root.add(mantle, head, ...eyes);
  const arms = [];
  for (let k = 0; k < 8; k++) {
    const base = new THREE.Group();
    base.position.set(0, 0.04, 0.05);
    base.rotation.y = (k / 8) * Math.PI * 2 + Math.PI / 8;
    let parent = base;
    const segs = [];
    for (let j = 0; j < 6; j++) {
      const r0 = 0.022 * (1 - j / 6.5), r1 = 0.022 * (1 - (j + 1) / 6.5);
      const seg = new THREE.Group();
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, 0.07, 5).rotateZ(-Math.PI / 2).translate(0.035, 0, 0), mat);
      seg.add(m);
      seg.position.x = j ? 0.07 : 0.03;
      parent.add(seg);
      parent = seg;
      segs.push(seg);
    }
    root.add(base);
    arms.push({ base, segs });
  }
  return { root, mat, arms, mantle };
}

/** Its pose: resting, the arms spread and curling slowly; crawling, the arms walking; jetting, the arms trailing together behind the mantle. Its colour. */
function poseOctopus(F, o, t) {
  F.root.position.set(...o.p);
  F.root.rotation.set(0, o.yaw ?? 0, 0);
  const k = 0.85 * (o.size ?? 1);
  F.root.scale.setScalar(k * 1.6);
  F.mat.color.setRGB(...o.color);
  const jet = o.anim === 'jet';
  F.mantle.rotation.x = jet ? -1.2 : -0.25 + 0.05 * Math.sin(t * 1.3);
  F.mantle.scale.setScalar(0.18 * (1 + 0.06 * Math.sin(t * (jet ? 9 : 1.4))));
  F.arms.forEach((A, i) => {
    const ph = t * (o.anim === 'crawl' ? 3 : 0.7) + i * 0.8;
    A.base.rotation.z = jet ? -1.3 : -0.15 + 0.08 * Math.sin(ph);
    A.segs.forEach((s, j) => {
      s.rotation.z = jet ? -0.08 : 0.12 + 0.18 * Math.sin(ph + j * 0.7) + (j > 3 ? 0.25 : 0);
      s.rotation.y = jet ? 0 : 0.1 * Math.sin(ph * 0.7 + j);
    });
  });
}
