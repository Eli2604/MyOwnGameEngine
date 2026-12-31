import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';

// The frames after a group is placed (PLAN3 GL, ENG-81): a man's hair made in a worker (operator/hairBuild.js,
// hairBuild.worker.js; nothing drawn meanwhile, then the same geometry as made on this thread), a weapon
// kind's clips baked as they are played (operator/rig.js weaponClips, swapClips), and the editor's notes
// not refreshing the outliner every tick of a scene without notes (editor/annotationsUi.js).

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
const { loadOperatorAssets, OperatorFigure, weaponClips } = await import('../src/operator/rig.js');
const HG = await import('../src/operator/hairGroom.js');
const A = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });

// (the worker script run on this thread: its self faked, each message a tick later, cloned as postMessage would)
let to = null;
globalThis.self = { postMessage: (d) => to.onmessage({ data: structuredClone(d) }) };
await import('../src/operator/hairBuild.worker.js');
const handler = globalThis.self.onmessage;
let sent = 0;
const fake = () => {
  const w = { postMessage: (m) => (sent++, setTimeout(() => ((to = w), handler({ data: structuredClone(m) })), 0)), terminate() {} };
  return w;
};
const tick = () => new Promise((r) => setTimeout(r, 0));
const arrays = (g) => Object.fromEntries([...Object.entries(g.attributes).map(([k, a]) => [k, Array.from(a.array)]), ['index', Array.from(g.index.array)]]);

test('a man’s hair made in a worker: none drawn meanwhile, one task a face and groom, then the same shells as made here', async () => {
  const was = { ...HG.HAIR_WORKER };
  try {
    const looks = { hair: 'long', beard: 'full', hairColour: '#5a3c22', face: { jaw: 0.4 } };
    // made on this thread (the reference)
    HG.HAIR_WORKER.on = false;
    const f0 = new OperatorFigure(A);
    f0.setLooks(looks);
    f0.update(1 / 30);
    // (his long hair hangs as strands since FEAT-289: drawn by the clump cards made on this thread (FEAT-342), its own fine
    // strands only on ultra; the worker makes the shells, and the locks only of a groom grown long by the brush. WP-FIX5)
    const shells0 = arrays(f0.hair.shells[0].geometry);
    assert.ok(!f0.hair.cards, 'no locks of the groom for a hanging style');
    // a copy of the face mesh: nothing cached for it yet
    const A2 = { ...A, person: A.person.map((g) => (g ? Object.assign(g.clone(), { userData: { ...g.userData } }) : g)) };
    Object.assign(HG.HAIR_WORKER, { on: true, make: fake });
    sent = 0;
    const f = new OperatorFigure(A2), g = new OperatorFigure(A2);
    for (const x of [f, g]) {
      x.setLooks(looks);
      x.update(1 / 30);
    }
    assert.ok(f.hair && g.hair, 'his hair kept while it is made');
    // (the clump cards are made here and drawn at once, FEAT-342: none of the worker's)
    assert.equal(f.hair.meshes.filter((m) => m.userData.hair !== 'clump').length, 0, 'nothing of the worker\'s drawn meanwhile');
    assert.ok(HG.hairPending() >= 1);
    for (let i = 0; i < 200 && HG.hairPending(); i++) await tick();
    assert.equal(HG.hairPending(), 0);
    // the cards are asked for when he is next drawn close
    for (const x of [f, g]) x.update(1 / 30);
    for (let i = 0; i < 200 && HG.hairPending(); i++) await tick();
    for (const x of [f, g]) x.update(1 / 30);
    assert.equal(sent, 1, 'the shells, once for the two men');
    for (const x of [f, g]) {
      assert.deepEqual(arrays(x.hair.shells[0].geometry), shells0, 'the shells as made here');
      // (WP-HAIR3: a mesh whose geometry has chains is skinned to his bones and the chains' after them; WP-FIX12: as made here)
      const bound = (m, fig) => m.isSkinnedMesh && m.parent && (m.skeleton === fig.skel || (m.skeleton.bones.length > fig.skel.bones.length && fig.skel.bones.every((b, i) => m.skeleton.bones[i] === b && m.skeleton.boneInverses[i] === fig.skel.boneInverses[i])));
      const kinds = (fig) => fig.hair.meshes.map((m) => [m.userData.hair, m.skeleton === fig.skel, m.skeleton.bones.length, m.geometry.userData.chains?.key ?? null].join(':'));
      for (const m of x.hair.meshes) assert.ok(bound(m, x), `${m.userData.hair} on his skeleton`);
      assert.deepEqual(kinds(x), kinds(f0), 'the same meshes, bound as made here');
    }
    assert.equal(f.hair.shells[0].geometry, g.hair.shells[0].geometry, 'shared by both');
    // a third man: at once, from the cache
    const h = new OperatorFigure(A2);
    h.setLooks(looks);
    assert.ok(h.hair.shells.length === 1 && h.hair.meshes.length >= 1, 'at once');
    assert.equal(sent, 1, 'nothing asked again');
    // his looks changed while it was being made: the old result not put on him
    const k = new OperatorFigure(A2);
    k.setLooks({ hair: 'short', beard: 'none' });
    k.setLooks({ hair: 'ponytail', beard: 'none' });
    for (let i = 0; i < 200 && HG.hairPending(); i++) await tick();
    k.update(1 / 30);
    assert.ok(k.hair.shells.length === 1, 'the last looks’ shells');
    assert.equal(k.hair.style, 'ponytail');
  } finally {
    Object.assign(HG.HAIR_WORKER, was);
  }
});

