/**
 * An object's mesh out as a file (the 📦 Objects module's Export, and how a designed object is kept in
 * the model store: models/meshTools.js reads it back as any .glb):
 *
 *   writeGlb(mesh, { name })  glTF 2.0 binary: one mesh, a primitive a region (its material: its
 *                             colour, its sim material in extras; the photo as its texture), shared
 *                             positions, normals, colours and uv
 *   writeObj(mesh)            Wavefront OBJ text (a group and `usemtl` a region; uv and normals)
 *   writeStl(mesh)            binary STL (triangles only, each its own flat normal)
 *
 * GLB and OBJ carry normals split at sharp edges (crease, degrees: design.js creasedMesh), so a box
 * or a cut reads clean wherever it is drawn; a kept object is welded again when read back to sculpt
 * (design.js weldExact). Pure JS, so node writes and reads them in the tests.
 */
import { toGeometry, creasedMesh, CREASE_DEFAULT } from './design.js';
import { readGlb } from './glbRead.js';
import { animFileName, animMetaOf } from './animTexture.js';

const enc = new TextEncoder();
const pad4 = (n) => (n + 3) & ~3;
const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const hexRgb = (h) => {
  const v = parseInt(String(h).replace('#', ''), 16) || 0x999999;
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255];
};

/** Only the regions some triangle is in, in order (a primitive each: the parts read back match). */
export function compactRegions(m) {
  const used = [...new Set(m.reg)].sort((a, b) => a - b);
  if (used.length === m.regions.length && used.every((r, k) => r === k)) return m;
  const map = new Map(used.map((r, k) => [r, k]));
  return { ...m, reg: Uint8Array.from(m.reg, (r) => map.get(r)), regions: used.map((r) => ({ ...(m.regions[r] ?? { name: `Region ${r + 1}`, color: '#999999', material: 'wood' }) })) };
}

/**
 * The mesh with its normals for a file: split at edges sharper than crease degrees (design.js
 * creasedMesh: a box's faces flat, a cut's edges clean); crease ≥ 180 (or null): smooth over the
 * welded mesh; crease 'kept': the mesh's own nrm as it is (a drawing's normals carried into its file exactly, WP-PLACEPARTS1:
 * tools/authoring/makeChurchParts.mjs). → the mesh (its regions compacted) with nrm.
 */
export function drawnMesh(mesh, crease = CREASE_DEFAULT) {
  const m = compactRegions(mesh);
  if (crease === 'kept' && m.nrm?.length === m.pos.length) return m;
  if (crease != null && crease < 180) return creasedMesh(m, crease);
  const geo = toGeometry(m);
  const nrm = geo.getAttribute('normal').array;
  geo.dispose();
  return { ...m, nrm };
}

/**
 * The mesh as a .glb (Uint8Array); its normals split at edges sharper than crease degrees. baked: by region, its
 * material layers baked (objects/materialLayers.js bakedMaps: { map, normal, rough (packed) }): the material's
 * textures (what any glTF reader draws), the stack itself and the region's own maps in its extras (to edit again).
 * packedRM: by region, its separate roughness and metalness maps packed into one image (glTF's: G roughness, B
 * metalness; objects/layerTextures.js packRoughMetal, in a browser): the material's metallicRoughnessTexture.
 *
 * Skinned (objects/riggedGlb.js, a rigged object with its moves):
 *   skin: { joints: [{ name, parent (index in joints, -1: a root), translation: [x, y, z] (from its parent),
 *           world: [x, y, z] (where it is at rest) }], weights(pos) → { index: Uint16Array, weight: Float32Array }
 *           (4 a vertex, of the mesh as written: its normals split, so a vertex's twins weigh alike) }
 *           → the mesh node skinned (JOINTS_0, WEIGHTS_0), the joints its nodes, inverseBindMatrices (the inverse
 *           of each one's rest: the bones carry no turn at rest, so a translation)
 *   animations: [{ name, times: Float32Array (s), channels: [{ joint, path: 'rotation' | 'translation',
 *           values: Float32Array }], extras }] (linear samplers, one input a clip)
 *   extras: the scene's (glTF's scenes[0].extras; three.js's GLTFLoader puts it in the scene's userData)
 */
