import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODELS, resolveParams } from '../src/models/index.js';
import { terrainField, terrainAt, newArea } from '../src/world/gen/terrain/terrain.js';
import { encodeRle, decodeRle, emptyLayer, encodeLayer, decodeLayer, layerFor, applyStroke, strokeCells, brushWeight, cellAt, layerEmpty } from '../src/world/gen/terrain/terrainLayer.js';
import { expandVegetation, buildScene } from '../src/models/voxelizer.js';
import { MATERIALS } from '../src/sim/materials.js';
import { viewFor, areaHandles, dragArea, insertPolygonPoint, groundSampler, layerStats, TOOLS } from '../src/editor/terrainMode.js';
import { GROUPS } from '../src/editor/editor.js';

const H = 0.2;
const P = (over = {}) => resolveParams(MODELS.terrain, { width: 24, depth: 24, base: 1, surface: 'grass', areas: [], ...over });
/** A stroke into a terrain's params: its layer saved back into them (as the Terrain mode does). */
function stroke(p, s) {
  const D = layerFor(p);
  const cells = applyStroke(D, s, groundSampler(terrainField(p, H)));
  return { p: { ...p, layer: encodeLayer(D) }, cells, D };
}
const variance = (a) => {
  const m = a.reduce((s, v) => s + v, 0) / a.length;
  return a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length;
};

test('run-length text: round trip, short and long runs', () => {
  const a = new Int32Array([0, 0, 0, 5, 5, -3, 0, 0, 7]);
  const t = encodeRle(a);
  assert.equal(t, '0*3,5*2,-3,0*2,7');
  assert.deepEqual([...decodeRle(t, a.length, Int32Array)], [...a]);
  assert.equal(encodeRle(new Uint8Array(10000)), '0*10000');
  assert.deepEqual([...decodeRle('', 3)], [0, 0, 0]);
});

test('the brush: its weight falls off to its edge; a stroke’s cells the most any dab gave them', () => {
  assert.equal(brushWeight(0, 2, 0.5), 1);
  assert.equal(brushWeight(0.9, 2, 0.5), 1);
  assert.ok(brushWeight(1.5, 2, 0.5) > 0 && brushWeight(1.5, 2, 0.5) < 1);
  assert.equal(brushWeight(2, 2, 0.5), 0);
  assert.equal(brushWeight(1.99, 2, 0), 1, 'falloff 0: a hard edge');
  const D = emptyLayer({ width: 20, depth: 20 });
  assert.equal(D.cell, 0.5);
  const cells = strokeCells(D, [[-4, 0], [4, 0]], 1.5, 0.5);
  for (const [c, w] of cells) {
    const x = D.x0 + ((c % D.nx) + 0.5) * D.cell, z = D.z0 + (Math.floor(c / D.nx) + 0.5) * D.cell;
    assert.ok(Math.abs(z) < 1.5 && x > -5.5 && x < 5.5, `in the stroke (${x}, ${z})`);
    assert.ok(w > 0 && w <= 1);
  }
  // all along the line, full weight
  for (let x = -4; x <= 4; x += 0.5) assert.equal(cells.get(cellAt(D, x + 0.01, 0.01)), 1, `full on the line at ${x}`);
  assert.ok(!cells.has(cellAt(D, 0, 3)), 'none beyond its radius');
});

