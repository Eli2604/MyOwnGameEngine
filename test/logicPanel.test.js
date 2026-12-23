import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';

// The Game logic pane (FEAT-152, WP-G: editor/logicPanel.js): the scene's rules and scripts edited by
// hand, checked as they are typed, each save one undo step; and what they do while the game plays.

installFakeDom();
const { mountLogicPanel, ruleTemplate, scriptId, SCRIPT_TEMPLATE } = await import('../src/editor/logicPanel.js');
const { checkRules, TRIGGERS } = await import('../src/logic/rules.js');
const { checkScript } = await import('../src/logic/scriptHost.js');

function setup(logic, debug = null) {
  const scene = { logic };
  const undo = [];
  const root = document.createElement('div');
  const ui = mountLogicPanel(root, {
    get: () => scene.logic,
    edit: (fn) => {
      undo.push(JSON.stringify(scene.logic ?? null));
      scene.logic ??= { rules: [], scripts: [] };
      scene.logic.rules ??= [];
      scene.logic.scripts ??= [];
      fn(scene.logic);
    },
    debug: () => debug,
  });
  const q = (sel) => root.querySelector(sel);
  const type = (sel, text) => {
    const t = q(sel);
    t.value = text;
    t.dispatch('input');
  };
  return { scene, undo, root, ui, q, type };
}

test('logic pane: templates check', () => {
  for (const t of TRIGGERS) assert.deepEqual(checkRules([ruleTemplate(t, [])]), [], t);
  assert.ok(checkScript(SCRIPT_TEMPLATE).ok);
  assert.equal(ruleTemplate('event', [{ id: 'rule2' }]).id, 'rule3');
  assert.equal(scriptId([{ id: 'script1' }]), 'script2');
});

test('logic pane: an empty scene; a rule added, checked as typed, saved as one undo step', () => {
  const { scene, undo, root, ui, q, type } = setup(undefined);
  assert.match(root.textContent, /No rules yet/);
  assert.match(root.textContent, /No scripts yet/);
  q('[data-id="trigger"]').value = 'every';
  q('[data-act="addRule"]').click();
  assert.ok(q('[data-id="ruleGraph"]')); // (nodes first)
  q('[data-act="ruleMode"]').click(); // (the JSON: advanced)
  assert.equal(undo.length, 0); // (opened, not saved)
  assert.match(q('[data-id="ruleText"]').value, /"every": 5/);
  assert.match(q('[data-id="ruleCheck"]').textContent, /✓ rule1: every 5 s → say/);
  type('[data-id="ruleText"]', '{ "id": "rule1", "on": { "every": 5 }, "do": [{ "frobnicate": 1 }] }');
  assert.ok(q('[data-act="saveRule"]').disabled);
  assert.match(q('[data-id="ruleCheck"]').className, /bad/);
  assert.equal(ui.saveRule(), false);
  type('[data-id="ruleText"]', '{ "id": "rule1", "on": { "every": 5 }, "do": [{ "set": { "add": { "ticks": 1 } } }] }');
  assert.ok(!q('[data-act="saveRule"]').disabled);
  q('[data-act="saveRule"]').click();
  assert.equal(undo.length, 1);
  assert.deepEqual(scene.logic.rules, [{ id: 'rule1', on: { every: 5 }, do: [{ set: { add: { ticks: 1 } } }] }]);
  assert.equal(ui.open(), null);
  assert.ok(q('[data-rule="rule1"]'));
});

