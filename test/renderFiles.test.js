// WP-L (code-to-files): what src/render made in code, geometry by geometry, is library files (made once from the old code,
// git e0001b44:scripts/makeRenderFiles.mjs and its recipes e0001b44:scripts/renderFiles/<source>.mjs), read by the renderers
// (render/fileShapes.js). Here: each file read as shapes, its pieces, pivots and triangles as stored (the old code's, to
// the millimetre: RENDER_FILES), and the renderers drawing them where the code drew them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createHash } from 'node:crypto';
import { readObjectFile } from '../scripts/objectFileEdit.mjs';
import { fileShapes, fileShapesReady, fileShapesSettled } from '../src/render/fileShapes.js';
import { CityProps, CITY_PROP_FILES } from '../src/render/cityProps.js';
import { RouteProps, ROUTE_FILES } from '../src/render/routeProps.js';
import { signalShapes, CityLifeRenderer, BUS_STOP_FILE } from '../src/render/cityLife.js';
import { PilotFigure } from '../src/render/pilotFigure.js';
import { buildHeliMesh } from '../src/render/heliMesh.js';
import { EnemyRenderer } from '../src/render/enemies.js';
import { LooseRenderer, LOOSE_PIECE_FILES } from '../src/render/loose.js';
import { MarkerRenderer, BOLT_FILE } from '../src/render/markers.js';
import { railDrawing } from '../src/render/rail.js';
import { railMat } from '../src/render/railKit.js';
import { oldModule } from '../scripts/creatureFigures/lib.mjs';

/** The render files: id → [triangles, a hash of each piece's triangles (to the millimetre), its pivots]: as the old code made them. */
const RENDER_FILES = {
  'props/signs/bus-stop': [36, '616c85339d17'],
  'props/city/lamp-post': [416, '2d030c4c4445'], // (the hashes of the files the model pipeline quantised (FEAT-330) as readGlbMesh reads them, points on the mm taken onto it: WP-FIX5; within a step of the old, some across a mm's rounding)
  'props/city/litter-bin': [290, 'b7723c2a766d'],
  'props/city/bench': [204, '0ed67faf407a'], // (the same)
  'props/city/bollard': [226, '3686318f1486'],
  'props/city/ac-unit': [216, '7eb331cc397b'],
  'props/city/vent-stack': [136, '379bd620da6e'],
  'props/city/skylight': [64, '73ca19af9d69'],
  'props/city/entrance-canopy': [96, '07c662687972'],
  'creatures/humans/guard': [30616, '4b4c9bf929ea', 'hips torso head shoulders thighL shinL footL thighR shinR footR upperArmL forearmL handL upperArmR forearmR handR rifle'],
  'kit/tools/ship-tools': [892, '175881860cc0', 'sponge-head rammer-head saw-top-handle maul-head swab-head adze-blade mallet-head saw-bottom-handle tar-brush ball cartridge wad powder-horn coil cutlass pistol plane papers writing match'],
  'vehicles/air/heli-weapons': [348, 'ff3663107c06', 'door-gun ammo-box stub-wing rocket-pod missile chin-gun'],
  'props/ossuary-bones': [1222, '084a12ff5f88', 'skull ball-end knuckle-end long-bone broken-end knob-end'],
  'creatures/humans/jet-pilot': [2178, '22a07ac68683', 'pelvis vest head shoulderL elbowL shoulderR elbowR hipL kneeL hipR kneeR seat chute dome'],
  'props/rail/sleeper': [60, '0405075314c5'],
  'props/city/bus-shelter': [200, '0ce060844cdf'],
  'props/city/train-station': [364, 'edbeea2cd1be'],
  'props/signs/sign-post': [44, '806226afbbd7'],
  'props/city/fountain': [412, '1037c530bc57'],
  'props/city/statue': [268, 'd29dd8003257'],
  'props/city/planter': [432, '5037d87fb2cb'],
  'props/city/kiosk': [48, '99a712fc2bb1'],
  'props/city/arch': [36, '127a4e534993'],
  'props/city/billboard': [36, '1460aaf488ef'],
  'props/city/flag': [44, 'd3c8cf8bacf3'],
  'props/city/roundabout-island': [96, 'b1f2b19861ef'],
};

