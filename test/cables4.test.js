/**
 * WP-CABLES4 (FEAT-404 stage 2, FEAT-398's Play limit): a cable's end pinned to a part of an object (a mast, a yard, a
 * door's leaf, a bone of a rig), picked in the 🔌 Cable tool, saved by the part's name, and followed as it moves in
 * Play (sim/pinFollow.js; render/cableFollow.js gives the drawn frames); a whole object's pin follows it in Play too.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import SHAPES from '../src/files/rules/cableShapes.json' with { type: 'json' };
import TOOL_RULES from '../src/files/rules/cableTool.json' with { type: 'json' };
import { normalizeCableNode } from '../src/files/cableData.js';
import { attachNode, cableFollowOf, cablePartOf, resolveCableSources } from '../src/objects/cableSources.js';
import { compileCableLines, cableObjectFromStrands } from '../src/models/cable.js';
import { attachCablePoint } from '../src/editor/cableCommands.js';
import { cableLinks } from '../src/editor/cablePanel.js';
import { makeLine, setPin, stepLines } from '../src/sim/lines.js';
import { addBuiltNets } from '../src/sim/hangingCloth.js';
import { setPartFrames, followPin, followPins, followOwner, moverOf, applyFrame, intoFrame, normalizeFollow } from '../src/sim/pinFollow.js';
import { partFramesFor, pickPart, partOfHit, findPart, rootsOf } from '../src/render/cableFollow.js';
import { TOOLS } from '../src/editor/assistantTools.js';
import { scenePlans } from '../src/editor/assistantSceneTools.js';

const H = 0.25;
const near = (a, b, eps = 1e-3) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= eps);

/** A scene: a ship (object 0) and a post (object 1). */
function scene() {
  return {
    world: { size: [20, 8, 20], h: H },
    objects: [
      { type: 'imported', params: { name: 'Ship', id: 'frigate' }, x: 5.1, z: 5.1, y: 0, rotation: 0 },
      { type: 'imported', params: { name: 'Post', id: 'post' }, x: 12.1, z: 5.1, y: 0, rotation: 0 },
    ],
  };
}

/** A cable from the ship's mast (part 'MainMast') to the post. */
function mastCable(S) {
  const a = attachNode(S, [5.5, 6, 5.5], 0, H, { part: 'MainMast', partLocal: [0, 2, 0] });
  const b = attachNode(S, [12, 1, 5], 1, H);
  return cableObjectFromStrands([{ path: [a, b] }], H, { name: 'Stay' });
}

test('a part of an object is kept by its name and the point in its frame; an old scene loads as it was', () => {
  const S = scene();
  const n = attachNode(S, [5.5, 6, 5.5], 0, H, { part: ' MainMast ', partLocal: [0, 2, 0] });
  assert.equal(n.attach.part, 'MainMast');
  assert.deepEqual(n.attach.partLocal, [0, 2, 0]);
  assert.equal(n.part, undefined, 'the part is the attach\'s, not the node\'s own field');
  assert.equal(n.partLocal, undefined);
  assert.equal(cablePartOf(n), 'MainMast');
  // (no part: the whole object, as before)
  const w = attachNode(S, [12, 1, 5], 1, H);
  assert.equal(w.attach.part, undefined);
  assert.equal(cablePartOf(w), null);
  // (an older scene's number there: a voxel, kept as it was; it means the whole object)
  const old = normalizeCableNode({ type: 'cable', params: {}, x: 1, z: 1, y: 0, cable: { strands: [{ path: [{ point: [0, 0, 0], attach: { object: 0, part: 1234, local: [0, 0, 0] } }, { point: [1, 0, 0] }] }] } });
  assert.equal(old.cable.strands[0].path[0].attach.part, 1234);
  assert.equal(cablePartOf(old.cable.strands[0].path[0]), null);
  // (a point in a part's frame without a part's name is dropped)
  const stray = normalizeCableNode({ type: 'cable', params: {}, x: 1, z: 1, y: 0, cable: { strands: [{ path: [{ point: [0, 0, 0], attach: { object: 0, partLocal: [1, 2, 3] } }, { point: [1, 0, 0] }] }] } });
  assert.equal('partLocal' in stray.cable.strands[0].path[0].attach, false);
  // (saved and read back: the same)
  const C = mastCable(S);
  const again = normalizeCableNode(JSON.parse(JSON.stringify(C)));
  assert.deepEqual(again, C);
  assert.equal(again.cable.strands[0].path[0].attach.part, 'MainMast');
});

