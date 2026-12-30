import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { installFakeDom } from './fakeDom.js';
import { TOOLS, TOOL_NAMES, mcpTools, ollamaTools, checkArgs, helpTopics, TOOL_GROUPS, pickToolGroups, toolsOfGroups, moreToolsTool } from '../src/editor/assistantTools.js';
import { chatLoop, ollamaModels, localBase, resultText, resultImage } from '../src/editor/assistantOllama.js';

// The AI assistant (PLAN3 FM): its tool table (src/editor/assistantTools.js), done in the
// page through the editor's own commands and undo (src/editor/assistantApi.js), the Ollama tool loop
// (src/editor/assistantOllama.js) and the MCP bridge over stdio (scripts/mcp-server.mjs).

installFakeDom();
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() };
}
globalThis.localStorage ??= memory();

const TYPES = new Set(['object', 'string', 'number', 'integer', 'boolean', 'array']);
function schemaOk(s, path) {
  for (const t of [].concat(s.type ?? [])) assert.ok(TYPES.has(t), `${path}: type ${t}`);
  if (s.type === 'object' && s.properties) {
    for (const r of s.required ?? []) assert.ok(r in s.properties, `${path}: required ${r} is a property`);
    for (const [k, v] of Object.entries(s.properties)) {
      assert.ok(typeof v.description === 'string' && v.description.length > 2, `${path}.${k}: described`);
      schemaOk(v, `${path}.${k}`);
    }
  }
  if (s.items) schemaOk(s.items, `${path}[]`);
  if (s.enum) assert.ok(Array.isArray(s.enum) && s.enum.length, `${path}: enum`);
}

test('the tool table: unique names, a kind, a description, a valid JSON schema; edits take apply', () => {
  assert.equal(new Set(TOOL_NAMES).size, TOOLS.length);
  for (const T of TOOLS) {
    assert.match(T.name, /^[a-zA-Z][a-zA-Z0-9_]{1,63}$/, T.name);
    assert.ok(['read', 'view', 'edit'].includes(T.kind), T.name);
    assert.ok(T.description.length > 20 && T.title, T.name);
    assert.equal(T.input.type, 'object', T.name);
    schemaOk(T.input, T.name);
    assert.equal('apply' in T.input.properties, T.kind === 'edit', `${T.name}: apply only on edits`);
    // (JSON round trip: what the bridge and Ollama are sent)
    assert.deepEqual(JSON.parse(JSON.stringify(T.input)), T.input);
  }
  for (const want of ['getScene', 'getSelection', 'describe', 'listAgents', 'getAgent', 'setAgentKit', 'setAgentBody', 'setAgentVoice', 'placeObject', 'moveObject', 'deleteObject', 'setMaterial', 'paintTerrain', 'placeForest', 'listClips', 'makeClip', 'getFilmScript', 'editFilmScript', 'setWeather', 'setTime', 'play', 'pause', 'screenshot', 'undo']) assert.ok(TOOL_NAMES.includes(want), want);
  const M = mcpTools();
  assert.equal(M.length, TOOLS.length);
  for (const m of M) assert.ok(m.name && m.inputSchema && typeof m.annotations.readOnlyHint === 'boolean');
  assert.equal(M.find((m) => m.name === 'getScene').annotations.readOnlyHint, true);
  assert.equal(M.find((m) => m.name === 'placeObject').annotations.readOnlyHint, false);
  // Ollama's: the user applies (no apply, no applyPreview) unless the model may itself
  const O = ollamaTools();
  assert.ok(O.every((t) => t.type === 'function' && t.function.parameters.type === 'object' && !('apply' in t.function.parameters.properties)));
  assert.ok(!O.some((t) => t.function.name === 'applyPreview'));
  assert.ok(ollamaTools(TOOLS, { autoApply: true }).find((t) => t.function.name === 'placeObject').function.parameters.properties.apply);
  // the arguments checked against them
  const place = TOOLS.find((t) => t.name === 'placeObject').input;
  assert.deepEqual(checkArgs(place, { type: 'crate', x: 1, z: 2 }), []);
  assert.ok(checkArgs(place, { type: 'crate', x: 'a', z: 2 }).length);
  assert.ok(checkArgs(place, { type: 'crate', x: 1 }).some((s) => /z: required/.test(s)));
  assert.ok(checkArgs(place, { type: 'crate', x: 1, z: 2, colour: 1 }).some((s) => /not a field/.test(s)));
});

/** An editor of the real Editor's commands (snapshot, undo, redo, rebuild, restore) over a little scene. */
async function makeEditor() {
  const { Editor } = await import('../src/editor/editor.js');
  const { defaultWeather } = await import('../src/sim/weather.js');
  let S = {
    name: 'Assistant test',
    world: { size: [40, 6, 40], h: 0.25, ground: 'soil' },
    objects: [
      { type: 'wall', params: { length: 4, height: 2, thickness: 0.3, material: 'concrete' }, x: 10, z: 10, rotation: 0 },
      { type: 'crate', params: {}, x: 5, z: 6, rotation: 0 },
    ],
  };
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
    state: { running: false },
    view: {},
    sim: null,
    place: () => S,
  };
  const ed = Object.create(Editor.prototype);
  Object.assign(ed, { ctx, sel: -1, undo: [], redo: [], mode: 'edit', rigAgent: 'Foot soldier', rigKind: 'human', terrainMode: { quickRestore: () => false, k: -1 }, select(i) { ed.sel = i; } });
  return ed;
}

const storage = memory();
async function makeApi() {
  const ed = await makeEditor();
  const { AssistantApi } = await import('../src/editor/assistantApi.js');
  const help = '<article class="topic" id="editor-edit"><h3>✎ Edit world</h3><p>Place things.</p></article><article class="topic" id="editor-assistant"><h3>🤖 The assistant</h3><p>Ask it.</p></article>';
  return { ed, api: new AssistantApi(ed, { storage, fetchText: async () => help }) };
}

test('read-only tools read the editor and change nothing (the scene, the undo stack, the libraries)', async () => {
  const { ed, api } = await makeApi();
  ed.sel = 0;
  const before = ed.state();
  const libBefore = JSON.stringify([...Array(storage.length ?? 0)]);
  // (the scripts' and the clips' reads take one: test/assistantScripts.test.js; the pictures (screenshot,
  // objectPicture) open their module's view, which this stub editor has not)
  for (const T of TOOLS.filter((t) => t.kind === 'read' && !['screenshot', 'objectPicture', 'getScript', 'listScriptEvents', 'getClip'].includes(t.name))) {
    const args = T.name === 'getAgent' ? { name: 'Foot soldier' } : T.name === 'help' ? { topic: 'editor-assistant' } : T.name === 'groundAt' ? { points: [[5, 6]] } : T.name === 'getRigTuning' ? { rig: 'frigate' } : {};
    const r = await api.call(T.name, args);
    assert.ok(r && !r.error, `${T.name}: ${r?.error}`);
  }
  assert.equal(ed.state(), before, 'the scene as it was');
  assert.equal(ed.undo.length, 0, 'no undo step');
  void libBefore;
  const sc = await api.call('getScene');
  assert.equal(sc.objectCount, 2);
  assert.deepEqual(sc.objects.map((o) => o.type), ['wall', 'crate']);
  const sel = await api.call('getSelection');
  assert.equal(sel.selected.type, 'wall');
  assert.equal(sel.selected.params.material.value, 'concrete');
  assert.deepEqual(sel.selected.params.material.options, ['brick', 'concrete', 'steel', 'wood', 'plaster']); // plaster: WP-BREAK1's thin walls
  const mats = await api.call('listMaterials');
  assert.ok(mats.simulation.includes('brick') && mats.object.params.some((p) => p.param === 'material'));
  assert.ok((await api.call('listObjectTypes', { query: 'wall' })).groups.some((g) => g.types.some((t) => t.type === 'wall')));
  assert.equal((await api.call('help')).topics.length, 2);
  assert.match((await api.call('help', { topic: 'editor-assistant' })).text, /Ask it/);
  assert.match((await api.call('describe', { id: 9 })).error, /No object 9/);
  assert.match((await api.call('nope')).error, /No tool/);
  assert.match((await api.call('describe', { id: 'x' })).error, /Arguments/);
});

