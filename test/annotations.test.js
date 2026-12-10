import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { installFakeDom } from './fakeDom.js';
import { TOOLS, toolNamed, checkArgs, mcpTools } from '../src/editor/assistantTools.js';
import { notesOf, normalizeNotes, normalizeNote, notePosition, offsetFrom, addNote, editNote, replyNote, resolveNote, deleteNote, changeNotes, filterNotes, notesContext, nextNoteId, normalizeSketch, pinSize, PIN, stripUids, noteLabel } from '../src/editor/annotations.js';
import { toSceneFile, sceneFileText, readSceneFile } from '../src/editor/sceneFile.js';
import { systemPrompt } from '../src/editor/assistantOllama.js';
import { PAGE_RESOURCES, BridgeClient } from '../src/editor/assistantBridge.js';

// Spatial annotations (TODO 43; PLAN3 FN): notes pinned in the world (src/editor/annotations.js), kept with
// the scene, each change one undo step; the assistant's tools on them (src/editor/assistantTools.js,
// assistantApi.js), its resource engine://annotations through the bridge (scripts/mcp-server.mjs).

installFakeDom();
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() };
}

function scene() {
  return {
    name: 'Notes test',
    world: { size: [40, 6, 40], h: 0.25, ground: 'soil' },
    objects: [
      { type: 'wall', params: { length: 4, height: 2, thickness: 0.3, material: 'concrete' }, x: 10, z: 10, rotation: 0 },
      { type: 'crate', params: {}, x: 5, z: 6, rotation: 0 },
    ],
  };
}

/** An editor of the real Editor's undo (snapshot, pushUndo, doUndo, doRedo, restore) over a little scene. */
async function makeEditor() {
  const { Editor } = await import('../src/editor/editor.js');
  const { defaultWeather } = await import('../src/sim/weather.js');
  let S = scene();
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
  };
  const ed = Object.create(Editor.prototype);
  let refreshed = 0;
  Object.assign(ed, { ctx, sel: -1, undo: [], redo: [], mode: 'edit', rigAgent: 'Foot soldier', rigKind: 'human', terrainMode: { quickRestore: () => false, k: -1 }, select(i) { ed.sel = i; }, annotations: { refresh: () => refreshed++ }, refreshed: () => refreshed });
  return ed;
}
async function makeApi() {
  const ed = await makeEditor();
  const { AssistantApi } = await import('../src/editor/assistantApi.js');
  return { ed, api: new AssistantApi(ed, { storage: memory(), fetchText: async () => '' }) };
}

test('a note made sound: its fields, kinds, statuses, sketch limits; ids unique', () => {
  const n = normalizeNote({ text: 'Fix this', target: { kind: 'object', ref: 'oabc', offset: [0, 1.5, 0] } });
  assert.deepEqual(Object.keys(n), ['id', 'target', 'position', 'text', 'sketch', 'author', 'status', 'created', 'updated', 'thread']);
  assert.equal(n.author, 'user');
  assert.equal(n.status, 'open');
  assert.deepEqual(n.target, { kind: 'object', ref: 'oabc', offset: [0, 1.5, 0] });
  assert.equal(normalizeNote({ target: { kind: 'nope' } }).target.kind, 'point');
  assert.equal(normalizeNote({ status: 'maybe', author: 'robot' }).status, 'open');
  assert.equal(normalizeNote({ text: 'x'.repeat(5000) }).text.length, 2000);
  const sk = normalizeSketch({ strokes: [[[0, 0], [2, -3], [0.5, 0.5]], [[0, 0]]] });
  assert.deepEqual(sk.strokes, [[[0, 0], [1, -1], [0.5, 0.5]]], 'clamped; a stroke of one point dropped');
  assert.equal(normalizeSketch({ strokes: [] }), null);
  const L = normalizeNotes([{ id: 'n2' }, { id: 'n2' }, {}]);
  assert.equal(new Set(L.map((q) => q.id)).size, 3);
  assert.equal(nextNoteId(L), `n${Math.max(...L.map((q) => +q.id.slice(1))) + 1}`);
  assert.match(noteLabel({ ...n, status: 'question' }), /^❓ Fix this/);
});

