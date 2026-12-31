// The generation tools (FEAT-3, FEAT-4: src/editor/assistantGenerate.js) for the Chat, Continue and MCP: their
// media argument read (mediaFile), a file read by the MCP server (scripts/mcpFiles.mjs), and a 📦 Objects library
// object placed in the world by placeObject { object } (src/editor/assistantApi.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TOOLS, checkArgs, pickToolGroups } from '../src/editor/assistantTools.js';
import { mediaFile } from '../src/editor/assistantGenerate.js';
import { inlineFile, GENERATE } from '../scripts/mcpFiles.mjs';
import { routeIntent, intentFallback } from '../src/editor/assistantIntent.js';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('the generation tools: in the table, their own group, picked by their words', () => {
  for (const n of ['modelFromPhoto', 'modelFromPointCloud', 'clipFromVideo']) {
    const T = TOOLS.find((t) => t.name === n);
    assert.ok(T, n);
    assert.equal(T.kind, 'view', `${n}: done when called (no preview: it takes minutes)`);
    assert.ok(GENERATE.has(n), `${n}: the MCP server's long timeout`);
  }
  const P = TOOLS.find((t) => t.name === 'modelFromPhoto').input;
  assert.deepEqual(checkArgs(P, { file: 'C:/x.jpg', matte: 'auto', resolution: 512 }), []);
  assert.deepEqual(checkArgs(P, { image: 'x', server: 'https://gpu.example:8080' }), [], 'a rented GPU server URL is a field');
  assert.ok(checkArgs(P, { image: 'x', resolution: 700 }).length, '512 or 1024');
  assert.deepEqual(checkArgs(P, { image: 'x', subject: 'animal:horse', make: true }), [], 'WP-PICPERSON: what it shows, and made');
  assert.deepEqual(checkArgs(P, { image: 'x', objectOnly: true }), [], 'FEAT-478: just the object');
  const PS = TOOLS.find((t) => t.name === 'pictureStep');
  assert.ok(PS, 'FEAT-478: a picture object\'s steps on demand');
  assert.deepEqual(checkArgs(PS.input, { step: 'find' }), []);
  assert.deepEqual(checkArgs(PS.input, { object: 'Bride', step: 'make', subject: 'person' }), []);
  assert.ok(checkArgs(PS.input, { step: 'rig' }).length, 'find or make (rig: objectMotion)');
  assert.ok(checkArgs(PS.input, {}).length, 'its step needed');
  assert.ok(pickToolGroups('make a 3D model from this photo').includes('generate'));
  assert.ok(pickToolGroups('motion capture from a video of me').includes('generate'));
  assert.ok(pickToolGroups('Generate a Porsche Carrera').includes('generate'), 'named text requests enter generation instead of only the generic catalog');
  assert.deepEqual(checkArgs(TOOLS.find((t) => t.name === 'placeObject').input, { object: 'camel', x: 1, z: 2 }), [], 'placeObject: object in place of type');
});

test('intent routing: generation and object requests split with bounded groups', () => {
  assert.equal(intentFallback('Generate a Porsche Carrera from this photo').subtasks[0].role, 'generation');
  assert.deepEqual(intentFallback('Bevel the crate and unwrap its UV').subtasks[0].groups, ['look', 'objects', 'materials']);
  assert.equal(intentFallback('Place a forest at 20, 30').subtasks[0].role, 'editor');
});

test('mediaFile: a data URL, plain base64 with its mime, a URL; else a clear error', async () => {
  const a = await mediaFile(`data:image/png;base64,${PNG}`, { name: 'dot' });
  assert.equal(a.name, 'dot.png');
  assert.equal(a.type, 'image/png');
  assert.equal(new Uint8Array(await a.arrayBuffer())[1], 0x50, 'the PNG bytes');
  const b = await mediaFile(PNG, { name: 'b', mime: 'image/png' });
  assert.equal(b.size, a.size);
  const c = await mediaFile('data:text/plain,1%202%203', { name: 'pts.xyz' });
  assert.equal(await c.text(), '1 2 3');
  await assert.rejects(() => mediaFile('', { what: 'image' }), /image: a data URL/);
});

test('the MCP server reads file into the media argument (its name kept); a missing file is said', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-'));
  const p = path.join(dir, 'camel.jpg');
  fs.writeFileSync(p, Buffer.from(PNG, 'base64'));
  const r = inlineFile('modelFromPhoto', { file: p, matte: 'auto' });
  assert.equal(r.file, undefined);
  assert.equal(r.fileName, 'camel.jpg');
  assert.equal(r.matte, 'auto');
  assert.match(r.image, /^data:image\/jpeg;base64,iVBOR/);
  const ply = path.join(dir, 'scan.ply');
  fs.writeFileSync(ply, 'ply\n');
  assert.equal(inlineFile('modelFromPointCloud', { file: ply }).name, 'scan.ply', 'a cloud keeps its extension (its reader)');
  assert.throws(() => inlineFile('clipFromVideo', { file: path.join(dir, 'none.mp4') }), /no such file/);
  assert.deepEqual(inlineFile('placeObject', { file: p }), { file: p }, 'other tools: untouched');
  fs.rmSync(dir, { recursive: true });
});

test('placeObject { object }: a 📦 library object placed as + Add does (a preview, then one undo step)', async () => {
  const { registerEntries } = await import('../src/objects/modelLibrary.js');
  const { AssistantApi } = await import('../src/editor/assistantApi.js');
  const { Editor } = await import('../src/editor/editor.js');
  registerEntries([{ id: 'gen-camel', name: 'camel', source: 'imported', parts: [{ name: 'body', color: '#b08850', material: 'fabric' }], collision: { mode: 'box' }, shape: { min: [-1, 0, -0.4], max: [1, 2.2, 0.4], cell: 0.5, n: [4, 5, 2], cells: '', size: [2, 2.2, 0.8] } }]);
  const objects = [{ type: 'ground', params: { width: 40, depth: 40 }, x: 20, z: 20 }];
  const ed = Object.assign(Object.create(Editor.prototype), { ctx: { scene: { world: { size: [40, 10, 40] }, objects } }, undo: [], redo: [], sel: -1 });
  ed.snapshot = () => ed.undo.push(JSON.stringify(objects));
  ed.rebuild = () => {};
  ed.selectNode = () => {};
  ed.entries = (S = ed.ctx.scene) => S.objects.map((node, i) => ({ id: i, node }));
  const api = new AssistantApi(ed, { storage: null });
  api.entries = ed.entries;
  api.groundY = () => 0;
  const L = await api.call('listObjectTypes', { query: 'camel' });
  assert.ok(L.objects?.some((o) => o.object === 'camel'), 'listed with the types');
  const P = await api.call('placeObject', { object: 'Camel', x: 5, z: 6, scale: 2 });
  assert.equal(P.preview, true, P.error);
  assert.match(P.summary, /📦 camel at 5, 6, scaled 2/);
  assert.deepEqual(P.ghost.box.slice(3), [4, 4.4, 1.6]);
  const A = await api.call('applyPreview', { previewId: P.previewId });
  assert.equal(A.applied, true, A.error);
  const o = objects.at(-1);
  assert.equal(o.type, 'imported');
  assert.equal(o.params.id, 'gen-camel');
  assert.equal(o.params.scale, 2);
  assert.match((await api.call('placeObject', { object: 'unicorn', x: 1, z: 1 })).error, /No object "unicorn".*camel/);
  assert.match((await api.call('placeObject', { x: 1, z: 1 })).error, /type .* or object/);
});
