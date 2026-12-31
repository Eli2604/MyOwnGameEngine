import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COAT_RULES, normalizeCoatings, coatingsFromRegions, addCoatDab, eraseCoatDabs, wallPatches, ivyClimbFaces, boulderPrims, coatingBuild } from '../src/objects/coatings.js';
import { normalizeEntry, encodeCells } from '../src/objects/modelLibrary.js';
import { MODELS } from '../src/models/index.js';
import { embedDef } from '../src/models/importedObject.js';
import { buildScene } from '../src/models/voxelizer.js';
import { holdsOf, climbLanes } from '../src/ai/climbAI.js';
import { newLayer, normalizeLayer } from '../src/objects/materialLayers.js';
import { TOOLS, TOOL_GROUPS } from '../src/editor/terrainMode.js';
import { BUILTIN_LOOKS } from '../src/objects/looks.js';

// FEAT-309 (WP-OBRUSH): ivy and boulders are coatings of an object, painted in the 📦 Objects editor: a material
// layer for the look, a behaviour (ivy: climbable holds; boulders: collision, cover) read from the object's entry.

/** A wall object's entry: 4 m wide (x), 3 m high, 0.4 m thick (z), its front looking +z; cells of 0.1 m. */
function wallEntry(coatings = []) {
  const cell = 0.1, n = [40, 30, 4];
  const cells = new Uint8Array(n[0] * n[1] * n[2]).fill(1);
  return normalizeEntry({ id: 'test/wall', name: 'Wall', source: 'designed', parts: [{ name: 'stone', material: 'stone', color: '#999999' }], collision: { mode: 'voxels', cell }, shape: { n, cell, origin: [-2, 0, -0.2], min: [-2, 0, -0.2], max: [2, 3, 0.2], cells: encodeCells(cells) }, coatings });
}
/** Dabs painted over the wall's front (z = 0.2, normal +z): a grid 3 m across and 2.4 m up. */
const frontDabs = () => {
  const d = [];
  for (let x = -1.5; x <= 1.5; x += 0.3) for (let y = 0.3; y <= 2.7; y += 0.3) d.push([x, y, 0.2, 0, 0, 1, 0.25]);
  return d;
};

test('a coating is a layer from the material library: its look from a built-in look, its dabs and their normals kept with it', () => {
  for (const kind of ['ivy', 'boulders']) {
    const look = BUILTIN_LOOKS.find((l) => l.name === COAT_RULES[kind].look);
    assert.ok(look, `${kind}: its look ${COAT_RULES[kind].look} is a built-in look (no new material)`);
  }
  let L = newLayer('moss', { name: '🌿 Ivy', mask: { src: 'paint' }, coat: { kind: 'ivy', seed: 3 } });
  L = normalizeLayer({ ...L, coat: { kind: 'ivy', seed: 3 } });
  assert.equal(L.coat.kind, 'ivy', 'the layer keeps its coating');
  L = addCoatDab(L, [0, 1, 0.2], [0, 0, 2], 0.2);
  L = addCoatDab(L, [0.5, 1, 0.2], [0, 0, 1], 0.2);
  L = normalizeLayer(L);
  assert.equal(L.mask.strokes.length, 2);
  assert.deepEqual(L.coat.n, [[0, 0, 1], [0, 0, 1]], 'normals beside the strokes, made unit');
  const C = coatingsFromRegions([{ layers: [L] }, { layers: [newLayer('rust')] }]);
  assert.equal(C.length, 1);
  assert.equal(C[0].kind, 'ivy');
  assert.deepEqual(C[0].dabs[0], [0, 1, 0.2, 0, 0, 1, 0.2]);
  const E = eraseCoatDabs(L, [0, 1, 0.2], 0.1);
  assert.equal(E.mask.strokes.length, 1, 'erased where painted');
  assert.equal(E.coat.n.length, 1);
  assert.deepEqual(normalizeCoatings([{ kind: 'moss', dabs: [[0, 0, 0, 0, 0, 1, 1]] }, { kind: 'ivy', dabs: [] }]), [], 'not a coating');
});

test('the coatings are saved with the object: its entry, its scene copy', () => {
  const E = wallEntry([{ kind: 'ivy', seed: 2, dabs: frontDabs() }]);
  assert.equal(E.coatings.length, 1);
  assert.equal(normalizeEntry(JSON.parse(JSON.stringify(E))).coatings[0].dabs.length, frontDabs().length, 'round trip through JSON');
  assert.equal(embedDef(E).coatings.length, 1, 'the scene’s copy of the object carries them');
  assert.equal(normalizeEntry({ id: 'x', name: 'x' }).coatings, undefined, 'no coatings: no field');
});