test('kept with the scene: a scene file round trip keeps the notes; an old file loads unchanged', () => {
  const S = scene();
  const L = [];
  addNote(L, { target: { kind: 'object', ref: 'o1', offset: [0.5, 1.2, -0.3] }, position: [10.5, 1.2, 9.7], text: 'Make this brick', sketch: { strokes: [[[-0.5, 0], [0.5, 0.2]]] } }, '2026-12-10T10:00:00.000Z');
  addNote(L, { target: { kind: 'terrain', ref: null, offset: [0, 0.1, 0] }, position: [20, 0.1, 22], text: 'A forest here?', author: 'assistant', status: 'question' }, '2026-12-10T10:01:00.000Z');
  replyNote(L, 'n2', { text: 'Yes, needles', author: 'user' }, '2026-12-10T10:02:00.000Z');
  S.annotations = L;
  S.objects[0].uid = 'o1';
  const text = sceneFileText(toSceneFile(S, {}));
  const back = readSceneFile(text);
  assert.deepEqual(back.scene.annotations, L, 'the notes as they were');
  assert.equal(back.scene.objects[0].uid, 'o1', 'the object keeps the uid its note names');
  assert.deepEqual(normalizeNotes(back.scene.annotations), L, 'sound as saved');
  // an old file: no notes field written, nothing added
  const old = scene();
  const f = readSceneFile(sceneFileText(toSceneFile(old, {})));
  assert.equal('annotations' in f.scene, false);
  assert.deepEqual(notesOf(f.scene), []);
  assert.deepEqual(f.scene.objects, old.objects);
});

test('a note follows its object (moved, turned); the object gone, it stays where it was seen; the ground under a terrain note', () => {
  const S = scene();
  S.objects[0].uid = 'w1';
  const entries = S.objects.map((node) => ({ node, parent: -1 }));
  const rec0 = S.objects[0];
  const off = offsetFrom([11, 2, 10], rec0, 0);
  assert.deepEqual(off, [1, 2, 0]);
  const n = normalizeNote({ target: { kind: 'object', ref: 'w1', offset: off }, position: [11, 2, 10] });
  assert.deepEqual(notePosition(n, { entries }), [11, 2, 10]);
  S.objects[0].x = 15;
  S.objects[0].z = 3;
  assert.deepEqual(notePosition(n, { entries }), [16, 2, 3], 'moved with it');
  S.objects[0].rotation = 90;
  const p = notePosition(n, { entries });
  assert.ok(Math.abs(p[0] - 15) < 1e-9 && Math.abs(p[2] - 2) < 1e-9, `turned with it: ${p}`);
  // its record in the world (a child's, a rebuilt one) wins over the node; its origin's height
  assert.deepEqual(notePosition(n, { entries, rec: () => ({ x: 1, z: 1, rotation: 0 }), originY: () => 3 }), [2, 5, 1]);
  // gone: where it was last seen
  assert.deepEqual(notePosition(n, { entries: [] }), [11, 2, 10]);
  // a terrain note rides the ground there
  const t = normalizeNote({ target: { kind: 'terrain', offset: [0, 0.1, 0] }, position: [5, 1, 5] });
  assert.deepEqual(notePosition(t, { groundY: () => 3 }), [5, 3.1, 5]);
  assert.equal(notePosition(normalizeNote({ target: { kind: 'rig', ref: 'Knight', part: 'head' } }), {}), null);
  // a duplicate is another object
  assert.equal(stripUids({ uid: 'a', children: [{ uid: 'b' }] }).children[0].uid, undefined);
  // pins: larger far off, hidden past the range
  assert.ok(pinSize(50) > pinSize(5) && pinSize(PIN.range + 1) === 0 && pinSize(1000) === 0);
});

