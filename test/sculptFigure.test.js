import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layersPreset } from '../src/sim/bodyLayers.js';
import { normalizeBody, bodyPreset } from '../src/sim/body.js';
import { sculptBytes } from '../src/sim/bodySculpt.js';

// (the sculpt in node, sync, at its coarsest: the 'low' meshes; a canvas that does nothing for the flash's texture)
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
const { loadOperatorAssets, OperatorFigure } = await import('../src/operator/rig.js');
const SL = await import('../src/operator/sculptLayers.js');
const A = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });

/** A figure with a sculpted bump on his left chest (mirrored to the right), through the Rig's sculpt mode. */
function sculpted(B0 = null) {
  const f = new OperatorFigure(A);
  f.setBody(B0);
  const S = SL.startSculpt(f, f.body);
  f.group.updateMatrixWorld(true);
  const h = S.pick([0.09, 1.3, 2], [0, 0, -1]);
  assert.ok(h, 'the chest under the brush');
  S.begin();
  for (let k = 0; k < 6; k++) S.stroke({ kind: 'pull', radius: 0.05, strength: 1, mirror: true }, h);
  S.end();
  const B = normalizeBody(S.body());
  S.close();
  f.setBody(B);
  return { f, B, h };
}

test('figure: his muscle and fat baked into his own meshes (shared attributes, index and material); the average body untouched', () => {
  SL.clearFlesh();
  const f = new OperatorFigure(A);
  const g0 = f.lod[0][0].geometry;
  f.setBody({ layers: layersPreset('obese') });
  const g = f.lod[0][0].geometry;
  assert.notEqual(g, g0);
  assert.equal(g.index, g0.index, 'the index shared');
  assert.equal(g.attributes.skinIndex, g0.attributes.skinIndex, 'the skinning shared');
  assert.equal(f.lod[0][0].material, f.mat, 'his material (one program for all)');
  let mx = 0;
  for (let i = 0; i < g0.attributes.position.array.length; i++) mx = Math.max(mx, Math.abs(g.attributes.position.array[i] - g0.attributes.position.array[i]));
  assert.ok(mx > 0.03 && mx < 0.12, `moved ${mx}`);
  // the carrier over his shirt takes it too; the rifle not
  assert.notEqual(f.lod.find(([, k]) => k === 'carrier')[0].geometry, A.carrier);
  assert.equal(f.parts.rifle.geometry, A.rifle);
  // a second figure of the same design shares the bake
  const f2 = new OperatorFigure(A);
  f2.setBody({ layers: layersPreset('obese') });
  assert.equal(f2.lod[0][0].geometry, g);
  // back to the average: the shared meshes
  f.setBody(null);
  assert.equal(f.lod[0][0].geometry, A.person[0]);
  // the skin's detail on his material: veins for a bodybuilder
  f.setBody({ layers: layersPreset('bodybuilder') });
  assert.ok(f.mat.userData.uSkL.value[0] > 0.6);
  SL.skinView(f, true);
  assert.equal(f.mat.userData.uSkL.value[3], 1);
});

