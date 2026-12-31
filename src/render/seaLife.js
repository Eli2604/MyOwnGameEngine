import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SEA_SPECIES } from '../files/creatures.js';
import { seaFilesWanted } from '../sim/seaFiles.js';
import { addUnderwater, WATER_UNIFORMS } from './waterSurface.js';
import { WATER_GLSL } from './waterOptics.js';
import { fishGeometry, fishFragment, fishFigure, fishFigureSettled } from './fishLook.js';
import { patchShader } from './shaderPatch.js';
import { tiersOf } from './quality.js';
import { cullDynamic, cullFollow, cullSkinned } from './culling.js';
import { tuft, coralGeometries } from './reefMeshes.js';
import { tuned } from '../rig/rigTuning.js';
import { partFigure, partFigureSettled, partFiguresReady } from './partFigures.js';
import { clipOf, playClip } from '../rig/beastClips.js';

/**
 * Sea life drawn (library/models/seaLife.json; sim/seaLife.js w.marine), all of it under the water's look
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
 *    Each species its own shape and skin (render/fishLook.js: a sardine slim and silver under its
 *    dark blue-green back, a yellowtail snapper's yellow band, a sergeant major's black bars, a
 *    grouper's blotches, a wrasse's green and pink; eyes, rayed fins the light shows through; a
 *    silver flank mirrors the water's light and flashes as the fish rolls into a turn; bluer and
 *    darker the deeper they swim). Rolled into their turns.
 *  - Sharks: a body of revolution with its fins, its tail sweeping (the travelling wave down the
 *    body), grey over white. An octopus: a mantle and eight arms curling, in the colour it has
 *    taken (sim: the bed's, or flushed dark red); its ink a dark cloud spreading and fading. Jelly
 *    fish: a translucent bell pulsing, tentacles trailing; crabs: a shell on legs going sideways;
 *    rays: a flat diamond, its wings rippling.
 */
/**
 * The fish by the quality tier (render/quality.js): far (m: drawn within this of the camera), frac
 * (how many of a school's fish), detail (their meshes: rings along the body, points round it; each
 * species at each tier's detail a variant of its file, render/fishLook.js fishGeometry).
 */
export const FISH_TIERS = tiersOf('fish'); // (render/quality.js: the presets' `fish`)
/**
 * How the fish swim: their rig file's tuning (public/examples/rigs/fish.rig.json, PLAN3 GY part 5): a school fish's beat
 * (beatBase + beatPerLength × its body lengths a second, at most beatMax), how hard it swims (swing…), its bend, roll and
 * pitch into a turn, a lone fish's beat; the body's wave in the vertex shader (wave, sway…, bendSway: uniforms, so the
 * Rig workbench's edit plays at once). Live: tuned().
 */