test('a weapon kind’s clips baked as they are played, the one playing at once; the same clips as before', () => {
  const W = weaponClips('mg');
  const lazy = Object.keys(W).filter((k) => Object.getOwnPropertyDescriptor(W, k).get);
  assert.ok(lazy.length > 20, `none baked before they are read (${lazy.length})`);
  const f = new OperatorFigure(A);
  f.play('idle');
  const idle = f.current;
  f.setPrimary('mg');
  assert.notEqual(f.current, idle, 'the clip playing swapped at once');
  assert.equal(f.current.getClip(), W.idle, 'for the kind’s own');
  assert.ok(Object.getOwnPropertyDescriptor(W, 'reload').get, 'the reload not baked: not played');
  assert.ok(Object.getOwnPropertyDescriptor(f.actions, 'reload').get, 'nor its action made');
  f.play('reload');
  assert.equal(f.actions.reload.getClip(), W.reload, 'baked when played');
  assert.equal(f.current, f.actions.reload);
  assert.ok(!Object.getOwnPropertyDescriptor(W, 'reload').get, 'kept');
  // back to the rifle before the mg's crawl was played: its own clip again, the mg's never baked
  const crawl = Object.getOwnPropertyDescriptor(W, 'crawl')?.get;
  f.setPrimary('rifle');
  assert.equal(f.actions.idle.getClip(), A.clips.idle);
  if (crawl) assert.ok(Object.getOwnPropertyDescriptor(W, 'crawl').get, 'the mg’s crawl still unbaked');
  assert.equal(f.actions.crawl.getClip(), A.clips.crawl);
  for (const [n, c] of Object.entries(W)) for (const tr of c.tracks) assert.ok(tr.values.every(Number.isFinite), n);
});

test('the notes’ pins: a scene without notes does not refresh the outliner each tick', async () => {
  const { AnnotationsUi } = await import('../src/editor/annotationsUi.js');
  let refreshed = 0;
  const scene = { objects: [] };
  const ed = { ctx: { view: { root: new THREE.Group(), camera: new THREE.PerspectiveCamera() }, scene, sim: null }, mode: 'edit', refresh: () => refreshed++, entries: () => [], life: null };
  const U = new AnnotationsUi(ed);
  U.tick();
  const n = refreshed;
  assert.ok(n >= 1, 'once, the first time');
  for (let i = 0; i < 10; i++) U.tick();
  assert.equal(refreshed, n, 'not again while nothing changed');
  scene.annotations = [];
  U.tick();
  assert.equal(refreshed, n + 1, 'the notes changed: refreshed');
  delete scene.annotations;
  U.tick();
  U.tick();
  assert.equal(refreshed, n + 2);
});

test('the hair worker imports nothing bare (no import map in a worker): it loads', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/operator/hairBuild.worker.js');
  const seen = new Set();
  const bare = [];
  // (import('…') followed too: the worker imports hairBuild.js so, its listener set first, WP-DESIGNTHUMBS5)
  const re = /(?:^|\n)\s*(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|(?:^|\n)\s*import\s*['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;
  const walk = (f) => {
    if (seen.has(f)) return;
    seen.add(f);
    for (const m of fs.readFileSync(f, 'utf8').matchAll(re)) {
      const spec = m[1] ?? m[2] ?? m[3];
      if (spec.startsWith('.')) walk(path.resolve(path.dirname(f), spec));
      else bare.push(`${spec} in ${path.relative(path.dirname(root), f)}`);
    }
  };
  walk(root);
  assert.ok(seen.size >= 5, 'its graph walked');
  assert.deepEqual(bare, []);
});

test('a boat put on the water again where it was: its rest and tuning as worked out before, at once (ENG-122)', async () => {
  const { placeRowBoat } = await import('../src/vehicles/boat/rowBoat.js');
  const { bodyFromSpec, placeAt, stepBody } = await import('../src/sim/buoyancy.js');
  const f = placeRowBoat({ kind: 'motor' }, [0, 0, 0], 0.1, 0).floats[0];
  const put = () => {
    const b = bodyFromSpec(f.spec, 1025);
    const t0 = performance.now();
    const eq = placeAt(b, 4, 0.4, 9, 0.7);
    stepBody(b, 1 / 30, { level: 0.4, t: 0 });
    return { b, eq, ms: performance.now() - t0 };
  };
  const a = put(), b = put();
  assert.deepEqual(b.eq, a.eq, 'the same rest');
  assert.deepEqual(b.b.tuned, a.b.tuned, 'the same tuning');
  assert.notEqual(b.b.tuned, a.b.tuned, 'its own copy');
  assert.deepEqual([b.b.X, b.b.Y, b.b.Z, b.b.roll, b.b.pitch], [a.b.X, a.b.Y, a.b.Z, a.b.roll, a.b.pitch], 'the same first step');
  assert.ok(b.ms < a.ms / 1.8, `faster the second time (${a.ms.toFixed(1)} → ${b.ms.toFixed(1)} ms)`);
  // another heading or a load aboard: worked out anew
  const c = bodyFromSpec(f.spec, 1025);
  const eq2 = placeAt(c, 4, 0.4, 9, 1.2);
  assert.ok(Number.isFinite(eq2.Y));
});
