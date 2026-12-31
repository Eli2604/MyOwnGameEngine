// WP-PLACEPARTS6 (FEAT-491 stage 6a; the showcase audit's C1): the frigate's hull is library parts: what every seed
// draws alike one file (ships/parts/frigate/hull: a piece a material, the parts list its drawing), the shapes it repeats
// another (ships/parts/frigate/kit), a seed's carvings and tints another (ships/parts/frigate/hull-<key>: render/frigateHull.js frigateHullId),
// made by tools/authoring/makeFrigateParts.mjs from render/frigateHull.js at REV (read from git).
// Here: the files are what the maker writes from the old code; for every seed the scenes place, the hull built from them
// is the old one part by part in the old order (names, materials, detail, instance shapes and matrices, tints, the
// lion's and the launch's parts from their own files, each part's triangles and bounds) and drawn object by object
// (every mesh of the village drawing in order: material, shadows, vertex counts, positions, normals, tints; every
// instance's matrix and tint); built without her fittings' files as the old was; a seed with no file drawn with the
// default's; the frigate's drawing builds its hull from them and waits for them; what follows the sim stays code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VillageDrawing } from '../src/render/villageDrawing.js';
import { FrigateDrawing, frigateParts } from '../src/render/frigate.js';
import { buildFrigateHull, frigateHullId, frigateHullFiles, loadFrigateHull, hullPoint, wetBandGeometry, lowerHullGrid } from '../src/render/frigateHull.js';
import { placeParts, FRIGATE_HULL, FRIGATE_KIT } from '../src/render/placeParts.js';
import { frigateLayout } from '../src/vehicles/ship/frigateLayout.js';
import { REV, hullSets, oldHull, drawnGeos, checkFrigateParts } from '../tools/authoring/makeFrigateParts.mjs';
import { placements } from '../tools/authoring/makeCastleParts.mjs';

const POS = 1e-3; // metres: the pipeline's 16-bit step (half a millimetre at most)
const NRM = Math.cos((2.5 * Math.PI) / 180); // the pipeline's normals within 1.5° (8 bits, else 16)
const TINT = 1e-5; // (the tints, kept to 1e-6 in the file's drawing)
const MAT = 1e-5; // (an instance's matrix, kept to 1e-6)
const SHAPE = 1e-4; // metres: the kit's shapes (its own file, a metre or two across: a far finer step)

const SETS = hullSets();
const P = await frigateParts();
for (const S of SETS) await frigateParts(S.seed);

const maxDiff = (a, b) => {
  let d = 0;
  for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i]));
  return d;
};
/** The smallest cosine between two arrays of normals (a degenerate corner of the old left out). */
function minCos(a, b) {
  let c = 1;
  for (let k = 0; k < a.length; k += 3) {
    const l = Math.hypot(a[k], a[k + 1], a[k + 2]);
    if (l < 0.5) continue;
    c = Math.min(c, (a[k] * b[k] + a[k + 1] * b[k + 1] + a[k + 2] * b[k + 2]) / l / (Math.hypot(b[k], b[k + 1], b[k + 2]) || 1));
  }
  return c;
}
/** A part's drawn arrays (its geometries one after another, as the drawing merges them). */
function arrays(geos, a) {
  const n = geos.reduce((s, g) => s + g.attributes[a].array.length, 0);
  const out = new Float32Array(n);
  let o = 0;
  for (const g of geos) {
    out.set(g.attributes[a].array, o);
    o += g.attributes[a].array.length;
  }
  return out;
}

/** The old hull as its drawing meant it: its two indexed hawse holes' triangles (the old drawing read 16 points of each, unindexed). */
function asMeant(B) {
  for (const p of B.list) p.geos = drawnGeos(p);
  return B;
}

