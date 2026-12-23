import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import { TOOLS, TOOL_GROUPS, pickToolGroups, checkArgs, toolNamed } from '../src/editor/assistantTools.js';
import { LOGIC_TOOL_NAMES } from '../src/logic/logicTools.js';
import { toSceneFile, readSceneFile, sceneFileText } from '../src/editor/sceneFile.js';

// The assistant's tools for the game logic (FEAT-152: src/logic/logicTools.js): the scene's rules and
// scripts read, checked, set and deleted, each edit previewed then applied as one undo step; refused
// with what is wrong when it does not check. The logic saved with the scene file.

installFakeDom();
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), get length() { return m.size; } };
}
globalThis.localStorage ??= memory();

async function makeApi() {
  const { Editor } = await import('../src/editor/editor.js');
  const { defaultWeather } = await import('../src/sim/weather.js');
  let S = { name: 'Logic test', world: { size: [40, 6, 40], h: 0.25, ground: 'soil' }, objects: [] };
  let W = { ...defaultWeather(), time: 12 };
  const ctx = {
    get scene() {
      return S;
    },
    weather: () => W,
    weatherHere: () => W,
    applyWeather() {},
    load(d) {
      W = Object.assign(defaultWeather(), d.weather ?? {});
      delete d.weather;
      S = d;
    },
    restart() {},
    state: { running: true, timeScale: 1 },
    view: {},
    sim: { world: { events: [], time: 0, enemies: [] } },
    place: () => S,
  };
  const ed = Object.create(Editor.prototype);
  Object.assign(ed, { ctx, sel: -1, undo: [], redo: [], mode: 'edit', terrainMode: { quickRestore: () => false, k: -1 }, select(i) { ed.sel = i; }, async setMode(m) { ed.mode = m; }, rebuild() {} });
  const { AssistantApi } = await import('../src/editor/assistantApi.js');
  return { ed, api: new AssistantApi(ed, { storage: memory() }) };
}

test('logic tools: in the table, in their own group, called for by their words', () => {
  for (const n of LOGIC_TOOL_NAMES) assert.ok(toolNamed(n), n);
  assert.deepEqual(TOOL_GROUPS.logic.tools, LOGIC_TOOL_NAMES);
  assert.ok(pickToolGroups('add a game rule: when the gate opens say hello').includes('logic'));
  assert.ok(pickToolGroups('write a javascript script that counts kills').includes('logic'));
  assert.deepEqual(checkArgs(toolNamed('setLogicRule').input, { rule: { id: 'x' }, apply: true }), []);
  assert.ok(TOOLS.filter((t) => LOGIC_TOOL_NAMES.includes(t.name)).every((t) => t.kind !== 'edit' || t.input.properties.apply));
});

test('logic tools: set, preview, apply (one undo step), refuse what does not check, delete; saved in the scene file', async () => {
  const { ed, api } = await makeApi();
  const rule = { id: 'gate', on: { event: 'doorOpen', match: { name: 'gate' } }, do: [{ say: 'The gate opens' }, { set: { add: { opened: 1 } } }] };
  const p = await api.call('setLogicRule', { rule });
  assert.ok(p.preview, p.error);
  assert.equal(ed.ctx.scene.logic, undefined, 'a preview changes nothing');
  const r = await api.call('setLogicRule', { rule, apply: true });
  assert.ok(r.applied, r.error);
  assert.equal(ed.ctx.scene.logic.rules[0].id, 'gate');
  assert.equal(ed.undo.length, 1);
  const bad = await api.call('setLogicRule', { rule: { id: 'b', on: { nope: 1 }, do: [{ explode: true }] }, apply: true });
  assert.match(bad.error, /does not check: .*on: one of.*explode/);
  const s = await api.call('setLogicScript', { id: 'count', source: `on('enemyDown', () => { add('kills'); if (counter('kills') === 3) say('Three down'); });`, apply: true });
  assert.ok(s.applied, s.error);
  const badS = await api.call('setLogicScript', { id: 'evil', source: `eval('1')`, apply: true });
  assert.match(badS.error, /eval/);
  const syn = await api.call('setLogicScript', { id: 'broken', source: `on('x', () => {`, apply: true });
  assert.match(syn.error, /SyntaxError/);
  const list = await api.call('listLogic', {});
  assert.equal(list.rules.length, 1);
  assert.match(list.rules[0].text, /on doorOpen/);
  assert.equal(list.scripts[0].check, null);
  assert.deepEqual(list.problems, []);
  const chk = await api.call('checkLogic', { rule: { id: 'gate2', on: { every: -1 }, do: [{ say: 'x' }] }, source: 'on(' });
  assert.ok(chk.rule.some((x) => x.includes('on.every')));
  assert.match(chk.source, /SyntaxError/);
  // the scene's script time limit (WP-G)
  assert.equal((await api.call('listLogic', {})).limitMs, 1000);
  assert.ok((await api.call('setLogicLimit', { ms: 2500, apply: true })).applied);
  assert.equal(ed.ctx.scene.logic.limitMs, 2500);
  assert.match((await api.call('setLogicLimit', { ms: 5, apply: true })).error, /50 to 10000/);
  // saved with the scene file, read back the same
  const back = readSceneFile(sceneFileText(toSceneFile(ed.ctx.scene)));
  assert.deepEqual((back.scene ?? back).logic, ed.ctx.scene.logic);
  // deleted
  assert.ok((await api.call('deleteLogicRule', { id: 'gate', apply: true })).applied);
  assert.ok((await api.call('deleteLogicScript', { id: 'count', apply: true })).applied);
  assert.match((await api.call('deleteLogicRule', { id: 'gate', apply: true })).error, /No rule/);
  assert.deepEqual(ed.ctx.scene.logic, { rules: [], scripts: [], limitMs: 2500 });
});
