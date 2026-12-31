import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cableObject, cableObjectFromStrands, compileCableLines, cableKind, CABLE_KINDS, CABLE_PROFILES, CABLE_MATERIALS, pathLength, normalizeCableNode, normalizeCableHook, normalizeCablePath, strandParams } from '../src/models/cable.js';
import { pointNode, attachNode, curveNode, edgesNodes, surfaceNode, pickerHook, cableNodeKind, curvePointsOf, edgesOf, nearestEdge, sceneCurves, resolveCableNode, resolveCableSources, objectToWorld, worldToObject } from '../src/objects/cableSources.js';
import { editCablesNodes } from '../src/editor/cableCommands.js';
import { MODELS, defaultParams } from '../src/models/index.js';
import { buildScene } from '../src/models/voxelizer.js';
import { scenePlans } from '../src/editor/assistantSceneTools.js';
import { TOOLS, TOOL_NAMES, TOOL_GROUPS, checkArgs } from '../src/editor/assistantTools.js';
import { toSceneFile, sceneFileText, readSceneFile } from '../src/files/sceneFile.js';
import { LINE_KINDS } from '../src/sim/lines.js';
import { RopeRenderer } from '../src/render/ropes.js';
import { cableWorldPoints, cableLocalToWorld, parseBlenderCables } from '../src/editor/cableCommands.js';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { inlineFile } from '../scripts/mcpFiles.mjs';

const worldPointsOf = cableWorldPoints;

// FEAT-394: a generic cable scene object (models/cable.js) laid through clicked points,
// placed by the assistant's addCable; the editor's 🔌 Cable tool uses cableObject too.

const PTS = [
  [2.13, 3.0, 1.37],
  [5.62, 2.24, 1.37],
  [8.09, 3.41, 2.18],
];

test('cableObject keeps the clicked world points in the object frame (the same voxel-snapped origin placeObject uses)', () => {
  const h = 0.25;
  const o = cableObject(PTS, h, { kind: 'wire', slack: 0.6, diameter: 0.02, colour: '#112233', name: 'Hoist' });
  assert.equal(o.type, 'cable');
  assert.equal(o.params.kind, 'wire');
  assert.equal(o.params.slack, 0.6);
  assert.equal(o.params.diameter, 0.02);
  assert.equal(o.params.name, 'Hoist');
  const path = o.cable.strands[0].path;
  assert.equal(path.length, PTS.length);
  // the origin placeObject gives it (voxelizer.js placeObject)
  const ox = (Math.floor(o.x / h) + 0.5) * h;
  const oz = (Math.floor(o.z / h) + 0.5) * h;
  const oy = h + o.y;
  for (let i = 0; i < PTS.length; i++) {
    const q = [ox + path[i].point[0], oy + path[i].point[1], oz + path[i].point[2]];
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(q[k] - PTS[i][k]) < 2e-4, `point ${i}[${k}]: ${q[k]} against ${PTS[i][k]}`);
  }
  assert.throws(() => cableObject([[0, 1, 0]], h), /at least two points/);
});

test('cableKind: a diameter scales the weight, strength and stiffness; the colour can change', () => {
  const K = LINE_KINDS.cable;
  const k0 = cableKind({ kind: 'cable', diameter: 0 });
  assert.equal(k0.d, K.d);
  assert.equal(k0.kgm, K.kgm);
  const k2 = cableKind({ kind: 'cable', diameter: K.d * 2, colour: '#ff0000' });
  assert.ok(Math.abs(k2.d - K.d * 2) < 1e-12);
  assert.ok(Math.abs(k2.kgm - K.kgm * 4) < 1e-9);
  assert.ok(Math.abs(k2.breakN - K.breakN * 4) < 1e-6);
  assert.ok(Math.abs(k2.EA - K.EA * 4) < 1e-6);
  assert.equal(k2.color, '#ff0000');
  assert.ok(CABLE_KINDS.includes('cable') && CABLE_KINDS.includes('chain') && !CABLE_KINDS.some((k) => k.startsWith('hemp_')));
});

test('the model is registered, builds no voxels, and the built scene has a pinned line through the clicked points', () => {
  assert.ok(MODELS.cable);
  assert.equal(MODELS.cable.inert, true);
  assert.equal(defaultParams('cable').kind, 'cable');
  const h = 0.25;
  const o = cableObject(PTS, h, { slack: 0.5, colour: '#ff8800' });
  const built = MODELS.cable.build(o.params, { h, obj: o });
  assert.deepEqual(built.prims, []);
  assert.equal(built.lines.length, 1);
  const L = built.lines[0];
  assert.equal(L.points.length, PTS.length);
  assert.equal(L.pins.length, PTS.length);
  assert.ok(Math.abs(L.length - (pathLength(PTS) + 0.5)) < 1e-9);
  assert.equal(L.kind.color, '#ff8800');
  // the real scene build: world.lines gets the net, pinned at each clicked world point
  const { world } = buildScene({ world: { size: [12, 8, 8], h }, objects: [o] });
  const N = world.lines?.find((q) => q.name === 'Cable');
  assert.ok(N, 'a line net in world.lines');
  assert.equal(N.type, 'line');
  assert.equal(N.kind.look, 'wire');
  assert.equal(N.kind.color, '#ff8800');
  assert.equal(N.voxels, true);
  const pins = [...N.pins.values()];
  assert.equal(pins.length, PTS.length);
  for (let i = 0; i < PTS.length; i++) {
    const at = pins.map((P) => P.at).sort((a, b) => a[0] - b[0]).find((a) => Math.abs(a[0] - PTS[i][0]) < 2e-4);
    assert.ok(at, `a pin at clicked point ${i} (${PTS[i]})`);
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(at[k] - PTS[i][k]) < 2e-4, `pin ${i}[${k}]: ${at[k]} against ${PTS[i][k]}`);
    assert.equal(pins.find((P) => P.at === at).kind, 'anchor');
  }
  // the net's particles are at the pins (each clicked point has its own particle)
  for (const P of pins) assert.equal(P.fixed, true);
});

