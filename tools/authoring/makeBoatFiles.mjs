#!/usr/bin/env node
/**
 * The small boats' library objects (FEAT-276, WP-HULLS): ships/boats/rowboat, motorboat, sailing-dinghy and canoe, made
 * from the boat the world draws (render/rowBoatMesh.js buildRowBoatMesh at its kind's preset, vehicles/boat/rowBoat.js
 * BOAT_PRESETS), not from its voxels: its hull the shape it floats by (sim/buoyancy.js rowBoatHull) as a closed solid
 * (render/rowBoatMesh.js closedHullGeometry: the planking outside and in, its thickness the hull material's, the gunwale's
 * top and the transom), its stripe, strake, floorboards, thwarts, rowlocks and the kind's own (the oars, the outboard,
 * the mast, boom, sail and tiller, the paddle: the fittings' library files) each a piece, each region's look the
 * render/materials.js material the world draws it with; the motor boat's cuddy cabin and windscreen added. Its levels of
 * detail from the same at fewer stations (their method 'hand': made here). Its entry's id, rig (its pivots placed again),
 * hit zones (their boxes round their pieces again), physics and picture file kept; its rev one more (the picture's
 * thumbRev not: the bake redoes it).
 *
 * Its numbers (stations, the levels, each piece's objects, role and material, the pivots, the cabin) are
 * tools/authoring/boatFiles.json's. Run it to remake them after changing the boats' builder or that file:
 *
 *   node tools/authoring/makeBoatFiles.mjs [id …]     (none: all four)
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { writeObject, LIBRARY_DIR } from '../../scripts/devObjects.mjs';
import { readObjectFile } from '../../scripts/objectFileEdit.mjs';

// (the repo's folder: a path with spaces kept as it is)
const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');
export const BOAT_SPEC = JSON.parse(await readFile(new URL('./boatFiles.json', import.meta.url), 'utf8'));

const { buildRowBoatMesh, boatFittings, closedHullGeometry } = await import('../../src/render/rowBoatMesh.js');
const { BOAT_PRESETS } = await import('../../src/vehicles/boat/rowBoat.js');
const { HULL_MATERIALS } = await import('../../src/sim/buoyancy.js');
const { mat, matUnique } = await import('../../src/render/materials.js');
const { bakeObject } = await import('../../src/objects/bakedObjects.js');

/** A boat's params as the world builds it (vehicles/boat/rowBoat.js BOAT_PRESETS). */
export const boatParams = (b) => ({ ...BOAT_PRESETS[b.preset] });

/**
 * The boat the world draws, its hull made a closed solid at ns × nm, its pieces named: → { group, hull, p, dispose }.
 * (The world's two-sided shell and its transom board left out: the solid is both.)
 */
async function worldBoat(b, { ns, nm }) {
  await boatFittings();
  const p = boatParams(b);
  const B = buildRowBoatMesh(p);
  const H = B.hull;
  const t = HULL_MATERIALS[p.material ?? 'wood'].t;
  const byName = (n) => {
    const out = [];
    B.group.traverse((o) => o.name === n && out.push(o));
    return out;
  };
  const shell = byName('Hull')[0];
  const [outMat, inMat] = [shell.material, byName('Hull inside')[0].material].map((M) => {
    // (the same library materials, each face of the solid its front)
    const S = M.userData.matSrc;
    return matUnique(S.kind, { ...S.opts, side: THREE.FrontSide });
  });
  for (const n of ['Hull', 'Hull inside', 'Transom']) for (const o of byName(n)) o.parent.remove(o);
  const solid = new THREE.Mesh(closedHullGeometry(H, { t, ns, nm }), [outMat, inMat]);
  solid.name = 'Hull solid';
  B.group.add(solid);
  B.group.children.unshift(B.group.children.pop()); // (the hull its first piece)
  // the motor boat's cuddy cabin and its windscreen
  if (b.cabin) {
    const c = b.cabin;
    const [xa, xb] = c.x.map((f) => f * p.length);
    const s = Math.max(H.sheer(xa), H.sheer(xb));
    let half = Infinity;
    for (let k = 0; k <= 8; k++) {
      const x = xa + ((xb - xa) * k) / 8;
      half = Math.min(half, H.half(x, H.sheer(x) + c.foot));
    }
    const w = 2 * half * c.inset, y0 = s + c.foot, y1 = s + c.top;
    const paint = mat('paint', { color: p.hullColor, rough: 0.5, wear: 0.15 });
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(xb - xa, y1 - y0, w), paint);
    cabin.position.set((xa + xb) / 2, (y0 + y1) / 2, 0);
    cabin.name = 'Cabin';
    const G = c.glass;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(G.thick, G.height, w * G.inset).translate(0, G.height / 2, 0), mat('glass', { color: 0x9cc4d4, rough: 0.05, opacity: 0.55 }));
    glass.position.set(xa, y1, 0);
    glass.rotation.z = G.lean; // (leaning aft over the helm)
    glass.name = 'Windscreen';
    B.group.add(cabin, glass);
  }
  // the canoe's paddle laid across its thwarts (the world shows it only in the paddler's hands)
  for (const pv of byName('Paddle pivot')) {
    const paddle = pv.children[0];
    paddle.geometry.computeBoundingBox();
    const bb = paddle.geometry.boundingBox, size = bb.getSize(new THREE.Vector3()), mid = bb.getCenter(new THREE.Vector3());
    const long = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z';
    if (long === 'y') paddle.rotation.z = Math.PI / 2;
    if (long === 'z') paddle.rotation.y = Math.PI / 2;
    paddle.updateMatrix();
    paddle.position.copy(mid.applyMatrix4(paddle.matrix).negate());
    const ty = Math.max(...byName('Thwart').map((m) => m.position.y + 0.013));
    pv.position.set(0, ty + Math.min(size.x, size.y, size.z) / 2 + 0.01, Math.min(0.12, p.beam * 0.15));
    pv.rotation.set(0, 0, 0);
    pv.visible = true;
  }
  // (between the rowlocks: the oars' sweep)
  const locks = byName('Rowlock');
  if (locks.length) {
    const at = new THREE.Object3D();
    at.name = 'rowlocks';
    at.position.set(locks.reduce((a, o) => a + o.position.x, 0) / locks.length, Math.max(...locks.map((o) => o.position.y)), 0);
    B.group.add(at);
  }
  B.group.updateMatrixWorld(true);
  return { group: B.group, hull: H, p, byName, dispose: B.dispose };
}