export function writeGlb(mesh, { name = 'object', crease = CREASE_DEFAULT, baked = null, packedRM: packedRMs = null, skin = null, animations = null, extras = null } = {}) {
  const m = drawnMesh(mesh, crease);
  // (the regions some triangle is in: a compacted region's index in the mesh's, for what is given by region)
  const used = [...new Set(mesh.reg)].sort((a, b) => a - b);
  const nrm = m.nrm;
  const n = m.pos.length / 3;
  const views = [];
  const accessors = [];
  const chunks = [];
  let off = 0;
  const addView = (bytes, target) => {
    const bv = { buffer: 0, byteOffset: off, byteLength: bytes.byteLength };
    if (target) bv.target = target;
    views.push(bv);
    chunks.push([off, bytes]);
    off = pad4(off + bytes.byteLength);
    return views.length - 1;
  };
  const u8 = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.pos.length; i += 3) for (let k = 0; k < 3; k++) (mn[k] = Math.min(mn[k], m.pos[i + k])), (mx[k] = Math.max(mx[k], m.pos[i + k]));
  const attrs = {};
  accessors.push({ bufferView: addView(u8(Float32Array.from(m.pos)), 34962), componentType: 5126, count: n, type: 'VEC3', min: mn, max: mx });
  attrs.POSITION = accessors.length - 1;
  accessors.push({ bufferView: addView(u8(Float32Array.from(nrm)), 34962), componentType: 5126, count: n, type: 'VEC3' });
  attrs.NORMAL = accessors.length - 1;
  if (m.col) {
    accessors.push({ bufferView: addView(u8(Float32Array.from(m.col)), 34962), componentType: 5126, count: n, type: 'VEC3' });
    attrs.COLOR_0 = accessors.length - 1;
  }
  if (m.uv) {
    // (glTF's v runs down the image: three.js flips it back on reading)
    const uv = Float32Array.from(m.uv);
    for (let i = 1; i < uv.length; i += 2) uv[i] = 1 - uv[i];
    accessors.push({ bufferView: addView(u8(uv), 34962), componentType: 5126, count: n, type: 'VEC2' });
    attrs.TEXCOORD_0 = accessors.length - 1;
  }
  if (m.uv1) {
    // (a lighter rung's own atlas, its detail baked from the full mesh into it: objects/lodBake.js, FEAT-464; v down as TEXCOORD_0's)
    const uv1 = Float32Array.from(m.uv1);
    for (let i = 1; i < uv1.length; i += 2) uv1[i] = 1 - uv1[i];
    accessors.push({ bufferView: addView(u8(uv1), 34962), componentType: 5126, count: n, type: 'VEC2' });
    attrs.TEXCOORD_1 = accessors.length - 1;
  }
  if (m.base) {
    // (a layered sculpt's base surface: read back to sculpt its layers again, objects/objectLayers.js)
    accessors.push({ bufferView: addView(u8(Float32Array.from(m.base)), 34962), componentType: 5126, count: n, type: 'VEC3' });
    attrs._BASE = accessors.length - 1;
  }
  const json = { asset: { version: '2.0', generator: 'fire-simulation objects' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name, mesh: 0 }], meshes: [{ name, primitives: [] }], materials: [], accessors, bufferViews: views, buffers: [] };
  if (extras) json.scenes[0].extras = extras;
  if (skin?.joints?.length) {
    // its weights (each vertex to at most 4 joints, summing to 1)
    const W = skin.weights(Float32Array.from(m.pos));
    const ji = new Uint16Array(n * 4), jw = new Float32Array(n * 4);
    for (let k = 0; k < n; k++) {
      let s = 0;
      for (let j = 0; j < 4; j++) s += W.weight[k * 4 + j] > 0 ? W.weight[k * 4 + j] : 0;
      for (let j = 0; j < 4; j++) {
        const w = W.weight[k * 4 + j] > 0 && s > 0 ? W.weight[k * 4 + j] / s : 0;
        jw[k * 4 + j] = w;
        ji[k * 4 + j] = w > 0 ? W.index[k * 4 + j] : 0;
      }
      if (!(s > 0)) jw[k * 4] = 1; // (none: with the first joint)
    }
    accessors.push({ bufferView: addView(u8(ji), 34962), componentType: 5123, count: n, type: 'VEC4' });
    attrs.JOINTS_0 = accessors.length - 1;
    accessors.push({ bufferView: addView(u8(jw), 34962), componentType: 5126, count: n, type: 'VEC4' });
    attrs.WEIGHTS_0 = accessors.length - 1;
    // the joints: nodes after the mesh's, each a child of its parent's
    const J = skin.joints, base = json.nodes.length;
    J.forEach((j) => json.nodes.push({ name: j.name, translation: j.translation.map(Number) }));
    J.forEach((j, k) => {
      if (j.parent >= 0) (json.nodes[base + j.parent].children ??= []).push(base + k);
      else json.scenes[0].nodes.push(base + k);
    });
    const ibm = new Float32Array(16 * J.length);
    J.forEach((j, k) => {
      ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -j.world[0], -j.world[1], -j.world[2], 1], k * 16);
    });
    accessors.push({ bufferView: addView(u8(ibm)), componentType: 5126, count: J.length, type: 'MAT4' });
    const root = J.findIndex((j) => j.parent < 0);
    json.skins = [{ name: `${name} skeleton`, joints: J.map((_, k) => base + k), inverseBindMatrices: accessors.length - 1, ...(root >= 0 ? { skeleton: base + root } : {}) }];
    json.nodes[0].skin = 0;
    // its moves: a clip an animation, each channel a joint's turn or place over the clip's times
    for (const A of animations ?? []) {
      if (!A?.times?.length || !A.channels?.length) continue;
      const T = Float32Array.from(A.times);
      accessors.push({ bufferView: addView(u8(T)), componentType: 5126, count: T.length, type: 'SCALAR', min: [T[0]], max: [T[T.length - 1]] });
      const input = accessors.length - 1;
      const anim = { name: A.name, samplers: [], channels: [] };
      for (const c of A.channels) {
        const v = Float32Array.from(c.values);
        accessors.push({ bufferView: addView(u8(v)), componentType: 5126, count: T.length, type: c.path === 'rotation' ? 'VEC4' : 'VEC3' });
        anim.samplers.push({ input, output: accessors.length - 1, interpolation: 'LINEAR' });
        anim.channels.push({ sampler: anim.samplers.length - 1, target: { node: base + c.joint, path: c.path } });
      }
      if (A.extras) anim.extras = A.extras;
      (json.animations ??= []).push(anim);
    }
  }
  // the images: the photo (clamped), each region's own colour map (an imported model's: repeated)
  const texOf = new Map();
  const addTexture = (T, repeat) => {
    if (texOf.has(T.data)) return texOf.get(T.data);
    // (the same image again in other bytes, a level's regions read back each their own copy: kept once)
    for (const [d, k] of texOf) if (d.length === T.data.length && d.every((v, i) => v === T.data[i])) return texOf.set(T.data, k), k;
    json.images ??= [];
    json.samplers ??= [];
    json.textures ??= [];
    json.images.push({ bufferView: addView(T.data), mimeType: T.mime || 'image/jpeg', name: String(T.name ?? 'photo').replace(/\.[^.]+$/, '') });
    json.samplers.push(repeat ? { magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 } : { magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 });
    json.textures.push({ source: json.images.length - 1, sampler: json.samplers.length - 1 });
    texOf.set(T.data, json.textures.length - 1);
    return json.textures.length - 1;
  };
  const texture = m.texture?.data && m.uv ? addTexture(m.texture, false) : null;
  m.regions.forEach((r, k) => {
    const tris = [];
    for (let t = 0; t < m.reg.length; t++) if (m.reg[t] === k) tris.push(m.idx[t * 3], m.idx[t * 3 + 1], m.idx[t * 3 + 2]);
    if (!tris.length) return;
    const ia = Uint32Array.from(tris);
    accessors.push({ bufferView: addView(u8(ia), 34963), componentType: 5125, count: ia.length, type: 'SCALAR' });
    const own = r.map?.data && m.uv ? addTexture(r.map, true) : null;
    // (its material layers baked: PLAN3 GE; drawn as they are, white under them)
    const L = m.uv && r.layers?.length ? baked?.[used[k] ?? k] ?? null : null;
    // (its tint over its maps: PLAN3 FZ's texture slots)
    const tint = own != null && r.tex?.tint ? hexRgb(r.tex.tint).map(srgbToLinear) : null;
    const c = L ? [1, 1, 1] : tint ?? ((texture != null && own == null) || m.col ? [1, 1, 1] : hexRgb(r.color).map(srgbToLinear));
    // its other maps (normal, roughness, metalness, occlusion, emissive), each a texture; named in extras to read back
    const slots = {};
    for (const [k, T] of Object.entries(r.maps ?? {})) if (T?.data && m.uv) slots[k] = { index: addTexture(T, true), name: T.name ?? `${k}.png` };
    const named = Object.fromEntries(Object.entries(slots).map(([k, s]) => [k, { name: s.name, texture: s.index, ...(r.maps[k].packed ? { packed: true } : {}) }]));
    // (an animated texture: a movie or a GIF, its bytes kept as a file of the object beside the .glb; its meta here)
    const anim = m.uv && r.anim?.data ? animMetaOf(r.anim, animFileName(r.name, k, r.anim.name)) : null;
    const mat = { name: r.name, pbrMetallicRoughness: { baseColorFactor: [...c, 1], metallicFactor: slots.metal || (slots.rough && r.maps.rough.packed) ? 1 : 0, roughnessFactor: slots.rough ? 1 : 0.8 }, doubleSided: true, extras: { simMaterial: r.material, color: r.color, ...(own != null ? { regionMap: r.map.name ?? 'texture.png', ...(L ? { regionMapTexture: own } : {}) } : {}), ...(Object.keys(slots).length ? { regionMaps: named } : {}), ...(anim ? { anim } : {}), ...(r.tex ? { tex: r.tex } : {}), ...(r.look ? { look: r.look } : {}), ...(r.layers?.length ? { layers: r.layers } : {}), ...(r.phys ? { phys: r.phys } : {}), ...(r.wind ? { wind: r.wind } : {}) } };
    if (own != null || texture != null) mat.pbrMetallicRoughness.baseColorTexture = { index: own ?? texture };
    if (slots.normal) mat.normalTexture = { index: slots.normal.index };
    if (slots.ao) mat.occlusionTexture = { index: slots.ao.index };
    if (slots.emissive) (mat.emissiveTexture = { index: slots.emissive.index }), (mat.emissiveFactor = [1, 1, 1]);
    // (glTF keeps roughness in green and metalness in blue of one image: a roughness map there as it is; a metalness
    // map alone there too, unless both are given: then packed into one image here, PLAN3 GE)
    const packedRM = slots.rough && slots.metal && !r.maps.rough.packed ? packedRMs?.[used[k] ?? k] ?? null : null;
    if (packedRM) mat.pbrMetallicRoughness.metallicRoughnessTexture = { index: addTexture(packedRM, true) };
    else if (slots.rough || slots.metal) mat.pbrMetallicRoughness.metallicRoughnessTexture = { index: (slots.rough ?? slots.metal).index };
    if (slots.metal && !slots.rough) mat.pbrMetallicRoughness.roughnessFactor = 0.8;
    // (the layers baked: the material's own textures; the region's own maps stay in the extras above)
    if (L) {
      mat.pbrMetallicRoughness.baseColorTexture = { index: addTexture(L.map, true) };
      mat.normalTexture = { index: addTexture(L.normal, true) };
      mat.pbrMetallicRoughness.metallicRoughnessTexture = { index: addTexture(L.rough, true) };
      mat.pbrMetallicRoughness.metallicFactor = 1;
      mat.pbrMetallicRoughness.roughnessFactor = 1;
      mat.extras.baked = { size: L.size ?? null, key: L.key ?? null };
    }
    json.materials.push(mat);
    json.meshes[0].primitives.push({ attributes: attrs, indices: accessors.length - 1, material: json.materials.length - 1, mode: 4 });
  });
  json.buffers.push({ byteLength: off });
  const bin = new Uint8Array(off);
  for (const [o, b] of chunks) bin.set(b, o);
  let js = enc.encode(JSON.stringify(json));
  const jl = pad4(js.length);
  const total = 12 + 8 + jl + 8 + off;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jl, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(js, 20);
  for (let i = 20 + js.length; i < 20 + jl; i++) out[i] = 0x20;
  dv.setUint32(20 + jl, off, true);
  dv.setUint32(24 + jl, 0x004e4942, true);
  out.set(bin, 28 + jl);
  return out;
}