test('the assistant addCable tool: schema, group, and plan', () => {
  assert.ok(TOOL_NAMES.includes('addCable'));
  assert.ok(TOOL_GROUPS.scene.tools.includes('addCable'));
  const tool = TOOLS.find((t) => t.name === 'addCable');
  assert.ok(tool && tool.kind === 'edit');
  assert.deepEqual(checkArgs(tool.input, { points: PTS, kind: 'chain', diameter: 0.014, slack: 1 }, 'args'), []);
  assert.ok(checkArgs(tool.input, { points: PTS, kind: 'nope' }, 'args').length);
  assert.ok(checkArgs(tool.input, { points: [PTS[0]] }, 'args').some((s) => /at least 2/.test(s)));
  const T = { scene: { objects: [], world: { h: 0.25 } } };
  const api = { entries: (S) => S.objects.map((node, i) => ({ node, id: i })) };
  const r = scenePlans.addCable.call(api, { points: PTS, kind: 'chain', slack: 0.4, name: 'Chain' }, T);
  assert.equal(T.scene.objects.length, 1);
  const o = T.scene.objects[0];
  assert.equal(o.type, 'cable');
  assert.equal(o.params.kind, 'chain');
  assert.equal(o.params.slack, 0.4);
  assert.equal(o.params.name, 'Chain');
  assert.equal(r.select, o);
  assert.equal(r.result.id, 0);
  assert.equal(r.result.cable.points, 3);
  assert.ok(r.result.cable.pathLength > 5 && r.result.cable.pathLength < 7);
  assert.match(r.summary, /Add a cable/);
  assert.throws(() => scenePlans.addCable.call(api, { points: [PTS[0]] }, T), /at least two/);
  assert.throws(() => scenePlans.addCable.call(api, { points: PTS, kind: 'oops' }, T), /kind must be one of/);
  assert.throws(() => scenePlans.addCable.call(api, { points: PTS, colour: 'red' }, T), /colour must be/);
  assert.equal(T.scene.objects.length, 1, 'a rejected call adds nothing');
});

test('normalization: bare points and point nodes, hook shorthand, strands, params and duplicates', () => {
  assert.deepEqual(normalizeCableHook('anchor'), { type: 'anchor' });
  assert.deepEqual(normalizeCableHook(true), { type: 'anchor' });
  assert.deepEqual(normalizeCableHook({ type: 'load', kg: 25 }), { type: 'load', load: 25 });
  assert.deepEqual(normalizeCableHook({ type: 'object', object: 3, strength: 900, voxel: true }), { type: 'object', object: 3, strength: 900, voxel: true });
  assert.deepEqual(normalizeCableHook('free'), { type: 'free' });
  assert.equal(normalizeCableHook('nonsense'), null);
  const path = normalizeCablePath([[0, 1, 0], { p: [0, 1, 0], hook: 'anchor' }, { point: [2, 1, 0], hook: { type: 'load', load: 5 } }, [9, 9]]);
  assert.equal(path.length, 2, 'duplicate and invalid dropped');
  assert.deepEqual(path[0], { point: [0, 1, 0], hook: { type: 'anchor' } });
  assert.deepEqual(path[1].hook, { type: 'load', load: 5 });
  // a legacy node: bare path arrays, no params, no strands wrapper
  const n = normalizeCableNode({ type: 'cable', x: 1, z: 2, params: { kind: 'bad', diameter: -1, slack: -2, colour: 'red' }, cable: { path: [[0, 1, 0], [3, 1, 0]] } });
  assert.deepEqual(n.params, { name: 'Cable', kind: 'cable', diameter: 0, slack: 0, colour: '#868b90', width: 0, profile: 'round', material: 'auto' });
  assert.equal(n.cable.strands.length, 1);
  assert.deepEqual(n.cable.strands[0].path.map((q) => q.point), [[0, 1, 0], [3, 1, 0]]);
  assert.equal(n.rotation, 0);
  // strand overrides and invalid strands dropped
  const m = normalizeCableNode({ type: 'cable', params: { name: 'Run', kind: 'wire', slack: 0.5, colour: '#112233' }, cable: { strands: [
    { id: 'a', path: [[0, 0, 0], [1, 0, 0]], kind: 'manila', diameter: 0.02 },
    { id: 'b', path: [[0, 0, 0]] },
    { path: [[0, 0, 0], [2, 0, 0]], kind: 'chain', slack: 1, colour: '#ff0000', name: 'Return' },
  ] } });
  assert.equal(m.cable.strands.length, 2);
  assert.equal(m.cable.strands[0].kind, 'manila');
  assert.equal(m.cable.strands[1].name, 'Return');
  assert.equal(strandParams(m.params, m.cable.strands[0]).kind, 'manila');
  assert.equal(strandParams(m.params, m.cable.strands[0]).diameter, 0.02);
  assert.equal(strandParams(m.params, m.cable.strands[1]).kind, 'chain');
  assert.equal(strandParams(m.params, m.cable.strands[1]).slack, 1);
  assert.deepEqual(new Set(CABLE_KINDS), new Set(Object.keys(LINE_KINDS).filter((k) => !k.startsWith('hemp_'))), 'every non-hemp line kind');
});