test('raise: the ground higher there by about the strength; lower digs; elsewhere as it was', () => {
  const p0 = P();
  const before = terrainAt(p0, H, 0, 0).y;
  const { p } = stroke(p0, { tool: 'raise', points: [[0, 0]], radius: 3, strength: 1.5, falloff: 0.5 });
  const after = terrainAt(p, H, 0, 0).y;
  assert.ok(Math.abs(after - before - 1.5) <= H + 1e-6, `raised ${after - before} m`);
  assert.equal(terrainAt(p, H, 8, 8).y, terrainAt(p0, H, 8, 8).y, 'far from it: unchanged');
  // a slope down to its edge, not a step
  const mid = terrainAt(p, H, 2.2, 0).y - before;
  assert.ok(mid > 0.1 && mid < 1.4, `on its falloff: ${mid}`);
  // a stroke drawn twice over the same line raises it by the strength once per stroke, however slow
  const slow = stroke(p0, { tool: 'raise', points: [[-2, 0], [-1.9, 0], [-1.8, 0], [-1.7, 0], [2, 0]], radius: 2, strength: 1, falloff: 0.3 }).p;
  assert.ok(Math.abs(terrainAt(slow, H, -1.8, 0).y - before - 1) <= H + 1e-6);
  const dug = stroke(p0, { tool: 'lower', points: [[0, 0]], radius: 3, strength: 0.8, falloff: 0.5 }).p;
  assert.ok(Math.abs(before - terrainAt(dug, H, 0, 0).y - 0.8) <= H + 1e-6);
});

test('smooth: the ground’s variance under the stroke goes down; flatten levels it at where it began', () => {
  const p0 = P({ areas: [newArea({ shape: 'rectangle', x: 0, z: 0, width: 20, depth: 20, height: 0, slope: 0, noise: 1.5, surface: 'keep' })] });
  const sample = (p) => {
    const F = terrainField(p, H);
    const g = groundSampler(F);
    const out = [];
    for (let x = -3; x <= 3; x += 0.4) for (let z = -3; z <= 3; z += 0.4) out.push(g(x, z));
    return out;
  };
  const v0 = variance(sample(p0));
  assert.ok(v0 > 0.01, `rough to start with (${v0})`);
  let p = p0;
  for (let n = 0; n < 3; n++) p = stroke(p, { tool: 'smooth', points: [[-1, 0], [1, 0]], radius: 6, strength: 1, falloff: 0.3 }).p;
  const v1 = variance(sample(p));
  assert.ok(v1 < v0 * 0.6, `smoother: ${v0.toFixed(4)} → ${v1.toFixed(4)}`);
  const g0 = groundSampler(terrainField(p0, H))(0, 0);
  const flat = stroke(p0, { tool: 'flatten', points: [[0, 0], [1, 1]], radius: 4, strength: 1, falloff: 0.2 }).p;
  const g = groundSampler(terrainField(flat, H));
  for (const [x, z] of [[1, 0], [-1, 1], [2, 2], [0, -2]]) assert.ok(Math.abs(g(x, z) - g0) < 0.12, `level at ${g0.toFixed(2)}: ${g(x, z).toFixed(2)} at (${x}, ${z})`);
});

test('paint: the surface there changes, its material in the built world too; painted water stands in a pond', () => {
  const p0 = P();
  const { p } = stroke(p0, { tool: 'paint', points: [[-3, 0], [3, 0]], radius: 1.5, falloff: 0.3, surface: 'rock' });
  assert.equal(terrainAt(p, H, 0, 0).surface, 'rock');
  assert.equal(terrainAt(p, H, 0, 5).surface, 'grass', 'outside the stroke: as it was');
  // in a scene: the top voxel there is rock
  const { world: w } = buildScene({ world: { size: [24, 6, 24], h: H }, weather: { ambient: 15 }, objects: [{ type: 'terrain', x: 12, z: 12, params: p }] });
  const top = (x, z) => {
    const cx = Math.floor((x + 12) / H), cz = Math.floor((z + 12) / H);
    for (let y = w.ny - 1; y >= 0; y--) if (w.mat[w.idx(cx, y, cz)]) return MATERIALS[w.mat[w.idx(cx, y, cz)]].name;
  };
  assert.equal(top(0, 0), 'hillRock');
  assert.equal(top(0, 6), 'grass');
  const wet = stroke(p0, { tool: 'paint', points: [[0, 0]], radius: 2.5, falloff: 0.2, surface: 'water' }).p;
  const at = terrainAt(wet, H, 0, 0);
  assert.equal(at.surface, 'water');
  assert.ok(at.fluid > at.y, `water over its bed (${at.fluid} over ${at.y})`);
});

