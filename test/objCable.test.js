/**
 * An object's own lines and sails (WP-OBJCABLE, FEAT-450): the Objects editor's 🔌 Lines tool (objects/objCableTool.js,
 * its picking the scene tool's shared core, objects/cablePick.js), the lines and sails kept on the object's entry
 * (objects/objectLines.js, objects/modelLibrary.js), every placed copy's own on the line solver (library/models/imported.json,
 * sim/hangingCloth.js), the frigate rigged so (objects/shipObject.js frigateRigging, her library entry).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import RULES from '../src/files/rules/objectLines.json' with { type: 'json' };
import { objectCables } from '../src/objects/objCableTool.js';
import { normalizeObjectLines, normalizeObjectSails, objectLinesBuilt, sailOnBox, sailCloth, objectFrameOf, newObjectLine, embeddedLines, OBJ_LINE_KINDS } from '../src/objects/objectLines.js';
import { normalizeEntry, registerEntries, unregisterEntry } from '../src/objects/modelLibrary.js';
import { embedDef } from '../src/models/importedObject.js';
const imported = (await import('../src/models/fileModel.js')).fileModel('imported');
import { addBuiltNets } from '../src/sim/hangingCloth.js';
import { stepNet, LINE_KINDS, CLOTHS } from '../src/sim/lines.js';

/** Two boxes side by side, a region each (a mast and a hull): the mesh as the Objects editor keeps it. */
function twoBoxes() {
  const pos = [], idx = [], reg = [];
  const box = (x0, y0, z0, x1, y1, z1, r) => {
    const b = pos.length / 3;
    for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) pos.push(x, y, z);
    const F = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
    for (const [a, c, d, e] of F) idx.push(b + a, b + c, b + d, b + a, b + d, b + e), reg.push(r, r);
  };
  box(-1, 0, -1, 1, 1, 1, 0); // (the hull: 2 m wide, 1 m high)
  box(-0.1, 1, -0.1, 0.1, 5, 0.1, 1); // (the mast: 4 m on it)
  return { pos: new Float32Array(pos), idx: new Uint32Array(idx), reg: new Uint8Array(reg), regions: [{ name: 'Hull', material: 'oak' }, { name: 'Mast', material: 'pine' }] };
}
const ENTRY = () => normalizeEntry({ id: 'test/objcable', name: 'Cable test', parts: [{ name: 'object / Hull', material: 'oak' }, { name: 'object / Mast', material: 'pine' }] });

function tool(entry = ENTRY(), mesh = twoBoxes()) {
  const D = { entry, mesh };
  const saved = [];
  const T = objectCables({ holder: new THREE.Group(), doc: () => D, save: async (patch) => (saved.push(patch), (D.entry = normalizeEntry({ ...D.entry, ...patch }))), say: () => {} });
  return { T, D, saved };
}
const env = () => ({ gv: null, bodies: [], boxes: [], ground: null, floor: -1e9 });
const near = (a, b, eps = 1e-6) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) <= eps;

test('the 🔌 Lines tool: a click on a part, then another, ties a line between them (each end on its part, by part id and point)', async () => {
  const { T, D, saved } = tool();
  T.arm(true);
  assert.equal(T.wants(), true, 'on: the stage gives it the left button');
  T.click({ p: [0.1, 4.5, 0], region: 1 }, { timeStamp: 0, clientX: 10, clientY: 10 });
  T.click({ p: [1, 0.5, 0.5], region: 0 }, { timeStamp: 1000, clientX: 60, clientY: 40 });
  assert.equal(T.picker.nodes.length, 2);
  const L = await T.finish();
  assert.ok(L, 'tied');
  assert.equal(saved.length, 1, 'one save');
  assert.equal(D.entry.lines.length, 1);
  const [a, b] = D.entry.lines[0].nodes;
  assert.equal(a.part, 'piece-1', 'the mast');
  assert.equal(b.part, 'piece-0', 'the hull');
  // (in the object's frame: centred on its box in x and z, its base on y = 0; these boxes are already so)
  assert.deepEqual(a.at, [0.1, 4.5, 0]);
  assert.deepEqual(b.at, [1, 0.5, 0.5]);
  assert.equal(D.entry.lines[0].kind, RULES.tool.kind);
  // (more clicks: more nodes; a double click finishes; its kind as set)
  T.set({ kind: 'stay' });
  T.click({ p: [0, 5, 0], region: 1 }, { timeStamp: 5000, clientX: 0, clientY: 0 });
  T.click({ p: [0, 1, 1], region: 0 }, { timeStamp: 6000, clientX: 50, clientY: 0 });
  T.click({ p: [0.9, 1, 0], region: 0 }, { timeStamp: 7000, clientX: 90, clientY: 0 });
  assert.equal(T.click({ p: [0.9, 1, 0], region: 0 }, { timeStamp: 7001, clientX: 90, clientY: 0 }), true, 'the double click');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(D.entry.lines.length, 2);
  assert.equal(D.entry.lines[1].kind, 'stay');
  assert.equal(D.entry.lines[1].nodes.length, 3, 'three nodes, the second click of the double click adds none');
  // (Backspace takes the last node, Esc cancels)
  T.click({ p: [0, 3, 0], region: 1 }, { timeStamp: 20000, clientX: 0, clientY: 0 });
  assert.equal(T.key({ code: 'Backspace' }), true);
  assert.equal(T.picker.nodes.length, 0);
  // (its lines drawn over the object)
  assert.ok(T.group.children.filter((c) => c.isLine).length >= 2);
});