test('hooks compile to pins, loads and hook marks: anchor, load, object and free', () => {
  const h = 0.25;
  const P = [[2.0, 3.0, 2.0], [4.0, 3.0, 2.0], [6.0, 3.0, 2.0], [8.0, 3.0, 2.0], [10.0, 3.0, 2.0]];
  const o = cableObject(P, h, {
    slack: 0.25,
    hooks: [
      { type: 'anchor', strength: 500, voxel: true },
      { type: 'load', load: 25 },
      { type: 'object', object: 'beam-1' },
      'free',
      null,
    ],
  });
  assert.equal(o.cable.strands[0].path[0].hook.strength, 500);
  assert.equal(o.cable.strands[0].path[1].hook.load, 25);
  assert.equal(o.cable.strands[0].path[3].hook.type, 'free');
  assert.equal(o.cable.strands[0].path[4].hook, undefined);
  const L = compileCableLines(o)[0];
  assert.equal(L.pins.length, 3, 'anchor, object hook and the default anchor pin; the load and free points are not pinned');
  assert.deepEqual(L.pins.map((p) => p.kind), ['anchor', 'hook', 'anchor']);
  assert.equal(L.pins[0].strength, 500);
  assert.equal(L.pins[0].voxel, true);
  assert.deepEqual(L.loads, [{ s: 2, kg: 25 }]);
  assert.deepEqual(L.hooks.map((q) => q.type), ['anchor', 'load', 'object']);
  assert.equal(L.hooks[2].object, 'beam-1');
  // in the world: the net has the three pins, the load's mass on its point, and hook marks for the renderer
  const { world } = buildScene({ world: { size: [14, 8, 8], h }, objects: [o] });
  const N = world.lines.find((q) => q.name === 'Cable');
  assert.equal(N.pins.size, 3);
  assert.equal(N.hooks.length, 3);
  assert.equal([...N.pins.values()].filter((p) => p.kind === 'anchor').length, 2);
  assert.equal([...N.pins.values()].filter((p) => p.kind === 'hook').length, 1);
  const loadHook = N.hooks.find((q) => q.type === 'load');
  const kLoad = Math.round(loadHook.s / N.seg);
  assert.ok(1 / N.w0[kLoad] > 20, `load point mass ${1 / N.w0[kLoad]} kg`);
  // the minimal renderer draws each strand net and a marker at each hook
  const R = new RopeRenderer(new THREE.Group());
  R.setWorld(world);
  R.update(null, {});
  assert.equal(R.lines.size, world.lines.filter((q) => q.type === 'line').length);
  assert.ok(R.hooks && R.hooks.visible && R.hooks.count === 3, 'three hook markers drawn');
});

test('strands: one object holds several cables, each with its own kind, diameter, slack, colour and name', () => {
  const h = 0.25;
  const o = cableObjectFromStrands([
    { path: [[2.0, 4.0, 2.0], [5.0, 4.0, 2.0], [8.0, 4.0, 2.0]] },
    { id: 'return', name: 'Return', kind: 'manila', diameter: 0.03, slack: 0.4, colour: '#cc8844', path: [[2.0, 3.5, 2.0], [8.0, 3.5, 2.0]] },
  ], h, { name: 'Run', kind: 'cable', slack: 0.1 });
  assert.equal(o.cable.strands.length, 2);
  const lines = compileCableLines(o);
  assert.equal(lines.length, 2);
  assert.equal(lines[0].name, 'Run');
  assert.equal(lines[0].kind.name, 'cable');
  assert.equal(lines[0].kind.color, '#868b90');
  assert.ok(Math.abs(lines[0].length - (6 + 0.1)) < 1e-9);
  assert.equal(lines[1].id, 'cable:return');
  assert.equal(lines[1].name, 'Return');
  assert.equal(lines[1].kind.name, 'manila');
  assert.equal(lines[1].kind.look, 'laid');
  assert.equal(lines[1].kind.color, '#cc8844');
  assert.ok(Math.abs(lines[1].kind.d - 0.03) < 1e-12);
  assert.ok(Math.abs(lines[1].length - (6 + 0.4)) < 1e-9, 'strand slack overrides the cable slack');
  const { world } = buildScene({ world: { size: [12, 8, 8], h }, objects: [o] });
  const nets = world.lines.filter((q) => q.name === 'Run' || q.name === 'Return');
  assert.equal(nets.length, 2);
  assert.equal(nets.find((q) => q.name === 'Return').kind.look, 'laid');
  const R = new RopeRenderer(new THREE.Group());
  R.setWorld(world);
  R.update(null, {});
  assert.equal(R.lines.size, 2, 'each strand drawn as its own tube');
  // a hook's `at` in this input is a world point, stored in the object frame
  const o2 = cableObjectFromStrands([{ path: [{ point: [2.0, 3.0, 2.0] }, { point: [6.0, 3.0, 2.0], hook: { type: 'anchor', at: [6.0, 2.5, 2.0] } }] }], h);
  const L2 = compileCableLines(o2)[0];
  const pinAt = L2.pins[1].at;
  const ox = (Math.floor(o2.x / h) + 0.5) * h, oz = (Math.floor(o2.z / h) + 0.5) * h, oy = h + o2.y;
  assert.ok(Math.abs(ox + pinAt[0] - 6.0) < 2e-4 && Math.abs(oy + pinAt[1] - 2.5) < 2e-4 && Math.abs(oz + pinAt[2] - 2.0) < 2e-4);
});

