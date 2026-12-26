// The assistant's ground tool (FEAT-258, WP-TRACE2: src/editor/assistantGround.js): setRigGround sets the Rig's
// View › Ground (FEAT-246) — the soil, its depth kept in the soil's range, a trace scene — on the open workbench
// (its panel) or on the item kept in this browser; refused for a thing of the water or the sky.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TOOLS, TOOL_GROUPS, pickToolGroups, checkArgs } from '../src/editor/assistantTools.js';
import { AssistantApi } from '../src/editor/assistantApi.js';
import { GC } from '../src/sim/contactImage.js';
import { loadWorkbench, normalizeWorkbenchItem, normalizeGround, toggleView, groundWhyNot } from '../src/rig/rigWorkbench.js';

function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
}
function apiWith(storage) {
  const api = Object.create(AssistantApi.prototype);
  api.listeners = new Set();
  api.o = { storage };
  return api;
}
/** A stand-in for the Rig workbench panel (rig/rigWorkbenchPanel.js): its item, setGround, toggleView, groundWhyNot. */
function fakePanel(id, environment) {
  const it = normalizeWorkbenchItem({ environment }, id);
  return {
    id,
    calls: [],
    curItem: () => it,
    setGround(patch) {
      this.calls.push(patch);
      it.ground = normalizeGround({ ...it.ground, ...patch });
      if ('scene' in patch && !patch.scene) delete it.ground.scene;
    },
    toggleView(part) { it.view = toggleView(it.view, part); },
    groundWhyNot: () => groundWhyNot({ item: id, environment: it.environment }),
  };
}

test('setRigGround: in the table, its own group, its arguments checked, picked by words', () => {
  const T = TOOLS.find((t) => t.name === 'setRigGround');
  assert.ok(T, 'in TOOLS');
  assert.deepEqual(TOOL_GROUPS.ground.tools, ['setRigGround']);
  assert.deepEqual(T.input.properties.soil.enum, Object.keys(GC.soils));
  assert.deepEqual(checkArgs(T.input, { soil: 'mud', depth: 0.2 }), []);
  assert.ok(checkArgs(T.input, { soil: 'lava' }).length, 'an unknown soil refused by the schema');
  assert.ok(pickToolGroups('make the snow under the horse 40 cm deep').includes('ground'));
});

test('setRigGround on the open Rig: the panel sets the soil and depth, View › Ground on', async () => {
  const prev = globalThis.__rigWorkbenchPanel;
  const P = fakePanel('horse');
  globalThis.__rigWorkbenchPanel = P;
  try {
    const api = apiWith(fakeStorage());
    const r = await api.call('setRigGround', { soil: 'snow', depth: 0.4 });
    assert.equal(r.error, undefined, r.error);
    assert.equal(r.live, true);
    assert.equal(r.view, true, 'View › Ground turned on');
    assert.equal(r.soil, 'snow');
    assert.equal(r.depth, 0.4);
    assert.equal(P.curItem().ground.depth, 0.4);
    // (a new soil without a depth: that soil's own; a depth past its range: kept in it)
    const m = await api.call('setRigGround', { soil: 'mud' });
    assert.equal(m.depth, GC.soils.mud.depth);
    const deep = await api.call('setRigGround', { depth: 5 });
    assert.equal(deep.depth, GC.soils.mud.max, 'kept in the soil’s range');
    const sc = await api.call('setRigGround', { scene: 'horseCart' });
    assert.equal(sc.scene, 'horseCart');
    const none = await api.call('setRigGround', { scene: '' });
    assert.equal(none.scene, undefined, 'the scene taken away');
    // (a thing of the water: refused, nothing set)
    globalThis.__rigWorkbenchPanel = fakePanel('boat');
    const b = await api.call('setRigGround', { soil: 'sand' });
    assert.equal(b.done, false);
    assert.match(b.why, /water/);
    assert.equal(globalThis.__rigWorkbenchPanel.calls.length, 0);
  } finally {
    globalThis.__rigWorkbenchPanel = prev;
  }
});

test('setRigGround without the Rig open: the item kept in this browser, read when the Rig opens it', async () => {
  const prev = globalThis.__rigWorkbenchPanel;
  globalThis.__rigWorkbenchPanel = undefined;
  try {
    const storage = fakeStorage();
    const api = apiWith(storage);
    const no = await api.call('setRigGround', { soil: 'mud' });
    assert.equal(no.done, false, 'no item, no Rig: says so');
    const r = await api.call('setRigGround', { item: 'tank', soil: 'mud', depth: 0.3 });
    assert.equal(r.live, false);
    const kept = loadWorkbench(storage).tank;
    assert.deepEqual(kept.ground, { soil: 'mud', depth: 0.3 });
    assert.equal(kept.view.ground, true);
    const off = await api.call('setRigGround', { item: 'tank', depth: 0.1, show: false });
    assert.equal(loadWorkbench(storage).tank.ground.depth, 0.1);
    assert.equal(off.view, true, 'show: false leaves the view as it was');
    const jet = await api.call('setRigGround', { item: 'jet', soil: 'snow' });
    assert.equal(jet.done, false);
    assert.match(jet.why, /flies/);
    assert.equal(loadWorkbench(storage).jet, undefined, 'nothing kept for it');
    const bad = await api.call('setRigGround', { item: 'tank', soil: 'lava' });
    assert.ok(bad.error, 'an unknown soil refused');
  } finally {
    globalThis.__rigWorkbenchPanel = prev;
  }
});
