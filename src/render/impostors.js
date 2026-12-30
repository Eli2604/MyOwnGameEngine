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
 *   octEncode(n) / octDecode(u, v)            a normal ↔ a point of the square (the whole sphere: the bake's normals)
 *   setFiles(key, frames)                     an atlas set's two pictures' file names
 *   readManifest(json) / manifestEntry(raw)   the bake's manifest (version 1: albedo only; 2: sets with normal-depth)
 *   tierAtlas(tier) / pickSet(entry, tier)    the frames and texture size a tier draws; the baked set it takes
 *   ImpostorField                             the far trees drawn (three.js; the atlases from assets/impostors/)
 *
 * WP-IMPOSTORS (AAA-8): the bake makes, per kind and age class, a set of pictures for each of `bakeSets` (frames ×
 * frames views, e.g. 12 × 12 and 8 × 8): its albedo with its cover in alpha, and its normal (octahedral, red and green)
 * with its depth against the tree's middle (blue). A set with its normal-depth picture is drawn lit by its baked
 * normal under the sun and sky, each pixel's depth on the crown's surface, swaying a little; an atlas of version 1
 * (albedo only) as before; no manifest, or its pictures missing: the tree keeps its cards (the far level unchanged).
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

const sgn = (x) => (x >= 0 ? 1 : -1);

/**
 * A unit normal [x, y, z] (y up, any way) → [u, v] on the square [-1, 1]² (octahedral over the whole sphere: the upper
 * half as hemiOctEncode's diamond, the lower folded out to the corners). The bake writes it as red and green.
 */
export function octEncode(n) {
  const s = Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2]);
  if (!(s > 0)) return [0, 0];
  const x = n[0] / s, y = n[1] / s, z = n[2] / s;
  if (y >= 0) return [x, z];
  return [(1 - Math.abs(z)) * sgn(x), (1 - Math.abs(x)) * sgn(z)];
}

