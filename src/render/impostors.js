/**
 * Far trees as octahedral impostors (AAA roadmap A9, FEAT-333; after Ryan Brucks's *Octahedral Impostors*, 2018). A
 * kind's tree, at the middle of each of its age classes, is pictured from frames × frames directions over the upper
 * hemisphere (hemi-octahedral: the square [-1, 1]² folded onto the hemisphere) into one atlas (albedo with its cover in
 * alpha; scripts/bakeImpostors.mjs, tools/impostorBake.js, in a browser: its near rung, render/trees.js, as drawn). Past
 * its tier's distance a tree is drawn as one quad facing the camera, its picture the three frames nearest the view
 * blended; its bark and leaf cards are not drawn (render/trees.js lod, TreeBatch.pack).
 *
 *   hemiOctEncode(d) / hemiOctDecode(u, v)    a direction ↔ a point of the square
 *   gridFrames(u, v, N)                       the three frames round a point of the square, their weights
 *   impostorFrames(dir, N)                    the same for a view direction (from the tree towards the eye)
 *   frameDir(i, j, N)                         the direction frame (i, j) was pictured from
 *   ageClassOf(kind, height)                  its age class by its height against its kind's full height
 *   impostorKey(kind, age), impostorSwitch(tier), bakePlan()
 *   impostorFade(d, tier)                     how far its impostor has dissolved in (AAA-8: the cross-fade, no pop)
 *   ImpostorField                             the far trees drawn (three.js; the atlases from assets/impostors/)
 *
 * The numbers: src/files/rules/crowns.json `impostor`.
 */
import * as THREE from 'three';
import RULES from '../files/rules/crowns.json' with { type: 'json' };
import { GROWTH, grownSize, TREE_KINDS } from '../models/treeKinds.js';
import { matUnique } from './materials.js';
import { patchShader } from './shaderPatch.js';
import { crownTier } from './crowns.js';

export const IMPOSTOR = RULES.impostor;

/** A direction [x, y, z] (y up; below the horizon taken as on it) → [u, v] on the square [-1, 1]². */
export function hemiOctEncode(d) {
  const x = d[0], y = Math.max(0, d[1]), z = d[2];
  const s = Math.abs(x) + y + Math.abs(z);
  if (!(s > 0)) return [0, 0];
  const px = x / s, pz = z / s;
  return [px + pz, px - pz];
}

/** [u, v] on the square → the unit direction it stands for (y ≥ 0). */
export function hemiOctDecode(u, v) {
  const px = (u + v) / 2, pz = (u - v) / 2;
  const py = Math.max(0, 1 - Math.abs(px) - Math.abs(pz));
  const l = Math.hypot(px, py, pz) || 1;
  return [px / l, py / l, pz / l];
}

/**
 * The three frames of an N × N grid round the point (u, v) of the square, frame (i, j) at u = -1 + 2i/(N-1),
 * v = -1 + 2j/(N-1): the grid's triangle holding it (each cell cut along its diagonal) and their barycentric weights
 * (summing to 1): [{ i, j, w }] × 3.
 */
export function gridFrames(u, v, N) {
  const gx = Math.min(Math.max(((u + 1) / 2) * (N - 1), 0), N - 1);
  const gy = Math.min(Math.max(((v + 1) / 2) * (N - 1), 0), N - 1);
  const i0 = Math.min(Math.floor(gx), N - 2);
  const j0 = Math.min(Math.floor(gy), N - 2);
  const fx = gx - i0;
  const fy = gy - j0;
  if (fx >= fy)
    return [
      { i: i0, j: j0, w: 1 - fx },
      { i: i0 + 1, j: j0, w: fx - fy },
      { i: i0 + 1, j: j0 + 1, w: fy },
    ];
  return [
    { i: i0, j: j0, w: 1 - fy },
    { i: i0, j: j0 + 1, w: fy - fx },
    { i: i0 + 1, j: j0 + 1, w: fx },
  ];
}

