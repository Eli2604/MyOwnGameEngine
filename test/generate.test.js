import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasCutout, applyMask, cropToSubject, cutout, generateModel, serverReady, generatorBase } from '../src/objects/generate.js';

/** A w × h picture: a white background, a red square in it (x0..x1, y0..y1), opaque or with a clear border. */
function picture(w, h, [x0, y0, x1, y1], clearBg = false) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4, inside = x >= x0 && x <= x1 && y >= y0 && y <= y1;
      data.set(inside ? [200, 30, 30, 255] : [255, 255, 255, clearBg ? 0 : 255], o);
    }
  return { data, w, h };
}

test('a picture cut out already is seen as such; a mask makes its alpha; the subject cropped square round it', () => {
  assert.equal(hasCutout(picture(20, 10, [5, 2, 9, 7], true)), true);
  assert.equal(hasCutout(picture(20, 10, [5, 2, 9, 7])), false);
  const img = picture(20, 10, [5, 2, 9, 7]);
  const M = new Uint8Array(200).map((_, i) => (i % 20 >= 5 && i % 20 <= 9 && i / 20 >= 2 && i / 20 < 8 ? 1 : 0));
  const cut = applyMask(img, M);
  assert.equal(cut.data[3], 0, 'background clear');
  assert.equal(cut.data[(3 * 20 + 6) * 4 + 3], 255, 'subject kept');
  const sq = cropToSubject(cut, 0);
  assert.equal(sq.w, 6);
  assert.equal(sq.h, 6);
  assert.throws(() => cropToSubject(applyMask(img, new Uint8Array(200))), /Nothing is left/);
});

test('cutout: its own transparency kept, or the border’s colour keyed out (no model needed)', async () => {
  const kept = await cutout(picture(40, 40, [10, 10, 29, 25], true));
  assert.match(kept.how, /own transparency/);
  const keyed = await cutout(picture(40, 40, [10, 10, 29, 25]), { matte: 'border' });
  assert.match(keyed.how, /border/);
  const { data, w } = keyed.pixels;
  assert.equal(data[3], 0, 'its corner clear');
  const c = (Math.floor(w / 2) * w + Math.floor(w / 2)) * 4;
  assert.deepEqual([...data.slice(c, c + 4)], [200, 30, 30, 255], 'its middle the subject');
});

test('generateModel: a job posted, asked after until done, its GLB fetched; an error said; a server elsewhere refused', async () => {
  const calls = [];
  let asks = 0;
  const fetch = async (url, init = {}) => {
    calls.push([init.method ?? 'GET', url]);
    if (url.endsWith('/jobs') && init.method === 'POST') {
      assert.ok(init.body instanceof FormData);
      assert.equal(init.body.get('resolution'), '1024');
      return { ok: true, json: async () => ({ id: 'j1', status: 'queued', position: 0 }) };
    }
    if (url.endsWith('/jobs/j1')) return { ok: true, json: async () => (++asks < 3 ? { status: 'running', elapsed: asks * 3 } : { status: 'done' }) };
    if (url.endsWith('/jobs/j1/result')) return { ok: true, arrayBuffer: async () => new Uint8Array([0x67, 0x6c, 0x54, 0x46]).buffer };
    throw new Error('unexpected ' + url);
  };
  const said = [];
  const glb = await generateModel(new Blob([new Uint8Array(8)], { type: 'image/png' }), { resolution: 1024, poll: 1, fetch, onProgress: (t) => said.push(t) });
  assert.equal(new TextDecoder().decode(glb), 'glTF');
  assert.ok(said.some((t) => /GPU/.test(t)));
  assert.equal(calls.filter(([, u]) => u.endsWith('/jobs/j1')).length, 3);
  const failing = async (url, init = {}) => (init.method === 'POST' ? { ok: true, json: async () => ({ id: 'j2' }) } : { ok: true, json: async () => ({ status: 'error', error: 'out of memory' }) });
  await assert.rejects(generateModel(new Blob([]), { poll: 1, fetch: failing }), /out of memory/);
  await assert.rejects(generateModel(new Blob([]), { base: 'http://example.com:8080', fetch }), /on this machine/);
  // (a rented GPU server: https and the allow box; http on localhost through an SSH tunnel needs no box)
  assert.equal(generatorBase('https://gpu.example:8080/', { allowRemote: true }), 'https://gpu.example:8080');
  assert.equal(generatorBase('http://127.0.0.1:8080'), 'http://127.0.0.1:8080');
  assert.throws(() => generatorBase('https://gpu.example:8080'), /on this machine/);
  assert.throws(() => generatorBase('http://gpu.example:8080', { allowRemote: true }), /https/);
  const far = async (url, init = {}) => (url.endsWith('/jobs') && init.method === 'POST' ? { ok: true, json: async () => ({ id: 'r1' }) } : url.endsWith('/jobs/r1') ? { ok: true, json: async () => ({ status: 'done' }) } : url.endsWith('/jobs/r1/result') ? { ok: true, arrayBuffer: async () => new TextEncoder().encode('glTF').buffer } : null);
  assert.equal(new TextDecoder().decode(await generateModel(new Blob([]), { base: 'https://gpu.example:8080', allowRemote: true, poll: 1, fetch: far })), 'glTF');
  await assert.rejects(generateModel(new Blob([]), { base: 'https://gpu.example:8080', fetch: far }), /on this machine/);
  // (a server without /jobs, trellis.cpp v0.8.1: /generate held open)
  const old = async (url, init = {}) => (url.endsWith('/jobs') ? { ok: false, status: 404 } : url.endsWith('/generate') ? { ok: true, arrayBuffer: async () => new TextEncoder().encode('glTF').buffer } : null);
  assert.equal(new TextDecoder().decode(await generateModel(new Blob([]), { fetch: old, onProgress: () => {} })), 'glTF');
  assert.match(await serverReady('http://127.0.0.1:8080', { fetch: async () => { throw new Error('refused'); } }), /npm run trellis/);
  assert.equal(await serverReady('http://127.0.0.1:8080', { fetch: async () => ({ ok: true }) }), true);
});

