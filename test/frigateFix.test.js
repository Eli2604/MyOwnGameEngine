// WP-FRIGATEFIX (round 482, FEAT-491): after the frigate's hull became library files (WP-PLACEPARTS6) the frigate
// zone showed her hull but not the slip hull on the stocks, nor her crew or the yard's men, nor her furled sails. Here,
// with her library files read late as a page reads them (not at once): the yard at work builds the slip hull's frames
// and its men; once her files are in her hull is fitted, her crew built and posed, her sails furled on their yards,
// all of it shown; and in a page her files are asked for as render/frigate.js loads (built whole, not bare and again).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SCENARIOS, cloneScene, zoneScene } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { PropsRenderer } from '../src/render/props.js';
import { FrigateDrawing } from '../src/render/frigate.js';
import { ShipyardDrawing } from '../src/render/shipyardDrawing.js';

const STEPS = 400; // sim steps (20 s at 20 Hz): the yard at work, her crew mustered
const LATE_FROM = 40; // the step her library files come in at (read late, as a page reads them)

/** Every object up to the root shown. */
const shown = (o) => {
  for (let p = o; p; p = p.parent) if (!p.visible) return false;
  return true;
};
const tris = (d) => d.meshes.reduce((n, m) => n + (m.geometry.index?.count ?? m.geometry.attributes.position?.count ?? 0) * (m.count ?? 1), 0) / 3;

// (the zone as a page builds it: her library files not read at once while `late`; render/fileModels.js reads them in node
// with readFileSync, and a page fetches them: here that read fails till LATE_FROM, and they are read again then)
const getBuiltin = process.getBuiltinModule.bind(process);
let late = true;
let lateHits = 0;
process.getBuiltinModule = (id) => {
  const M = getBuiltin(id);
  if (id !== 'node:fs' && id !== 'fs') return M;
  return new Proxy(M, {
    get(t, k) {
      if (k !== 'readFileSync') return t[k];
      return (p, ...a) => {
        if (late && String(p?.href ?? p).includes('library/objects') && new Error().stack.includes('fileModels')) {
          lateHits++;
          throw new Error('read late (as a page)');
        }
        return t.readFileSync(p, ...a);
      };
    },
  });
};

const sim = createSimulation(zoneScene(cloneScene(SCENARIOS.fantasy), 'frigate'));
const R = new PropsRenderer(new THREE.Scene());
R.setWorld(sim.world);
const frigates = R.drawings.filter((d) => d instanceof FrigateDrawing);
const yards = R.drawings.filter((d) => d instanceof ShipyardDrawing);
const bareAtFirst = frigates.map((d) => d.hullBare);
const rigBareAtFirst = frigates.map((d) => d.rigBare);
const errors = [];
for (let k = 0; k < STEPS; k++) {
  if (k === LATE_FROM) late = false;
  sim.step(sim.dt);
  for (const d of R.drawings)
    try {
      d.update(sim.dt);
    } catch (e) {
      errors.push(`${d.constructor.name}: ${e.stack}`);
    }
  if (k % 20 === 0) await new Promise((r) => setTimeout(r, 5));
}
process.getBuiltinModule = getBuiltin;

test('the zone was built with her files read late (as a page reads them), and nothing threw in its updates', () => {
  assert.equal(frigates.length, 2, 'the Spanish and the British frigate');
  assert.equal(yards.length, 1, 'the shipyard');
  assert.ok(lateHits > 0 && bareAtFirst.some(Boolean), 'her files were not in when she was built');
  assert.ok(rigBareAtFirst.some(Boolean), 'her rig\'s files neither (WP-PLACEPARTS8)');
  assert.deepEqual(errors, []);
});

test('the docks with the yard at work build the slip hull\'s frames, and the yard\'s men', () => {
  const Y = yards[0];
  assert.ok(Y.pr.yard, 'the yard at work (the sim\'s)');
  assert.ok(Y.slip, 'the slip hull built');
  assert.ok(Y.slip.d.meshes.length > 0 && tris(Y.slip.d) > 100, `the slip hull's frames drawn (${tris(Y.slip.d)} triangles)`);
  assert.ok(shown(Y.slip.d.group) && Y.group.children.includes(Y.slip.d.group), 'the slip hull shown, in the yard');
  assert.ok(Y.crew && Y.crew.crew?.men?.length > 0, 'the yard\'s men');
});