/** The new hull against the old, part by part in the old order: → the differences (none: the same hull). */
function compareParts(A, B, at) {
  const bad = [];
  const say = (s) => bad.push(`${at}: ${s}`);
  if (B.list.length !== A.list.length) return [`${at}: ${B.list.length} parts, the old ${A.list.length}`];
  A.list.forEach((p, k) => {
    const q = B.list[k];
    const w = `part ${k} (${p.name})`;
    if (q.name !== p.name || q.mat !== p.mat || q.detail !== p.detail || q.follow !== p.follow || q.lit !== p.lit || (q.inst ?? null) !== (p.inst ?? null) || !!q.bind !== !!p.bind) return say(`${w}: its name, material, detail, leader, glow, voxel box or shape`);
    if (maxDiff(p.tint, q.tint) > TINT) say(`${w}: its tint`);
    if (p.inst) {
      if (maxDiff(p.matrix.elements, q.matrix.elements) > MAT) say(`${w}: its matrix`);
      return;
    }
    const pa = arrays(p.geos, 'position'), qa = arrays(q.geos, 'position');
    if (pa.length !== qa.length) return say(`${w}: ${qa.length / 9} triangles, the old ${pa.length / 9}`);
    const dp = maxDiff(pa, qa);
    if (dp > POS) say(`${w}: positions ${dp} m off`);
    const cn = minCos(arrays(p.geos, 'normal'), arrays(q.geos, 'normal'));
    if (cn < NRM) say(`${w}: normals (cos ${cn})`);
  });
  // the kit: each shape as the old made it
  if ([...B.shapes.keys()].join() !== [...A.shapes.keys()].join()) say(`its shapes ${[...B.shapes.keys()]}, the old ${[...A.shapes.keys()]}`);
  for (const [key, S] of A.shapes) {
    const T = B.shapes.get(key);
    if (!T) continue;
    if (T.mat !== S.mat) say(`shape ${key}: its material`);
    const a = S.geo.attributes, b = T.geo.attributes;
    if (b.position.count !== a.position.count) say(`shape ${key}: ${b.position.count} points, the old ${a.position.count}`);
    else if (maxDiff(a.position.array, b.position.array) > SHAPE || minCos(a.normal.array, b.normal.array) < NRM) say(`shape ${key}: its points or normals`);
  }
  return bad;
}

/** The two drawings object by object (every mesh in order) and every part's place in them. */
function compareDrawings(a, b, at) {
  const bad = [];
  const say = (s) => bad.push(`${at}: ${s}`);
  if (b.meshes.length !== a.meshes.length) return [`${at}: ${b.meshes.length} meshes, the old ${a.meshes.length}`];
  a.meshes.forEach((A, i) => {
    const B = b.meshes[i];
    const w = `mesh ${i} (${A.material.name}${A.isInstancedMesh ? ` × ${A.count}` : ''})`;
    if (B.isInstancedMesh !== A.isInstancedMesh || B.material.name !== A.material.name || B.castShadow !== A.castShadow || B.receiveShadow !== A.receiveShadow || !!B.userData.detail !== !!A.userData.detail) return say(`${w}: its kind, material or shadows`);
    const gA = A.geometry, gB = B.geometry;
    if (gB.attributes.position.count !== gA.attributes.position.count) return say(`${w}: ${gB.attributes.position.count} vertices, the old ${gA.attributes.position.count}`);
    if (A.isInstancedMesh) {
      if (B.count !== A.count) return say(`${w}: its instances`);
      const dm = maxDiff(A.instanceMatrix.array, B.instanceMatrix.array);
      if (dm > MAT) say(`${w}: its instances' matrices ${dm} off`);
      if (maxDiff(A.instanceColor.array, B.instanceColor.array) > TINT) say(`${w}: its instances' tints`);
    } else {
      const dp = maxDiff(gA.attributes.position.array, gB.attributes.position.array);
      if (dp > POS) say(`${w}: positions ${dp} m off`);
      const cn = minCos(gA.attributes.normal.array, gB.attributes.normal.array);
      if (cn < NRM) say(`${w}: normals (cos ${cn})`);
      if (maxDiff(gA.attributes.color.array, gB.attributes.color.array) > TINT) say(`${w}: its parts' tints`);
    }
  });
  a.parts.list.forEach((p, k) => {
    const q = b.parts.list[k];
    if (!p.inst && (p.range?.[0] !== q.range?.[0] || p.range?.[1] !== q.range?.[1])) say(`part ${k} (${p.name}): its vertices in its mesh`);
    if (p.inst && p.slot !== q.slot) say(`part ${k} (${p.name}): its instance`);
  });
  return bad;
}

const drawn = (B) => new VillageDrawing({ kind: 'frigate', p: [0, 0, 0], params: {}, owner: 0 }, null, { parts: B });

test('the frigate hull files: one of what every seed draws alike, one for every seed the scenes place and the default; each what the maker writes from the old code now', async () => {
  assert.ok(P, 'her fittings\' files read');
  assert.deepEqual(SETS.map((S) => S.seed).sort((a, b) => a - b), [...new Set(placements('frigate').map((q) => q.params.seed ?? 1))].sort((a, b) => a - b), 'a file for every seed the scenes place');
  const F = placeParts(FRIGATE_HULL);
  assert.ok(F?.drawing?.parts?.length > 4000 && F.shapes.size > 20, `${FRIGATE_HULL}: read at once (node), its pieces and its parts list`);
  assert.ok([...F.shapes.keys()].every((k) => /^parts:ship[A-Za-z]+(\.detail)?$/.test(k)), 'its pieces by material');
  assert.deepEqual([...placeParts(FRIGATE_KIT).shapes.keys()], ['baluster', 'deckPlank', 'stanchion1', 'deckBeam', 'knee', 'pillar', 'pin', 'coil', 'partners', 'shot18'], 'the kit\'s shapes');
  for (const S of SETS) {
    assert.match(S.id, /^ships\/parts\/frigate\/hull-[0-9a-f]{8}$/);
    const E = JSON.parse(readFileSync(new URL(`../public/library/objects/${S.id}/entry.json`, import.meta.url), 'utf8'));
    assert.equal(E.id, S.id);
    assert.equal(E.generator.rev, REV);
    assert.equal(E.generator.drawing.tints.length, F.drawing.parts.length, `${S.id}: a tint a part`);
    assert.ok(E.pieces.every((p, i) => p.regions[0] === i), `${S.id}: a piece a region`);
  }
  assert.deepEqual(await checkFrigateParts(), [], `the files are the code's at ${REV}`);
});