/** The frames to draw a tree with, seen from direction `dir` (from the tree towards the eye, in the tree's frame). */
export function impostorFrames(dir, N = IMPOSTOR.frames) {
  const [u, v] = hemiOctEncode(dir);
  return gridFrames(u, v, N);
}

/** The direction (from the tree towards the camera) frame (i, j) of an N × N atlas was pictured from. */
export function frameDir(i, j, N = IMPOSTOR.frames) {
  return hemiOctDecode(-1 + (2 * i) / (N - 1), -1 + (2 * j) / (N - 1));
}

/** A tree's age class (rules' ageClasses: its name) by its height against its kind's full height. */
export function ageClassOf(kind, height, R = IMPOSTOR) {
  const full = GROWTH[kind]?.max ?? TREE_KINDS[kind]?.defaults?.height ?? 10;
  const f = height / full;
  return (R.ageClasses.find((c) => f <= c.upTo) ?? R.ageClasses[R.ageClasses.length - 1]).name;
}

export const impostorKey = (kind, age) => `${kind}-${age}`;

/** The distance (m, as it counts on the screen) past which a tree is drawn as its impostor at a tier. */
export const impostorSwitch = (tier = crownTier(), R = IMPOSTOR) => R.tiers[tier] ?? R.tiers.medium;

/** Is the tree at (equivalent) distance d on its impostor? was: whether it was (a tenth's hysteresis). */
export function onImpostor(d, tier, was = false, R = IMPOSTOR) {
  const s = impostorSwitch(tier, R);
  return was ? d > s * (1 - R.hysteresis) : d > s;
}

/**
 * How far a tree's impostor has dissolved in at (equivalent) distance d (AAA-8): 0 short of its tier's switch, 1 from
 * fade × it further on, between in fadeSteps steps (at least one step once it is on, in its hysteresis too). Its cards
 * are drawn until it is 1: the impostor dissolves in over them, then they go.
 */
export function impostorFade(d, tier, R = IMPOSTOR) {
  const s = impostorSwitch(tier, R);
  const n = Math.max(1, R.fadeSteps ?? 8);
  const f = Math.max(0, Math.min(1, (d - s) / (s * Math.max(1e-6, R.fade ?? 0))));
  return Math.max(1, Math.ceil(f * n - 1e-9)) / n;
}

/** Can a tree of this kind and height have an impostor (baked for)? */
export const impostorKind = (kind, height, R = IMPOSTOR) => R.kinds.includes(kind) && height >= R.minHeight;

/**
 * What the bake makes: [{ key, kind, age, file, params: the tree's (height, crown and trunk radius, seed) }], one per
 * kind and age class; the tree at its class's `bake` × its kind's full height (models/treeKinds.js grownSize).
 */
export function bakePlan(R = IMPOSTOR) {
  const out = [];
  for (const kind of R.kinds) {
    const G = GROWTH[kind];
    if (!G) continue;
    for (const c of R.ageClasses) {
      const H = G.max * Math.min(0.99, c.bake);
      // (the age that height takes: H = max (1 - e^(-age/tau)))
      const age = -G.tau * Math.log(1 - H / G.max);
      const s = grownSize(kind, age);
      out.push({ key: impostorKey(kind, c.name), kind, age: c.name, file: `${impostorKey(kind, c.name)}.webp`, params: { species: kind, height: +s.height.toFixed(2), crownRadius: +s.crownRadius.toFixed(2), trunkRadius: +s.trunkRadius.toFixed(3), seed: 1 } });
    }
  }
  return out;
}

/** The atlases' folder, served (as render/pbrScans.js serves assets/textures). */
const atlasBase = () => new URL('../../' + IMPOSTOR.dir + '/', import.meta.url).href;

