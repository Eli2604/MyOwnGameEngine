// WP-F (FEAT-170, FEAT-206): every rig file has a Rig workbench item, with the same sections as the others (the volcano,
// the feast, the naval launcher, the catapult, the smithy, the cenote, the climbing gym …); grouped tuning shows under
// one header per group, its keys without the group's name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { installFakeDom } from './fakeDom.js';
import { RIG_FILE_NAMES, ITEM_RIG_FILES, rigFile, rigFileOfItem } from '../src/rig/rigFiles.js';
import { rigFileItems, rigFilesWithoutItem, rigItemGroup, rigTargetForRigItem, rigItemOf, itemOfRig, rigItemRows, RIG_ITEM_PICK } from '../src/rig/rigItems.js';
import { tuningSections, tuningGroupLabel, tuningTable } from '../src/rig/rigTuning.js';
import { RIG_SECTIONS } from '../src/rig/rigWorkbench.js';

const DIR = new URL('../public/examples/rigs/', import.meta.url);
const findAttr = (n, k, v) => (n.getAttribute?.(k) === v ? n : [...(n.children ?? [])].reduce((a, c) => a ?? findAttr(c, k, v), null));
const findAll = (n, k, out = []) => {
  if (n.getAttribute?.(k) != null) out.push(n);
  for (const c of n.children ?? []) findAll(c, k, out);
  return out;
};
const memStorage = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};

test('every rig file in public/examples/rigs has a workbench item (and every rig in it)', () => {
  const files = readdirSync(DIR).filter((f) => f.endsWith('.rig.json')).map((f) => f.replace(/\.rig\.json$/, ''));
  assert.deepEqual([...RIG_FILE_NAMES].sort(), files.sort(), 'the index reads every file of the folder');
  const named = new Set(Object.values(ITEM_RIG_FILES).map(([f]) => f));
  for (const f of files) assert.ok(named.has(f), `${f}.rig.json has no workbench item (index.json items)`);
  assert.deepEqual(rigFilesWithoutItem(), []);
  for (const f of files)
    for (const id of Object.keys(rigFile(f).rigs)) {
      const item = itemOfRig(f, id);
      assert.ok(item, `${f}#${id} has no workbench item`);
      assert.deepEqual([rigFileOfItem(item).file, rigFileOfItem(item).id], [f, id], `${item} opens ${f}#${id}`);
    }
  const G = rigItemGroup();
  assert.equal(G.items.length, rigFileItems().length, 'the Object list has them all');
  assert.ok(G.items.every((x) => x.value.startsWith(RIG_ITEM_PICK)));
  for (const k of ['volcano', 'feast', 'navalLauncher', 'catapult', 'smithy', 'cenote', 'climbGym'])
    assert.ok(G.items.some((x) => x.value === RIG_ITEM_PICK + k), `${k} in the Object list`);
});

test('what the Rig shows for a rig item: its own kind, a stand-in of its kind, its object rigged, else a stand-in of its own', async () => {
  const O = await import('../src/rig/objects.js');
  const o = { forCreature: O.rigTargetForCreature, forEntry: O.rigTargetForEntry, getEntry: () => null };
  assert.deepEqual(rigTargetForRigItem('dragon', o), { kind: 'dragon', bench: 'dragon' });
  const tank = rigTargetForRigItem('tank', o);
  assert.equal(tank.standIn.kind, 'vehicle');
  assert.equal(tank.standIn.pick, 'rig:tank', 'the list shows the rig item picked');
  assert.equal(tank.bench, 'tank');
  assert.equal(rigTargetForRigItem('shark', o).standIn.kind, 'creature');
  const V = rigTargetForRigItem('volcano', o);
  assert.equal(V.kind, 'human');
  assert.equal(V.bench, 'volcano');
  assert.deepEqual(V.standIn.rigItem, { item: 'volcano', file: 'volcano', id: 'volcano', object: null });
  assert.equal(V.standIn.kind, 'rigItem');
  // (an item with a 📦 object the library rigs: that, the workbench kept on its rig)
  const F = rigTargetForRigItem('frigate', { ...o, getEntry: (id) => ({ id, name: 'Frigate', rig: { kind: 'pivots', pivots: [{ name: 'rudder', role: 'rudder' }] } }) });
  assert.equal(F.standIn.kind, 'rigged');
  assert.equal(F.bench, 'frigate');
  assert.equal(rigTargetForRigItem('no-such-item', o), null);
  assert.equal(rigItemOf('smithy').groups.join(','), 'forge,heats,contact,work,danger');
  assert.ok(rigItemRows({ item: 'smithy' }).some((r) => r.label === 'Tuning' && /29 values in 5 groups/.test(r.value)));
});