/** The boat baked (objects/bakedObjects.js bakeObject, its builder's frame): → { mesh, pieces, rig }. */
function bake(b, W, keep = null) {
  const S = BOAT_SPEC;
  const parts = [];
  for (const [piece, names] of Object.entries(S.pieces)) {
    if (keep && !keep(piece)) continue;
    const objs = names.flatMap((n) => W.byName(n));
    if (objs.length) parts.push([piece, objs]);
  }
  const skip = [...W.byName('Wash'), ...W.byName('Oar out')];
  // (a piece dropped: its objects left out)
  if (keep) for (const [piece, names] of Object.entries(S.pieces)) if (!keep(piece)) skip.push(...names.flatMap((n) => W.byName(n)));
  const hullMat = HULL_MATERIALS[W.p.material ?? 'wood'].voxel;
  const material = Object.fromEntries(Object.entries(S.materials).map(([k, v]) => [k, v === 'hull' ? hullMat : v]));
  const pivots = Object.entries(b.pivots ?? {}).map(([name, P]) => ({ name, of: W.byName(P.at)[0], parts: P.parts }));
  const out = bakeObject(W.group, parts, { looks: 'mat', frame: 'own', material, pivots, like: 'boat', skip });
  // (each piece's role, tags and its regions' role: boatFiles.json)
  for (const pc of out.pieces) {
    const role = S.roles[pc.name] ?? 'body';
    pc.phys = { role };
    pc.tags = S.tags[pc.name] ?? [];
    for (const r of pc.regions) out.mesh.regions[r].phys = { role };
  }
  return out;
}

/** Each piece's bounds in a mesh: name → [lo, hi]. */
function pieceBounds(mesh, pieces) {
  const B = new Map();
  for (const pc of pieces) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    const R = new Set(pc.regions);
    for (let t = 0; t < mesh.reg.length; t++) {
      if (!R.has(mesh.reg[t])) continue;
      for (let c = 0; c < 3; c++) {
        const i = mesh.idx[t * 3 + c] * 3;
        for (let a = 0; a < 3; a++) (lo[a] = Math.min(lo[a], mesh.pos[i + a])), (hi[a] = Math.max(hi[a], mesh.pos[i + a]));
      }
    }
    if (lo[0] < Infinity) B.set(pc.name, [lo, hi]);
  }
  return B;
}

const r3 = (v) => v.map((x) => +x.toFixed(3));
const moved = (mesh, d) => {
  for (let i = 0; i < mesh.pos.length; i += 3) for (let a = 0; a < 3; a++) mesh.pos[i + a] += d[a];
  return mesh;
};

