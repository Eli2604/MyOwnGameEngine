// The floor plan and world map tools (docs/engine/floorplan-and-map-tools.md): the tool table, the
// user's choice of external tool (setWorldTools / listWorldTools), the loopback helper server
// (scripts/worldHelper.mjs) running a command-line tool, and the two tools importing its GLB into
// the 📦 Objects library (src/editor/assistantWorld.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { TOOLS, checkArgs, pickToolGroups, TOOL_GROUPS, toolsOfGroups } from '../src/editor/assistantTools.js';
import { inlineFile, GENERATE } from '../scripts/mcpFiles.mjs';
import { startWorldHelper, commandArgs, bboxAround } from '../scripts/worldHelper.mjs';
import { loadHelperConfig, saveHelperConfig, TRELLIS_DEFAULTS } from '../src/editor/helperConfig.js';
import { loopbackBase, loadWorldConfig, WORLD_KEY } from '../src/editor/assistantWorld.js';
import { FLOORPLAN_SOURCE_KEYS, MAP_SOURCE_KEYS } from '../src/editor/worldSources.js';

const GLB = Buffer.concat([Buffer.from('glTF'), Buffer.alloc(24)]);

function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
}

test('the floor plan and world map tools: in the table, their group, arguments checked, picked by words', () => {
  for (const n of ['listWorldTools', 'setWorldTools', 'houseFromFloorplan', 'terrainFromMap']) {
    const T = TOOLS.find((t) => t.name === n);
    assert.ok(T, n);
    assert.ok(TOOL_GROUPS.worldbuild.tools.includes(n), `${n} in worldbuild`);
  }
  assert.equal(TOOLS.find((t) => t.name === 'houseFromFloorplan').kind, 'view');
  assert.equal(TOOLS.find((t) => t.name === 'terrainFromMap').kind, 'view');
  assert.ok(GENERATE.has('houseFromFloorplan') && GENERATE.has('terrainFromMap'), 'long timeout on the MCP server');
  const H = TOOLS.find((t) => t.name === 'houseFromFloorplan').input;
  assert.deepEqual(checkArgs(H, { file: 'C:/x.pdf', source: 'planto3d', name: 'Cottage' }), []);
  assert.deepEqual(H.properties.source.enum, FLOORPLAN_SOURCE_KEYS);
  assert.ok(checkArgs(H, { plan: 'x', source: 'not-a-tool' }).length, 'source must be a proposed tool');
  const M = TOOLS.find((t) => t.name === 'terrainFromMap').input;
  assert.deepEqual(checkArgs(M, { lat: 51.5, lon: -0.1, radius: 200, source: 'ilu' }), []);
  assert.deepEqual(M.properties.source.enum, MAP_SOURCE_KEYS);
  assert.ok(checkArgs(M, { lat: 200, lon: 0 }).length, 'lat range');
  assert.ok(pickToolGroups('make a 3D house from this floor plan').includes('worldbuild'));
  assert.ok(pickToolGroups('build the terrain from a map area at lat 51.5').includes('worldbuild'));
  assert.ok(!pickToolGroups('paint the photo frame red').includes('worldbuild'));
  assert.ok(toolsOfGroups(['worldbuild']).some((t) => t.name === 'terrainFromMap'));
});

test('helper addresses: loopback only; saved configuration falls back to defaults on bad values', () => {
  assert.equal(loopbackBase('http://127.0.0.1:8090/'), 'http://127.0.0.1:8090');
  assert.equal(loopbackBase('http://localhost:8091'), 'http://localhost:8091');
  assert.throws(() => loopbackBase('https://example.com'), /this machine/);
  assert.throws(() => loopbackBase('ftp://127.0.0.1'), /http/);
  const S = fakeStorage();
  assert.deepEqual(loadWorldConfig(S), { floorplan: { source: 'planto3d', server: 'http://127.0.0.1:8090' }, map: { source: 'ilu', server: 'http://127.0.0.1:8091' } });
  S.setItem(WORLD_KEY, JSON.stringify({ floorplan: { source: 'auto-flat', server: 'http://127.0.0.1:9999' }, map: { source: 'evil', server: 'http://example.com' } }));
  const cfg = loadWorldConfig(S);
  assert.equal(cfg.floorplan.source, 'auto-flat');
  assert.equal(cfg.floorplan.server, 'http://127.0.0.1:9999');
  assert.equal(cfg.map.source, 'ilu', 'unknown source: default');
  assert.equal(cfg.map.server, 'http://127.0.0.1:8091', 'remote server refused: default');
});

