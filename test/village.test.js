import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildScene } from '../src/models/voxelizer.js';
import { MODELS } from '../src/models/index.js';
import { modelDef } from '../src/files/modelFiles.js';
// (the village props one model file since FEAT-486, WP-AUDITPORT5: its kinds, their files and a placement's context read from it, library/models/villageProp.json)
const VP = modelDef('villageProp');
const PROP_KINDS = MODELS.villageProp.params.kind.options;
const VILLAGE_PROP_FILES = Object.fromEntries(Object.keys(VP.kinds).map((k) => [k, `props/village/${k}`]));
const propCtx = (kind, p = {}) => MODELS.villageProp.build({ ...p, kind }, { h: 0.1 }).props[0].params.ctx;
import { buildingDrawing } from '../src/models/buildingFile.js';
import { VillageDrawing, VILLAGE_LOD } from '../src/render/villageDrawing.js';
// (the house's generator: the old render/villageHouse.js, read from git since FEAT-491 stage 3; the scenes draw the files it made)
import { oldVillageHouse } from '../tools/authoring/makeVillageHouses.mjs';
const { buildHouse } = await oldVillageHouse();
import { lod, REF_PROJECTION } from '../src/render/lod.js';
import { F_HIDDEN, F_FALLING } from '../src/sim/world.js';
import { MATERIALS, MAT } from '../src/sim/materials.js';

// The harbour village's modelled buildings and props (render/villageDrawing.js and its models):
// they match their voxels, are the same for the same seed, follow the voxels as they burn and
// fall, change detail with distance, and draw their repeated pieces instanced.

// (a house is its file, PLAN3 HI: the square's houses; HOUSE_P the parameters its drawing was made from)
const HOUSE = { file: 'buildings/village/square-tiles' };
const HOUSE_P = { width: 5.5, depth: 4.25, storeys: 2, ground: 'stone', roof: 'tiles', jetty: 0.3, chimney: true, sag: 0.04, seed: 3 };

/** One object alone in a small world (soil under it), and its drawing. */
function one(type, params, rotation = 0) {
  const { world } = buildScene({ world: { size: [14, 12, 14], h: 0.25 }, objects: [{ type, params, x: 7, z: 7, rotation }] });
  const pr = world.props.find((p) => p.type === 'village');
  return { world, pr, d: new VillageDrawing(pr, world) };
}

/** The bounds (world frame) of an object's voxels. */
function voxelBounds(world, owner) {
  const mn = [Infinity, Infinity, Infinity];
  const mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < world.N; i++) {
    if (!world.mat[i] || world.owner[i] !== owner) continue;
    const c = world.center(...world.coords(i));
    for (let k = 0; k < 3; k++) {
      mn[k] = Math.min(mn[k], c[k] - world.h / 2);
      mx[k] = Math.max(mx[k], c[k] + world.h / 2);
    }
  }
  return { mn, mx };
}

/** The drawing's bounds in the world frame (its group at pr.p, turned by its heading). */
function meshBounds(d) {
  const { p, c, s } = d.frame();
  const b = d.box;
  const mn = [Infinity, Infinity, Infinity];
  const mx = [-Infinity, -Infinity, -Infinity];
  for (const X of [b.min.x, b.max.x]) for (const Y of [b.min.y, b.max.y]) for (const Z of [b.min.z, b.max.z]) {
    const q = [p[0] + c * X + s * Z, p[1] + Y, p[2] - s * X + c * Z];
    for (let k = 0; k < 3; k++) {
      mn[k] = Math.min(mn[k], q[k]);
      mx[k] = Math.max(mx[k], q[k]);
    }
  }
  return { mn, mx };
}

const finite = (d) => d.meshes.every((m) => m.geometry.attributes.position.array.every(Number.isFinite));

