// World editor work (request 2026-12-15): scene lights (public/library/models/light.json, render/sceneLights.js),
// objects made of pieces (objects/pieces.js, objects/library.js promotePiece / absorbObject),
// rig animations and their trigger events (rig/rigEvents.js), and the assistant's tools for them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { MODEL_DEFS } from '../src/files/modelFiles.js';
import { MODELS, defaultParams } from '../src/models/index.js';
const light = MODELS.light;
import { SceneLightRenderer } from '../src/render/sceneLights.js';
import { ModelStore } from '../src/objects/modelStore.js';
import { saveDesign, loadDesign, startMesh, promotePiece, absorbObject, splitObject } from '../src/objects/library.js';
import { proposePieces, proposePiecesFromSeen, piecesOf, pieceFaces, paintPiece, explodedMesh, meshOfPiece, hintForName, connectedPieces } from '../src/objects/pieces.js';
import { mergeMeshes, cloneMesh, transformMesh, primitive, meshBounds } from '../src/objects/design.js';
import {
  normalizeRigDef, addRigAnimation, updateRigAnimation, removeRigAnimation,
  addRigEvent, updateRigEvent, removeRigEvent, dueRigEvents, rigDoorExample, rigVehicleExample, rigHorseExample, rigEventPresets, loadRigEvents, saveRigEvents,
} from '../src/rig/rigEvents.js';
import { OBJECT_EXAMPLES } from '../src/objects/examples.js';
import { readObjectFile } from '../scripts/objectFileEdit.mjs';
import { mountRigEventsPanel } from '../src/rig/rigEventsPanel.js';
import { installFakeDom } from './fakeDom.js';
import { TOOLS, TOOL_GROUPS } from '../src/editor/assistantTools.js';
import { AssistantApi } from '../src/editor/assistantApi.js';

test('light model: omni and directional, colour, strength, reach, when; in the registry and the palette', () => {
  assert.ok(light.fromFile && MODEL_DEFS.light, 'the light: its model file (WP-MODELFILES4B)');
  assert.equal(light.label, 'Light');
  const p0 = defaultParams('light');
  assert.equal(p0.kind, 'omni');
  assert.ok(p0.colour && p0.intensity > 0 && p0.range > 0);
  const b0 = light.build({ ...p0, colour: '#ff8800', intensity: 30, range: 25 });
  assert.equal(b0.prims.length, 0);
  assert.equal(b0.light.kind, 'omni');
  assert.equal(b0.light.colour, '#ff8800');
  assert.equal(b0.light.intensity, 30);
  assert.equal(b0.light.range, 25);
  assert.deepEqual(b0.light.p, [0, p0.height, 0]);
  const b1 = light.build({ ...p0, kind: 'directional', pan: 90, tilt: 0 });
  assert.equal(b1.light.kind, 'directional');
  assert.ok(Math.abs(b1.light.dir[0] - 1) < 1e-6, 'pan 90 points along +x');
  assert.ok(Math.abs(b1.light.dir[1]) < 1e-6);
  const down = light.build({ ...p0, kind: 'directional', pan: 0, tilt: 90 });
  assert.ok(Math.abs(down.light.dir[1] + 1) < 1e-6, 'tilt 90 points down');
});

test('scene lights renderer: omni and directional lights from the world, on by when, colour and strength', () => {
  const parent = new THREE.Scene();
  const R = new SceneLightRenderer(parent);
  R.setWorld({
    lights: [
      { kind: 'omni', colour: '#ff0000', intensity: 5, range: 12, when: 'always', p: [1, 2, 3], dir: [0, -1, 0] },
      { kind: 'directional', colour: '#00ff00', intensity: 9, range: 30, cone: 0.4, when: 'night', p: [0, 4, 0], dir: [0, -1, 0] },
      { kind: 'omni', colour: '#0000ff', intensity: 4, range: 8, when: 'off', p: [0, 1, 0], dir: [0, -1, 0] },
    ],
  });
  assert.equal(R.items.length, 3);
  assert.equal(R.items[0].dir, false);
  assert.equal(R.items[1].dir, true);
  R.update(0, false);
  assert.equal(R.items[0].l.intensity, 5);
  assert.equal(R.items[0].l.color.getHexString(), 'ff0000');
  assert.equal(R.items[1].l.intensity, 0, 'night only: off in the day');
  assert.equal(R.items[2].l.intensity, 0, 'off');
  R.update(0, true);
  assert.equal(R.items[1].l.intensity, 9, 'on at night');
  R.dispose();
});