// the frame chosen in the vertex shader (the view from the tree's middle towards the eye, in its frame turned by its
// yaw, hemi-octahedral), its three frames' atlas cells and weights passed on; the quad faces the camera
const IMP_VERT_HEAD = `attribute vec4 aImp;\nattribute float aYaw;\nattribute float aFade;\nuniform float uFrames;\nuniform vec3 uEye;\nvarying vec2 vCell0, vCell1, vCell2;\nvarying vec3 vW;\nvarying vec2 vQuad;\nvarying float vFade;\n`;
const IMP_VERT = `
vec3 centre = aImp.xyz;
float size = aImp.w;
vec3 toEye = uEye - centre;
float cy = cos(aYaw), sy = sin(aYaw);
vec3 d = normalize(vec3(cy * toEye.x - sy * toEye.z, toEye.y, sy * toEye.x + cy * toEye.z));
d.y = max(d.y, 0.0);
float s = abs(d.x) + d.y + abs(d.z);
vec2 uv = vec2(d.x + d.z, d.x - d.z) / max(s, 1e-5);
vec2 g = clamp((uv + 1.0) * 0.5 * (uFrames - 1.0), 0.0, uFrames - 1.0);
vec2 c0 = min(floor(g), vec2(uFrames - 2.0));
vec2 f = g - c0;
vec2 c1 = f.x >= f.y ? c0 + vec2(1.0, 0.0) : c0 + vec2(0.0, 1.0);
vec2 c2 = c0 + vec2(1.0);
vW = f.x >= f.y ? vec3(1.0 - f.x, f.x - f.y, f.y) : vec3(1.0 - f.y, f.y - f.x, f.x);
vCell0 = c0; vCell1 = c1; vCell2 = c2;
vQuad = position.xy + 0.5;
vFade = aFade;
vec3 fw = normalize(toEye);
vec3 rt = cross(vec3(0.0, 1.0, 0.0), fw);
rt = length(rt) < 1e-3 ? vec3(1.0, 0.0, 0.0) : normalize(rt);
vec3 up = cross(fw, rt);
transformed = centre + (rt * position.x + up * position.y) * size;
vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
gl_Position = projectionMatrix * mvPosition;
#ifndef FLAT_SHADED
vNormal = normalize((modelViewMatrix * vec4(normalize(fw + vec3(0.0, 0.6, 0.0)), 0.0)).xyz);
#endif
`;
const IMP_FRAG_HEAD = `uniform sampler2D uAtlas;\nuniform float uFrames;\nvarying vec2 vCell0, vCell1, vCell2;\nvarying vec3 vW;\nvarying vec2 vQuad;\nvarying float vFade;\nvec4 impAt(vec2 cell) { return texture2D(uAtlas, (cell + vQuad) / uFrames); }\n`;
const IMP_FRAG = `vec4 imp = impAt(vCell0) * vW.x + impAt(vCell1) * vW.y + impAt(vCell2) * vW.z;
if (imp.a < 0.5) discard;
// (dissolving in over the tree's cards, AAA-8: an even dither, the share vFade of the pixels)
if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= vFade) discard;
diffuseColor.rgb *= imp.rgb;
`;

/**
 * The far trees of a renderer drawn as impostors: per atlas (kind × age class) one instanced quad draw (and its
 * shadow). The atlases are loaded from assets/impostors/manifest.json (written by the bake); a kind with no atlas
 * keeps its cards. `set(list)`: [{ key, centre: [x, y, z], size, yaw }] the trees on their impostors now.
 */
export class ImpostorField {
  constructor(group) {
    this.group = group;
    this.manifest = null;
    this.meshes = new Map();
    this.textures = new Map();
    this.loading = null;
    // (the camera in the trees' frame: render/trees.js update)
    this.eye = { value: new THREE.Vector3() };
  }

