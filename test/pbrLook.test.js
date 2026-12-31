import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { PBR_NAMES, PBR_LAYERS, PBR, PBR_OF_MAT, pbrOfMaterial, material, pbrMacro } from '../src/render/pbr.js';
import { BAKE_FRAG } from '../src/render/pbrBake.js';
import { PALETTE, villageMaterial, VillageDrawing } from '../src/render/villageDrawing.js';
// (the pantile's generator: the old render/villageHouse.js, read from git since FEAT-491 stage 3; the roofs draw its file, buildings/parts/village/pantile)
import { oldVillageHouse } from '../tools/authoring/makeVillageHouses.mjs';
const { pantile } = await oldVillageHouse();
import { DecalMap, villageDecals, decalAt } from '../src/render/decals.js';
import { buildScene } from '../src/models/voxelizer.js';
import { MAT } from '../src/sim/materials.js';
import { TMAX_STEP } from '../src/sim/world.js';

// The AAA pass on the material library (render/pbr.js, render/pbrBake.js) and the decals
// (render/decals.js): the new materials and where they are used, the curved roof tiles, the
// large-scale variation, the decals' masks, and that all of it stays one shader program.

const NEW = ['clay', 'rope', 'net', 'leather', 'burlap', 'straw', 'wroughtIron', 'algae'];