test('an ivy-coated wall offers holds to a climber, read from its entry', () => {
  const E = wallEntry([{ kind: 'ivy', seed: 2, dabs: frontDabs() }]);
  const P = wallPatches(E.coatings[0].dabs, COAT_RULES.ivy.climb);
  assert.equal(P.length, 1, 'one painted wall patch');
  assert.ok(Math.abs(P[0].heading) < 1e-6, 'facing the wall’s normal (+z)');
  assert.ok(P[0].w >= 3 && P[0].h >= 2.4, `its extent ${P[0].w} × ${P[0].h}`);
  const faces = ivyClimbFaces(E.coatings[0]);
  assert.equal(faces.length, 1);
  assert.equal(faces[0].coating, 'ivy');
  assert.ok(!faces[0].spec.ivy, 'no ivy grown over the whole face: the leaves are the dabs\' own (FEAT-326)');
  assert.ok(faces[0].p[2] > 0.2, 'a little out from the wall');
  // a floor painted (facing up) is no climb
  assert.equal(wallPatches([[0, 3, 0, 0, 1, 0, 0.5]], COAT_RULES.ivy.climb).length, 0);
  // placed in a scene: the world's climbing rocks, their holds and a lane up (the climbing AI's own)
  const { world: w } = buildScene({ world: { size: [12, 6, 12], h: 0.2 }, weather: { ambient: 15 }, objects: [{ type: 'imported', x: 6, z: 6, params: { id: 'test/wall-not-in-library', name: 'Wall', scale: 1, def: embedDef(E) } }] });
  const rocks = (w.climbRocks ?? []).filter((r) => r.coating === 'ivy');
  assert.equal(rocks.length, 1, 'the ivy face in the world');
  assert.ok(rocks[0].origin[2] > 6.15 && rocks[0].origin[2] < 6.4, `on the wall's front in the world (${rocks[0].origin})`);
  const H = holdsOf(rocks[0]);
  assert.ok(H.holds.length > 4, `${H.holds.length} holds`);
  assert.ok(climbLanes(rocks[0]).some((l) => l.ok), 'a lane up the ivy');
  // no coatings: no faces
  assert.equal(MODELS.imported.build({ id: 'x', def: embedDef(wallEntry()) }, { h: 0.2 }).climbRocks, undefined);
});

test('a boulders coating: stone against the painted wall at its foot and on its painted top (collision, cover)', () => {
  const dabs = [[-1, 1, 0.2, 0, 0, 1, 0.3], [0.5, 1, 0.2, 0, 0, 1, 0.3], [0, 3, 0, 0, 1, 0, 0.3]];
  const prims = boulderPrims({ kind: 'boulders', seed: 4, dabs });
  assert.ok(prims.length >= 3 * 3, 'a boulder (three lumps) per dab');
  for (const q of prims) assert.ok(COAT_RULES.boulders.rocks.includes(q.material), 'a rock of the rules');
  const wall = prims.filter((q) => q.c[1] < 1.5);
  assert.ok(wall.every((q) => q.c[2] > 0.2), 'against the wall, in front of it');
  assert.ok(prims.some((q) => q.c[1] > 2.9), 'one on its top');
  const E = wallEntry([{ kind: 'boulders', seed: 4, dabs }]);
  const B = coatingBuild(E);
  assert.equal(B.climbRocks.length, 0);
  const built = MODELS.imported.build({ id: 'x', def: embedDef(E) }, { h: 0.2 });
  assert.ok(built.prims.some((q) => q.coating === 'boulders' && !q.hidden), 'the boulders are voxels of the placed object, seen');
  const { world: w } = buildScene({ world: { size: [12, 6, 12], h: 0.2 }, weather: { ambient: 15 }, objects: [{ type: 'imported', x: 6, z: 6, params: { id: 'x', def: embedDef(E) } }] });
  const { world: w0 } = buildScene({ world: { size: [12, 6, 12], h: 0.2 }, weather: { ambient: 15 }, objects: [{ type: 'imported', x: 6, z: 6, params: { id: 'x', def: embedDef(wallEntry()) } }] });
  assert.ok(w.solidCount > w0.solidCount, 'more solid voxels: the boulders collide and give cover');
});

test('ivy and boulders are no longer Terrain brushes (FEAT-309): the Objects editor’s', () => {
  assert.ok(!TOOLS.some(([k]) => k === 'ivy' || k === 'boulders'), 'not in the Terrain tools');
  assert.ok(!TOOL_GROUPS.some(([g]) => g === 'objects'), 'no "On objects" group');
});

