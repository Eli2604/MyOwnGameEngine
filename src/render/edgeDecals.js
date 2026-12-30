import * as THREE from 'three';
import { edgeAtlas, objectEdgeStrips, mergeStrips, edgeStrips, edgeLayersOf, edgeDecalShown, EDGE_RULES } from '../objects/edgeDecals.js';
import { patchShader } from './shaderPatch.js';
import { matUnique } from './materials.js';

/**
 * Edge decals drawn (FEAT-366, AAA; the strips: objects/edgeDecals.js; docs/engine/rendering/materials.md#edge-decals).
 * One shared decal material over the base's: the procedural atlas (colour and alpha, normal, roughness + metalness
 * packed) on the standard material, blended over what is under it (no depth write, a polygon offset towards the eye,
 * the strips a hair off the surface), each vertex's colour the layer's tint and opacity; faded out by the eye's
 * distance towards the tier's far.
 *
 *   setEdgeDecalTier(T)            the quality's tier ({ on, far, fade }: render/quality.js TIER_SECTIONS.edgeDecals)
 *   edgeDecalMaterial()            the shared material
 *   stripsGeometry(strips)         a BufferGeometry of strips
 *   EdgeDecals                     a group of one merged mesh of strips, drawn only near (its nearest point within the
 *                                  tier's far; off on a tier without them), or always (the Objects' stage)
 *   objectEdgeDecals(mesh, opts)   an object's (objects/design.js mesh) edge-decal layers' strips as an EdgeDecals (null: none)
 *   addModelEdgeDecals(root, entry) a library object's in the world (render/importedModels.js): its parts' edge-decal
 *                                  layers' strips on each of its meshes
 */
const TIER = { ...EDGE_RULES.tiers.high };
const U = { uEdgeFar: { value: new THREE.Vector2(TIER.far, TIER.far * (1 - TIER.fade)) } };
/** The quality's tier: { on, far, fade }. */
export function setEdgeDecalTier(T) {
  if (!T) return;
  Object.assign(TIER, T);
  U.uEdgeFar.value.set(Math.max(1e-3, T.far), Math.max(0, T.far * (1 - (T.fade ?? 0.25))));
}
export const edgeDecalTier = () => TIER;

