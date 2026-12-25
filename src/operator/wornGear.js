/**
 * The soldier's military helmet and his pack as 📦 library objects (WP-D, FEAT-198/204): once sculpted with him
 * (operator/sculpt.js CHUNKS helmet and pack), now files (kit/headgear/military-helmet, kit/tools/backpack: baked by
 * scripts/bakeWornGear.mjs), one copy, what Objects edits and what any figure wears. Each file holds his sculpt at the
 * four spacings the figures are sculpted at (object.glb full, lod1 game, lod2 far, lod3 low: GEAR_LEVEL), authored at
 * its attach point (the human's rig file: the helmet at the head's seat, the pack at the back), a region per material
 * of his shader ("Shell [op 3]": operator/shader.js draws it by that id, as before) with his ambient occlusion in its
 * colours (the region's colour × occlusion: a plain reader draws it shaded); the pack's other regions are what hangs
 * on it (the radio's antenna, the rope coil and its strap, the bedroll, the manpack and its whip).
 *
 *   loadWornGear(lod)          → { helmet, pack } the sculpt's part data again ({ pos, nrm, id, uv, ao, idx }: the
 *                                helmet in the head's frame, the pack in the figure's), pack.extras { name: geometry in
 *                                the chest bone's frame }; null when the files can't be read (the sculpt then makes them)
 *   opPartData(M, at)          a level's mesh (render/fileModels.js readGlbMesh) as that data, its point's offset added
 *   opDesignMesh(d, at, names) the sculpt's data as a design mesh (objects/design.js' form) for the file (the bake)
 *
 * Pure data but loadWornGear (which reads the files: node at once, a page in the background).
 */

export const HELMET_ID = 'kit/headgear/military-helmet';
export const PACK_ID = 'kit/tools/backpack';
/** Where each is authored: its attach point's place on its bone (the human's rig file's head and back points). */
export const HELMET_AT = [0, 0.064, -0.012];
export const PACK_AT = [0, 0.03, -0.19];
/** The file's level for each sculpt spacing (operator/rig.js LOD). */
export const GEAR_LEVEL = { full: 0, game: 1, far: 2, low: 3 };
/** The operator shader's materials in each (operator/shader.js surf: the id's base colour, sRGB) and their names. */
export const OP_IDS = {
  helmet: { 3: 'Shell', 10: 'Rails', 12: 'Chin straps', 5: 'NVG mount', 14: 'Flag patch', 15: 'Counterweight pouch' },
  pack: { 15: 'Pack', 5: 'Buckles', 12: 'Webbing straps' },
};
export const OP_COLOURS = { 3: '#a38f6e', 5: '#1c1c1c', 10: '#947a5c', 12: '#736147', 14: '#3b3b36', 15: '#7a664d' };
export const OP_MATERIALS = { 3: 'steel', 5: 'plastic', 10: 'plastic', 12: 'fabric', 14: 'fabric', 15: 'fabric' };

/** An sRGB colour (hex) in linear values. */
export function srgbLin(hex) {
  const v = parseInt(String(hex).replace('#', ''), 16) || 0;
  const f = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return [f(((v >> 16) & 255) / 255), f(((v >> 8) & 255) / 255), f((v & 255) / 255)];
}
const opOf = (name) => {
  const m = /\[op (\d+)\]\s*$/.exec(String(name ?? ''));
  return m ? +m[1] : null;
};

/**
 * The sculpt's part data ({ pos, nrm, id, uv, ao, idx }, at: its point's offset taken off) as a design mesh: a region
 * per id (a triangle's id its last vertex's: the shader's flat id is the provoking vertex's), the vertices split
 * where regions meet (each region's own: its id whole), the occlusion as colour, the shader's uv as uv. names: id →
 * the region's name. extras: [{ name, pos, idx, color, material, kind }] more regions (in the same frame, at taken off).
 */