/** One boat made and written. */
export async function makeBoat(b) {
  const { saveDesign, saveLevelMesh } = await import('../../src/objects/library.js');
  const { centreOnBase } = await import('../../src/objects/meshBuild.js');
  const { store, entry: old } = await readObjectFile(b.id, { root: ROOT });
  const W = await worldBoat(b, BOAT_SPEC.hull);
  const made = bake(b, W);
  W.dispose();
  // (on its base, centred, as its entry was: its transform's pivot 'base')
  const d = centreOnBase(made.mesh);
  const PB = pieceBounds(made.mesh, made.pieces);
  const lo = [0, 1, 2].map((a) => Math.min(...[...PB.values()].map((q) => q[0][a])));
  const hi = [0, 1, 2].map((a) => Math.max(...[...PB.values()].map((q) => q[1][a])));
  const hullB = PB.get('Hull');
  // its rig: the entry's, its sizes and its pivots' places from this mesh
  const piv = new Map(made.rig.pivots.map((q) => [q.name, q]));
  const rig = {
    ...old.rig,
    height: +(hi[1] - lo[1]).toFixed(2),
    length: +(hullB[1][0] - hullB[0][0]).toFixed(2),
    width: +(hullB[1][2] - hullB[0][2]).toFixed(2),
    body: r3([0, 1, 2].map((a) => (hullB[0][a] + hullB[1][a]) / 2)),
    pivots: (old.rig?.pivots ?? []).map((q) => {
      const n = piv.get(q.name);
      if (!n) throw new Error(`${b.id}: no pivot ${q.name} made (boatFiles.json pivots)`);
      return { ...q, at: r3(n.at.map((v, a) => v + d[a])), parts: n.parts };
    }),
  };
  // its hit zones: the entry's, each a box round its piece again
  const hitZones = (old.hitZones ?? []).map((z) => {
    const q = PB.get(z.linkedPart);
    if (!q) throw new Error(`${b.id}: hit zone ${z.id}: no piece ${z.linkedPart}`);
    return { ...z, center: r3(q[0].map((v, a) => (v + q[1][a]) / 2)), size: r3(q[0].map((v, a) => Math.max(0.05, q[1][a] - v))) };
  });
  const { lod: _lod, files: _f, shape: _s, motion: _m, thumb: _t, ...keep } = old;
  const thumbFile = old.thumbFile ?? 'thumb.webp';
  const E0 = await saveDesign(store, made.mesh, {
    entry: { ...keep, notes: b.notes, pieces: made.pieces, rig, hitZones, lod: null, rev: old.rev ?? 0 },
  });
  // its levels: the same boat at fewer stations, the far one without its small bits (their method 'hand': made here)
  let E = E0;
  const L = BOAT_SPEC.levels;
  for (const [k, lv] of L.levels.entries()) {
    const Wk = await worldBoat(b, lv);
    const mk = bake(b, Wk, (piece) => !lv.drop.includes(piece));
    Wk.dispose();
    E = await saveLevelMesh(store, b.id, k + 1, moved(mk.mesh, d), { entry: E, frame: 'file' });
  }
  E = await store.save({ ...E, lod: { ...E.lod, thresholds: L.thresholds }, rev: (old.rev ?? 0) + 1 });
  // (its picture kept, its thumbRev the old rev's: the bake redoes it, FEAT-270)
  const files = (await store.files(b.id)).filter((f) => E.files.some((q) => q.name === f.name)).map((f) => ({ name: f.name, data: Buffer.from(f.data).toString('base64') }));
  // (the index as it was, only its item new: writeObject sorts it all again)
  const IP = join(ROOT, ...LIBRARY_DIR, 'index.json');
  const I0 = JSON.parse(await readFile(IP, 'utf8'));
  const { item } = await writeObject(ROOT, { entry: { ...E, thumb: `library/objects/${b.id}/${thumbFile}` }, files });
  I0.items = I0.items.some((x) => x.id === item.id) ? I0.items.map((x) => (x.id === item.id ? item : x)) : [...I0.items, item];
  await writeFile(IP, JSON.stringify(I0, null, 1) + '\n');
  // (its notes after its tags, as the library's entries have them: the entry's normalizing does not keep them)
  const EP = join(ROOT, ...LIBRARY_DIR, ...b.id.split('/'), 'entry.json');
  const { id, name, tags, ...rest } = JSON.parse(await readFile(EP, 'utf8'));
  await writeFile(EP, JSON.stringify({ id, name, tags, notes: b.notes, ...rest }, null, 1) + '\n');
  const tris = (m) => m.idx.length / 3;
  console.log(`${b.id}: ${tris(made.mesh)} triangles, hull ${rig.length} × ${rig.width} m, pieces ${made.pieces.map((q) => q.name).join(', ')}; levels ${E.lod.levels.map((l) => l.triangles).join(', ')}; pivots ${rig.pivots.map((q) => `${q.name} ${q.at}`).join('; ')}`);
  return E;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  for (const b of BOAT_SPEC.boats) if (!only.length || only.includes(b.id)) await makeBoat(b);
}