  /** The atlases baked (the manifest's keys), loaded once (none in node, or before the bake). */
  load(fetcher = globalThis.fetch) {
    if (this.loading || typeof fetcher !== 'function' || typeof document === 'undefined') return this.loading;
    this.loading = fetcher(atlasBase() + 'manifest.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => (this.manifest = m?.atlases ? m : null))
      .catch(() => (this.manifest = null));
    return this.loading;
  }

  /** Is there an atlas for this key? */
  has(key) {
    return !!this.manifest?.atlases?.[key];
  }

  mesh(key, cap) {
    let m = this.meshes.get(key);
    if (m && m.instanceMatrix.count >= cap) return m;
    if (m) {
      this.group.remove(m);
      m.geometry.dispose();
      m.dispose();
    }
    const A = this.manifest.atlases[key];
    let tex = this.textures.get(key);
    if (!tex) {
      tex = new THREE.TextureLoader().load(atlasBase() + A.file);
      tex.colorSpace = THREE.SRGBColorSpace;
      this.textures.set(key, tex);
    }
    const g = new THREE.PlaneGeometry(1, 1);
    const size = Math.max(16, cap);
    g.setAttribute('aImp', new THREE.InstancedBufferAttribute(new Float32Array(size * 4), 4));
    g.setAttribute('aYaw', new THREE.InstancedBufferAttribute(new Float32Array(size), 1));
    g.setAttribute('aFade', new THREE.InstancedBufferAttribute(new Float32Array(size).fill(1), 1));
    // (the material library's foliage: its light, wet and dirt as every leaf's; the atlas laid on it by its frames)
    const mat = matUnique('foliage', {});
    mat.side = THREE.DoubleSide;
    mat.userData.impostor = true;
    const U = { uAtlas: { value: tex }, uFrames: { value: A.frames ?? IMPOSTOR.frames }, uEye: this.eye };
    patchShader(mat, 'impostor', (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + IMP_VERT_HEAD).replace('#include <project_vertex>', IMP_VERT);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + IMP_FRAG_HEAD).replace('#include <map_fragment>', '#include <map_fragment>\n' + IMP_FRAG);
    });
    m = new THREE.InstancedMesh(g, mat, size);
    m.frustumCulled = false;
    // (no shadow of its own: the depth pass draws the plain quad, not the frame; the crowns' shadows far off are the
    // tier's leafShadow's, render/trees.js lod)
    m.castShadow = false;
    m.receiveShadow = true;
    m.count = 0;
    m.userData.impostorKey = key;
    this.group.add(m);
    this.meshes.set(key, m);
    return m;
  }

  /** The trees on their impostors now: [{ key, centre, size, yaw, fade (0..1, impostorFade; 1 by default) }]. */
  set(list) {
    const by = new Map();
    for (const e of list) if (this.has(e.key)) (by.get(e.key) ?? by.set(e.key, []).get(e.key)).push(e);
    for (const [key, m] of this.meshes) if (!by.has(key)) m.count = 0;
    for (const [key, L] of by) {
      const m = this.mesh(key, L.length);
      const I = m.geometry.attributes.aImp.array;
      const Y = m.geometry.attributes.aYaw.array;
      const Fd = m.geometry.attributes.aFade.array;
      L.forEach((e, k) => {
        I.set([e.centre[0], e.centre[1], e.centre[2], e.size], k * 4);
        Y[k] = e.yaw ?? 0;
        Fd[k] = e.fade ?? 1;
      });
      m.geometry.attributes.aFade.needsUpdate = true;
      m.count = L.length;
      m.geometry.attributes.aImp.needsUpdate = true;
      m.geometry.attributes.aYaw.needsUpdate = true;
    }
  }

  /** Draws and triangles now (2 a tree). */
  stats() {
    let draws = 0, triangles = 0;
    for (const m of this.meshes.values())
      if (m.count) {
        draws++;
        triangles += 2 * m.count;
      }
    return { draws, triangles };
  }

  dispose() {
    for (const m of this.meshes.values()) {
      this.group.remove(m);
      m.geometry.dispose();
      m.material.dispose();
      m.dispose();
    }
    for (const t of this.textures.values()) t.dispose();
    this.meshes.clear();
    this.textures.clear();
  }
}
