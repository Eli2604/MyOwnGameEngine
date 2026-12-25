/**
 * FEAT-296 (WP-QUIET): no 404s in the console for files that may be absent. A scene opened (?project=pasture, the
 * reef, a variant, an old address) with fetch stubbed: every URL it asks for is a file on the disk (public/). The
 * optional ones are asked for only when listed: a bake when the examples' index lists it (scripts/scenes.mjs bake
 * writes it there), the Poly Haven copy's index (public/ph/index.json, always served), a library object only when
 * the library's index (public/library/objects/index.json) has it.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SCENARIOS, cloneScene } from './scenes.js';
import { BakeStore } from '../src/sim/bake.js';

const ROOT = new URL('../', import.meta.url);
const PUBLIC = new URL('public/', ROOT);
const PAGE = 'http://localhost:5173/index.html';

/** A URL the page asks for → its path under public/ (the page's own address as base). */
const pathOf = (u) => decodeURIComponent(new URL(String(u), PAGE).pathname.replace(/^\//, ''));
const onDisk = (u) => existsSync(fileURLToPath(new URL(pathOf(u), PUBLIC)));

/** fetch stubbed: served from public/, each URL asked for kept. */
function stubFetch() {
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    const p = pathOf(url);
    const buf = await readFile(new URL(p, PUBLIC)).catch(() => null);
    const text = buf ? buf.toString('utf8') : null;
    return {
      ok: buf !== null,
      status: buf === null ? 404 : 200,
      headers: { get: () => (/\.bake$/.test(p) ? 'application/octet-stream' : 'application/json') },
      text: async () => text,
      json: async () => JSON.parse(text),
      arrayBuffer: async () => (buf ? buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) : new ArrayBuffer(0)),
    };
  };
  return asked;
}

async function editorFiles() {
  const { installFakeDom } = await import('./fakeDom.js');
  installFakeDom();
  const mem = new Map();
  globalThis.localStorage ??= { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const { SceneFiles } = await import('../src/editor/fileMenu.js');
  let scene = cloneScene(SCENARIOS.ricochet);
  const ed = {
    mode: 'play',
    setMode(m) {
      this.mode = m;
    },
    open(desc) {
      scene = desc;
    },
    toggleMenu() {},
    versionKey: () => 'test',
    state: () => JSON.stringify(scene),
    cinema: { play() {} },
  };
  ed.ctx = { get scene() { return scene; }, weather: () => scene.weather ?? {}, state: { voxelScale: 1, scenario: 'ricochet' }, files: { bakes: new BakeStore(), startWalk() {}, playMovie: () => false } };
  const F = new SceneFiles(ed);
  ed.files = F;
  return F;
}

test('a scene opened asks only for files that are there (no bake unless listed, an old address where it is now)', async () => {
  const disk = globalThis.fetch;
  const asked = stubFetch();
  try {
    const F = await editorFiles();
    for (const id of ['pasture', 'reef', 'crag', 'windowEntry']) await F.openExample(id, { ask: false });
    await F.openUrl('examples/reef/reef.scene.json', { ask: false });
    assert.ok(asked.length > 8, `asked: ${asked.join(', ')}`);
    assert.ok(!asked.some((u) => /\.bake$/.test(u)), 'no bake asked for: none listed');
    const missing = asked.filter((u) => !onDisk(u));
    assert.deepEqual(missing, [], 'every file asked for is on the disk');
    // (a bake listed in the index: asked for, in its project's folder)
    asked.length = 0;
    const idx = await F.examplesIndex();
    const e = idx.projects.find((p) => p.id === 'pasture');
    e.bake = 'pasture.bake';
    try {
      await F.openExample('pasture', { ask: false });
    } finally {
      delete e.bake;
    }
    assert.ok(asked.includes('examples/scenes/pasture/pasture.bake'), 'a listed bake is asked for');
  } finally {
    globalThis.fetch = disk;
  }
});

test('the photo atlas asks for the Poly Haven copy\'s index, which is served (public/ph/index.json)', async () => {
  const disk = globalThis.fetch;
  const hadLoc = 'location' in globalThis;
  const loc = globalThis.location;
  const asked = stubFetch();
  try {
    Object.defineProperty(globalThis, 'location', { value: { href: `${PAGE}?project=pasture`, search: '?project=pasture' }, configurable: true, writable: true });
    const { textureUrl } = await import('../src/render/assets.js');
    const u = await textureUrl('rock_face', 'diff');
    assert.match(u, /polyhaven/, 'none copied: from Poly Haven');
    assert.ok(asked.length >= 1 && asked.every(onDisk), `asked: ${asked.join(', ')}`);
  } finally {
    globalThis.fetch = disk;
    if (hadLoc) Object.defineProperty(globalThis, 'location', { value: loc, configurable: true, writable: true });
    else delete globalThis.location;
  }
});

test('a building file the library does not list is not asked for (a city\'s building made in memory)', async () => {
  const disk = globalThis.fetch;
  const asked = stubFetch();
  try {
    const { loadBuildingFiles } = await import('../src/models/buildingFile.js');
    await assert.rejects(loadBuildingFiles(['buildings/city/no-such-building-x']), /not in the library/);
    assert.ok(asked.every(onDisk), `asked: ${asked.join(', ')}`);
    assert.ok(!asked.some((u) => /no-such-building/.test(u)));
  } finally {
    globalThis.fetch = disk;
  }
});

test('scripts/scenes.mjs lists a bake only when it is on the disk; check says when a listed one is not', async () => {
  const src = await readFile(new URL('scripts/scenes.mjs', ROOT), 'utf8');
  assert.match(src, /bake: bakeOf\(id\)/);
  assert.match(src, /lists its bake/);
  const idx = JSON.parse(await readFile(new URL('examples/scenes/index.json', PUBLIC), 'utf8'));
  for (const e of idx.projects) if (e.bake) assert.ok(existsSync(fileURLToPath(new URL(`examples/scenes/${e.id}/${e.bake}`, PUBLIC))), e.id);
});