test('edits: add, edit, reply, resolve, delete; filters; the context for the prompt', () => {
  const L = [];
  const a = addNote(L, { target: { kind: 'point' }, position: [0, 0, 0], text: 'one' });
  const b = addNote(L, { target: { kind: 'point' }, position: [30, 0, 30], text: 'two', author: 'assistant', status: 'question' });
  editNote(L, a.id, { text: 'one!' });
  assert.equal(L[0].text, 'one!');
  assert.throws(() => editNote(L, a.id, { status: 'maybe' }), /status/);
  replyNote(L, b.id, { text: 'answer', status: 'open' });
  assert.equal(L[1].thread.length, 1);
  assert.equal(L[1].status, 'open');
  resolveNote(L, a.id, { text: 'done it', author: 'assistant' });
  assert.equal(L[0].status, 'done');
  assert.equal(L[0].thread[0].author, 'assistant');
  assert.equal(filterNotes(L, { status: 'unresolved' }).length, 1);
  assert.equal(filterNotes(L, { author: 'assistant' }).length, 1);
  assert.equal(filterNotes(L, { near: [1, 1], radius: 5 }).length, 1);
  assert.deepEqual(notesContext(L, { near: [29, 29] }).map((q) => q.id), [b.id], 'open ones, the nearest first');
  assert.match(systemPrompt({ annotations: notesContext(L) }), /Open notes near the selection.*two/);
  assert.doesNotMatch(systemPrompt({}), /Open notes near/);
  deleteNote(L, a.id);
  assert.deepEqual(L.map((q) => q.id), [b.id]);
  assert.throws(() => deleteNote(L, 'n99'), /No annotation "n99"/);
});

test('the user’s changes are one undo step each (add, edit, resolve, delete), the world not rebuilt; mixed with a scene’s undo', async () => {
  const ed = await makeEditor();
  let rebuilt = 0;
  ed.rebuild = () => rebuilt++;
  const s0 = ed.state();
  const id = changeNotes(ed, 'A note', (L) => addNote(L, { target: { kind: 'point' }, position: [1, 0, 1], text: 'first' }).id);
  assert.equal(notesOf(ed.ctx.scene).length, 1);
  changeNotes(ed, 'edited', (L) => editNote(L, id, { text: 'second' }));
  changeNotes(ed, 'done', (L) => resolveNote(L, id));
  assert.equal(notesOf(ed.ctx.scene)[0].status, 'done');
  // a scene change (a string snapshot) between them
  ed.snapshot();
  ed.ctx.scene.objects[1].x = 7;
  changeNotes(ed, 'deleted', (L) => deleteNote(L, id));
  assert.equal(notesOf(ed.ctx.scene).length, 0);
  assert.equal('annotations' in ed.ctx.scene, false, 'none left: the field left out');
  assert.equal(ed.undo.length, 5);
  ed.doUndo();
  assert.equal(notesOf(ed.ctx.scene)[0].status, 'done', 'undo: the delete');
  ed.doUndo();
  assert.equal(ed.ctx.scene.objects[1].x, 5, 'undo: the scene’s own step');
  assert.equal(notesOf(ed.ctx.scene)[0].status, 'done');
  ed.doUndo();
  assert.equal(notesOf(ed.ctx.scene)[0].status, 'open', 'undo: the resolve');
  ed.doUndo();
  assert.equal(notesOf(ed.ctx.scene)[0].text, 'first', 'undo: the edit');
  ed.doUndo();
  assert.equal(ed.state(), s0, 'undo: the add; the scene as it was');
  ed.doRedo();
  assert.equal(notesOf(ed.ctx.scene)[0].text, 'first', 'redo');
  assert.equal(rebuilt, 0, 'the world never rebuilt for a note');
  assert.ok(ed.refreshed() >= 7, 'the pins and list refreshed each time');
});