test('save and load: scene files keep the cable object, its strands, hooks and canonical form', () => {
  const h = 0.25;
  const o = cableObjectFromStrands([
    { path: [{ point: [2.0, 3.0, 2.0], hook: { type: 'anchor', strength: 800 } }, { point: [5.0, 3.0, 2.0], hook: { type: 'load', load: 12 } }, { point: [8.0, 3.0, 2.0] }] },
    { id: 'b', name: 'Lower', kind: 'cord', path: [{ point: [2.0, 2.0, 2.0] }, { point: [8.0, 2.0, 2.0] }] },
  ], h, { name: 'Hoist', kind: 'wire', slack: 0.2, colour: '#445566' });
  const scene = { name: 'Cables', world: { size: [12, 8, 8], h }, objects: [{ type: 'crate', params: {}, x: 1, z: 1, rotation: 0 }, o] };
  const file = toSceneFile(scene, {});
  const text = sceneFileText(file);
  assert.ok(text.includes('"type": "cable"'));
  const read = readSceneFile(text);
  const saved = read.scene.objects[1];
  assert.deepEqual(saved, normalizeCableNode(o), 'saved and read as the same canonical cable');
  assert.equal(saved.cable.strands.length, 2);
  assert.equal(saved.cable.strands[0].path[0].hook.strength, 800);
  assert.deepEqual(saved.cable.strands[0].path[1].hook, { type: 'load', load: 12 });
  assert.equal(saved.cable.strands[1].kind, 'cord');
  const { world } = buildScene(read.scene);
  const nets = world.lines.filter((q) => q.owner === 1);
  assert.equal(nets.length, 2);
  assert.equal(nets.reduce((n, N) => n + (N.hooks?.length ?? 0), 0), 2);
  // an old file (bare points, hook shorthand, missing params) is normalized when read
  const old = readSceneFile({ format: 'fireSim.scene', version: 1, name: 'Old', scene: { world: { size: [10, 6, 10], h: 0.25 }, objects: [{ type: 'cable', x: 1, z: 1, cable: { strands: [{ path: [[0, 2, 0], { point: [3, 2, 0], hook: 'anchor' }, { point: [6, 2, 0], hook: { kind: 'load', kg: 7 } }] }] } }] } });
  const c = old.scene.objects[0];
  assert.equal(c.params.kind, 'cable');
  assert.equal(c.params.slack, 0);
  assert.equal(c.cable.strands[0].path[1].hook.type, 'anchor');
  assert.deepEqual(c.cable.strands[0].path[2].hook, { type: 'load', load: 7 });
});