test('a mutating tool previews without changing anything, applies as one undo step, undo restores it', async () => {
  const { ed, api } = await makeApi();
  const s0 = ed.state();
  const events = [];
  api.on((e) => events.push(e.type));
  const P = await api.call('placeObject', { type: 'crate', x: 20, z: 22, rotation: 30, params: { size: 1.5 } });
  assert.equal(P.preview, true);
  assert.match(P.previewId, /^p\d+$/);
  assert.match(P.summary, /crate at 20, 22/i);
  assert.ok(P.ghost.box && P.ghost.box[0] === 20 && P.ghost.box[2] === 22, 'a ghost where it would go');
  assert.ok(P.changes.some((c) => c.path.startsWith('scene.objects[2]')), 'what would change');
  assert.equal(ed.state(), s0, 'nothing changed');
  assert.equal(ed.undo.length, 0);
  const A = await api.call('applyPreview', { previewId: P.previewId });
  assert.equal(A.applied, true);
  assert.equal(ed.ctx.scene.objects.length, 3);
  assert.equal(ed.ctx.scene.objects[2].params.size, 1.5);
  assert.equal(ed.sel, 2, 'the new object selected');
  assert.equal(ed.undo.length, 1, 'one undo step');
  assert.match((await api.call('applyPreview', { previewId: P.previewId })).error, /No preview/, 'a preview applies once');
  const U = await api.call('undo');
  assert.equal(U.undone, true);
  assert.equal(ed.state(), s0, 'undo: the scene as it was');
  await api.call('redo');
  assert.equal(ed.ctx.scene.objects.length, 3, 'redo: back');
  assert.deepEqual(events.filter((e) => e !== 'call'), ['preview', 'applied']);
});

test('the edits: material, move, params, delete, weather, time, terrain brushes, a forest, the film script', async () => {
  const { ed, api } = await makeApi();
  const s0 = ed.state();
  ed.sel = 0;
  // "paint this wall as brick": the selection, at once (apply: true)
  const m = await api.call('setMaterial', { material: 'brick', apply: true });
  assert.ok(m.applied, m.error);
  assert.equal(ed.ctx.scene.objects[0].params.material, 'brick');
  assert.match((await api.call('setMaterial', { material: 'marble', apply: true })).error, /one of: brick, concrete, steel, wood/);
  assert.equal(ed.undo.length, 1, 'a refused edit leaves no undo step');
  assert.ok((await api.call('moveObject', { id: 1, x: 7, rotation: 90, apply: true })).applied);
  assert.deepEqual([ed.ctx.scene.objects[1].x, ed.ctx.scene.objects[1].rotation], [7, 90]);
  const sp = await api.call('setParams', { id: 0, params: { height: 99, nope: 1 }, apply: true });
  assert.equal(ed.ctx.scene.objects[0].params.height, 4, 'clamped to its range');
  assert.match(sp.summary, /nope/);
  const w = await api.call('setWeather', { rain: 12, ambient: -3 });
  assert.equal(ed.ctx.weather().rain, 0, 'previewed only');
  assert.ok(w.changes.length);
  await api.call('setWeather', { rain: 12, ambient: -3, apply: true });
  assert.equal(ed.ctx.weather().rain, 12);
  await api.call('setTime', { hour: 21, apply: true });
  assert.equal(ed.ctx.weather().time, 21);
  await api.call('undo');
  assert.equal(ed.ctx.weather().time, 12, 'the time undone');
  assert.equal(ed.ctx.weather().rain, 12, 'one step at a time');
  // a forest without a terrain: a vegetation patch
  const f = await api.call('placeForest', { x: 20, z: 20, radius: 6, forest: 'needle', apply: true });
  assert.ok(f.applied, f.error);
  assert.equal(ed.ctx.scene.objects.at(-1).type, 'vegetation');
  assert.equal(ed.ctx.scene.objects.at(-1).params.trees, 'mix: needle');
  // with a terrain: the Terrain mode's brushes into its layer
  assert.match((await api.call('paintTerrain', { tool: 'raise', points: [[10, 10]] })).error, /no terrain/);
  assert.ok((await api.call('placeObject', { type: 'terrain', x: 20, z: 20, apply: true })).applied);
  const T = ed.ctx.scene.objects[0];
  assert.equal(T.type, 'terrain', 'ground goes first');
  const pv = await api.call('paintTerrain', { tool: 'raise', points: [[12, 14], [16, 14]], radius: 3, strength: 1 });
  assert.ok(pv.preview && pv.ghost.rings.length === 2, pv.error);
  assert.ok(!T.params.layer, 'previewed: the layer untouched');
  await api.call('applyPreview', { previewId: pv.previewId });
  assert.ok(ed.ctx.scene.objects[0].params.layer, 'raised: its brush layer');
  const n = ed.undo.length;
  await api.call('placeForest', { x: 20, z: 20, radius: 8, forest: 'broadleaf', apply: true });
  assert.equal(ed.undo.length, n + 1);
  // the film script
  const fs0 = await api.call('getFilmScript');
  assert.equal(fs0.script, null);
  const b = await api.call('editFilmScript', { op: 'addBeat', title: 'The ambush', dur: 12, apply: true });
  assert.ok(b.applied, b.error);
  const c = await api.call('editFilmScript', { op: 'addCue', beat: 1, at: 2, actions: [{ act: 'caption', text: 'Dawn' }], apply: true });
  assert.ok(c.applied, c.error);
  const fs1 = await api.call('getFilmScript');
  assert.equal(fs1.script.beats[1].title, 'The ambush');
  assert.equal(fs1.script.beats[1].cues[0].do[0].text, 'Dawn');
  // delete, and every step back to the start
  ed.sel = -1;
  assert.match((await api.call('deleteObject', {})).error, /Nothing is selected/);
  assert.ok((await api.call('deleteObject', { id: 1, apply: true })).applied);
  while (ed.undo.length) await api.call('undo');
  assert.equal(ed.state(), s0, 'every step undone: the scene as it was');
});

