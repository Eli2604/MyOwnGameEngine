// WP-D (FEAT-198/204): the soldier's military helmet and his pack are 📦 library objects (kit/headgear/military-helmet,
// kit/tools/backpack), their files his sculpt's at each spacing he is sculpted at (operator/wornGear.js). What the
// figure is made from (operator/rig.js loadOperatorAssets) is the same as the sculpt made: the same triangles at each
// spacing (counted from the sculpt before the change), the same shapes, materials (his shader's ids) and occlusion.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { sculptParts, LOD, REST } from '../src/operator/rig.js';
import { loadWornGear, opPartData, opDesignMesh, HELMET_ID, PACK_ID, HELMET_AT, PACK_AT, GEAR_LEVEL, OP_IDS } from '../src/operator/wornGear.js';
import { readGlbMesh } from '../src/render/fileModels.js';
import { garmentOf } from '../src/operator/garmentWear.js';
import { registerEntries } from '../src/objects/modelLibrary.js';

const DIR = (id) => new URL(`../public/library/objects/${id}/`, import.meta.url);
const ENTRY = (id) => JSON.parse(fs.readFileSync(new URL('entry.json', DIR(id)), 'utf8'));
// (the sculpt's triangles at each spacing, counted before the helmet and the pack left it: 2026-12-23)
const SCULPT_TRIS = {
  helmet: { full: 125276, game: 60904, far: 26788, low: 5628 },
  pack: { full: 66524, game: 37052, far: 16476, low: 3104 },
};
/** Per material id: its triangles (by their last vertex's id: the shader's flat one), bounds and mean occlusion. */
function byId(d) {
  const out = {};
  for (let t = 0; t < d.idx.length; t += 3) {
    const id = Math.round(d.id[d.idx[t + 2]]);
    const R = (out[id] ??= { tris: 0, lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity], ao: 0 });
    R.tris++;
    for (let k = 0; k < 3; k++) {
      const v = d.idx[t + k];
      R.ao += d.ao[v] / 3;
      for (let a = 0; a < 3; a++) (R.lo[a] = Math.min(R.lo[a], d.pos[v * 3 + a])), (R.hi[a] = Math.max(R.hi[a], d.pos[v * 3 + a]));
    }
  }
  for (const R of Object.values(out)) R.ao /= R.tris;
  return out;
}

test('the helmet and the pack read from their files are the sculpt\'s, at every spacing', async () => {
  for (const lod of Object.keys(GEAR_LEVEL)) {
    const G = await loadWornGear(lod, REST.chest.toArray());
    assert.ok(G, `${lod}: read`);
    assert.equal(G.helmet.idx.length / 3, SCULPT_TRIS.helmet[lod], `${lod}: the helmet's triangles`);
    assert.equal(G.pack.idx.length / 3, SCULPT_TRIS.pack[lod], `${lod}: the pack's triangles`);
  }
  // the coarsest: id by id the same shape and occlusion as the sculpt makes it now
  const R = await sculptParts(['helmet', 'pack'], LOD.low, { sync: true });
  const G = await loadWornGear('low', REST.chest.toArray());
  for (const k of ['helmet', 'pack']) {
    const A = byId(R[k]), B = byId(G[k]);
    assert.deepEqual(Object.keys(B).sort(), Object.keys(A).sort(), `${k}: its materials`);
    assert.deepEqual(Object.keys(A).map(Number).filter((i) => !OP_IDS[k][i]), [], `${k}: each id named`);
    for (const id of Object.keys(A)) {
      assert.equal(B[id].tris, A[id].tris, `${k} ${id}: triangles`);
      for (let a = 0; a < 3; a++) {
        assert.ok(Math.abs(B[id].lo[a] - A[id].lo[a]) < 1e-4 && Math.abs(B[id].hi[a] - A[id].hi[a]) < 1e-4, `${k} ${id}: bounds`);
      }
      assert.ok(Math.abs(B[id].ao - A[id].ao) < 0.01, `${k} ${id}: occlusion ${B[id].ao} against ${A[id].ao}`);
    }
  }
  // the flag's patch keeps its uv (the shader draws the flag by it)
  const flag = (d) => {
    let s = 0;
    for (let v = 0; v < d.id.length; v++) if (Math.round(d.id[v]) === 14) s += Math.abs(d.uv[v * 2]) + Math.abs(d.uv[v * 2 + 1]);
    return s;
  };
  assert.ok(flag(G.helmet) > 0 && Math.abs(flag(G.helmet) / flag(R.helmet) - 1) < 0.05, 'the flag\'s uv');
});

test('what hangs on the pack: its file\'s pieces where the code put them', async () => {
  const G = await loadWornGear('game', REST.chest.toArray());
  const X = G.pack.extras;
  for (const n of ['Antenna', 'Rope coil', 'Coil strap', 'Bedroll', 'Manpack radio', 'Whip antenna']) assert.ok(X[n]?.idx.length, n);
  // (the antenna as operator/rig.js made it, in the chest bone's frame)
  const V3 = (a) => new THREE.Vector3(...a);
  const ant = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[-0.1, 1.46, -0.26], [-0.115, 1.7, -0.255], [-0.14, 1.95, -0.24], [-0.16, 2.05, -0.235]].map((a) => V3(a).sub(REST.chest))), 16, 0.0045, 6);
  ant.computeBoundingBox();
  const B = new THREE.Box3().setFromArray(X.Antenna.pos);
  assert.ok(B.min.distanceTo(ant.boundingBox.min) < 1e-4 && B.max.distanceTo(ant.boundingBox.max) < 1e-4);
  const bed = new THREE.Box3().setFromArray(X.Bedroll.pos);
  assert.ok(bed.getCenter(new THREE.Vector3()).distanceTo(V3([0, 1.6, -0.31]).sub(REST.chest)) < 1e-3);
});

