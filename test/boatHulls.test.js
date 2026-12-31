// FEAT-276 (WP-HULLS): the small boats' library objects have their hull. They were baked once by a builder that drew each
// station's cross-section as a flat sheet and nothing between them (12 loose slivers, a "sawtooth"); now
// tools/authoring/makeBoatFiles.mjs makes them from the boat the world draws (render/rowBoatMesh.js), the hull a closed
// solid. Each one's hull, at every level of detail, is one closed piece of the size its model gives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readGlbMesh } from '../src/objects/glbRead.js';
import { rowBoatHull } from '../src/sim/buoyancy.js';
import { BOAT_PRESETS } from '../src/vehicles/boat/rowBoat.js';

const SPEC = JSON.parse(fs.readFileSync(new URL('../tools/authoring/boatFiles.json', import.meta.url), 'utf8'));
const dir = (id) => new URL(`../public/library/objects/${id}/`, import.meta.url);

/** A set of triangles' pieces (welded by position): { tris, parts: [their triangle counts, largest first], open: edges of one triangle, lo, hi }. */
function shapeOf(M, regionNames) {
  const key = new Map();
  const vid = (i) => {
    const k = `${Math.round(M.pos[i * 3] * 1e4)},${Math.round(M.pos[i * 3 + 1] * 1e4)},${Math.round(M.pos[i * 3 + 2] * 1e4)}`;
    if (!key.has(k)) key.set(k, key.size);
    return key.get(k);
  };
  const T = [];
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const r of M.regions) {
    if (!regionNames.has(r.name)) continue;
    for (let t = 0; t < r.index.length; t += 3) {
      T.push([vid(r.index[t]), vid(r.index[t + 1]), vid(r.index[t + 2])]);
      for (let c = 0; c < 3; c++) for (let a = 0; a < 3; a++) (lo[a] = Math.min(lo[a], M.pos[r.index[t + c] * 3 + a])), (hi[a] = Math.max(hi[a], M.pos[r.index[t + c] * 3 + a]));
    }
  }
  const up = Array.from({ length: key.size }, (_, i) => i);
  const find = (x) => {
    while (up[x] !== x) x = up[x] = up[up[x]];
    return x;
  };
  const E = new Map();
  for (const [a, b, c] of T) {
    up[find(b)] = find(a);
    up[find(c)] = find(a);
    for (const [p, q] of [[a, b], [b, c], [c, a]]) if (p !== q) E.set(p < q ? `${p}_${q}` : `${q}_${p}`, (E.get(p < q ? `${p}_${q}` : `${q}_${p}`) ?? 0) + 1);
  }
  const n = new Map();
  for (const [a] of T) n.set(find(a), (n.get(find(a)) ?? 0) + 1);
  return { tris: T.length, parts: [...n.values()].sort((a, b) => b - a), open: [...E.values()].filter((v) => v === 1).length, lo, hi };
}

for (const b of SPEC.boats) {
  test(`${b.id}: its hull one closed piece of its model's size, at every level (FEAT-276)`, () => {
    const E = JSON.parse(fs.readFileSync(new URL('entry.json', dir(b.id)), 'utf8'));
    const hullPiece = E.pieces.find((p) => p.name === 'Hull');
    assert.ok(hullPiece, 'a Hull piece');
    const names = new Set(hullPiece.regions.map((k) => E.parts[k].name.replace(/^object \/ /, '')));
    const H = rowBoatHull({ ...BOAT_PRESETS[b.preset] });
    for (const file of ['object.glb', ...(E.lod?.levels ?? []).map((l) => l.file)]) {
      const M = readGlbMesh(new Uint8Array(fs.readFileSync(new URL(file, dir(b.id)))));
      assert.ok(M, `${file} reads`);
      const S = shapeOf(M, names);
      assert.ok(S.tris > 100, `${file}: the hull drawn (${S.tris} triangles)`);
      // (one piece: no loose bits beyond 1 % of its triangles; closed: no edge of only one triangle)
      assert.ok(S.parts[0] >= 0.99 * S.tris, `${file}: the hull one piece, not fragments (${S.parts.slice(0, 6).join(', ')} of ${S.tris})`);
      assert.equal(S.open, 0, `${file}: the hull closed`);
      const size = [0, 1, 2].map((a) => S.hi[a] - S.lo[a]);
      const near = (v, w, what) => assert.ok(Math.abs(v - w) <= 0.03 * w, `${file}: its ${what} ${v.toFixed(3)} m, its model's ${w.toFixed(3)} m`);
      near(size[0], H.L, 'length');
      near(size[2], H.B, 'beam');
      near(size[1], H.D, 'depth (keel to the sheer at the stem)');
    }
    // its entry's rig and hit zone as big as its hull
    assert.ok(Math.abs(E.rig.length - H.L) < 0.05 && Math.abs(E.rig.width - H.B) < 0.05, 'its rig the hull\'s size');
    const zone = E.hitZones.find((z) => z.linkedPart === 'Hull');
    assert.ok(zone && Math.abs(zone.size[0] - H.L) < 0.05, 'its hull\'s hit zone round the hull');
  });
}

test('the world\'s boats: the stripe and the strake along each side, no sheet across the boat (FEAT-276)', async () => {
  const { buildRowBoatMesh } = await import('../src/render/rowBoatMesh.js');
  for (const kind of Object.keys(BOAT_PRESETS)) {
    const B = buildRowBoatMesh({ ...BOAT_PRESETS[kind] });
    for (const name of ['Stripe', 'Strake']) {
      const m = B.group.children.find((o) => o.name === name);
      assert.ok(m, `${kind}: its ${name}`);
      const P = m.geometry.attributes.position, I = m.geometry.index;
      let across = 0;
      for (let t = 0; t < I.count; t += 3) {
        const z = [0, 1, 2].map((c) => P.getZ(I.getX(t + c)));
        if (Math.min(...z) < -0.1 && Math.max(...z) > 0.1) across++;
      }
      assert.equal(across, 0, `${kind}: its ${name}'s triangles each on one side`);
    }
    B.dispose();
  }
});
