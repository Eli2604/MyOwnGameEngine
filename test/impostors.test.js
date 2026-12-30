// The far trees' baked impostors (WP-IMPOSTORS, AAA-8): the frame picking, the normals' octahedral code, the manifest
// (version 1 and 2), the set a tier takes, the bake script's files and manifest, and the fallback when the pictures are
// missing (the trees keep their cards). src/render/impostors.js, scripts/bakeImpostors.mjs; the numbers
// src/files/rules/crowns.json `impostor`.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { setCrownTier } from '../src/render/crowns.js';
import { IMPOSTOR, gridFrames, impostorFrames, frameDir, hemiOctEncode, octEncode, octDecode, setFiles, readManifest, manifestEntry, tierAtlas, pickSet, ImpostorField, impostorSwitch, ageClassOf, bakePlan } from '../src/render/impostors.js';
import { manifestWith, setOut } from '../scripts/bakeImpostors.mjs';

const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;
const FRAMES = [...new Set([IMPOSTOR.frames, ...(IMPOSTOR.bakeSets ?? []).map((S) => S.frames)])];

test('frame picking: three frames round the view, weights ≥ 0 summing to 1, the baked frame chosen whole', () => {
  for (const N of FRAMES) {
    let r = 7;
    const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 500; k++) {
      const a = rnd() * Math.PI * 2, e = rnd() * Math.PI * 0.5;
      const d = [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)];
      const F = impostorFrames(d, N);
      assert.equal(F.length, 3);
      assert.ok(near(F.reduce((s, f) => s + f.w, 0), 1, 1e-9), 'weights sum to 1');
      for (const f of F) {
        assert.ok(f.w >= -1e-12 && f.w <= 1 + 1e-12);
        assert.ok(f.i >= 0 && f.i < N && f.j >= 0 && f.j < N, 'inside the atlas');
      }
      // (the frames picked are the ones round the view: the blend of their directions points near it)
      const b = [0, 0, 0];
      for (const f of F) frameDir(f.i, f.j, N).forEach((x, q) => (b[q] += x * f.w));
      const l = Math.hypot(...b);
      const cos = (b[0] * d[0] + b[1] * d[1] + b[2] * d[2]) / l;
      assert.ok(cos > Math.cos((Math.PI / (N - 1)) * 1.6), `N ${N}: the frames near the view (cos ${cos.toFixed(3)})`);
    }
    for (let i = 0; i < N; i++)
      for (let j = 0; j < N; j++) {
        const top = impostorFrames(frameDir(i, j, N), N).reduce((x, y) => (y.w > x.w ? y : x));
        assert.ok(top.w > 1 - 1e-6 && top.i === i && top.j === j, `N ${N}: frame ${i},${j} whole`);
      }
  }
  // (below the horizon taken as on it; the grid's edge clamped)
  assert.deepEqual(hemiOctEncode([1, -0.5, 0]), hemiOctEncode([1, 0, 0]));
  assert.ok(gridFrames(2, -3, 8).every((f) => f.i >= 0 && f.i < 8 && f.j >= 0 && f.j < 8));
});

test('the baked normals’ octahedral code: every way round the sphere back to itself', () => {
  let r = 11;
  const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let k = 0; k < 2000; k++) {
    const v = [rnd(), rnd(), rnd()];
    const l = Math.hypot(...v);
    if (l < 1e-3) continue;
    const n = v.map((x) => x / l);
    const [u, w] = octEncode(n);
    assert.ok(Math.abs(u) <= 1 + 1e-12 && Math.abs(w) <= 1 + 1e-12, 'in the square');
    const m = octDecode(u, w);
    assert.ok(n.every((x, q) => near(x, m[q], 1e-9)), `${n} → ${m}`);
    // (8 bits a channel, as the picture holds it: within ~1.5° still)
    const q8 = (x) => Math.round((x * 0.5 + 0.5) * 255) / 255 * 2 - 1;
    const m8 = octDecode(q8(u), q8(w));
    assert.ok(n[0] * m8[0] + n[1] * m8[1] + n[2] * m8[2] > Math.cos((1.5 * Math.PI) / 180));
  }
  assert.deepEqual(octDecode(...octEncode([0, 1, 0])).map((x) => Math.round(x)), [0, 1, 0]);
  assert.deepEqual(octDecode(...octEncode([0, -1, 0])).map((x) => Math.abs(Math.round(x))), [0, 1, 0]);
});