test('plant: vegetation paint puts trees in the stroke (and replaces the areas’ there); erase takes it away', () => {
  const area = newArea({ name: 'Wood', shape: 'rectangle', x: 0, z: 0, width: 20, depth: 20, height: 0, slope: 0, surface: 'grass', trees: 'oak', treeDensity: 4 });
  const p0 = P({ areas: [area] });
  const veg = { trees: 'mix: conifers', treeDensity: 30, treeAge: 60, ageSpread: 0.2 };
  const { p, D } = stroke(p0, { tool: 'vegetation', points: [[-4, 0], [4, 0]], radius: 2, falloff: 0.2, veg });
  assert.equal(D.vegs.length, 1);
  const objs = expandVegetation([{ type: 'terrain', x: 12, z: 12, params: p }]);
  const trees = objs.filter((o) => o.type === 'tree');
  const planted = trees.filter((t) => ['spruce', 'fir', 'pine'].includes(t.params.species));
  assert.ok(planted.length >= 10, `planted (${planted.length})`);
  for (const t of planted) assert.ok(Math.abs(t.z - 12) < 2.3 && Math.abs(t.x - 12) < 6.3, `in the stroke (${t.x}, ${t.z})`);
  // the area's oaks: none where it was painted, still elsewhere
  const oaks = trees.filter((t) => t.params.species === 'oak');
  assert.ok(oaks.length > 3, 'the area’s own elsewhere');
  for (const t of oaks) assert.ok(!(Math.abs(t.z - 12) < 1.5 && Math.abs(t.x - 12) < 4), `no oak in the planting (${t.x}, ${t.z})`);
  // erased: nothing of it left
  const gone = stroke(p, { tool: 'erase', points: [[-6, 0], [6, 0]], radius: 3, strength: 1, falloff: 0 }).p;
  assert.equal(expandVegetation([{ type: 'terrain', x: 12, z: 12, params: gone }]).filter((o) => ['spruce', 'fir', 'pine'].includes(o.params?.species)).length, 0);
});

test('a road: its surface along the line, the ground flattened across it, its vegetation cleared', () => {
  const p0 = P({ areas: [newArea({ shape: 'rectangle', x: 0, z: 0, width: 24, depth: 24, height: 0, slope: 0, noise: 1, surface: 'keep', trees: 'oak', treeDensity: 6 })] });
  const { p } = stroke(p0, { tool: 'road', points: [[-9, -2], [0, 1], [9, 0]], width: 3, shoulder: 1, surface: 'gravel' });
  assert.equal(terrainAt(p, H, 0, 1).surface, 'gravel');
  assert.equal(terrainAt(p, H, 0, 8).surface, 'grass');
  // across the road: level
  const g = groundSampler(terrainField(p, H));
  for (const x of [-4.5, 0, 4.5]) {
    const zc = x < 0 ? 1 + (x / 9) * 3 : 1 - x / 9;
    assert.ok(Math.abs(g(x, zc - 1) - g(x, zc + 1)) < 0.15, `level across at x ${x}`);
  }
  const trees = expandVegetation([{ type: 'terrain', x: 12, z: 12, params: p }]).filter((o) => o.type === 'tree');
  assert.ok(trees.length > 5);
  for (const t of trees) {
    const x = t.x - 12, z = t.z - 12;
    if (Math.abs(x) < 8) assert.ok(Math.abs(z - (x < 0 ? 1 + (x / 9) * 3 : 1 - x / 9)) > 1.2, `no tree on the road (${x}, ${z})`);
  }
});