test('pieces: name hints give tags, material and physics defaults (cloth, beard, eyes, knife…), proposePieces splits by region', async () => {
  assert.deepEqual(hintForName('Cloth tunic')?.tags, ['garment']);
  assert.equal(hintForName('Beard')?.phys.role, 'hair');
  assert.equal(hintForName('Eyes')?.material, 'glass');
  assert.deepEqual(hintForName('Knife')?.tags, ['gear']);
  assert.equal(hintForName('Knife')?.material, 'steel');

  const S = new ModelStore();
  const m = startMesh('box');
  m.regions = [
    { name: 'Tunic', color: '#884422', material: 'cotton' },
    { name: 'Beard', color: '#553311', material: 'cotton' },
    { name: 'Eyes', color: '#223344', material: 'glass' },
    { name: 'Knife', color: '#999999', material: 'steel' },
  ];
  m.reg = new Uint8Array(m.idx.length / 3);
  for (let t = 0; t < m.reg.length; t++) m.reg[t] = t % 4;
  const E = await saveDesign(S, m, { name: 'Adventurer' });
  assert.ok(E.pieces?.length === 4, 'saved with one piece per region');
  const r = proposePieces(E, m);
  assert.equal(r.pieces.length, 4);
  const by = Object.fromEntries(r.pieces.map((p) => [p.name, p]));
  assert.equal(by.Tunic.material, 'fabric');
  assert.ok(by.Tunic.tags.includes('garment'));
  assert.equal(by.Beard.phys.role, 'hair');
  assert.equal(by.Eyes.material, 'glass');
  assert.ok(by.Knife.tags.includes('gear'));
  assert.ok(r.tags.includes('garment') && r.tags.includes('gear'));
  for (const p of r.pieces) assert.ok(pieceFaces(m, p).size > 0);
});

test('pieces of a merged mesh split by connected parts (e.g. a dog) and each has faces of its own', () => {
  const S = (x, y, z, tx, ty, tz) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, tx, ty, tz, 1];
  const a = transformMesh(primitive('box', { size: 1, detail: 0.3 }), S(0.5, 0.4, 0.8, -0.5, 0.2, 0));
  const b = transformMesh(primitive('box', { size: 1, detail: 0.3 }), S(0.3, 0.3, 0.3, 0.4, 0.4, 0));
  a.regions = [{ name: 'Body', color: '#8a6842', material: 'wood' }];
  b.regions = a.regions;
  const mesh = mergeMeshes(a, b);
  mesh.reg = new Uint8Array(mesh.idx.length / 3);
  const com = connectedPieces(mesh, 4);
  assert.equal(com.length, 2, 'two separate connected parts');
  const r = proposePieces({ name: 'Dog', tags: [] }, mesh);
  assert.equal(r.pieces.length, 2);
  assert.ok(r.pieces.every((p) => p.faces?.length));
  const one = meshOfPiece(mesh, r.pieces[0]);
  assert.equal(one.idx.length % 3, 0);
  assert.ok(meshBounds(one).size[0] > 0);
  // (a physics/tag hint from the object's name: a dog is a creature part)
  assert.ok(r.tags.includes('creature part'));
});

