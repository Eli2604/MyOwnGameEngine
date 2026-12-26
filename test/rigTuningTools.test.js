import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rigTuningMethods, rigTuningPlans, tuningTarget } from '../src/rig/rigTuningTools.js';
import { tuned } from '../src/rig/rigTuning.js';
import { TOOLS, pickToolGroups } from '../src/editor/assistantTools.js';

// FEAT-247 (3): the assistant reads and sets any rig number (the workbench's Tuning), sail.gustPeak among them
test('getRigTuning reads a rig file’s numbers; setRigTuning sets one within its range, live, and resets', () => {
  const T = { lib: {}, o: { storage: null } };
  const get = (a) => rigTuningMethods.getRigTuning.call({ lib: T.lib, o: T.o }, a);
  const g = get({ rig: 'frigate', query: 'gustPeak' });
  assert.equal(g.rig, 'frigate');
  const row = g.rows.find((r) => r.key === 'sail.gustPeak');
  assert.ok(row && typeof row.value === 'number', JSON.stringify(g).slice(0, 200));
  const live = tuned('frigate#frigate', {}, { group: 'sail' });
  const r = rigTuningPlans.setRigTuning({ rig: 'frigate', key: 'sail.gustPeak', value: row.value + 1 }, T);
  assert.match(r.summary, /sail\.gustPeak = /);
  assert.equal(T.lib.frigate.tuning['sail.gustPeak'].value, row.value + 1);
  assert.equal(get({ rig: 'frigate', group: 'sail' }).rows.find((x) => x.key === 'sail.gustPeak').value, row.value + 1);
  r.afterApply();
  assert.equal(live.gustPeak, row.value + 1, 'the drivers’ table set again (live)');
  rigTuningPlans.setRigTuning({ rig: 'frigate', values: { 'sail.gustPeak': -5 } }, T);
  assert.equal(T.lib.frigate.tuning['sail.gustPeak'].value, 0, 'kept within its range (min 0)');
  assert.throws(() => rigTuningPlans.setRigTuning({ rig: 'frigate', key: 'sail.nope', value: 1 }, T), /No tuning/);
  const z = rigTuningPlans.setRigTuning({ rig: 'frigate', reset: true }, T);
  z.afterApply();
  assert.equal(T.lib.frigate.tuning, undefined);
  assert.equal(live.gustPeak, row.value);
});

test('a rig named by its item, its file#rig or its file; the tools listed and picked by their words', () => {
  assert.equal(tuningTarget('frigate#frigate').key, 'frigate');
  assert.equal(tuningTarget('cranes#stsCrane').id, 'stsCrane');
  assert.equal(tuningTarget('nope#none'), null);
  assert.ok(TOOLS.some((t) => t.name === 'getRigTuning') && TOOLS.some((t) => t.name === 'setRigTuning'));
  assert.ok(pickToolGroups('set the frigate’s sail.gustPeak to 5').includes('tuning'));
  assert.ok(pickToolGroups('tune the crane’s hoist speed').includes('tuning'));
});
