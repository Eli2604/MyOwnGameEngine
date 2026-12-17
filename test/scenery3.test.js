import { test } from 'node:test';
import assert from 'node:assert/strict';
import { meshChunk } from '../src/render/mesher.js';

// the ground's terraces (render/mesher.js groundOf): three voxels up every twelve across (the
// relaxing onto the 5³ blur reaches 1.25 voxels: such a step stayed a rounded step)
const terrace = (x, y, z) => (y <= 4 + 3 * Math.floor(x / 12) ? 1 : 0);
const BOX = [0, 0, 0, 48, 30, 12];
/** The up-facing vertices' worst distance (voxels) off the slope's plane, and their normals' worst cosine to its. */
function offSlope(m) {
  let worst = 0, cos = 1;
  const n = [-0.25 / Math.hypot(0.25, 1), 1 / Math.hypot(0.25, 1)];
  for (let v = 0; v < m.pos.length / 3; v++) {
    const x = m.pos[v * 3], y = m.pos[v * 3 + 1], z = m.pos[v * 3 + 2];
    if (x < 8 || x > 40 || z < 3 || z > 9 || m.nrm[v * 3 + 1] < 0.3) continue; // (clear of the box's edges)
    // (the plane through the middle of each tread: column tops at 4 + 3k, the surface half a voxel over)
    worst = Math.max(worst, Math.abs(y - (5 + (3 * (x - 6)) / 12)));
    cos = Math.min(cos, n[0] * m.nrm[v * 3] + n[1] * m.nrm[v * 3 + 1]);
  }
  return [worst, cos];
}

test('the ground: terraces of voxel steps laid onto a smooth slope (groundOf), not rounded steps', () => {
  const [a, ca] = offSlope(meshChunk(terrace, BOX, { h: 1 }));
  const [b, cb] = offSlope(meshChunk(terrace, BOX, { h: 1, groundOf: () => true }));
  assert.ok(b < 0.3, `a smooth slope: worst ${b.toFixed(2)} voxels off its plane`);
  assert.ok(b < a * 0.5, `smoother than without the field (${a.toFixed(2)} → ${b.toFixed(2)})`);
  assert.ok(cb > 0.98 && cb > ca, `normals along the slope (worst cos ${ca.toFixed(3)} → ${cb.toFixed(3)})`);
});

test('the ground field: two chunks meet without a crack (the seam vertices the same in both)', () => {
  const opts = { h: 1, groundOf: () => true };
  const A = meshChunk(terrace, [0, 0, 0, 16, 16, 12], opts);
  const B = meshChunk(terrace, [16, 0, 0, 32, 16, 12], opts);
  // the cells at x = 15 are in both: their vertices (by cell) at the same place
  const byCell = (m) => {
    const out = new Map();
    for (let v = 0; v < m.pos.length / 3; v++) if (m.cell[v * 3] === 15) out.set(`${m.cell[v * 3 + 1]},${m.cell[v * 3 + 2]}`, [m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]]);
    return out;
  };
  const a = byCell(A), b = byCell(B);
  let n = 0;
  for (const [k, p] of a) {
    const q = b.get(k);
    if (!q) continue;
    n++;
    assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-5, `seam vertex ${k}: ${p} vs ${q}`);
  }
  assert.ok(n > 10, `seam vertices compared: ${n}`);
});

test('the ground field leaves what is not ground alone (a wall standing on it, rock)', () => {
  // soil terraces with a stone block (material 2, not ground) standing on them
  const scene = (x, y, z) => (x >= 20 && x < 23 && z >= 4 && z < 7 && y <= 14 ? 2 : terrace(x, y, z));
  const m = meshChunk(scene, BOX, { h: 1, sharpOf: (mt) => (mt === 2 ? 1 : 0), groundOf: (mt) => mt === 1 });
  // the block's top stays where its voxels end (sample 14's top: 15 m)
  let top = -Infinity;
  for (let v = 0; v < m.pos.length / 3; v++) if (m.mat[v] === 2) top = Math.max(top, m.pos[v * 3 + 1]);
  assert.ok(Math.abs(top - 15) < 0.1, `the block's top where its voxels end: ${top}`);
});

// the city's cars (render/carBodies.js): shaped bodies, not boxes
import { carFamily, carFamilies, FAMILY_SIZE, FAMILY_OF } from '../src/render/carBodies.js';

// (their files read, as main.js does before a scene opens)
await carFamilies();

/** Signed volume of an indexed mesh (> 0: its faces wound outwards). */
function volume(g) {
  const P = g.attributes.position.array, I = g.index.array;
  let v = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    v += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6;
  }
  return v;
}