test('pieces from seen: what the model saw in the picture names each part, its material, physics and tags', async () => {
  const S = new ModelStore();
  const m = startMesh('box');
  m.regions = [
    { name: 'Object 1', color: '#884422', material: 'wood' },
    { name: 'Object 2', color: '#553311', material: 'wood' },
    { name: 'Object 3', color: '#223344', material: 'plastic' },
    { name: 'Object 4', color: '#999999', material: 'wood' },
  ];
  m.reg = new Uint8Array(m.idx.length / 3);
  for (let t = 0; t < m.reg.length; t++) m.reg[t] = t % 4;
  const E = await saveDesign(S, m, { name: 'Adventurer' });
  const r = proposePiecesFromSeen(E, m, [
    { region: 0, name: 'Tunic', material: 'fabric' },
    { region: 1, name: 'Beard' },
    { region: 2, name: 'Eyes', material: 'glass', phys: { role: 'glass', hit: 'weak' } },
    { region: 3, name: 'Knife', material: 'unobtanium' },
  ]);
  const by = Object.fromEntries(r.pieces.map((p) => [p.name, p]));
  assert.equal(by.Tunic.material, 'fabric');
  assert.ok(by.Tunic.tags.includes('garment'));
  assert.equal(by.Beard.phys.role, 'hair');
  assert.equal(by.Beard.phys.wind, 'flutter');
  assert.equal(by.Eyes.material, 'glass');
  assert.equal(by.Eyes.phys.role, 'glass');
  assert.equal(by.Knife.material, 'steel', 'an unknown material falls back to the name hint (steel), not wood');
  assert.ok(by.Knife.tags.includes('gear'));
  assert.ok(r.tags.includes('garment') && r.tags.includes('gear'));
  for (const p of r.pieces) assert.ok(pieceFaces(m, p).size > 0);
  // (unseen parts keep their region names: seen[1] omitted)
  const r2 = proposePiecesFromSeen(E, m, [{ region: 0, name: 'Tunic' }]);
  assert.ok(r2.pieces.some((p) => p.name === 'Tunic'));
  assert.equal(r2.pieces.length, 4);
});

test('pieces from seen on a merged mesh: labels name its connected parts', () => {
  const S = (x, y, z, tx, ty, tz) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, tx, ty, tz, 1];
  const a = transformMesh(primitive('box', { size: 1, detail: 0.3 }), S(0.5, 0.4, 0.8, -0.5, 0.2, 0));
  const b = transformMesh(primitive('box', { size: 1, detail: 0.3 }), S(0.3, 0.3, 0.3, 0.4, 0.4, 0));
  a.regions = [{ name: 'Body', color: '#8a6842', material: 'wood' }];
  b.regions = a.regions;
  const mesh = mergeMeshes(a, b);
  mesh.reg = new Uint8Array(mesh.idx.length / 3);
  const r = proposePiecesFromSeen({ name: 'Dog', tags: [] }, mesh, [
    { part: 0, name: 'Body', material: 'skin', phys: { role: 'body', hit: 'normal' } },
    { part: 1, name: 'Ear', phys: { role: 'hair', wind: 'flutter' } },
  ]);
  assert.equal(r.pieces.length, 2);
  assert.ok(r.pieces.every((p) => p.faces?.length));
  const by = Object.fromEntries(r.pieces.map((p) => [p.name, p]));
  assert.equal(by.Body.material, 'skin');
  assert.equal(by.Ear.phys.role, 'hair');
});

