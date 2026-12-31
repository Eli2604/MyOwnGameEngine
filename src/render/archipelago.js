import * as THREE from 'three';
import { makeArchipelago } from '../world/gen/terrain/archipelago.js';
import { PATTERN_UNIFORMS, PHOTO_GLSL, PHOTO, photoAtlas } from './patterns.js';
import { addUnderwater } from './waterSurface.js';
import { patchShader } from './shaderPatch.js';
import { cullStatic } from './culling.js';

/**
 * The island group round the zone you are in (world/gen/terrain/archipelago.js), drawn: the sea
 * floor and the other islands as one terrain, from the zone out to the horizon. Its
 * depth also goes to the sea (render/ocean.js) as a map, so the water over the reefs and
 * lagoons is light and clear, deep blue over the deep floor, and the waves break on
 * the other islands' shores.
 *
 *  - under water: sand (photographed), coral heads on the reefs, seen through the water
 *    (render/waterSurface.js addUnderwater: red going first, bluer and darker deeper, caustics);
 *  - on land: beaches, then grass and forest (darker, rough), rock where it is steep or
 *    high, bare rock and ash on the volcanic cones.
 *
 * Inside the simulated zone the voxels are the ground: the terrain is not drawn there.
 */
const A_NOISE = /* glsl */ `
float aHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float aNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(aHash(i), aHash(i + vec2(1.0, 0.0)), u.x), mix(aHash(i + vec2(0.0, 1.0)), aHash(i + vec2(1.0, 1.0)), u.x), u.y);
}`;

/** Snow on the islands round the scene (0..1: as much of the scene's ground as is covered; render/snow.js). */
export const SNOW_COVER = { uSnowCover: { value: 0 } };

export class ArchipelagoRenderer {
  constructor(root) {
    this.root = root;
    this.mesh = null;
  }

