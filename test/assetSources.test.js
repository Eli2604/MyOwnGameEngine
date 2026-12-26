// FEAT-336 (WP-SOURCES): the free asset sources. Adapters on hand-trimmed answers (test/fixtures/assetSources/, shapes
// seen live 2026-12-24 but Blend Swap's: made by hand), the licence gate, the proxy's allow-list and key handling,
// the zip reader, the glTF packer, an import into a repo of its own (entry, LICENSE, GLB, CREDITS) and a pack zip.
// No network: every fetch is a stub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, existsSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import zlib from 'node:zlib';
import { licenceKey, licenceGate, gated, proxied, sourceGet, searchSource, ADAPTERS, RULES, sourceList } from '../src/objects/sources/index.js';
import { readZip } from '../src/objects/sources/zip.js';
import { packGlb, isGlb } from '../src/objects/sources/glbPack.js';
import { listPackModels, packModelFiles, packName } from '../src/objects/sources/packs.js';
import { fetchAsset, fromZip } from '../src/objects/sources/fetchAsset.js';
import { packSet } from '../src/objects/sources/texturePack.js';
import { parseProxyPath, refuse, upstreamHeaders, assetProxyHandler } from '../scripts/assetProxy.mjs';
import { importModel, importTexture, importHdri, licenceText, blendToGlb } from '../scripts/sourceImport.mjs';

const fx = (n) => JSON.parse(readFileSync(new URL(`./fixtures/assetSources/${n}`, import.meta.url), 'utf8'));

/** A get that answers from a table of URL → value (the URL as the adapter asked, before the proxy). */
function stubGet(table) {
  const asked = [];
  const get = async (url, opts = {}) => {
    asked.push({ url, ...opts });
    for (const [k, v] of Object.entries(table)) if (url.startsWith(k)) return typeof v === 'function' ? v(url, opts) : v;
    throw new Error(`no stub for ${url}`);
  };
  return { get, asked };
}

/** A zip made here: [{ name, data, deflate }]. */
function makeZip(files) {
  const locals = [];
  const cen = [];
  let off = 0;
  for (const f of files) {
    const raw = Buffer.from(f.data);
    const data = f.deflate ? zlib.deflateRawSync(raw) : raw;
    const name = Buffer.from(f.name);
    const crc = zlib.crc32 ? zlib.crc32(raw) : 0;
    const L = Buffer.alloc(30);
    L.writeUInt32LE(0x04034b50, 0); L.writeUInt16LE(20, 4); L.writeUInt16LE(f.deflate ? 8 : 0, 8);
    L.writeUInt32LE(crc, 14); L.writeUInt32LE(data.length, 18); L.writeUInt32LE(raw.length, 22); L.writeUInt16LE(name.length, 26);
    locals.push(L, name, data);
    const C = Buffer.alloc(46);
    C.writeUInt32LE(0x02014b50, 0); C.writeUInt16LE(20, 4); C.writeUInt16LE(20, 6); C.writeUInt16LE(f.deflate ? 8 : 0, 10);
    C.writeUInt32LE(crc, 16); C.writeUInt32LE(data.length, 20); C.writeUInt32LE(raw.length, 24); C.writeUInt16LE(name.length, 28); C.writeUInt32LE(off, 42);
    cen.push(C, name);
    off += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(cen);
  const E = Buffer.alloc(22);
  E.writeUInt32LE(0x06054b50, 0); E.writeUInt16LE(files.length, 8); E.writeUInt16LE(files.length, 10); E.writeUInt32LE(cd.length, 12); E.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat([...locals, cd, E]));
}

/** A tiny glTF: one triangle in an external .bin, one image by uri. */
function tinyGltf() {
  const pos = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const bin = new Uint8Array(pos.buffer);
  const gltf = {
    asset: { version: '2.0' },
    buffers: [{ uri: 'tri.bin', byteLength: bin.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bin.length }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    nodes: [{ mesh: 0 }],
    scenes: [{ nodes: [0] }],
    images: [{ uri: 'textures/c.png' }],
  };
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  return { gltf, bin, png };
}

/** The GLB's JSON chunk. */
const glbJson = (b) => {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + dv.getUint32(12, true))));
};