test('the layer survives save and load: the scene’s JSON round trip builds the same ground', () => {
  let p = P();
  p = stroke(p, { tool: 'raise', points: [[-2, -2], [3, 2]], radius: 2.5, strength: 1.2, falloff: 0.5 }).p;
  p = stroke(p, { tool: 'paint', points: [[4, -4]], radius: 2, surface: 'snow', falloff: 0.2 }).p;
  p = stroke(p, { tool: 'vegetation', points: [[-5, 5]], radius: 2, falloff: 0.2, veg: { trees: 'birch', treeDensity: 20 } }).p;
  const scene = { world: { size: [24, 6, 24], h: H }, objects: [{ type: 'terrain', x: 12, z: 12, params: p }] };
  const back = JSON.parse(JSON.stringify(scene));
  const L = back.objects[0].params.layer;
  assert.equal(typeof L.h, 'string');
  assert.ok(JSON.stringify(L).length < 6000, `compact (${JSON.stringify(L).length} chars)`);
  const p2 = resolveParams(MODELS.terrain, back.objects[0].params);
  const F1 = terrainField(p, H), F2 = terrainField(p2, H);
  assert.deepEqual([...F2.ground], [...F1.ground]);
  assert.deepEqual([...F2.surf], [...F1.surf]);
  assert.deepEqual(expandVegetation(back.objects), expandVegetation(scene.objects));
  // decoded and encoded again: the same
  assert.deepEqual(encodeLayer(decodeLayer(L)), L);
  assert.equal(terrainAt(p2, H, 4, -4).surface, 'snow');
  assert.ok(!layerEmpty(decodeLayer(L)));
  assert.match(layerStats(decodeLayer(L)), /shaped, \d+ painted, \d+ planted/);
});

test('a terrain grown after its strokes keeps them in their place', () => {
  const small = stroke(P({ width: 10, depth: 10 }), { tool: 'raise', points: [[2, 2]], radius: 1.5, strength: 1, falloff: 0.2 }).p;
  const big = { ...small, width: 30, depth: 20 };
  const D = layerFor(big);
  assert.ok(D.nx * D.cell >= 30 && D.nz * D.cell >= 20);
  assert.ok(Math.abs(D.dh[cellAt(D, 2.1, 2.1)] - 1) < 0.01);
  assert.ok(Math.abs(terrainAt(big, H, 2, 2).y - terrainAt(small, H, 2, 2).y) < 1e-6);
});

test('the mode’s helpers: the view from above, an area’s handles and their drags', () => {
  assert.ok(GROUPS.length > 0);
  assert.ok(TOOLS.some(([k]) => k === 'road') && TOOLS.some(([k]) => k === 'areas'));
  const v = viewFor({ cx: 10, cz: 20, sx: 40, sz: 30, y: 1 }, 50, 1.6);
  assert.equal(v.target[0], 10);
  assert.ok(v.position[1] > 30 && Math.abs(v.position[0] - 10) < 1e-9 && Math.abs(v.position[2] - 20) < 0.2, 'straight down over it');
  // the whole of it in view: 40 m across at aspect 1.6, 30 m deep
  const d = v.position[1] - 1;
  const half = Math.tan((25 * Math.PI) / 180) * d;
  assert.ok(half * 2 >= 30 && half * 2 * 1.6 >= 40);
  const t = viewFor({ cx: 0, cz: 0, sx: 40, sz: 40 }, 50, 1, true);
  assert.ok(t.position[2] > 10 && t.position[1] > 10, 'tilted');
  const a = newArea({ shape: 'rectangle', x: 2, z: 3, width: 6, depth: 4, rotation: 0 });
  const H0 = areaHandles(a);
  assert.deepEqual(H0.map((h) => h.kind), ['centre', 'width', 'depth', 'turn']);
  assert.deepEqual([H0[1].x, H0[1].z], [5, 3]);
  assert.deepEqual(dragArea(a, H0[0], 7, 8, [1, 0]), { x: 6, z: 8 });
  assert.deepEqual(dragArea(a, H0[1], 6, 3), { width: 8 });
  assert.deepEqual(dragArea(a, H0[2], 2, 6), { depth: 6 });
  // the turn handle sits beyond its near edge (−z); dragged to its +x side: a quarter turn
  assert.ok(Math.abs(H0[3].x - 2) < 1e-9 && H0[3].z < 1);
  const r = dragArea(a, H0[3], 6, 3).rotation;
  const turned = areaHandles({ ...a, rotation: r })[3];
  assert.ok(turned.x > 4 && Math.abs(turned.z - 3) < 1e-6, `turned toward the pointer (${r}°)`);
  const poly = newArea({ shape: 'polygon', x: 0, z: 0, points: [[-2, -2], [2, -2], [0, 2]] });
  const Hp = areaHandles(poly);
  assert.equal(Hp.filter((h) => h.kind === 'point').length, 3);
  assert.deepEqual(dragArea(poly, Hp[2], 3, -3).points[1], [3, -3]);
  assert.deepEqual(insertPolygonPoint(poly.points, 0, -2.2), [[-2, -2], [0, -2.2], [2, -2], [0, 2]]);
});