test('pieces: paint faces to another piece (a triangle can be in more than one piece), explode moves pieces apart', async () => {
  const S = new ModelStore();
  const m = startMesh('box');
  m.regions = [{ name: 'A', color: '#ff0000', material: 'wood' }, { name: 'B', color: '#0000ff', material: 'steel' }];
  m.reg = new Uint8Array(m.idx.length / 3);
  for (let t = 0; t < m.reg.length; t++) m.reg[t] = t % 2;
  const E = await saveDesign(S, m, { name: 'Two' });
  const pieces = piecesOf(E, m);
  assert.equal(pieces.length, 2);
  const nt = m.idx.length / 3;
  const nA = pieceFaces(m, pieces[0]).size;
  paintPiece(pieces, 0, m, [0, 1, 2]);
  assert.ok(pieceFaces(m, pieces[0]).has(1));
  paintPiece(pieces, 1, m, [0]);
  assert.ok(pieceFaces(m, pieces[0]).has(0) && pieceFaces(m, pieces[1]).has(0), 'triangle 0 belongs to both pieces: multiple owners');
  assert.equal(nA + 1, pieceFaces(m, pieces[0]).size, 'piece A got face 1 (0 and 2 it already had)');
  paintPiece(pieces, 0, m, [0, 1, 2], { remove: true });
  assert.equal(pieceFaces(m, pieces[0]).has(1), false);
  assert.equal(pieceFaces(m, pieces[0]).size, nA);
  assert.ok(pieceFaces(m, pieces[1]).has(0), 'still B’s: removing from A did not remove it from B');
  const ex = explodedMesh(m, pieces, 1);
  assert.equal(ex.idx.length / 3, nt, 'same triangles');
  assert.notDeepEqual([...ex.pos.slice(0, 9)], [...m.pos.slice(0, 9)], 'moved');
  assert.deepEqual([...m.pos.slice(0, 9)], [...startMesh('box').pos.slice(0, 9)], 'the mesh itself unchanged');
});

test('pieces in the library: convert a piece to a library object; pull a library object in as a piece', async () => {
  const S = new ModelStore();
  const m = startMesh('box');
  m.regions = [
    { name: 'Leaf', color: '#8a5a34', material: 'wood', phys: { role: 'door' } },
    { name: 'Handle', color: '#c9a24a', material: 'brass', phys: { role: 'handle' } },
  ];
  m.reg = new Uint8Array(m.idx.length / 3);
  for (let t = 0; t < m.reg.length; t++) m.reg[t] = t % 2 ? 1 : 0;
  const door = await saveDesign(S, m, { name: 'Door', tags: ['gear'] });
  const child = await saveDesign(S, startMesh('sphere'), { name: 'Knob' });

  // piece → object
  const pr = await promotePiece(S, door.id, 'Handle', { name: 'Door handle' });
  assert.equal(pr.child.name, 'Door handle');
  assert.equal(pr.child.parentId, door.id);
  assert.equal(pr.child.design.from, 'piece');
  assert.equal(pr.child.parts[0].material, 'steel');
  assert.equal(pr.child.parts[0].phys.role, 'handle');
  assert.ok(pr.child.tags.includes('gear'));
  assert.ok((await S.get(pr.child.id)), 'in the library');
  const parentAfter = await S.get(door.id);
  assert.equal(piecesOf(parentAfter, m).length, 1, 'left the parent’s pieces');
  assert.ok(parentAfter.children.includes(pr.child.id));

  // object → piece
  const regionsBefore = (await loadDesign(S, door.id)).mesh.regions.length;
  const ar = await absorbObject(S, door.id, child.id, { name: 'Knob' });
  assert.equal(ar.piece.name, 'Knob');
  const parent = await S.get(door.id);
  const D = await loadDesign(S, door.id);
  assert.equal(D.mesh.regions.length, regionsBefore + 1, 'its regions join the object');
  assert.ok(piecesOf(parent, D.mesh).some((p) => p.name === 'Knob'), 'a piece of it');
  assert.equal(await S.get(child.id), null, 'it left the library');
});