test('a rig item’s stand-in: its key, its clip on the spot, its sections and its clips', async () => {
  const { standsIn, standInKey, clipMotion, skillRows } = await import('../src/rig/standIn.js');
  const { sectionsFor } = await import('../src/rig/agentPanel.js');
  const { animationGroups } = await import('../src/editor/animations.js');
  const A = { kind: 'rigItem', name: 'Volcano', rigItem: { item: 'volcano', file: 'volcano', id: 'volcano', object: null } };
  assert.ok(standsIn(A));
  assert.equal(standInKey(A), 'rigItem:volcano#volcano');
  assert.deepEqual(clipMotion(A, 'stand'), { anim: 'stand', speed: 0 });
  assert.ok(skillRows(A).some((r) => r.label === 'Rig file' && r.value === 'volcano.rig.json (volcano)'));
  assert.deepEqual(sectionsFor('rigItem'), ['agent', 'anim', 'hit']);
  assert.deepEqual(animationGroups(A)[0].clips.map((c) => c.id), ['stand']);
});

test('grouped tuning: one header per group, its keys without the group’s name; a table of no groups as it was', () => {
  const T = tuningTable({ tuning: { 'rudder.turnRate': { value: 1, unit: 'rad/s' }, 'rudder.max': 0.6, 'fireControl.watch': 3, plain: 2 } });
  const S = tuningSections(T);
  assert.deepEqual(S.map((s) => [s.group, s.label, s.rows.map((r) => r.name)]), [
    ['rudder', 'Rudder', ['turnRate', 'max']],
    ['fireControl', 'Fire control', ['watch']],
    ['', 'Its own', ['plain']],
  ]);
  assert.equal(S[0].rows[0].key, 'rudder.turnRate', 'the row keeps its key (the edit sets it)');
  assert.equal(tuningGroupLabel('heats'), 'Heats');
  assert.deepEqual(tuningSections(tuningTable({ tuning: { a: 1, b: 2 } })).map((s) => [s.group, s.rows.length]), [['', 2]]);
  assert.deepEqual(tuningSections({}), []);
});

test('the workbench on every rig item: the same sections; the smithy’s tuning under its group headers, folded and edited', async () => {
  installFakeDom();
  const { mountRigWorkbenchPanel } = await import('../src/rig/rigWorkbenchPanel.js');
  const storage = memStorage();
  const P = mountRigWorkbenchPanel({ storage, itemId: 'volcano' });
  P.show('animations');
  const ids = RIG_SECTIONS.map((s) => s.id);
  for (const R of rigFileItems()) {
    P.setItem(R.item);
    assert.deepEqual(P.sections().map((s) => s.id), ids, `${R.item}: the same sections`);
    assert.deepEqual([P.fileOf()?.file, P.fileOf()?.id], [R.file, R.id], `${R.item}: its rig file`);
  }
  for (const item of ['volcano', 'feast', 'navalLauncher', 'catapult', 'smithy', 'cenote', 'climbGym']) {
    P.setItem(item);
    for (const s of ids) assert.doesNotThrow(() => P.openSection(s, { quiet: true }), `${item}: ${s}`);
    P.openSection('tuning', { quiet: true });
    assert.equal(findAll(P.panel, 'data-tuning').length, rigItemOf(item).tuning, `${item}: a row a value`);
  }
  P.setItem('smithy');
  P.openSection('tuning', { quiet: true });
  const heads = findAll(P.panel, 'data-tuning-group').map((n) => n.getAttribute('data-tuning-group'));
  assert.deepEqual(heads, ['forge', 'heats', 'contact', 'work', 'danger']);
  const key = Object.keys(tuningTable(rigFile('smithy').rigs.smithy)).find((k) => k.startsWith('heats.'));
  const row = findAttr(P.panel, 'data-tuning', key);
  assert.ok(row, 'its row under Heats');
  assert.equal(row.children[0].textContent, key.slice('heats.'.length), 'named without its group');
  // (a group folded: its rows gone, its header kept)
  findAttr(P.panel, 'data-tuning-group', 'heats').click();
  assert.ok(P.tuningFolded.has('heats'));
  assert.equal(findAttr(P.panel, 'data-tuning', key), null);
  assert.ok(findAttr(P.panel, 'data-tuning-group', 'heats'));
  // (a value edited: by its full key, as before)
  const E = tuningTable(rigFile('smithy').rigs.smithy)[key];
  if (typeof E.value === 'number') {
    P.setTuning(key, E.value);
    assert.equal(P.tuningTable()[key].value, E.value);
  }
});