/** [u, v] on the square → the unit normal it stands for (octEncode's inverse; the shader's impNd the same). */
export function octDecode(u, v) {
  let x = u, z = v;
  const y = 1 - Math.abs(u) - Math.abs(v);
  if (y < 0) {
    x = (1 - Math.abs(v)) * sgn(u);
    z = (1 - Math.abs(u)) * sgn(v);
  }
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

/** An atlas set's pictures: { albedo: <key>-f<frames>.webp, normal: <key>-f<frames>-n.webp }. */
export const setFiles = (key, frames) => ({ albedo: `${key}-f${frames}.webp`, normal: `${key}-f${frames}-n.webp` });

const posNum = (x) => typeof x === 'number' && Number.isFinite(x) && x > 0;
const goodSet = (s) => s && posNum(s.frames) && s.frames >= 2 && typeof s.albedo === 'string' && s.albedo.length > 0;

/**
 * One atlas of the manifest, as the field takes it: { sizeK, centreK, sets: [{ frames, cell, albedo, normal | null }] }
 * (sorted by frames, most first), or null when it is not usable. Version 1's ({ file, frames, cell, sizeK, centreK })
 * becomes one set without its normal; version 2's ({ sizeK, centreK, sets }) is checked set by set (a set without its
 * albedo or frames dropped; its normal null when not given). Already read: the same back.
 */
export function manifestEntry(raw, R = IMPOSTOR) {
  if (!raw || typeof raw !== 'object') return null;
  let sets;
  if (Array.isArray(raw.sets)) sets = raw.sets.filter(goodSet).map((s) => ({ frames: s.frames, cell: posNum(s.cell) ? s.cell : R.cell, albedo: s.albedo, normal: typeof s.normal === 'string' && s.normal ? s.normal : null }));
  else if (typeof raw.file === 'string' && raw.file) sets = [{ frames: posNum(raw.frames) ? raw.frames : R.frames, cell: posNum(raw.cell) ? raw.cell : R.cell, albedo: raw.file, normal: null }];
  else return null;
  if (!sets.length) return null;
  sets.sort((a, b) => b.frames - a.frames);
  return { sizeK: posNum(raw.sizeK) ? raw.sizeK : 1.1, centreK: posNum(raw.centreK) ? raw.centreK : 0.5, sets };
}

/**
 * The bake's manifest (assets/impostors/manifest.json, its JSON parsed) → { version, atlases: { key: manifestEntry } },
 * or null when there is nothing to draw (no manifest, not ours, no usable atlas): the trees keep their cards.
 */
export function readManifest(json, R = IMPOSTOR) {
  if (!json || typeof json !== 'object' || !json.atlases || typeof json.atlases !== 'object') return null;
  const atlases = {};
  for (const [k, raw] of Object.entries(json.atlases)) {
    const e = manifestEntry(raw, R);
    if (e) atlases[k] = { ...raw, ...e };
  }
  return Object.keys(atlases).length ? { version: json.version ?? 1, atlases } : null;
}

/** The frames and texture size (px a side at most) a tier draws its impostors with (crowns.json impostor.tierAtlas). */
export function tierAtlas(tier = crownTier(), R = IMPOSTOR) {
  const T = R.tierAtlas?.[tier] ?? R.tierAtlas?.medium;
  return { frames: T?.frames ?? R.frames, px: T?.px ?? R.frames * R.cell };
}

/**
 * The set of an atlas (manifestEntry's, or a raw one) a tier draws: the one of its frames, else the nearest in frames
 * (a lit one before an unlit one at the same distance); px: the texture size it is drawn at (the tier's, never above
 * the set's own). null: no set.
 */
export function pickSet(entry, tier = crownTier(), R = IMPOSTOR) {
  const E = entry?.sets && entry.sets.every?.((s) => 'normal' in s) ? entry : manifestEntry(entry, R);
  if (!E) return null;
  const want = tierAtlas(tier, R);
  let best = null;
  for (const s of E.sets) {
    const d = Math.abs(s.frames - want.frames);
    if (!best || d < best.d || (d === best.d && !best.s.normal && s.normal)) best = { s, d };
  }
  const s = best.s;
  return { ...s, px: Math.min(want.px, s.frames * s.cell) };
}

/** The atlases' folder, served (as render/pbrScans.js serves assets/textures). */
const atlasBase = () => new URL('../../' + IMPOSTOR.dir + '/', import.meta.url).href;

/** An image scaled down to px a side at most (a canvas; the image itself when it is no bigger or there is no DOM). */
function fitImage(img, px) {
  const w = img?.width ?? 0;
  if (!(w > px) || typeof document === 'undefined') return img;
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, px, px);
  return c;
}