test('assistant cable tools: createCable, editCable, addPathNodes, addHook, removeHook, addStrand, removeStrand, splitCable, importBlenderCables', () => {
  const names = ['createCable', 'editCable', 'addPathNodes', 'addHook', 'removeHook', 'addStrand', 'removeStrand', 'splitCable', 'importBlenderCables'];
  for (const n of names) {
    assert.ok(TOOL_NAMES.includes(n), n);
    assert.ok(TOOL_GROUPS.scene.tools.includes(n), n);
    assert.equal(TOOLS.find((t) => t.name === n)?.kind, 'edit', n);
  }
  const tool = (n) => TOOLS.find((t) => t.name === n);
  assert.deepEqual(checkArgs(tool('createCable').input, { strands: [{ points: PTS }], kind: 'wire' }, 'args'), []);
  assert.deepEqual(checkArgs(tool('editCable').input, { id: 0, kind: 'chain', slack: 1, strand: 1, clear: true }, 'args'), []);
  assert.ok(checkArgs(tool('addPathNodes').input, {}, 'args').some((s) => /points: required/.test(s)));
  assert.deepEqual(checkArgs(tool('addHook').input, { id: 0, point: 1, type: 'load', load: 20 }, 'args'), []);
  assert.deepEqual(checkArgs(tool('removeHook').input, { id: 0, near: [2, 3, 2] }, 'args'), []);
  assert.deepEqual(checkArgs(tool('splitCable').input, { id: 0, keepBundle: true }, 'args'), []);
  assert.deepEqual(checkArgs(tool('importBlenderCables').input, { cables: [{ points: [[0, 1, 0], [1, 1, 0]] }], axis: 'blender' }, 'args'), []);

  const api = { entries: (S) => S.objects.map((node, i) => ({ node, id: i })) };
  const newScene = () => ({ scene: { objects: [], world: { h: 0.25 } } });

  // createCable: several strands, hooks aligned with points, per-strand overrides
  let T = newScene();
  let r = scenePlans.createCable.call(api, { name: 'Bundle', kind: 'wire', slack: 0.2, strands: [
    { name: 'Top', points: [[2, 4, 2], [5, 4, 2], [8, 4, 2]], hooks: [{ type: 'anchor', strength: 300 }, null, { type: 'load', load: 8 }] },
    { name: 'Low', kind: 'manila', points: [[2, 3, 2], [8, 3, 2]] },
  ] }, T);
  assert.equal(T.scene.objects.length, 1);
  let node = T.scene.objects[0];
  assert.equal(node.type, 'cable');
  assert.equal(node.cable.strands.length, 2);
  assert.equal(node.cable.strands[0].path.length, 3);
  assert.equal(node.cable.strands[0].path[0].hook.strength, 300);
  assert.equal(node.cable.strands[0].path[2].hook.load, 8);
  assert.equal(node.cable.strands[1].kind, 'manila');
  assert.equal(r.select, node);
  assert.equal(r.result.id, 0);
  assert.equal(r.result.cable.strands, 2);
  assert.equal(r.result.cable.points, 5);
  assert.match(r.summary, /2 strands/);
  assert.ok(r.ghost.box[3] > 5.5 && r.ghost.box[4] >= 0.3);
  // createCable also accepts a single strand with hooks
  T = newScene();
  scenePlans.createCable.call(api, { points: PTS, hooks: [{ type: 'anchor' }, { type: 'load', load: 12 }, { type: 'free' }] }, T);
  assert.equal(T.scene.objects[0].cable.strands[0].path[1].hook.load, 12);
  assert.equal(T.scene.objects[0].cable.strands[0].path[2].hook.type, 'free');

  // editCable: the cable's params, then one strand's overrides, then clear
  T = newScene();
  scenePlans.createCable.call(api, { name: 'Hoist', points: PTS, strands: [{ name: 'A', points: PTS }, { name: 'B', kind: 'cord', points: [[2, 2, 2], [8, 2, 2]] }] }, T);
  node = T.scene.objects[0];
  r = scenePlans.editCable.call(api, { id: 0, kind: 'chain', diameter: 0.02, slack: 1, colour: '#ff0000', rename: 'Chain hoist' }, T);
  assert.equal(node.params.kind, 'chain');
  assert.equal(node.params.diameter, 0.02);
  assert.equal(node.params.slack, 1);
  assert.equal(node.params.colour, '#ff0000');
  assert.equal(node.params.name, 'Chain hoist');
  assert.equal(r.result.id, 0);
  assert.match(r.summary, /kind "cable" → "chain"/);
  assert.match(r.summary, /name "Hoist" → "Chain hoist"/);
  r = scenePlans.editCable.call(api, { name: 'Chain hoist', strand: 1, kind: 'manila', slack: 2 }, T);
  assert.equal(node.cable.strands[1].kind, 'manila');
  assert.equal(node.cable.strands[1].slack, 2);
  r = scenePlans.editCable.call(api, { id: 0, strand: 1, clear: true }, T);
  assert.equal(node.cable.strands[1].kind, undefined, 'the strand’s overrides are cleared');
  assert.equal(strandParams(node.params, node.cable.strands[1]).kind, 'chain', 'it follows the cable again');
  assert.throws(() => scenePlans.editCable.call(api, { id: 0, colour: 'red' }, T), /colour must be/);
  assert.throws(() => scenePlans.editCable.call(api, { id: 0 }, T), /give name, kind, diameter/);
  assert.throws(() => scenePlans.editCable.call(api, { id: 0, strand: 5, kind: 'wire' }, T), /No strand 5/);

  // addPathNodes: world points appended to the strand, mapped into the object frame
  T = newScene();
  scenePlans.createCable.call(api, { name: 'Run', points: [[2, 3, 2], [5, 3, 2]] }, T);
  node = T.scene.objects[0];
  r = scenePlans.addPathNodes.call(api, { id: 0, points: [[8, 3, 2], [8, 4, 2]], hooks: [null, { type: 'anchor', strength: 50 }] }, T);
  assert.equal(node.cable.strands[0].path.length, 4);
  assert.deepEqual(r.result, { id: 0, strand: 0, added: 2, path: 4 });
  const wp = cableWorldPoints(node, 0.25);
  assert.ok(Math.abs(wp[2][0] - 8) < 2e-4 && Math.abs(wp[2][1] - 3) < 2e-4 && Math.abs(wp[2][2] - 2) < 2e-4);
  assert.ok(Math.abs(wp[3][1] - 4) < 2e-4);
  assert.equal(node.cable.strands[0].path[3].hook.strength, 50);
  assert.throws(() => scenePlans.addPathNodes.call(api, { id: 0, points: [] }, T), /at least one/);

  // addHook / removeHook: by path node index and by the nearest world point
  T = newScene();
  scenePlans.createCable.call(api, { name: 'Hooks', points: [[2, 3, 2], [5, 3, 2], [8, 3, 2]] }, T);
  node = T.scene.objects[0];
  r = scenePlans.addHook.call(api, { id: 0, point: 1, type: 'load', load: 20 }, T);
  assert.deepEqual(node.cable.strands[0].path[1].hook, { type: 'load', load: 20 });
  assert.deepEqual(r.result.hook, { type: 'load', load: 20 });
  r = scenePlans.addHook.call(api, { id: 0, near: [2.1, 3, 2], type: 'object', object: 'beam', strength: 400, voxel: true }, T);
  assert.equal(r.result.index, 0);
  assert.deepEqual(node.cable.strands[0].path[0].hook, { type: 'object', object: 'beam', strength: 400, voxel: true });
  r = scenePlans.addHook.call(api, { id: 0, point: 2, at: [8, 2.5, 2], type: 'anchor' }, T);
  const L = compileCableLines(node)[0];
  assert.equal(L.pins.length, 2, 'node 0 and node 2 anchored; node 1 is a load');
  assert.deepEqual(L.loads, [{ s: 3, kg: 20 }]);
  const pinAt = L.pins[1].at;
  assert.ok(Math.abs(cableLocalToWorld(node, pinAt)[1] - 2.5) < 2e-4);
  r = scenePlans.removeHook.call(api, { id: 0, point: 1 }, T);
  assert.equal(node.cable.strands[0].path[1].hook, undefined);
  assert.equal(r.result.removed.type, 'load');
  assert.throws(() => scenePlans.removeHook.call(api, { id: 0, point: 1 }, T), /No hook at path node 1/);
  assert.throws(() => scenePlans.addHook.call(api, { id: 0, point: 1, type: 'object' }, T), /needs object/);

  // splitCable: several strands into one cable each (replace, or keepBundle)
  T = newScene();
  scenePlans.createCable.call(api, { name: 'Two', kind: 'cable', slack: 0.3, strands: [{ name: 'Up', points: PTS }, { name: 'Down', kind: 'manila', points: [[2, 2, 2], [8, 2, 2]] }] }, T);
  r = scenePlans.splitCable.call(api, { id: 0 }, T);
  assert.equal(T.scene.objects.length, 2);
  assert.deepEqual(r.result.ids, [0, 1]);
  assert.equal(T.scene.objects[0].cable.strands.length, 1);
  assert.equal(T.scene.objects[0].params.name, 'Up');
  assert.equal(T.scene.objects[1].params.kind, 'manila');
  assert.equal(T.scene.objects[1].params.name, 'Down');
  assert.ok(Math.abs(T.scene.objects[0].params.slack - 0.3) < 1e-12, 'cable slack kept');
  assert.equal(r.result.split, 'strands');
  const { world } = buildScene({ world: { size: [12, 8, 8], h: 0.25 }, objects: T.scene.objects });
  assert.equal(world.lines.length, 2);
  T = newScene();
  scenePlans.createCable.call(api, { name: 'Keep', strands: [{ points: PTS }, { points: [[2, 2, 2], [8, 2, 2]] }] }, T);
  r = scenePlans.splitCable.call(api, { id: 0, keepBundle: true }, T);
  assert.equal(T.scene.objects.length, 3);
  assert.equal(T.scene.objects[0].cable.strands.length, 2, 'the bundle kept');
  assert.equal(r.result.keepBundle, true);
  // one strand split at a path node into two cables sharing the joint
  T = newScene();
  scenePlans.createCable.call(api, { name: 'Line', points: [[2, 3, 2], [4, 3, 2], [6, 3, 2], [8, 3, 2]], hooks: [{ type: 'anchor' }, { type: 'load', load: 5 }, null, null] }, T);
  r = scenePlans.splitCable.call(api, { id: 0, at: 1 }, T);
  assert.equal(T.scene.objects.length, 2);
  assert.deepEqual(T.scene.objects.map((n) => n.params.name), ['Line 1', 'Line 2']);
  assert.deepEqual(T.scene.objects.map((n) => n.cable.strands[0].path.length), [2, 3]);
  const w0 = cableWorldPoints(T.scene.objects[0], 0.25), w1 = cableWorldPoints(T.scene.objects[1], 0.25);
  assert.ok(Math.abs(w0[1][0] - w1[0][0]) < 2e-4 && Math.abs(w0[1][1] - w1[0][1]) < 2e-4, 'they share the joint');
  assert.equal(T.scene.objects[0].cable.strands[0].path[1].hook.load, 5);
  assert.throws(() => scenePlans.splitCable.call(api, { id: 0 }, T), /at must be|give at/);

  // Blender import: baked cable paths in Blender’s Z-up frame, as a list or JSON data
  assert.deepEqual(parseBlenderCables({ cables: [{ name: 'B', points: [[2, 4, 2], [8, 4, 2]] }] })[0].points, [[2, 2, -4], [8, 2, -4]]);
  T = newScene();
  r = scenePlans.importBlenderCables.call(api, { cables: [
    { name: 'Baked', kind: 'wire', points: [[2, 4, 2], [8, 4, 2]], hooks: [{ type: 'anchor' }, { type: 'load', load: 6 }] },
    { name: 'Pair', diameter: 0.02, strands: [{ points: [[2, 3, 2], [8, 3, 2]] }, { points: [[2, 3.5, 2], [8, 3.5, 2]] }] },
  ] }, T);
  assert.equal(T.scene.objects.length, 2);
  assert.equal(T.scene.objects[0].params.name, 'Baked');
  assert.equal(T.scene.objects[0].cable.strands[0].path[1].hook.load, 6);
  assert.equal(T.scene.objects[1].cable.strands.length, 2);
  assert.deepEqual(r.result.ids, [0, 1]);
  assert.match(r.summary, /Imported 2 cables from Blender/);
  const bp = cableWorldPoints(T.scene.objects[0], 0.25);
  assert.ok(Math.abs(bp[0][0] - 2) < 2e-4 && Math.abs(bp[0][1] - 2) < 2e-4 && Math.abs(bp[0][2] + 4) < 2e-4);
  // JSON data URL (and axis engine keeps the coordinates)
  T = newScene();
  const json = JSON.stringify({ cables: [{ name: 'Json', points: [[2, 4, 2], [8, 4, 2]] }] });
  r = scenePlans.importBlenderCables.call(api, { data: `data:application/json;base64,${Buffer.from(json).toString('base64')}`, axis: 'engine' }, T);
  assert.equal(T.scene.objects.length, 1);
  assert.equal(T.scene.objects[0].params.name, 'Json');
  assert.deepEqual(cableWorldPoints(T.scene.objects[0], 0.25).map((q) => q.map((v) => +v.toFixed(3))), [[2, 4, 2], [8, 4, 2]]);
  // through MCP: file -> data URL
  const dir = mkdtempSync(path.join(tmpdir(), 'cables-'));
  const fp = path.join(dir, 'cables.json');
  writeFileSync(fp, JSON.stringify({ cables: [{ name: 'From file', points: [[2, 4, 2], [8, 4, 2]] }] }));
  const inl = inlineFile('importBlenderCables', { file: fp });
  rmSync(dir, { recursive: true, force: true });
  assert.ok(inl.data.startsWith('data:application/json;base64,'));
  assert.equal(inl.fileName, 'cables.json');
  assert.equal(inl.file, undefined);
  T = newScene();
  scenePlans.importBlenderCables.call(api, inl, T);
  assert.equal(T.scene.objects[0].params.name, 'From file');
  assert.throws(() => scenePlans.importBlenderCables.call(api, { cables: [] }, newScene()), /No cables in the Blender import data/);
  assert.throws(() => scenePlans.importBlenderCables.call(api, { fileName: 'rig.blend', data: 'data:application/octet-stream;base64,AAAA' }, newScene()), /not a \.blend file/);
});

