import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { RendererSet, renderersOf, gpuOf, sweepGpu, Owned, freeGeometry } from '../src/render/rendererSet.js';
import { LightRig, RigPointLight, RigSpotLight, requestLight } from '../src/render/lightRig.js';
import { QUALITY_LEVELS, QUALITY_PRESETS } from '../src/render/quality.js';

// The renderer core (PLAN3 EA): one lifecycle for the view's renderers (render/rendererSet.js), one
// light rig (render/lightRig.js).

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

// ---------------------------------------------------------------------------- the light rig
function rigScene(counts) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  scene.add(camera);
  const root = new THREE.Group();
  scene.add(root);
  const rig = new LightRig(scene, camera, { space: root, counts });
  const frame = () => {
    rig.nextFrame();
    scene.updateMatrixWorld();
    scene.onBeforeRender(null, scene, camera);
  };
  const lights = () => {
    let n = 0;
    scene.traverse((o) => o.isLight && o.visible && n++);
    return n;
  };
  return { scene, camera, root, rig, frame, lights };
}

test('the light rig: the scene has the same lights from the first frame on, however many come and go', () => {
  const { root, rig, frame, lights, scene } = rigScene({ point: 6, spot: 3, pointShadows: 1, spotShadows: 1 });
  const n0 = lights();
  assert.equal(n0, 9);
  const kept = [];
  for (let t = 0; t < 200; t++) {
    // lamps, lanterns, flashes: added, lit, taken off, some every frame
    if (t % 3 === 0) {
      const l = t % 2 ? new RigPointLight(0xffaa66, 5, 10, 2) : new RigSpotLight(0xffffff, 8, 20, 0.4, 0.3, 2);
      l.position.set(Math.random() * 40, 2, Math.random() * 40);
      root.add(l);
      kept.push(l);
    }
    if (t % 5 === 0 && kept.length > 4) root.remove(kept.shift());
    if (t % 7 === 0) rig.request({ pos: [t % 30, 1, 5], color: 0xffc070, intensity: 50, range: 6, ttl: 0.05, fade: true });
    frame();
    assert.equal(lights(), n0, `frame ${t}`);
  }
  let objs = 0;
  scene.traverse((o) => o.isLight && objs++);
  assert.equal(objs, n0, 'no light object ever added');
  const st = rig.stats();
  assert.ok(st.point.used <= 6 && st.spot.used <= 3);
  rig.dispose();
});

test('the light rig gives its lights by priority, then by nearness against reach; the rest are dropped, dark', () => {
  const { root, rig, frame, camera } = rigScene({ point: 2, spot: 1, pointShadows: 0, spotShadows: 0 });
  camera.position.set(0, 0, 0);
  const mk = (x, prio = 1, I = 5) => {
    const l = new RigPointLight(0xffffff, I, 10, 2);
    l.position.set(x, 0, 0);
    l.priority = prio;
    root.add(l);
    return l;
  };
  const far = mk(40);
  const near = mk(2);
  const mid = mk(8);
  frame();
  const lit = () => rig.point.filter((s) => s.l.intensity > 0).map((s) => s.src);
  assert.deepEqual(new Set(lit()), new Set([near, mid]));
  assert.equal(rig.stats().dropped, 1);
  far.priority = 10; // (a blast's flash: over everything else)
  frame();
  assert.ok(lit().includes(far) && lit().includes(near) && !lit().includes(mid));
  // the slot kept by who had it (no jump): near stays where it was
  const slotOf = (l) => rig.point.findIndex((s) => s.src === l);
  const k = slotOf(near);
  frame();
  assert.equal(slotOf(near), k);
  // a light switched off, hidden or taken out of the scene gives its slot up
  far.visible = false;
  near.intensity = 0;
  frame();
  assert.deepEqual(lit(), [mid]);
  // the world's position of a stand-in in a moved group
  root.position.set(100, 0, 0);
  frame();
  assert.equal(rig.point.find((s) => s.src === mid).l.position.x, 108);
  rig.dispose();
});

