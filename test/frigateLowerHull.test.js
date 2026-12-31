// AAA-13 (1) (WP-HULL): the frigate's lower hull one smooth skin lofted on her frames from the keel up to the main
// wale (render/frigateHull.js lowerHullGrid, lowerHull; src/files/rules/frigateSkin.json), not a plank part per
// strake with its edges set in (a stepped bottom edge where a trough bared her); the planking lines in its normals.
// Her hull's parts are library files since WP-PLACEPARTS6 (FEAT-491 stage 6a: ships/parts/frigate/hull, made by
// tools/authoring/makeFrigateParts.mjs from render/frigateHull.js at its REV; test/placeParts6.test.js holds the files to
// that code): the skin's parts here are that code's, read from git.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lowerHullGrid, hullPoint, SKIN_TOP } from '../src/render/frigateHull.js';
import { oldHull } from '../tools/authoring/makeFrigateParts.mjs';
import { frigateLayout, sternX, stemX } from '../src/vehicles/ship/frigateLayout.js';
import SKIN from '../src/files/rules/frigateSkin.json' with { type: 'json' };

const L = frigateLayout();
const STEP = 0.003; // (m: the most a vertex may stand off her face, a few mm)

test('along every frame, keel to the main wale, the skin is continuous: on her face, no step across a strake seam', () => {
  for (const s of [1, -1]) {
    const G = lowerHullGrid(L, s);
    assert.equal(G.bounds.length, SKIN_TOP + 1, 'every strake boundary a column of the grid');
    assert.ok(G.rows.every((r) => r.length === G.cols.length), 'one grid: the same columns on every frame');
    G.rows.forEach((row, i) => {
      for (let j = 0; j < row.length; j++) {
        const p = row[j];
        const q = hullPoint(p[0], p[1], s);
        assert.ok(Math.abs(p[2] - q[2]) < STEP, `frame ${i}, column ${j}: ${Math.abs(p[2] - q[2]).toFixed(4)} m off her face`);
        if (j) {
          const o = row[j - 1];
          assert.ok(p[1] >= o[1] - 1e-6, `frame ${i}, column ${j}: up the frame`);
          assert.ok(Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]) < 0.5, `frame ${i}, column ${j}: no gap`);
        }
      }
      // (the strake seams: the points either side of each on her face, the seam a point of the frame)
      for (let k = 1; k < SKIN_TOP; k++) {
        const j = G.bounds[k];
        const a = row[j - 1], b = row[j], c = row[j + 1];
        for (const p of [a, b, c]) assert.ok(Math.abs(p[2] - hullPoint(p[0], p[1], s)[2]) < STEP, `frame ${i}: seam ${k} not stepped`);
      }
    });
    // its top the main wale's foot, its foot the keel
    assert.ok(G.rows.every((r) => Math.abs(r[r.length - 1][1] - SKIN.top) < 1e-6), 'up to the wale');
    const mid = G.rows[Math.floor(G.rows.length / 2)];
    assert.ok(mid[0][1] < -4.5, `down to the keel (${mid[0][1]})`);
  }
});

test('the planking lines are in its normals: leaned at each seam, smooth between', () => {
  const G = lowerHullGrid(L, 1);
  const i = Math.floor(G.rows.length / 2);
  const N = G.normals[i];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (let k = 2; k < SKIN_TOP - 1; k++) {
    const j = G.bounds[k];
    // (the row under the seam leaned up the frame, the one over it down: they part by some degrees)
    assert.ok(dot(N[j], N[j + 1]) < Math.cos((10 * Math.PI) / 180), `seam ${k}: a line in the shading (${dot(N[j], N[j + 1]).toFixed(3)})`);
    // between the seams the skin's normals as the surface turns (a few degrees at most from row to row)
    const m = j + 3;
    assert.ok(dot(N[m], N[m + 1]) > Math.cos((8 * Math.PI) / 180), `strake ${k}: smooth across the plank`);
  }
});

test('her hull: the skin as parts in her paint (copper under the boot top, black to the wale), no planks under the wale, edges shared', async () => {
  const B = await oldHull(1, null);
  const skin = B.list.filter((p) => p.name === 'lower hull');
  assert.ok(skin.length > 100, `in panels, each to burn away with its voxels (${skin.length})`);
  assert.deepEqual([...new Set(skin.map((p) => p.mat))].sort(), ['shipBlack', 'shipCopper'], 'her own materials');
  for (const p of B.list) {
    const m = /^strake (\d+)$/.exec(p.name);
    if (m) assert.ok(+m[1] >= SKIN_TOP, `strake ${m[1]}: a plank under the wale`);
  }
  const seen = new Map();
  skin.forEach((p, id) => {
    for (const g of p.geos) {
      const P = g.attributes.position.array, N = g.attributes.normal.array;
      for (let v = 0; v < P.length; v += 3) {
        const x = P[v], y = P[v + 1], z = P[v + 2];
        const s = Math.sign(z) || 1;
        assert.ok(Math.abs(z - hullPoint(x, y, s)[2]) < STEP, `${p.mat} at ${x.toFixed(2)}, ${y.toFixed(2)}: on her face`);
        assert.ok(Math.abs(Math.hypot(N[v], N[v + 1], N[v + 2]) - 1) < 1e-3);
        // (the paint's edge on the seam's leaned row, a third of its half-width under the seam: within 7 mm)
        if (p.mat === 'shipCopper') assert.ok(y < 0.15 + 1e-4, 'the copper under the boot top');
        else assert.ok(y > 0.15 - SKIN.seam.half / 3 - 1e-4, `black over it (${y})`);
        // (the panels' shared edges: the same normal either side, no seam in the shading where one panel meets the next)
        if (x < sternX(y) + 1 || x > stemX(y) - 1 || Math.abs(z) < 0.05) continue; // (not where the sides meet)
        const key = `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;
        const o = seen.get(key);
        if (!o) seen.set(key, [id, N[v], N[v + 1], N[v + 2]]);
        else if (o[0] !== id) assert.ok(o[1] * N[v] + o[2] * N[v + 1] + o[3] * N[v + 2] > 0.999, `at ${key}: one normal across the panels' edge`);
      }
    }
  });
});