  /**
   * spec: the scenario's archipelago; origin: the zone's place in the shared sea; world:
   * the zone's world. Returns { depthTex, box } for the sea (or null).
   */
  set(spec, origin, world) {
    if (this.mesh) {
      this.root.remove(this.mesh);
      this.mesh.geometry.dispose(); // (its material kept: this.mat)
      this.mesh = null;
    }
    if (!spec || !origin || !world.sea) return null;
    // (its heights sampled round the zone: built ahead a few ms a frame when it is the area you are walking
    // into, prepare and pump; else here and now: PLAN3 FS)
    const key = archKey(origin, world, spec);
    // (kept after it is used, the last three: walking back over the border the area left's heights are there; taken
    // out they were sampled again in the crossing's frame, 330-480 ms on the Fantasy isle; PLAN3 GF)
    let data = this.ready?.get(key);
    if (data) {
      this.ready.delete(key);
      this.ready.set(key, data);
    } else {
      const gen = archData(spec, origin, world);
      let r;
      do r = gen.next();
      while (!r.done);
      data = r.value;
      (this.ready ??= new Map()).set(key, data);
      while (this.ready.size > 3) this.ready.delete(this.ready.keys().next().value);
    }
    const { pos, D, R, cx, cz } = data;
    const [sx, , sz] = world.size;
    const sea = world.sea.level;
    // (made ahead with its heights where it was: pump)
    const g = (data.geo ??= archGeometry(pos)); // (kept with its heights: drawn again when this zone is again)
    // the zone's own box: the voxels are the ground there (a ship: open water)
    // (for an island: its voxel terrain, as the scenario gives it in spec.zones)
    const own = (spec.zones ?? []).find((q) => q.box[0] - origin[0] >= -0.5 && q.box[2] - origin[0] <= sx + 0.5 && q.box[1] - origin[2] >= -0.5 && q.box[3] - origin[2] <= sz + 0.5);
    // (a ship: the sea floor runs on under its hull, none of it is cut out)
    const [x0, z0, x1, z1] = world.sea.box[2] - world.sea.box[0] > 0.01 ? [0, 0, 0, 0] : own ? [own.box[0] - origin[0], own.box[1] - origin[2], own.box[2] - origin[0], own.box[3] - origin[2]] : [0, 0, sx, sz];
    // (one material for every zone, its uniforms set for each: made new at each change of zone and the old one
    // disposed, its program was let go and compiled again, linked at its first draw after a crossing (90-120 ms
    // on D3D); PLAN3 GF)
    if (!this.mat) {
    const U = (this.U = {
      ...SNOW_COVER,
      uSea: { value: 0 },
      uZone: { value: new THREE.Vector4(0, 0, 0, 0) },
      // (the area beside drawn in full: its own ground there too, not this over it: setOther, PLAN3 FS)
      uZone2: (this.uZone2 = { value: new THREE.Vector4(0, 0, 0, 0) }),
    });
    const m = (this.mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 }));
    patchShader(m, 'archipelago:98', (sh) => {
      photoAtlas();
      Object.assign(sh.uniforms, PATTERN_UNIFORMS, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vAW;\nvarying vec3 vAN;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvAW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvAN = normalize(mat3(modelMatrix) * objectNormal);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vAW;\nvarying vec3 vAN;\nuniform float uSea;\nuniform float uSnowCover;\nuniform vec4 uZone; uniform vec4 uZone2;\nvec3 aLocal;\n${A_NOISE}\n${PHOTO_GLSL}`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
aLocal = vAW;
// the zone itself: its voxels are the ground there
if (vAW.x > uZone.x && vAW.x < uZone.z && vAW.z > uZone.y && vAW.z < uZone.w) discard;
if (vAW.x > uZone2.x && vAW.x < uZone2.z && vAW.z > uZone2.y && vAW.z < uZone2.w) discard;
float ht = vAW.y - uSea; // above (+) or below (-) the sea
vec3 N = normalize(vAN);
float steep = 1.0 - N.y;
vec3 Pp = vAW;
float on = uPhotoOn;
vec3 sandC = vec3(0.62, 0.55, 0.4) * mix(vec3(1.0), photoColour(${PHOTO.sand}, Pp * 0.6, N), on);
vec3 grassC = vec3(0.1, 0.16, 0.05) * mix(vec3(1.0), photoColour(${PHOTO.grass}, Pp * 0.15, N), on);
vec3 rockC = vec3(0.24, 0.22, 0.2) * mix(vec3(1.0), photoColour(${PHOTO.rocks}, Pp * 0.3, N), on);
vec3 ashC = vec3(0.07, 0.065, 0.06) * mix(vec3(1.0), photoColour(${PHOTO.ash}, Pp * 0.4, N), on);
vec3 col;
if (ht < 0.0) {
  // the sea floor: sand, coral heads on the reefs (shallow, rough), darker deep down
  float coral = smoothstep(0.58, 0.78, aNoise(vAW.xz / 6.0) * 0.65 + aNoise(vAW.xz / 1.7) * 0.35) * smoothstep(-9.0, -1.5, ht);
  col = mix(sandC, vec3(0.26, 0.22, 0.18) * (0.75 + 0.5 * aNoise(vAW.xz * 1.3)), coral * 0.65);
  // (the water over it: addUnderwater, below)
} else {
  // beaches, then grass and forest, rock where it is steep or high
  float beach = 1.0 - smoothstep(1.2, 2.6, ht);
  float rocky = smoothstep(0.35, 0.6, steep) + smoothstep(55.0, 90.0, ht);
  col = mix(grassC, sandC, beach);
  col = mix(col, rockC, clamp(rocky, 0.0, 1.0) * (1.0 - beach));
  col = mix(col, ashC, smoothstep(45.0, 70.0, ht) * smoothstep(0.25, 0.45, steep) * 0.6);
}
// snow lying on the land as it does in the scene: on the open slopes above the shore
col = mix(col, vec3(0.9, 0.92, 0.95), uSnowCover * smoothstep(0.5, 0.85, normalize(vAN).y) * smoothstep(0.4, 1.6, ht));
diffuseColor.rgb = col;`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
if (uPhotoOn > 0.5) normal = normalize((viewMatrix * vec4(photoNormal(vAW.y < uSea + 1.5 ? ${PHOTO.sand} : ${PHOTO.rocks}, vAW * 0.3, normalize(vAN), 1.0), 0.0)).xyz);`,
        );
      addUnderwater(sh, 'vAW');
    });
    m.customProgramCacheKey = () => 'archipelago-v2';
    // (the WebGPU path's port reads the patch's uniforms from here: render/tslMaterials.js archSurface; not enumerable)
    Object.defineProperty(m.userData, 'archU', { value: U, configurable: true });
    }
    this.U.uSea.value = sea;
    this.U.uZone.value.set(x0 + 0.01, z0 + 0.01, x1 - 0.01, z1 - 0.01);
    this.uZone2.value.set(0, 0, 0, 0);
    const m = this.mat;
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.receiveShadow = true;
    cullStatic(this.mesh);
    this.root.add(this.mesh);

    // ---- the depth map for the sea: a square round the zone, metres of water (0 on land)
    const N = DEPTH_N;
    const half = R;
    const tex = new THREE.DataTexture(D, N, N, THREE.RedFormat, THREE.HalfFloatType);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    this.depthTex = tex;
    return { depthTex: tex, box: [cx - half, cz - half, cx + half, cz + half] };
  }

  /** The area beside drawn in full (render/scenery.js): [x0, z0, x1, z1] in the zone's frame, or null. */
  setOther(box) {
    const v = this.uZone2?.value;
    if (!v) return;
    if (box) v.set(box[0] + 0.01, box[1] + 0.01, box[2] - 0.01, box[3] - 0.01);
    else v.set(0, 0, 0, 0);
  }

  /**
   * Its heights for the zone at `origin` (world: its world) sampled ahead, a few ms a frame (pump): the
   * area you are walking into (main.js), so the change of zone does not sample them all at once (~0.4 s
   * on the laptop round the Port city's highway).
   */
  prepare(spec, origin, world) {
    if (!spec || !origin || !world?.sea) return;
    const key = archKey(origin, world, spec);
    if (this.ready?.has(key) || this.job?.key === key) return;
    this.job = { key, gen: archData(spec, origin, world) };
  }

  /** The sampling ahead (prepare) for at most `ms` this frame. */
  pump(ms = 2) {
    const G = this.geoNext;
    if (G && !this.job) {
      this.geoNext = null;
      if (!G.geo && [...(this.ready?.values() ?? [])].includes(G)) G.geo = archGeometry(G.pos);
      return;
    }
    const J = this.job;
    if (!J) return;
    const t0 = performance.now();
    let r;
    do r = J.gen.next();
    while (!r.done && performance.now() - t0 < ms);
    if (!r.done) return;
    this.job = null;
    // (its mesh made a frame later, ahead too: its normals ~10 ms on the laptop, PLAN3 FU)
    this.ready ??= new Map();
    this.ready.set(J.key, r.value);
    this.geoNext = r.value;
    // (the last three kept: walking back and forth over a border)
    while (this.ready.size > 3) this.ready.delete(this.ready.keys().next().value);
  }
}

const RINGS = 200;
const SEGS = 320;
const DEPTH_N = 640;
const archKey = (origin, world, spec) => `${origin.join(',')}|${world.size.join(',')}|${world.sea.level}|${spec?.patchKey ?? ''}`;
let INDEX = null;
/** The polar grid's triangles (the same for every zone). */
function archIndex() {
  if (INDEX) return INDEX;
  const idx = [];
  for (let j = 0; j < SEGS; j++) idx.push(0, 1 + ((j + 1) % SEGS), 1 + j);
  for (let i = 1; i < RINGS; i++) {
    const a0 = 1 + (i - 1) * SEGS;
    const b0 = 1 + i * SEGS;
    for (let j = 0; j < SEGS; j++) {
      const j1 = (j + 1) % SEGS;
      idx.push(a0 + j, a0 + j1, b0 + j1, a0 + j, b0 + j1, b0 + j);
    }
  }
  return (INDEX = Uint32Array.from(idx));
}

/** The terrain's mesh from its heights (the polar grid's points): its triangles, normals and bounds. */
function archGeometry(pos) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(archIndex().slice(), 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/**
 * The terrain's heights round a zone (a polar grid, fine near it, coarse far off) and the sea's depth map
 * (a square round it, metres of water, 0 on land): a generator, a few rings or rows a step.
 */
function* archData(spec, origin, world) {
  const A = makeArchipelago(spec);
  const sea = world.sea.level;
  const [sx, , sz] = world.size;
  const cx = sx / 2;
  const cz = sz / 2;
  const R = A.extent;
  const H = (x, z) => A.heightAt(x + origin[0], z + origin[2]);
  const inner = Math.max(Math.hypot(sx, sz) * 0.75, 40);
  const pos = new Float32Array((1 + RINGS * SEGS) * 3);
  let q = 0;
  pos[q++] = cx;
  pos[q++] = sea + H(cx, cz);
  pos[q++] = cz;
  for (let i = 1; i <= RINGS; i++) {
    const t = i / RINGS;
    const r = t < 0.35 ? (inner * t) / 0.35 : inner * Math.pow(R / inner, (t - 0.35) / 0.65);
    for (let j = 0; j < SEGS; j++) {
      const a = (j / SEGS) * Math.PI * 2;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      pos[q++] = x;
      pos[q++] = sea + H(x, z);
      pos[q++] = z;
    }
    if (i % 4 === 0) yield;
  }
  const N = DEPTH_N;
  const D = new Uint16Array(N * N);
  const half = R;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = cx - half + ((i + 0.5) / N) * 2 * half;
      const z = cz - half + ((j + 0.5) / N) * 2 * half;
      // a little finer near the zone: the map is sampled from the function directly
      D[i + N * j] = THREE.DataUtils.toHalfFloat(Math.max(0, -H(x, z)));
    }
    if (j % 8 === 7) yield;
  }
  return { pos, D, R, cx, cz };
}
