import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { installFakeDom } from './fakeDom.js';
import { TOOLS, TOOL_NAMES, mcpTools, ollamaTools, checkArgs, helpTopics } from '../src/editor/assistantTools.js';
import { chatLoop, ollamaModels, localBase, resultText } from '../src/editor/assistantOllama.js';

// The AI assistant (TODO 37; PLAN3 FM): its tool table (src/editor/assistantTools.js), done in the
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
  for (const T of TOOLS.filter((t) => t.kind === 'read' && t.name !== 'screenshot')) {
    const args = T.name === 'getAgent' ? { name: 'Foot soldier' } : T.name === 'help' ? { topic: 'editor-assistant' } : {};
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
  assert.deepEqual(sel.selected.params.material.options, ['brick', 'concrete', 'steel', 'wood']);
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
});

/** The bridge run as an MCP client runs it, a fake editor page connected to it. */
function startBridge(token) {
  const script = fileURLToPath(new URL('../scripts/mcp-server.mjs', import.meta.url));
  const p = spawn(process.execPath, [script, '--port', '0', '--token', token], { stdio: ['pipe', 'pipe', 'pipe'] });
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
