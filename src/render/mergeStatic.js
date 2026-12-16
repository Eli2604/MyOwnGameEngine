import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Draw calls cut by merging what does not move on its own: the meshes under a node (a door's
 * leaf, a prop) that only ever move with it are baked into one mesh per material, each in the
 * node's frame. A door of forty little boxes (boards, straps, rivets, hinges) is then two or three
 * draws, where every one of them was a draw of its own, twice over with the sun's shadow.
 *
 * keep: meshes left as they are (switched on and off, moved, or picked by themselves: a door's
 * glass, which goes when it breaks). Instanced and skinned meshes, points and lines are left too,
 * as is anything under a node that is not visible (it may be shown later). The merged mesh casts a
 * shadow if any of its parts did, and receives one if any did. Returns the meshes made.
 *
 * template: materials alike but for their colour merged too (a frozen place's church, its parts
 * each a material of their own so that each can char): their colours taken into the vertices.
 * Only plain three.js materials (no shader of their own), alike in every other respect.
 *
 * alike: materials that look the same merged as one (sameLook: the library's own made each its own, a jet's
 * parts each a paint of their own to be darkened apart), the first one's material drawn for all.
 */
export function mergeByMaterial(node, keep = new Set(), { template = false, alike = false } = {}) {
  node.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(node.matrixWorld).invert();
  const groups = new Map();
  node.traverse((o) => {
    // (a mesh with children of its own stays: they hang on it)
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || keep.has(o) || Array.isArray(o.material) || o.children.length) return;
    for (let p = o; p && p !== node; p = p.parent) if (!p.visible || keep.has(p)) return;
    if (o.morphTargetInfluences || o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return;
    const g = o.geometry;
    // (geometries merge only with the same attributes, indexed or not alike)
    const t = template && templateOf(o.material);
    const look = !t && alike ? sameLook(o.material) : null;
    const sig = Object.keys(g.attributes).filter((k) => !t || k !== 'color').sort().join(',') + (g.index ? '|i' : '|n') + '|' + (t ? 't:' + t : look ? 'l:' + look : o.material.uuid);
    (groups.get(sig) ?? groups.set(sig, []).get(sig)).push(o);
  });
  const made = [];
  for (const [sig, list] of groups) {
    if (list.length < 2) continue;
    const baked = sig.includes('|t:');
    const geos = list.map((o) => {
      const g = o.geometry.clone();
      if (baked) {
        // (its colour into its vertices, times theirs)
        const c = o.material.color ?? WHITE;
        const C = g.attributes.color;
        const n = g.attributes.position.count;
        const out = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) out.set([c.r * (C ? C.getX(i) : 1), c.g * (C ? C.getY(i) : 1), c.b * (C ? C.getZ(i) : 1)], i * 3);
        g.setAttribute('color', new THREE.BufferAttribute(out, 3));
      }
      for (const k of Object.keys(g.morphAttributes)) delete g.morphAttributes[k];
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      // (a mirrored part turned inside out by its scale: its winding put back)
      if (new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld).determinant() < 0 && g.index) {
        const I = g.index.array;
        for (let i = 0; i < I.length; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]];
      }
      g.clearGroups();
      return g;
    });
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    merged.computeBoundingSphere();
    let mat = list[0].material;
    if (baked) {
      mat = mat.clone();
      mat.vertexColors = true;
      mat.color?.setRGB(1, 1, 1);
    }
    const m = new THREE.Mesh(merged, mat);
    m.castShadow = list.some((o) => o.castShadow);
    m.receiveShadow = list.some((o) => o.receiveShadow);
    m.renderOrder = list[0].renderOrder;
    m.userData.merged = list.length;
    node.add(m);
    m.updateMatrix();
    m.matrixAutoUpdate = false;
    // (their geometries not disposed: one may be shared with a mesh kept)
    for (const o of list) o.parent.remove(o);
    made.push(m);
  }
  return made;
}

const WHITE = new THREE.Color(1, 1, 1);
const TEMPLATE_TYPES = new Set(['MeshStandardMaterial', 'MeshPhysicalMaterial', 'MeshLambertMaterial', 'MeshPhongMaterial', 'MeshBasicMaterial']);
const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'bumpMap', 'envMap', 'lightMap'];
/** What a material is but for its colour (null: one of its own shader, not to be merged so). */
export function templateOf(m) {
  if (!TEMPLATE_TYPES.has(m.type) || m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile || m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey) return null;
  const e = m.emissive ? m.emissive.getHexString() + '*' + m.emissiveIntensity : '';
  return [m.type, ...MAPS.map((k) => m[k]?.uuid ?? ''), m.roughness, m.metalness, e, m.transparent ? m.opacity : 1, m.side, m.alphaTest, m.depthWrite, m.depthTest, m.blending, m.flatShading, m.toneMapped, m.fog, m.polygonOffset].join('|');
}

/**
 * What a material looks like, as a key (null: not one to merge so): two of the library's (render/materials.js:
 * the same program, its patch's uniforms) or two plain ones with the same type, colours, maps and settings look
 * the same. (PLAN3 GI, ENG-90)
 */
export function sameLook(m) {
  if (!m || !TEMPLATE_TYPES.has(m.type)) return null;
  const lib = m.userData?.matU;
  if (!lib && (m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile || m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey)) return null;
  const U = lib ? Object.keys(lib).sort().map((k) => k + '=' + (lib[k]?.value?.toArray?.() ?? [lib[k]?.value]).map((x) => (typeof x === 'number' ? +x.toFixed(4) : String(x))).join(',')) : [];
  const c = (x) => (x?.isColor ? x.getHexString() : '');
  const e = m.emissive ? c(m.emissive) + '*' + m.emissiveIntensity : '';
  return [m.type, m.name, lib ? m.customProgramCacheKey() : '', c(m.color), ...MAPS.map((k) => m[k]?.uuid ?? ''), m.roughness, m.metalness, e, m.transparent ? m.opacity : 1, m.side, m.alphaTest, m.depthWrite, m.depthTest, m.blending, m.flatShading, m.toneMapped, m.fog, m.polygonOffset, m.polygonOffsetFactor, m.vertexColors ? 1 : 0, m.transmission ?? '', m.clearcoat ?? '', m.sheen ?? '', m.ior ?? '', ...U].join('|');
}

/** Meshes and draws under a node (as drawn: its visible meshes; an instanced mesh is one). */
export function countDraws(node) {
  let n = 0;
  node.traverseVisible((o) => {
    if (o.isMesh || o.isPoints || o.isLine) n += Array.isArray(o.material) ? o.material.length : 1;
  });
  return n;
}

/**
 * Matrices frozen under a node: what does not move is not composed again every frame (three.js
 * composes every object's matrix each frame unless told not to; a place you are not in is
 * thousands of them). keep: nodes (and all under them) that move by themselves. The node's own
 * matrix is left as it is (its owner moves it, and updates its matrix when it does).
 */
export function freezeMatrices(node, keep = new Set()) {
  const walk = (o) => {
    if (keep.has(o)) return;
    if (o !== node) {
      o.updateMatrix();
      o.matrixAutoUpdate = false;
    }
    for (const c of o.children) walk(c);
  };
  walk(node);
}