// FEAT-326 (WP-COAT2): the coating is a brush over part of an object: laid only where the brush passes.
import { ivyGrowth, coatStroke, toObjectFrame, bestRect } from '../src/objects/coatings.js';
import { rotationMatrix } from '../src/models/composite.js';

/** A stroke's dabs on the wall's front (z 0.2, normal +z): x in [x0, x1], y in [y0, y1], radius r, every r / 3. */
function band(x0, x1, y0, y1, r) {
  const d = [];
  for (let y = y0; y <= y1 + 1e-9; y += r / 3) for (let x = x0; x <= x1 + 1e-9; x += r / 3) d.push([+x.toFixed(3), +y.toFixed(3), 0.2, 0, 0, 1, r]);
  return d;
}
const near = (p, dabs, extra) => dabs.some((d) => Math.hypot(p[0] - d[0], p[1] - d[1], p[2] - d[2]) <= d[6] + extra);

test('bestRect: the largest filled rectangle within the sizes asked', () => {
  // 0 1 1 0      (rows from the bottom: j 0 the first)
  // 0 1 1 0
  // 1 1 1 1
  const g = Uint8Array.from([1, 1, 1, 1, 0, 1, 1, 0, 0, 1, 1, 0]);
  assert.deepEqual(bestRect(g, 4, 3, 1, 1, 9, 9), { i: 1, j: 0, w: 2, h: 3 });
  assert.deepEqual(bestRect(g, 4, 3, 4, 1, 9, 9), { i: 0, j: 0, w: 4, h: 1 });
  assert.equal(bestRect(g, 4, 3, 3, 3, 9, 9), null);
  assert.deepEqual(bestRect(g, 4, 3, 2, 2, 9, 2), { i: 1, j: 0, w: 2, h: 2 }, 'clipped to the height allowed');
  assert.deepEqual(bestRect(g, 4, 3, 1, 1, 1, 9), { i: 1, j: 0, w: 1, h: 3 }, 'clipped to the width allowed');
});

test('a stroke over part of a wall coats only that part: its climb face, holds, ivy and boulders lie there', () => {
  const stroke = band(-1.6, -0.6, 0.3, 2.4, 0.3); // the left part of the 4 m wall, nothing right of x -0.3
  const dot = [[1.5, 2.6, 0.2, 0, 0, 1, 0.2]]; // a dab apart, too small to climb
  const E = wallEntry([{ kind: 'ivy', seed: 5, dabs: [...stroke, ...dot] }, { kind: 'boulders', seed: 2, dabs: stroke }]);
  const C = E.coatings.find((c) => c.kind === 'ivy');
  // the climb face: only the painted band, not the wall from one dab to the other
  const P = wallPatches(C.dabs, COAT_RULES.ivy.climb);
  assert.equal(P.length, 1, 'one patch: the dab apart is too small to climb and is not joined to the band');
  const u0 = P[0].p[0] - P[0].w / 2, u1 = P[0].p[0] + P[0].w / 2;
  assert.ok(u0 >= -1.9 - 1e-6 && u1 <= -0.3 + 1e-6, `across the band only (${u0}..${u1})`);
  assert.ok(P[0].p[1] >= 0 && P[0].p[1] + P[0].h <= 2.7 + 1e-6, 'up the band only');
  // its holds on the band
  const faces = ivyClimbFaces(C);
  const H = holdsOf({ spec: faces[0].spec }).holds;
  assert.ok(H.length > 4, `${H.length} holds`);
  for (const q of H) {
    const x = faces[0].p[0] + q.p[0], y = faces[0].p[1] + q.p[1];
    assert.ok(x >= -1.9 && x <= -0.3 && y >= 0 && y <= 2.7, `a hold at ${x.toFixed(2)}, ${y.toFixed(2)} on the band`);
  }
  // the ivy's leaves and stems only on the painted dabs
  const G = ivyGrowth(C);
  const leaves = G.vines.flatMap((v) => v.leaves), stems = G.vines.flatMap((v) => v.pts);
  assert.ok(leaves.length > 50, `${leaves.length} leaves`);
  const reach = COAT_RULES.ivy.growth.leafOut[1] + 0.01;
  for (const l of leaves) assert.ok(near(l.p, C.dabs, reach), `a leaf at ${l.p} on a painted dab`);
  for (const p of stems) assert.ok(near(p, C.dabs, reach), 'a stem on a painted dab');
  assert.ok(!leaves.some((l) => l.p[0] > -0.3 && l.p[0] < 1.2), 'none on the unpainted middle of the wall');
  assert.ok(leaves.some((l) => l.p[0] > 1.2), 'the dab apart has its leaves');
  // the built object: its world parts the same
  const built = MODELS.imported.build({ id: 'x', def: embedDef(E) }, { h: 0.1 });
  assert.equal(built.climbRocks.length, 1);
  assert.ok(built.ivy.vines.length >= 2, 'its ivy (render/ivy.js world.ivy)');
  const boulders = built.prims.filter((q) => q.coating === 'boulders');
  assert.ok(boulders.length >= 3, 'boulders where painted');
  assert.ok(boulders.every((q) => q.c[0] > -2.8 && q.c[0] < 0.4), 'the boulders by the band, none along the rest of the wall');
});