test('width, drawn profile and material: params, normalization, solver kind and flat drawing', () => {
  const h = 0.25;
  assert.ok(CABLE_PROFILES.includes('flat') && CABLE_PROFILES.includes('round'));
  assert.ok(CABLE_MATERIALS.includes('steel') && CABLE_MATERIALS.includes('auto'));
  const o = cableObject(PTS, h, { width: 0.04, profile: 'flat', material: 'steel', colour: '#334455', name: 'Strap' });
  assert.equal(o.params.width, 0.04);
  assert.equal(o.params.profile, 'flat');
  assert.equal(o.params.material, 'steel');
  const K = LINE_KINDS.cable;
  const k = cableKind(o.params);
  assert.ok(Math.abs(k.d - 0.04) < 1e-12, 'width sizes the solver cable');
  assert.ok(Math.abs(k.kgm - K.kgm * (0.04 / K.d) ** 2) < 1e-9);
  assert.equal(k.profile, 'flat');
  assert.equal(k.material, 'steel');
  assert.equal(k.metal, true);
  const n = normalizeCableNode({ type: 'cable', params: { name: 'S', kind: 'manila', width: 0.02, profile: 'flat', material: 'plastic' }, cable: { strands: [{ path: [[0, 0, 0], [2, 0, 0]], width: 0.03, profile: 'tube', material: 'nylon' }] } });
  assert.equal(n.params.width, 0.02);
  assert.equal(n.params.profile, 'flat');
  assert.equal(n.params.material, 'plastic');
  assert.equal(strandParams(n.params, n.cable.strands[0]).width, 0.03);
  assert.equal(strandParams(n.params, n.cable.strands[0]).profile, 'tube');
  assert.equal(strandParams(n.params, n.cable.strands[0]).material, 'nylon');
  // an old file (no width/profile/material) gets their defaults
  const old = normalizeCableNode({ type: 'cable', cable: { path: [[0, 0, 0], [2, 0, 0]] } });
  assert.equal(old.params.width, 0);
  assert.equal(old.params.profile, 'round');
  assert.equal(old.params.material, 'auto');
  // the build uses width for the line kind, and the renderer draws a flat cross-section
  const built = MODELS.cable.build(o.params, { h, obj: o });
  assert.ok(Math.abs(built.lines[0].kind.d - 0.04) < 1e-12);
  assert.equal(built.lines[0].kind.profile, 'flat');
  const { world } = buildScene({ world: { size: [12, 8, 8], h }, objects: [o] });
  const R = new RopeRenderer(new THREE.Group());
  R.setWorld(world);
  R.update(null, {});
  assert.equal(R.lines.size, 1);
  const mesh = [...R.lines.values()][0].mesh;
  const pos = mesh.geometry.attributes.position.array;
  const xs = [...pos].filter((_, i) => i % 3 === 0);
  assert.ok(xs.length > 0);
  assert.throws(() => cableObject(PTS, h, { profile: 'nope' }), /profile must be/);
});

