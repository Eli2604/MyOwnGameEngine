// A creature of parts, built by its (old) code at two sizes, captured as a parts figure (render/partFigures.js).
import { repo } from './lib.mjs';
const { writeFigure } = await repo('src/objects/figureFile.js');

const close = (a, b) => Math.abs(a - b) <= 1e-5 * Math.max(1, Math.abs(a), Math.abs(b));
const r6 = (v) => Math.round(v * 1e9) / 1e9;

function hashArr(a) {
  const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619) >>> 0;
  return `${a.constructor.name}:${a.length}:${h}`;
}

/** A figures' writer: geometries shared by content across variants. */
export function makeWriter() {
  const geos = {}; // key → geo
  const byHash = new Map();
  const variants = {};
  const geoKey = (g) => {
    const attrs = {};
    for (const n of ['position', 'normal', 'uv']) {
      const a = g.getAttribute(n);
      if (!a) continue;
      if (a.isInterleavedBufferAttribute) throw new Error('interleaved');
      attrs[n] = { array: Float32Array.from(a.array), itemSize: a.itemSize, normalized: false };
    }
    const index = g.index ? { array: g.index.array.length && Math.max(...g.index.array) > 65535 ? Uint32Array.from(g.index.array) : Uint16Array.from(g.index.array) } : null;
    const h = Object.entries(attrs).map(([n, a]) => n + hashArr(a.array)).join('|') + (index ? hashArr(index.array) : '');
    if (byHash.has(h)) return byHash.get(h);
    const k = `g${Object.keys(geos).length}`;
    geos[k] = { attributes: attrs, index };
    byHash.set(h, k);
    return k;
  };
  return { geos, variants, geoKey };
}

/** Linear in x: v1 at x = 1, v2 at x = 2 → number or { l: [a, b] }. */
export function linOf(v1, v2, where) {
  if (close(v1, v2)) return r6(v1);
  const b = v2 - v1, a = v1 - b;
  return { l: [r6(a), r6(b)] };
}

/**
 * Capture F1 (built at x = 1) and F2 (x = 2) as a variant. matDesc(m) → the material's description.
 * skip: F's keys not captured (the renderer adds them). node(mesh, N): more of a node to keep (the dragon's
 * countershade). A geometry ∝ size on some axes only (a limb's unit length along y, scaled when posed) keeps
 * N.ga ([1, 0, 1]: the axes that grow); a mesh of several materials keeps N.m as their list and N.gr its groups.
 */