test('village: every model builds a valid mesh over its voxels, its bounds those of its voxels', () => {
  const cases = [
    ['villageHouse', HOUSE, 0],
    ['villageHouse', { file: 'buildings/village/square-thatch' }, 90],
    ['villageHouse', { file: 'buildings/village/square-shingles' }, 180],
    ['villageHouse', { file: 'buildings/village/square-timber' }, 0],
    ...PROP_KINDS.filter((k) => k !== 'cobbles').map((kind) => ['villageProp', { kind, count: 3, length: 3, seed: 2 }, 0]),
  ];
  for (const [type, params, rot] of cases) {
    const { world, pr, d } = one(type, params, rot);
    const name = `${type} ${params.kind ?? params.file}`;
    assert.ok(d.meshes.length > 0, `${name}: meshes`);
    assert.ok(finite(d), `${name}: finite positions`);
    const v = voxelBounds(world, pr.owner);
    const m = meshBounds(d);
    // (the mesh may stand out past its voxels by a little: eaves, gutters, open shutters, a crank;
    // never by much, and it covers them)
    // (a prop's voxels its file's meshes', PLAN3 HN: a face on a voxel's middle takes only the voxel inside it, the stall's
    // awning one voxel shorter at 0.25 m than its old prims' inclusive edges)
    const tol = 0.6;
    for (let k = 0; k < 3; k++) {
      assert.ok(m.mn[k] > v.mn[k] - tol && m.mx[k] < v.mx[k] + tol, `${name}: axis ${k} mesh ${m.mn[k].toFixed(2)}..${m.mx[k].toFixed(2)} vs voxels ${v.mn[k].toFixed(2)}..${v.mx[k].toFixed(2)}`);
      const span = v.mx[k] - v.mn[k];
      // (a thin thing, a fence, is a voxel or two across whatever it is: only spans that are more)
      if (span > 0.6) assert.ok(m.mx[k] - m.mn[k] > span * 0.75, `${name}: axis ${k} covers its voxels`);
    }
    // every part that has to be is tied to voxels of its own object
    for (const p of d.parts.list) if (p.follow == null) assert.ok(p.cells.length > 0 && [...p.cells].every((i) => world.owner[i] === pr.owner), `${name}: part ${p.name} tied`);
    // its voxels are hidden (drawn by the mesh), but for the door (render/doors.js)
    let shown = 0;
    for (let i = 0; i < world.N; i++) if (world.mat[i] && world.owner[i] === pr.owner && !(world.flags[i] & F_HIDDEN) && !world.doorTag[i]) shown++;
    assert.equal(shown, 0, `${name}: its voxels hidden`);
  }
});

test('village: the same seed makes the same model, another seed another', () => {
  const pos = (built) => {
    const out = [];
    for (const p of built.parts.list) {
      if (p.inst) out.push(...p.matrix.elements);
      else for (const g of p.geos) out.push(...g.attributes.position.array);
    }
    return out;
  };
  const a = pos(buildHouse(HOUSE_P, 7));
  const b = pos(buildHouse(HOUSE_P, 7));
  const c = pos(buildHouse(HOUSE_P, 8));
  assert.deepEqual(a, b, 'deterministic');
  assert.notDeepEqual(a, c, 'varied by seed');
  // a prop is its file (PLAN3 HN): its parameters, not a seed, make it what it is
  for (const kind of ['barrel', 'crate', 'sacks']) {
    const dr = (p) => {
      const D = buildingDrawing(VILLAGE_PROP_FILES[kind], propCtx(kind, p));
      return [...D.pieces.flatMap((q) => [...q.pos]), ...D.insts.flatMap((L) => L.matrix)];
    };
    assert.deepEqual(dr({ count: 3 }), dr({ count: 3, seed: 9 }), `${kind}: the seed no longer varies it`);
    assert.notDeepEqual(dr({ count: 3 }), dr({ count: 2 }), `${kind}: its count does`);
  }
  // the model (its voxels) too: read from its file, the same
  const p1 = MODELS.villageHouse.build(HOUSE, { h: 0.25 }).prims.length;
  assert.ok(p1 > 0);
  assert.equal(MODELS.villageHouse.build(HOUSE, { h: 0.25 }).prims.length, p1);
});

