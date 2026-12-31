/**
 * A land laid from its land file (FEAT-200 stage 7, WP-MODELFILES7): the islands, the camp island, a beach, the rocky
 * coasts and the dragon isle's windows are files now, baked by tools/authoring/landFiles.mjs from their generators
 * (tools/authoring/lands/: authoring code, not the engine's), read by src/files/landFiles.js and made models by
 * src/models/landModel.js. This lays one: what its generator built, the same voxels.
 *
 * A land file holds (its JSON, its arrays decoded from its .bin by src/files/landFiles.js):
 *   cells    the ground as a column per cell, a run of boxes in its generator's order: `xs`, `zs` the cells' corners
 *            (x outer, z inner), `step` their size (the voxel size it was made for); per cell its column's bottom and top
 *            and up to two water tops (0: none), as its generator worked them out (float64), its kind (an index into
 *            `kinds`); `dressing` [[cell, prim]] what stands on a cell (marram, driftwood), laid after it. A kind:
 *            { material, color, noise ([1, 1, 0.5]: the cell's noise times these added to its channels), shift (added to
 *            the noise first), variation, sward? { material, moisture, variation, under (the soil's colour) } }. The
 *            cell's noise: `noise` the build's rng drawn once per cell (× noise), or `hash` { seed, amp } a hash of the
 *            cell's place ((hash − 0.5) × amp), as its generator made it. A kind with `blend` [a, b, c] (a beach's bands
 *            fading into each other: the wet strand, the dry sand, the dunes) is its three colours (each plus its noise)
 *            blended by the cell's fades `fadeA` (a to b) then `fadeB` (to c), worked out in that order.
 *   columns  height-field prims (shape 'columns') as they were: their lo and hi arrays decoded (float32, as made)
 *   prims    the rest of its prims after the cells (a pier, a hut, a waterfall's rock, boats), plain data; an item
 *            { "@cenote": k } stands for the carves of its features' k-th cenote (src/world/gen/terrain/cenote.js
 *            cenoteCarves: a shaft and a passage cut by tests, made from its record and exit); an item { "@boat": { params,
 *            at, index } } a rowing boat moored there (vehicles/boat/rowBoat.js placeRowBoat: its hull is cut by a test too)
 *   built    what else its generator returned (the sea, portals, floats, spawn, rivers, cenotes, a shore's small things)
 *
 *   layLand(file, { h, rng }) → what its generator returned: { prims, ...built }
 *
 * Pure: no three.js, no DOM.
 */
import { cenoteCarves } from './cenote.js';
import { placeRowBoat } from '../../../vehicles/boat/rowBoat.js';

/** A hash of a cell's place (the generators': models' hash2), 0..1. */
export function hash2(i, k, s) {
  let n = (Math.imul(i, 374761393) + Math.imul(k, 668265263) + Math.imul(s, 982451653)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** The ground's prims of a cells block, in its generator's order. */
function cellPrims(C, rng, out) {
  const { xs, zs, step, kinds } = C;
  const nz = zs.length;
  const dress = new Map();
  for (const [c, p] of C.dressing ?? []) {
    if (!dress.has(c)) dress.set(c, []);
    dress.get(c).push(p);
  }
  for (let ix = 0; ix < xs.length; ix++) {
    const x = xs[ix];
    for (let iz = 0; iz < nz; iz++) {
      const z = zs[iz];
      const c = ix * nz + iz;
      const n0 = C.noise ? rng() * C.noise : C.hash ? (hash2(ix, iz, C.hash.seed) - 0.5) * C.hash.amp : 0;
      const K = kinds[C.kind[c]];
      const y = C.top[c];
      const bottom = C.bottom[c];
      const n = K.shift ? n0 + K.shift : n0;
      const tint = (base) => (K.noise ? base.map((b, j) => (K.noise[j] ? b + n * K.noise[j] : b)) : base);
      let color;
      if (K.blend) {
        const [A, B2, C2] = K.blend.map(tint);
        const t = C.fadeA[c], u = C.fadeB[c];
        const ab = A.map((v, j) => v + (B2[j] - v) * t);
        color = ab.map((v, j) => v + (C2[j] - v) * u);
      } else color = tint(K.color);
      if (K.sward) {
        const S = K.sward;
        out.push({ shape: 'box', min: [x, bottom, z], max: [x + step, y - step, z + step], material: K.material, anchored: true, color: S.under, variation: K.variation });
        out.push({ shape: 'box', min: [x, y - step, z], max: [x + step, y, z + step], material: S.material, moisture: S.moisture, color, variation: S.variation, anchored: true });
      } else out.push({ shape: 'box', min: [x, bottom, z], max: [x + step, y, z + step], material: K.material, anchored: true, color, variation: K.variation });
      if (C.water1?.[c]) out.push({ shape: 'box', min: [x, y, z], max: [x + step, C.water1[c], z + step], material: 'water' });
      if (C.water2?.[c]) out.push({ shape: 'box', min: [x, y, z], max: [x + step, C.water2[c], z + step], material: 'water' });
      const d = dress.get(c);
      if (d) for (const p of d) out.push(structuredClone(p));
    }
  }
}

/** What its generator built, from its file (decoded: src/files/landFiles.js). h: the world's voxel size; rng: the build's. */
export function layLand(file, { h, rng = Math.random } = {}) {
  const prims = [];
  if (file.cells) cellPrims(file.cells, rng, prims);
  for (const L of file.columns ?? []) prims.push({ ...L, lo: L.lo.slice(), hi: L.hi.slice() });
  const cenotes = (file.features ?? []).filter((f) => f.kind === 'cenote');
  for (const p of file.prims ?? []) {
    if (p && p['@cenote'] != null) {
      const F = cenotes[p['@cenote']];
      prims.push(...cenoteCarves(F.feature, { h: F.h ?? h, sea: F.sea, W: F.W, D: F.D, exit: F.exit }).prims);
    } else if (p && p['@boat']) {
      const B = p['@boat'];
      prims.push(...placeRowBoat(B.params, B.at, h, B.index).prims);
    } else prims.push(structuredClone(p));
  }
  return { prims, ...structuredClone(file.built ?? {}) };
}