test('the city cars: each family a shaped body (paint, glass, detail) of its size, wound outwards, on its wheels', () => {
  for (const fam of Object.keys(FAMILY_SIZE)) {
    const G = carFamily(fam);
    const [L, W, H] = FAMILY_SIZE[fam];
    G.paint.computeBoundingBox();
    const b = G.paint.boundingBox;
    assert.ok(Math.abs(b.max.x - b.min.x - L) < 0.15 * L, `${fam} length ${b.max.x - b.min.x}`);
    assert.ok(Math.abs(b.max.z - b.min.z - W) < 0.12 * W, `${fam} width ${b.max.z - b.min.z}`);
    assert.ok(b.max.y <= H + 0.05 && b.max.y > H * 0.9, `${fam} height ${b.max.y}`);
    assert.ok(b.min.y > 0.2, `${fam} clear of the road (${b.min.y})`);
    assert.ok(volume(G.paint) > 0.2 * L * W * H, `${fam} paint wound outwards, its volume ${volume(G.paint).toFixed(2)}`);
    assert.ok(volume(G.glass) > 0, `${fam} glass wound outwards`);
    // not a box: the body's section narrower and lower at its nose than at its middle
    G.detail.computeBoundingBox();
    assert.ok(G.detail.boundingBox.min.y < 0.01, `${fam} its wheels on the road`);
    assert.ok(G.paint.attributes.position.count > 300, `${fam} shaped (${G.paint.attributes.position.count} vertices)`);
  }
  for (const k of ['car', 'police', 'suv', 'van', 'bus', 'fire']) assert.ok(FAMILY_SIZE[FAMILY_OF[k]], k);
});

// the shore (render/worldSurface.js shoreLayers): wet sand at the water's edge, dry sand above it
import { shoreLayers, SHORE } from '../src/render/worldSurface.js';
import { PBR } from '../src/render/pbr.js';

test('the shore: wet sand under the sea, sand over it (drawn wet to the swash\'s reach), grass above; rock and walls kept', () => {
  const level = 2;
  const ys = [1.2, 2 + SHORE.under - 0.05, 2.1, 2.2 + SHORE.wet, 2 + SHORE.dry + 0.2, 2.1, 2.1];
  const lay = Uint8Array.from([PBR.sand, PBR.grass, PBR.soil, PBR.grass, PBR.grass, PBR.rock, PBR.stoneAshlar]);
  const pos = new Float32Array(ys.length * 3);
  ys.forEach((y, k) => (pos[k * 3 + 1] = y));
  shoreLayers(lay, pos, ys.length, level);
  assert.deepEqual(Array.from(lay), [PBR.wetSand, PBR.wetSand, PBR.sand, PBR.sand, PBR.grass, PBR.rock, PBR.stoneAshlar]);
});

// the land round a scene (render/edgeGround.js): the scene's own ground, at its level
import { edgeGround } from '../src/render/edgeGround.js';
import { MAT } from '../src/sim/materials.js';

/** A bare world record (what edgeGround reads): nx × ny × nz voxels of h metres. */
const box = (nx, ny, nz, h) => ({ nx, ny, nz, h, mat: new Uint8Array(nx * ny * nz) });

test('the land round a scene: its own ground carried on at its level (grass on a pasture), none round a sea', () => {
  const w = box(40, 10, 30, 0.5);
  const at = (x, y, z) => x + 40 * (y + 10 * z);
  for (let z = 0; z < 30; z++)
    for (let x = 0; x < 40; x++) {
      for (let y = 0; y < 3; y++) w.mat[at(x, y, z)] = MAT.soil;
      w.mat[at(x, 3, z)] = MAT.grass;
    }
  // a wall reaching the edge: not the ground's level
  for (let y = 4; y < 9; y++) for (let x = 0; x < 6; x++) w.mat[at(x, y, 0)] = MAT.concrete;
  const e = edgeGround(w);
  assert.ok(e, 'a ground along the edge');
  assert.equal(e.layer, 'grass');
  assert.ok(Math.abs(e.y - 2) < 1e-6, `its level: the grass's top, 4 voxels of 0.5 m (${e.y})`);
  const sea = box(20, 6, 20, 0.5);
  assert.equal(edgeGround(sea), null, 'nothing along the edge: none');
});

// the colossus not built yet (render/proxies.js 'statue'): its figure on its rock, not a grey slab
import * as THREE from 'three';
import { ProxyRenderer } from '../src/render/proxies.js';
import { SCENARIOS as ALL } from '../src/scenarios.js';

test('the colossus before it is built: a statue on its rock where it stands (not a box in the sea)', () => {
  const zd = ALL.fantasy.zones?.colossus ?? null;
  const proxy = zd?.proxy ?? { shape: 'statue', at: [16, 17], height: 25 };
  assert.equal(proxy.shape, 'statue');
  const R = new ProxyRenderer(new THREE.Scene());
  const g = R.placeholder({ size: [124, 44, 34], sea: 9.25, hint: proxy });
  const b = new THREE.Box3().setFromObject(g);
  const [ax, az] = proxy.at;
  assert.ok(b.max.y > 9.25 + 22 && b.max.y < 9.25 + 32, `its crown ${b.max.y}`);
  assert.ok(Math.abs((b.min.x + b.max.x) / 2 - ax) < 3 && Math.abs((b.min.z + b.max.z) / 2 - az) < 3, 'where the statue stands');
  assert.ok(b.max.x - b.min.x < 25, 'not the place\'s width');
});