test("the light rig: shadow casters get the shadowed slots, the tier's budget caps how many are used, one-offs fade and end", () => {
  const { root, rig, frame } = rigScene({ point: 4, spot: 2, pointShadows: 1, spotShadows: 1 });
  const a = new RigSpotLight(0xffffff, 10, 30, 0.5, 0.3, 2);
  const b = new RigSpotLight(0xffffff, 10, 30, 0.5, 0.3, 2);
  b.castShadow = true;
  b.shadow.bias = -0.002;
  root.add(a, b, a.target, b.target);
  a.position.set(1, 0, 0);
  b.position.set(5, 0, 0);
  frame();
  const sh = rig.spot.find((s) => s.shadow);
  assert.equal(sh.src, b, 'the caster in the shadowed slot');
  assert.equal(sh.l.shadow.intensity, 1);
  assert.equal(sh.l.shadow.bias, -0.002);
  assert.ok(rig.spot.find((s) => s.src === a).l.castShadow === false);
  rig.shadows = false; // (shadows stepped off by the quality)
  frame();
  assert.equal(rig.spot.find((s) => s.shadow).l.shadow.intensity, 0);
  rig.shadows = true;
  rig.setBudget({ spot: 1 });
  frame();
  assert.equal(rig.spot.filter((s) => s.l.intensity > 0).length, 1);
  rig.setBudget({ spot: 99 });
  assert.equal(rig.budget.spot, 2, 'never more than were made');
  // a one-off: at its full light, then fading, then gone
  const r = rig.request({ pos: [0, 2, 0], intensity: 100, range: 8, ttl: 0.2, fade: true, key: 'muzzle' });
  rig.last = performance.now();
  frame();
  const slot = () => rig.point.find((s) => s.src === r);
  assert.ok(slot() && slot().l.intensity > 90);
  rig.request({ pos: [0, 2, 0], intensity: 100, range: 8, ttl: 0.2, key: 'muzzle' }); // (the same key: replaces it)
  assert.equal(rig.requests.length, 1);
  for (let k = 0; k < 5; k++) {
    rig.last -= 100; // (100 ms a frame)
    frame();
  }
  assert.equal(rig.requests.length, 0);
  assert.equal(rig.point.filter((s) => s.l.intensity > 0).length, 0);
  // (requestLight finds the rig made)
  assert.ok(requestLight({ pos: [0, 0, 0], intensity: 1 }));
  rig.dispose();
  assert.equal(requestLight({ pos: [0, 0, 0] }), null);
});

test('the light rig is sized by the quality tier: made once, as many as the tier uses, fewer down the ladder', () => {
  let last = Infinity;
  for (const L of QUALITY_LEVELS) {
    const l = QUALITY_PRESETS[L].lights;
    assert.ok(l && l.point > 0 && l.spot > 0 && l.pointShadows <= l.point && l.spotShadows <= l.spot, L);
    assert.ok(l.point + l.spot <= last, `${L}: no more than the tier above`);
    last = l.point + l.spot;
  }
});