/** A mesh's triangles by piece, each as its corners to the millimetre (sorted): what the old code's check compared. */
const triangles = (m) => {
  const byPiece = new Map();
  for (let t = 0; t < m.reg.length; t++) {
    const P = [];
    for (let c = 0; c < 3; c++) {
      const i = m.idx[t * 3 + c] * 3;
      P.push([m.pos[i], m.pos[i + 1], m.pos[i + 2]].map((v) => Math.round(v * 1000) / 1000).join(','));
    }
    const part = m.regions[m.reg[t]].name.replace(/ \d+$/, '');
    if (!byPiece.has(part)) byPiece.set(part, []);
    byPiece.get(part).push(P.sort().join('|'));
  }
  return [...byPiece].map(([k, v]) => `${k}: ${v.sort().join(' ')}`).sort();
};

test('each render file read as shapes: a geometry a piece, its normals the file’s', async () => {
  for (const id of Object.keys(RENDER_FILES)) {
    const S = fileShapes(id);
    assert.ok(S?.size, `${id}: read`);
    for (const [name, g] of S) {
      assert.ok(g.attributes.position.count > 0 && g.attributes.normal, `${id} ${name}`);
      assert.ok(g.userData.shared, 'shared, never disposed');
    }
  }
  assert.ok(fileShapesSettled());
});

test('the stored render files are as the old code made them (pieces, pivots, triangles)', async () => {
  const bad = [];
  for (const [id, [n, hash, pivots = '']] of Object.entries(RENDER_FILES)) {
    const { entry, mesh } = await readObjectFile(id);
    const T = triangles(mesh);
    if (mesh.reg.length !== n) bad.push(`${id}: ${mesh.reg.length} triangles, not ${n}`);
    if (createHash('sha1').update(T.join('\n')).digest('hex').slice(0, 12) !== hash) bad.push(`${id}: triangles differ`);
    const pieces = new Set(T.map((t) => t.slice(0, t.indexOf(': '))));
    if (entry.pieces.some((p) => !pieces.has(p.name))) bad.push(`${id}: a piece with no triangles`);
    if ((entry.rig?.pivots ?? []).map((q) => q.name).join(' ') !== pivots) bad.push(`${id}: pivots differ`);
  }
  assert.deepEqual(bad, []);
});

test('the city’s street furniture and roof plant drawn from their files', () => {
  const P = new CityProps(new THREE.Group());
  assert.ok(P.filesReady());
  assert.ok(fileShapesReady(Object.values(CITY_PROP_FILES)));
  const lamp = fileShapes(CITY_PROP_FILES.lamp);
  assert.deepEqual([...lamp.keys()], ['Post', 'Lens']);
  lamp.get('Post').computeBoundingBox();
  const b = lamp.get('Post').boundingBox;
  assert.ok(b.max.y > 5.9 && b.max.y < 6.2 && b.min.x < -1.2, 'a 6 m post, its arm out over the road (−x)');
});

test('the routes’ props drawn from files: the city’s lamp post, bench and bin, the city’s signal, their own the rest', async () => {
  await signalShapes();
  const P = new RouteProps(new THREE.Group());
  assert.ok(P.filesReady());
  const net = {
    nodes: [{ id: 'a', x: 0, z: 0, edges: [] }],
    edges: [],
    routes: [],
    lights: [{ x: 0, z: 0 }],
    stations: [{ kind: 'train', node: 'a', x: 0, z: 0 }, { kind: 'bus', node: 'a', x: 9, z: 0 }],
    showcase: ['bench', 'bin', 'fountain', 'statue', 'planter', 'flag', 'kiosk', 'arch', 'billboard', 'streetlight', 'Town hall'].map((type, k) => ({ type, x: k * 5, z: 20 })),
    roundabouts: [{ x: 0, z: 40 }],
    crossings: [{ x: 5, z: 40, trafficLights: true, pedestrian: true }],
  };
  P.geos = P.shapes();
  P.build(null, net);
  const used = new Set();
  P.group.traverse((o) => o.isMesh && used.add(o.geometry));
  const bench = fileShapes(CITY_PROP_FILES.bench), lamp = fileShapes(CITY_PROP_FILES.lamp);
  assert.ok(used.has(bench.get('Slats')) && used.has(bench.get('Ends')), 'the city’s bench');
  assert.ok(used.has(lamp.get('Post')), 'the city’s lamp post');
  for (const id of Object.values(ROUTE_FILES)) assert.ok([...fileShapes(id).values()].some((g) => used.has(g)), id);
  assert.equal(P.trafficLights.length, 1);
  // (let go: the files' shapes are not disposed)
  P.dispose();
  assert.ok(bench.get('Slats').attributes.position.array.length > 0);
});