test('logic pane: a rule edited, its id kept unique, switched off, deleted', () => {
  const { scene, undo, q, type } = setup({ rules: [{ id: 'a', on: { start: true }, do: [{ say: 'hi' }] }, { id: 'b', on: { event: 'x' }, do: [{ say: 'x' }] }], scripts: [] });
  q('[data-rule="a"]').querySelector('[data-act="editRule"]').click();
  q('[data-act="ruleMode"]').click();
  type('[data-id="ruleText"]', '{ "id": "b", "on": { "start": true }, "do": [] }');
  assert.match(q('[data-id="ruleCheck"]').textContent, /used by another rule/);
  type('[data-id="ruleText"]', '{ "id": "a", "on": { "start": true }, "do": [{ "say": "hello" }] }');
  q('[data-act="saveRule"]').click();
  assert.equal(scene.logic.rules[0].do[0].say, 'hello');
  assert.equal(scene.logic.rules.length, 2);
  const box = q('[data-rule="b"]').querySelector('input');
  box.checked = false;
  box.dispatch('change');
  assert.equal(scene.logic.rules[1].enabled, false);
  q('[data-rule="b"]').querySelector('[data-act="deleteRule"]').click();
  assert.deepEqual(scene.logic.rules.map((r) => r.id), ['a']);
  assert.equal(undo.length, 3);
});

test('logic pane: a rule as nodes: shown as chips, edited in the graph (palette, fields, id), saved unchanged as the same JSON', () => {
  const r0 = { id: 'g', name: 'Gate', on: { event: 'doorOpen', match: { name: 'gate' } }, if: { flag: 'armed' }, do: [{ say: 'hi' }, { set: { add: { n: 1 } } }], cooldown: 2 };
  const { scene, undo, q, root } = setup({ rules: [JSON.parse(JSON.stringify(r0))], scripts: [] });
  const row = q('[data-rule="g"]');
  assert.deepEqual(row.querySelectorAll('.chip').map((c) => c.textContent), ['on doorOpen', '{"flag":"armed"}', 'say hi', 'set {"add":{"n":1}}']);
  row.querySelector('[data-act="editRule"]').click();
  const graph = q('[data-id="ruleGraph"]');
  assert.equal(graph.querySelectorAll('.ngNode').length, 4);
  assert.equal(graph.querySelectorAll('.ngWire').length, 3);
  assert.match(q('[data-id="ruleCheck"]').textContent, /✓ Gate: on doorOpen/);
  // (saved unchanged: the same JSON, key for key)
  q('[data-act="saveRule"]').click();
  assert.equal(JSON.stringify(scene.logic.rules[0]), JSON.stringify(r0));
  // (a Say from the palette, its text typed in place, the trigger's event changed, a new id)
  q('[data-rule="g"]').querySelector('[data-act="editRule"]').click();
  q('[data-ng-add="Say"]').click();
  const nodes = q('[data-id="ruleGraph"]').querySelectorAll('.ngNode');
  const last = nodes.at(-1);
  const v = last.querySelector('[data-id="actionValue"]');
  v.value = 'bye';
  v.dispatch('input');
  const ev = nodes[0].querySelector('[data-id="triggerValue"]');
  ev.value = 'gateClosed';
  ev.dispatch('input');
  const cond = nodes[1].querySelector('[data-id="condValue"]');
  cond.value = '{ bad json';
  cond.dispatch('input');
  assert.match(cond.className, /bad/);
  cond.value = '{"counter":"n","below":3}';
  cond.dispatch('input');
  const id = q('[data-id="ruleId"]');
  id.value = 'g2';
  id.dispatch('input');
  q('[data-act="saveRule"]').click();
  const r = scene.logic.rules[0];
  assert.equal(r.id, 'g2');
  assert.equal(r.on.event, 'gateClosed');
  assert.deepEqual(r.if, { counter: 'n', below: 3 });
  assert.deepEqual(r.do.at(-1), { say: 'bye' });
  assert.equal(r.cooldown, 2);
  assert.equal(scene.logic.rules.length, 1);
  assert.equal(undo.length, 2);
  // (the JSON view and back: the same nodes)
  q('[data-rule="g2"]').querySelector('[data-act="editRule"]').click();
  q('[data-act="ruleMode"]').click();
  assert.match(q('[data-id="ruleText"]').value, /"gateClosed"/);
  q('[data-act="ruleMode"]').click();
  assert.equal(q('[data-id="ruleGraph"]').querySelectorAll('.ngNode').length, 5);
  assert.ok(root.textContent.includes('Condition'));
});