test('no dynamic light is a three.js light outside the rig (all of src/, whatever folder a module moved to): each is a stand-in the rig lights', async () => {
  const { readdirSync } = await import('node:fs');
  const bad = [];
  const scan = (dir) => {
    for (const e of readdirSync(new URL(`../src/${dir}`, import.meta.url), { withFileTypes: true })) {
      if (e.isDirectory()) { scan(`${dir}${e.name}/`); continue; }
      if (!e.name.endsWith('.js') || `${dir}${e.name}` === 'render/lightRig.js') continue;
      const code = readFileSync(new URL(`../src/${dir}${e.name}`, import.meta.url), 'utf8');
      if (/new THREE\.(PointLight|SpotLight)\(/.test(code)) bad.push(`${dir}${e.name}`);
    }
  };
  scan('');
  assert.deepEqual(bad, []);
});

// ---------------------------------------------------------------------------- shader patches chained
test('patchShader: two patches on one material both run, in order; the same name replaced, not run twice', async () => {
  const { patchShader, patchesOf } = await import('../src/render/shaderPatch.js');
  const m = new THREE.MeshStandardMaterial();
  const ran = [];
  patchShader(m, 'library', (sh) => ran.push('library:' + sh.id));
  patchShader(m, 'rain', function (sh) {
    ran.push('rain:' + sh.id + ':' + (this === m));
  });
  m.onBeforeCompile({ id: 1 }, null);
  assert.deepEqual(ran, ['library:1', 'rain:1:true']);
  patchShader(m, 'rain', (sh) => ran.push('rain2:' + sh.id));
  ran.length = 0;
  m.onBeforeCompile({ id: 2 }, null);
  assert.deepEqual(ran, ['library:2', 'rain2:2']);
  assert.deepEqual(patchesOf(m), ['library', 'rain']);
  // a patch set the old way first is kept, the first of the chain
  const o = new THREE.MeshStandardMaterial();
  o.onBeforeCompile = () => ran.push('old');
  patchShader(o, 'new', () => ran.push('new'));
  ran.length = 0;
  o.onBeforeCompile({}, null);
  assert.deepEqual(ran, ['old', 'new']);
});

test("patchShader: the program's key is the material's own (given before or after) and its patches': alike materials with other patches never share a program", async () => {
  const { patchShader } = await import('../src/render/shaderPatch.js');
  const a = new THREE.MeshStandardMaterial(), b = new THREE.MeshStandardMaterial(), c = new THREE.MeshStandardMaterial();
  a.customProgramCacheKey = () => 'pbr|world';
  patchShader(a, 'library', (sh) => (sh.x = 1));
  patchShader(b, 'library', (sh) => (sh.x = 1));
  b.customProgramCacheKey = () => 'pbr|world'; // (set after: kept as its own)
  patchShader(c, 'library', (sh) => (sh.x = 1));
  c.customProgramCacheKey = () => 'pbr|world';
  patchShader(c, 'snow', (sh) => (sh.y = 2));
  assert.equal(a.customProgramCacheKey(), b.customProgramCacheKey(), 'the same patches: one program');
  assert.notEqual(a.customProgramCacheKey(), c.customProgramCacheKey(), 'another patch: another program');
  assert.ok(a.customProgramCacheKey().startsWith('pbr|world|'));
  // (a key made from the one before, read eagerly, as frigate.js does: no recursion)
  const k = c.customProgramCacheKey();
  c.customProgramCacheKey = () => `${k}|lines`;
  assert.ok(c.customProgramCacheKey().includes('|lines|'));
  // two patches of the same name but different code: different programs
  const d = new THREE.MeshStandardMaterial(), e = new THREE.MeshStandardMaterial();
  patchShader(d, 'p', (sh) => (sh.v = 1));
  patchShader(e, 'p', (sh) => (sh.v = 2));
  assert.notEqual(d.customProgramCacheKey(), e.customProgramCacheKey());
});

test('every shader patch goes through patchShader (no `onBeforeCompile =` left in src/)', async () => {
  const { readdirSync, statSync } = await import('node:fs');
  const bad = [];
  const walk = (dir) => {
    for (const f of readdirSync(dir)) {
      const p = new URL(f, dir);
      if (statSync(p).isDirectory()) walk(new URL(f + '/', dir));
      else if (f.endsWith('.js') && f !== 'shaderPatch.js' && /\.onBeforeCompile = /.test(readFileSync(p, 'utf8'))) bad.push(f);
    }
  };
  walk(new URL('../src/', import.meta.url));
  assert.deepEqual(bad, []);
});

test("glass drawn once: a break the simulation threw shards for (w.shards) gets no burst of the event's slivers too", async () => {
  const { ShardRenderer } = await import('../src/render/shards.js');
  const S = new ShardRenderer(new THREE.Group());
  const w = { events: [], shards: [], voxelAt: () => -1, mat: [] };
  S.setWorld(w);
  // a pane of voxel glass shot: only the event (render/shards.js draws it)
  S.burst([2, 1, 2]);
  assert.equal(S.list.length, 40);
  S.list.length = 0;
  // a glass table broken: its shards in w.shards (render/windows.js draws them) and the event
  w.shards.push({ p: [5, 0.8, 5], v: [0.5, 1, -0.3], age: 0, rest: false });
  S.burst([5, 0.8, 5]);
  assert.equal(S.list.length, 0, 'drawn once, by the simulation’s shards');
  // its shards long lying: a new break there gets its burst again
  w.shards[0].age = 3;
  S.burst([5, 0.8, 5]);
  assert.equal(S.list.length, 40);
});

// ---------------------------------------------------------------------------- one quality table
test("the modules' tier tables are sections of render/quality.js's presets: one setting drives them all", async () => {
  const Q = await import('../src/render/quality.js');
  const mods = {
    apes: ['../src/render/apes.js', 'APE_TIERS'],
    monkeys: ['../src/render/monkeys.js', 'MONKEY_TIERS'],
    fish: ['../src/render/seaLife.js', 'FISH_TIERS'],
    sky: ['../src/render/nightSky.js', 'SKY_TIERS'],
    marks: ['../src/render/groundMarks.js', 'MARKS_TIERS'],
    dustDraw: ['../src/render/groundDust.js', 'DUST_DRAW'],
    dust: ['../src/sim/groundDust.js', 'DUST_TIERS'],
    commandWall: ['../src/render/commandWall.js', 'COMMAND_WALL'],
    brass: ['../src/render/brass.js', 'BRASS_CAP'],
    mags: ['../src/render/brass.js', 'MAG_CAP'],
  };
  for (const [key, [file, name]] of Object.entries(mods)) {
    const T = (await import(file))[name];
    for (const [k, L] of Q.QUALITY_LEVELS.entries()) {
      assert.ok(Q.presetOf(k)[key] != null, `${L}.${key}`);
      assert.equal(T[L], Q.presetOf(k)[key], `${name}.${L} is the preset's own`);
    }
  }
  assert.equal(Q.presetOf(1).fx, Q.FX_TIERS.high);
});

test("the editor's and the page's timers belong to their lifecycle: none started that nothing stops", () => {
  for (const f of ['editor/editor.js', 'editor/cinemaPanel.js', 'editor/patrolPanel.js', 'main.js']) {
    const src = readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
    assert.ok(!/(^|[^.\w])setInterval\(/m.test(src), `${f}: a bare setInterval (use an Owned's every: editor.life, main.js pageTimers)`);
  }
});