// a place you are not in, close by (render/scenery.js level 0): its smooth textured surface, not the cubes
import { PlaceScenery } from '../src/render/scenery.js';
import { lod } from '../src/render/lod.js';
import { defaultParams } from '../src/models/index.js';
import { buildWorld } from '../src/sim/createSimulation.js';

test('a neighbouring place close by is drawn as the world surface (smooth), not as cubes', () => {
  const zd = ALL.carrier.zones.garden;
  const objects = zd.objects.map((o) => ({ ...o, params: { ...defaultParams(o.type), ...(o.params ?? {}) } }));
  const w = buildWorld({ name: zd.name, world: zd.world, objects, weather: { ambient: 15 }, view: zd.view }).world;
  const sc = new PlaceScenery(new THREE.Group());
  sc.sliceMs = 1e9;
  const proxies = { items: new Map([['garden', { allowed: true, zone: { name: 'garden', offset: [100, 0, 0], world: w, size: w.size, sea: 0 } }]]), setCovered: () => {} };
  const view = { voxels: { mode: 'realistic' }, time: 0, surfaceMode: 'smooth', camera: null };
  for (let k = 0; k < 8; k++) {
    lod.begin([103.5, 2, 8.5]);
    sc.update(proxies, view, 1 / 60);
  }
  const it = sc.items.get('garden');
  assert.equal(it.level, 0);
  assert.ok(it.full?.ready && it.full.group.visible, 'in full');
  assert.ok(!it.full.voxels && it.full.surface?.ready, 'its surface meshed, no cubes');
  assert.ok(it.full.surface.batches.some((b) => b.mesh), 'drawn');
});

// the spider forest's grass on the ground, not hung through the pines' crowns
import { createSimulation } from '../src/sim/createSimulation.js';
import { cloneScene } from '../src/scenarios.js';
import { MATERIALS } from '../src/sim/materials.js';

test("the spider forest's grass lies on the ground (placed 'auto' after the pines it hung 4 m up in their crowns)", () => {
  const w = createSimulation({ ...cloneScene(ALL.spiderForest), noFire: true }).world;
  let high = 0;
  for (let q = 0; q < w.solidCount; q++) {
    const i = w.solids[q];
    if (MATERIALS[w.mat[i]].name === 'grass' && w.coords(i)[1] * w.h > 1) high++;
  }
  assert.equal(high, 0, `grass voxels over a metre up: ${high}`);
});

test("a beach's strand: steps one voxel high every 20 columns, a crust two voxels thick, laid onto one smooth slope", () => {
  // (as models/beach.js lays it over nothing: wider terraces than the gaussian's reach, its 5³ density flat through the crust)
  const top = (x) => 12 - Math.floor(x / 20);
  const strand = (x, y, z) => (y <= top(x) && y >= top(x) - 1 ? 1 : 0);
  const box = [0, 0, 0, 64, 20, 12];
  const opts = { h: 1, groundOf: () => true };
  const m = meshChunk(strand, box, opts);
  // (the plane through the step edges: 1/20 down along x, halfway between the two tops at each edge: positions at sample + 0.5)
  const plane = (x) => 13.5 - x / 20;
  let worst = 0, n = 0;
  for (let v = 0; v < m.pos.length / 3; v++) {
    const x = m.pos[v * 3], y = m.pos[v * 3 + 1], z = m.pos[v * 3 + 2];
    if (x < 14 || x > 50 || z < 3 || z > 9 || m.nrm[v * 3 + 1] < 0.5) continue;
    worst = Math.max(worst, Math.abs(y - plane(x)));
    n++;
  }
  assert.ok(n > 50, `${n} vertices on the strand`);
  assert.ok(worst < 0.2, `one slope across the steps: worst ${worst.toFixed(2)} voxels off it (a flat tread and a step was 0.5)`);
  // (two chunks still meet on the same seam vertices)
  const A = meshChunk(strand, [0, 0, 0, 32, 20, 12], opts), B = meshChunk(strand, [32, 0, 0, 64, 20, 12], opts);
  const at = (mm) => {
    const o = new Map();
    for (let v = 0; v < mm.pos.length / 3; v++) if (mm.cell[v * 3] === 31) o.set(`${mm.cell[v * 3 + 1]},${mm.cell[v * 3 + 2]}`, mm.pos.slice(v * 3, v * 3 + 3));
    return o;
  };
  const a = at(A), b = at(B);
  let k = 0;
  for (const [key, p] of a) {
    const q = b.get(key);
    if (!q) continue;
    k++;
    assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-5, `seam ${key}`);
  }
  assert.ok(k > 5);
});