test('licence keys and the gate: CC0 in, CC-BY, NC and Royalty Free out; FreePBR never', () => {
  for (const l of ['CC0', 'CC0 1.0', 'CC0 Public Domain', 'cc_zero', 'cc0', 'Public Domain']) assert.equal(licenceKey(l), 'CC0', l);
  assert.equal(licenceKey('CC Attribution'), 'CC-BY');
  assert.equal(licenceKey('CC Attribution-NonCommercial'), 'CC-BY-NC');
  assert.equal(licenceKey('CC Attribution-NonCommercial-ShareAlike'), 'CC-BY-NC-SA');
  assert.equal(licenceKey('cc-by-nc'), 'CC-BY-NC');
  assert.equal(licenceKey('CC BY-ND 4.0'), 'CC-BY-ND');
  assert.equal(licenceKey('royalty_free'), 'Royalty Free');
  assert.equal(licenceKey('made by Bob'), 'unknown');
  assert.equal(licenceKey(null), 'unknown');
  assert.deepEqual(RULES.allowedLicences, ['CC0']);
  assert.equal(licenceGate('sketchfab', 'CC0 Public Domain').ok, true);
  for (const l of ['CC Attribution', 'CC Attribution-NonCommercial', 'royalty_free', 'cc-by-nc', 'whatever']) {
    const g = licenceGate('sketchfab', l);
    assert.equal(g.ok, false, l);
    assert.match(g.why, /not allowed|unknown/);
  }
  assert.equal(licenceGate('freepbr', 'CC0').ok, false);
  assert.match(licenceGate('freepbr', 'CC0').why, /redistribut/);
  assert.equal(licenceGate('nowhere', 'CC0').ok, false);
  // (a wider rule, given: CC-BY then passes)
  assert.equal(licenceGate('sketchfab', 'CC Attribution', ['CC0', 'CC-BY']).ok, true);
  assert.ok(sourceList().some((s) => s.id === 'kenney' && s.pack) && sourceList().some((s) => s.id === 'freepbr' && s.linkOnly));
});