test('the rules: a set baked for every tier’s frames, its texture no bigger than the atlas', () => {
  const T = Object.keys(IMPOSTOR.tiers);
  assert.ok(IMPOSTOR.bakeSets?.length >= 1);
  for (const S of IMPOSTOR.bakeSets) assert.ok(S.frames >= 4 && S.cell >= 32 && S.frames * S.cell <= 4096, `${S.frames} × ${S.cell}`);
  for (const t of T) {
    const A = tierAtlas(t);
    const S = IMPOSTOR.bakeSets.find((s) => s.frames === A.frames);
    assert.ok(S, `${t}: its ${A.frames} frames baked`);
    assert.ok(A.px > 0 && A.px <= S.frames * S.cell, `${t}: ${A.px} px within ${S.frames * S.cell}`);
  }
  // (higher tiers never fewer frames nor a smaller picture)
  const order = ['lowest', 'low', 'medium', 'high', 'ultra'].filter((t) => T.includes(t));
  for (let k = 1; k < order.length; k++) {
    assert.ok(tierAtlas(order[k]).frames >= tierAtlas(order[k - 1]).frames);
    assert.ok(tierAtlas(order[k]).px >= tierAtlas(order[k - 1]).px);
  }
  assert.ok(Array.isArray(IMPOSTOR.sway) && IMPOSTOR.sway[0] > 0 && IMPOSTOR.sway[0] < 0.2, 'a slight sway');
});

test('the manifest read: version 1 as one unlit set, version 2’s sets checked, nothing usable → null', () => {
  assert.equal(readManifest(null), null);
  assert.equal(readManifest({}), null);
  assert.equal(readManifest({ atlases: {} }), null);
  assert.equal(readManifest({ atlases: { a: { nothing: 1 } } }), null);
  const v1 = readManifest({ version: 1, atlases: { 'oak-grown': { file: 'oak-grown.webp', frames: 12, cell: 128, sizeK: 1.2, centreK: 0.55 } } });
  assert.equal(v1.version, 1);
  assert.deepEqual(v1.atlases['oak-grown'].sets, [{ frames: 12, cell: 128, albedo: 'oak-grown.webp', normal: null }]);
  assert.equal(v1.atlases['oak-grown'].sizeK, 1.2);
  const v2 = readManifest({
    version: 2,
    atlases: {
      'pine-old': { sizeK: 1.1, centreK: 0.5, sets: [{ frames: 8, cell: 128, albedo: 'pine-old-f8.webp', normal: 'pine-old-f8-n.webp' }, { frames: 12, cell: 128, albedo: 'pine-old-f12.webp', normal: 'pine-old-f12-n.webp' }, { frames: 6 }, null] },
      'fir-young': { sets: [{ albedo: 'x.webp' }] },
      'birch-old': { sizeK: -1, sets: [{ frames: 8, albedo: 'birch-old-f8.webp' }] },
    },
  });
  const P = v2.atlases['pine-old'];
  assert.deepEqual(P.sets.map((s) => s.frames), [12, 8], 'the bad sets dropped, most frames first');
  assert.equal(P.sets[1].normal, 'pine-old-f8-n.webp');
  assert.ok(!('fir-young' in v2.atlases), 'an atlas with no usable set dropped');
  const B = v2.atlases['birch-old'];
  assert.equal(B.sizeK, 1.1, 'a bad size: the default');
  assert.equal(B.sets[0].normal, null);
  assert.equal(B.sets[0].cell, IMPOSTOR.cell);
  // (read twice: the same)
  assert.deepEqual(manifestEntry(P), { sizeK: P.sizeK, centreK: P.centreK, sets: P.sets });
});