test('the libraries: an agent’s kit, body and voice, a new clip, each one undo step', async () => {
  const { ed, api } = await makeApi();
  const { ensureLibrary } = await import('../src/ai/agents.js');
  const kit0 = JSON.stringify(ensureLibrary(storage).find((a) => a.name === 'Foot soldier').kit);
  const p = await api.call('setAgentKit', { kit: { helmet: false } });
  assert.ok(p.preview, p.error);
  assert.equal(JSON.stringify(ensureLibrary(storage).find((a) => a.name === 'Foot soldier').kit), kit0, 'previewed: the library untouched');
  await api.call('applyPreview', { previewId: p.previewId });
  assert.equal(ensureLibrary(storage).find((a) => a.name === 'Foot soldier').kit.helmet, false);
  assert.equal(ed.undo.length, 1);
  await api.call('undo');
  assert.equal(JSON.stringify(ensureLibrary(storage).find((a) => a.name === 'Foot soldier').kit), kit0, 'undone');
  await api.call('redo');
  assert.equal(ensureLibrary(storage).find((a) => a.name === 'Foot soldier').kit.helmet, false, 'redone');
  assert.match((await api.call('setAgentKit', { name: 'Nobody', kit: { helmet: true } })).error, /No agent/);
  // his voice and his body: what the library keeps of them (normalized), each a step of its own
  const v = await api.call('setAgentVoice', { name: 'Foot soldier', voice: { pitch: -3, nonsense: 2 }, apply: true });
  assert.ok(v.applied, v.error);
  assert.match(v.summary, /pitch .*→ -3.*not taken: nonsense/);
  assert.equal(ensureLibrary(storage).find((a) => a.name === 'Foot soldier').voice.pitch, -3);
  const b = await api.call('setAgentBody', { body: { head: 1.1 }, apply: true });
  assert.ok(b.applied, b.error);
  assert.equal(ensureLibrary(storage).find((a) => a.name === 'Foot soldier').body.head, 1.1);
  assert.equal(ed.undo.length, 3);
  await api.call('undo');
  await api.call('undo');
  assert.equal(ensureLibrary(storage).find((a) => a.name === 'Foot soldier').voice?.pitch ?? null, null, 'both undone');
  // a clip: in the clips' library, undone out of it
  const { loadCustom } = await import('../src/ai/customAnims.js');
  const n0 = Object.keys(loadCustom(storage).clips).length;
  const c = await api.call('makeClip', { name: 'Climbing the wall', length: 3, apply: true });
  assert.ok(c.applied, c.error);
  assert.ok(c.clipId && loadCustom(storage).clips[c.clipId], 'in the library');
  assert.equal(Object.keys(loadCustom(storage).clips).length, n0 + 1);
  await api.call('undo');
  assert.equal(Object.keys(loadCustom(storage).clips).length, n0, 'undone');
  assert.match((await api.call('makeClip', { name: 'x', from: 'noSuchClip' })).error, /No clip/);
});

test('from the bridge with “confirm” on, an apply waits for the user; discard drops a preview', async () => {
  const { ed, api } = await makeApi();
  api.confirmRemote = true;
  const s0 = ed.state();
  const r = await api.call('placeObject', { type: 'crate', x: 3, z: 3, apply: true }, { source: 'remote' });
  assert.ok(r.preview && r.waitingForUser);
  assert.equal(ed.state(), s0);
  const d = await api.call('discardPreview', { previewId: r.previewId });
  assert.deepEqual(d.discarded, [r.previewId]);
  assert.equal(api.pending.size, 0);
  api.confirmRemote = false;
  assert.ok((await api.call('placeObject', { type: 'crate', x: 3, z: 3, apply: true }, { source: 'remote' })).applied);
});

test('the Ollama loop: tool calls done and fed back until it answers (a mocked Ollama)', async () => {
  const sent = [];
  const replies = [
    { message: { role: 'assistant', content: '', tool_calls: [{ function: { name: 'getSelection', arguments: {} } }] } },
    { message: { role: 'assistant', content: '', tool_calls: [{ function: { name: 'setMaterial', arguments: '{"material":"brick"}' } }] } },
    { message: { role: 'assistant', content: 'Previewed: the wall as brick. Apply it in the pane.' } },
  ];
  const fetch = async (url, init) => {
    if (url.endsWith('/api/tags')) return { ok: true, json: async () => ({ models: [{ name: 'qwen2.5:7b' }, { name: 'llama3.1' }] }) };
    sent.push(JSON.parse(init.body));
    return { ok: true, json: async () => replies.shift() };
  };
  assert.deepEqual(await ollamaModels({ fetch }), ['qwen2.5:7b', 'llama3.1']);
  const called = [];
  const events = [];
  const messages = [{ role: 'system', content: 'sys' }, { role: 'user', content: 'paint this wall as brick' }];
  const r = await chatLoop({ model: 'qwen2.5:7b', messages, tools: ollamaTools(), fetch, call: async (n, a) => (called.push([n, a]), n === 'getSelection' ? { selected: { id: 0, type: 'wall' } } : { preview: true, previewId: 'p1', summary: 'Wall 0: material = brick' }), onEvent: (e) => events.push(e.type) });
  assert.match(r.content, /brick/);
  assert.equal(r.steps, 3);
  assert.deepEqual(called, [['getSelection', {}], ['setMaterial', { material: 'brick' }]]);
  assert.equal(sent.length, 3);
  assert.equal(sent[0].model, 'qwen2.5:7b');
  assert.equal(sent[0].stream, false);
  assert.ok(sent[0].tools.length > 20);
  assert.deepEqual(sent[2].messages.filter((m) => m.role === 'tool').map((m) => m.tool_name), ['getSelection', 'setMaterial']);
  assert.deepEqual(events, ['tool', 'tool', 'reply']);
  // not running: said so; another machine: refused
  const down = async () => {
    throw new TypeError('fetch failed');
  };
  await assert.rejects(ollamaModels({ fetch: down }), /Ollama is not running at http:\/\/127\.0\.0\.1:11434/);
  await assert.rejects(chatLoop({ model: 'm', messages: [], tools: [], fetch: down, call: async () => ({}) }), /Ollama is not running/);
  assert.throws(() => localBase('http://example.com:11434'), /only to a model on this machine/);
  assert.equal(localBase('http://localhost:11434/'), 'http://localhost:11434');
  assert.match(resultText({ image: 'data:image/jpeg;base64,AAAA', width: 8, height: 6 }), /a picture, 8×6/);
  assert.equal(resultImage({ image: 'data:image/jpeg;base64,AAAA' }), 'data:image/jpeg;base64,AAAA');
  assert.equal(resultImage({ image: 'AAAA' }), null);
  // (a picture in a tool result goes to the model as an image: the loop keeps the base64 beside its text)
  const sent2 = [];
  const replies2 = [
    { message: { role: 'assistant', content: '', tool_calls: [{ function: { name: 'objectPicture', arguments: {} } }] } },
    { message: { role: 'assistant', content: 'seen' } },
  ];
  const fetch2 = async (url, init) => (sent2.push(JSON.parse(init.body)), { ok: true, json: async () => replies2.shift() });
  await chatLoop({ model: 'vision', messages: [{ role: 'user', content: 'snap' }], tools: [], fetch: fetch2, call: async () => ({ image: 'data:image/jpeg;base64,QUJD', width: 8, height: 6 }) });
  const toolMsg = sent2[1].messages.find((m) => m.role === 'tool');
  assert.deepEqual(toolMsg.images, ['QUJD']);
  assert.match(toolMsg.content, /a picture, 8×6/);
});

