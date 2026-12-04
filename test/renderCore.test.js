import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { RendererSet, renderersOf, gpuOf, sweepGpu, Owned, freeGeometry } from '../src/render/rendererSet.js';

// The renderer core (PLAN3 EA): one lifecycle for the view's renderers (render/rendererSet.js).

test('the renderer set: each set its world once, in the order added; clear() for one without setWorld; dispose last first', () => {
  const log = [];
  const R = new RendererSet();
  R.add('a', { setWorld: (w) => log.push(`a:${w.n}`), dispose: () => log.push('a.dispose') });
  R.add('b', { clear: () => log.push('b.clear'), dispose: () => log.push('b.dispose') });
  R.add('c', { update() {} }, { setWorld: (w) => log.push(`c-step:${w.n}`) });
  assert.throws(() => R.add('a', {}), /twice/);
  R.setWorld({ n: 1 });
  assert.deepEqual(log, ['a:1', 'b.clear', 'c-step:1']);
  log.length = 0;
  R.dispose();
  assert.deepEqual(log, ['b.dispose', 'a.dispose']);
  assert.equal(R.size, 0);
});

test("the view registers every renderer it makes: each one with a setWorld is set the new world once, in the old hand-written order", async () => {
  const { View } = await import('../src/render/view.js');
  const src = readFileSync(new URL('../src/render/view.js', import.meta.url), 'utf8');
  const imports = {};
  for (const m of src.matchAll(/import \{([^}]+)\} from '\.\/([\w]+)\.js'/g)) for (const n of m[1].split(',')) imports[n.trim()] = m[2];
  const made = [...src.matchAll(/this\.(\w+) (?:\?\?)?= new (\w+)\(/g)].filter((m) => imports[m[2]] && !['renderers', 'lightRig'].includes(m[1])).map((m) => [m[1], imports[m[2]]]);
  assert.ok(made.length >= 95, `the view's renderers (${made.length})`);
  const calls = [];
  const fake = { sun: {}, weatherNow: null, lightDir: () => [0, 1, 0], root: new THREE.Group(), trees: {}, preset: null };
  const hasSetWorld = new Set();
  for (const [k, file] of made) {
    const code = readFileSync(new URL(`../src/render/${file}.js`, import.meta.url), 'utf8');
    const sw = /^\s+setWorld\(/m.test(code);
    if (sw) hasSetWorld.add(k);
    fake[k] = Object.assign(new (class Stub {})(), { update() {}, dispose() {}, setScale: () => calls.push(k), setDetail() {}, ...(sw ? { setWorld: () => calls.push(k) } : {}), ...(/^\s+clear\(\)/m.test(code) ? { clear: () => calls.push(`${k}.clear`) } : {}) });
  }
  fake.shoreR = undefined; // (made the first world with a shore)
  View.prototype.registerRenderers.call(fake);
  fake.renderers.setWorld({ shore: null });
  for (const k of hasSetWorld) {
    if (['shoreR', 'markers', 'waveSpray', 'wire'].includes(k)) continue; // (set elsewhere: its own step, the sea's, the draw's)
    assert.equal(calls.filter((c) => c === k).length, 1, `${k}.setWorld once (${calls.join(' ')})`);
  }
  // the old order kept (render/view.js setWorld before EA)
  const order = ['voxels', 'torches', 'ossuary', 'vehicles', 'flights', 'helis', 'shakeFx', 'natureFx', 'tankFx', 'spellFx', 'zoneFx', 'spellAreas', 'props', 'webs', 'litter'];
  assert.deepEqual(calls.filter((c) => order.includes(c)), order);
  for (const k of ['patches', 'breath', 'carWinter', 'kraken', 'apes', 'seaLife']) assert.ok(calls.includes(`${k}.clear`), `${k} reset on a scene change`);
  // every renderer the view made is in the set (for its dispose)
  // (made later, when first needed: the post chain, the island group, the edge's trees, the detail cull; their meshes go with the scene)
  for (const [k] of made) if (fake[k] && !['shoreR', 'coverR', 'post', 'archipelago', 'edgeTrees', 'detailCull'].includes(k)) assert.ok(fake.renderers.has(fake[k]) || fake.renderers.byName.has(k), `${k} registered`);
});

test('renderersOf: the fields that are renderers, not three objects or plain data', () => {
  class Rend {
    update() {}
  }
  const o = { a: new Rend(), mesh: new THREE.Mesh(), data: { update() {} }, list: [new Rend()], mat: new THREE.MeshBasicMaterial() };
  assert.deepEqual(renderersOf(o).map(([k]) => k), ['a']);
});

/** Counts what is alive on the "GPU": made minus disposed (render/rendererSet.js frees by dispose()). */
function tracker() {
  const live = new Set();
  const track = (x) => {
    live.add(x);
    x.addEventListener('dispose', () => live.delete(x));
    return x;
  };
  return { live, track };
}

test("the sweep: what the last world drew and the new one does not is let go; what both draw is kept", () => {
  const { live, track } = tracker();
  const scene = new THREE.Scene();
  const shared = track(new THREE.MeshStandardMaterial());
  const tex = track(new THREE.DataTexture(new Uint8Array(4), 1, 1));
  const oldMat = track(new THREE.MeshStandardMaterial({ map: tex }));
  const a = new THREE.Mesh(track(new THREE.BoxGeometry()), oldMat);
  const b = new THREE.Mesh(track(new THREE.BoxGeometry()), shared);
  const keep = new THREE.Mesh(track(new THREE.BoxGeometry()), shared);
  scene.add(a, b, keep);
  const before = gpuOf([scene]);
  scene.remove(a, b);
  const sw = sweepGpu([scene], before, { materials: true });
  assert.deepEqual(sw, { geos: 2, mats: 1, texs: 1, objs: 0 });
  assert.ok(live.has(shared) && live.has(keep.geometry), 'still drawn: kept');
  assert.ok(!live.has(oldMat) && !live.has(tex) && !live.has(a.geometry));
  // (a render target's texture is never freed here: it cannot be sent again)
  const rt = new THREE.WebGLRenderTarget(4, 4);
  const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ map: rt.texture }));
  scene.add(m);
  assert.ok(!gpuOf([scene]).texs.has(rt.texture));
});