test('village: parts char with their voxels, and are removed when they burn away or fall', () => {
  const { world, d } = one('villageHouse', HOUSE);
  const w = world;
  // a post of the upper storey's frame: its voxels char
  const post = d.parts.list.find((p) => p.name === 'post' && p.cells.some((i) => MATERIALS[w.mat[i]].name === 'oak'));
  assert.ok(post, 'an oak post');
  for (const i of post.cells) w.char[i] = 0.8;
  d.update(1);
  assert.ok(post.state.char > 0.7, 'charred');
  const C = post.mesh.geometry.attributes.color;
  const [a] = post.range;
  assert.ok(C.getX(a) < post.tint[0] * 0.4, 'drawn dark');
  // hot: it glows
  for (const i of post.cells) w.temp[i] = 900;
  d.update(1);
  assert.ok(post.mesh.geometry.attributes.aGlow.getX(a) > 0.5, 'glowing');
  // burnt away (its voxels turned to charcoal): gone from the mesh, the charcoal shows
  for (const i of post.cells) w.setVoxel(i, MAT.charcoal, { owner: w.owner[i] });
  d.update(1);
  assert.ok(post.state.gone, 'gone');
  const P = post.mesh.geometry.attributes.position;
  for (let v = post.range[0]; v < post.range[0] + post.range[1]; v++) assert.equal(P.getX(v) + P.getY(v) + P.getZ(v), 0);
  assert.ok([...post.cells].every((i) => !(w.flags[i] & F_HIDDEN)), 'its remains drawn as voxels');
  // a tile whose roof voxels are cleared (the roof burnt through): removed, its instance gone
  const tile = d.parts.list.find((p) => p.inst === 'tile');
  for (const i of tile.cells) w.clearVoxel(i);
  d.update(1);
  assert.ok(tile.state.gone);
  const m = new (post.mesh.matrixWorld.constructor)();
  tile.mesh.getMatrixAt(tile.slot, m);
  assert.equal(m.elements[0] + m.elements[5] + m.elements[10], 0, 'its instance collapsed');
  // a wall piece falling (a collapse): gone, and its voxels fall as voxels
  const wall = d.parts.list.find((p) => p.name === 'wall');
  for (const i of wall.cells) w.flags[i] |= F_FALLING;
  d.update(1);
  assert.ok(wall.state.gone, 'fallen wall gone');
  assert.ok([...wall.cells].every((i) => !(w.flags[i] & F_HIDDEN)), 'falling voxels shown');
  // what follows a part goes with it (the hinges and ledges of a shutter)
  const leaf = d.parts.list.find((p) => p.name === 'shutter');
  const hinge = d.parts.list.find((p) => p.lead === leaf && p.name === 'hinge');
  for (const i of leaf.cells) w.clearVoxel(i);
  d.update(1);
  assert.ok(leaf.state.gone && hinge.state.gone, 'a shutter and its hinges');
  // the rest stands
  assert.ok(d.parts.list.filter((p) => !p.state.gone).length > d.parts.list.length * 0.8);
});

test('village: level of detail: fine detail off further away, the voxels themselves far off', () => {
  const { world, d } = one('villageHouse', HOUSE);
  const S = d.sphere();
  const at = (dist) => {
    lod.begin([S.x + dist, S.y, S.z], REF_PROJECTION);
    d.update(0);
    return d.level;
  };
  assert.equal(at(8), 0, 'near: full');
  assert.ok(d.meshes.every((m) => m.visible));
  const far1 = (S.r * REF_PROJECTION) / (VILLAGE_LOD[0][1] * 0.8);
  assert.equal(at(far1), 1, 'further: detail off');
  assert.ok(d.meshes.some((m) => m.userData.detail && !m.visible) && d.meshes.some((m) => !m.userData.detail && m.visible));
  const far2 = (S.r * REF_PROJECTION) / (VILLAGE_LOD[1][1] * 0.8);
  assert.equal(at(far2), 2, 'far: voxels');
  assert.ok(d.meshes.every((m) => !m.visible));
  let shown = 0;
  for (let i = 0; i < world.N; i++) if (world.mat[i] && world.owner[i] === d.owner && !(world.flags[i] & F_HIDDEN)) shown++;
  assert.ok(shown > 500, 'its voxels shown');
  assert.equal(at(8), 0, 'back near');
  let hidden = 0;
  for (let i = 0; i < world.N; i++) if (world.mat[i] && world.owner[i] === d.owner && !(world.flags[i] & F_HIDDEN) && !world.doorTag[i]) hidden++;
  assert.equal(hidden, 0, 'hidden again');
  lod.begin(null);
});