test('figure: the brush\'s offsets survive skinning in every clip and on another skeleton', () => {
  SL.clearFlesh();
  for (const B0 of [null, bodyPreset('tallLean')]) {
    const { f, B } = sculpted(B0);
    assert.ok(B.sculpt.layers[0].d.length > 20);
    const mesh = f.lod[0][0];
    const base = A.person[0], baked = mesh.geometry;
    // the most moved vertex (bind space)
    const a = base.attributes.position.array, b = baked.attributes.position.array;
    let vi = 0, best = 0;
    for (let i = 0; i < a.length / 3; i++) {
      const d = Math.hypot(b[i * 3] - a[i * 3], b[i * 3 + 1] - a[i * 3 + 1], b[i * 3 + 2] - a[i * 3 + 2]);
      if (d > best) (best = d), (vi = i);
    }
    assert.ok(best > 0.01, `sculpted ${best}`);
    const dirs = [];
    for (const clip of ['idle', 'aim', 'walk', 'crouch', 'kneelAim']) {
      f.play(clip, { fade: 0 });
      for (let i = 0; i < 10; i++) f.update(1 / 30);
      f.group.updateMatrixWorld(true);
      f.skel.update();
      const P1 = SL.skinPositions(mesh);
      mesh.geometry = base;
      const P0 = SL.skinPositions(mesh);
      mesh.geometry = baked;
      const off = [0, 1, 2].map((k) => P1[vi * 3 + k] - P0[vi * 3 + k]);
      const len = Math.hypot(...off);
      // (a body's bone map scales it across the chest: the tall man's torso is narrower)
      assert.ok(len > best * 0.75 && len < best * 1.25, `${clip}: the bump ${len.toFixed(4)} of ${best.toFixed(4)}`);
      dirs.push(off.map((x) => x / len));
    }
    // it turned with him (the crouch leans the chest)
    const dot = dirs[0][0] * dirs[3][0] + dirs[0][1] * dirs[3][1] + dirs[0][2] * dirs[3][2];
    assert.ok(dot < 0.9999, 'turned with the bones');
  }
});

test('figure: near and far (the full and the coarse bakes), the budget, and the memory per agent', () => {
  SL.clearFlesh();
  const { f, B } = sculpted();
  const coarse = SL.fleshMemory();
  // (this node run has the 'low' meshes only: their bake is the coarse one)
  assert.equal(coarse.near, 0);
  assert.ok(coarse.coarse >= 4);
  const perAgent = coarse.bytes;
  // ~16 bytes a vertex: a position (3 floats) and a normal (3 bytes)
  const verts = [...A.person, A.carrier].reduce((s, g) => s + g.attributes.position.count, 0);
  assert.ok(perAgent <= verts * 16 && perAgent > verts * 12, `${perAgent} B for ${verts} vertices`);
  assert.ok(sculptBytes(B.sculpt) < 4000, `the saved sculpt ${sculptBytes(B.sculpt)} B`);
  // 4, 20, 100 sculpted agents of their own designs: the coarse bakes within the budget, the rest the average body
  for (const n of [4, 20, 100]) {
    SL.clearFlesh();
    const figs = [];
    const t0 = performance.now();
    for (let i = 0; i < n; i++) {
      const g = new OperatorFigure(A);
      g.setBody({ layers: { fat: { total: 0.08 + (0.3 * i) / n }, muscle: { all: { v: (i % 7) / 7, d: 0.4 } } } });
      figs.push(g);
    }
    const bakeMs = performance.now() - t0;
    const M = SL.fleshMemory();
    assert.ok(M.designs <= SL.FLESH_BUDGET.coarse, `${n}: ${M.designs} designs kept`);
    assert.ok(M.bytes <= SL.FLESH_BUDGET.coarse * perAgent * 1.2);
    // a frame: the same work as the plain figure's (nothing of the flesh runs per frame)
    const plain = Array.from({ length: Math.min(n, 20) }, () => new OperatorFigure(A));
    const time = (list) => {
      const t = performance.now();
      for (let k = 0; k < 5; k++) for (const x of list) x.update(1 / 30);
      return (performance.now() - t) / 5 / list.length;
    };
    time(plain);
    const tp = time(plain), ts = time(figs.slice(0, plain.length));
    console.log(`# ${n} sculpted agents: ${M.designs} bakes, ${(M.bytes / 1e6).toFixed(2)} MB, bake ${bakeMs.toFixed(0)} ms all (${(bakeMs / n).toFixed(1)} ms each); a frame ${(ts * 1000).toFixed(0)} µs a man (plain ${(tp * 1000).toFixed(0)} µs)`);
    assert.ok(ts < tp * 1.6 + 0.05, `a frame per man ${ts} ms (plain ${tp})`);
    for (const g of figs) g.setBody(null);
  }
  void f;
});