test('the hull from its files is the old one part by part, and drawn object by object, for every seed the scenes place', async () => {
  for (const S of SETS) {
    const A = asMeant(await oldHull(S.seed, P));
    const B = buildFrigateHull(S.seed, P);
    assert.ok(B, `seed ${S.seed}: its files in`);
    assert.ok(B.list.some((p) => p.name === 'figurehead') && B.list.filter((p) => p.name.startsWith('launch: ')).length === 6, `seed ${S.seed}: the lion and the launch from their files, parts of her hull`);
    assert.deepEqual(compareParts(A, B, `seed ${S.seed}`), []);
    const dA = drawn(A), dB = drawn(B);
    assert.ok(dA.meshes.length > 20);
    assert.deepEqual(compareDrawings(dA, dB, `seed ${S.seed}`), []);
  }
});

test('the old drawing\'s hawse holes: the only indexed parts (their index never read), drawn as their triangles now', async () => {
  const A = await oldHull(1, P);
  const idx = A.list.filter((p) => p.geos.some((g) => g.index));
  assert.deepEqual(idx.map((p) => p.name), ['hawse hole', 'hawse hole']);
  const B = buildFrigateHull(1, P);
  for (const p of B.list.filter((q) => q.name === 'hawse hole')) assert.equal(p.geos[0].attributes.position.count, 14 * 3, 'a disc of 14 triangles');
});

test('without her fittings\' files: built as the old was without them (no lion, no launch); a seed no file was made for: the default\'s look', async () => {
  const A = asMeant(await oldHull(1, null));
  const B = buildFrigateHull(1, null);
  assert.ok(!B.list.some((p) => p.name === 'figurehead' || p.name.startsWith('launch: ')));
  assert.deepEqual(compareParts(A, B, 'bare'), []);
  const seed = 998;
  assert.ok(!SETS.some((S) => S.seed === seed));
  const warn = console.warn;
  const said = [];
  console.warn = (...a) => said.push(a.join(' '));
  try {
    assert.equal(frigateHullFiles({ seed }), null, 'its file looked for first');
    await loadFrigateHull({ seed });
    const H = frigateHullFiles({ seed });
    assert.equal(H.id, frigateHullId({}), 'the default seed\'s file');
    const C = buildFrigateHull(seed, P), D = buildFrigateHull(1, P);
    assert.deepEqual(C.list.map((p) => p.tint), D.list.map((p) => p.tint), 'drawn as seed 1');
  } finally {
    console.warn = warn;
  }
  assert.ok(said.some((s) => /no hull file for seed 998/.test(s)), 'and said so');
  assert.equal(frigateHullId({ seed: 1, nation: 'britain', sails: 'furled', crewLevel: 3 }), frigateHullId({}), 'her file by the seed only');
  assert.notEqual(frigateHullId({ seed: 2 }), frigateHullId({}));
});

test('the frigate\'s drawing builds its hull from the files (tied to nothing off the world), fitted with her other files; what follows the sim stays code', () => {
  const d = new FrigateDrawing({ p: [0, 0, 0], params: { seed: 2 } }, null);
  assert.equal(d.partsFitted, true, 'her files in: fitted as she is built');
  assert.equal(d.hullBare, false);
  const B = buildFrigateHull(2, P);
  assert.equal(d.hull.parts.list.length, B.list.length);
  assert.deepEqual(d.hull.parts.list.map((p) => p.name), B.list.map((p) => p.name));
  // (her shape the sim and the library's frigate read: still code, from her layout)
  const L = frigateLayout();
  assert.equal(typeof hullPoint(0, 0, 1)[2], 'number');
  assert.ok(wetBandGeometry().attributes.position.count > 0);
  assert.ok(lowerHullGrid(L, 1).rows.length > 10);
  const src = readFileSync(new URL('../src/render/frigateHull.js', import.meta.url), 'utf8');
  for (const f of ['function shell(', 'function stern(', 'function bow(', 'function decks(', 'function fittings(', 'function gunDeck(', 'function launch(']) assert.ok(!src.includes(f), `${f}: in its files, not code`);
});