test('compiled pins on an object carry what they follow: the object, its name, its part', () => {
  const S = scene();
  const C = mastCable(S);
  S.objects.push(C);
  resolveCableSources(S, H);
  const [L] = compileCableLines(C, C.params, { scene: S, h: H });
  assert.equal(L.pins.length, 2);
  assert.deepEqual(L.pins[0].follow, { object: 0, name: 'Ship', part: 'MainMast', partLocal: [0, 2, 0] });
  assert.deepEqual(L.pins[1].follow, { object: 1, name: 'Post' });
  // (a plain point follows nothing)
  const P = cableObjectFromStrands([[[1, 1, 1], [3, 1, 1]]], H);
  const [L2] = compileCableLines(P, P.params, {});
  assert.ok(L2.pins.every((p) => p.follow === undefined));
  // (a segment between two nodes on the same object follows it)
  const a = attachNode(S, [5.2, 1, 5.2], 0, H), b = attachNode(S, [6.4, 1, 5.2], 0, H);
  a.segment = true;
  const Sg = cableObjectFromStrands([{ path: [a, b] }], H);
  const [L3] = compileCableLines(Sg, Sg.params, { scene: S, h: H });
  const seg = L3.pins.filter((p) => p.kind === 'segment');
  assert.ok(seg.length > 0 && seg.every((p) => p.follow?.object === 0 && p.follow.part === undefined));
  // (the follow spec of a node, and the Links line naming the part)
  assert.deepEqual(cableFollowOf(C.cable.strands[0].path[1], S), { object: 1, name: 'Post' });
  assert.deepEqual(cableLinks(S, C), ['Ship › MainMast', 'Post']);
});

test('the frames: column-major points into and out of a frame (scale and turn)', () => {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(1, 2, 3), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.7), new THREE.Vector3(2, 2, 2)).elements;
  const p = [0.3, -0.4, 1.1];
  const w = applyFrame(m, p);
  const v = new THREE.Vector3(...p).applyMatrix4(new THREE.Matrix4().fromArray(m));
  assert.ok(near(w, [v.x, v.y, v.z], 1e-9));
  assert.ok(near(intoFrame(m, w), p, 1e-9));
  assert.equal(normalizeFollow({}), null);
  assert.deepEqual(normalizeFollow({ object: 2, part: 'Yard' }), { object: 2, name: null, part: 'Yard', partLocal: null });
});

test('a pin follows its object\'s drawn frame in Play, and its part\'s once that is drawn', () => {
  const w = { lines: [] };
  const N = makeLine({ kind: 'cable', points: [[0, 5, 0], [4, 5, 0]], length: 4 });
  const i = setPin(N, 0, [0, 5, 0]);
  followPin(N, i, { object: 3, part: 'Yard', partLocal: [1, 0, 0] });
  let whole = new THREE.Matrix4(), yard = null;
  setPartFrames(w, (owner, part) => {
    if (owner !== 3) return null;
    if (part === 'Yard' && yard) return { m: yard.elements.slice(), part: true };
    return { m: whole.elements.slice(), part: false };
  });
  // (no move yet: the pin stays)
  assert.equal(followPins(w, N), 0);
  // (the object moved 2 m along x: the pin with it, its line woken)
  whole = new THREE.Matrix4().makeTranslation(2, 0, 0);
  N.asleep = true;
  assert.equal(followPins(w, N), 1);
  assert.ok(near(N.pins.get(i).at, [2, 5, 0]));
  assert.equal(N.asleep, false);
  // (its part drawn now, turned: the pin on the picked point of the part)
  yard = new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(2, 6, 0);
  followPins(w, N);
  assert.ok(near(N.pins.get(i).at, applyFrame(yard.elements, [1, 0, 0])));
  // (a pin let go of is left alone)
  N.pins.delete(i);
  assert.equal(followPins(w, N), 0);
  setPartFrames(w, null);
});

