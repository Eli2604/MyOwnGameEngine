import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COAT_RULES, normalizeCoatings, coatingsFromRegions, addCoatDab, eraseCoatDabs, wallPatches, ivyClimbFaces, boulderPrims, coatingBuild } from '../src/models/coatings.js';
import { normalizeEntry, encodeCells } from '../src/models/modelLibrary.js';
import { MODELS } from '../src/models/index.js';
import { embedDef } from '../src/models/imported.js';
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
  assert.ok(faces[0].spec.ivy, 'its ivy grown on it (render/ivy.js)');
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