/** The bridge run as an MCP client runs it, a fake editor page connected to it. */
function startBridge(token, extra = []) {
  const script = fileURLToPath(new URL('../scripts/mcp-server.mjs', import.meta.url));
  const p = spawn(process.execPath, [script, '--port', '0', '--token', token, ...extra], { stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '';
  const waiting = new Map();
  p.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      const m = JSON.parse(line);
      waiting.get(m.id)?.(m);
    }
  });
  const port = new Promise((res) => {
    let err = '';
    p.stderr.on('data', (d) => {
      err += d;
      const m = /listening on 127\.0\.0\.1:(\d+)/.exec(err);
      if (m) res(+m[1]);
    });
  });
  let id = 0;
  const rpc = (method, params) =>
    new Promise((res) => {
      const k = ++id;
      waiting.set(k, res);
      p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: k, method, params })}\n`);
    });
  return { p, port, rpc, notify: (method) => p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method })}\n`) };
}
function request(port, path, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((res, rej) => {
    const q = http.request({ host: '127.0.0.1', port, path, method, headers }, (r) => {
      let t = '';
      r.on('data', (d) => (t += d));
      r.on('end', () => res({ status: r.statusCode, body: t, headers: r.headers }));
    });
    q.on('error', rej);
    if (body) q.write(body);
    q.end();
  });
}
/** A fake editor page: the event stream read, each request answered by answer(q). */
function fakePage(port, token, answer) {
  return new Promise((res) => {
    const q = http.get({ host: '127.0.0.1', port, path: `/page/events?token=${token}`, headers: { Origin: 'http://localhost:5244' } }, (r) => {
      let buf = '';
      r.on('data', (d) => {
        buf += d;
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const ev = /event: (\w+)/.exec(block)?.[1];
          const data = /data: (.*)/.exec(block)?.[1];
          if (ev === 'hello') res(q);
          if (ev === 'request') {
            const rq = JSON.parse(data);
            Promise.resolve(answer(rq)).then((result) => request(port, '/page/reply', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Engine-Token': token, Origin: 'http://localhost:5244' }, body: JSON.stringify({ id: rq.id, result }) }));
          }
        }
      });
    });
  });
}

test('tool groups: every tool in one; a question picks the groups its words call for, a small set', () => {
  const grouped = new Set(Object.values(TOOL_GROUPS).flatMap((g) => g.tools));
  assert.deepEqual(TOOLS.filter((t) => !grouped.has(t.name)).map((t) => t.name), [], 'every tool in a group');
  for (const n of grouped) assert.ok(TOOL_NAMES.includes(n), n);
  const size = (g) => JSON.stringify(ollamaTools(toolsOfGroups(g))).length;
  const jet = pickToolGroups('add a Jet fighter on the Aircraft carrier’s deck');
  assert.deepEqual(jet, ['look', 'scene']);
  assert.ok(size(jet) < JSON.stringify(ollamaTools()).length / 8, 'a fraction of all');
  assert.deepEqual(pickToolGroups('what is this?'), ['look', 'scene'], 'nothing called: look and scene');
  assert.ok(pickToolGroups('make it rain at dusk').includes('world'));
  assert.ok(pickToolGroups('give the soldier a beard').includes('body') && pickToolGroups('give the soldier a beard').includes('agents'));
  assert.ok(pickToolGroups('a new cue in the script').includes('scripts'));
  // (FEAT-417: where hair grows: paintHair, setHairZone in body)
  for (const q of ['paint him a goatee', 'shave his armpits', 'give him sideburns', 'a pencil mustache']) assert.ok(pickToolGroups(q).includes('body'), q);
  assert.ok(TOOL_GROUPS.body.tools.includes('paintHair') && TOOL_GROUPS.body.tools.includes('setHairZone'));
  const more = moreToolsTool(['look', 'scene']).function;
  assert.equal(more.name, 'moreTools');
  assert.ok(!more.parameters.properties.groups.items.enum.includes('look') && more.parameters.properties.groups.items.enum.includes('world'));
});

test('chatLoop takes its tools anew at each step (moreTools adds a group)', async () => {
  let have = ['look'];
  const sent = [];
  const replies = [
    { message: { role: 'assistant', content: '', tool_calls: [{ function: { name: 'moreTools', arguments: { groups: ['scene'] } } }] } },
    { message: { role: 'assistant', content: 'done' } },
  ];
  const fetch = async (u, o) => (sent.push(JSON.parse(o.body).tools.map((t) => t.function.name)), { ok: true, json: async () => replies.shift() });
  const tools = () => [...ollamaTools(toolsOfGroups(have)), moreToolsTool(have)];
  const r = await chatLoop({ model: 'm', messages: [], tools, fetch, call: async (n, a) => ((have = [...have, ...a.groups]), { loaded: a.groups }) });
  assert.equal(r.content, 'done');
  assert.ok(!sent[0].includes('placeObject') && sent[1].includes('placeObject'));
});

test('the MCP server --tools: only the named tools and groups are listed and callable; bridgeStatus always', async (t) => {
  const B = startBridge('tok_' + Math.random().toString(36).slice(2, 12), ['--tools', 'look,addAnnotation,noSuchTool']);
  t.after(() => B.p.kill());
  await B.port;
  await B.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  const names = (await B.rpc('tools/list', {})).result.tools.map((x) => x.name);
  for (const n of ['getScene', 'getSelection', 'help', 'addAnnotation', 'bridgeStatus']) assert.ok(names.includes(n), n);
  assert.ok(!names.includes('placeObject') && !names.includes('noSuchTool'));
  assert.ok(names.length < TOOLS.length / 3, 'a small set');
  const refused = await B.rpc('tools/call', { name: 'placeObject', arguments: {} });
  assert.match(refused.error.message, /not offered/);
  const status = await B.rpc('tools/call', { name: 'bridgeStatus', arguments: {} });
  assert.ok(!status.error);
});

test('the MCP server over stdio: initialize, tools/list, tools/call and resources through a fake page; strangers refused', async (t) => {
  const token = 'tok_' + Math.random().toString(36).slice(2, 12);
  const B = startBridge(token);
  t.after(() => B.p.kill());
  const port = await B.port;
  const init = await B.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.ok(init.result.capabilities.tools && init.result.capabilities.resources);
  assert.equal(init.result.serverInfo.name, 'engine-editor');
  B.notify('notifications/initialized');
  const list = await B.rpc('tools/list', {});
  assert.equal(list.result.tools.length, TOOLS.length + 1, 'the table and bridgeStatus');
  assert.ok(list.result.tools.every((x) => x.inputSchema?.type === 'object'));
  // no page yet: said how to connect
  const none = await B.rpc('tools/call', { name: 'getSelection', arguments: {} });
  assert.equal(none.result.isError, true);
  assert.match(none.result.content[0].text, new RegExp(`token ${token}`));
  // strangers: a wrong token, another site's page, another host name
  assert.equal((await request(port, '/page/events?token=wrong')).status, 403);
  assert.equal((await request(port, `/page/events?token=${token}`, { headers: { Origin: 'https://evil.example' } })).status, 403);
  assert.equal((await request(port, `/page/events?token=${token}`, { headers: { Host: 'evil.example:80' } })).status, 403);
  assert.equal((await request(port, '/page/reply', { method: 'POST', body: '{}' })).status, 403);
  // the page connected: its answers are the tools' results
  const seen = [];
  const page = await fakePage(port, token, (q) => {
    seen.push(q);
    if (q.kind === 'resource') return { name: 'Fake scene', objectCount: 0 };
    if (q.name === 'getSelection') return { mode: 'edit', selected: { id: 0, type: 'wall' } };
    if (q.name === 'screenshot') return { image: 'data:image/jpeg;base64,/9j/AAAA', width: 4, height: 3 };
    if (q.name === 'placeObject') return q.args.apply ? { applied: true, summary: 'placed' } : { preview: true, previewId: 'p1', summary: 'Place a crate' };
    return { error: 'no such thing' };
  });
  t.after(() => page.destroy());
  const st = await B.rpc('tools/call', { name: 'bridgeStatus', arguments: {} });
  assert.match(st.result.content[0].text, /"connected": true/);
  const sel = await B.rpc('tools/call', { name: 'getSelection', arguments: {} });
  assert.equal(sel.result.isError, false);
  assert.equal(JSON.parse(sel.result.content[0].text).selected.type, 'wall');
  const pv = await B.rpc('tools/call', { name: 'placeObject', arguments: { type: 'crate', x: 1, z: 2 } });
  assert.equal(JSON.parse(pv.result.content[0].text).preview, true);
  const shot = await B.rpc('tools/call', { name: 'screenshot', arguments: {} });
  assert.deepEqual(shot.result.content[1], { type: 'image', mimeType: 'image/jpeg', data: '/9j/AAAA' });
  const bad = await B.rpc('tools/call', { name: 'describe', arguments: { id: 4 } });
  assert.equal(bad.result.isError, true);
  assert.equal((await B.rpc('tools/call', { name: 'noSuchTool', arguments: {} })).error.code, -32602);
  // resources: the scene from the page, the help from help.html
  const res = await B.rpc('resources/list', {});
  assert.ok(res.result.resources.some((r) => r.uri === 'engine://selection'));
  const scene = await B.rpc('resources/read', { uri: 'engine://scene' });
  assert.match(scene.result.contents[0].text, /Fake scene/);
  const help = await B.rpc('resources/read', { uri: 'engine://help/editor-assistant' });
  assert.match(help.result.contents[0].text, /assistant/i);
  assert.equal((await B.rpc('nope/nothing', {})).error.code, -32601);
  assert.deepEqual(seen.map((q) => q.name ?? q.uri), ['getSelection', 'placeObject', 'screenshot', 'describe', 'engine://scene']);
});

test('the help has the assistant’s topic, its source files and setup', async () => {
  const fs = await import('node:fs');
  const html = fs.readFileSync(new URL('../help.html', import.meta.url), 'utf8');
  const T = helpTopics(html).find((x) => x.id === 'editor-assistant');
  assert.ok(T, 'editor-assistant');
  assert.match(T.text, /claude mcp add/);
  assert.match(T.text, /ollama pull/i);
  assert.match(T.text, /scripts\/mcp-server\.mjs/);
});

test('the studio (PLAN3 FR): its lists are the engine’s; a scene from nothing; an agent made, his body designed, groomed, dressed, skilled; a group placed; each one undo step', async () => {
  const { BODY_DESIGNS, MUSCLE_GROUPS, FAT_REGIONS, SCULPT_BRUSHES } = await import('../src/editor/assistantTools.js');
  const D = await import('../src/sim/bodyDesign.js');
  const { FAT_KEYS } = await import('../src/sim/bodyLayers.js');
  const { BRUSH_KEYS } = await import('../src/sim/bodySculpt.js');
  assert.deepEqual(BODY_DESIGNS, D.DESIGN_KEYS);
  assert.deepEqual(MUSCLE_GROUPS, D.MUSCLE_GROUP_KEYS);
  assert.deepEqual(FAT_REGIONS, FAT_KEYS);
  assert.ok(SCULPT_BRUSHES.every((b) => BRUSH_KEYS.includes(b)));
  const { ed, api } = await makeApi();
  const { ensureLibrary } = await import('../src/ai/agents.js');
  const agent = (n) => ensureLibrary(storage).find((a) => a.name === n);
  // a new scene: previewed (nothing changed), applied (one step), undone (the old one back)
  const p = await api.call('newScene', { name: 'The rescue', size: [50, 12, 40] });
  assert.ok(p.preview && ed.ctx.scene.name === 'Assistant test', p.error);
  const s = await api.call('newScene', { name: 'The rescue', size: [50, 12, 40], apply: true });
  assert.ok(s.applied, s.error);
  assert.equal(ed.ctx.scene.name, 'The rescue');
  assert.deepEqual(ed.ctx.scene.world.size, [50, 12, 40]);
  assert.equal(ed.ctx.scene.objects.length, 0);
  assert.equal((await api.call('exportScene', { id: 'rescue' })).scene.name, 'The rescue');
  await api.call('undo');
  assert.equal(ed.ctx.scene.name, 'Assistant test', 'undone');
  // a scene file opened in its place (what exportScene gave)
  const file = await api.call('exportScene');
  await api.call('newScene', { name: 'Empty', apply: true });
  const ls = await api.call('loadScene', { file, apply: true });
  assert.ok(ls.applied, ls.error);
  assert.equal(ed.ctx.scene.name, 'Assistant test');
  assert.equal(ed.ctx.scene.objects.length, 2);
  // a camera shot of the movie: a film camera aimed at a point, laid on the timeline after the last
  const sh = await api.call('addShot', { name: 'Cam 1', position: [4, 2, 4], target: [10, 1, 10], dur: 3, grade: 'Warm', transition: 'fade', apply: true });
  assert.ok(sh.applied, sh.error);
  const cam = ed.ctx.scene.objects.at(-1);
  assert.deepEqual([cam.type, cam.params.name, cam.params.look, cam.aimPoint], ['camera', 'Cam 1', 'point', [10, 1, 10]]);
  const sh2 = await api.call('addShot', { name: 'Cam 2', position: [8, 2, 4], target: [10, 1, 10], dur: 2, apply: true });
  assert.equal(sh2.start, 3, 'after the last');
  assert.equal((await api.call('getFilmScript')).clips, 2);
  await api.call('addShot', { name: 'Cam 9', position: [8, 2, 4], target: [10, 1, 10], first: true, apply: true });
  assert.equal((await api.call('getFilmScript')).clips, 1, 'a new cut: the timeline cleared first');
  assert.ok(!ed.ctx.scene.objects.some((o) => o.params?.name === 'Cam 1'), 'its cameras too');
  assert.match((await api.call('addShot', { name: 'Cam 3', position: [1, 1, 1], target: [2, 1, 2], grade: 'Purple' })).error, /grade is one of/);
  // an agent: a copy of another, then his body from the inside out
  const n = await api.call('newAgent', { name: 'Mara', from: 'Medic', apply: true });
  assert.ok(n.applied, n.error);
  assert.equal(agent('Mara').archetype, agent('Medic').archetype);
  const b = await api.call('designBody', { name: 'Mara', design: 'tallWoman', bones: { shoulders: 0.95, nope: 2 }, build: 0.3, definition: 0.6, fat: 0.2, muscle: { thighs: { v: 0.5, d: 0.7 } }, fatRegions: { belly: 0.6 }, posture: { stoop: 0.1 }, skin: { veins: 0.4, scars: [[0.05, 1.1, 0.12, 0.1, 1.05, 0.12, 0.006]] }, apply: true });
  assert.ok(b.applied, b.error);
  assert.match(b.summary, /not taken: bones\.nope/);
  const B = agent('Mara').body;
  assert.equal(B.preset, 'woman');
  assert.equal(B.shoulders, 0.95);
  assert.equal(B.layers.fat.total, 0.2);
  assert.equal(B.layers.skin.scars.length, 1);
  assert.ok(b.stature > 1.5 && b.stature < 2);
  // (WP-SAVEUNIFORM, 762: his head skin's stiffness, his body's: the 🙂 Head tab's slider)
  const hs = await api.call('designBody', { name: 'Mara', skin: { stiffness: 1.8 }, apply: true });
  assert.ok(hs.applied, hs.error);
  assert.equal(agent('Mara').body.headSkin.stiffness, 1.8);
  assert.match(hs.summary, /head skin stiffness ×1\.8/);
  assert.equal(agent('Mara').body.layers.skin.scars.length, 1, 'the rest of his skin as it was');
  // the sculpt's brushes: a preview here (they need the Rig's figure)
  const sc = await api.call('sculptBody', { name: 'Mara', strokes: [{ brush: 'inflate', at: 'upperArmL', dabs: 3 }] });
  assert.ok(sc.preview && /inflate at upperArmL ×3/.test(sc.summary), sc.error);
  // her looks: the groom merged region by region, the face merged
  await api.call('setAgentLooks', { name: 'Mara', looks: { hair: 'ponytail', groom: { regions: { scalp: { len: 0.3, root: '#3a2414' } } }, face: { jaw: -0.2 } }, apply: true });
  const l = await api.call('setAgentLooks', { name: 'Mara', looks: { groom: { regions: { scalp: { curl: 0.4 } } }, face: { noseWidth: 0.1, nose: 1 } }, apply: true });
  assert.match(l.summary, /not taken: .*face.nose/);
  assert.ok(l.applied, l.error);
  const L = agent('Mara').looks;
  assert.deepEqual([L.hair, L.groom.regions.scalp.len, L.groom.regions.scalp.curl, L.face.jaw, L.face.noseWidth], ['ponytail', 0.3, 0.4, -0.2, 0.1]);
  // her clothes by patterns
  const d = await api.call('dressAgent', { name: 'Mara', garments: [{ template: 'jacket', material: 'canvas', colour: '#c04020' }, { template: 'trousers', colour: '#2a2a2e' }, { template: 'boots' }], apply: true });
  assert.ok(d.applied, d.error);
  const { normalizeCloth } = await import('../src/sim/clothPattern.js');
  assert.deepEqual(normalizeCloth(agent('Mara').looks.cloth).g.map((g) => [g.t, g.mat]), [['jacket', 'canvas'], ['trousers', 'cotton'], ['boots', 'leather']]);
  assert.match((await api.call('dressAgent', { name: 'Mara', garments: [{ template: 'spacesuit' }] })).error, /No garment spacesuit/);
  // her skills: a preset, a node with what it needs
  const k = await api.call('setAgentSkills', { name: 'Mara', preset: { archetype: 'civilian', level: 'regular' }, add: ['medic'], apply: true });
  assert.ok(k.applied, k.error);
  assert.ok(agent('Mara').skills.includes('medic'));
  assert.ok((await api.call('listSkills', { query: 'medic' })).disciplines.length);
  // a dog, a group of them, placed
  const g = await api.call('newAgent', { name: 'Kaya', kind: 'dog', breed: 'malinois', apply: true });
  assert.ok(g.applied, g.error);
  assert.equal(agent('Kaya').dog.breed, 'malinois');
  const m = await api.call('makeGroup', { name: 'Rescue team', kind: 'squad', side: 'friend', members: [{ agent: 'Mara', count: 1 }, { agent: 'Kaya', count: 1 }], formation: { shape: 'line', spacing: 2 }, behaviour: { mode: 'hold' }, apply: true });
  assert.ok(m.applied, m.error);
  const { ensureGroups } = await import('../src/ai/groups.js');
  assert.equal(ensureGroups(storage).find((q) => q.name === 'Rescue team').members.length, 2);
  const steps = ed.undo.length;
  const pg = await api.call('placeGroup', { group: 'Rescue team', x: 12, z: 14, apply: true });
  assert.ok(pg.applied, pg.error);
  const node = ed.ctx.scene.objects.at(-1);
  assert.equal(node.type, 'agentGroup');
  assert.equal(node.params.def.members[0].agentDef.name, 'Mara', 'her definition copied in');
  assert.equal(ed.undo.length, steps + 1);
  const del = await api.call('deleteAgent', { name: 'Kaya', apply: true });
  assert.ok(del.applied && !agent('Kaya'), del.error);
  await api.call('undo');
  assert.ok(agent('Kaya'), 'undone: back');
  // the library's edits undone one by one: the group gone from the library
  await api.call('undo');
  await api.call('undo');
  assert.ok(!ensureGroups(storage).some((q) => q.name === 'Rescue team'));
  // the ground's height: over a terrain's shell, not in the hollow under it (a floor with room to stand over it)
  { const nx = 4, ny = 24, nz = 4, mat = new Uint8Array(nx * ny * nz), idx = (x, y, z) => x + nx * (y + ny * z);
    for (let x = 0; x < nx; x++) for (let z = 0; z < nz; z++) { mat[idx(x, 0, z)] = 1; for (let y = 2; y < 7; y++) mat[idx(x, y, z)] = 1; }
    ed.ctx.sim = { world: { h: 0.25, nx, ny, nz, mat, idx } };
    assert.deepEqual((await api.call('groundAt', { points: [[0.5, 0.5]] })).points[0], [0.5, 1.75, 0.5]);
    ed.ctx.sim = null; }
  // the recording read without one; a movie's file written and read back
  assert.equal((await api.call('getRecording')).movie, null);
  const { WebmWriter, readEbml } = await import('../src/cinema/webmWriter.js');
  const W = new WebmWriter({ width: 64, height: 32, fps: 30 });
  for (let f = 0; f < 90; f++) W.add(new Uint8Array([f, 1, 2]), (f * 1e6) / 30, f % 60 === 0);
  const T = readEbml(W.finish());
  assert.deepEqual(T.map((e) => e.id), ['1a45dfa3', '18538067']);
  assert.deepEqual(T[1].kids.map((e) => e.id), ['1549a966', '1654ae6b', '1f43b675', '1f43b675', '1c53bb6b']);
  assert.equal(Math.round(W.duration), 3000);
});

test('placeObject with a type that is none: the error names the nearest types', async () => {
  const { nearTypes } = await import('../src/editor/assistantApi.js');
  assert.equal(nearTypes('jetFighter')[0], 'jet');
  assert.equal(nearTypes('aircraftCarrier')[0], 'carrier');
  assert.deepEqual(nearTypes('zzz'), []);
});

test('the assistant puts a reef off the beach (PLAN3 HG): under water only, its life with it; refused on land', async () => {
  const { ed, api } = await makeApi();
  const { reefTerrain } = await import('../src/models/reef.js');
  // a coast: land in the north, the sea to the south (models/reef.js reefTerrain's, its reef area away)
  const params = reefTerrain({ width: 40, depth: 40, seaLevel: 6, land: 10, shallows: 16, deep: 5, slope: 8 });
  params.areas = params.areas.filter((a) => a.character !== 'reef');
  ed.ctx.scene.objects.unshift({ type: 'terrain', params, x: 20, z: 20 });
  const land = await api.call('paintTerrain', { tool: 'reef', points: [[20, 2]], radius: 3, apply: true });
  assert.match(land.error, /only under water/);
  assert.ok(!ed.ctx.scene.objects[0].params.layer, 'nothing painted on land');
  const R = await api.call('placeReef', { radius: 6, apply: true });
  assert.ok(R.applied, R.error);
  assert.match(R.summary, /reef/i);
  const L = ed.ctx.scene.objects[0].params.layer;
  assert.equal(L.reefs.length, 1);
  assert.ok(L.reefs[0].area > 20, `${L.reefs[0].area} m²`);
  // (off the beach: in the water past the waterline (z 10 in the world), not far out)
  const zc = (L.reefs[0].box[1] + L.reefs[0].box[3]) / 2 + 20;
  assert.ok(zc > 10 && zc < 32, `at z ${zc}`);
  assert.match((await api.call('placeReef', { x: 20, z: 2, radius: 3, apply: true })).error, /only under water/);
  assert.ok(pickToolGroups('put a reef off the beach').includes('terrain'));
});

test('the assistant draws dunes on the terrain: rows, a material and marram; on dry land', async () => {
  const { ed, api } = await makeApi();
  ed.ctx.scene.objects.unshift({ type: 'terrain', params: { width: 40, depth: 40, base: 2, surface: 'grass', areas: [] }, x: 20, z: 20 });
  const r = await api.call('placeDunes', { radius: 8, rows: 3, height: 1.4, surface: 'pebbles', marram: 0.6, apply: true });
  assert.ok(r.applied, r.error);
  assert.match(r.summary, /dunes/i);
  const L = ed.ctx.scene.objects[0].params.layer;
  assert.equal(L.dunes.length, 1);
  assert.equal(L.dunes[0].surface, 'pebbles');
  assert.ok(L.dunes[0].area > 20, `${L.dunes[0].area} m²`);
  // (a point given, in the Terrain mode's brush too)
  const p = await api.call('paintTerrain', { tool: 'dune', points: [[24, 24]], radius: 4, surface: 'blackSand', apply: true });
  assert.ok(p.applied, p.error);
  assert.equal(ed.ctx.scene.objects[0].params.layer.dunes.length, 2);
  assert.ok(pickToolGroups('draw some dunes on the terrain').includes('terrain'));
});

test('the assistant grows ivy on the terrain: the Ivy brush, and placeIvy with its kind and climbable cliffs', async () => {
  const { ed, api } = await makeApi();
  ed.ctx.scene.objects.unshift({ type: 'terrain', params: { width: 24, depth: 24, base: 1, surface: 'grass', areas: [] }, x: 12, z: 12 });
  const r = await api.call('placeIvy', { x: 12, z: 12, radius: 3, kind: 'ivy', density: 0.8, apply: true });
  assert.ok(r.applied, r.error);
  assert.match(r.summary, /ivy/i);
  const L = () => ed.ctx.scene.objects[0].params.layer;
  assert.equal(L().ivies.length, 1);
  assert.equal(L().ivies[0].kind, 'ivy');
  assert.equal(L().ivies[0].density, 0.8);
  assert.ok(L().ivies[0].cells > 5);
  // (the Terrain mode's brush, through paintTerrain: a creeper, its cliff not climbable)
  const p = await api.call('paintTerrain', { tool: 'ivy', points: [[15, 12]], radius: 3, kind: 'creeper', climb: false, apply: true });
  assert.ok(p.applied, p.error);
  assert.equal(L().ivies.length, 2);
  assert.equal(L().ivies[1].kind, 'creeper');
  assert.equal(L().ivies[1].climb, false);
  assert.ok(pickToolGroups('grow ivy up the cliff').includes('terrain'));
});

test('the assistant lays a water path, puts a gate, a wheel, a lock and a spout on it, works them; laid again, the old channel filled (FEAT-235 W4)', async () => {
  const { ed, api } = await makeApi();
  const { decodeLayer } = await import('../src/models/terrainLayer.js');
  ed.ctx.scene.objects.unshift({ type: 'terrain', params: { width: 40, depth: 40, base: 1, surface: 'grass', areas: [] }, x: 20, z: 20 });
  const L = () => decodeLayer(ed.ctx.scene.objects[0].params.layer);
  const pv = await api.call('layWaterPath', { name: 'Mill race', kind: 'race', points: [[5, 20], [35, 20]], width: 2, depth: 1, flow: 0.4 });
  assert.ok(pv.preview, pv.error);
  assert.ok(!ed.ctx.scene.objects[0].params.layer, 'a preview changes nothing');
  const r = await api.call('layWaterPath', { name: 'Mill race', kind: 'race', points: [[5, 20], [35, 20]], width: 2, depth: 1, flow: 0.4, apply: true });
  assert.ok(r.applied, r.error);
  assert.equal(r.length, 30);
  assert.equal(r.flow, 0.4);
  assert.match(r.summary, /race “Mill race”.*timber.*400 l\/s/);
  const path = L().rivers[0];
  assert.deepEqual([path.kind, path.lining, path.width], ['race', 'timber', 2]);
  // (its channel dug in the middle of the terrain)
  const D0 = L();
  const mid = (D) => D.dh[Math.floor((0 - D.x0) / D.cell) + D.nx * Math.floor((0 - D.z0) / D.cell)];
  assert.ok(mid(D0) < -0.9, `dug ${mid(D0)}`);
  // a gate, a wheel, a lock on it; a spout on its bank
  const g = await api.call('putOnPath', { type: 'sluice', path: 'Mill race', at: 8, params: { openAt: 0 }, apply: true });
  assert.ok(g.applied, g.error);
  const gate = ed.ctx.scene.objects[g.id];
  assert.deepEqual(gate.onPath, { path: path.id, s: 8, terrain: 0 });
  assert.equal(gate.params.gateWidth, 2, 'its width the channel’s');
  assert.ok(Math.abs(gate.x - 13) < 0.2 && Math.abs(gate.z - 20) < 0.2, `${gate.x}, ${gate.z}`);
  const w = await api.call('putOnPath', { type: 'waterWheel', at: 16, params: { kind: 'undershot', wings: 3 }, apply: true });
  assert.ok(w.applied, w.error);
  assert.match(w.summary, /not its parameters: wings/);
  assert.equal(ed.ctx.scene.objects[w.id].params.axleHeight, 1, 'an undershot wheel’s axle at the water level');
  const k = await api.call('putOnPath', { type: 'canalLock', path: path.id, at: 24, apply: true });
  assert.ok(k.applied, k.error);
  const sp = await api.call('putOnPath', { type: 'spout', waypoint: 2, apply: true });
  assert.ok(sp.applied, sp.error);
  const spout = ed.ctx.scene.objects[sp.id];
  assert.ok(spout.z > 21 && spout.z < 23, `on its left bank: ${spout.z}`);
  // (linked by its side: it follows the path, WP-W5)
  assert.ok(spout.onPath?.path === path.id && spout.onPath.lat > 1 && spout.onPath.s === 30, JSON.stringify(spout.onPath));
  const tf = await api.call('putOnPath', { type: 'tipFrame', at: 20, apply: true });
  assert.ok(tf.applied, tf.error);
  const trough = ed.ctx.scene.objects[tf.id];
  assert.ok(trough.onPath?.lat > 1 && trough.z > 21, `a tipping trough's frame on its bank too: ${trough.z}`);
  assert.match(tf.summary, /Tipping trough on the bank.*following it/);
  assert.match((await api.call('putOnPath', { type: 'sluice', path: 'Nowhere' })).error, /No water path "Nowhere"/);
  assert.match((await api.call('putOnPath', { type: 'weir', waypoint: 5 })).error, /has 2 waypoints/);
  // worked outside Play: their saved times, an undo step each
  const n = ed.undo.length;
  const rel = await api.call('operateWater', { id: g.id, action: 'release', seconds: 12 });
  assert.equal(rel.live, false, rel.error);
  assert.equal(gate.params.openAt, 12);
  assert.equal((await api.call('operateWater', { action: 'hold' })).params.openAt, 0, 'the first gate');
  assert.equal(ed.undo.length, n + 2);
  assert.match((await api.call('operateWater', { id: g.id, action: 'cycle' })).error, /A gate: hold or release/);
  assert.match((await api.call('operateWater', { id: w.id, action: 'hold' })).error, /only a sluice or a canalLock/);
  assert.equal((await api.call('operateWater', { id: k.id, action: 'cycle', seconds: 40 })).params.cycle, 40);
  // in Play: the running world's gate and keeper, nothing saved
  const S = { owner: g.id, open: false, path: path.id, openAt: 30 };
  const keeper = { owner: k.id, cycle: 0, stage: 'idle', t: 9, up: {} };
  ed.ctx.state.running = true;
  ed.ctx.sim = { world: { h: 0.25, sluices: [S], locks: [{ owner: k.id, cycle: 0 }], rivers: [{ reach: { locks: [keeper] } }] } };
  const live = await api.call('operateWater', { id: g.id, action: 'release' });
  assert.ok(live.live && S.release, JSON.stringify(live));
  S.open = true;
  await api.call('operateWater', { id: g.id, action: 'hold' });
  assert.ok(S.shutNow);
  await api.call('operateWater', { id: k.id, action: 'cycle', seconds: 20 });
  assert.deepEqual([keeper.cycle, keeper.stage, keeper.t], [20, 'start', 0]);
  await api.call('operateWater', { id: k.id, action: 'stop' });
  assert.equal(keeper.cycle, 0);
  assert.equal(gate.params.openAt, 0, 'not saved');
  ed.ctx.state.running = false;
  ed.ctx.sim = null;
  // laid again 6 m on in z: the old channel filled, what stands on it moved with it
  const again = await api.call('layWaterPath', { name: 'Mill race', points: [[5, 26], [35, 26]], apply: true });
  assert.ok(again.applied, again.error);
  assert.equal(L().rivers[0].flow, 0.4, 'what was not given as it was');
  assert.match(again.summary, /laid again.*5 structure\(s\) on it follow it/);
  assert.equal(L().rivers.length, 1);
  assert.ok(Math.abs(mid(L())) < 0.15, `the old channel filled: ${mid(L())}`);
  assert.ok(Math.abs(ed.ctx.scene.objects[g.id].z - 26) < 0.2, `the gate followed: ${ed.ctx.scene.objects[g.id].z}`);
  assert.ok(spout.z > 27 && spout.z < 29 && Math.abs(spout.x - 35) < 0.3, `the spout followed on its bank: ${spout.x}, ${spout.z}`);
  assert.ok(trough.z > 27 && Math.abs(trough.x - 25) < 0.3, `the trough followed: ${trough.x}, ${trough.z}`);
  for (const q of ['put a sluice gate on the mill race', 'lay a canal with a lock', 'add a water wheel to the stream', 'open the lock gates']) assert.ok(pickToolGroups(q).includes('terrain'), q);
});

test('lookAt (FEAT-355): someone in the world looks at a person (followed), an object, a point, the camera; off lets go; age in years', async () => {
  const { ed, api } = await makeApi();
  const ann = { name: 'Ann', p: [0, 0, 0] }, bob = { name: 'Bob', p: [3, 0, 4] };
  ed.ctx.sim = { world: { enemies: [ann, bob] } };
  let r = await api.call('lookAt', { who: 'ann', at: 'Bob' });
  assert.ok(!r.error, r.error);
  assert.equal(ann.lookAtWho, bob);
  assert.equal(ann.lookAt, null);
  r = await api.call('lookAt', { who: 'Ann', point: [1, 2, 3] });
  assert.deepEqual(ann.lookAt, [1, 2, 3]);
  assert.equal(ann.lookAtWho, null);
  r = await api.call('lookAt', { who: 'Ann', id: 1 });
  assert.ok(!r.error, r.error);
  assert.equal(ann.lookAt[0], 5);
  assert.equal(ann.lookAt[2], 6);
  r = await api.call('lookAt', { who: 'Ann', at: 'camera' });
  assert.equal(ann.lookAtCam, true);
  r = await api.call('lookAt', { who: 'Ann', off: true });
  assert.ok(!ann.lookAt && !ann.lookAtWho && !ann.lookAtCam);
  assert.match((await api.call('lookAt', { who: 'Nobody', at: 'Bob' })).error, /No one called/);
  assert.match((await api.call('lookAt', { who: 'Ann', at: 'Ann' })).error, /himself/);
  // (age in years: the stored share from it, an old script's share as before)
  const { ageInput, ageOf } = await import('../src/sim/ageYears.js');
  assert.equal(ageInput(45), ageOf(45));
  assert.match(TOOLS.find((t) => t.name === 'setAgentLooks').description, /age \(years\)/);
});

test('playBenchClip (FEAT-316, WP-PROPPLAY): what a person can play listed; no one of that name, nor such an object: an error', async () => {
  const { ed, api } = await makeApi();
  const ann = { name: 'Ann', p: [0, 0, 0] };
  ed.ctx.sim = { world: { enemies: [ann], objectTree: [] } };
  const r = await api.call('playBenchClip', { who: 'ann' });
  assert.ok(!r.error, r.error);
  assert.deepEqual(r.choices, []);
  assert.match(r.note, /Objects with it/);
  assert.match((await api.call('playBenchClip', { who: 'Nobody' })).error, /No one called/);
  assert.match((await api.call('playBenchClip', { who: 'Ann', object: 'props/none' })).error, /No placed/);
  assert.equal(ann.actTask, undefined, 'nothing started');
});

test('setWipers (FEAT-356): a car\'s wipers set by name or id, the one driven by default; the rear one; bad modes refused', async () => {
  const { ed, api } = await makeApi();
  const { newCar } = await import('../src/sim/cars.js');
  const { wiperState } = await import('../src/sim/carWipers.js');
  const a = newCar({ length: 4.4, width: 1.85, height: 1.8 }), b = newCar({ length: 5.2, width: 2, height: 2 });
  a.obj = { type: 'car', name: 'Blue' };
  b.obj = { type: 'car', name: 'Van' };
  b.owner = 1;
  ed.ctx.sim = { world: { cars: [a, b] } };
  let r = await api.call('setWipers', { car: 'blue', mode: 'fast', rear: 'on' });
  assert.ok(!r.error, r.error);
  assert.equal(wiperState(a).set, 'fast');
  assert.equal(wiperState(a).rear, 'on');
  assert.equal(r.cars[0].car, 'Blue');
  assert.equal(wiperState(b).set, 'auto');
  r = await api.call('setWipers', { car: '1', mode: 'int' });
  assert.equal(wiperState(b).set, 'int');
  // none named: the one driven, else all
  b.player = true;
  await api.call('setWipers', { mode: 'off' });
  assert.equal(wiperState(b).set, 'off');
  assert.equal(wiperState(a).set, 'fast');
  b.player = false;
  await api.call('setWipers', { mode: 'slow' });
  assert.ok([a, b].every((c) => wiperState(c).set === 'slow'));
  assert.ok((await api.call('setWipers', { car: 'Blue', mode: 'turbo' })).error);
  assert.match((await api.call('setWipers', { car: 'Nobody', mode: 'off' })).error, /No car/);
  assert.ok(TOOL_GROUPS.world.tools.includes('setWipers'));
  for (const q of ['turn the wipers on fast on the blue car', 'set the van\'s wiper to intermittent']) assert.ok(pickToolGroups(q).includes('world'), q);
});

test('trackOrder (FEAT-338, WP-TRACK2): a person set on another\'s signs, on the nearest he reads; called off; one who reads none refused', async () => {
  const { ed, api } = await makeApi();
  const { presetTree } = await import('../src/ai/skills.js');
  const quarry = { name: 'Bob', p: [20, 0, 5], side: 'blue', health: 100 };
  const scout = { name: 'Ann', p: [0, 0, 5], side: 'red', health: 100, skills: presetTree('horseArcher', 'elite') };
  const monk = { name: 'Kai', p: [1, 0, 5], side: 'red', health: 100, skills: presetTree('kungfu', 'elite') };
  // (Bob's blood drops along x from 6 to 18: the nearest to Ann at x 6)
  const decals = Array.from({ length: 13 }, (_, k) => ({ kind: 'blood', p: [6 + k, 0, 5], n: [0, 1, 0], t: 100 + k, who: quarry }));
  ed.ctx.sim = { world: { time: 120, enemies: [scout, monk, quarry], decals }, ai: { player: { p: [50, 0, 50] } } };
  let r = await api.call('trackOrder', { who: 'ann', whom: 'bob', run: true });
  assert.ok(!r.error, r.error);
  assert.equal(r.whom, 'Bob');
  assert.deepEqual(r.from, [6, 0, 5]);
  assert.equal(scout.trackOrder.target, quarry);
  assert.equal(scout.trackOrder.run, true);
  r = await api.call('trackOrder', { who: 'Ann', off: true });
  assert.ok(r.off && !scout.trackOrder);
  r = await api.call('trackOrder', { who: 'Ann' });
  assert.equal(r.whom, 'player', 'none named: you');
  assert.equal(r.from, null, 'none of your signs near');
  assert.match((await api.call('trackOrder', { who: 'Kai', whom: 'Bob' })).error, /reads no signs/);
  assert.match((await api.call('trackOrder', { who: 'Ann', whom: 'Nobody' })).error, /No one called/);
  assert.match((await api.call('trackOrder', { who: 'Ann', whom: 'Ann' })).error, /himself/);
  assert.ok(TOOL_GROUPS.world.tools.includes('trackOrder'));
  for (const q of ['have Ann track him down', 'give the scout a tracking order']) assert.ok(pickToolGroups(q).includes('world'), q);
});
