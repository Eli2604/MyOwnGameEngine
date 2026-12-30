// WP-TREES3 (AAA-12): the birch's, the beech's and the maple's own leaf cards; the spruce's own bark; the moss a
// tree's own (by its shade and side, saved with the world); a felled tree's growths drawn while it topples.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { treeShade, treeMoss, stepMoss, mossStep, mossSide, mossOf, MOSS } from '../src/sim/mossLife.js';
import { barkOf, fallPlace } from '../src/sim/treeDetail.js';
import { snapshotGraph, restoreGraph } from '../src/sim/snapshot.js';
import CLOSE from '../src/files/rules/treeClose.json' with { type: 'json' };

const TM = MOSS.tree;
/** A plain tree record: a trunk H m tall at (x, z), a limb out to its crown's reach R. */
const tree = (x, z, H = 12, R = 3, kind = 'oak') => ({
  kind,
  species: 'oak',
  segs: [
    { a: [x, 0, z], b: [x, H * 0.6, z], r: 0.3, trunk: true },
    { a: [x, H * 0.6, z], b: [x, H, z], r: 0.18, trunk: true },
    { a: [x, H * 0.6, z], b: [x + R, H * 0.8, z], r: 0.08 },
    { a: [x, H * 0.6, z], b: [x - R, H * 0.8, z], r: 0.08 },
  ],
});
const WET = { rain: 3, humidity: 0.95, ambient: 12, windDir: 0, windSpeed: 8 };
const DRY = { rain: 0, humidity: 0.35, ambient: 25 };

test('each of the birch, the beech and the maple has its own leaf card: its own CC0 leaves, its family’s card shape', async () => {
  const sharp = (await import('sharp')).default;
  const { leafCard, LEAF_CARDS, LEAF_SCANS } = await import('../src/render/trees.js');
  assert.deepEqual(Object.keys(LEAF_CARDS).sort(), ['beech', 'birch', 'maple']);
  assert.equal(leafCard({ kind: 'birch', species: 'willow' }), 'birch');
  assert.equal(leafCard({ kind: 'beech', species: 'oak' }), 'beech');
  assert.equal(leafCard({ kind: 'maple', species: 'oak' }), 'maple');
  // (any other kind: its family's, as before)
  assert.equal(leafCard({ kind: 'oak', species: 'oak' }), 'oak');
  assert.equal(leafCard({ kind: 'plane', species: 'oak' }), 'oak');
  assert.equal(leafCard({ kind: 'spruce', species: 'pine' }), 'pine');
  const L = JSON.parse(fs.readFileSync('assets/textures/leaves/manifest.json', 'utf8'));
  const sets = new Set();
  for (const card of Object.values(LEAF_CARDS)) {
    assert.ok(LEAF_SCANS.has(card), `${card}: loaded in place of the drawn card`);
    assert.ok(L[card] && /^CC0/.test(L[card].license) && /ambientcg/.test(L[card].url), `${card}: its own CC0 leaf set`);
    sets.add(L[card].src);
    const meta = await sharp(`assets/textures/leaves/${card}.png`).metadata();
    assert.deepEqual([meta.width, meta.height], L[card].size);
    assert.equal(meta.channels, 4);
  }
  assert.equal(sets.size, 3, 'three sets of their own');
  for (const fam of ['oak', 'willow', 'pine']) assert.ok(!sets.has(L[fam].src), `not the ${fam} family’s leaves`);
  // (the card's shape its family's: the birch's the willow's tall card, the beech's and maple's square)
  assert.deepEqual(L.birch.size, L.willow.size);
  assert.deepEqual(L.beech.size, L.oak.size);
  assert.deepEqual(L.maple.size, L.oak.size);
  // the picture is not its family's
  for (const [card, fam] of [['birch', 'willow'], ['beech', 'oak'], ['maple', 'oak']])
    assert.ok(!fs.readFileSync(`assets/textures/leaves/${card}.png`).equals(fs.readFileSync(`assets/textures/leaves/${fam}.png`)));
  // the generator knows them; the credits list them
  const src = fs.readFileSync('scripts/fetchLeaves.mjs', 'utf8');
  for (const card of ['birch', 'beech', 'maple']) assert.match(src, new RegExp(`\\b${card}: \\{ src: 'acg:LeafSet\\d+'`));
  const credits = fs.readFileSync('assets/CREDITS.md', 'utf8');
  for (const card of ['birch', 'beech', 'maple']) assert.ok(credits.includes(`assets/textures/leaves/${card}.png`));
});