test('the new materials are in the library, each with its own baked surface', () => {
  for (const n of NEW) assert.ok(PBR_NAMES.includes(n), n);
  // (every layer has its surface in the bake shader: no layer falls through to another's)
  const has = (k) => (k === 0 ? BAKE_FRAG.includes('#if LAYER == 0') : new RegExp(`#elif (LAYER == \\d+ \\|\\| )*LAYER == ${k}\\b`).test(BAKE_FRAG));
  for (let k = 0; k < PBR_NAMES.length; k++) assert.ok(has(k), `layer ${k} ${PBR_NAMES[k]}`);
  assert.ok(!/#else\s*\n\s*\/\/ ash/.test(BAKE_FRAG), 'ash is its own layer, not the fallback');
  const L = (n) => PBR_LAYERS[PBR[n]];
  // wrought iron: metal, and darker than the plain iron; algae: never decalled (it is the decal)
  assert.ok(L('wroughtIron').metal === 1 && L('wroughtIron').base[0] < L('iron').base[0]);
  assert.equal(L('algae').decal, 0);
  // terracotta: red-brown
  assert.ok(L('clay').base[0] > L('clay').base[1] * 1.5);
  // the net is cut out where its twine is not (and nothing else is)
  assert.ok(material('net').userData.pbrUniforms.uPbrCut.value > 0);
  for (const n of PBR_NAMES.filter((x) => x !== 'net')) assert.ok(material(n).userData.pbrUniforms.uPbrCut.value < 0, n);
});

test('the new materials map from the simulation and from the village', () => {
  assert.equal(pbrOfMaterial('ceramic'), 'clay');
  assert.equal(PBR_OF_MAT[MAT.ceramic], PBR.clay);
  const want = { tile: 'clay', rope: 'rope', net: 'net', sack: 'burlap', straw: 'straw', iron: 'wroughtIron', weed: 'algae', leather: 'leather' };
  for (const [key, name] of Object.entries(want)) {
    assert.equal(PALETTE[key][0], name, key);
    assert.equal(villageMaterial(key, true).userData.pbr, name, key);
  }
  // the parts use them: the sacks of burlap tied with rope, the net its own
  const { d } = one('villageProp', { kind: 'sacks', count: 3, seed: 2 });
  const keys = new Set(d.parts.list.map((p) => p.mat));
  assert.ok(keys.has('sack') && keys.has('rope') && !keys.has('cloth'));
  const land = one('villageProp', { kind: 'landing', length: 6, seed: 2 }).d;
  assert.ok(land.parts.list.some((p) => p.mat === 'net' && p.name === 'net'));
  assert.ok(land.parts.list.some((p) => p.mat === 'weed'));
});

test('every library material is the one program: the same key and the same shader source', () => {
  const src = (m) => {
    const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    m.onBeforeCompile.call(m, sh);
    return sh.vertexShader + sh.fragmentShader;
  };
  const mats = PBR_NAMES.map((n) => material(n));
  assert.equal(new Set(mats.map((m) => m.customProgramCacheKey())).size, 1);
  assert.equal(new Set(mats.map(src)).size, 1);
  // the village's: one (with its glow) for all its keys
  const vm = Object.keys(PALETTE).map((k) => villageMaterial(k, true));
  assert.equal(new Set(vm.map((m) => m.customProgramCacheKey())).size, 1);
  assert.equal(new Set(vm.map(src)).size, 1);
  // (the decals and the large scale are in it)
  const s = src(mats[0]);
  assert.ok(s.includes('pbrDecal(') && s.includes('pbrMacroVary(') && s.includes('uPbrCut'));
});

test('the clay tiles are curved pantiles, still one instanced shape', () => {
  const g = pantile(0.25, 0.018, 0.36);
  const p = g.attributes.position;
  const n = g.attributes.normal;
  let y0 = Infinity, y1 = -Infinity, tilted = 0;
  for (let k = 0; k < p.count; k++) {
    y0 = Math.min(y0, p.getY(k));
    y1 = Math.max(y1, p.getY(k));
    if (n.getY(k) > 0.3 && Math.abs(n.getX(k)) > 0.25) tilted++;
  }
  // a roll standing up well over its thickness; its top's normals lean across the curve
  assert.ok(y1 - y0 > 0.018 * 2.5, `rise ${(y1 - y0).toFixed(3)}`);
  assert.ok(tilted > 6);
  g.computeBoundingBox();
  assert.ok(Math.abs(g.boundingBox.max.x - 0.125) < 1e-6 && Math.abs(g.boundingBox.max.z - 0.18) < 1e-6);
  // in a house: one shape, many instances, each scaled only across (the verges' cut ones)
  const { d } = one('villageHouse', HOUSE);
  assert.ok(d.stats.inst.tile > 200);
  const mesh = d.meshes.find((m) => m.userData.instKey === 'tile');
  assert.ok(mesh.isInstancedMesh && mesh.count === d.stats.inst.tile);
  assert.equal(d.parts.shapes.get('tile').geo.attributes.position.count, g.attributes.position.count);
  const m = new THREE.Matrix4(), pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  const colours = new Set();
  for (let k = 0; k < mesh.count; k++) {
    mesh.getMatrixAt(k, m);
    m.decompose(pos, q, sc);
    assert.ok(sc.x > 0.3 && sc.x < 1.01 && Math.abs(sc.y - 1) < 1e-6 && Math.abs(sc.z - 1) < 1e-6);
    const c = new THREE.Color();
    mesh.getColorAt(k, c);
    colours.add([c.r, c.g, c.b].map((x) => x.toFixed(4)).join());
  }
  // every tile its own colour
  assert.ok(colours.size > mesh.count * 0.8);
});

test('the large-scale variation: a function of the place, varying over metres', () => {
  const a = pbrMacro(3.7, 12.1, 2);
  assert.deepEqual(pbrMacro(3.7, 12.1, 2), a);
  // (in any order: no state)
  pbrMacro(100, -4, 1);
  assert.deepEqual(pbrMacro(3.7, 12.1, 2), a);
  // over a 20 m wall: the brightness wanders, stains and bleached patches both appear, all in 0..1
  const b = [];
  let stain = 0, bleach = 0;
  for (let u = 0; u < 20; u += 0.25)
    for (let v = 0; v < 6; v += 0.25) {
      const m = pbrMacro(u, v, 2);
      for (const x of Object.values(m)) assert.ok(x >= 0 && x <= 1);
      b.push(m.bright);
      if (m.stain > 0.5) stain++;
      if (m.bleach > 0.5) bleach++;
    }
  const mean = b.reduce((s, x) => s + x, 0) / b.length;
  const sd = Math.sqrt(b.reduce((s, x) => s + (x - mean) ** 2, 0) / b.length);
  assert.ok(sd > 0.05, `brightness spread ${sd.toFixed(3)}`);
  assert.ok(stain > 10 && bleach > 10 && stain < b.length / 2 && bleach < b.length / 2, `stains ${stain}, bleached ${bleach} of ${b.length}`);
  // neighbours close (smooth), far points not alike (no short repeat)
  assert.ok(Math.abs(pbrMacro(5, 2, 2).bright - pbrMacro(5.05, 2, 2).bright) < 0.05);
});

const HOUSE = { file: 'buildings/village/square-tiles' }; // (a house is its file: PLAN3 HI)
function one(type, params) {
  const { world } = buildScene({ world: { size: [14, 12, 14], h: 0.25 }, objects: [{ type, params, x: 7, z: 7, rotation: 0 }] });
  const pr = world.props.find((p) => p.type === 'village');
  return { world, pr, d: new VillageDrawing(pr, world) };
}

test('decals: grime streaks below the sills, soot over the flue, and over the openings where fire has been', () => {
  const { world, pr, d } = one('villageHouse', HOUSE);
  const map = villageDecals(world, [d]);
  assert.ok(map instanceof DecalMap);
  const O = pr.p;
  const W = (q, y) => [O[0] + q[0], O[1] + y, O[2] + q[2]];
  const mid = (m) => m.a.map((v, k) => (v + m.b[k]) / 2);
  const marks = d.parts.marks;
  // a window on the front, away from the chimney's flue (on a gable)
  const sill = marks.find((m) => m.kind === 'sill' && m.out[2] === 1);
  const c = mid(sill);
  const at = (y, n = sill.out) => decalAt(map, W(c, y), n, 3);
  assert.ok(at(sill.y - 0.25).grime > 0.5, 'streak just below the sill');
  assert.ok(at(sill.y - 0.25).grime > at(sill.y - 0.9).grime, 'fading down');
  assert.equal(at(sill.y + 0.2).grime, 0, 'none above it');
  assert.equal(at(sill.y - 0.25, [0, 1, 0]).grime, 0, 'nor on what faces up');
  // the opening over it: no soot until it has burnt
  const op = marks.find((m) => m.kind === 'opening' && m.out[2] === 1 && Math.abs(mid(m)[0] - c[0]) < 0.01 && m.y > sill.y);
  assert.ok(op);
  assert.equal(at(op.y + 0.4).soot, 0);
  // the flue: soot at the chimney's top whatever
  const fl = marks.find((m) => m.kind === 'flue');
  const fc = mid(fl);
  const side = [fl.a[0] < 0 ? -1 : 1, 0, 0];
  assert.ok(decalAt(map, W([fl.a[0] < 0 ? fl.a[0] : fl.b[0], 0, fc[2]], fl.y + 0.3), side, 8).soot > 0.5, 'the chimney sooted');
  // fire inside, by that window: the walls round it get hot (world.tmax); the soot follows
  const h = world.h;
  const ix = Math.floor((O[0] + c[0]) / h), iz = Math.floor((O[2] + c[2]) / h);
  for (let x = ix - 3; x <= ix + 3; x++)
    for (let z = iz - 4; z <= iz; z++)
      for (let y = 0; y < world.ny; y++) {
        const i = world.idx(x, y, z);
        if (world.mat[i]) world.tmax[i] = Math.ceil(700 / TMAX_STEP);
      }
  map.update(0, true);
  const above = at(op.y + 0.4).soot, below = at(op.y - 0.6).soot;
  assert.ok(above > 0.6, `soot over the opening ${above.toFixed(2)}`);
  assert.ok(above > below + 0.3, 'a plume above it, not below');
});

test('decals: the soot grows only as the simulation burns, a slice of the map at a time', () => {
  const { world, d } = one('villageHouse', HOUSE);
  const map = villageDecals(world, [d]);
  const sootSum = () => map.e2.reduce((s, v, k) => (k % 4 === 3 ? s + v : s), 0);
  assert.equal(sootSum(), 0);
  // one corner of the house hot: after a frame's slice, some; after enough, all of it there
  const i0 = world.idx(Math.floor(5.5 / world.h), 2, Math.floor(5.5 / world.h));
  for (let k = 0; k < 6; k++) for (let j = 0; j < 6; j++) {
    const i = i0 + k + j * world.nx * world.ny;
    if (world.mat[i]) world.tmax[i] = 255;
  }
  for (let f = 0; f < 130; f++) map.update(1 / 60);
  assert.ok(sootSum() > 1);
  // (nowhere far from it)
  const far = map.cellOf(map.x0 + 0.1, map.z0 + 0.1);
  assert.equal(map.e2[far * 4 + 3], 0);
});

test('the voxel surface blends its normal in range: a glass corner (water) does not make the bed NaN', async () => {
  const { injectPBR } = await import('../src/render/pbr.js');
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  injectPBR(sh, 'voxel');
  // (a pane's weight is (4 × 1.25 × its corner's)^32: 5^32 at a corner; the sum's square in
  // normalize passed the float's range, the normal came out nothing, the light NaN, and the water
  // over the bed, which shows the scene behind it, drew black)
  const k = 5 ** 32;
  assert.equal(Math.fround(Math.fround(k * k) * 3), Infinity, 'unscaled, the length squared overflows a float');
  assert.ok(sh.fragmentShader.includes('s.n = normalize(s.n / ks'), 'the sum divided by the weights first');
  assert.ok(!/s\.n = normalize\(s\.n \+/.test(sh.fragmentShader));
});