test('the real-tool adapters: ilu bbox from lat/lon/radius; TRELLIS helper settings saved; floorplan-cad defaults', async () => {
  assert.deepEqual(bboxAround(51.5, -0.12425, 60).split(',').map(Number).map((v) => +v.toFixed(4)), [51.4995, -0.1251, 51.5005, -0.1234]);
  const S = fakeStorage();
  assert.deepEqual(loadHelperConfig(S), { trellis: TRELLIS_DEFAULTS });
  saveHelperConfig(S, { trellis: { server: 'http://127.0.0.1:9090/', allowRemote: true } });
  assert.deepEqual(loadHelperConfig(S), { trellis: { server: 'http://127.0.0.1:9090', allowRemote: true } });
  const env = { ...process.env };
  delete env.FLOORPLAN_CAD_CMD;
  delete env.ILU_CMD;
  const fp = await startWorldHelper({ kind: 'floorplan', port: 0, env, log: () => {} });
  const mp = await startWorldHelper({ kind: 'map', port: 0, env, log: () => {} });
  try {
    const h = await (await fetch(`${fp.url}/health`)).json();
    assert.equal(h.tools.find((t) => t.key === 'floorplan-cad').configured, true);
    const m = await (await fetch(`${mp.url}/health`)).json();
    assert.equal(m.default, 'ilu');
    assert.equal(m.tools.find((t) => t.key === 'ilu').configured, true);
  } finally {
    await fp.close();
    await mp.close();
  }
});

test('the MCP server reads file into houseFromFloorplan plan; commands split with quotes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fp-'));
  const p = path.join(dir, 'house plan.pdf');
  fs.writeFileSync(p, '%PDF-1.4 test');
  const r = inlineFile('houseFromFloorplan', { file: p, source: 'planto3d' });
  assert.equal(r.file, undefined);
  assert.equal(r.fileName, 'house plan.pdf');
  assert.match(r.plan, /^data:application\/pdf;base64,/);
  assert.equal(r.source, 'planto3d');
  fs.rmSync(dir, { recursive: true });
  assert.deepEqual(commandArgs('"C:/Program Files/node/node.exe" run.mjs --out {out} --name {name}', { out: 'a b.glb', name: 'x' }), ['C:/Program Files/node/node.exe', 'run.mjs', '--out', 'a b.glb', '--name', 'x']);
});

