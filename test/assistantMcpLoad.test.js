// PLAN3 GG: the MCP server's tools loaded on demand (loadTools / unloadTools, notifications/tools/list_changed)
// over stdio with a fake editor page; the word pattern that picks the 📦 Objects group; the groups' sizes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { TOOLS, TOOL_GROUPS, pickToolGroups, toolsOfGroups, mcpToolTokens } from '../src/editor/assistantTools.js';

/** The server over stdio: rpc() answers, and the notifications it sends (seen). */
function startBridge(token, extra = []) {
  const script = fileURLToPath(new URL('../scripts/mcp-server.mjs', import.meta.url));
  const p = spawn(process.execPath, [script, '--port', '0', '--token', token, ...extra], { stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '';
  const waiting = new Map();
  const seen = [];
  p.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const m = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      if (m.method) seen.push({ method: m.method, after: [...waiting.keys()].length });
      else waiting.get(m.id)?.(m);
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
      waiting.set(k, (m) => (waiting.delete(k), res(m)));
      p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: k, method, params })}\n`);
    });
  return { p, port, rpc, seen };
}
/** A fake editor page: each request answered by answer(q). */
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
            const body = JSON.stringify({ id: rq.id, result: answer(rq) });
            const w = http.request({ host: '127.0.0.1', port, path: '/page/reply', method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Engine-Token': token, Origin: 'http://localhost:5244' } }, (x) => x.resume());
            w.end(body);
          }
        }
      });
    });
  });
}
const names = async (B) => (await B.rpc('tools/list', {})).result.tools.map((t) => t.name);
const until = async (f, ms = 3000) => {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((r) => setTimeout(r, 10))) if (f()) return true;
  return false;
};
const INIT = { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } };

test('loadTools / unloadTools: a group added and dropped while connected, the client told (list_changed), its tools then callable', async (t) => {
  const token = 'tok_' + Math.random().toString(36).slice(2, 12);
  const B = startBridge(token, ['--tools', 'look,addAnnotation']);
  t.after(() => B.p.kill());
  const port = await B.port;
  const init = await B.rpc('initialize', INIT);
  assert.equal(init.result.capabilities.tools.listChanged, true, 'a subset: the list can change');
  assert.match(init.result.instructions, /loadTools/);
  let N = await names(B);
  for (const n of ['getScene', 'addAnnotation', 'bridgeStatus', 'loadTools', 'unloadTools']) assert.ok(N.includes(n), n);
  assert.ok(!N.includes('editMesh'));
  const list = (await B.rpc('tools/list', {})).result.tools;
  const load = list.find((x) => x.name === 'loadTools');
  assert.ok(load.inputSchema.properties.groups.items.enum.includes('objects') && !load.inputSchema.properties.groups.items.enum.includes('look'), 'only the groups not loaded');
  assert.match(load.description, /objects \(the 📦 Objects/);
  assert.deepEqual(list.find((x) => x.name === 'unloadTools').inputSchema.properties.groups.items.enum, ['look']);
  // not offered yet: the refusal names the group to load
  const refused = await B.rpc('tools/call', { name: 'editMesh', arguments: { op: 'extrude' } });
  assert.match(refused.error.message, /loadTools adds its group \(objects\)/);
  // loaded: the answer first, then the notification; the list has the group's tools
  const r = await B.rpc('tools/call', { name: 'loadTools', arguments: { groups: ['objects'] } });
  const L = JSON.parse(r.result.content[0].text);
  assert.deepEqual(L.loaded, ['objects']);
  assert.ok(L.tools.includes('editMesh') && L.tokens > 1000, JSON.stringify(L).slice(0, 200));
  assert.ok(await until(() => B.seen.some((s) => s.method === 'notifications/tools/list_changed')), 'list_changed sent');
  N = await names(B);
  for (const n of TOOL_GROUPS.objects.tools) assert.ok(N.includes(n), n);
  assert.ok(!(await B.rpc('tools/list', {})).result.tools.find((x) => x.name === 'loadTools').inputSchema.properties.groups.items.enum.includes('objects'));
  // its tools are called through the page
  const page = await fakePage(port, token, (q) => (q.name === 'getObject' ? { name: 'Crate', faces: 12 } : { error: 'no' }));
  t.after(() => page.destroy());
  const got = await B.rpc('tools/call', { name: 'getObject', arguments: {} });
  assert.match(got.result.content[0].text, /"faces": 12/);
  // loading it again changes nothing (no notification)
  const n0 = B.seen.length;
  const again = JSON.parse((await B.rpc('tools/call', { name: 'loadTools', arguments: { groups: ['objects'] } })).result.content[0].text);
  assert.deepEqual(again.loaded, []);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(B.seen.length, n0);
  // a group that is not one: an error listing those there are
  const bad = await B.rpc('tools/call', { name: 'loadTools', arguments: { groups: ['nope'] } });
  assert.equal(bad.result.isError, true);
  assert.match(bad.result.content[0].text, /No group nope.*scene/);
  // dropped: gone from the list (a single tool given by name stays)
  const d = JSON.parse((await B.rpc('tools/call', { name: 'unloadTools', arguments: { groups: ['objects', 'look'] } })).result.content[0].text);
  assert.deepEqual(d.dropped, ['objects', 'look']);
  assert.ok(await until(() => B.seen.filter((s) => s.method === 'notifications/tools/list_changed').length === 2));
  N = await names(B);
  assert.ok(!N.includes('editMesh') && !N.includes('getScene') && N.includes('addAnnotation') && N.includes('bridgeStatus'));
  assert.ok(!N.includes('unloadTools'), 'nothing left to drop');
});

test('the MCP server: all tools by default or --no-load: no loadTools, the list does not change', async (t) => {
  for (const extra of [[], ['--tools', 'look,objects', '--no-load']]) {
    const B = startBridge('tok_' + Math.random().toString(36).slice(2, 12), extra);
    t.after(() => B.p.kill());
    await B.port;
    const init = await B.rpc('initialize', INIT);
    assert.equal(init.result.capabilities.tools.listChanged, false, extra.join(' '));
    const N = await names(B);
    assert.ok(!N.includes('loadTools') && !N.includes('unloadTools') && N.includes('bridgeStatus'));
    assert.equal(N.length, extra.length ? toolsOfGroups(['look', 'objects']).length + 1 : TOOLS.length + 1);
    const c = await B.rpc('tools/call', { name: 'loadTools', arguments: { groups: ['scene'] } });
    assert.match(c.error.message, /Unknown tool/);
  }
});

test('pickToolGroups: object work calls for objects, other questions do not', () => {
  const objectWork = [
    'bevel the crate and put rust on its edges',
    'extrude the top face of the box by 20 cm',
    'inset the front faces and extrude them inwards',
    'add a loop cut along x in the middle',
    'cut a cylinder hole through the barrel with a boolean',
    'unwrap the uv of the crate',
    'import a texture into the lid’s normal slot',
    'put a decal of a skull on the door',
    'add edge wear to the metal trim',
    'show the object in wireframe from the top',
    'switch the view to x-ray',
    'in 📦 make the lid thicker',
    'open the crate in the objects module',
  ];
  for (const q of objectWork) assert.ok(pickToolGroups(q).includes('objects'), q);
  const other = [
    'make it rain at dusk',
    'add a jet fighter on the carrier’s deck',
    'give the soldier a beard',
    'a new cue in the script',
    'what is selected?',
    'record a video of the movie',
    'make a squad of four medics',
    'move the tree two metres north',
  ];
  for (const q of other) assert.ok(!pickToolGroups(q).includes('objects'), q);
});

test('the groups’ sizes (tools/list JSON, chars/4): objects trimmed, look + objects fits a small window', () => {
  const size = (g) => mcpToolTokens(toolsOfGroups(g));
  assert.ok(size(['objects']) < 2700, `objects ${size(['objects'])}`);
  assert.ok(size(['look', 'objects']) < 4000, `look,objects ${size(['look', 'objects'])}`);
  assert.ok(size(['scripts']) < 6800, `scripts ${size(['scripts'])}`);
  assert.ok(mcpToolTokens(TOOLS) < 31000, `all ${mcpToolTokens(TOOLS)}`);
});