test('rig events: animation CRUD, event CRUD, triggers (press, enterArea, signal, start), and the door example file', () => {
  let D = normalizeRigDef({});
  D = addRigAnimation(D, { name: 'Door swing open', target: 'Leaf', clip: 'doorOpen', length: 1.2 });
  assert.equal(D.animations.length, 1);
  const anim = D.animations[0];
  D = addRigAnimation(D, { name: 'Handle turn', target: 'Handle', clip: 'handleTurn', length: 0.4 });
  D = updateRigAnimation(D, anim.id, { name: 'Door opens', length: 1.5, loop: true });
  assert.equal(D.animations.find((a) => a.id === anim.id).name, 'Door opens');
  assert.equal(D.animations.find((a) => a.id === anim.id).length, 1.5);
  assert.equal(D.animations.find((a) => a.id === anim.id).loop, true);

  D = addRigEvent(D, { name: 'Press E', trigger: 'press', when: { key: 'e' }, action: { animation: anim.id, object: 'door' } });
  D = addRigEvent(D, { name: 'Enter', trigger: 'enterArea', when: { area: { center: [0, 1, 1], size: [2, 2, 2] } }, action: { animation: 'Handle turn' } });
  D = addRigEvent(D, { name: 'Go', trigger: 'signal', when: { signal: 'open' }, action: { animation: anim.id } });
  D = addRigEvent(D, { name: 'Start', trigger: 'start', action: { animation: anim.id } });
  assert.equal(D.events.length, 4);
  assert.throws(() => addRigEvent(D, { name: 'Bad', trigger: 'press', action: { animation: 'nope' } }), /No animation/);
  D = updateRigEvent(D, 'Press E', { action: { also: ['anim-handle'] } });
  assert.deepEqual(D.events.find((e) => e.name === 'Press E').action.also, ['anim-handle']);

  const fired = new Set();
  const press = dueRigEvents(D, { keys: ['e'] });
  assert.equal(press.length, 1);
  assert.equal(press[0].animation.name, 'Door opens');
  assert.equal(dueRigEvents(D, { keys: ['e'] }, new Set([press[0].event.id])).length, 0, 'already fired');
  assert.equal(dueRigEvents(D, { inArea: (area) => Array.isArray(area.center) && area.center[2] === 1 }).length, 1, 'entered the doorway');
  assert.equal(dueRigEvents(D, { signals: ['open'] })[0].animation.id, anim.id);
  assert.equal(dueRigEvents(D, { started: true }).length, 1);

  // remove: its events lose the animation they played
  let D2 = removeRigAnimation(D, 'Handle turn');
  assert.equal(D2.animations.length, 1);
  assert.equal(D2.events.find((e) => e.name === 'Enter').action.animation, '');
  D2 = removeRigEvent(D2, 'Go');
  assert.equal(D2.events.length, 3);

  // the door example: leaf + handle animations, press and enter events, agent openDoor
  const ex = rigDoorExample();
  assert.equal(ex.object, 'buildings/parts/door');
  assert.ok(ex.animations.some((a) => a.clip === 'openDoor' && a.target === 'agent'));
  assert.ok(ex.animations.some((a) => a.target === 'Leaf') && ex.animations.some((a) => a.target === 'Handle'));
  assert.ok(ex.events.some((e) => e.trigger === 'press' && e.when.key === 'E'));
  assert.ok(ex.events.some((e) => e.trigger === 'enterArea' && e.when.area.size[0] === 2));
  const file = JSON.parse(readFileSync(new URL('../public/examples/rigs/door.rig.json', import.meta.url), 'utf8'));
  assert.equal(file.kind, 'fireSim.rigEvents');
  assert.deepEqual(normalizeRigDef(file.rigs.door), ex);
});

test('example objects: the door, the rifle (gear) and the tunic (garment) save with their pieces and tags', async () => {
  const S = new ModelStore();
  const save = async (id, tags) => {
    const X = OBJECT_EXAMPLES.find((e) => e.id === id);
    // (the door's and the kit's files are their source, FEAT-200, PLAN3 HN)
    const { mesh: m, entry: E } = X?.mesh ? { mesh: X.mesh(), entry: await saveDesign(S, X.mesh(), { name: X.name, tags: X.tags }) } : await readObjectFile(id);
    assert.ok(tags.every((t) => E.tags.includes(t)), `${id}: tags ${E.tags}`);
    assert.ok(E.pieces?.length >= 2, `${id}: pieces ${E.pieces?.length}`);
    return { E, m };
  };
  const door = await save('buildings/parts/door', ['door', 'gear']);
  assert.deepEqual(door.E.pieces.map((p) => p.name).sort(), ['Handle', 'Leaf']);
  assert.equal(door.E.pieces.find((p) => p.name === 'Handle').phys.role, 'handle');
  const rifle = await save('kit/weapons/rifle', ['gear']);
  assert.deepEqual(rifle.E.pieces.map((p) => p.name).sort(), ['Barrel', 'Magazine', 'Stock']);
  const tunic = await save('kit/garments/tunic', ['garment']);
  assert.equal(tunic.E.pieces.find((p) => p.name === 'Belt').name, 'Belt');
  assert.ok(tunic.E.pieces.some((p) => p.tags.includes('garment')) || tunic.E.tags.includes('garment'));
});