test('a stroke on a code-built object in a scene is kept with the scene and covers only the stroke', () => {
  // a built-in wall (library/models/wall.json: no library entry), 8 m long, 3 m high, turned 90°
  const scene = () => ({ world: { size: [20, 6, 20], h: 0.1 }, weather: { ambient: 15 }, objects: [{ type: 'wall', x: 10, z: 10, rotation: 90, params: { length: 8, height: 3, thickness: 0.3 } }] });
  const S = scene();
  const { world: w0 } = buildScene(S);
  // the editor's frame of it (editor/coatBrush.js): where its origin went, its turn
  const frame = { o: w0.origins[0], R: rotationMatrix(w0.objectTree[0].rec.rotation, w0.objectTree[0].rec.tiltX, w0.objectTree[0].rec.tiltZ) };
  const R = frame.R, o = frame.o;
  const toWorld = (l) => [o[0] + R[0] * l[0] + R[1] * l[1] + R[2] * l[2], o[1] + R[3] * l[0] + R[4] * l[1] + R[5] * l[2], o[2] + R[6] * l[0] + R[7] * l[1] + R[8] * l[2]];
  const dir = (l) => [R[0] * l[0] + R[1] * l[1] + R[2] * l[2], R[3] * l[0] + R[4] * l[1] + R[5] * l[2], R[6] * l[0] + R[7] * l[1] + R[8] * l[2]];
  // a stroke in the world on its front (local z 0.15, +z) between local x 1 and 2.4, up to 2.2 m
  const local = band(1, 2.4, 0.3, 2.2, 0.35).map((d) => [d[0], d[1], 0.15]);
  const pts = local.map((l) => [...toWorld(l), ...dir([0, 0, 1])]);
  assert.deepEqual(toObjectFrame(o, R, pts[0]).map((v) => +v.toFixed(3)), local[0].map((v) => +v.toFixed(3)), 'back in its frame');
  S.objects[0].coatings = coatStroke(S.objects[0].coatings, frame, 'ivy', pts, 0.35, 3);
  // kept with the scene: its file says it
  const again = JSON.parse(JSON.stringify(S));
  assert.equal(again.objects[0].coatings[0].kind, 'ivy');
  assert.equal(again.objects[0].coatings[0].dabs.length, local.length);
  const { world: w } = buildScene(again);
  const rocks = (w.climbRocks ?? []).filter((r) => r.coating === 'ivy' && r.owner === 0);
  assert.equal(rocks.length, 1, 'a climb face where it was brushed');
  const inv = (p) => toObjectFrame(o, R, p);
  for (const q of holdsOf(rocks[0]).holds) {
    const RR = rocks[0].R, c = rocks[0].origin;
    const pw = [c[0] + RR[0] * q.p[0] + RR[1] * q.p[1] + RR[2] * q.p[2], c[1] + RR[3] * q.p[0] + RR[4] * q.p[1] + RR[5] * q.p[2], c[2] + RR[6] * q.p[0] + RR[7] * q.p[1] + RR[8] * q.p[2]];
    const l = inv(pw);
    assert.ok(l[0] > 0.6 && l[0] < 2.8 && l[1] > -0.1 && l[1] < 2.6, `a hold at ${l.map((v) => v.toFixed(2))} (its frame) on the stroke`);
  }
  const leaves = (w.ivy?.vines ?? []).flatMap((v) => v.leaves);
  assert.ok(leaves.length > 30, `${leaves.length} leaves`);
  for (const lf of leaves) {
    const l = inv(lf.p);
    assert.ok(l[0] > 0.6 && l[0] < 2.8 && l[1] < 2.6 && l[2] > 0.1, `a leaf at ${l.map((v) => v.toFixed(2))} (its frame) on the stroke`);
  }
  // erased where brushed again: nothing left
  S.objects[0].coatings = coatStroke(S.objects[0].coatings, frame, 'erase', pts, 0.35);
  assert.deepEqual(S.objects[0].coatings, []);
  assert.equal(buildScene(S).world.ivy, undefined, 'no ivy');
});