test('the set a tier draws: its frames, else the nearest (a lit one first), at the tier’s size', () => {
  const E = manifestEntry({ sizeK: 1, centreK: 0.5, sets: [{ frames: 12, cell: 128, albedo: 'a12', normal: 'n12' }, { frames: 8, cell: 128, albedo: 'a8', normal: 'n8' }] });
  for (const t of Object.keys(IMPOSTOR.tiers)) {
    const S = pickSet(E, t);
    assert.equal(S.frames, tierAtlas(t).frames, t);
    assert.equal(S.px, Math.min(tierAtlas(t).px, S.frames * S.cell));
  }
  const only12 = pickSet({ file: 'x.webp', frames: 12, cell: 128 }, 'lowest');
  assert.equal(only12.frames, 12, 'version 1: its one set on every tier');
  assert.equal(only12.normal, null);
  assert.ok(only12.px <= 12 * 128);
  const tie = manifestEntry({ sets: [{ frames: 10, albedo: 'u' }, { frames: 6, albedo: 'l', normal: 'ln' }] });
  assert.equal(pickSet(tie, 'medium').albedo, tierAtlas('medium').frames === 8 ? 'l' : pickSet(tie, 'medium').albedo, 'as near: the lit one');
  assert.equal(pickSet(null, 'medium'), null);
});

test('the bake’s files and manifest: each set two pictures, version 2 read back, a version 1 entry kept', () => {
  assert.deepEqual(setFiles('oak-grown', 8), { albedo: 'oak-grown-f8.webp', normal: 'oak-grown-f8-n.webp' });
  const parse = (url) => ({ ext: url.startsWith('data:image/png') ? 'png' : 'webp', data: Buffer.from(url) });
  const o = setOut('oak-grown', { frames: 12, cell: 128, albedo: 'data:image/webp;base64,AA', normal: 'data:image/png;base64,AA' }, parse);
  assert.deepEqual(o.files.map((f) => f.name), ['oak-grown-f12.webp', 'oak-grown-f12-n.png']);
  assert.deepEqual(o.set, { frames: 12, cell: 128, albedo: 'oak-grown-f12.webp', normal: 'oak-grown-f12-n.png' });
  const was = { atlases: { 'pine-old': { file: 'pine-old.webp', frames: 12, cell: 128, sizeK: 1.1, centreK: 0.5 }, 'oak-grown': { file: 'oak-grown.webp', frames: 12, cell: 128 } } };
  const M = manifestWith(was, [{ key: 'oak-grown', sizeK: 1.2, centreK: 0.55, sets: [o.set] }]);
  assert.equal(M.version, 2);
  assert.deepEqual(Object.keys(M.atlases), ['oak-grown', 'pine-old']);
  const R = readManifest(M);
  assert.equal(R.atlases['oak-grown'].sets[0].normal, 'oak-grown-f12-n.png');
  assert.equal(R.atlases['pine-old'].sets[0].normal, null, 'the old atlas unlit, as before');
  // (every kind and age class of the plan gets its files)
  for (const e of bakePlan()) for (const S of IMPOSTOR.bakeSets) assert.match(setFiles(e.key, S.frames).normal, new RegExp(`^${e.key}-f${S.frames}-n\\.webp$`));
});

/** Two oaks in a small world and their renderer (the impostors' field in it). */
async function twoOaks() {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { TreeRenderer } = await import('../src/render/trees.js');
  const sim = createSimulation({ world: { size: [20, 12, 10], h: 0.25, ground: 'soil' }, weather: { ambient: 15 }, objects: [{ type: 'tree', params: { species: 'oak', height: 9, crownRadius: 2.4 }, x: 5, z: 5 }, { type: 'tree', params: { species: 'oak', height: 9, crownRadius: 2.4 }, x: 15, z: 5 }], noFire: true });
  const R = new TreeRenderer(new THREE.Group());
  R.setWorld(sim.world);
  return { R, key: 'oak-' + ageClassOf('oak', 9) };
}