test('rig events: vehicle and horse presets match their files; F / signals trigger their animations; car object builds with pieces', async () => {
  const presets = rigEventPresets();
  assert.deepEqual(Object.keys(presets), ['door', 'vehicle', 'horse', 'healthCrate', 'powerUp', 'ninja', 'blowpipe']);
  for (const [id, fn] of [['vehicle', rigVehicleExample], ['horse', rigHorseExample], ['ninja', () => presets.ninja]]) {
    const file = JSON.parse(readFileSync(new URL(`../public/examples/rigs/${id}.rig.json`, import.meta.url), 'utf8'));
    assert.deepEqual(normalizeRigDef(file.rigs[id]), fn(), id);
  }
  const V = rigVehicleExample();
  assert.equal(V.object, 'vehicles/road/car');
  const enter = dueRigEvents(V, { keys: ['F'] });
  assert.equal(enter.length, 1);
  assert.equal(enter[0].animation.clip, 'enterCar');
  assert.deepEqual(enter[0].event.action.also, ['anim-car-door-open']);
  assert.equal(dueRigEvents(V, { signals: ['drive'] })[0].animation.clip, 'driveCar');
  assert.equal(dueRigEvents(V, { signals: ['leave'] })[0].animation.clip, 'leaveCar');
  assert.equal(dueRigEvents(V, { keys: ['T'] })[0].event.id, 'event-car-trunk');
  const H = rigHorseExample();
  assert.equal(H.object, 'creatures/animals/horse');
  assert.equal(dueRigEvents(H, { keys: ['F'] })[0].animation.clip, 'mountHorse');
  assert.equal(dueRigEvents(H, { signals: ['ride'] })[0].animation.clip, 'rideHorse');
  assert.equal(dueRigEvents(H, { signals: ['dismount'] })[0].animation.clip, 'dismountHorse');

  // the car is an object of pieces (its file, FEAT-200: no code builds it)
  const { entry: E } = await readObjectFile('vehicles/road/car');
  assert.ok(OBJECT_EXAMPLES.some((r) => r.id === 'vehicles/road/car'), 'vehicles/road/car is a file');
  // (each wheel's pivot turns its rim and its tyre, pieces of the file)
  for (const P of E.rig.pivots) for (const n of P.parts) assert.ok(E.pieces.some((p) => p.name === n), `${P.name}: ${n}`);
  assert.ok(E.tags.includes('gear'));
  assert.deepEqual(E.pieces.map((p) => p.name).sort(), ['Body', 'Doors', 'Glass', 'Suspension FL', 'Suspension FR', 'Suspension RL', 'Suspension RR', 'Trunk', 'Trunk Box', 'Tyre FL', 'Tyre FR', 'Tyre RL', 'Tyre RR', 'Wheel FL', 'Wheel FR', 'Wheel RL', 'Wheel RR']);
  assert.equal(E.pieces.find((p) => p.name === 'Doors').phys.role, 'door');
  assert.equal(E.pieces.find((p) => p.name === 'Wheel FL').phys.role, 'wheel');
  assert.equal(E.pieces.find((p) => p.name === 'Tyre FL').phys.body, 'soft');
  assert.equal(E.pieces.find((p) => p.name === 'Tyre FL').phys.breakForce, 110);
  assert.equal(E.pieces.find((p) => p.name === 'Suspension FL').phys.body, 'spring');
});