// the frame chosen in the vertex shader (the view from the tree's middle towards the eye, in its frame turned by its
// yaw, hemi-octahedral), its three frames' atlas cells and weights passed on; the quad faces the camera, its top swung
// a little down the wind (WP-IMPOSTORS: the tree's own sway, render/trees.js TREE_WIND_GLSL, each on its own beat)
const IMP_VERT_HEAD = `attribute vec4 aImp;\nattribute float aYaw;\nattribute float aFade;\nuniform float uFrames, uImpTime, uImpWindStr;\nuniform vec2 uImpWindDir, uImpSway;\nuniform vec3 uEye;\nvarying vec2 vCell0, vCell1, vCell2;\nvarying vec3 vW;\nvarying vec2 vQuad, vYaw;\nvarying float vFade, vSize;\n`;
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
vYaw = vec2(cy, sy);
vSize = size;
vec3 fw = normalize(toEye);
vec3 rt = cross(vec3(0.0, 1.0, 0.0), fw);
rt = length(rt) < 1e-3 ? vec3(1.0, 0.0, 0.0) : normalize(rt);
vec3 up = cross(fw, rt);
transformed = centre + (rt * position.x + up * position.y) * size;
{
  float hq = position.y + 0.5;
  float ph = fract(sin(dot(centre.xz, vec2(12.9898, 78.233))) * 43758.5453) * 6.2832;
  float sw = (uImpWindStr * (0.55 + 0.45 * sin(uImpTime * uImpSway.y + ph)) + 0.06) * uImpSway.x * size * hq * hq;
  transformed.xz += uImpWindDir * sw;
}
vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
gl_Position = projectionMatrix * mvPosition;
#ifndef FLAT_SHADED
vNormal = normalize((modelViewMatrix * vec4(normalize(fw + vec3(0.0, 0.6, 0.0)), 0.0)).xyz);
#endif
`;
// the normal-depth picture (IMP_LIT): red and green the normal (octEncode, in the tree's frame as baked), blue its
// depth towards the eye against the tree's middle (0.5; ± half the quad's size), alpha its cover
const IMP_FRAG_HEAD = `uniform sampler2D uAtlas;\nuniform float uFrames;\nvarying vec2 vCell0, vCell1, vCell2;\nvarying vec3 vW;\nvarying vec2 vQuad, vYaw;\nvarying float vFade, vSize;\nvec4 impAt(vec2 cell) { return texture2D(uAtlas, (cell + vQuad) / uFrames); }
#ifdef IMP_LIT
uniform sampler2D uImpNormal;
#endif
#if defined(IMP_DEPTH) && !defined(USE_TRANSMISSION)
uniform mat4 projectionMatrix;
#endif
#ifdef IMP_LIT
void impNd(vec2 cell, float w, inout vec3 n, inout float b, inout float a) {
  vec4 t = texture2D(uImpNormal, (cell + vQuad) / uFrames);
  vec2 p = t.rg * 2.0 - 1.0;
  vec3 q = vec3(p.x, 1.0 - abs(p.x) - abs(p.y), p.y);
  if (q.y < 0.0) q.xz = (1.0 - abs(q.zx)) * vec2(q.x >= 0.0 ? 1.0 : -1.0, q.z >= 0.0 ? 1.0 : -1.0);
  float k = w * t.a;
  n += normalize(q) * k;
  b += t.b * k;
  a += k;
}
#endif
`;
const IMP_FRAG = `vec4 imp = impAt(vCell0) * vW.x + impAt(vCell1) * vW.y + impAt(vCell2) * vW.z;
if (imp.a < 0.5) discard;
// (dissolving in over the tree's cards, AAA-8: an even dither, the share vFade of the pixels)
if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= vFade) discard;
#ifdef IMP_LIT
// (its albedo as baked, the leaves' own colour and their shade inside the crown: lit below by its normal)
diffuseColor.rgb = imp.rgb;
vec3 impAlb = imp.rgb;
vec3 impN = vec3(0.0);
float impB = 0.0, impA = 0.0;
impNd(vCell0, vW.x, impN, impB, impA);
impNd(vCell1, vW.y, impN, impB, impA);
impNd(vCell2, vW.z, impN, impB, impA);
impN = impA > 1e-4 ? normalize(impN) : vec3(0.0, 1.0, 0.0);
impB = impA > 1e-4 ? impB / impA : 0.5;
#ifdef IMP_DEPTH
// (the pixel's depth on the crown's surface, not on the quad: it meets the ground, its neighbours and its own cards there)
{
  vec3 ivp = -vViewPosition;
  ivp += normalize(-ivp) * (impB - 0.5) * vSize;
  vec4 icp = projectionMatrix * vec4(ivp, 1.0);
  gl_FragDepth = clamp(0.5 * icp.z / icp.w + 0.5, 0.0, 1.0);
}
#endif
#else
diffuseColor.rgb *= imp.rgb;
#endif
`;
// (the baked normal, turned from the tree's frame by its yaw into the world's and on into the view's; and its albedo
// as baked: just before the light is worked out, after the material library's own patches, render/pbr.js, which set
// the normal from its scan and scale the colour by it)
const IMP_NORMAL = `#ifdef IMP_LIT
{
  vec3 inW = vec3(vYaw.x * impN.x + vYaw.y * impN.z, impN.y, -vYaw.y * impN.x + vYaw.x * impN.z);
  normal = normalize((viewMatrix * vec4(inW, 0.0)).xyz);
  diffuseColor.rgb = impAlb;
}
#endif
#include <lights_physical_fragment>`;