test('the fallback: no manifest, or its pictures missing: the far trees keep their cards (the far level unchanged)', async () => {
  setCrownTier('medium');
  const far = [5, 4, -impostorSwitch('medium') * 1.5];
  // (no manifest: in node none is fetched; before the bake none is there)
  const F = new ImpostorField(new THREE.Group());
  assert.equal(F.load(), null, 'nothing fetched outside a browser');
  assert.equal(F.has('oak-grown'), false);
  {
    const { R } = await twoOaks();
    R.impostors.manifest = null;
    R.update(0, far);
    assert.ok(R.batches[0].leaf.count > 0, 'no manifest: its cards');
    assert.equal(R.impostors.stats().triangles, 0);
  }
  // (a manifest, its pictures not in: in node never loaded, as one not found)
  {
    const { R, key } = await twoOaks();
    R.impostors.manifest = readManifest({ atlases: { [key]: { sizeK: 1.1, centreK: 0.5, sets: [{ frames: 8, cell: 128, albedo: 'missing.webp', normal: 'missing-n.webp' }] } } });
    R.update(0, far);
    assert.ok(R.batches[0].leaf.count > 0, 'pictures missing: its cards');
    assert.equal(R.impostors.stats().triangles, 0);
    // (its albedo in but not its normal-depth: not drawn half-made)
    R.impostors.textures.set(key, new THREE.DataTexture(new Uint8Array(4), 1, 1));
    R.update(1, far);
    assert.ok(R.batches[0].leaf.count > 0 && R.impostors.stats().triangles === 0, 'its normal missing: still its cards');
    // (both in: on its impostor, lit)
    R.impostors.textures.set(key + '|n', new THREE.DataTexture(new Uint8Array(4), 1, 1));
    R.update(2, far);
    assert.equal(R.batches[0].leaf.count, 0, 'its pictures in: no cards');
    assert.deepEqual(R.impostors.stats(), { draws: 1, triangles: 4 });
    const m = R.impostors.meshes.get(key);
    assert.equal(m.userData.impostorLit, true, 'lit by its baked normal');
    assert.ok('IMP_LIT' in m.material.defines);
    assert.equal(!!IMPOSTOR.depthOffset, 'IMP_DEPTH' in m.material.defines);
    // (a picture that failed to load: back to its cards)
    R.impostors.broken.add(key);
    R.update(3, far);
    assert.ok(R.batches[0].leaf.count > 0, 'broken: its cards again');
    assert.equal(R.impostors.stats().triangles, 0);
  }
});

test('an atlas of version 1 drawn as before (unlit); the sway on the trees’ own wind; a new tier takes its set again', async () => {
  setCrownTier('medium');
  const far = [5, 4, -impostorSwitch('medium') * 1.5];
  const { R, key } = await twoOaks();
  R.impostors.manifest = { atlases: { [key]: { file: 'x.webp', frames: 12, cell: 128, sizeK: 1.1, centreK: 0.5 } } };
  R.impostors.textures.set(key, new THREE.DataTexture(new Uint8Array(4), 1, 1));
  R.update(0, far);
  const m = R.impostors.meshes.get(key);
  assert.ok(m && m.count === 2, 'on its impostor');
  assert.equal(m.userData.impostorLit, false);
  assert.ok(!('IMP_LIT' in (m.material.defines ?? {})));
  assert.equal(R.impostors.windU.uImpTime, R.windU.uTime, 'the trees’ time');
  assert.equal(R.impostors.windU.uImpWindDir, R.windU.uWindDir, 'the trees’ wind');
  assert.deepEqual([R.impostors.windU.uImpSway.value.x, R.impostors.windU.uImpSway.value.y], IMPOSTOR.sway);
  // (another tier: its meshes and pictures let go, to be loaded at its size)
  const other = Object.keys(IMPOSTOR.tiers).find((t) => tierAtlas(t).px !== tierAtlas('medium').px);
  setCrownTier(other);
  assert.equal(R.impostors.has(key), false, 'its pictures to load again');
  assert.equal(R.impostors.textures.size, 0);
  setCrownTier('medium');
});