test('rig events panel: open an example, add / change / test / remove animations and events, saved to storage', () => {
  installFakeDom();
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const host = document.createElement('div');
  document.body.append(host);
  const P = mountRigEventsPanel({ host, storage });
  assert.ok(P.button, 'a button in the host');
  assert.equal(P.panel.hidden, true);
  P.toggle();
  assert.equal(P.panel.hidden, false);
  P.openPreset('door');
  assert.equal(P.id, 'door');
  assert.equal(loadRigEvents(storage).door.animations.length, 4);

  const a = P.addAnimation({ name: 'Knock', target: 'Leaf', clip: 'knock', length: 0.5 });
  assert.ok(a && a.id, JSON.stringify(P.status));
  assert.equal(loadRigEvents(storage).door.animations.length, 5);
  P.updateAnimation('Knock', { name: 'Knock twice', length: 0.8, loop: true });
  const back = loadRigEvents(storage).door;
  assert.equal(back.animations.find((x) => x.id === a.id).name, 'Knock twice');
  assert.equal(back.animations.find((x) => x.id === a.id).length, 0.8);

  const ev = P.addEvent({ name: 'Knock at the door (K)', trigger: 'press', when: { key: 'K' }, action: { animation: 'Knock twice' } });
  assert.ok(ev && ev.id, JSON.stringify(P.status));
  assert.equal(loadRigEvents(storage).door.events.length, 3);
  const status = P.testEvent(ev.id);
  assert.match(status, /plays Knock twice/);
  P.updateEvent(ev.id, { trigger: 'signal', when: { signal: 'knock' } });
  assert.equal(loadRigEvents(storage).door.events.find((x) => x.id === ev.id).when.signal, 'knock');
  const status2 = P.testEvent(ev.id);
  assert.match(status2, /plays Knock twice/);
  P.removeEvent(ev.id);
  assert.equal(loadRigEvents(storage).door.events.length, 2);
  P.removeAnimation(a.id);
  assert.equal(loadRigEvents(storage).door.animations.length, 4);
  // bad input is reported, nothing breaks
  const bad = P.addAnimation({ name: 'Handle turn' });
  assert.equal(bad, undefined);
  assert.match(P.status, /already there/);
  // vehicle preset from the panel
  P.openPreset('vehicle');
  assert.equal(loadRigEvents(storage).vehicle.events.length, 6); // (enter, drive, leave; the trunk, put in, take out)
});

test('rig events library: kept per rig item in storage', () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.deepEqual(loadRigEvents(storage), {});
  saveRigEvents({ door: rigDoorExample() }, storage);
  const back = loadRigEvents(storage);
  assert.equal(back.door.animations.length, 4);
  assert.equal(back.door.events.length, 2);
});

test('assistant tools: addLight, piece tools, rig event and clip CRUD are in the table and their groups', () => {
  for (const n of ['addLight', 'proposePieceSplit', 'setObjectPieces', 'promotePiece', 'absorbObject', 'getRigEvents', 'editRigEvents', 'updateClip', 'deleteClip']) {
    assert.ok(TOOLS.some((t) => t.name === n), n);
  }
  assert.ok(TOOL_GROUPS.lights.tools.includes('addLight'), 'HJ: the lights a group of their own (scene is loaded by default)');
  for (const n of ['proposePieceSplit', 'setObjectPieces', 'promotePiece', 'absorbObject']) assert.ok(TOOL_GROUPS.objectParts.tools.includes(n), n);
  for (const n of ['getRigEvents', 'editRigEvents', 'updateClip', 'deleteClip']) assert.ok(TOOL_GROUPS.animation.tools.includes(n), n);
});

