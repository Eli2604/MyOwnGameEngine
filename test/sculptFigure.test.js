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
    // (each the best of 5 runs, the two interleaved: one garbage collection or another process's burst in a
    // single run of 5 frames was a 15× "frame"; the work per frame is what is compared, the bound as it was)
    const sculpted = figs.slice(0, plain.length);
    time(plain), time(sculpted);
    let tp = Infinity, ts = Infinity;
    for (let r = 0; r < 5; r++) (tp = Math.min(tp, time(plain))), (ts = Math.min(ts, time(sculpted)));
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
  // (WP-SKINNING 55bb7605c: his programs carry three's skinning chunks, which operator/dqSkin.js patches round)
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <skinning_pars_vertex>\n#include <beginnormal_vertex>\n#include <skinbase_vertex>\n#include <skinnormal_vertex>\n#include <begin_vertex>\n#include <skinning_vertex>', fragmentShader: ['common', 'color_fragment', 'roughnessmap_fragment', 'metalnessmap_fragment', 'lights_physical_fragment', 'emissivemap_fragment', 'aomap_fragment', 'normal_fragment_maps'].map((k) => `#include <${k}>`).join('\n') };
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

test('the bare body: an anatomical mesh to sculpt (no clothes), his clothes over it after (they read his sculpt on the skin under them)', async () => {
  SL.clearFlesh();
  const { loadAnatAssets } = await import('../src/operator/rig.js');
  const anat = await loadAnatAssets({ lod: 'low', sync: true });
  assert.equal(anat.length, 4);
  assert.equal(anat[1], null, 'the legs are the bare body\'s own');
  // one closed mesh, all skin (its briefs drawn by its uv), skinned to the legs' bones too
  const g = anat[0], id = g.attributes.aId.array, G = g.attributes.aG.array;
  assert.ok(id.every((v) => v === 1), 'no clothes, no kit');
  assert.ok([...G].some((v, i) => i % 2 === 0 && v === 2), 'its legs skinned as legs');
  assert.ok(g.attributes.aUV.array.some((v, i) => i % 2 === 1 && v > 0.5), 'the briefs');
  // the clothes know how far out from the skin they are
  assert.ok(A.person[0].userData.skinDepth?.length === A.person[0].attributes.position.count);
  // sculpt the bare chest; the shirt over it follows
  const f = new OperatorFigure(A);
  f.setBody(null);
  const S = SL.startSculpt(f, f.body, { anat });
  assert.ok(S.bare);
  f.group.updateMatrixWorld(true);
  const h = S.pick([0.09, 1.28, 2], [0, 0, -1]);
  assert.ok(h && h.mesh.geometry.attributes.position.count === anat[0].attributes.position.count, 'brushed on the bare body');
  S.begin();
  for (let k = 0; k < 6; k++) S.stroke({ kind: 'pull', radius: 0.06, strength: 1 }, h);
  S.end();
  const B = normalizeBody(S.body());
  // (his body set while he is sculpted (a slider, a stroke ending): the bare body stays on him)
  f.setBody(normalizeBody(S.body()));
  assert.equal(f.lod[0][0].geometry.attributes.position.count, anat[0].attributes.position.count);
  S.close();
  assert.equal(f.lod.find(([, k, i]) => k === 'person' && i === 1)[0].visible, true, 'the legs back');
  f.setBody(B);
  const base = A.person[0].attributes.position.array, baked = f.lod[0][0].geometry.attributes.position.array;
  let best = 0;
  for (let i = 0; i < base.length; i += 3) if (Math.hypot(base[i] - 0.09, base[i + 1] - 1.28) < 0.05 && base[i + 2] > 0) best = Math.max(best, baked[i + 2] - base[i + 2]);
  assert.ok(best > 0.008, `the shirt over the sculpted chest came out ${best}`);
});