test('logic pane: a script added from the example, checked as typed (refused words), saved with its target; Tab indents', () => {
  const { scene, q, type, ui } = setup({ rules: [], scripts: [] });
  q('[data-act="addScript"]').click();
  assert.match(q('[data-id="scriptCheck"]').textContent, /checks/);
  type('[data-id="scriptText"]', `eval('1')`);
  assert.match(q('[data-id="scriptCheck"]').textContent, /"eval" is not allowed/);
  assert.equal(ui.saveScript(), false);
  type('[data-id="scriptText"]', `on('x', () => {`);
  assert.match(q('[data-id="scriptCheck"]').textContent, /SyntaxError/);
  type('[data-id="scriptText"]', `on('x', () => add('n'));`);
  const name = q('[data-id="scriptName"]');
  name.value = 'Counter';
  name.dispatch('input');
  const tk = q('[data-id="targetKind"]');
  tk.value = 'agent';
  tk.dispatch('change');
  const tn = q('[data-id="targetName"]');
  tn.value = 'Gate guard';
  tn.dispatch('input');
  const ta = q('[data-id="scriptText"]');
  ta.selectionStart = ta.selectionEnd = 0;
  ta.dispatch('keydown', { key: 'Tab' });
  assert.equal(ta.value, `  on('x', () => add('n'));`);
  q('[data-act="saveScript"]').click();
  assert.deepEqual(scene.logic.scripts, [{ id: 'script1', name: 'Counter', target: { agent: 'Gate guard' }, source: `  on('x', () => add('n'));` }]);
  assert.match(q('[data-script="script1"]').textContent, /Counter · agent Gate guard/);
  // (the scene's script time limit: kept in range, saved in the logic)
  assert.equal(q('[data-id="limitMs"]').getAttribute('value'), '1000');
  const lim = q('[data-id="limitMs"]');
  lim.value = '99999';
  lim.dispatch('change');
  assert.equal(scene.logic.limitMs, 10000);
  q('[data-script="script1"]').querySelector('[data-act="deleteScript"]').click();
  assert.deepEqual(scene.logic.scripts, []);
});

test('logic pane: while playing, the rules fired, the scripts state (a stopped one in red), flags, errors; changes elsewhere shown', () => {
  const debug = {
    t: 12.5,
    sandbox: 'worker',
    flags: { open: true },
    counters: { score: 3 },
    rules: [{ id: 'a', fired: 2, last: 10.1, off: false }],
    scripts: [{ id: 's', name: 's', on: true, version: 1, handlers: ['boom'], timers: 0, stopped: 'stopped: did not finish in 1000 ms (a step): an endless loop?', errors: 0 }],
    trace: [{ t: 10.1, rule: 'a', on: 'doorOpen' }],
    errors: [{ t: 11, script: 's', where: 'step', message: 'stopped: did not finish in 1000 ms (a step): an endless loop?' }],
  };
  const { scene, root, ui, q } = setup({ rules: [{ id: 'a', on: { event: 'doorOpen' }, do: [{ say: 'hi' }] }], scripts: [{ id: 's', source: `on('boom', () => { for (;;) {} });` }] }, debug);
  assert.match(q('[data-rule="a"]').textContent, /fired 2 · 10.1 s/);
  const st = q('[data-script="s"]').querySelector('[data-id="scriptState"]');
  assert.match(st.textContent, /did not finish/);
  assert.match(st.className, /bad/);
  assert.match(root.textContent, /Playing · 12.5 s · scripts in a worker/);
  assert.match(root.textContent, /open = true/);
  assert.match(root.textContent, /score = 3/);
  assert.ok(q('[data-id="error"]'));
  // (the play view anew on a tick: the fires counted on)
  debug.rules[0].fired = 3;
  ui.tick();
  assert.match(q('[data-rule="a"]').textContent, /fired 3/);
  // (the assistant or an undo changed the logic: the lists anew on the next tick)
  scene.logic.rules.push({ id: 'z', on: { start: true }, do: [] });
  ui.tick();
  assert.ok(q('[data-rule="z"]'));
});