/**
 * The sim materials a .glb written here gives its regions (material extras), by region name, and a
 * region's own colour map (an imported model's texture, kept: { name, mime, data }).
 */
export function glbRegionMaterials(bytes) {
  try {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const jl = dv.getUint32(12, true);
    const J = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jl)));
    const o = 20 + jl;
    const bin = o + 8 <= bytes.length ? bytes.subarray(o + 8, o + 8 + dv.getUint32(o, true)) : null;
    const image = (ti) => {
      const im = J.images?.[J.textures?.[ti]?.source];
      const v = im ? J.bufferViews[im.bufferView] : null;
      return v && bin ? { mime: im.mimeType ?? 'image/png', data: bin.slice(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength) } : null;
    };
    return (J.materials ?? []).map((q) => {
      // (its layers baked: the base colour texture is the bake's, its own map named apart, PLAN3 GE)
      const ti = q.extras?.baked ? q.extras?.regionMapTexture : q.pbrMetallicRoughness?.baseColorTexture?.index;
      const im = q.extras?.regionMap && ti != null ? image(ti) : null;
      const maps = {};
      for (const [k, s] of Object.entries(q.extras?.regionMaps ?? {})) {
        const got = image(s.texture);
        if (got) maps[k] = { name: s.name, ...got, ...(s.packed ? { packed: true } : {}) };
      }
      return { name: q.name, material: q.extras?.simMaterial ?? null, color: q.extras?.color ?? null, ...(im ? { map: { name: q.extras.regionMap, ...im } } : {}), ...(Object.keys(maps).length ? { maps } : {}), ...(q.extras?.anim ? { anim: q.extras.anim } : {}), ...(q.extras?.tex ? { tex: q.extras.tex } : {}), ...(q.extras?.look ? { look: q.extras.look } : {}), ...(Array.isArray(q.extras?.layers) ? { layers: q.extras.layers } : {}), ...(q.extras?.phys ? { phys: q.extras.phys } : {}), ...(q.extras?.wind ? { wind: q.extras.wind } : {}) };
    });
  } catch {
    return [];
  }
}

