// Events that leave a result (request 2026-12-16): the object disappears when the animation ends
// and properties of another object or the agent are updated — pickups such as a health crate (+health)
// or a power upgrade (+power), capped by the agent's maximums.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import {
  normalizeRigDef, normalizeRigEvent, normalizeRigResult, applyRigResult, rigResultText,
  rigHealthCrateExample, rigPowerUpExample, rigEventPresets, dueRigEvents, loadRigEvents,
} from '../src/rig/rigEvents.js';
import { OBJECT_EXAMPLES } from '../src/objects/examples.js';
import { saveDesign } from '../src/objects/library.js';
import { ModelStore } from '../src/editor/modelStore.js';
import { mountRigEventsPanel } from '../src/rig/rigEventsPanel.js';

const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};

test('an event result: the object disappears and properties on the other object change (numeric deltas)', () => {
  assert.equal(normalizeRigResult({}), undefined);
  assert.equal(normalizeRigResult({ updates: { health: 'x' } }), undefined);
  const R = normalizeRigResult({ hideSelf: true, target: 'agent', updates: { health: 25, power: 15, bad: 'no' } });
  assert.deepEqual(R, { hideSelf: true, target: 'agent', updates: { health: 25, power: 15 } });
  assert.equal(rigResultText(R), 'it disappears; on agent; health +25, power +15');
  assert.equal(rigResultText({ hideSelf: true }), 'it disappears');
  // the event keeps its result (normalized)
  const E = normalizeRigEvent({ name: 'Pickup', trigger: 'press', when: { key: 'E' }, action: { animation: 'a' }, result: { hideSelf: true, target: 'agent', updates: { health: 25 } } });
  assert.deepEqual(E.result, { hideSelf: true, target: 'agent', updates: { health: 25 } });
});
// (the action must name an animation: add one through a def)
test('applying a result adds to the agent properties and caps them by maxHealth / maxPower', () => {
  const agent = { health: 90, maxHealth: 100, power: 4, maxPower: 20 };
  const r = applyRigResult({ hideSelf: true, target: 'agent', updates: { health: 25, power: 15 } }, agent);
  assert.equal(r.selfDisappears, true, 'the pickup object disappears');
  assert.equal(r.target, 'agent');
  assert.equal(r.agent.health, 100, 'health capped at maxHealth');
  assert.equal(r.agent.power, 19);
  assert.deepEqual(r.changes.find((c) => c.property === 'health'), { property: 'health', before: 90, after: 100, capped: true });
  assert.deepEqual(r.changes.find((c) => c.property === 'power'), { property: 'power', before: 4, after: 19, capped: false });
  assert.equal(agent.health, 90, 'the input agent is not changed');
  // without a cap it just adds; a negative delta lowers and never goes under 0
  const r2 = applyRigResult({ target: 'agent', updates: { power: 100, health: -500 } }, { health: 40, power: 0 });
  assert.equal(r2.agent.power, 100);
  assert.equal(r2.agent.health, 0);
  assert.equal(r2.selfDisappears, false);
});

test('health crate and power upgrade presets: E or walking in plays the pickup, hides the pickup, updates the agent; files match', () => {
  const presets = rigEventPresets();
  assert.ok(presets.healthCrate && presets.powerUp);
  const H = rigHealthCrateExample();
  const P = rigPowerUpExample();
  assert.equal(H.object, 'props/pickups/health-crate');
  assert.equal(P.object, 'props/pickups/power-cell');
  const due = dueRigEvents(H, { keys: ['E'] });
  assert.equal(due.length, 1);
  assert.equal(due[0].animation.clip, 'pickup');
  assert.deepEqual(due[0].event.result, { hideSelf: true, target: 'agent', updates: { health: 25 } });
  const touch = dueRigEvents(H, { inArea: () => true });
  assert.equal(touch.length, 1);
  assert.equal(touch[0].event.trigger, 'enterArea');
  assert.equal(touch[0].event.result.hideSelf, true);
  const pDue = dueRigEvents(P, { keys: ['E'] });
  assert.equal(pDue[0].event.result.updates.power, 15);
  assert.equal(pDue[0].event.result.hideSelf, true);

  for (const [file, fn] of [['health-crate', rigHealthCrateExample], ['power-up', rigPowerUpExample]]) {
    const json = JSON.parse(readFileSync(new URL(`../public/examples/rigs/${file}.rig.json`, import.meta.url), 'utf8'));
    const id = Object.keys(json.rigs)[0];
    assert.deepEqual(normalizeRigDef(json.rigs[id]), fn(), file);
  }
});

test('the health crate and power cell are objects of pieces, tagged pickup', async () => {
  const S = new ModelStore();
  for (const [id, tags, pieces] of [['props/pickups/health-crate', ['health', 'pickup'], ['Crate', 'Cross']], ['props/pickups/power-cell', ['power', 'pickup'], ['Cap', 'Cell']]]) {
    const X = OBJECT_EXAMPLES.find((e) => e.id === id);
    assert.ok(X, id);
    const E = await saveDesign(S, X.mesh(), { name: X.name, tags: X.tags });
    assert.ok(tags.every((t) => E.tags.includes(t)), `${id}: ${E.tags}`);
    assert.deepEqual(E.pieces.map((p) => p.name).sort(), pieces);
  }
});

test('the events panel edits a pickup’s result (disappears, updates on the agent) and saves it', () => {
  installFakeDom();
  const S = memStorage();
  const host = document.createElement('div');
  document.body.append(host);
  const P = mountRigEventsPanel({ host, storage: S });
  P.openPreset('healthCrate');
  assert.equal(P.id, 'healthCrate');
  const ev = loadRigEvents(S).healthCrate.events.find((e) => e.id === 'event-pickup');
  assert.equal(ev.result.hideSelf, true);
  assert.equal(ev.result.updates.health, 25);
  P.updateEvent(ev.id, { result: { ...ev.result, hideSelf: false, updates: { health: 40, power: 5 }, target: 'hero' } });
  const back = loadRigEvents(S).healthCrate.events.find((e) => e.id === 'event-pickup').result;
  assert.deepEqual(back, { target: 'hero', updates: { health: 40, power: 5 } });
  const testStatus = P.testEvent(ev.id);
  assert.match(testStatus, /plays Agent picks it up/);
  P.openPreset('powerUp');
  assert.equal(loadRigEvents(S).powerUp.events[0].result.updates.power, 15);
});