test('ten scene changes and back: what is alive on the GPU returns to its count after the first (a renderer that builds per world and only removes)', () => {
  const { live, track } = tracker();
  const scene = new THREE.Scene();
  // a renderer as lamps.js was: new geometry and material for each lamp every world, the old only taken off
  class Leaky {
    constructor(root) {
      this.g = new THREE.Group();
      root.add(this.g);
    }
    setWorld(w) {
      for (const c of this.g.children.slice()) this.g.remove(c);
      for (let k = 0; k < w.lamps; k++) this.g.add(new THREE.Mesh(track(new THREE.BoxGeometry()), track(new THREE.MeshStandardMaterial())));
    }
  }
  // and one that keeps its pool off the scene between worlds and shows it again
  class Pool {
    constructor(root) {
      this.root = root;
      this.mesh = new THREE.InstancedMesh(track(new THREE.BoxGeometry()), track(new THREE.MeshBasicMaterial()), 8);
    }
    setWorld(w) {
      if (w.pool) this.root.add(this.mesh);
      else this.root.remove(this.mesh);
    }
  }
  const R = new RendererSet();
  R.add('lamps', new Leaky(scene));
  R.add('pool', new Pool(scene));
  const change = (w) => {
    const before = gpuOf([scene]);
    R.setWorld(w);
    sweepGpu([scene], before, { materials: true });
    // (what is drawn is on the GPU again: three sends a freed geometry or material again when it is drawn)
    const now = gpuOf([scene]);
    for (const x of [...now.geos, ...now.mats]) live.add(x);
  };
  const home = { lamps: 5, pool: true };
  change(home);
  const base = live.size;
  for (let k = 0; k < 10; k++) change({ lamps: k % 4, pool: k % 2 === 0 });
  change(home);
  assert.equal(live.size, base, `alive after ten scenes and back: ${live.size} (${base} at first)`);
});

test('Owned: what a renderer holds let go at once (geometries, materials and their textures, listeners, timers)', () => {
  const { live, track } = tracker();
  const O = new Owned();
  const t = new EventTarget();
  let heard = 0;
  O.listen(t, 'x', () => heard++);
  const id = O.every(1000, () => {});
  const mesh = new THREE.Mesh(track(new THREE.BoxGeometry()), track(new THREE.MeshBasicMaterial({ map: track(new THREE.DataTexture(new Uint8Array(4), 1, 1)) })));
  O.own(mesh);
  O.own(track(new THREE.PlaneGeometry()));
  assert.equal(live.size, 4);
  O.free();
  t.dispatchEvent(new Event('x'));
  assert.equal(heard, 0, 'listener taken off');
  assert.equal(live.size, 0);
  clearInterval(id);
  // (freeGeometry: the geometry only, its shared material left)
  const mat = track(new THREE.MeshBasicMaterial());
  const g = new THREE.Group().add(new THREE.Mesh(track(new THREE.BoxGeometry()), mat));
  freeGeometry(g);
  assert.ok(live.has(mat) && live.size === 1);
});