test('with nothing drawn a pin follows the simulation\'s moving body of its object (a car), found by name too', () => {
  const R0 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const body = { owner: 1, pose: { p: [10, 0, 10], R: R0.slice() } };
  const w = { lines: [], cars: [{ owner: 1, body }], objectTree: [{ rec: { params: { name: 'Ship' } } }, { rec: { params: { name: 'Jeep' } } }] };
  assert.equal(moverOf(w, 1), body);
  const N = makeLine({ kind: 'cable', points: [[11, 1, 10], [15, 1, 10]], length: 4 });
  const i = setPin(N, 0, [11, 1, 10]);
  const f = followPin(N, i, { object: 'Jeep' });
  assert.equal(followOwner(w, f), 1, 'found by its name in the world\'s objects');
  followPins(w, N);
  assert.ok(near(N.pins.get(i).at, [11, 1, 10]));
  // (driven 5 m and turned a quarter: R = Ry(90°), row-major)
  body.pose = { p: [15, 0, 10], R: [0, 0, 1, 0, 1, 0, -1, 0, 0] };
  followPins(w, N);
  assert.ok(near(N.pins.get(i).at, [15, 1, 9]));
  // (a number whose object is now another one, renamed: found again by the name)
  const g = followPin(N, setPin(N, 4, [15, 1, 10]), { object: 0, name: 'Jeep' });
  assert.equal(followOwner(w, g), 1);
});