export function capture(Wr, key, F1, F2, matDesc, { skip = [], fixed = false, node = null } = {}) {
  // (fixed: a figure of one size, F2 = F1: its places and lengths kept as they are)
  const close2 = (a, b) => fixed || close(a, b);
  const nodes = [];
  const idx = new Map();
  const mats = [];
  const midx = new Map();
  const matOf = (m, m2) => {
    if (midx.has(m)) return midx.get(m);
    mats.push(matDesc(m, m2, linOf));
    midx.set(m, mats.length - 1);
    return mats.length - 1;
  };
  const walk = (a, b, parent) => {
    if (a.children.length !== b.children.length || a.type !== b.type) throw new Error(`${key}: the two builds differ at ${a.name || a.type}`);
    const N = { p: parent };
    if (a.name) N.name = a.name;
    const P = a.position, Q = b.position;
    for (const c of ['x', 'y', 'z']) if (!close2(Q[c], 2 * P[c])) throw new Error(`${key}: a node's place not ∝ size (${P[c]} vs ${Q[c]})`);
    if (P.x || P.y || P.z) N.t = [r6(P.x), r6(P.y), r6(P.z)];
    const R = a.rotation;
    if (R.x || R.y || R.z || R.order !== 'XYZ') N.r = [r6(R.x), r6(R.y), r6(R.z), ...(R.order !== 'XYZ' ? [R.order] : [])];
    const S = a.scale;
    if (!close(S.x, b.scale.x) || !close(S.y, b.scale.y) || !close(S.z, b.scale.z)) throw new Error(`${key}: a scale ∝ size`);
    if (S.x !== 1 || S.y !== 1 || S.z !== 1) N.s = [r6(S.x), r6(S.y), r6(S.z)];
    if (!a.visible) N.v = 0;
    if (a.isMesh) {
      const g1 = a.geometry, g2 = b.geometry;
      const p1 = g1.attributes.position.array, p2 = g2.attributes.position.array;
      if (!fixed) {
        // (each axis ∝ size, or the same at both: a unit length the pose scales)
        const ga = [0, 1, 2].map((c) => {
          let grows = true, same = true;
          for (let i = c; i < p1.length; i += 3) {
            if (!close(p2[i], 2 * p1[i])) grows = false;
            if (!close(p2[i], p1[i])) same = false;
          }
          if (!grows && !same) throw new Error(`${key}: a geometry not ∝ size`);
          return grows ? 1 : 0;
        });
        if (ga.some((v) => !v)) N.ga = ga;
      }
      N.g = Wr.geoKey(g1);
      if (Array.isArray(a.material)) {
        N.m = a.material.map((m, i) => matOf(m, b.material[i]));
        N.gr = g1.groups.map((q) => [q.start, q.count, q.materialIndex]);
      } else N.m = matOf(a.material, b.material);
      if (a.isInstancedMesh) N.fur = 1;
      N.cs = a.castShadow ? 1 : 0;
      N.rs = a.receiveShadow ? 1 : 0;
      // (a feather's own seed: its flicker's phase, the shader's aSeed)
      const sd = a.geometry.getAttribute('aSeed');
      if (sd) N.seed = r6(sd.array[0]);
      if (a.renderOrder) N.ro = a.renderOrder;
      node?.(a, N);
    }
    const k = nodes.length;
    nodes.push(N);
    idx.set(a, k);
    for (let i = 0; i < a.children.length; i++) walk(a.children[i], b.children[i], k);
  };
  walk(F1.root, F2.root, -1);
  const ref = (v1, v2, at) => {
    if (v1?.isObject3D) {
      if (!idx.has(v1)) throw new Error(`${key}: ${at} not in the tree`);
      return { o: idx.get(v1) };
    }
    if (v1?.isMaterial) return { m: matOf(v1, v2) };
    if (typeof v1 === 'number') return linOf(v1, v2, at);
    if (Array.isArray(v1)) return v1.map((q, i) => ref(q, v2[i], `${at}.${i}`));
    if (v1 && typeof v1 === 'object') {
      if (v1.isVector3 || v1.isColor || ArrayBuffer.isView(v1) || v1.isBufferGeometry) throw new Error(`${key}: ${at} kept: a ${v1.constructor.name}`);
      return Object.fromEntries(Object.entries(v1).map(([k, q]) => [k, ref(q, v2[k], `${at}.${k}`)]));
    }
    return v1;
  };
  const refs = {};
  for (const [k, v] of Object.entries(F1)) {
    if (k === 'root' || k.startsWith('_') || skip.includes(k) || typeof v === 'function') continue;
    refs[k] = ref(v, F2[k], k);
  }
  Wr.variants[key] = { nodes, materials: mats, refs, geometries: [...new Set(nodes.filter((n) => n.g).map((n) => n.g))] };
  return Wr.variants[key];
}

/** A plain material's description, else a library's, else a fur's (fur(m) the renderer's own). */
export function plainDesc(m) {
  const d = { kind: 'plain', color: '#' + m.color.getHexString(), roughness: r6(m.roughness), metalness: r6(m.metalness) };
  if (m.emissive && (m.emissive.r || m.emissive.g || m.emissive.b)) (d.emissive = '#' + m.emissive.getHexString()), (d.emissiveIntensity = r6(m.emissiveIntensity));
  if (m.side) d.side = m.side;
  if (m.userData.matSrc) return { kind: 'lib', lib: m.userData.matSrc.kind, opts: JSON.parse(JSON.stringify(m.userData.matSrc.opts ?? {})) };
  return d;
}

export function write(Wr, name, def, data = {}) {
  // (a variant the same as one before it: written as that one's, { as: key })
  const seen = new Map();
  for (const [k, v] of Object.entries(Wr.variants)) {
    const j = JSON.stringify(v);
    if (seen.has(j)) Wr.variants[k] = { as: seen.get(j) };
    else seen.set(j, k);
  }
  return writeFigure({ name, geometries: Wr.geos, data: { kind: 'parts', default: def, variants: Wr.variants, ...data } });
}