test('Poly Haven: search by words, a model\'s glTF files, a texture\'s maps', async () => {
  const { get, asked } = stubGet({ 'https://api.polyhaven.com/assets?t=models': fx('polyhaven.assets.json'), 'https://api.polyhaven.com/files/ArmChair_01': fx('polyhaven.files.json'), 'https://api.polyhaven.com/files/red_brick': fx('polyhaven.texfiles.json') });
  const r = await searchSource('polyhaven', get, { q: 'chair', type: 'models' });
  assert.ok(r.items.length >= 2);
  assert.ok(r.items.every((i) => /chair/i.test(i.title + i.tags.join(' '))));
  const a = r.items.find((i) => i.id === 'ArmChair_01');
  assert.equal(a.licence, 'CC0');
  assert.equal(a.importable, true);
  assert.equal(a.author, 'Kirill Sannikov');
  assert.equal(a.url, 'https://polyhaven.com/a/ArmChair_01');
  assert.match(a.thumb, /^https:\/\/cdn\.polyhaven\.com\//);
  assert.equal(asked[0].url, 'https://api.polyhaven.com/assets?t=models');
  const P = await ADAPTERS.polyhaven.files(get, a);
  assert.equal(P.kind, 'gltf');
  assert.match(P.main.url, /ArmChair_01_1k\.gltf$/);
  assert.ok(P.include.some((f) => f.path === 'ArmChair_01.bin') && P.include.some((f) => f.path.startsWith('textures/')));
  const T = await ADAPTERS.polyhaven.files(get, { id: 'red_brick', type: 'textures', dims: [1400, 1400] });
  assert.equal(T.kind, 'maps');
  assert.ok(T.maps.color && T.maps.normal && T.maps.arm && T.maps.height);
  assert.equal(T.tile, 1.4);
});

test('ambientCG: the v3 search URL, its items, the 1K-JPG zip picked', async () => {
  const { get, asked } = stubGet({ 'https://ambientcg.com/api/v3/assets': fx('ambientcg.json') });
  const r = await searchSource('ambientcg', get, { q: 'brick', type: 'textures' });
  const u = new URL(asked[0].url);
  assert.equal(u.searchParams.get('type'), 'material');
  assert.equal(u.searchParams.get('q'), 'brick');
  assert.match(u.searchParams.get('include'), /downloads/);
  assert.equal(r.items[0].id, 'Ground111');
  assert.equal(r.items[0].importable, true);
  assert.equal(r.more, true);
  const P = await ADAPTERS.ambientcg.files(get, r.items[0]);
  assert.deepEqual([P.kind, P.url], ['zip', 'https://ambientcg.com/get?file=Ground111_1K-JPG.zip']);
});

test('Sketchfab: cc0 asked for, licences and authors shown, CC-BY and NC greyed; the download\'s glb', async () => {
  const { get, asked } = stubGet({ 'https://api.sketchfab.com/v3/search': fx('sketchfab.json'), 'https://api.sketchfab.com/v3/models/': { glb: { url: 'https://sketchfab-prod-media.s3.amazonaws.com/archives/x.glb?sig=1', size: 10 }, gltf: { url: 'https://sketchfab-prod-media.s3.amazonaws.com/archives/x.zip' } } });
  const r = await searchSource('sketchfab', get, { q: 'chair' });
  assert.equal(new URL(asked[0].url).searchParams.get('license'), 'cc0');
  assert.equal(new URL(asked[0].url).searchParams.get('downloadable'), 'true');
  const [a, , by, nc] = r.items;
  assert.equal(a.licenceLabel, 'CC0 Public Domain');
  assert.equal(a.importable, true);
  assert.ok(a.author && a.thumb);
  assert.equal(by.importable, false);
  assert.equal(nc.importable, false);
  assert.equal(nc.licence, 'CC-BY-NC');
  const all = await searchSource('sketchfab', get, { q: 'chair', all: true });
  assert.equal(new URL(asked.at(-1).url).searchParams.get('license'), null);
  assert.ok(all.items.length);
  const P = await ADAPTERS.sketchfab.files(get, a);
  assert.equal(P.kind, 'glb');
  assert.equal(RULES.sources.sketchfab.attribution, 'Models provided by Sketchfab');
});

test('BlendKit: cc_zero asked for, royalty_free refused; a .glb\'s signed path from its downloadUrl', async () => {
  const { get, asked } = stubGet({ 'https://www.blendkit.com/api/v1/search/': fx('blendkit.json'), 'https://www.blendkit.com/api/v1/downloads/': { filePath: 'https://assets.blendkit.com/assets/x/files/gltf_1.glb?verify=1' } });
  const r = await searchSource('blendkit', get, { q: 'chair' });
  assert.match(asked[0].url, /query=asset_type%3Amodel\+is_free%3Atrue\+license%3Acc_zero\+chair/);
  assert.equal(r.items[0].licence, 'CC0');
  assert.equal(r.items[0].importable, true);
  assert.ok(r.items[0].formats.includes('gltf'));
  assert.equal(r.items[1].importable, false);
  const P = await ADAPTERS.blendkit.files(get, r.items[0]);
  assert.equal(P.kind, 'glb');
  assert.match(asked.at(-1).url, /\/downloads\/.+\?scene_uuid=/);
});

test('Blend Swap (shapes made by hand): items read loosely, the gate on the declared licence, a POST download', async () => {
  const { get, asked } = stubGet({ 'https://blendswap.com/api/v1/assets': fx('blendswap.json'), 'https://blendswap.com/api/v1/downloads': { url: 'https://blendswap.com/files/101/lamp.fbx' } });
  const r = await searchSource('blendswap', get, { q: 'lamp' });
  assert.equal(new URL(asked[0].url).searchParams.get('license'), 'cc0');
  assert.equal(r.items[0].author, 'lampmaker');
  assert.equal(r.items[0].importable, true);
  assert.equal(r.items[1].importable, false);
  assert.equal(r.more, true);
  const P = await ADAPTERS.blendswap.files(get, r.items[0]);
  assert.equal(asked.at(-1).method, 'POST');
  assert.deepEqual(asked.at(-1).body, { asset_id: '101', format: 'fbx' });
  assert.equal(P.kind, 'file');
});

test('sourceGet: through the proxy, the key in its header only, a host not allowed refused', async () => {
  const calls = [];
  const fetchFn = async (url, o) => (calls.push({ url, o }), new Response('{"ok":1}', { status: 200, headers: { 'content-type': 'application/json' } }));
  const get = sourceGet('sketchfab', { fetchFn, key: 'SECRET123' });
  await get('https://api.sketchfab.com/v3/models/abc/download');
  assert.equal(calls[0].url, '/asset-proxy/sketchfab/api.sketchfab.com/v3/models/abc/download');
  assert.equal(calls[0].o.headers['x-asset-key'], 'SECRET123');
  await get('https://media.sketchfab.com/x.jpg', { auth: false });
  assert.equal(calls[1].o.headers['x-asset-key'], undefined);
  await assert.rejects(() => get('https://evil.example.com/x'), /not one of its hosts/);
  assert.throws(() => proxied('polyhaven', 'http://api.polyhaven.com/x'), /not one of its hosts/);
});

/** A fake request and response for the proxy handler. */
function fakeReq(url, { headers = {}, method = 'GET', addr = '127.0.0.1' } = {}) {
  return Object.assign((async function* () {})(), { url, method, headers: { host: 'localhost:5173', ...headers }, socket: { remoteAddress: addr } });
}
function fakeRes() {
  const chunks = [];
  const res = new Writable({ write(c, _e, cb) { chunks.push(Buffer.from(c)); cb(); } });
  res.statusCode = 200;
  res.headers = {};
  res.setHeader = (k, v) => (res.headers[k.toLowerCase()] = v);
  res.done = new Promise((r) => res.on('finish', r));
  res.text = () => Buffer.concat(chunks).toString('utf8');
  return res;
}

test('the proxy: allow-list, the User-Agent, the key only to the API host, never echoed; redirects checked', async () => {
  assert.deepEqual(parseProxyPath('/asset-proxy/polyhaven/api.polyhaven.com/files/x'), { source: 'polyhaven', host: 'api.polyhaven.com', path: '/files/x' });
  assert.equal(parseProxyPath('/elsewhere'), null);
  assert.match(refuse('polyhaven', 'https://evil.example.com/'), /not one of/);
  assert.match(refuse('nope', 'https://api.polyhaven.com/'), /unknown source/);
  assert.equal(refuse('ambientcg', 'https://acg-download.struffelproductions.com/file/x.zip'), null);
  const H = upstreamHeaders('sketchfab', 'https://api.sketchfab.com/v3/models/x/download', { key: 'abc' });
  assert.equal(H['user-agent'], RULES.userAgent);
  assert.equal(H.authorization, 'Token abc');
  assert.equal(upstreamHeaders('sketchfab', 'https://api.sketchfab.com/x', { key: 'Bearer tok' }).authorization, 'Bearer tok');
  assert.equal(upstreamHeaders('sketchfab', 'https://media.sketchfab.com/x', { key: 'abc' }).authorization, undefined);
  assert.equal(upstreamHeaders('polyhaven', 'https://api.polyhaven.com/x', { key: 'abc' }).authorization, undefined);
  assert.doesNotMatch(RULES.userAgent, /@|eli|Meritwatt/i);

  const calls = [];
  let answer = () => new Response('hello', { status: 200, headers: { 'content-type': 'text/plain' } });
  const handler = assetProxyHandler({ fetchFn: async (url, o) => (calls.push({ url, o }), answer(url)) });
  // (another host: refused, nothing fetched)
  let res = fakeRes();
  await handler(fakeReq('/asset-proxy/polyhaven/evil.example.com/x'), res);
  assert.equal(res.statusCode, 403);
  assert.equal(calls.length, 0);
  // (not from this machine)
  res = fakeRes();
  await handler(fakeReq('/asset-proxy/polyhaven/api.polyhaven.com/types', { addr: '10.0.0.5' }), res);
  assert.equal(res.statusCode, 403);
  // (allowed: streamed through, the engine's User-Agent)
  res = fakeRes();
  await handler(fakeReq('/asset-proxy/polyhaven/api.polyhaven.com/types?x=1'), res);
  await res.done;
  assert.equal(calls[0].url, 'https://api.polyhaven.com/types?x=1');
  assert.equal(calls[0].o.headers['user-agent'], RULES.userAgent);
  assert.equal(res.text(), 'hello');
  // (an upstream error echoing the key: taken out)
  answer = () => new Response('{"error":"bad token SECRET-XYZ"}', { status: 401, headers: { 'content-type': 'application/json' } });
  res = fakeRes();
  await handler(fakeReq('/asset-proxy/sketchfab/api.sketchfab.com/v3/models/a/download', { headers: { 'x-asset-key': 'SECRET-XYZ' } }), res);
  await res.done;
  assert.equal(res.statusCode, 401);
  assert.equal(calls.at(-1).o.headers.authorization, 'Token SECRET-XYZ');
  assert.doesNotMatch(res.text(), /SECRET-XYZ/);
  assert.doesNotMatch(JSON.stringify(res.headers), /SECRET-XYZ/);
  // (a redirect to a host not allowed: refused)
  answer = () => new Response(null, { status: 302, headers: { location: 'https://evil.example.com/x.zip' } });
  res = fakeRes();
  await handler(fakeReq('/asset-proxy/ambientcg/ambientcg.com/get?file=X_1K-JPG.zip'), res);
  assert.equal(res.statusCode, 403);
  assert.match(res.text(), /not allowed/);
  // (a redirect to an allowed host: followed, the key not sent to the file host)
  let n = 0;
  answer = (url) => (n++ === 0 ? new Response(null, { status: 302, headers: { location: 'https://acg-download.struffelproductions.com/file/X.zip' } }) : new Response('zipbytes', { status: 200 }));
  res = fakeRes();
  await handler(fakeReq('/asset-proxy/ambientcg/ambientcg.com/get?file=X_1K-JPG.zip'), res);
  await res.done;
  assert.equal(res.text(), 'zipbytes');
  assert.equal(calls.at(-1).url, 'https://acg-download.struffelproductions.com/file/X.zip');
});

test('the zip reader: stored and deflated entries, a broken file refused', async () => {
  const text = 'hello hello hello hello hello hello';
  const z = readZip(makeZip([{ name: 'a/stored.txt', data: 'plain' }, { name: 'b/deflated.txt', data: text, deflate: true }, { name: 'c/', data: '' }]));
  assert.deepEqual(z.entries.map((e) => e.name), ['a/stored.txt', 'b/deflated.txt', 'c/']);
  assert.equal(z.entries[2].dir, true);
  assert.equal(new TextDecoder().decode(await z.read('a/stored.txt')), 'plain');
  assert.equal(new TextDecoder().decode(await z.read('b/deflated.txt')), text);
  await assert.rejects(() => z.read('nope'), /no "nope"/);
  assert.throws(() => readZip(new Uint8Array(100)), /not a zip/);
});

test('packGlb: a glTF, its .bin and its map as one GLB', async () => {
  const { gltf, bin, png } = tinyGltf();
  const glb = await packGlb(gltf, (uri) => ({ 'tri.bin': bin, 'textures/c.png': png })[uri]);
  assert.ok(isGlb(glb));
  const J = glbJson(glb);
  assert.equal(J.buffers.length, 1);
  assert.equal(J.buffers[0].uri, undefined);
  assert.equal(J.images[0].uri, undefined);
  assert.equal(J.images[0].mimeType, 'image/png');
  assert.equal(J.bufferViews[J.images[0].bufferView].byteLength, png.length);
  assert.equal(gltf.buffers[0].uri, 'tri.bin'); // (its input not changed)
});

test('a pack zip lists its models (best format each, extras beside them) and imports a glTF as a GLB', async () => {
  const names = ['License.txt', 'Preview.png', 'Models/GLB format/chair.glb', 'Models/FBX format/chair.fbx', 'Models/OBJ format/table.obj', 'Models/OBJ format/table.mtl', 'Models/OBJ format/Textures/colormap.png', '__MACOSX/Models/x.glb', 'Models/GLTF format/lamp.gltf', 'Models/GLTF format/tri.bin'];
  const M = listPackModels(names);
  assert.deepEqual(M.map((m) => `${m.name}:${m.ext}`), ['chair:glb', 'lamp:gltf', 'table:obj']);
  const table = M.find((m) => m.name === 'table');
  assert.ok(table.extras.includes('Models/OBJ format/table.mtl') && table.extras.includes('Models/OBJ format/Textures/colormap.png'));
  assert.equal(packName('kenney_furniture-kit.zip'), 'furniture-kit');
  const { gltf, bin, png } = tinyGltf();
  const zip = readZip(makeZip([{ name: 'Models/GLTF format/lamp.gltf', data: JSON.stringify(gltf), deflate: true }, { name: 'Models/GLTF format/tri.bin', data: bin }, { name: 'Models/GLTF format/textures/c.png', data: png }, { name: 'Models/OBJ format/table.obj', data: 'v 0 0 0' }, { name: 'Models/OBJ format/table.mtl', data: 'newmtl a' }]));
  const L = listPackModels(zip.entries.map((e) => e.name));
  const files = await packModelFiles(zip, L.find((m) => m.name === 'lamp'));
  assert.equal(files.length, 1);
  assert.ok(isGlb(files[0].data));
  const obj = await packModelFiles(zip, L.find((m) => m.name === 'table'));
  assert.deepEqual(obj.map((f) => f.name), ['table.obj', 'table.mtl']);
});

test('fetchAsset: a Poly Haven glTF packed, an ambientCG material zip as maps', async () => {
  const { gltf, bin, png } = tinyGltf();
  const { get } = stubGet({ 'https://dl.polyhaven.org/m.gltf': gltf, 'https://dl.polyhaven.org/tri.bin': bin, 'https://dl.polyhaven.org/c.png': png });
  const got = await fetchAsset({ kind: 'gltf', main: { url: 'https://dl.polyhaven.org/m.gltf' }, include: [{ path: 'tri.bin', url: 'https://dl.polyhaven.org/tri.bin' }, { path: 'textures/c.png', url: 'https://dl.polyhaven.org/c.png' }] }, get, { type: 'models' });
  assert.equal(got.kind, 'glb');
  assert.ok(isGlb(got.bytes));
  const mat = makeZip([{ name: 'X_1K-JPG_Color.jpg', data: 'c' }, { name: 'X_1K-JPG_NormalGL.jpg', data: 'n' }, { name: 'X_1K-JPG_NormalDX.jpg', data: 'd' }, { name: 'X_1K-JPG_Roughness.jpg', data: 'r', deflate: true }, { name: 'X.png', data: 'p' }]);
  const T = await fromZip(mat, { type: 'textures' });
  assert.equal(T.kind, 'texture');
  assert.deepEqual(Object.keys(T.maps).sort(), ['color', 'normal', 'rough']);
  assert.equal(new TextDecoder().decode(T.maps.normal), 'n');
});

test('packSet: albedo, nh (normal + stretched height), arm and the mean', () => {
  const img = (n, f) => ({ width: n, height: n, data: Uint8ClampedArray.from({ length: n * n * 4 }, (_, i) => f(i >> 2, i & 3)) });
  const P = packSet({ color: img(4, () => 255), normal: img(4, (_, c) => (c === 0 ? 10 : 20)), height: img(4, (p) => p * 10), rough: img(2, () => 77) });
  assert.equal(P.nh.data[0], 10);
  assert.equal(P.nh.data[1], 20);
  assert.ok(P.nh.data[2] === 0 && P.nh.data[15 * 4 + 2] === 255);
  assert.deepEqual(P.mean, [1, 1, 1]);
  assert.equal(P.arm.width, 2);
  assert.deepEqual([...P.arm.data.subarray(0, 4)], [255, 77, 0, 255]);
});

test('an import into a repo: the entry, its LICENSE, the GLB, and CREDITS gains it; CC-BY refused', async () => {
  const root = mkdtempSync(join(tmpdir(), 'wp-sources-'));
  try {
    const { gltf, bin, png } = tinyGltf();
    const glb = Buffer.from(await packGlb(gltf, (u) => ({ 'tri.bin': bin, 'textures/c.png': png })[u]));
    const item = { id: 'ArmChair_01', title: 'Arm Chair 01', author: 'Kirill Sannikov', url: 'https://polyhaven.com/a/ArmChair_01', licenceLabel: 'CC0', type: 'models' };
    const r = await importModel(root, { source: 'polyhaven', item, glb: glb.toString('base64'), category: 'furniture', skipOptimize: true });
    assert.equal(r.id, 'furniture/polyhaven-armchair-01');
    const dir = join(root, 'public/library/objects/furniture/polyhaven-armchair-01');
    const E = JSON.parse(readFileSync(join(dir, 'entry.json'), 'utf8'));
    assert.equal(E.main, 'object.glb');
    assert.deepEqual([E.design.source, E.design.id, E.design.license, E.design.by, E.design.url], ['polyhaven', 'ArmChair_01', 'CC0', 'Kirill Sannikov', 'https://polyhaven.com/a/ArmChair_01']);
    assert.match(E.design.fetched, /^\d{4}-\d\d-\d\d$/);
    assert.ok(isGlb(readFileSync(join(dir, 'object.glb'))));
    assert.match(readFileSync(join(dir, 'LICENSE.txt'), 'utf8'), /CC0 1\.0[\s\S]*publicdomain\/zero/);
    const C = readFileSync(join(root, 'assets/CREDITS.md'), 'utf8');
    assert.match(C, /\| furniture\/polyhaven-armchair-01 \| Kirill Sannikov \| CC0 \| <https:\/\/polyhaven\.com\/a\/ArmChair_01> \|/);
    assert.match(C, /public\/library\/objects\/furniture\/polyhaven-armchair-01\/LICENSE\.txt/);
    assert.ok(r.notes.length);
    await assert.rejects(() => importModel(root, { source: 'sketchfab', item: { id: 'x', title: 'X', licenceLabel: 'CC Attribution' }, glb: glb.toString('base64'), skipOptimize: true }), /not imported: CC-BY/);
    assert.equal(existsSync(join(root, 'public/library/objects/imported/sketchfab-x')), false);
    await assert.rejects(() => importModel(root, { source: 'polyhaven', item, glb: Buffer.from('nope').toString('base64'), skipOptimize: true }), /not a GLB/);
    // (a texture set beside the material library, then in place of a layer)
    mkdirSync(join(root, 'assets/textures'), { recursive: true });
    writeFileSync(join(root, 'assets/textures/manifest.json'), '{\r\n  "brick": {\r\n    "src": "ph:red_brick",\r\n    "license": "CC0 1.0"\r\n  }\r\n}\r\n');
    const files = { 'albedo.jpg': 'YQ==', 'nh.jpg': 'Yg==', 'arm.jpg': 'Yw==' };
    const t = await importTexture(root, { source: 'ambientcg', item: { id: 'Ground111', title: 'Ground 111', author: 'ambientCG', url: 'https://ambientcg.com/view?id=Ground111', licenceLabel: 'CC0' }, files, mean: [0.1, 0.2, 0.3] });
    assert.equal(t.id, 'ambientcg-ground111');
    const IM = JSON.parse(readFileSync(join(root, 'assets/textures/imported/manifest.json'), 'utf8'));
    assert.equal(IM['ambientcg-ground111'].src, 'acg:Ground111');
    assert.ok(existsSync(join(root, 'assets/textures/imported/LICENSE')));
    assert.match(readFileSync(join(root, 'assets/CREDITS.md'), 'utf8'), /assets\/textures\/imported\/ambientcg-ground111/);
    await importTexture(root, { source: 'polyhaven', item: { id: 'red_brick', title: 'Red Brick', licenceLabel: 'CC0' }, files, mean: [0.1, 0.1, 0.1], tile: 1.4, layer: 'brick' });
    const main = readFileSync(join(root, 'assets/textures/manifest.json'), 'utf8');
    assert.match(main, /\r\n {4}"src": "ph:red_brick"/); // (its indent kept, CRLF)
    assert.equal(JSON.parse(main).brick.tile, 1.4);
    await assert.rejects(() => importTexture(root, { source: 'polyhaven', item: { id: 'x', licenceLabel: 'CC0' }, files, layer: 'nosuch' }), /not a layer/);
    // (an HDRI)
    const h = await importHdri(root, { source: 'polyhaven', item: { id: 'studio_small_09', title: 'Studio', licenceLabel: 'CC0' }, name: 'studio_small_09_1k.hdr', data: 'aGRy' });
    assert.equal(JSON.parse(readFileSync(join(root, 'assets/hdri/manifest.json'), 'utf8')).studio_small_09.file, 'studio_small_09_1k.hdr');
    assert.ok(h.written.includes('assets/CREDITS.md'));
    // (a .blend without Blender: refused with how)
    await assert.rejects(() => blendToGlb(Buffer.from('x'), { blender: '' }), /needs Blender/);
    assert.match(licenceText('kenney', { title: 'Chair', url: 'https://kenney.nl/assets' }), /^Chair — https:\/\/kenney\.nl\/assets/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