test('path nodes: point, attach, curve, edges and surface nodes; sources follow their objects', () => {
  const h = 0.25;
  const target = { type: 'cable', params: { name: 'Beam' }, x: 3, z: 2, y: 1, rotation: 0 };
  // (a curve path on a scene object; params.curve or params.path works)
  const curveObj = { type: 'crate', params: { name: 'Arch', width: 1, height: 1, depth: 1, curve: { type: 'bezier', points: [[0, 2, 2], [1, 5, 2], [4, 5, 2], [5, 2, 2]] } }, x: 2, z: 2, y: 0, rotation: 0 };
  const scene = { world: { size: [16, 10, 12], h }, objects: [target, curveObj] };
  assert.equal(cableNodeKind(pointNode([1, 2, 3])), 'point');
  assert.equal(cableNodeKind(attachNode(scene, [3, 2, 2], 0, h)), 'attach');
  assert.equal(cableNodeKind(curveNode(scene, 1, 0.25, h)), 'curve');
  assert.equal(cableNodeKind(edgesNodes(scene, 0, 2, h)[0]), 'edges');
  assert.equal(cableNodeKind(surfaceNode(scene, [3, 2.5, 2], 0, 0, h)), 'surface');
  // point node
  const pn = pointNode([3, 2, 2], { hook: 'anchor' });
  assert.deepEqual(pn.point, [3, 2, 2]);
  assert.equal(pn.hook.type, 'anchor');
  // attach node: local point in the object's frame and an object hook
  const an = attachNode(scene, [3.5, 2, 2], 0, h, { part: 7 });
  assert.equal(an.attach.object, 0);
  assert.equal(an.attach.part, 7);
  assert.equal(an.hook.type, 'object');
  assert.equal(an.hook.object, 0);
  assert.deepEqual(an.attach.local, worldToObject(target, [3.5, 2, 2], h));
  // curve node: at t along the curve
  const cp = curvePointsOf(curveObj, h);
  assert.ok(cp.length > 4);
  const cn = curveNode(scene, 1, 0.5, h);
  assert.equal(cn.source.type, 'curve');
  assert.equal(cn.source.curve, 1);
  assert.equal(cn.source.t, 0.5);
  assert.ok(Array.isArray(cn.point) && cn.point.length === 3);
  // edges: the nearest edge's two vertices, local to the object
  const es = edgesOf(target, h);
  assert.equal(es.length, 12, 'a box has 12 edges');
  const near = nearestEdge(es, [3.5, 1.3, 2]);
  const en = edgesNodes(scene, 0, near.index, h);
  assert.equal(en.length, 2);
  assert.equal(en[0].source.type, 'edges');
  assert.equal(en[0].source.object, 0);
  assert.equal(en[0].source.edge, near.index);
  // surface: on an object, and on a fixed plane
  const sn = surfaceNode(scene, [3.5, 2, 2], 0, 12, h);
  assert.equal(sn.source.type, 'surface');
  assert.equal(sn.source.object, 0);
  assert.equal(sn.source.face, 12);
  const sp = surfaceNode(scene, [3, 1, 2], null, undefined, h, { normal: [0, 1, 0] });
  assert.deepEqual(sp.source.plane.normal, [0, 1, 0]);
  // picker hook modes
  assert.deepEqual(pickerHook('attach', 0, 'auto'), { type: 'object', object: 0 });
  assert.deepEqual(pickerHook('point', 0, 'auto'), { type: 'anchor' });
  assert.deepEqual(pickerHook('point', 0, 'load', 25), { type: 'load', load: 25 });
  assert.equal(pickerHook('point', 0, 'none'), null);
  assert.equal(sceneCurves(scene, h).length, 1);
  // a cable through all node kinds, resolved and built in the scene
  const nodes = [an, cn, sn, en[0], sp, pointNode([8, 3, 2])];
  const cable = cableObjectFromStrands([{ path: nodes }], h, { name: 'Mixed' });
  scene.objects.push(cable);
  resolveCableSources(scene, h);
  const path = cable.cable.strands[0].path;
  assert.equal(path.length, 6);
  assert.equal(path[0].source.type, 'attach');
  assert.equal(path[1].source.type, 'curve');
  assert.equal(path[2].source.type, 'surface');
  assert.equal(path[3].source.type, 'edges');
  const w0 = worldPointsOf(cable, h);
  assert.ok(Math.abs(w0[0][0] - 3.5) < 2e-3 && Math.abs(w0[0][1] - 2) < 2e-3, 'attach point at its world place');
  const { world } = buildScene(scene);
  const net = world.lines.find((q) => q.name === 'Mixed');
  assert.ok(net, 'the mixed-source cable builds a line');
  assert.ok(net.pins.size >= 4, 'anchors and the object hook pin it');
  // moving the target object moves the attached node, its surface node, its edge node and its object hook
  target.x = 4;
  target.z = 2.5;
  resolveCableSources(scene, h);
  const w1 = worldPointsOf(cable, h);
  assert.ok(Math.abs(w1[0][0] - objectToWorld(target, [0, 0, 0], h)[0] - (w0[0][0] - objectToWorld({ ...target, x: 3, z: 2 }, [0, 0, 0], h)[0])) < 3e-3, 'the attached point followed');
  assert.ok(Math.abs(w1[0][0] - 3.5) > 0.2 || Math.abs(w1[0][2] - 2) > 0.2, 'the attached point moved with its object');
  const pin = compileCableLines(cable, null, { scene, h })[0].pins[0];
  const worldAt = worldPointsOf(cable, h)[0].map((v, i) => v);
  assert.ok(Math.abs(worldAt[0] - outerPinX(cable, pin, h)) < 1e-3, 'the object hook pin follows the object too');
  // without a scene in the build context, the stored points stay where they were
  assert.ok(compileCableLines(cable)[0].pins.length >= 3);
});