export function opDesignMesh(d, at, names, extras = []) {
  const ntri = d.idx.length / 3;
  const ids = [...new Set(Array.from({ length: ntri }, (_, t) => Math.round(d.id[d.idx[t * 3 + 2]])))].sort((a, b) => a - b);
  const regionOf = new Map(ids.map((id, k) => [id, k]));
  const P = [], N = [], C = [], U = [], I = [], R = [];
  const key = new Map();
  const vert = (v, id) => {
    const k = v * 32 + regionOf.get(id);
    let j = key.get(k);
    if (j !== undefined) return j;
    j = P.length / 3;
    key.set(k, j);
    P.push(d.pos[v * 3] - at[0], d.pos[v * 3 + 1] - at[1], d.pos[v * 3 + 2] - at[2]);
    N.push(d.nrm[v * 3], d.nrm[v * 3 + 1], d.nrm[v * 3 + 2]);
    const c = srgbLin(OP_COLOURS[id] ?? '#808080'), ao = d.ao[v];
    C.push(c[0] * ao, c[1] * ao, c[2] * ao);
    U.push(d.uv[v * 2], d.uv[v * 2 + 1]);
    return j;
  };
  for (let t = 0; t < ntri; t++) {
    const id = Math.round(d.id[d.idx[t * 3 + 2]]);
    I.push(vert(d.idx[t * 3], id), vert(d.idx[t * 3 + 1], id), vert(d.idx[t * 3 + 2], id));
    R.push(regionOf.get(id));
  }
  const regions = ids.map((id) => ({ name: `${names[id] ?? 'Part'} [op ${id}]`, color: OP_COLOURS[id] ?? '#808080', material: OP_MATERIALS[id] ?? 'fabric' }));
  for (const x of extras) {
    const r = regions.length;
    regions.push({ name: x.name, color: x.color, material: x.material ?? 'plastic', ...(x.kind ? { look: { name: x.kind, kind: x.kind, color: x.color, draw: { color: x.color } } } : {}) });
    const v0 = P.length / 3, n = x.pos.length / 3;
    for (let i = 0; i < n; i++) {
      P.push(x.pos[i * 3] - at[0], x.pos[i * 3 + 1] - at[1], x.pos[i * 3 + 2] - at[2]);
      N.push(x.nrm[i * 3], x.nrm[i * 3 + 1], x.nrm[i * 3 + 2]);
      const c = srgbLin(x.color);
      C.push(c[0], c[1], c[2]);
      U.push(0, 0);
    }
    for (let k = 0; k < x.idx.length; k += 3) (I.push(x.idx[k] + v0, x.idx[k + 1] + v0, x.idx[k + 2] + v0), R.push(r));
  }
  return { pos: Float32Array.from(P), nrm: Float32Array.from(N), idx: Uint32Array.from(I), reg: Uint8Array.from(R), regions, col: Float32Array.from(C), uv: Float32Array.from(U), texture: null };
}

/**
 * A level of the file (readGlbMesh's { pos, nrm, col, uv, regions }) as the sculpt's part data again: its operator
 * regions' vertices with their ids, the occlusion out of their colour (over the region's), the shader's uv (glTF's v
 * turned back), its point's offset at added back; extras: its other regions by name, { pos, nrm, idx } each.
 */