/** A .glb's parts (three-free, objects/glbRead.js; kept here for its importers). */
export { readGlb };

/** The engine's own data a .glb carries in its scene's extras (objects/riggedGlb.js: a rigged object's), or null. */
export function glbEngineExtras(bytes) {
  const X = readGlb(bytes)?.json?.scenes?.[0]?.extras?.fireSim;
  return X && typeof X === 'object' ? X : null;
}

/** The names of a layered region's baked maps in an OBJ's .mtl (the packed roughness + metalness as two grey images). */
export const objLayerNames = (B) => ({ map: B.map.name, normal: B.normal.name, rough: B.rough.name.replace(/_roughmetal\.png$/, '_rough.png'), metal: B.rough.name.replace(/_roughmetal\.png$/, '_metal.png') });
/** The mesh as OBJ text (and its .mtl: { obj, mtl }). baked: as writeGlb's (the layers' maps named in the .mtl). */
export function writeObj(mesh, { name = 'object', crease = CREASE_DEFAULT, baked = null } = {}) {
  const m = drawnMesh(mesh, crease);
  const used = [...new Set(mesh.reg)].sort((a, b) => a - b);
  const nrm = m.nrm;
  const L = [`# ${name}: fire-simulation objects`, `mtllib ${name}.mtl`, `o ${name}`];
  const f = (x) => +x.toFixed(6);
  for (let i = 0; i < m.pos.length; i += 3) L.push(m.col ? `v ${f(m.pos[i])} ${f(m.pos[i + 1])} ${f(m.pos[i + 2])} ${f(m.col[i])} ${f(m.col[i + 1])} ${f(m.col[i + 2])}` : `v ${f(m.pos[i])} ${f(m.pos[i + 1])} ${f(m.pos[i + 2])}`);
  if (m.uv) for (let i = 0; i < m.uv.length; i += 2) L.push(`vt ${f(m.uv[i])} ${f(m.uv[i + 1])}`);
  for (let i = 0; i < nrm.length; i += 3) L.push(`vn ${f(nrm[i])} ${f(nrm[i + 1])} ${f(nrm[i + 2])}`);
  const mtl = [`# ${name}`];
  m.regions.forEach((r, k) => {
    const id = r.name.replace(/\s+/g, '_') || `region${k}`;
    const c = hexRgb(r.color);
    // (its other maps by the PBR extension of the .mtl: norm, map_Pr, map_Pm, map_Ke; occlusion as map_ao)
    const MTL = { normal: 'norm', rough: 'map_Pr', metal: 'map_Pm', emissive: 'map_Ke', ao: 'map_ao' };
    const extra = m.uv ? Object.entries(r.maps ?? {}).filter(([, T]) => T?.data).map(([k, T]) => `${MTL[k]} ${T.name ?? `${k}.png`}`) : [];
    // (its material layers baked, PLAN3 GE: their maps in place of its own)
    const B = m.uv && r.layers?.length ? baked?.[used[k] ?? k] : null;
    if (B) {
      const n = objLayerNames(B);
      mtl.push(`newmtl ${id}`, 'Kd 1.0000 1.0000 1.0000', `map_Kd ${n.map}`, `norm ${n.normal}`, `map_Pr ${n.rough}`, `map_Pm ${n.metal}`, '');
    } else mtl.push(`newmtl ${id}`, `Kd ${c.map((v) => v.toFixed(4)).join(' ')}`, ...(r.map?.data && m.uv ? [`map_Kd ${r.map.name ?? 'texture.png'}`] : m.texture && m.uv ? [`map_Kd ${m.texture.name ?? 'photo.jpg'}`] : []), ...extra, '');
    L.push(`g ${id}`, `usemtl ${id}`);
    for (let t = 0; t < m.reg.length; t++) {
      if (m.reg[t] !== k) continue;
      const v = [0, 1, 2].map((j) => m.idx[t * 3 + j] + 1);
      L.push(`f ${v.map((q) => (m.uv ? `${q}/${q}/${q}` : `${q}//${q}`)).join(' ')}`);
    }
  });
  return { obj: L.join('\n') + '\n', mtl: mtl.join('\n') };
}

/** The mesh as binary STL. */
export function writeStl(mesh, { name = 'object' } = {}) {
  const nt = mesh.idx.length / 3;
  const out = new Uint8Array(84 + nt * 50);
  out.set(enc.encode(`fire-simulation ${name}`.slice(0, 79)), 0);
  const dv = new DataView(out.buffer);
  dv.setUint32(80, nt, true);
  const p = mesh.pos;
  for (let t = 0; t < nt; t++) {
    const o = 84 + t * 50;
    const a = mesh.idx[t * 3] * 3, b = mesh.idx[t * 3 + 1] * 3, c = mesh.idx[t * 3 + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    [nx / l, ny / l, nz / l].forEach((v, k) => dv.setFloat32(o + k * 4, v, true));
    [a, b, c].forEach((q, j) => {
      for (let k = 0; k < 3; k++) dv.setFloat32(o + 12 + j * 12 + k * 4, p[q + k], true);
    });
  }
  return out;
}

/** A download of bytes or text (in a browser). */
export function download(name, data, type = 'application/octet-stream') {
  const blob = new Blob([data], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