function outerPinX(cable, pin, h) {
  const f = { ox: (Math.floor(cable.x / h) + 0.5) * h, oz: (Math.floor(cable.z / h) + 0.5) * h, oy: h + cable.y };
  const R = cableFrameForTest(cable);
  return f.ox + R[0] * pin.at[0] + R[1] * pin.at[1] + R[2] * pin.at[2];
}
function cableFrameForTest(cable) {
  const a = (cable.rotation ?? 0) * Math.PI / 180;
  return [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];
}

test('bulk edit: width, profile, material, colour and more on many cables in one step', () => {
  const api = { entries: (S) => S.objects.map((node, i) => ({ node, id: i })) };
  const T = { scene: { objects: [], world: { h: 0.25 } } };
  scenePlans.createCable.call(api, { name: 'One', points: PTS }, T);
  scenePlans.createCable.call(api, { name: 'Two', points: [[2, 2, 2], [8, 2, 2]] }, T);
  scenePlans.createCable.call(api, { name: 'Three', points: [[2, 5, 2], [8, 5, 2]] }, T);
  assert.ok(TOOL_NAMES.includes('editCables'));
  assert.ok(TOOL_GROUPS.scene.tools.includes('editCables'));
  const tool = TOOLS.find((t) => t.name === 'editCables');
  assert.equal(tool.kind, 'edit');
  assert.deepEqual(checkArgs(tool.input, { ids: [0, 2], width: 0.03, profile: 'flat', material: 'steel', colour: '#112233' }, 'args'), []);
  assert.ok(checkArgs(tool.input, { ids: [0], profile: 'bad' }, 'args').length);
  let r = scenePlans.editCables.call(api, { ids: [0, 2], width: 0.03, profile: 'flat', material: 'steel', colour: '#112233' }, T);
  assert.deepEqual(r.result.ids, [0, 2]);
  for (const i of [0, 2]) {
    assert.equal(T.scene.objects[i].params.width, 0.03);
    assert.equal(T.scene.objects[i].params.profile, 'flat');
    assert.equal(T.scene.objects[i].params.material, 'steel');
    assert.equal(T.scene.objects[i].params.colour, '#112233');
  }
  assert.equal(T.scene.objects[1].params.width, 0, 'cable 1 is not in the ids');
  assert.match(r.summary, /Edit 2 cables/);
  // all cables at once
  r = scenePlans.editCables.call(api, { all: true, width: 0.02, material: 'nylon' }, T);
  assert.deepEqual(r.result.ids, [0, 1, 2]);
  assert.ok(T.scene.objects.every((o) => o.params.width === 0.02 && o.params.material === 'nylon'));
  assert.throws(() => scenePlans.editCables.call(api, { all: true, width: 0.02 }, T), /Nothing to change/);
  assert.throws(() => scenePlans.editCables.call(api, {}, T), /Give ids/);
  assert.throws(() => scenePlans.editCables.call(api, { all: true, profile: 'nope' }, T), /profile must be one of/);
  assert.throws(() => scenePlans.editCables.call(api, { all: true, width: 9 }, T), /width must be 0\.\.0\.5/);
  assert.throws(() => scenePlans.editCable.call(api, { id: 0, material: 'wood' }, T), /material must be one of/);
  // the assistant editCable accepts width/profile/material too
  scenePlans.editCable.call(api, { id: 0, width: 0.05, profile: 'tube', material: 'plastic' }, T);
  assert.equal(T.scene.objects[0].params.profile, 'tube');
  assert.equal(T.scene.objects[0].params.width, 0.05);
  assert.equal(T.scene.objects[0].params.material, 'plastic');
});