let atlas = null, material = null;
function atlasTextures() {
  if (atlas) return atlas;
  const A = edgeAtlas();
  const tex = (data, srgb) => {
    const t = new THREE.DataTexture(data, A.w, A.h, THREE.RGBAFormat);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    // (rows from the top, as made: v 0 the first; tiling along the edge, clamped across)
    t.flipY = false;
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };
  atlas = { color: tex(A.color, true), normal: tex(A.normal, false), packed: tex(A.packed, false) };
  return atlas;
}
/** The fade by the eye's distance (the tier's far): the decals thin out, then are gone. */
function fadePatch(sh) {
  sh.uniforms.uEdgeFar = U.uEdgeFar;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vEdgeDist;').replace('#include <project_vertex>', '#include <project_vertex>\n  vEdgeDist = length( mvPosition.xyz );');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform vec2 uEdgeFar;\nvarying float vEdgeDist;')
    .replace('#include <alphatest_fragment>', '  diffuseColor.a *= 1.0 - smoothstep( uEdgeFar.y, uEdgeFar.x, vEdgeDist );\n  if ( diffuseColor.a < 0.004 ) discard;\n#include <alphatest_fragment>');
}
/** The shared decal material (the library's paint with the atlas's maps, blended over the surface; no rain or cover of its own: the surface under it has them). */
export function edgeDecalMaterial() {
  if (material) return material;
  const A = atlasTextures();
  material = matUnique('paint', {
    color: '#ffffff',
    rain: 0,
    settle: 0,
    vary: 0,
    maps: false,
    map: A.color,
    normalMap: A.normal,
    roughnessMap: A.packed,
    metalnessMap: A.packed,
    roughness: 1,
    metalness: 1,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  patchShader(material, 'edgeDecals:fade', fadePatch);
  // (white: the atlas's colours as made, each strip's tint by its vertices)
  material.color.set(0xffffff);
  material.name = 'edge decals';
  return material;
}

/** A BufferGeometry of strips ({ pos, nrm, uv, col, idx }). */
export function stripsGeometry(S) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(S.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(S.nrm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(S.uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(S.col, 4));
  g.setIndex(new THREE.BufferAttribute(S.idx, 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

const sphere = new THREE.Sphere();
const noPick = () => {};
/**
 * An object's strips merged into one mesh, drawn only near: three's renderer calls update(camera) on it as on a level
 * of detail (isLOD) before it looks at its children; its mesh shown while the eye is within the tier's far of its
 * nearest point (always: the Objects' stage).
 */
export class EdgeDecals extends THREE.Group {
  constructor(strips = null, { always = false } = {}) {
    super();
    this.name = 'edge decals';
    this.isLOD = true;
    this.autoUpdate = true;
    this.always = always;
    if (strips) {
      const m = new THREE.Mesh(stripsGeometry(strips), edgeDecalMaterial());
      m.name = 'edge decals';
      m.castShadow = false;
      m.receiveShadow = true;
      m.renderOrder = 2;
      // (not picked: the object under it is)
      m.raycast = noPick;
      m.userData.noCollide = true;
      // (a decal: no shadow of its own (render/props.js place); render/statue.js leaves it as it is, not one of the object's meshes)
      m.userData.decal = true;
      m.userData.edgeDecal = true;
      this.add(m);
    }
  }
  /** Shown or not by the eye's distance (a level of detail's update). */
  update(camera) {
    const m = this.children[0];
    if (!m) return;
    if (this.always) return void (m.visible = true);
    const bs = m.geometry.boundingSphere;
    sphere.copy(bs).applyMatrix4(m.matrixWorld);
    m.visible = edgeDecalShown(camera.getWorldPosition(_eye).distanceTo(sphere.center), sphere.radius, TIER);
  }
  copy(source, recursive) {
    super.copy(source, recursive);
    this.always = source.always;
    // (a clone's mesh not picked either: a library object's model is cloned for each copy drawn, render/statue.js)
    for (const c of this.children) c.raycast = noPick;
    return this;
  }
  dispose() {
    for (const c of this.children) c.geometry?.dispose();
  }
}
const _eye = new THREE.Vector3();

/** An object's (objects/design.js mesh) edge-decal layers' strips as an EdgeDecals (null: none). opts: { always }. */
export function objectEdgeDecals(mesh, opts = {}) {
  const S = objectEdgeStrips(mesh);
  return S ? new EdgeDecals(S, opts) : null;
}

/** A three.js mesh's geometry as a plain mesh ({ pos, idx, reg: its triangles' material index }). */
function plainOf(o) {
  const g = o.geometry;
  const P = g.getAttribute('position');
  if (!P) return null;
  const pos = Float32Array.from(P.array.length === P.count * 3 ? P.array : Array.from({ length: P.count * 3 }, (_, i) => P.getComponent(Math.floor(i / 3), i % 3)));
  const idx = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: P.count }, (_, i) => i);
  const reg = new Int32Array(idx.length / 3);
  for (const G of g.groups ?? []) for (let t = Math.floor(G.start / 3); t < Math.min(reg.length, Math.floor((G.start + G.count) / 3)); t++) reg[t] = G.materialIndex ?? 0;
  return { pos, idx, reg };
}

/**
 * A library object's edge decals in the world: each of its meshes, the materials of it named as a part with an
 * edge-decal layer (objects/library.js keeps the layers with the parts) given that layer's strips (its triangles in
 * that material; the edges between them and the others' faces count), as an EdgeDecals child of the mesh. → how many.
 */
export function addModelEdgeDecals(root, entry) {
  const byName = new Map((entry?.parts ?? []).map((p) => [String(p.name).replace(/^object \/ /, ''), p]));
  if (![...byName.values()].some((p) => edgeLayersOf(p).length)) return 0;
  const meshes = [];
  root.traverse((o) => o.isMesh && !(o.parent instanceof EdgeDecals) && meshes.push(o));
  let n = 0;
  for (const o of meshes) {
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const want = mats.map((m) => edgeLayersOf(byName.get(String(m?.name ?? '').replace(/^object \/ /, ''))));
    if (!want.some((L) => L.length)) continue;
    const m = plainOf(o);
    if (!m) continue;
    const list = [];
    want.forEach((L, k) => {
      for (const l of L) list.push(edgeStrips(m, l.edge, { region: Array.isArray(o.material) ? k : null, strokes: l.mask?.strokes ?? null, tint: l.color, opacity: l.opacity ?? 1 }));
    });
    const S = mergeStrips(list);
    if (!S) continue;
    o.add(new EdgeDecals(S));
    n++;
  }
  return n;
}