const STILL = { uTime: { value: 0 }, uWindStr: { value: 0 }, uWindDir: { value: new THREE.Vector2(1, 0) } };

/**
 * The far trees of a renderer drawn as impostors: per atlas (kind × age class) one instanced quad draw. The atlases are
 * loaded from assets/impostors/manifest.json (written by the bake; readManifest); a kind with no atlas, or whose
 * pictures did not load, keeps its cards. The tier's set (pickSet: its frames, its texture size) is taken as the tier
 * changes (its pictures loaded again). `set(list)`: [{ key, centre: [x, y, z], size, yaw, fade }] the trees on their
 * impostors now. wind: the trees' uniforms (render/trees.js windU: uTime, uWindStr, uWindDir) for the sway.
 */
export class ImpostorField {
  constructor(group, wind = null) {
    this.group = group;
    this.manifest = null;
    this.meshes = new Map();
    this.textures = new Map();
    this.pending = new Set();
    this.broken = new Set();
    this.loading = null;
    this.spec = null;
    this.gen = 0;
    // (each atlas's entry read once, its set once a tier)
    this.entries = new WeakMap();
    this.sets = new Map();
    // (the camera in the trees' frame: render/trees.js update)
    this.eye = { value: new THREE.Vector3() };
    const W = wind ?? STILL;
    this.windU = { uImpTime: W.uTime ?? STILL.uTime, uImpWindStr: W.uWindStr ?? STILL.uWindStr, uImpWindDir: W.uWindDir ?? STILL.uWindDir, uImpSway: { value: new THREE.Vector2(...(IMPOSTOR.sway ?? [0, 0.9])) } };
  }