test('weather masks: per region and channel on his material; the mud as the first user', () => {
  const f = new OperatorFigure(A);
  const W = SL.skinMasks(f);
  assert.equal(W.regions.length, 18);
  W.set('foreArmL', 'wet', 0.8).set('head', 'snow', 2);
  assert.ok(Math.abs(W.get('foreArmL', 'wet') - 0.8) < 1e-6);
  assert.equal(W.get('head', 'snow'), 1);
  assert.equal(f.mat.userData.uSkM.value[1], 1, 'the masks on');
  W.clear();
  assert.equal(f.mat.userData.uSkM.value[1], 0);
  W.mud({ boots: 0.9, legs: 0.4, body: 0.1, wet: 0.7 });
  assert.deepEqual(f.mat.userData.uMud.value, [0.9, 0.4, 0.1, 0.7]);
  assert.ok(Math.abs(W.get('footR', 'mud') - 0.9) < 1e-6 && Math.abs(W.get('shinL', 'mud') - 0.4) < 1e-6 && Math.abs(W.get('chest', 'mud') - 0.1) < 1e-6);
  // the shader reads them (one program: the same chunks for every figure)
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>', fragmentShader: ['common', 'color_fragment', 'roughnessmap_fragment', 'metalnessmap_fragment', 'lights_physical_fragment', 'emissivemap_fragment', 'aomap_fragment', 'normal_fragment_maps'].map((k) => `#include <${k}>`).join('\n') };
  f.mat.onBeforeCompile(sh);
  assert.ok(/wxSurf\(vObj/.test(sh.fragmentShader) && /skinDetail\(p\)/.test(sh.fragmentShader) && sh.uniforms.uWx && sh.uniforms.uScA);
  assert.equal(f.mat.customProgramCacheKey(), new OperatorFigure(A).mat.customProgramCacheKey());
});

test('the Rig\'s sculpt mode: pick on the posed figure, undo and redo, muscle changed live, scars on his skin', () => {
  SL.clearFlesh();
  const f = new OperatorFigure(A);
  f.play('aim', { fade: 0 });
  for (let i = 0; i < 8; i++) f.update(1 / 30);
  const S = SL.startSculpt(f, normalizeBody({ layers: layersPreset('athletic') }));
  f.group.updateMatrixWorld(true);
  const h = S.pick([0.12, 1.0, 2], [0, 0, -1]);
  assert.ok(h && h.p[1] > 0.85 && h.p[1] < 1.15, 'the belly under the brush, in the bind pose');
  const g = h.mesh.geometry.attributes.position;
  const before = g.array[h.i * 3 + 2];
  S.begin();
  S.stroke({ kind: 'pull', radius: 0.05, strength: 1 }, h);
  S.end();
  const pulled = g.array[h.i * 3 + 2];
  assert.ok(pulled > before + 0.002, 'pulled towards the camera');
  S.undo();
  assert.ok(Math.abs(g.array[h.i * 3 + 2] - before) < 1e-5, 'undone');
  S.redo();
  assert.ok(Math.abs(g.array[h.i * 3 + 2] - pulled) < 1e-5, 'redone');
  // the abs bigger: re-baked live, the sculpt kept on top
  S.setLayers(normalizeBody({ layers: { ...layersPreset('athletic'), muscle: { all: { v: 1, d: 0.9 } } } }).layers);
  assert.ok(h.mesh.geometry.attributes.position.array[h.i * 3 + 2] > pulled);
  const B = normalizeBody({ ...S.body(), layers: { ...S.body().layers, skin: { scars: [[0.05, 1.0, 0.15, 0.1, 1.08, 0.14, 0.006]] } } });
  S.close();
  f.setBody(B);
  assert.equal(f.mat.userData.uSkM.value[0], 1);
  assert.ok(Math.abs(f.mat.userData.uScA.value[3] - 0.006) < 1e-6);
  assert.notEqual(f.lod[0][0].geometry, A.person[0]);
});