export const FISH_SWIM = tuned('fish#fish');
const SWIM_U = { uFishWave: { value: 0 }, uFishSway: { value: new THREE.Vector3() }, uFishBend: { value: 0 } };
// (the shark's, the ray's and the jellyfish's numbers in their shaders: sea-creatures.rig.json's shark, ray, jellyfish)
export const SEA_TUNING = { octopus: tuned('sea-creatures#octopus'), shark: tuned('sea-creatures#shark'), jellyfish: tuned('sea-creatures#jellyfish'), crab: tuned('sea-creatures#crab'), ray: tuned('sea-creatures#ray') };
const SHARK_U = { uShark: { value: new THREE.Vector4() } }, RAY_U = { uRay: { value: new THREE.Vector3() } }, JELLY_U = { uJelly: { value: new THREE.Vector3() } };
const seaUniforms = () => {
  const { shark: S, ray: R, jellyfish: J } = SEA_TUNING;
  SHARK_U.uShark.value.set(S.beat, S.wave, S.swayHead, S.swayTail);
  RAY_U.uRay.value.set(R.rippleRate, R.rippleWave, R.rippleAmp);
  JELLY_U.uJelly.value.set(J.pulseRate, J.narrow, J.rise);
};
seaUniforms();
const swimUniforms = () => {
  const F = FISH_SWIM;
  SWIM_U.uFishWave.value = F.wave;
  SWIM_U.uFishSway.value.set(F.swayHead, F.swayTail, F.swayTail2);
  SWIM_U.uFishBend.value = F.bendSway;
};
swimUniforms();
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
function seaMaterial({ color = 0xffffff, roughness = 0.85, metalness = 0, kind = 'none', amp = 0.3, far = 80, fishCols = null, look = null, side = THREE.FrontSide, transparent = false, opacity = 1, vertexColors = false, emissive = 0x000000, wag = 1 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, side, transparent, opacity, vertexColors, emissive, depthWrite: !transparent });
  // (a species' own fish: the sky's reflection kept down, the water's own mirrored instead: render/fishLook.js)
  if (look) m.envMapIntensity = 0.45;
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
    ...(kind === 'fish' ? { ...SWIM_U, ...SHARK_U } : kind === 'ray' ? RAY_U : kind === 'jelly' ? JELLY_U : {}),
  };
  m.userData.U = U;
  if (look) m.customProgramCacheKey = () => `fish-${look}-v1`;
  patchShader(m, 'seaLife:84', (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uSeaT, uWave, uAmp, uFar, uWag;
${kind === 'fish' ? 'uniform float uFishWave, uFishBend;\nuniform vec3 uFishSway;\nuniform vec4 uShark;\n' : kind === 'ray' ? 'uniform vec3 uRay;\n' : kind === 'jelly' ? 'uniform vec3 uJelly;\n' : ''}uniform vec2 uCur;
#ifdef USE_INSTANCING
attribute vec3 aSwim;
#endif
${look ? 'attribute vec4 aFish;\nvarying vec4 vFish;' : ''}
varying vec3 vSeaP;
varying vec3 vSeaL;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vSeaL = position;
${look ? 'vFish = aFish;' : ''}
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
// (its numbers the fish's tuning: fish.rig.json wave, swayHead, swayTail, swayTail2, bendSway)
transformed.x += sin(aSwim.x - position.z * uFishWave) * (uFishSway.x + uFishSway.y * seaTail + uFishSway.z * seaTail * seaTail) * aSwim.y + aSwim.z * seaTail * seaTail * uFishBend;
#elif !defined(USE_SKINNING)
// (a shark: its beat, wave and sway the shark's tuning, uShark; skinned, its spine's bones carry it: sharkWave)
transformed.x += sin(uSeaT * uShark.x * uWag + seaPh - position.z * uShark.y) * (uShark.z + uShark.w * seaTail) * min(uWag, 2.0);
#endif`
    : kind === 'ray'
      ? `// the wings: a ripple out along them (skinned: their bones carry it, raysFigure)
#ifndef USE_SKINNING
float seaWing = abs(position.x);
transformed.y += sin(uSeaT * uRay.x * uWag + seaPh - seaWing * uRay.y) * uRay.z * seaWing * seaWing;
#endif`
      : kind === 'jelly'
        ? `// the bell: pulsing (narrower and taller as it beats)
float seaB = 0.5 + 0.5 * sin(uSeaT * uJelly.x + seaPh);
transformed.xz *= 1.0 - uJelly.y * seaB * smoothstep(-0.2, 0.6, position.y);
transformed.y += uJelly.z * seaB * position.y;`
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
    if (look) {
      // (its own underwater light: render/fishLook.js; the water's optics and the sea's uniforms)
      Object.assign(sh.uniforms, WATER_UNIFORMS);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uWHasSea, uWSeaLevel;\n${WATER_GLSL}`);
      fishFragment(sh, look);
      return;
    }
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
  });
  return m;
}

/* ───────────────────────────── geometry ───────────────────────────── */

// (the shark, the octopus, the jellyfish, the crab and the ray: their file the source, FEAT-200 (PLAN3 GY part 5):
// creatures/sea/sea-creatures/figure.glb, seaCreatureGeometry below)
export const SEA_CREATURES_FIGURE = 'creatures/sea/sea-creatures';
/** A sea creature's geometry from its file (its arrays the figure's, shared): key one of its figure's geometries
 *  (octopusMantle, octopusHead, octopusEye, octopusArm0..5, shark, jellyBell, jellyTentacles, crab, ray). */
function seaCreatureGeometry(fig, key) {
  const G = fig.geometries[key];
  const g = new THREE.BufferGeometry();
  for (const [n, A] of Object.entries(G.attributes)) g.setAttribute(n, new THREE.BufferAttribute(A.array, A.itemSize, A.normalized));
  if (G.index) g.setIndex(new THREE.BufferAttribute(G.index.array, 1));
  return g;
}
/** Whether the sea life M has any of the creatures the file draws. */
const hasCreatures = (M) => !!(M?.sharks?.length || M?.octopi?.length || M?.jellies?.length || M?.crabs?.length || M?.rays?.length);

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

/* ───────────────────────────── the renderer ───────────────────────────── */

const FISH_KINDS = ['sardine', 'snapper', 'damsel', 'grouper', 'wrasse'];
const CORAL_TONES = [
  [0.95, 0.3, 0.45],
  [0.98, 0.5, 0.2],
  [0.62, 0.32, 0.86],
  [0.99, 0.76, 0.22],
  [0.92, 0.18, 0.16],
  [0.96, 0.87, 0.72],
  [0.85, 0.2, 0.5],
  [0.24, 0.72, 0.68],
];

export class SeaLifeRenderer {
  constructor(parent) {
    this.parent = parent;
    this.group = new THREE.Group();
    this.group.name = 'seaLife';
    parent.add(this.group);
    this.world = null;
    this.version = -1;
    this.laid = 0; // (the sea life laid out again: sim/seaLife.js spawnNear)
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
    const t = FISH_TIERS[preset?.name] ?? FISH_TIERS.high;
    const remesh = t.detail !== this.tier.detail;
    this.tier = t;
    for (const m of Object.values(this.fishMesh)) {
      m.material.userData.U.uFar.value = this.tier.far + 5;
      if (!remesh) continue;
      // (the fish's meshes at the tier's detail: the same room, its swim attribute kept)
      const g = fishGeometry(m.geometry.userData.kind, t.detail);
      if (!g) continue;
      g.setAttribute('aSwim', m.geometry.attributes.aSwim);
      m.geometry.dispose();
      m.geometry = g;
      m.userData.tris = g.index.count / 3;
    }
  }

  /** The fishes' figure read, when the world has fish (main.js sceneReady's files: render/fishLook.js FISH_FIGURE); the sea
   *  creatures' (SEA_CREATURES_FIGURE), when it has a shark, an octopus, a jellyfish, a crab or a ray. */
  filesReady(world) {
    // (what its areas will lay out too, not only what is laid: a near-only area's life asked for from the start, FEAT-223)
    const M = world?.marine, W = seaFilesWanted(world);
    const fish = W.fish || !!(M?.schools?.length || M?.fish?.length), creatures = W.creatures || hasCreatures(M);
    return (!fish || fishFigureSettled()) && (!creatures || (partFigure(SEA_CREATURES_FIGURE), partFigureSettled(SEA_CREATURES_FIGURE)));
  }

  clear() {
    for (const o of [...this.group.children]) {
      this.group.remove(o);
      o.traverse?.((c) => {
        c.geometry?.dispose();
        c.material?.dispose?.();
        c.skeleton?.dispose?.();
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
    const geo = { kelp: kelpGeometry(), wrack: bladeClump(6, 0.1, 1.0), seagrass: tuft(0) }; // (seagrass: the reef's own tufts of narrow blades, render/reefMeshes.js)
    const mats = {
      kelp: seaMaterial({ color: 0x8f7a2c, kind: 'plant', amp: 0.18, far: 90, side: THREE.DoubleSide, roughness: 0.7, emissive: 0x120e04 }),
      wrack: seaMaterial({ color: 0x9a8a3c, kind: 'plant', amp: 0.12, far: 45, side: THREE.DoubleSide, emissive: 0x141006 }),
      seagrass: seaMaterial({ color: 0xffffff, vertexColors: true, kind: 'plant', amp: 0.2, far: 45, side: THREE.DoubleSide, emissive: 0x0c1406 }),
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
    // (the reef's own shapes, render/reefMeshes.js: 0 a staghorn, 1 a brain coral, 2 a sea fan; seen from both sides)
    const coralMat = seaMaterial({ color: 0xffffff, vertexColors: true, kind: 'none', roughness: 0.85, far: 60, side: THREE.DoubleSide });
    const reefCoral = coralGeometries();
    for (const form of [0, 1, 2]) {
      const g = reefCoral[['staghorn', 'brain', 'fan'][form]][0];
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
      // (each species its own shape and skin, as finely as the tier draws them: render/fishLook.js)
      const g = fishGeometry(k, this.tier.detail ?? 1);
      const mat = seaMaterial({ kind: 'fish', far: this.tier.far + 5, side: THREE.DoubleSide, look: k });
      g.setAttribute('aSwim', new THREE.InstancedBufferAttribute(new Float32Array(need[k] * 3), 3).setUsage(THREE.DynamicDrawUsage));
      const mesh = new THREE.InstancedMesh(g, mat, need[k]);
      mesh.userData.tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
      cullDynamic(mesh, { pad: 0.5 }); // (placed every frame; the tail's wag in the shader)
      mesh.count = 0;
      this.group.add(mesh);
      this.fishMesh[k] = mesh;
    }
    // sharks, octopuses: meshes of their own
    // (their geometries their file's: creatures/sea/sea-creatures, read before this is built; an empty figure where none is)
    const fig = partFigure(SEA_CREATURES_FIGURE) ?? { geometries: {} };
    const fileGeo = (k) => seaCreatureGeometry(fig, k);
    this.sharkGeo = M.sharks.length ? fileGeo('shark') : null;
    // (a shark skinned on its spine's bones: sharkFigure; one geometry for them all)
    this.sharkSkin = M.sharks.length ? sharkSkinGeometry(this.sharkGeo) : null;
    for (const a of M.sharks) {
      const mat = seaMaterial({ kind: 'fish', vertexColors: true, roughness: 0.55, far: 200 });
      const mesh = sharkFigure(this.sharkSkin, mat, a.seed ?? 0);
      mesh.castShadow = true;
      this.group.add(mesh.userData.F.root);
      this.sharks.set(a, mesh);
    }
    for (const o of M.octopi) {
      const F = octopusFigure(fileGeo);
      this.group.add(F.root);
      this.octopi.set(o, F);
    }
    // jellyfish, crabs: instanced (many and small: a draw for all of a kind; a skeleton each would be a draw each, and
    // a jellyfish's pulse is its bell's swell, a crab's file has no legs of their own to move); the rays: their wings
    // on bones, all of them one skinned mesh (raysFigure: one draw, as instanced)
    const ofFile = (k) => (fig.geometries[k] ? fileGeo(k) : new THREE.BufferGeometry());
    const bell = ofFile('jellyBell'), tent = ofFile('jellyTentacles');
    const jellyMat = seaMaterial({ color: 0xd8e4f0, kind: 'jelly', transparent: true, opacity: 0.45, roughness: 0.2, emissive: 0x1a2430, side: THREE.DoubleSide, far: 60 });
    const crabG = ofFile('crab'), rayGeo = ofFile('ray');
    this.small = {
      jelly: new THREE.InstancedMesh(bell, jellyMat, Math.max(1, M.jellies.length)),
      tent: new THREE.InstancedMesh(tent, jellyMat, Math.max(1, M.jellies.length)),
      crab: new THREE.InstancedMesh(crabG, seaMaterial({ color: 0x9a3a1e, roughness: 0.6, far: 40 }), Math.max(1, M.crabs.length)),
    };
    for (const m of Object.values(this.small)) {
      cullDynamic(m, { pad: 0.5 });
      m.count = 0;
      this.group.add(m);
    }
    this.rays = raysFigure(rayGeo, seaMaterial({ color: 0x6a6050, kind: 'ray', side: THREE.DoubleSide, roughness: 0.8, far: 70 }), M.rays);
    this.group.add(this.rays.root);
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
    // (built again when the sea life changed: a painted reef's laid out or taken away near the eye, sim/seaLife.js spawnNear)
    // (the fishes' meshes are their file's: built once it is read, a frame or more after the scene's start in a page)
    if (M && (M.schools.length || M.fish.length) && !fishFigure()) return;
    if (hasCreatures(M) && !partFigure(SEA_CREATURES_FIGURE)) return;
    if (world !== this.world || (M && !this.small && M) || (!M && this.small) || (M && (M.laid ?? 0) !== this.laid)) {
      this.world = world;
      this.laid = M?.laid ?? 0;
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
    const SW = FISH_SWIM;
    swimUniforms();
    seaUniforms();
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
        // (rolled into its turn: its flank tips up to the light and flashes)
        e.set(Math.max(-SW.pitchMax, Math.min(SW.pitchMax, -Math.atan2(fy, Math.max(sp, 0.3)) * SW.pitchGain)), yaw, -K.bend[i] * SW.rollPerBend);
        q.setFromEuler(e);
        const k = len * (1 - SW.sizeVary / 2 + SW.sizeVary * ((i * 0.618) % 1));
        m4.compose(v.set(S.c[0] + S.off[i * 3], S.c[1] + S.off[i * 3 + 1], S.c[2] + S.off[i * 3 + 2]), q, s.set(k, k, k));
        const at = n[S.species]++;
        mesh.setMatrixAt(at, m4);
        // its beat: faster the faster it swims (in body lengths a second), harder as it darts; bent into its turn
        const bl = Math.hypot(sp, fy) / k;
        K.ph[i] = (K.ph[i] + hdt * 6.2832 * Math.min(SW.beatMax, SW.beatBase + SW.beatPerLength * bl)) % 6.2832;
        let turn = 0;
        if (hdt > 0 && K.yaw[i] === K.yaw[i]) turn = Math.atan2(Math.sin(yaw - K.yaw[i]), Math.cos(yaw - K.yaw[i])) / hdt;
        K.yaw[i] = yaw;
        K.bend[i] += (Math.max(-1, Math.min(1, turn * SW.turnBend)) - K.bend[i]) * Math.min(1, hdt * SW.bendRate);
        sw[at * 3] = K.ph[i];
        sw[at * 3 + 1] = Math.min(SW.swingMax, SW.swingBase + SW.swingPerLength * bl);
        sw[at * 3 + 2] = K.bend[i];
      }
    }
    for (const f of M.fish) {
      if (!near(f.p, FISH_DRAW)) continue;
      const mesh = this.fishMesh[f.species];
      if (!mesh) continue;
      const sw = mesh.geometry.attributes.aSwim.array, at = n[f.species];
      sw[at * 3] = (time * (f.mode === 'dart' ? SW.dartBeat : SW.cruiseBeat) + (f.seed ?? 0) * 6.2832) % 6.2832;
      sw[at * 3 + 1] = f.dead ? 0 : f.mode === 'dart' ? SW.dartSwing : SW.cruiseSwing;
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
      // (placed by its root: its skin under it keeps its own matrices' update, view.js lazyMatrices)
      const root = mesh.userData.F.root;
      root.visible = near(a.p, 160);
      if (!root.visible) continue;
      root.position.set(...a.p);
      root.rotation.set(a.dead ? 0 : a.pitch ?? 0, a.yaw ?? 0, a.dead ? Math.PI : a.roll ?? 0, 'YXZ');
      const L = a.length ?? 2.3;
      root.scale.set(L, L, L);
      const wag = a.dead ? 0 : a.anim === 'dash' ? SEA_TUNING.shark.wagDash : SEA_TUNING.shark.wagCruise;
      mesh.material.userData.U.uWag.value = wag;
      // (its tail's wave down its spine's bones, by its beat's phase run on as it swims; a clip by keys over it)
      sharkWave(mesh.userData.F, a, wag, time, dt);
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
      const bob = c.anim === 'scuttle' ? SEA_TUNING.crab.scuttleBob * Math.sin(time * SEA_TUNING.crab.scuttleRate + (c.seed ?? 0) * 9) : 0;
      m4.compose(v.set(c.p[0], c.p[1] + bob, c.p[2]), q, s.set(k, k, k));
    });
    // the rays: each on its own bones in the one skinned mesh, its wings' ripple by its own phase (a hidden one's bones
    // drawn to nothing)
    M.rays.forEach((r, i) => {
      const F = this.rays.rays[i];
      if (!F) return;
      const show = near(r.p, 60) && !r.dead;
      F.root.visible = show;
      if (!show) return void F.root.scale.setScalar(1e-6);
      const k = SEA_SPECIES.ray.length * (r.size ?? 1);
      F.root.position.set(r.p[0], r.p[1], r.p[2]);
      F.root.rotation.set(r.pitch ?? 0, r.yaw ?? 0, r.roll ?? 0, 'YXZ');
      F.root.scale.setScalar(k);
      rayWave(F, r, time, dt);
    });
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

/**
 * A shark (FEAT-208, PLAN3 HM: a skeleton, skinned): a bone every so far down its spine (SHARK_BONES, spine0 at the
 * snout … at the tail's tip), each vertex on the two either side of it by how far along it is, so the wave its bones are
 * moved by runs smoothly down its body. Its tail's wave was the vertex shader's at the world's time and a phase hashed
 * from where it was (so it jumped as it swam); now its bones carry it (sharkWave), by its beat's phase run on as it
 * swims (F.phase, rad), the same wave, sway and beat (its tuning: sea-creatures.rig.json shark). Its bones keyable: a
 * clip by keys saved under species:shark plays over the wave (rig/beastClips.js playClip).
 */
export const SHARK_BONES = 12;
const SHARK_Z = [0.5, -0.62]; // (its snout's and its tail's tip's z in its unit frame)
const sharkBoneZ = (k) => SHARK_Z[0] + ((SHARK_Z[1] - SHARK_Z[0]) * k) / (SHARK_BONES - 1);
/** Its geometry on its spine's bones (each vertex on the two either side of its z). */
function sharkSkinGeometry(g) {
  const c = g.clone(), P = c.attributes.position, n = P.count;
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) {
    const u = Math.min(SHARK_BONES - 1 - 1e-6, Math.max(0, ((P.getZ(v) - SHARK_Z[0]) / (SHARK_Z[1] - SHARK_Z[0])) * (SHARK_BONES - 1)));
    const k = Math.floor(u), f = u - k;
    si[v * 4] = k;
    si[v * 4 + 1] = k + 1;
    sw[v * 4] = 1 - f;
    sw[v * 4 + 1] = f;
  }
  c.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  c.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  c.computeBoundingSphere();
  return c;
}
/** A shark's mesh on its own skeleton (its bones its mesh's children, at their places down its spine), in a group of its own (F.root: placed in the world). */
function sharkFigure(geo, mat, seed = 0) {
  const bones = Array.from({ length: SHARK_BONES }, (_, k) => {
    const b = new THREE.Bone();
    b.name = `spine${k}`;
    b.position.z = sharkBoneZ(k);
    b.userData.rest = b.position.clone();
    return b;
  });
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.add(...bones);
  mesh.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones, bones.map((b) => new THREE.Matrix4().makeTranslation(0, 0, -b.position.z)));
  mesh.bind(skeleton, new THREE.Matrix4());
  // (its bounds: its rest's, as wide again as its tail swings)
  mesh.boundingSphere = geo.boundingSphere.clone();
  mesh.boundingSphere.radius += 0.2;
  const b = Object.fromEntries(bones.map((o) => [o.name, o]));
  const root = new THREE.Group();
  root.add(mesh);
  mesh.userData.F = { root, bones, b, clipKey: 'species:shark', phase: 0, ph: (((seed * 7.31) % 1) + 1) % 1 * 2 * Math.PI, gait: null };
  return mesh;
}
/** Its tail's wave down its bones now (its beat's phase run on by dt), then a clip by keys over it. */
function sharkWave(F, a, wag, t, dt) {
  const S = SEA_TUNING.shark;
  F.ph = (F.ph + (dt || 0) * S.beat * wag) % (2 * Math.PI);
  const amp = Math.min(wag, 2);
  for (const o of F.bones) {
    const z = o.position.z;
    const x = (Math.min(1, Math.max(0, (z - 0.35) / (-0.5 - 0.35))));
    const tail = x * x * (3 - 2 * x);
    o.position.x = Math.sin(F.ph - z * S.wave) * (S.swayHead + S.swayTail * tail) * amp;
    o.quaternion.identity();
    o.userData.rest.copy(o.position);
  }
  F.phase = F.ph / (2 * Math.PI);
  F.gait = a.anim === 'dash' ? 'dash' : 'swim';
  const K = clipOf(F, a.anim ?? 'swim');
  if (K) playClip(F, K, t, null);
}

/**
 * The rays (FEAT-208, PLAN3 HM: skeletons, skinned): a bone every so far out along each wing (RAY_SEGS a side, the
 * middle's shared: ray<k>, wingL<j>, wingR<j>), each vertex on the two either side of how far out it is; every ray of the
 * sea in one skinned mesh (its copy of the geometry on its own bones, under its own root: one draw, as the instanced
 * one was). Its wings' ripple was the vertex shader's at the world's time and a phase hashed from where it was (it
 * jumped as it swam); now its bones carry it (rayWave: the same ripple, rate and wave, its tuning: sea-creatures.rig.json
 * ray), by its own phase run on as it swims, faster flapping. A clip by keys saved under species:ray plays over it.
 */
export const RAY_SEGS = 6;
const RAY_HALF = 0.625; // (its wings' half span, its unit frame)
const rayBoneX = (j) => (j / RAY_SEGS) * RAY_HALF;
function raysFigure(geo, mat, list) {
  const n = Math.max(1, list.length), P = geo.attributes.position, nv = P.count, B = 2 * RAY_SEGS + 1;
  const g = new THREE.BufferGeometry();
  for (const [k, A] of Object.entries(geo.attributes)) {
    const out = new Float32Array(A.array.length * n);
    for (let r = 0; r < n; r++) out.set(A.array, r * A.array.length);
    g.setAttribute(k, new THREE.BufferAttribute(out, A.itemSize));
  }
  if (geo.index) {
    const I = geo.index.array, out = new (nv * n > 65535 ? Uint32Array : Uint16Array)(I.length * n);
    for (let r = 0; r < n; r++) for (let i = 0; i < I.length; i++) out[r * I.length + i] = I[i] + r * nv;
    g.setIndex(new THREE.BufferAttribute(out, 1));
  }
  const si = new Uint16Array(nv * n * 4), sw = new Float32Array(nv * n * 4);
  for (let r = 0; r < n; r++)
    for (let v = 0; v < nv; v++) {
      const x = P.getX(v), u = Math.min(RAY_SEGS - 1e-6, (Math.abs(x) / RAY_HALF) * RAY_SEGS), j = Math.floor(u), f = u - j;
      // (bone 0 the middle, 1..RAY_SEGS out along the left wing (+x), the rest along the right)
      const at = (jj) => r * B + (jj === 0 ? 0 : x > 0 ? jj : RAY_SEGS + jj);
      const o = (r * nv + v) * 4;
      (si[o] = at(j)), (si[o + 1] = at(j + 1)), (sw[o] = 1 - f), (sw[o + 1] = f);
    }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  const mesh = new THREE.SkinnedMesh(g, mat);
  const bones = [], rays = [];
  for (let r = 0; r < n; r++) {
    const root = new THREE.Object3D();
    root.scale.setScalar(1e-6);
    mesh.add(root);
    const own = Array.from({ length: B }, (_, i) => {
      const b = new THREE.Bone();
      const j = i <= RAY_SEGS ? i : i - RAY_SEGS;
      b.name = i === 0 ? 'ray0' : i <= RAY_SEGS ? `wingL${j}` : `wingR${j}`;
      b.position.x = b.userData.x0 = i === 0 ? 0 : i <= RAY_SEGS ? rayBoneX(j) : -rayBoneX(j);
      b.userData.rest = b.position.clone();
      root.add(b);
      return b;
    });
    bones.push(...own);
    rays.push({ root, bones: own, b: Object.fromEntries(own.map((o) => [o.name, o])), clipKey: 'species:ray', species: 'ray', phase: 0, ph: (((list[r]?.seed ?? r * 0.37) * 7.31) % 1) * 2 * Math.PI, gait: null });
  }
  // (each bone's rest: its place on its ray, the ray's root at the origin)
  const skeleton = new THREE.Skeleton(bones, bones.map((b) => new THREE.Matrix4().makeTranslation(-b.position.x, 0, 0)));
  mesh.bind(skeleton, new THREE.Matrix4());
  mesh.castShadow = true;
  cullSkinned(mesh, { pad: 0.4 });
  const root = new THREE.Group();
  root.add(mesh);
  return { root, mesh, rays };
}
/** A ray's wings' ripple down its bones now (its phase run on by dt, faster flapping), then a clip by keys over it. */
function rayWave(F, r, t, dt) {
  const R = SEA_TUNING.ray, wag = r.anim === 'flap' ? R.wagFlap : R.wagCruise;
  F.ph = (F.ph + (dt || 0) * R.rippleRate * wag) % (2 * Math.PI);
  for (const o of F.bones) {
    const x = Math.abs(o.userData.x0);
    o.position.set(o.userData.x0, Math.sin(F.ph - x * R.rippleWave) * R.rippleAmp * x * x, 0);
    o.quaternion.identity();
    o.userData.rest.copy(o.position);
  }
  F.phase = F.ph / (2 * Math.PI);
  F.gait = r.anim === 'flap' ? 'flap' : 'swim';
  const K = clipOf(F, r.anim ?? 'swim');
  if (K) playClip(F, K, t, null);
}

/**
 * An octopus (FEAT-208, PLAN3 HM: a skeleton, skinned): its mantle (a bag behind the head), eyes, eight arms (each a
 * tapered tube of six segments curling). Its parts are bones (the mantle, the head, the eyes, each arm's base and its
 * segments down it, arm<i>_<j>) and its skin two meshes on them: its body and arms (one material, its colour) and its
 * eyes. The geometry the same for every octopus (its file's: octopusMantle, octopusHead, octopusEye, octopusArm0..5,
 * each part on its bone), made once (octopusSkin). Was a mesh for the mantle, the head and each eye and an instanced
 * mesh a segment along the arms (10 draws an octopus; 2 now). Its bones posed by code (poseOctopus), a clip by keys
 * over them (rig/beastClips.js playClip; its arms as chains: ikHandles), saved under species:octopus.
 */
export const OCTO_BONES = ['mantle', 'head', 'eye0', 'eye1', ...Array.from({ length: 48 }, (_, n) => `arm${n % 8}_${n >> 3}`)];
let OCTO_SKIN = null;
/** The octopus's skin, shared: { body, eyes } geometries, each vertex on its bone (OCTO_BONES' order: an arm's segment j of arm i at 4 + 8j + i). */
function octopusSkin(geo) {
  if (OCTO_SKIN?.geo === geo) return OCTO_SKIN;
  const on = (g, bone) => {
    const c = g.clone();
    const n = c.attributes.position.count;
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let v = 0; v < n; v++) (si[v * 4] = bone), (sw[v * 4] = 1);
    c.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    c.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    return c;
  };
  const segs = Array.from({ length: 6 }, (_, j) => geo(`octopusArm${j}`));
  const body = [on(geo('octopusMantle'), 0), on(geo('octopusHead'), 1)];
  for (let j = 0; j < 6; j++) for (let i = 0; i < 8; i++) body.push(on(segs[j], 4 + 8 * j + i));
  const eye = geo('octopusEye');
  OCTO_SKIN = { geo, body: mergeGeometries(body), eyes: mergeGeometries([on(eye, 2), on(eye, 3)]) };
  return OCTO_SKIN;
}
function octopusFigure(geo) {
  const root = new THREE.Group();
  const mat = seaMaterial({ color: 0xffffff, roughness: 0.75, far: 60 });
  const bone = (name, parent) => {
    const b = new THREE.Bone();
    b.name = name;
    parent.add(b);
    return b;
  };
  const mantle = bone('mantle', root);
  mantle.scale.setScalar(0.18);
  mantle.position.y = 0.08;
  const head = bone('head', root);
  head.scale.setScalar(0.13);
  head.position.set(0, 0.07, 0.04);
  const eyes = [-1, 1].map((sd, i) => {
    const e = bone(`eye${i}`, root);
    e.position.set(sd * 0.05, 0.11, 0.07);
    return e;
  });
  const arms = [];
  const segBones = [];
  for (let k = 0; k < 8; k++) {
    const base = bone(`arm${k}`, root);
    base.position.set(0, 0.04, 0.05);
    base.rotation.y = (k / 8) * Math.PI * 2 + Math.PI / 8;
    let parent = base;
    const segs = [];
    for (let j = 0; j < 6; j++) {
      const seg = bone(`arm${k}_${j}`, parent);
      seg.position.x = j ? 0.07 : 0.03;
      parent = seg;
      segs.push(seg);
    }
    arms.push({ base, segs });
    segBones.push(segs);
  }
  // (its skeleton in OCTO_BONES' order: an arm's segment j of arm i at 4 + 8j + i, as its skin's vertices are)
  const list = [mantle, head, ...eyes];
  for (let j = 0; j < 6; j++) for (let i = 0; i < 8; i++) list.push(segBones[i][j]);
  const skeleton = new THREE.Skeleton(list, list.map(() => new THREE.Matrix4()));
  const S = octopusSkin(geo);
  const eyeM = new THREE.MeshStandardMaterial({ color: 0xd9c45a, roughness: 0.3 });
  const meshes = [new THREE.SkinnedMesh(S.body, mat), new THREE.SkinnedMesh(S.eyes, eyeM)];
  for (const m of meshes) {
    m.bind(skeleton, new THREE.Matrix4());
    // (a sphere of 1 m round the octopus: its arms reach ~0.45 of its frame, scaled 1.36 × its size; render/culling.js)
    cullFollow(m, root, 1);
    root.add(m);
  }
  // (its bones for a clip by keys, its arms as chains: rig/beastClips.js bonesOf, ikHandles)
  const b = { mantle, head };
  for (let k = 0; k < 8; k++) arms[k].segs.forEach((s, j) => (b[`arm${k}_${j}`] = s));
  return { root, mat, arms, mantle, skeleton, meshes, b, clipKey: 'species:octopus', phase: 0, gait: null };
}

/**
 * Its pose: resting, the arms spread and curling slowly; crawling, the arms walking; jetting, the arms trailing together
 * behind the mantle. Its colour. Then a clip by keys saved for its act (rest, crawl, jet) over it, a cyclic one by its
 * arms' wave's phase (F.phase: the crawl's or the rest's, as the code moves them).
 */
function poseOctopus(F, o, t) {
  const T = SEA_TUNING.octopus;
  F.root.position.set(...o.p);
  F.root.rotation.set(0, o.yaw ?? 0, 0);
  const k = 0.85 * (o.size ?? 1);
  F.root.scale.setScalar(k * 1.6);
  F.mat.color.setRGB(...o.color);
  const jet = o.anim === 'jet';
  F.mantle.rotation.x = jet ? T.jetTilt : T.mantleTilt + T.mantleNod * Math.sin(t * T.mantleNodRate);
  F.mantle.scale.setScalar(0.18 * (1 + T.breathe * Math.sin(t * (jet ? T.jetBreatheRate : T.breatheRate))));
  const rate = o.anim === 'crawl' ? T.crawlRate : T.restRate;
  F.arms.forEach((A, i) => {
    const ph = t * rate + i * T.armPhase;
    A.base.rotation.z = jet ? T.jetLift : T.armLift + T.armSwing * Math.sin(ph);
    A.segs.forEach((s, j) => {
      s.rotation.z = jet ? T.jetCurl : T.curl + T.curlWave * Math.sin(ph + j * T.curlStep) + (j > 3 ? T.tipCurl : 0);
      s.rotation.y = jet ? 0 : T.sway * Math.sin(ph * T.swayRate + j);
    });
  });
  // (a clip by keys over it: its act's, a cyclic one by the arms' wave's phase)
  F.phase = (((t * rate) / (2 * Math.PI)) % 1 + 1) % 1;
  F.gait = o.anim === 'crawl' ? 'crawl' : null;
  const K = clipOf(F, o.anim ?? 'rest');
  if (K) playClip(F, K, t, null);
}

/**
 * A shark, an octopus or a ray alone, for the Rig's stand-in (FEAT-208, PLAN3 HM; rig/creatureStandIns.js): its figure
 * as the sea builds it (its file's geometry, its skeleton), held still in place and posed by its act on the spot (its
 * wave by its beat's phase, a clip saved under its species over it, as in the sea). kind 'shark' | 'octopus' | 'ray'.
 * → { F, root, tall, pose(anim, t, dt) } (F: what its clips by keys move, rig/beastClips.js).
 */
export async function seaStandIn(kind) {
  await partFiguresReady([SEA_CREATURES_FIGURE]);
  const fig = partFigure(SEA_CREATURES_FIGURE) ?? { geometries: {} };
  const fileGeo = (k) => seaCreatureGeometry(fig, k);
  if (kind === 'shark') {
    const mesh = sharkFigure(sharkSkinGeometry(fileGeo('shark')), seaMaterial({ kind: 'fish', vertexColors: true, roughness: 0.55, far: 200 }));
    mesh.castShadow = true;
    const F = mesh.userData.F, L = SEA_SPECIES.shark.length;
    F.root.scale.setScalar(L);
    F.root.position.y = 0.5;
    const pose = (anim, t, dt) => {
      const wag = anim === 'dead' ? 0 : anim === 'dash' ? SEA_TUNING.shark.wagDash : SEA_TUNING.shark.wagCruise;
      F.root.rotation.set(0, 0, anim === 'dead' ? Math.PI : 0);
      sharkWave(F, { anim }, wag, t, dt);
    };
    return { F, root: F.root, tall: 0.6 * L, pose };
  }
  if (kind === 'octopus') {
    const F = octopusFigure(fileGeo);
    const o = { p: [0, 0, 0], yaw: 0, size: 1, color: SEA_SPECIES.octopus.base, anim: 'rest' };
    const pose = (anim, t) => poseOctopus(F, ((o.anim = anim), o), t);
    return { F, root: F.root, tall: 0.5, pose };
  }
  if (kind === 'ray') {
    const R = raysFigure(fileGeo('ray'), seaMaterial({ color: 0x6a6050, kind: 'ray', side: THREE.DoubleSide, roughness: 0.8, far: 70 }), [{ seed: 0 }]);
    const F = R.rays[0], k = SEA_SPECIES.ray.length;
    F.root.scale.setScalar(k);
    F.root.position.y = 0.3;
    // (its own root what its clips move: its bones under it, the skinned mesh R.root's)
    const pose = (anim, t, dt) => rayWave(F, { anim }, t, dt);
    return { F, root: R.root, tall: 0.4 * k, pose };
  }
  return null;
}