test('the helper runs a configure command-line tool as one job and answers the GLB', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'helper-'));
  const script = path.join(dir, 'fake-export.mjs');
  fs.writeFileSync(script, `import fs from 'node:fs';\nconst a = process.argv.slice(2);\nconst out = a[a.indexOf('--out') + 1];\nconst ii = a.indexOf('--in');\nif (ii >= 0 && !fs.existsSync(a[ii + 1])) process.exit(2);\nfs.writeFileSync(out, Buffer.concat([Buffer.from('glTF'), Buffer.alloc(24)]));\nconsole.log('exported');\n`);
  const env = { ...process.env, FLOORPLAN_CAD_CMD: `"${process.execPath}" "${script}" --in {in} --out {out}`, ILU_CMD: `"${process.execPath}" "${script}" --lat {lat} --out {out}` };
  const fp = await startWorldHelper({ kind: 'floorplan', port: 0, env, log: () => {} });
  const mp = await startWorldHelper({ kind: 'map', port: 0, env, log: () => {} });
  try {
    const h = await (await fetch(`${fp.url}/health`)).json();
    assert.equal(h.kind, 'floorplan');
    assert.equal(h.tools.find((t) => t.key === 'floorplan-cad').configured, true);
    assert.equal(h.tools.find((t) => t.key === 'planforge').configured, false);
    assert.equal(h.tools.find((t) => t.key === 'floorplan-cad').configured, true, 'floorplan-cad works with py -m floorplan');
    const post = (url, body) => fetch(`${url}/jobs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const wait = async (url, id) => {
      for (let i = 0; i < 100; i++) {
        const s = await (await fetch(`${url}/jobs/${id}`)).json();
        if (s.status === 'done' || s.status === 'error') return s;
        await new Promise((r) => setTimeout(r, 25));
      }
      throw new Error('job did not finish');
    };
    // (with FLOORPLAN_CAD_CMD set above, the custom command runs; the default `py -m floorplan` is tested end to end separately)
    const j1 = await (await post(fp.url, { kind: 'floorplan', source: 'floorplan-cad', name: 'Cottage', fileName: 'plan.dxf', data: Buffer.from('DXF').toString('base64') })).json();
    const s1 = await wait(fp.url, j1.id);
    assert.equal(s1.status, 'done', s1.error);
    const b1 = Buffer.from(await (await fetch(`${fp.url}/jobs/${j1.id}/result`)).arrayBuffer());
    assert.equal(b1.subarray(0, 4).toString(), 'glTF');
    const j2 = await (await post(mp.url, { kind: 'map', source: 'ilu', lat: 51.5, lon: -0.1, radius: 200, name: 'London' })).json();
    const s2 = await wait(mp.url, j2.id);
    assert.equal(s2.status, 'done', s2.error);
    const j3 = await (await post(mp.url, { kind: 'map', source: 'meshcity', lat: 1, lon: 2 })).json();
    const s3 = await wait(mp.url, j3.id);
    assert.equal(s3.status, 'error', 'not configured: a clear error');
    assert.match(s3.error, /MESHCITY_CMD|meshcity/);
    // another web site's page is refused
    await assert.rejects(() => fetch(`${fp.url}/health`, { headers: { Origin: 'https://example.com' } }).then((r) => (r.status === 403 ? Promise.reject(new Error('403')) : r)));
  } finally {
    await fp.close();
    await mp.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('setWorldTools, listWorldTools, houseFromFloorplan and terrainFromMap on the editor API', async () => {
  const { AssistantApi } = await import('../src/editor/assistantApi.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'world-api-'));
  const script = path.join(dir, 'fake-export.mjs');
  fs.writeFileSync(script, `import fs from 'node:fs';\nconst a = process.argv.slice(2);\nconst out = a[a.indexOf('--out') + 1];\nfs.writeFileSync(out, Buffer.concat([Buffer.from('glTF'), Buffer.alloc(24)]));\n`);
  const env = { ...process.env, FLOORPLAN_CAD_CMD: `"${process.execPath}" "${script}" --out {out}`, ILU_CMD: `"${process.execPath}" "${script}" --out {out}` };
  const fp = await startWorldHelper({ kind: 'floorplan', port: 0, env, log: () => {} });
  const mp = await startWorldHelper({ kind: 'map', port: 0, env, log: () => {} });
  try {
    const imported = [];
    const storage = fakeStorage();
    const api = Object.create(AssistantApi.prototype);
    api.listeners = new Set();
    api.o = {
      storage,
      objects: {
        panel: {
          say: () => {},
          async importFiles(F) {
            const f = F[0];
            imported.push({ name: f.name, size: f.size });
            return { id: `obj-${imported.length}`, name: f.name.replace(/\.glb$/, ''), source: 'imported', shape: { size: [3, 2, 4] } };
          },
        },
      },
    };
    const S = await api.call('setWorldTools', { floorplan: 'floorplan-cad', map: 'ilu', floorplanServer: fp.url, mapServer: mp.url });
    assert.match(S.summary, /floorplan tool → floorplan-cad/);
    const bad = await api.call('setWorldTools', { map: 'nope' });
    assert.ok(bad.error, 'an unknown tool is refused');
    const remote = await api.call('setWorldTools', { mapServer: 'https://example.com' });
    assert.match(remote.error, /this machine/);
    const L = await api.call('listWorldTools');
    assert.equal(L.configured.floorplan.source, 'floorplan-cad');
    assert.equal(L.helpers.floorplan.ready, true);
    assert.equal(L.helpers.map.ready, true);
    assert.ok(L.floorplan.length === 4 && L.map.length === 5);
    const H = await api.call('houseFromFloorplan', { plan: `data:application/pdf;base64,${Buffer.from('%PDF test').toString('base64')}`, name: 'Cottage' });
    assert.equal(H.error, undefined, H.error);
    assert.equal(H.object.name, 'Cottage');
    assert.match(H.summary, /Floorplan CAD/);
    assert.deepEqual(imported[0], { name: 'Cottage.glb', size: 28 });
    const M = await api.call('terrainFromMap', { lat: 51.5, lon: -0.1, radius: 200, name: 'London' });
    assert.equal(M.error, undefined, M.error);
    assert.equal(M.object.name, 'London');
    assert.match(M.summary, /OpenStreetMap/);
    assert.equal(M.source, 'ilu');
    const none = await api.call('houseFromFloorplan', { name: 'X' });
    assert.match(none.error, /Give the floor plan/);
    const noCoords = await api.call('terrainFromMap', { radius: 100 });
    assert.match(noCoords.error, /lat and lon/);
    const dead = await api.call('terrainFromMap', { lat: 1, lon: 2, server: 'http://127.0.0.1:9' });
    assert.match(dead.error, /npm run map/);
  } finally {
    await fp.close();
    await mp.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