test('undo of a stroke on a taken-over ground: the layer alone laid back (quickRestore), in a scene of places too (its objects twice in the JSON)', async () => {
  const { TerrainMode } = await import('../src/editor/terrainMode.js');
  for (const zoned of [false, true]) {
    const ob = { type: 'terrain', x: 10, z: 10, params: { heightmap: 'hm', layer: null } };
    const objects = [{ type: 'house', x: 3, z: 3, params: {} }, ob];
    const scene = { name: 'Port', objects, ...(zoned ? { zone: 'city', zones: { city: { objects, world: {} } } } : {}) };
    const state = () => JSON.stringify({ ...scene, weather: { rain: 0 } });
    const regrounds = [];
    const T = Object.create(TerrainMode.prototype);
    T.ed = { node: () => ob, state };
    T.reground = (old) => (regrounds.push([old.layer, ob.params.layer]), true);
    // (as a stroke does: the scene kept for undo, then the layer changed)
    const before = state();
    ob.params.layer = 'L1';
    const after = state();
    if (zoned) assert.equal(after.split('"L1"').length - 1, 2, 'its layer twice in the JSON');
    assert.equal(T.quickRestore(before), true, `${zoned ? 'zoned' : 'plain'}: undone in place`);
    assert.equal(ob.params.layer, null);
    assert.equal(T.quickRestore(after), true, 'redone in place');
    assert.equal(ob.params.layer, 'L1');
    assert.deepEqual(regrounds, [['L1', null], [null, 'L1']], 'the ground laid again each time');
    // (anything else changed: the editor loads the scene whole)
    ob.x = 11;
    assert.equal(T.quickRestore(before), false);
    assert.equal(ob.params.layer, 'L1', 'left as it was');
  }
});

test("an area's outline lies on the ground, not over the trees' crowns (groundTopAt)", async () => {
  const { groundTopAt } = await import('../src/editor/terrainPanel.js');
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const sim = createSimulation({ world: { size: [12, 14, 12], h: 0.5, ground: 'soil' }, weather: { ambient: 15 }, objects: [{ type: 'tree', params: { species: 'oak', height: 9, crownRadius: 3, seed: 2 }, x: 6, z: 6 }] });
  const w = sim.world;
  let crown = 0;
  for (let cz = 6; cz < 18; cz++)
    for (let cx = 6; cx < 18; cx++) {
      const g = groundTopAt(w, cx, cz);
      assert.ok(g <= 1.01, `the ground at ${cx},${cz}: ${g}`);
      if ((w.colTop[cx + w.nx * cz] + 1) * w.h > 3) crown++;
    }
  assert.ok(crown > 10, 'the crown over those columns');
  assert.equal(groundTopAt(w, -1, 0), -1);
});