test('stepLines moves the following pins before the step (a cable tied to a moving car swings after it)', () => {
  const body = { owner: 0, pose: { p: [0, 0, 0], R: [1, 0, 0, 0, 1, 0, 0, 0, 1] } };
  body.pose0 = body.pose;
  const w = { lines: [], cars: [{ owner: 0, body }], groundLevel: -50 };
  const toWorld = (x, y, z) => [x, y, z];
  addBuiltNets(w, { lines: [{ id: 'c', kind: 'cable', points: [[0, 3, 0], [3, 3, 0]], length: 3, pins: [{ s: 0, at: [0, 3, 0], kind: 'hook', follow: { object: 0 } }, { s: 3, at: [3, 3, 0], kind: 'anchor' }] }] }, toWorld, (d) => d, 5);
  const N = w.lines[0];
  assert.equal(N.follows?.length, 1);
  body.pose = { p: [0, 0, 1], R: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
  stepLines({ world: w }, 1 / 60);
  const P = N.pins.get(N.follows[0].i);
  assert.ok(near(P.at, [0, 3, 1]));
  assert.ok(Math.abs(N.x[2] - 1) < 1e-6, 'the tied point is where the car took it');
  // (the rest unpinned from the car: the far end stays)
  assert.ok(near(N.pins.get(N.n - 1).at, [3, 3, 0]));
});

/** A drawn ship: a props group with her group (owner 0), a mast and a yard (named meshes), a bone rig. */
function drawnShip() {
  const props = new THREE.Group();
  const ship = new THREE.Group();
  ship.userData.prop = { owner: 0 };
  ship.position.set(5, 0, 5);
  const mast = new THREE.Mesh(new THREE.BoxGeometry(0.4, 10, 0.4), new THREE.MeshBasicMaterial());
  mast.name = 'MainMast';
  mast.position.set(0, 5, 0);
  const yard = new THREE.Group();
  yard.name = 'MainYard';
  yard.position.set(0, 4, 0);
  const yardMesh = new THREE.Mesh(new THREE.BoxGeometry(6, 0.3, 0.3), new THREE.MeshBasicMaterial());
  yard.add(yardMesh); // (unnamed: it takes its group's name)
  mast.add(yard);
  ship.add(mast);
  const bone = new THREE.Bone();
  bone.name = 'Hand';
  ship.add(bone);
  props.add(ship);
  const other = new THREE.Group();
  other.userData.prop = { owner: 1 };
  props.add(other);
  props.updateMatrixWorld(true);
  return { props, ship, mast, yard, yardMesh };
}

test('the drawn parts: found by name, the part a ray hits, its frame in the world', () => {
  const { props, ship, mast, yard, yardMesh } = drawnShip();
  assert.deepEqual(rootsOf(props, 0), [ship]);
  assert.equal(findPart(ship, 'MainYard'), yard);
  assert.equal(findPart(ship, 'Hand').isBone, true);
  assert.equal(partOfHit(ship, yardMesh, new THREE.Vector3()), 'MainYard');
  assert.equal(partOfHit(ship, mast, new THREE.Vector3()), 'MainMast');
  // (two parts called alike: neither is a part, the whole object is taken)
  const twin = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  twin.name = 'MainMast';
  ship.add(twin);
  assert.equal(partOfHit(ship, twin, new THREE.Vector3()), null);
  ship.remove(twin);
  const fn = partFramesFor(props, null);
  const F = fn(0, 'MainYard');
  assert.equal(F.part, true);
  assert.ok(near(applyFrame(F.m, [0, 0, 0]), [5, 9, 5]));
  const W = fn(0, 'NoSuchPart');
  assert.equal(W.part, false, 'a part not there: the whole object');
  assert.equal(fn(7, 'MainYard'), null, 'nothing drawn of it');
});

test('the Cable tool\'s pick: the yard under the ray, its point in the yard\'s frame', () => {
  const { props } = drawnShip();
  const ray = new THREE.Raycaster(new THREE.Vector3(7, 9, 0), new THREE.Vector3(0, 0, 1));
  const pk = pickPart(ray, props, null, 0);
  assert.equal(pk.part, 'MainYard');
  assert.ok(near(pk.point, [7, 9, 4.85], 1e-3));
  assert.ok(near(pk.partLocal, [2, 0, -0.15], 1e-3));
  assert.equal(pickPart(ray, props, null, 1), null, 'object 1 is not under the ray');
  assert.ok(TOOL_RULES.defaults.attachPart === true);
});

test('a yard braced round in Play takes the cable\'s end with it (the drawn frames given to the line simulation)', () => {
  const { props, yard } = drawnShip();
  const S = scene();
  const pick = pickPart(new THREE.Raycaster(new THREE.Vector3(7, 9, 0), new THREE.Vector3(0, 0, 1)), props, null, 0);
  const a = attachNode(S, pick.point, 0, H, { part: pick.part, partLocal: pick.partLocal });
  const b = attachNode(S, [12, 1, 5], 1, H);
  const C = cableObjectFromStrands([{ path: [a, b] }], H, { name: 'Brace' });
  S.objects.push(C);
  const lines = compileCableLines(C, C.params, { scene: S, h: H });
  const w = { lines: [], objectTree: S.objects.map((rec) => ({ rec })) };
  // (the cable object's own frame to the world: its origin, as placeObject puts it)
  const ox = (Math.floor(C.x / H) + 0.5) * H, oy = H + C.y, oz = (Math.floor(C.z / H) + 0.5) * H;
  addBuiltNets(w, { lines }, (x, y, z) => [ox + x, oy + y, oz + z], (d) => d, 2);
  setPartFrames(w, partFramesFor(props, null));
  const N = w.lines[0];
  const f = N.follows.find((q) => q.part === 'MainYard');
  const P = N.pins.get(f.i);
  followPins(w, N);
  assert.ok(near(P.at, pick.point, 2e-3), 'on the yard where it was picked');
  // (braced round a quarter: the yard's end swings from x to z)
  yard.rotation.y = Math.PI / 2;
  followPins(w, N);
  const want = new THREE.Vector3(...pick.partLocal).applyMatrix4(yard.matrixWorld);
  assert.ok(near(P.at, [want.x, want.y, want.z], 2e-3));
  // (the post's end: drawn nowhere, no moving body: it stays)
  const g = N.follows.find((q) => q.object === 1);
  assert.ok(near(N.pins.get(g.i).at, [12, 1, 5], 2e-3));
});

test('the assistant attaches a node to a part by name, and the rules hold the numbers', () => {
  const S = scene();
  const C = cableObjectFromStrands([[[6, 2, 6], [12, 1, 5]]], H, { name: 'Line' });
  S.objects.push(C);
  const r = attachCablePoint(C, S, { end: 'start', object: 'Ship', part: 'Rudder', at: [5.4, 0.5, 5.2] }, H);
  assert.equal(r.part, 'Rudder');
  assert.equal(C.cable.strands[0].path[0].attach.part, 'Rudder');
  const tool = TOOLS.find((t) => t.name === 'attachCable');
  assert.ok(tool.input.properties.part, 'attachCable takes a part');
  const plan = scenePlans.attachCable({ name: 'Line', op: 'attach', end: 'end', object: 'Post', part: 'Top' }, { scene: S, h: H });
  assert.match(plan.summary ?? JSON.stringify(plan), /Top/);
  assert.ok(SHAPES.follow.retryEvery > 0 && SHAPES.follow.still > 0 && SHAPES.follow.movers.lists.includes('cars'));
});