test('the jet pilot from his file posed as the code posed him (each pose: the same bounds)', async () => {
  const { PilotFigure: Old } = await oldModule('b624eaa5', 'src/render/pilotFigure.js');
  for (const pose of ['seated', 'steerLeft', 'plf', 'float', 'walk']) {
    const A = new PilotFigure(), B = new Old();
    for (const F of [A, B]) {
      F.setPose(pose);
      F.setInflate(pose === 'steerLeft' ? 1 : 0);
      for (let k = 0; k < 30; k++) F.update(0.05);
      F.group.updateMatrixWorld(true);
    }
    // (the risers are lines: left out)
    const box = (F) => {
      F.risers.visible = false;
      const b = new THREE.Box3();
      F.group.traverseVisible((m) => m.isMesh && b.expandByObject(m));
      return b;
    };
    const a = box(A), b = box(B);
    for (const k of ['min', 'max']) assert.ok(a[k].distanceTo(b[k]) < 0.01, `${pose}: ${k} ${a[k].toArray()} vs ${b[k].toArray()}`);
  }
});

test('the armed helicopter’s guns and weapons from their file where the code put them (the same bounds)', async () => {
  const { buildHeliMesh: old } = await oldModule('b624eaa5', 'src/render/heliMesh.js');
  const arms = { rockets: 2, atgm: 2, aam: 2, gun: true };
  const A = buildHeliMesh({ arms }), B = old({ arms });
  const box = (m, list) => {
    m.group.updateMatrixWorld(true);
    const b = new THREE.Box3();
    for (const o of list(m)) o.traverseVisible((x) => x.isMesh && b.expandByObject(x, true)); // (precise: a merged piece's box turned is not its parts')
    return b;
  };
  for (const [what, list] of [['door guns', (m) => [m.guns.L.g, m.guns.R.g]], ['chin gun', (m) => [m.weapons.turret]], ['pods and missiles', (m) => [...m.weapons.pods, ...m.weapons.rails]]]) {
    const a = box(A, list), b = box(B, list);
    for (const k of ['min', 'max']) assert.ok(a[k].distanceTo(b[k]) < 0.005, `${what}: ${k} ${a[k].toArray()} vs ${b[k].toArray()}`);
  }
  A.dispose();
  B.dispose();
});

test('the guard from his file posed as the code posed him (patrol, look, lure, down: the same bounds)', async () => {
  const { EnemyRenderer: Old } = await oldModule('b624eaa5', 'src/render/enemies.js');
  const make = (R) => {
    const r = new R(new THREE.Scene(), { spawn() {} });
    const e = { p: [1, 0, 1], yaw: 0.4, state: 'patrol', moving: true, walkPhase: 0.7 };
    return { r, e, world: { enemies: [e] } };
  };
  const A = make(EnemyRenderer), B = make(Old);
  const box = ({ r }) => {
    const f = r.figures[0];
    f.g.updateMatrixWorld(true);
    const b = new THREE.Box3();
    // (his torch is the library's now: left out)
    f.g.traverseVisible((m) => m.isMesh && !isIn(m, f.torch) && b.expandByObject(m, true));
    return b;
  };
  const isIn = (m, t) => { for (let o = m; o; o = o.parent) if (o === t) return true; return false; };
  const steps = [['patrol', {}], ['look', { state: 'investigate' }], ['lure', { state: 'lure' }], ['down', { dead: true }]];
  for (const [k, set] of steps.entries()) {
    for (const X of [A, B]) Object.assign(X.e, set[1]), X.r.update(X.world, 0.1 * (k + 1));
    const a = box(A), b = box(B);
    for (const q of ['min', 'max']) assert.ok(a[q].distanceTo(b[q]) < 0.01, `${set[0]}: ${q} ${a[q].toArray()} vs ${b[q].toArray()}`);
  }
  assert.ok(A.r.figures[0].torch.children.length, 'his torch the library’s');
});

test('the city’s bus stops from their file where the code put them (post and sign, any way the kerb runs)', () => {
  const R = new CityLifeRenderer(new THREE.Group());
  assert.equal(R.stopPosts.geometry, fileShapes(BUS_STOP_FILE).get('Post'));
  assert.equal(R.stopSigns.geometry, fileShapes(BUS_STOP_FILE).get('Sign'));
  const at = (g, yaw, y = 0) => g.clone().applyMatrix4(new THREE.Matrix4().makeRotationY(yaw).setPosition(0, y, 0));
  const box = (gs) => gs.reduce((b, g) => (g.computeBoundingBox(), b.union(g.boundingBox)), new THREE.Box3());
  for (const yaw of [0, 0.7, 2]) {
    const a = box([at(R.stopPosts.geometry, yaw), at(R.stopSigns.geometry, yaw)]);
    const b = box([new THREE.CylinderGeometry(0.04, 0.04, 2.6, 6).translate(0, 1.3, 0), at(new THREE.BoxGeometry(0.5, 0.5, 0.04), yaw + Math.PI / 2, 2.45)]);
    for (const q of ['min', 'max']) assert.ok(a[q].distanceTo(b[q]) < 0.02, `${yaw}: ${q} ${a[q].toArray()} vs ${b[q].toArray()}`);
  }
});