test('the tools: in the one table, valid schemas, the edits previewed', () => {
  for (const name of ['listAnnotations', 'getAnnotation', 'addAnnotation', 'replyToAnnotation', 'resolveAnnotation']) assert.ok(toolNamed(name), name);
  assert.equal(toolNamed('listAnnotations').kind, 'read');
  assert.equal(toolNamed('getAnnotation').kind, 'read');
  for (const n of ['addAnnotation', 'replyToAnnotation', 'resolveAnnotation']) {
    assert.equal(toolNamed(n).kind, 'edit');
    assert.ok(toolNamed(n).input.properties.apply, `${n} takes apply`);
  }
  const add = toolNamed('addAnnotation').input;
  assert.deepEqual(checkArgs(add, { text: 'Here?', x: 3, z: 4, status: 'question' }), []);
  assert.ok(checkArgs(add, { x: 3 }).some((s) => /text: required/.test(s)));
  assert.ok(checkArgs(add, { text: 'a', status: 'maybe' }).some((s) => /one of/.test(s)));
  assert.deepEqual(checkArgs(toolNamed('listAnnotations').input, { status: 'unresolved', author: 'user', near: 0 }), []);
  assert.ok(checkArgs(toolNamed('resolveAnnotation').input, {}).some((s) => /id: required/.test(s)));
  const M = mcpTools();
  assert.equal(M.find((m) => m.name === 'listAnnotations').annotations.readOnlyHint, true);
  assert.equal(M.find((m) => m.name === 'addAnnotation').annotations.readOnlyHint, false);
  assert.equal(TOOLS.filter((t) => /Annotation/.test(t.name)).length, 5);
});

test('the assistant’s notes: previewed (nothing changes), applied as one undo step, authored assistant; read with what they point at', async () => {
  const { ed, api } = await makeApi();
  ed.sel = 0;
  const s0 = ed.state();
  const P = await api.call('addAnnotation', { text: 'Is this wall meant to be concrete?', status: 'question' });
  assert.equal(P.preview, true, P.error);
  assert.match(P.summary, /question.*on wall 0/i);
  assert.ok(P.changes.some((c) => c.path.startsWith('[0]')), 'what would change: a note');
  assert.ok(P.ghost?.rings?.length, 'a ring where it would go');
  assert.equal(ed.state(), s0, 'a preview changes nothing (not even the object’s uid)');
  assert.equal(ed.undo.length, 0);
  const A = await api.call('applyPreview', { previewId: P.previewId });
  assert.equal(A.applied, true);
  assert.equal(A.annotationId, 'n1');
  const n = notesOf(ed.ctx.scene)[0];
  assert.equal(n.author, 'assistant');
  assert.equal(n.status, 'question');
  assert.equal(n.target.kind, 'object');
  assert.equal(n.target.ref, ed.ctx.scene.objects[0].uid, 'pinned to the wall by its uid');
  assert.equal(ed.undo.length, 1, 'one undo step');
  // a done mark on the ground, applied at once
  const D = await api.call('addAnnotation', { text: 'Planted a forest here', status: 'done', x: 20, z: 22, apply: true });
  assert.equal(D.applied, true);
  assert.equal(notesOf(ed.ctx.scene)[1].target.kind, 'terrain');
  // a rig part, a clip's moment
  assert.equal((await api.call('addAnnotation', { text: 'Elbow bends wrong', agent: 'Knight', part: 'foreArmL', apply: true })).applied, true);
  assert.match((await api.call('addAnnotation', { text: 'x', agent: 'Knight', part: 'tail' })).error, /part of a rig/);
  assert.equal((await api.call('addAnnotation', { text: 'Foot slides', clip: 'walk', time: 0.4, apply: true })).applied, true);
  // read: with what it points at
  const list = await api.call('listAnnotations', {});
  assert.equal(list.count, 4);
  assert.equal(list.annotations[0].about.object.type, 'wall');
  assert.equal(list.annotations[2].about.rig.part, 'foreArmL');
  assert.equal((await api.call('listAnnotations', { status: 'done' })).count, 1);
  assert.equal((await api.call('listAnnotations', { near: 0, radius: 3 })).count, 1);
  const G = await api.call('getAnnotation', { id: 'n1' });
  assert.equal(G.about.object.type, 'wall');
  assert.equal(G.about.object.params.material.value, 'concrete');
  assert.equal(G.selection.selected.type, 'wall');
  assert.equal((await api.call('getAnnotation', {})).annotation.id, 'n1', 'left out: the open one nearest the selection');
  assert.match((await api.call('getAnnotation', { id: 'n9' })).error, /No annotation/);
  // the user's note answered and resolved
  const R = await api.call('replyToAnnotation', { id: 'n1', text: 'Yes, as the plan says', apply: true });
  assert.equal(R.applied, true);
  const Z = await api.call('resolveAnnotation', { id: 'n1', text: 'Kept concrete' });
  assert.equal(Z.preview, true);
  assert.equal(notesOf(ed.ctx.scene)[0].status, 'question', 'still a preview');
  await api.call('applyPreview', { previewId: Z.previewId });
  assert.equal(notesOf(ed.ctx.scene)[0].status, 'done');
  assert.deepEqual(notesOf(ed.ctx.scene)[0].thread.map((r) => r.author), ['assistant', 'assistant']);
  // the context for the pane: the open ones
  assert.deepEqual(api.annotationsContext().map((q) => q.id).sort(), ['n2', 'n3', 'n4'].filter((k) => notesOf(ed.ctx.scene).find((q) => q.id === k).status !== 'done').sort());
  // undo, one step each
  const steps = ed.undo.length;
  await api.call('undo');
  assert.equal(notesOf(ed.ctx.scene)[0].status, 'question', 'undo: the resolve');
  assert.equal(ed.undo.length, steps - 1);
});