test('the builds: each preset its own silhouette, the muscles\' forms where anatomy has them', async () => {
  const { loadAnatAssets } = await import('../src/operator/rig.js');
  const anat = await loadAnatAssets({ lod: 'low', sync: true });
  const g = anat[0];
  const m = (k) => {
    const { pos } = SL.bakeBody(g, { layers: k === 'average' ? null : layersPreset(k) });
    const G = g.attributes.aG.array;
    let chestW = 0, bellyZ = -1, armR = 0, thighW = 0, waistW = 0, bustZ = -1;
    for (let i = 0; i < pos.length / 3; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], rg = G[i * 2];
      if (rg === 0 && y > 1.2 && y < 1.3) chestW = Math.max(chestW, Math.abs(x));
      if (rg === 0 && y > 1.03 && y < 1.08) waistW = Math.max(waistW, Math.abs(x));
      if (rg === 0 && y > 0.98 && y < 1.04 && Math.abs(x) < 0.04) bellyZ = Math.max(bellyZ, z);
      if (rg === 1 && G[i * 2 + 1] > 0.45 && G[i * 2 + 1] < 0.65) armR = Math.max(armR, Math.hypot(x - (x < 0 ? -0.29 : 0.25), z - 0.06));
      if (rg === 2 && y > 0.68 && y < 0.72) thighW = Math.max(thighW, Math.abs(x));
      if (rg === 0 && y > 1.2 && y < 1.28 && Math.abs(x) > 0.06 && Math.abs(x) < 0.13) bustZ = Math.max(bustZ, z);
    }
    return { chestW, bellyZ, armR, thighW, waistW, bustZ };
  };
  const P = Object.fromEntries(['skinny', 'average', 'athletic', 'bodybuilder', 'heavy', 'obese', 'old', 'woman'].map((k) => [k, m(k)]));
  console.log('# builds', JSON.stringify(Object.fromEntries(Object.entries(P).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([a, b]) => [a, +b.toFixed(3)]))]))));
  assert.ok(P.skinny.armR < P.average.armR - 0.005 && P.average.armR < P.athletic.armR && P.athletic.armR < P.bodybuilder.armR - 0.005 && P.bodybuilder.armR > P.average.armR + 0.012, 'the arm: skinny < average < athletic < bodybuilder');
  assert.ok(P.skinny.thighW < P.average.thighW - 0.004 && P.bodybuilder.thighW > P.average.thighW + 0.015, 'the thigh');
  assert.ok(P.obese.bellyZ > P.heavy.bellyZ + 0.02 && P.heavy.bellyZ > P.average.bellyZ + 0.015 && P.skinny.bellyZ < P.average.bellyZ, 'the belly');
  assert.ok(P.bodybuilder.chestW > P.average.chestW + 0.01, 'the lats\' V');
  assert.ok(P.woman.bustZ > P.average.bustZ + 0.025 && P.woman.armR < P.average.armR && P.old.bellyZ > P.average.bellyZ, 'the breasts and slighter arms of the woman, the belly of the old man');
  // the shares: the pectorals' plate (a muscle's middle 1, its lower edge falling to 0 within several cm; WP-BODYFIX: that edge
  // under the nipple's line and soft, src/files/rules/bodySculpt.json shape.pec: at 1.19 the plate's edge, no longer below it)
  const { surfaceWeights, CHANNELS, NCH } = await import('../src/sim/bodyLayers.js');
  const w = new Float32Array(NCH), F = SL.bindFrames();
  const ch = (p, nn, gg, k) => surfaceWeights(p, nn, gg, F, w)[CHANNELS.indexOf(k)];
  assert.ok(ch([0.08, 1.26, 0.11], [0, 0, 1], [0, 1.26], 'chest') > 0.6 && ch([0.08, 1.13, 0.11], [0, 0, 1], [0, 1.13], 'chest') < 0.1, 'the pectoral\'s lower edge');
  assert.ok(ch([0.04, 1.08, 0.1], [0, 0, 1], [0, 1.08], 'abs') > ch([0.04, 1.115, 0.1], [0, 0, 1], [0, 1.115], 'abs') + 0.2, 'the abs\' blocks and the lines between');
});

test('the heavy man and the woman picked dressed: their muscle and fat with their bones, so the build shows through the clothes and the plate carrier', async () => {
  const { presetBody, PRESET_FLESH } = await import('../src/sim/body.js');
  SL.clearFlesh();
  // (the front's furthest out in a box of the bind pose, of a mesh: the belly, the bust)
  // (how far the front's vertices in a box of the bind pose came out, on the mean, between two meshes of one make)
  const out = (geo, base, x0, x1, y0, y1) => {
    const p = geo.attributes.position.array, q = base.attributes.position.array, n = base.attributes.normal;
    let sum = 0, cnt = 0;
    for (let i = 0; i < q.length; i += 3) {
      if (!(Math.abs(q[i]) >= x0 && Math.abs(q[i]) < x1 && q[i + 1] > y0 && q[i + 1] < y1 && n.getZ(i / 3) > 0.6)) continue;
      sum += p[i + 2] - q[i + 2];
      cnt++;
    }
    return cnt ? sum / cnt : 0;
  };
  assert.deepEqual(PRESET_FLESH, ['heavy', 'woman']);
  for (const k of PRESET_FLESH) {
    const f = new OperatorFigure(A);
    // the bones alone (as the Body section's preset was): his clothes the average man's
    f.setBody(bodyPreset(k));
    assert.equal(f.lod[0][0].geometry, A.person[0], `${k}: the bones alone bake nothing`);
    const B = presetBody(k, { sculpt: null });
    assert.ok(B.layers && B.preset === k, `${k}: muscle and fat with the bones`);
    f.setBody(B);
    const shirt = f.lod[0][0].geometry, carrier = f.lod.find(([, q]) => q === 'carrier')[0].geometry;
    const box = k === 'heavy' ? [0, 0.08, 0.95, 1.06] : [0.06, 0.13, 1.18, 1.3];
    const dS = out(shirt, A.person[0], ...box);
    const dC = out(carrier, A.carrier, 0, 0.15, 1.12, 1.36); // (the carrier: over the chest)
    console.log(`# ${k}: the clothes ${(dS * 100).toFixed(1)} cm further out at the ${k === 'heavy' ? 'belly' : 'bust'}, the carrier ${(dC * 100).toFixed(1)} cm`);
    assert.ok(dS > 0.015, `${k}: the clothes over his build (${(dS * 100).toFixed(1)} cm)`);
    assert.ok(dC > 0.005, `${k}: the carrier over it (${(dC * 100).toFixed(1)} cm)`);
  }
  // another preset keeps the layers he had
  const keep = { layers: layersPreset('bodybuilder') };
  assert.deepEqual(presetBody('tallLean', keep).layers, normalizeBody(keep).layers);
});