test('the loose gas cylinder and training dummy are the library’s (no second of each): their pieces, at the thing’s size', () => {
  const R = new LooseRenderer(new THREE.Group());
  const at = (o) => ({ rot: [0, 0, 0], ...o });
  const cyl = at({ kind: 'cylinder', p: [0, 0.32, 0], r: 0.16, half: 0.32 });
  const dummy = at({ kind: 'dummy', p: [3, 0.9, 0], r: 0.3, half: 0.9 });
  R.update({ loose: [cyl, dummy] });
  const box = (o) => new THREE.Box3().setFromObject(R.items.get(o));
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.03, `${a} ≈ ${b}`);
  assert.equal(R.items.get(cyl).children.length, 2, 'its shell and fittings');
  assert.equal(R.items.get(cyl).children[0].geometry, fileShapes(LOOSE_PIECE_FILES.cylinder.id).get('Shell'));
  near(box(cyl).min.y, 0);
  near(box(cyl).max.y, 0.64);
  near(box(cyl).max.x, 0.16);
  assert.equal(R.items.get(dummy).children.length, 3, 'its post, body and arms');
  near(box(dummy).min.y, 0);
  near(box(dummy).max.y, 1.8);
  cyl.burst = true;
  R.update({ loose: [cyl, dummy] });
  assert.equal(R.items.get(cyl).userData.valve.visible, false, 'burst: its fittings gone');
  R.update({ loose: [] });
  assert.ok(fileShapes(LOOSE_PIECE_FILES.cylinder.id).get('Shell').attributes.position.count > 0, 'shared, not disposed');
});

test('a rocket in flight is the helicopter’s missile, a catapult’s bolt the siege engine’s (along their flight)', () => {
  const scene = new THREE.Scene();
  const R = new MarkerRenderer(scene);
  R.update(0, { h: 0.1, projectiles: [{ type: 'rocket', p: [0, 5, 0], v: [0, 0, 30], age: 9 }, { type: 'arrow', bolt: true, p: [4, 2, 0], v: [10, 0, 0] }] });
  assert.equal(R.rockets.count, 1);
  assert.ok(R.bolts.every((b) => b.count === 1), 'shaft, head and tow');
  assert.equal(R.bolts[0].geometry, fileShapes(BOLT_FILE).get('Shaft'));
  const box = (m) => (m.computeBoundingBox(), m.boundingBox);
  const rb = box(R.rockets);
  assert.ok(rb.max.z - rb.min.z > 1.4 && rb.max.x - rb.min.x < 0.4, 'the missile along its flight');
  const bb = box(R.bolts[1]);
  assert.ok(bb.max.x > 4.1 && bb.max.x < 4.5, `the bolt's head at the front: ${bb.max.x}`);
});

test('the railway’s sleepers and clips from their file where the code laid them (the same bounds, every 0.6 m)', async () => {
  const { railDrawing: old } = await oldModule('b624eaa5', 'src/render/rail.js', { append: 'export { trackParts as trackParts_, SLEEPER as SLEEPER_, CLIP as CLIP_, RAIL_H as RAIL_H_ };' });
  const pr = { part: 'line', params: { place: 'railway' } };
  const inst = (d) => {
    const out = {};
    d.group.updateMatrixWorld(true);
    d.group.traverse((m) => {
      const k = ['sleeper', 'galv'].find((q) => m.isInstancedMesh && m.material === railMat(q));
      if (!k) return;
      m.computeBoundingBox();
      out[k] = { box: m.boundingBox.clone(), n: m.count };
    });
    return out;
  };
  const A = inst(railDrawing(pr, {})), B = inst(old(pr, {}));
  assert.ok(Object.keys(B).length >= 2, `the old drawing's sleepers and clips: ${Object.keys(B)}`);
  for (const k of Object.keys(B)) {
    assert.ok(A[k], k);
    for (const q of ['min', 'max']) assert.ok(A[k].box[q].distanceTo(B[k].box[q]) < 0.01, `${k} ${q}`);
  }
});