test('once her files are in, the frigate\'s hull is fitted, her crew built and her sails furled on their yards', () => {
  for (const d of frigates) {
    const who = d.pr.params?.nation ?? d.seed;
    assert.ok(d.partsFitted && !d.hullBare, `${who}: her hull fitted`);
    assert.ok(d.hull.parts.list.length > 1000, `${who}: her hull's parts`);
    assert.ok(d.group.children.includes(d.hull.group) && shown(d.hull.group), `${who}: her hull shown`);
    assert.equal(d.group.children.indexOf(d.hull.group), 0, `${who}: her hull drawn first among her children, as built`);
    assert.ok(d._sim, `${who}: tied to her sim`);
    assert.ok(d._crew && d._crew.crew?.men?.length > 0, `${who}: her crew built`);
    assert.ok(shown(d._crew.group), `${who}: her crew shown`);
    assert.ok(shown(d.sailMesh), `${who}: her sails shown`);
    // (her rig's files read late too, WP-PLACEPARTS8: built bare, fitted with her other files; drawn as one built with them in)
    assert.ok(!d.rigBare, `${who}: her rig fitted`);
    const mast = d.rig.children.find((m) => m.name === 'frigate:rig:shipMast');
    assert.ok(mast && shown(mast) && mast.geometry.attributes.position.count > 1000, `${who}: her masts drawn`);
    for (const m of [d.yards, d.blocks, d.deadeyeMesh]) assert.ok(m.geometry.attributes.position.count > 0, `${who}: ${m.name} shaped`);
    const whole = new FrigateDrawing({ ...d.pr }, null);
    assert.ok(!whole.rigBare);
    for (const key of whole.still.by.keys()) {
      const A = whole.rig.children.find((m) => m.name === `frigate:rig:${key}`), B = d.rig.children.find((m) => m.name === `frigate:rig:${key}`);
      assert.deepEqual([...B.geometry.attributes.position.array], [...A.geometry.attributes.position.array], `${who}: her ${key} where it is built whole`);
      assert.deepEqual([...B.geometry.attributes.color.array], [...A.geometry.attributes.color.array], `${who}: her ${key}'s tints as built whole`);
    }
  }
  const spain = frigates.find((d) => d.pr.params?.sails === 'furled');
  assert.ok(spain, 'the frigate at anchor, her sails furled');
  // (a sail near is its net's sheet, render/frigateSail.js drawNets, its place in the far mesh folded away; else
  // furled in the far mesh: a square sail rolled on its yard)
  const P = spain.sailMesh.geometry.attributes.position.array;
  const sheets = [...(spain.sheets?.cloths.values() ?? [])];
  let rolled = 0;
  for (const [id, s] of Object.entries(spain.sails)) {
    if (s.hidden || s.asNet) continue;
    assert.ok(s.set < 0.05, `${id} furled (${s.set})`);
    const Y = s.sail.kind === 'square' ? spain.L.yards[s.sail.yard] : null;
    const y = Y ? (spain.yardState[s.sail.yard]?.y ?? Y.y) : null;
    for (let i = s.start * 3, e = (s.start + s.nu * s.nv) * 3; i < e; i += 3) {
      assert.ok(Number.isFinite(P[i]) && Number.isFinite(P[i + 1]) && Number.isFinite(P[i + 2]), `${id}: its points finite`);
      if (Y) assert.ok(Math.abs(P[i + 1] - y) < 1.5, `${id}: rolled on its yard (${P[i + 1]} by ${y})`);
    }
    if (Y) rolled++;
  }
  const nets = Object.values(spain.sails).filter((s) => s.asNet).length;
  assert.ok(rolled + nets >= 7, `her square sails drawn: ${rolled} rolled on their yards, ${nets} as their nets' sheets`);
  for (const C of sheets) {
    assert.ok(C.mesh.geometry.attributes.position.count > 0 && shown(C.mesh), 'a sail\'s sheet drawn and shown');
    const a = C.mesh.geometry.attributes.position.array;
    for (let i = 0; i < a.length; i++) assert.ok(Number.isFinite(a[i]), 'its points finite');
  }
  assert.equal(sheets.length, nets, 'a sheet for each sail drawn as its net');
});

test('in a page her fittings\', hull\'s and rig\'s files are asked for as render/frigate.js loads', async () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'window');
  globalThis.window = globalThis.window ?? globalThis;
  try {
    const M = await import('../src/render/frigate.js?page');
    for (let i = 0; i < 200 && !M.frigatePartsReady(); i++) await new Promise((r) => setTimeout(r, 25));
    assert.ok(M.frigatePartsReady() && !M.frigatePartsFailed(), 'her fittings\' files read without a frigate drawn');
    const { frigateHullFiles, frigateRigFiles } = await import('../src/render/frigateHull.js');
    assert.ok(frigateHullFiles({}), 'her default seed\'s hull files read');
    assert.ok(frigateRigFiles(), 'her rig\'s files read (WP-PLACEPARTS8)');
  } finally {
    if (had) Object.defineProperty(globalThis, 'window', had);
    else delete globalThis.window;
  }
});