test('the spruce has a bark of its own, not the pine’s', async () => {
  const sharp = (await import('sharp')).default;
  const { barkScan } = await import('../src/render/barkLook.js');
  assert.equal(barkOf('spruce').name, 'scaly');
  assert.equal(barkOf('pine').name, 'plated');
  assert.equal(CLOSE.scans.layer.scaly, 'barkSpruce');
  assert.notEqual(CLOSE.scans.layer.scaly, CLOSE.scans.layer.plated);
  assert.equal(barkScan('scaly').layer, 'barkSpruce');
  assert.equal(barkScan('plated').layer, 'barkPine');
  const M = JSON.parse(fs.readFileSync('assets/textures/manifest.json', 'utf8'));
  assert.ok(/^CC0/.test(M.barkSpruce.license) && /ambientcg/.test(M.barkSpruce.url), 'a CC0 scan');
  assert.notEqual(M.barkSpruce.src, M.barkPine.src);
  for (const file of ['albedo.jpg', 'nh.jpg', 'arm.jpg']) {
    const meta = await sharp(`assets/textures/barkSpruce/${file}`).metadata();
    assert.ok(meta.width <= 1024 && meta.height <= 1024, `${file} at 1K`);
  }
  assert.ok(fs.readFileSync('assets/CREDITS.md', 'utf8').includes('assets/textures/barkSpruce'));
});

test('a tree’s shade: under a taller crown and among neighbours deep, alone in the open none; its side faces them and the north', () => {
  const lone = tree(100, 100, 12, 3);
  const big = tree(0, 0, 20, 6);
  const under = tree(2, 0, 8, 2); // (under the big one's crown, 2 m from its stem)
  const ring = [tree(10, 10), tree(14, 10), tree(10, 14), tree(6, 10), tree(10, 6), tree(13, 13), tree(7, 7)];
  const east = tree(30, 30, 12, 3);
  const eastN = [tree(34, 30), tree(35, 31), tree(34, 29)];
  const w = { trees: [lone, big, under, ...ring, east, ...eastN] };
  const S = treeShade(w);
  assert.equal(S.get(lone).shade, 0, 'alone: no shade');
  assert.ok(S.get(under).shade >= TM.canopy * 0.5, `under a crown: shaded (${S.get(under).shade.toFixed(2)})`);
  assert.ok(S.get(ring[0]).shade > S.get(east).shade && S.get(east).shade > 0, 'the middle of a copse deeper than a tree with a few to one side');
  assert.ok(S.get(ring[0]).shade <= 1);
  // the side: a lone tree's the north (-z); one with its neighbours to the east leans that way
  assert.deepEqual(mossSide(treeMoss(w, lone)).map((v) => +v.toFixed(6)), [0, -1]);
  const se = mossSide(treeMoss(w, east));
  assert.ok(se[0] > 0.1 && se[1] < 0, `east and north (${se.map((v) => v.toFixed(2))})`);
  assert.ok(Math.abs(Math.hypot(...se) - 1) < 1e-9, 'a unit side');
  // made on the record; a shaded tree starts with more than an open one
  assert.ok(lone.moss && under.moss);
  assert.ok(under.moss.cover > lone.moss.cover);
  assert.equal(mossOf(w).trees, w.trees.length);
});

test('each tree’s moss over the days by its shade: the shaded one keeps wet longer, grows more, dies back less', () => {
  const open = { cover: 1, water: 0.5 }, shaded = { cover: 1, water: 0.5 }, world = { cover: 1, water: 0.5 };
  // a wet fortnight
  for (let d = 0; d < 14; d++) {
    mossStep(open, WET, 86400, MOSS, 0);
    mossStep(shaded, WET, 86400, MOSS, 1);
    mossStep(world, WET, 86400);
  }
  assert.ok(shaded.cover > world.cover && world.cover > open.cover, `grown: shade ${shaded.cover.toFixed(3)} > world ${world.cover.toFixed(3)} > open ${open.cover.toFixed(3)}`);
  assert.ok(open.cover <= MOSS.max * TM.maxOpen + 1e-9, 'the open tree’s cover within its own max');
  // a dry day: the open one dries first
  const o = { ...open, water: 0.9 }, s = { ...shaded, water: 0.9 };
  mossStep(o, DRY, 86400, MOSS, 0);
  mossStep(s, DRY, 86400, MOSS, 1);
  assert.ok(o.water < s.water, `dried: open ${o.water.toFixed(2)} < shade ${s.water.toFixed(2)}`);
  // without a shade: as before (the world's)
  const a = { cover: 1, water: 0.5 }, b = { cover: 1, water: 0.5 };
  mossStep(a, WET, 86400);
  mossStep(b, WET, 86400, MOSS, null);
  assert.deepEqual(a, b);
});