export function opPartData(M, at) {
  const nv = M.pos.length / 3;
  const id = new Float32Array(nv).fill(-1), ao = new Float32Array(nv).fill(1);
  const keep = new Uint8Array(nv);
  const idx = [], extras = {};
  for (const r of M.regions) {
    const op = opOf(r.name);
    if (op == null) {
      // (what hangs on it: compacted, its own vertices)
      const map = new Map(), pos = [], nrm = [], I = [];
      for (const v of r.index) {
        let j = map.get(v);
        if (j === undefined) {
          map.set(v, (j = map.size));
          pos.push(M.pos[v * 3] + at[0], M.pos[v * 3 + 1] + at[1], M.pos[v * 3 + 2] + at[2]);
          if (M.nrm) nrm.push(M.nrm[v * 3], M.nrm[v * 3 + 1], M.nrm[v * 3 + 2]);
        }
        I.push(j);
      }
      extras[r.name] = { pos: Float32Array.from(pos), nrm: M.nrm ? Float32Array.from(nrm) : null, idx: Uint32Array.from(I) };
      continue;
    }
    const c = srgbLin(r.color ?? OP_COLOURS[op] ?? '#808080');
    const cm = Math.max(c[0], c[1], c[2]) || 1;
    for (const v of r.index) {
      id[v] = op;
      keep[v] = 1;
      if (M.col) ao[v] = Math.min(1, Math.max(0, Math.max(M.col[v * 3], M.col[v * 3 + 1], M.col[v * 3 + 2]) / cm));
    }
    for (const v of r.index) idx.push(v);
  }
  // (the operator regions' vertices only, in their order)
  const map = new Int32Array(nv).fill(-1);
  let n = 0;
  for (let v = 0; v < nv; v++) if (keep[v]) map[v] = n++;
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2), ids = new Float32Array(n), aos = new Float32Array(n);
  for (let v = 0; v < nv; v++) {
    const j = map[v];
    if (j < 0) continue;
    for (let k = 0; k < 3; k++) (pos[j * 3 + k] = M.pos[v * 3 + k] + at[k]), (nrm[j * 3 + k] = M.nrm ? M.nrm[v * 3 + k] : 0);
    uv[j * 2] = M.uv ? M.uv[v * 2] : 0;
    uv[j * 2 + 1] = M.uv ? 1 - M.uv[v * 2 + 1] : 0;
    ids[j] = id[v];
    aos[j] = ao[v];
  }
  const I = new Uint32Array(idx.length);
  for (let k = 0; k < idx.length; k++) I[k] = map[idx[k]];
  return { pos, nrm, id: ids, uv, ao: aos, idx: I, extras };
}

/**
 * The helmet and the pack for a sculpt spacing (operator/rig.js loadOperatorAssets): their files' level, as the
 * sculpt's part data (the helmet in the head's frame, the pack in the figure's: chest is REST.chest's place).
 * which: the ones to read (the Rig reads the helmet only for a man who wears one: operator/rig.js loadOperatorBody).
 * → { helmet, pack } (the ones read) or null (not read: the sculpt makes them).
 */
export async function loadWornGear(lod, chest, which = ['helmet', 'pack']) {
  const level = GEAR_LEVEL[lod] ?? 1;
  try {
    const F = await import('../render/fileModels.js');
    // (only the level wanted: its file, the page's 📦 copy when edited there; the full ones are megabytes)
    const read = async (id) => {
      const E = JSON.parse(new TextDecoder().decode(await F.fileBytes(id, 'entry.json')));
      const names = [E.main ?? 'object.glb', ...(E.lod?.levels ?? []).map((l) => l.file).filter(Boolean)];
      return F.readGlbMesh(await F.fileBytes(id, names[Math.min(level, names.length - 1)]));
    };
    const want = new Set(which);
    const [h, p] = await Promise.all([want.has('helmet') ? read(HELMET_ID) : null, want.has('pack') ? read(PACK_ID) : null]);
    if ((want.has('helmet') && !h?.pos?.length) || (want.has('pack') && !p?.pos?.length)) return null;
    const helmet = h ? opPartData(h, HELMET_AT) : null;
    const pack = p ? opPartData(p, [PACK_AT[0] + chest[0], PACK_AT[1] + chest[1], PACK_AT[2] + chest[2]]) : null;
    if ((helmet && !helmet.idx.length) || (pack && !pack.idx.length)) return null;
    // (what hangs on the pack in the chest bone's frame)
    if (pack) for (const x of Object.values(pack.extras)) for (let i = 0; i < x.pos.length; i += 3) for (let k = 0; k < 3; k++) x.pos[i + k] -= chest[k];
    return { ...(helmet ? { helmet } : {}), ...(pack ? { pack } : {}) };
  } catch {
    return null;
  }
}