test('lines and sails are kept with the object: saved and read back the same; old objects without them load unchanged', () => {
  const E = ENTRY();
  assert.equal('lines' in E, false, 'none: no field');
  assert.equal('sails' in E, false);
  const L = newObjectLine([{ part: 'piece-1', at: [0, 4, 0] }, { part: 'piece-0', at: [1, 0.5, 0] }], { kind: 'shroud' });
  const S = sailOnBox({ min: [-2, 3.9, -0.05], max: [2, 4, 0.05] }, { drop: 2, part: 'piece-2', id: 'sail-1' });
  const sheet = newObjectLine([{ sail: 'sail-1', corner: 'footL', at: S.corners.footL }, { part: 'piece-0', at: [0.9, 1, 0.9] }], { kind: 'sheet' }, [L]);
  const R = normalizeEntry({ ...E, lines: [L, sheet], sails: [S] });
  const back = normalizeEntry(JSON.parse(JSON.stringify(R)));
  assert.deepEqual(back.lines, R.lines);
  assert.deepEqual(back.sails, R.sails);
  assert.equal(back.lines[1].nodes[0].sail, 'sail-1', 'the sheet on its clew');
  // (bad ones dropped, ids kept unique)
  assert.equal(normalizeObjectLines([{ nodes: [{ at: [0, 0, 0] }] }, { nodes: [{ at: [0, 0, 0] }, { at: [0, 0, 0] }] }]), null);
  assert.equal(normalizeObjectSails([{ corners: { headL: [0, 0, 0] } }]), null);
  const two = normalizeObjectLines([L, L]);
  assert.notEqual(two[0].id, two[1].id);
  assert.deepEqual(OBJ_LINE_KINDS, ['rope', 'stay', 'shroud', 'sheet', 'chain', 'wire']);
  for (const k of OBJ_LINE_KINDS) assert.ok(LINE_KINDS[RULES.kinds[k].line], `${k}: a rope of the solver`);
  assert.ok(CLOTHS[RULES.sail.material]);
  // (an old object: built as before, nothing more)
  registerEntries([{ ...E, shape: null }]);
  try {
    const b = imported.build({ id: E.id }, { h: 0.25 });
    assert.equal(b.lines, undefined);
    assert.equal(b.cloths, undefined);
  } finally {
    unregisterEntry(E.id);
  }
  assert.deepEqual(embeddedLines(E), {}, 'nothing to copy into a scene');
});

test('they come along when the object is placed in a scene, as every copy\'s own, ends tied where they are in the solver\'s steps', () => {
  const E = normalizeEntry({
    ...ENTRY(),
    shape: { n: [1, 1, 1], cells: 'AA', cell: 1, origin: [0, 0, 0], min: [-1, 0, -1], max: [1, 5, 1], size: [2, 5, 2], count: 1 },
    lines: [newObjectLine([{ part: 'piece-1', at: [0, 4.5, 0] }, { part: 'piece-0', at: [1, 0.5, 0] }], { kind: 'rope' })],
  });
  const B = objectLinesBuilt(E);
  assert.equal(B.lines.length, 1);
  const Lb = B.lines[0];
  assert.equal(Lb.kind.name, RULES.kinds.rope.line);
  assert.ok(Lb.length > Math.hypot(1, 4) * (1 + RULES.kinds.rope.slack) - 1e-6, 'its kind\'s slack');
  assert.equal(Lb.pins.length, 2);
  assert.equal(Lb.solveWithin, RULES.lod.solveWithin);
  assert.equal(Lb.stripBeyond, RULES.lod.stripBeyond);
  // (two copies, each its own net where it stands)
  const w = { lines: [], mat: null };
  addBuiltNets(w, B, (x, y, z) => [x + 10, y, z], (d) => d, 1);
  addBuiltNets(w, B, (x, y, z) => [x - 30, y, z + 4], (d) => d, 2);
  assert.equal(w.lines.length, 2);
  assert.deepEqual(w.lines.map((N) => N.owner), [1, 2]);
  const [N1, N2] = w.lines;
  assert.ok(near(N1.x.slice(0, 3), [10, 4.5, 0], 1e-6) && near(N2.x.slice(0, 3), [-30, 4.5, 4], 1e-6), 'each copy\'s at its place');
  assert.equal(N1.solveWithin, RULES.lod.solveWithin);
  for (let i = 0; i < 60; i++) stepNet(N1, 1 / 60, env());
  assert.ok(near(N1.x.slice(0, 3), [10, 4.5, 0], 1e-4), 'its first end tied');
  assert.ok(near(N1.x.slice((N1.n - 1) * 3), [11, 0.5, 0], 1e-4), 'its last end tied');
  assert.ok(N1.length > Math.hypot(1, 4), 'longer than its ends are apart: it hangs between them');
  // (and the scene's copy of a small object keeps them)
  assert.deepEqual(embedDef(E).lines, E.lines);
});