test('village: repeated pieces are instanced, a house in a handful of draw calls', () => {
  const { d } = one('villageHouse', HOUSE);
  const inst = d.meshes.filter((m) => m.isInstancedMesh);
  const tiles = inst.find((m) => m.userData.instKey === 'tile');
  assert.ok(tiles && tiles.count > 500, `tiles instanced (${tiles?.count})`);
  assert.equal(tiles.count, d.parts.list.filter((p) => p.inst === 'tile').length);
  assert.ok(d.stats.drawCalls <= 20, `draw calls ${d.stats.drawCalls}`);
  assert.ok(d.stats.parts > 1000, 'over a thousand parts');
  const shingles = one('villageHouse', { file: 'buildings/village/square-shingles' }).d.stats.inst.shingle;
  assert.ok(shingles > 800, `shingles instanced (${shingles})`);
  const barrels = one('villageProp', { kind: 'barrel', count: 3, seed: 2 }).d;
  assert.equal(Object.entries(barrels.stats.inst).filter(([k]) => k.startsWith('stave')).reduce((s, [, n]) => s + n, 0), 48, 'three barrels of 16 staves');
  const pile = one('villageProp', { kind: 'woodpile', length: 1.8, seed: 2 }).d;
  assert.ok((pile.stats.inst.logSplit ?? 0) + (pile.stats.inst.logRound ?? 0) > 50, 'logs instanced');
});

test('village: in a running simulation a part is measured again only where its blocks were awake (or the voxels changed)', () => {
  const { world, d } = one('villageHouse', HOUSE);
  const w = world;
  // the blocks as sim/activity.js keeps them: every one stamped by the step it was last awake in
  const V = 4;
  w.blockDim = [Math.ceil(w.nx / V), Math.ceil(w.ny / V), Math.ceil(w.nz / V)];
  w.blockStir = new Uint32Array(w.blockDim[0] * w.blockDim[1] * w.blockDim[2]).fill(1);
  w.actStamp = 1;
  d.update(1);
  const post = d.parts.list.find((p) => p.name === 'post' && p.cells.some((i) => MATERIALS[w.mat[i]].name === 'oak'));
  assert.ok(post && post.state.char < 0.1);
  // its voxels charred while its blocks slept (no step woke them): not looked at
  for (const i of post.cells) w.char[i] = 0.8;
  w.actStamp = 2;
  d.update(1);
  assert.ok(post.state.char < 0.1, 'asleep: not measured');
  // a step with its blocks awake: measured, charred
  for (const i of post.cells) {
    const x = i % w.nx, y = Math.floor(i / w.nx) % w.ny, z = Math.floor(i / (w.nx * w.ny));
    w.blockStir[((x / V) | 0) + w.blockDim[0] * (((y / V) | 0) + w.blockDim[1] * ((z / V) | 0))] = 3;
  }
  w.actStamp = 3;
  d.update(1);
  assert.ok(post.state.char > 0.7, 'awake: charred');
  // the voxels changed (the geometry's version): every part looked at again
  const tile = d.parts.list.find((p) => p.inst === 'tile');
  for (const i of tile.cells) w.clearVoxel(i);
  d.update(1);
  assert.ok(tile.state.gone, 'a tile whose voxels went: removed');
});

test('village: a frozen place\'s parts (render/scenery.js) measured again only when its voxels change', () => {
  const { world, d } = one('villageHouse', HOUSE);
  const w = world;
  d.frozen = true;
  d.update(1);
  const post = d.parts.list.find((p) => p.name === 'post' && p.cells.some((i) => MATERIALS[w.mat[i]].name === 'oak'));
  for (const i of post.cells) w.char[i] = 0.8;
  d.update(1);
  assert.ok(post.state.char < 0.1, 'not stepped: not looked at again');
  w.clearVoxel(post.cells[0]);
  d.update(1);
  assert.ok(post.state.char > 0.7, 'its voxels changed: measured');
});