test('mainSubject: the biggest piece kept, a neighbour cut by the frame dropped, a big inner part kept', async () => {
  const { mainSubject } = await import('../src/objects/generate.js');
  const w = 20, h = 10, data = new Uint8ClampedArray(w * h * 4);
  const fill = (x0, y0, x1, y1, a = 255) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) data[(y * w + x) * 4 + 3] = a; };
  fill(6, 2, 12, 8); // the subject: 49 px
  fill(0, 0, 2, 3); // a neighbour's fronds at the edge: 12 px
  fill(15, 3, 18, 6); // a part of it apart, inside: 16 px (≥ 49 / 4)
  fill(13, 2, 13, 2, 90); // a soft edge next to the subject
  const out = mainSubject({ data, w, h }).data;
  const a = (x, y) => out[(y * w + x) * 4 + 3];
  assert.equal(a(8, 5), 255);
  assert.equal(a(1, 1), 0, 'the neighbour at the edge dropped');
  assert.equal(a(16, 4), 255, 'a big part inside kept');
  assert.equal(a(13, 2), 90, 'the soft edge kept');
});

test('cutout asks the matte service first (its mask applied, its size checked); none running: the next way', async () => {
  const w = 4, h = 4, img = { data: new Uint8ClampedArray(w * h * 4).fill(255), w, h };
  const calls = [];
  const fetch = async (url, o = {}) => {
    calls.push(url);
    if (url.endsWith('/health')) return new Response('{"ok":true}');
    const M = new Uint8Array(w * h).fill(0);
    M[5] = M[6] = M[9] = M[10] = 255;
    return new Response(M, { headers: { 'X-Width': String(w), 'X-Height': String(h) } });
  };
  const r = await cutout(img, { matte: 'birefnet', fetch, encode: async () => new Blob([]) });
  assert.match(r.how, /matte service/);
  assert.deepEqual(calls, ['http://127.0.0.1:8081/health', 'http://127.0.0.1:8081/matte']);
  assert.ok(r.pixels.w >= 2 && r.pixels.w <= 3, `cropped round the 2×2 subject (${r.pixels.w})`);
  const { serverMatte } = await import('../src/objects/generate.js');
  assert.equal(await serverMatte(img, { fetch: async () => { throw new Error('refused'); } }), null, 'not running: null');
  const bad = async (url) => (url.endsWith('/health') ? new Response('{}') : new Response(new Uint8Array(4), { headers: { 'X-Width': '2', 'X-Height': '2' } }));
  await assert.rejects(() => serverMatte(img, { fetch: bad, encode: async () => new Blob([]) }), /answered 2×2 for a 4×4/);
});