test('a sail: cloth laced along its yard, its clews held where its sheets are tied; the mesh\'s own sail it stands for hidden', () => {
  const S = sailOnBox({ min: [-3, 6, -0.1], max: [3, 6.2, 0.1] }, { drop: 4, part: 'piece-2', id: 'sail-1', replaces: ['Sails'] });
  assert.equal(S.corners.headL[1], 6, 'its head under the yard');
  assert.equal(S.corners.footL[1], 2, 'its foot the drop below');
  const sheet = newObjectLine([{ sail: 'sail-1', corner: 'footR', at: S.corners.footR }, { part: 'piece-0', at: [2, 1, 1] }], { kind: 'sheet' });
  const B = objectLinesBuilt({ sails: [S], lines: [sheet] });
  assert.deepEqual(B.hideParts, ['Sails']);
  assert.equal(B.cloths.length, 1);
  const C = B.cloths[0];
  assert.equal(C.material, RULES.sail.material);
  assert.equal(C.sail, 'sail-1');
  assert.ok(near(B.lines[0].points[0], S.corners.footR), 'the sheet starts at the clew');
  const w = { lines: [], mat: null };
  addBuiltNets(w, B, (x, y, z) => [x, y, z], (d) => d, 3);
  const N = w.lines.find((q) => q.type === 'cloth');
  assert.ok(N && N.sail === 'sail-1');
  const laced = [...N.pins.entries()].filter(([, P]) => P.kind === 'lacing');
  const clews = [...N.pins.entries()].filter(([, P]) => P.kind === 'sheet');
  assert.ok(laced.length >= 3, 'its head laced along the yard');
  assert.equal(clews.length, 2, 'its two clews');
  for (let i = 0; i < 90; i++) stepNet(N, 1 / 60, env());
  for (const [k] of laced) assert.ok(Math.abs(N.x[k * 3 + 1] - 6) < 1e-4, 'its head stays on the yard');
  const R = clews.map(([k]) => N.x.slice(k * 3, k * 3 + 3));
  assert.ok(R.some((p) => near(p, S.corners.footR, 0.4)), 'a clew where the sheet is tied');
  // (a sail too big for its spacing gets a coarser one: no more than about 60 points across)
  const big = sailCloth(sailOnBox({ min: [-50, 40, -1], max: [50, 41, 1] }, { drop: 30 }));
  assert.ok(big.width / big.spacing <= 61);
});

test('the object\'s frame: points kept centred on its box, its base on y = 0, as a placed copy stands', () => {
  const F = objectFrameOf({ min: [1, 2, -3], max: [3, 6, 1] }, { scale: 2 });
  assert.deepEqual(F.toObject([2, 2, -1]), [0, 0, 0]);
  assert.deepEqual(F.toObject([3, 6, 1]), [2, 8, 4]);
  assert.deepEqual(F.toMesh([2, 8, 4]), [3, 6, 1]);
});

test('the frigate rigged so: her shrouds, stays and sheets her own lines, tied to her parts; her fore sails cloth on their yards', () => {
  const E = normalizeEntry(JSON.parse(fs.readFileSync(new URL('../public/library/objects/ships/ships/frigate/entry.json', import.meta.url), 'utf8')));
  const ids = new Set(E.pieces.map((p) => p.id));
  assert.ok(E.lines.length >= 100, `her standing rigging (${E.lines.length})`);
  const kinds = new Set(E.lines.map((l) => l.kind));
  for (const k of ['shroud', 'stay', 'sheet']) assert.ok(kinds.has(k), k);
  for (const l of E.lines) for (const n of l.nodes) assert.ok(n.sail ? E.sails.some((s) => s.id === n.sail) : ids.has(n.part), `${l.id}: its nodes on her parts`);
  assert.deepEqual(E.sails.map((s) => s.id), ['foreCourse', 'foreTopsail', 'foreTopgallant']);
  for (const s of E.sails) assert.deepEqual(s.replaces, ['Fore sails']);
  const yards = E.pieces.find((p) => p.name === 'Fore yards').id;
  assert.ok(E.sails.every((s) => s.part === yards), 'laced to the fore yards');
  assert.equal(E.lines.filter((l) => l.kind === 'sheet' && l.nodes[0].sail).length, 6, 'each fore sail\'s two sheets on its clews');
  // (a shroud from the masthead down to the channel at her side)
  const sh = E.lines.find((l) => l.id === 'fore.shroud.port.0');
  assert.equal(sh.nodes[0].part, E.pieces.find((p) => p.name === 'Masts and bowsprit').id);
  // (placed: her lines on the solver, her sails cloth, the mesh's fore sails hidden and out of her voxels)
  const B = objectLinesBuilt(E);
  assert.equal(B.lines.length, E.lines.length);
  assert.equal(B.cloths.length, 3);
  assert.deepEqual(B.hideParts, ['Fore sails']);
  // (too many to copy into every scene that has her: the library's own are used)
  assert.deepEqual(embeddedLines(E), {});
});