test('the files: library objects at their points, levels hand-made from the sculpt; the helmet a rigid garment', () => {
  const H = ENTRY(HELMET_ID), Pk = ENTRY(PACK_ID);
  for (const E of [H, Pk]) {
    assert.equal(E.transform.pivot, 'origin', `${E.id}: authored at its point`);
    assert.equal(E.lod.levels.length, 3, E.id);
    assert.ok(E.lod.levels.every((l) => l.method === 'hand' && l.locked), E.id);
    assert.ok(E.parts.some((p) => / \[op \d+\]$/.test(p.name)), `${E.id}: drawn by his shader's materials`);
  }
  registerEntries([H]);
  assert.deepEqual([garmentOf(HELMET_ID).kind, garmentOf(HELMET_ID).fit], ['headwear', 'rigid']);
  // the helmet's crown at the head point's seat, the pack behind the back point
  const M = readGlbMesh(new Uint8Array(fs.readFileSync(new URL('object.glb', DIR(HELMET_ID)))));
  const hb = new THREE.Box3().setFromArray(M.pos);
  assert.ok(hb.max.y > 0.05 && hb.max.y < 0.15 && hb.min.y < -0.05, `the helmet about its seat: ${hb.min.y.toFixed(3)}…${hb.max.y.toFixed(3)}`);
  assert.deepEqual(HELMET_AT, [0, 0.064, -0.012]);
  assert.deepEqual(PACK_AT, [0, 0.03, -0.19]);
});

test('opDesignMesh and opPartData: the sculpt\'s data through a design mesh and back', () => {
  // (a quad of two materials, its middle edge shared: split where they meet, each its own id)
  const d = { pos: Float32Array.from([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), nrm: Float32Array.from([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), id: Float32Array.from([3, 3, 5, 3]), uv: Float32Array.from([0, 0, 0.5, 0, 0.5, 0.5, 0, 0.5]), ao: Float32Array.from([1, 0.5, 0.25, 0.8]), idx: Uint32Array.from([0, 1, 2, 0, 2, 3]) };
  const m = opDesignMesh(d, [0, 1, 0], { 3: 'Shell', 5: 'Mount' });
  assert.deepEqual(m.regions.map((r) => r.name), ['Shell [op 3]', 'Mount [op 5]']);
  // (as a reader has it: its regions' triangles, glTF's v turned)
  const M = { pos: m.pos, nrm: m.nrm, col: m.col, uv: Float32Array.from(m.uv, (x, i) => (i % 2 ? 1 - x : x)), regions: m.regions.map((r, k) => ({ ...r, index: Uint32Array.from(m.idx.filter((_, i) => m.reg[Math.floor(i / 3)] === k)) })) };
  const back = opPartData(M, [0, 1, 0]);
  assert.equal(back.idx.length, 6);
  const B = byId(back);
  assert.equal(B[5].tris, 1);
  assert.equal(B[3].tris, 1);
  for (let v = 0; v < back.id.length; v++) {
    const i = [0, 1, 2, 3].find((j) => Math.hypot(d.pos[j * 3] - back.pos[v * 3], d.pos[j * 3 + 1] - back.pos[v * 3 + 1]) < 1e-6);
    assert.ok(Math.abs(back.ao[v] - d.ao[i]) < 0.01, 'its occlusion');
    assert.ok(Math.abs(back.uv[v * 2 + 1] - d.uv[i * 2 + 1]) < 1e-6, 'its uv');
  }
});

test('the figure made from them: his helmet and pack the files\' levels, what hangs on the pack shown by his loadout', async () => {
  // (his textures are canvases: a fake page, as test/clothFigure.test.js's)
  const { installFakeDom } = await import('./fakeDom.js');
  const doc = installFakeDom();
  const mk = doc.createElement.bind(doc);
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
  globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
  globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
  const { loadOperatorAssets, OperatorFigure } = await import('../src/operator/rig.js');
  const { fullKit } = await import('../src/ai/loadout.js');
  const A = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });
  assert.equal(A.wornFrom, 'file', 'read from the library');
  assert.equal(A.helmet.index.count / 3, SCULPT_TRIS.helmet.low);
  assert.equal(A.pack.index.count / 3, SCULPT_TRIS.pack.low);
  for (const k of ['aId', 'aUV', 'aAO']) assert.ok(A.helmet.attributes[k] && A.pack.attributes[k], `his shader's ${k}`);
  const fig = new OperatorFigure(A, { zones: false });
  assert.equal(fig.parts.helmet.children[0].geometry, A.helmet);
  // (WP-SHADERCOST: his kit's material, his uniforms in its own small program: operator/shader.js makeOperatorKitMaterial)
  assert.equal(fig.parts.helmet.children[0].material, fig.kitMat, 'drawn by his kit\'s material');
  assert.equal(fig.kitMat.userData.U, fig.mat.userData.U, 'his own uniforms');
  assert.equal(fig.parts.pack.children[0].geometry, A.pack);
  fig.setLoadout(fullKit(undefined, { pack: 'rucksack', radio: 'manpack', rope: true }));
  const geos = [];
  fig.parts.pack.traverse((m) => m.isMesh && m.visible && geos.push(m.geometry));
  assert.equal(A.coil.length, 1);
  for (const g of [A.antenna, A.bedroll, A.manpack, A.whip, A.coil[0], A.coilStrap]) assert.ok(g && geos.includes(g), 'what hangs on it, from its file');
});