test('in the sim: every tree stepped (a slice a second), the weather side following the rain, the world’s state kept', () => {
  const lone = tree(100, 100), copse = [tree(10, 10), tree(13, 10), tree(10, 13), tree(7, 10), tree(10, 7), tree(12, 12)];
  const sim = { world: { trees: [lone, ...copse] }, weather: { ...WET } };
  // a wet month, an hour a step
  for (let h = 0; h < 24 * 30; h++) stepMoss(sim, 3600);
  for (const t of sim.world.trees) assert.ok(t.moss && t.moss.water > 0.8, 'every tree wet');
  assert.ok(copse[0].moss.cover > lone.moss.cover, `the copse’s middle mossier (${copse[0].moss.cover.toFixed(2)} vs ${lone.moss.cover.toFixed(2)})`);
  // (the wind blowing along +x: the rain from -x, the weather side -x)
  assert.ok(lone.moss.wx < -0.5 && Math.abs(lone.moss.wz) < 1e-6, `the weather side (${lone.moss.wx.toFixed(2)}, ${lone.moss.wz})`);
  const sd = mossSide(lone.moss);
  assert.ok(sd[0] < -0.3 && sd[1] < -0.3, 'its moss between the north and the weather side');
  assert.ok(mossOf(sim.world).water > 0.8, 'the world’s own state still kept');
  // a tree added: every shade read again
  const n = sim.world.trees.push(tree(11, 11.5));
  stepMoss(sim, 3600);
  assert.ok(sim.world.trees[n - 1].moss, 'the new tree has its moss');
  assert.equal(mossOf(sim.world).trees, sim.world.trees.length);
});

test('a tree’s moss is saved with the world', () => {
  const sim = { world: { trees: [tree(0, 0), tree(3, 0), tree(40, 40)] }, weather: { ...WET } };
  for (let h = 0; h < 24 * 5; h++) stepMoss(sim, 3600);
  const bytes = snapshotGraph({ world: sim.world });
  // (into a world built afresh: its trees with no moss yet)
  const fresh = { world: { trees: [tree(0, 0), tree(3, 0), tree(40, 40)] } };
  const back = restoreGraph(bytes, fresh).root;
  for (let i = 0; i < 3; i++) assert.deepEqual(back.world.trees[i].moss, sim.world.trees[i].moss);
  assert.deepEqual(back.world.moss.cover, sim.world.moss.cover);
});

test('the bark takes each tree’s own moss: a batch’s per instance, a lone tree’s uniform; none: the world’s', async () => {
  const { treeMossVec } = await import('../src/render/trees.js');
  const { BARK_LOOK_GLSL, BARK_LOOK_HEAD } = await import('../src/render/barkLook.js');
  assert.deepEqual(treeMossVec({}), [0, 0, 0, 0], 'no moss of its own: zeros (the world’s in the shader)');
  const M = { cover: 1.3, water: 0.6, shade: 0.4, side: [0.5, 0], wx: 0, wz: 0 };
  const v = treeMossVec({ moss: M });
  assert.equal(v[0], 1.3);
  assert.equal(v[1], 0.6);
  assert.deepEqual(v.slice(2), mossSide(M));
  assert.match(BARK_LOOK_HEAD, /varying vec4 vTreeMoss;/);
  assert.match(BARK_LOOK_GLSL, /ownMoss \? vTreeMoss\.xy : uBarkMoss/);
  assert.match(BARK_LOOK_GLSL, /ownMoss \? vTreeMoss\.zw : uBarkEnv\.xy/);
  const src = fs.readFileSync('src/render/trees.js', 'utf8');
  assert.match(src, /setAttribute\('aMoss'/);
  assert.match(src, /vTreeMoss = aMoss;/);
  assert.match(src, /vTreeMoss = uTreeMoss;/);
  assert.match(fs.readFileSync('src/render/treeDetail.js', 'utf8'), /setAttribute\('aMoss'/, 'the roots’ pool too');
});

test('a felled tree’s growths go with it while it topples, as far over as the drawn tree', async () => {
  const { fallMatrixK } = await import('../src/render/treeDetail.js');
  assert.equal(fallMatrixK(3, { fallK: 0 }), 0);
  assert.equal(fallMatrixK(3, { fallK: 0.36 }), 0.36);
  assert.equal(fallMatrixK(3, null), 0);
  assert.equal(fallMatrixK(0.2, { fallK: 1 }), 1, 'lying');
  // the renderer's rotation about the cut by angle × k is fallPlace's at k
  const THREE = await import('three');
  const F = { pivot: [1, 0.6, 2], axis: [0, 0, 1], angle: -Math.PI / 2, cutY: 0.6 };
  const p = [1.1, 5, 2.05];
  for (const k of [0, 0.25, 0.6, 1]) {
    const P = new THREE.Vector3(...F.pivot);
    const M = new THREE.Matrix4().makeTranslation(P.x, P.y, P.z).multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(...F.axis), F.angle * k)).multiply(new THREE.Matrix4().makeTranslation(-P.x, -P.y, -P.z));
    const q = new THREE.Vector3(...p).applyMatrix4(M);
    const r = fallPlace(p, F, k);
    assert.ok(Math.hypot(q.x - r[0], q.y - r[1], q.z - r[2]) < 1e-9, `at ${k}`);
  }
  // (no longer skipped while toppling; filled again every frame then)
  const src = fs.readFileSync('src/render/treeDetail.js', 'utf8');
  assert.doesNotMatch(src, /if \(falling\) return false/);
  assert.match(src, /fall\.angle \* k/);
  assert.match(src, /!this\.toppling && time < this\.nextT/);
});