  /** The atlases baked (the manifest's keys), loaded once (none in node, or before the bake: the trees keep their cards). */
  load(fetcher = globalThis.fetch) {
    if (this.loading || typeof fetcher !== 'function' || typeof document === 'undefined') return this.loading;
    this.loading = fetcher(atlasBase() + 'manifest.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => (this.manifest = readManifest(m)))
      .catch(() => (this.manifest = null));
    return this.loading;
  }

  /** An atlas's entry (manifestEntry: version 1 or 2), null when there is none. */
  entry(key) {
    const raw = this.manifest?.atlases?.[key];
    if (!raw || typeof raw !== 'object') return null;
    if (!this.entries.has(raw)) this.entries.set(raw, manifestEntry(raw));
    return this.entries.get(raw);
  }

  /** The set of an atlas the tier draws (pickSet), null when there is none. */
  setOf(key) {
    this.retier();
    const E = this.entry(key);
    if (!E) return null;
    let S = this.sets.get(key);
    if (!S || S.entry !== E) this.sets.set(key, (S = { entry: E, set: pickSet(E) }));
    return S.set;
  }

  /** The tier's set changed (render/view.js setQuality → crownTier): its meshes and pictures let go, taken again. */
  retier() {
    const T = tierAtlas();
    const spec = `${T.frames}|${T.px}`;
    if (this.spec === spec) return;
    if (this.spec !== null) {
      this.dispose();
      this.gen++;
      this.pending.clear();
      // (the new set's pictures may be there where the last one's were not)
      this.broken.clear();
    }
    this.sets.clear();
    this.spec = spec;
  }

  /**
   * Is there an atlas for this key, its pictures in? Its pictures are asked for the first time it is (in a browser);
   * until they are in, or when one failed, false: the tree keeps its cards.
   */
  has(key) {
    if (this.broken.has(key)) return false;
    const S = this.setOf(key);
    if (!S) return false;
    const lit = !!(S.normal && IMPOSTOR.lit !== false);
    const got = this.textures.has(key) && (!lit || this.textures.has(key + '|n'));
    if (got) return !this.pending.has(key);
    if (typeof document === 'undefined' || this.pending.has(key)) return false;
    this.fetch(key, S, lit);
    return false;
  }

  /** Its set's pictures loaded (scaled to the tier's size): albedo in sRGB, the normal-depth as data. */
  fetch(key, S, lit) {
    const gen = this.gen;
    let left = lit ? 2 : 1;
    this.pending.add(key);
    const done = () => {
      if (gen !== this.gen) return;
      if (--left === 0) this.pending.delete(key);
    };
    const fail = () => {
      if (gen !== this.gen) return;
      this.broken.add(key);
      this.pending.delete(key);
      const m = this.meshes.get(key);
      if (m) m.count = 0;
    };
    const one = (file, name, srgb) => {
      const tex = new THREE.TextureLoader().load(
        atlasBase() + file,
        (t) => {
          const img = fitImage(t.image, S.px);
          if (img !== t.image) {
            t.image = img;
            t.needsUpdate = true;
          }
          done();
        },
        undefined,
        fail,
      );
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      this.textures.set(name, tex);
    };
    one(S.albedo, key, true);
    if (lit) one(S.normal, key + '|n', false);
  }

  mesh(key, cap) {
    let m = this.meshes.get(key);
    if (m && m.instanceMatrix.count >= cap) return m;
    if (m) {
      this.group.remove(m);
      m.geometry.dispose();
      m.material.dispose();
      m.dispose();
    }
    const S = this.setOf(key);
    const tex = this.textures.get(key);
    const ntex = this.textures.get(key + '|n') ?? null;
    const lit = !!(S.normal && ntex && IMPOSTOR.lit !== false);
    const g = new THREE.PlaneGeometry(1, 1);
    const size = Math.max(16, cap);
    g.setAttribute('aImp', new THREE.InstancedBufferAttribute(new Float32Array(size * 4), 4));
    g.setAttribute('aYaw', new THREE.InstancedBufferAttribute(new Float32Array(size), 1));
    g.setAttribute('aFade', new THREE.InstancedBufferAttribute(new Float32Array(size).fill(1), 1));
    // (the material library's foliage: its light, wet and dirt as every leaf's; the atlas laid on it by its frames)
    const mat = matUnique('foliage', {});
    mat.side = THREE.DoubleSide;
    mat.userData.impostor = true;
    if (lit) mat.defines = { ...(mat.defines ?? {}), IMP_LIT: '', ...(IMPOSTOR.depthOffset ? { IMP_DEPTH: '' } : {}) };
    const U = { uAtlas: { value: tex }, uImpNormal: { value: ntex }, uFrames: { value: S.frames }, uEye: this.eye, ...this.windU };
    patchShader(mat, 'impostor', (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + IMP_VERT_HEAD).replace('#include <project_vertex>', IMP_VERT);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + IMP_FRAG_HEAD)
        .replace('#include <map_fragment>', '#include <map_fragment>\n' + IMP_FRAG)
        .replace('#include <lights_physical_fragment>', IMP_NORMAL);
    });
    m = new THREE.InstancedMesh(g, mat, size);
    m.frustumCulled = false;
    // (no shadow of its own: the depth pass draws the plain quad, not the frame; the crowns' shadows far off are the
    // tier's leafShadow's, render/trees.js lod)
    m.castShadow = false;
    m.receiveShadow = true;
    m.count = 0;
    m.userData.impostorKey = key;
    m.userData.impostorLit = lit;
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