function fakeEditor() {
  const undo = [];
  const ctx = {
    scene: { name: 'Test', world: { size: [60, 14, 60], h: 0.5 }, objects: [] },
    state: {},
    weather: () => ({}),
  };
  return {
    ctx,
    sel: -1,
    undo,
    snapshot() {
      this._snap = JSON.parse(JSON.stringify(ctx.scene));
      undo.push({ label: 'snapshot' });
    },
    rebuild() {},
    selectNode(n) { this.sel = ctx.scene.objects.indexOf(n); },
    pushUndo(e) { undo.push(e); },
    files: { changed() {} },
  };
}

test('assistant addLight: previewed, then applied as a light in the scene with its colour and kind', async () => {
  const ed = fakeEditor();
  const api = new AssistantApi(ed);
  const p = await api.call('addLight', { x: 2, z: 3, kind: 'directional', colour: '#ffaa33', intensity: 20, range: 30, pan: 45, tilt: 20 });
  assert.ok(p.preview, JSON.stringify(p));
  assert.equal(ed.ctx.scene.objects.length, 0, 'a preview changes nothing');
  const a = await api.call('applyPreview', { previewId: p.previewId });
  assert.ok(a.applied, JSON.stringify(a));
  assert.equal(ed.ctx.scene.objects.length, 1);
  const o = ed.ctx.scene.objects[0];
  assert.equal(o.type, 'light');
  assert.equal(o.params.kind, 'directional');
  assert.equal(o.params.colour, '#ffaa33');
  assert.equal(o.params.intensity, 20);
  assert.equal(o.x, 2);
  const bad = await api.call('addLight', { x: 0, z: 0, colour: 'red' });
  assert.ok(bad.error || /#rrggbb/.test(bad.summary ?? ''), 'a colour is #rrggbb');
});

test('assistant editRigEvents: preview, apply, undo; clip update and delete', async () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const ed = fakeEditor();
  // (a clip library with one clip of our own)
  const clipLib = { clips: { c_test: { id: 'c_test', name: 'Wave', label: 'Wave', group: 'Signals and radio', base: '_rest', length: 1, loop: false, bones: {}, root: [], ik: {}, events: [], needs: { hands: 'any', kinds: ['human'] }, skill: null } }, disciplines: {}, overrides: {} };
  let savedClips = null;
  const clipStore = { getItem: (k) => (k === 'fireSim.customAnims' ? (savedClips ?? JSON.stringify(clipLib)) : storage.getItem(k)), setItem: (k, v) => (k === 'fireSim.customAnims' ? (savedClips = v) : storage.setItem(k, v)) };
  const api = new AssistantApi(ed, { storage: clipStore });
  const p = await api.call('editRigEvents', { rig: 'door', op: 'addAnimation', animation: { name: 'Knock', target: 'Leaf', clip: 'knock', length: 0.5 } });
  assert.ok(p.preview, JSON.stringify(p));
  await api.call('applyPreview', { previewId: p.previewId });
  const all = loadRigEvents(clipStore);
  assert.equal(all.door.animations.find((a) => a.name === 'Knock').clip, 'knock');
  const ev = await api.call('editRigEvents', { rig: 'door', op: 'addEvent', event: { name: 'Knock at the door', trigger: 'press', when: { key: 'K' }, action: { animation: 'Knock' } }, apply: true });
  assert.ok(ev.applied, JSON.stringify(ev));
  assert.ok(loadRigEvents(clipStore).door.events.some((e) => e.when.key === 'K'));
  const got = await api.call('getRigEvents', { rig: 'door' });
  assert.equal(got.events.length, 1);
  // clips: update then delete
  const up = await api.call('updateClip', { clip: 'Wave', name: 'Big wave', length: 2 });
  assert.ok(up.preview, JSON.stringify(up));
  await api.call('applyPreview', { previewId: up.previewId });
  assert.ok(savedClips && JSON.parse(savedClips).clips.c_test.name === 'Big wave');
  const del = await api.call('deleteClip', { clip: 'Big wave' });
  assert.ok(del.preview, JSON.stringify(del));
  await api.call('applyPreview', { previewId: del.previewId });
  assert.equal(Object.keys(JSON.parse(savedClips).clips).length, 0);
});