/** The bridge run as an MCP client runs it. */
function startBridge(token) {
  const script = fileURLToPath(new URL('../scripts/mcp-server.mjs', import.meta.url));
  const p = spawn(process.execPath, [script, '--port', '0', '--token', token], { stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '';
  const waiting = new Map();
  p.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const m = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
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
  return { p, port, rpc };
}
function post(port, path, headers, body) {
  return new Promise((res, rej) => {
    const q = http.request({ host: '127.0.0.1', port, path, method: 'POST', headers }, (r) => {
      r.resume();
      r.on('end', () => res({ ok: r.statusCode < 300, status: r.statusCode }));
    });
    q.on('error', rej);
    q.end(body);
  });
}
/** A fake editor page: the bridge's events read, each answered by the page's own BridgeClient over a real AssistantApi. */
function fakePage(port, token, client) {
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
          if (ev === 'request') client.onRequest(data);
        }
      });
    });
  });
}

test('engine://annotations through the bridge: listed, read from the page (its BridgeClient, a real AssistantApi), the tools called', async (t) => {
  assert.equal(PAGE_RESOURCES['engine://annotations'], 'listAnnotations');
  const { ed, api } = await makeApi();
  ed.sel = 1;
  await api.call('addAnnotation', { text: 'Move the crate?', apply: true });
  const token = 'tok_' + Math.random().toString(36).slice(2, 12);
  const B = startBridge(token);
  t.after(() => B.p.kill());
  const port = await B.port;
  await B.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  const client = new BridgeClient(api, { fetch: (url, init) => post(port, '/page/reply', { ...init.headers, Origin: 'http://localhost:5244' }, init.body) });
  client.port = port;
  client.token = token;
  const page = await fakePage(port, token, client);
  t.after(() => page.destroy());
  const res = await B.rpc('resources/list', {});
  assert.ok(res.result.resources.some((r) => r.uri === 'engine://annotations'));
  const read = await B.rpc('resources/read', { uri: 'engine://annotations' });
  const L = JSON.parse(read.result.contents[0].text);
  assert.equal(L.count, 1);
  assert.equal(L.annotations[0].text, 'Move the crate?');
  assert.equal(L.annotations[0].about.object.type, 'crate');
  const R = await B.rpc('tools/call', { name: 'resolveAnnotation', arguments: { id: 'n1', text: 'Left it', apply: true } });
  assert.equal(R.result.isError, false, R.result.content[0].text);
  assert.equal(notesOf(ed.ctx.scene)[0].status, 'done');
  const tools = await B.rpc('tools/list', {});
  assert.ok(['listAnnotations', 'getAnnotation', 'addAnnotation', 'replyToAnnotation', 'resolveAnnotation'].every((n) => tools.result.tools.some((x) => x.name === n)));
});
