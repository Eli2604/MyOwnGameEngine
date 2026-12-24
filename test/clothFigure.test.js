import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { normalizeBody, bodyPreset } from '../src/sim/body.js';
import { layersPreset, LAYER_PRESETS } from '../src/sim/bodyLayers.js';
import { templateGarment, normalizeCloth, encodeCloth } from '../src/sim/clothPattern.js';
import { bodyDistance, kitCap, bodyIndex, bodyDepth, mapPoints, BONE_NAMES } from '../src/sim/clothDrape.js';
import { LIVE, QUALITY_PRESETS } from '../src/render/quality.js';
import { setFurWind } from '../src/render/furShade.js';

// Cloth by patterns on the figure (operator/clothFigure.js): the garments over his bare body, baked or
// live by tier and distance, his old painted clothes far off; saved with the agent; the plate carrier
// over them; the period garments and the knight's tabard rebuilt as patterns; the Rig's Cloth tab
// (rig/clothPanel.js). The patterns and the drape themselves: test/clothPattern.test.js.

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
const { loadOperatorAssets, loadAnatAssets, OperatorFigure } = await import('../src/operator/rig.js');
const { clearDrapes, bodyMaps, CLOTH_STATS } = await import('../src/operator/clothFigure.js');
const { normalizeAgent } = await import('../src/ai/agents.js');
const { openSculpt } = await import('../src/rig/sculptPanel.js');
const A = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });
const ANAT = await loadAnatAssets({ lod: 'low', sync: true });

const tier = (name) => {
  const was = { cloth: LIVE.cloth, clothNear: LIVE.clothNear };
  LIVE.cloth = QUALITY_PRESETS[name].cloth;
  LIVE.clothNear = QUALITY_PRESETS[name].clothNear;
  return () => Object.assign(LIVE, was);
};
const CLOTHES = { g: [templateGarment('tshirt'), templateGarment('trousers'), templateGarment('boots')] };
const settle = async (f) => {
  for (let i = 0; i < 3; i++) {
    await new Promise((r) => setTimeout(r, 0));
    f.update(1 / 30);
  }
};

test('his garments over his bare body: skinned with his body’s inverses, far off over his bare low body (FEAT-262; a robe among them: PLAN3 ED), put back without them', async () => {
  // (his far meshes: the low assets' own, as a figure from the game's assets has them)
  const f = new OperatorFigure({ ...A, lo: A });
  const inv = f.skel.boneInverses.map((m) => m.clone());
  const legs = f.lod.find(([, k, i]) => k === 'person' && i === 1)[0];
  const body = f.lod.find(([, k, i]) => k === 'person' && i === 0)[0];
  const was = body.geometry;
  f.setLooks({ cloth: CLOTHES });
  await settle(f);
  assert.ok(f.cloth, 'his clothes by patterns');
  const S = f.cloth.stats();
  assert.equal(S.garments, 3);
  assert.ok(S.bare, 'on his bare body');
  assert.notEqual(body.geometry, was, 'the bare body in his person’s place');
  assert.equal(legs.geometry.attributes.position.count, 0, 'the soldier’s trousers and boots (the legs’ mesh) not drawn');
  for (const it of f.cloth.items) {
    assert.ok(it.mesh.isSkinnedMesh && it.mesh.skeleton === f.skel);
    assert.ok(it.mesh.geometry.attributes.skinIndex && it.mesh.geometry.attributes.aCl);
    assert.ok(Array.from(it.mesh.geometry.attributes.position.array).every(Number.isFinite));
  }
  assert.ok(f.skel.boneInverses.every((m, i) => m.equals(inv[i])), 'his body’s inverses kept');
  // the medium tier at 6 m: baked (the drape skinned), drawn
  f.cloth.force = 6;
  f.update(1 / 30);
  assert.equal(f.cloth.stats().mode, 'baked');
  assert.ok(f.cloth.items.every((it) => it.mesh.visible));
  // far: his low meshes, his bare low body under every garment he wears (FEAT-262: the painted clothes were another
  // shape and colour; one figure at every rung: test/figureRungs.test.js)
  f.setDetail(false);
  f.update(1 / 30);
  assert.equal(f.cloth.stats().mode, 'far');
  assert.ok(f.cloth.items.every((it) => it.mesh.visible), 'every garment drawn far off');
  assert.equal(body.geometry, ANAT[0], 'his bare low body far off');
  // a robe (a loose garment: render/people.js level 1) stays on far off, the rest with it over his bare low body
  f.setDetail(true);
  f.setLooks({ cloth: { g: [templateGarment('tshirt'), templateGarment('dress'), templateGarment('boots')] } });
  await settle(f);
  f.setDetail(false);
  f.update(1 / 30);
  assert.equal(f.cloth.stats().mode, 'far');
  assert.deepEqual(f.cloth.items.filter((it) => it.mesh.visible).map((it) => it.g.t), ['tshirt', 'dress', 'boots']);
  assert.equal(body.geometry, ANAT[0], 'over his bare low body');
  f.setDetail(true);
  f.update(1 / 30);
  assert.equal(f.cloth.stats().mode, 'baked');
  // his looks without clothes: his old body back
  f.setLooks({ hair: 'short' });
  assert.equal(f.cloth, null);
  assert.equal(body.geometry, A.person[0], 'his soldier’s body back');
  assert.equal(legs.geometry, A.person[1]);
});

test('a shirt and trousers on two builds: the heavy man’s drape stands further out than the lean man’s', async () => {
  clearDrapes();
  const lean = new OperatorFigure(A), heavy = new OperatorFigure(A);
  lean.setBody(normalizeBody({ layers: layersPreset('lean') }));
  heavy.setBody(normalizeBody({ layers: layersPreset('obese') }));
  const C = { g: [templateGarment('shirt'), templateGarment('trousers')] };
  lean.setLooks({ cloth: C });
  heavy.setLooks({ cloth: C });
  await settle(lean);
  await settle(heavy);
  const shirt = (f) => f.cloth.items.find((it) => it.g.t === 'shirt').D;
  const belly = (D) => {
    let z = -9;
    for (let i = 0; i < D.n; i++) if (Math.abs(D.pos[i * 3 + 1] - 1.05) < 0.05 && Math.abs(D.pos[i * 3]) < 0.06) z = Math.max(z, D.pos[i * 3 + 2]);
    return z;
  };
  assert.ok(belly(shirt(heavy)) > belly(shirt(lean)) + 0.03, `the heavy man’s shirt ${belly(shirt(heavy)).toFixed(3)} out at his belly, the lean man’s ${belly(shirt(lean)).toFixed(3)}`);
  assert.ok(shirt(heavy).stats.stretch > shirt(lean).stats.stretch, 'the same pattern stretched more');
});


test('fitted to his sculpted body (AAA-9): no build’s body through his shirt and trousers at rest, refitted when his build changes', async () => {
  clearDrapes();
  // a mesh's rest positions under his build's bone maps (the space the fit is made in: clothFigure.js bodyMaps)
  const rest = (f, m, maps) => {
    const g = m.geometry, n = g.attributes.position.count;
    if (!maps) return { pos: g.attributes.position.array, si: null, sw: null };
    const map = f.skel.bones.map((b) => BONE_NAMES.indexOf(b.name));
    const si = new Uint8Array(n * 4), sw = new Float32Array(n * 4);
    for (let k = 0; k < n * 4; k++) {
      const b = map[g.attributes.skinIndex.array[k]];
      si[k] = b < 0 ? 0 : b;
      sw[k] = b < 0 ? 0 : g.attributes.skinWeight.array[k];
    }
    return { pos: mapPoints(g.attributes.position.array, si, sw, maps), si, sw };
  };
  const inside = (f) => {
    const maps = bodyMaps(f.body);
    const body = f.lod.find(([, k, i]) => k === 'person' && i === 0)[0];
    const B = bodyIndex(rest(f, body, maps).pos, body.geometry.attributes.normal.array, body.geometry.index.array);
    const out = {};
    for (const it of f.cloth.items) {
      const P = rest(f, it.mesh, maps).pos;
      let k = 0, worst = 0;
      for (let i = 0; i < P.length / 3; i++) {
        const d = bodyDepth(B, P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
        if (d !== null && d < -0.001) k++;
        if (d !== null) worst = Math.min(worst, d);
      }
      out[it.g.t] = { k, worst: +(worst * 1000).toFixed(1) };
    }
    return out;
  };
  const C = { g: [templateGarment('shirt'), templateGarment('trousers')] };
  const f = new OperatorFigure(A);
  const fits = CLOTH_STATS.fits;
  for (const b of ['obese', 'woman']) {
    const P = LAYER_PRESETS[b];
    f.setBody(normalizeBody({ ...(P.bones ? bodyPreset(P.bones) : {}), layers: layersPreset(b) }));
    if (!f.cloth) f.setLooks({ cloth: C });
    await settle(f);
    for (const it of f.cloth.items) assert.ok(it.D.fit, `the ${it.g.t} fitted on the ${b} build`);
    const I = inside(f);
    for (const [t, r] of Object.entries(I)) assert.equal(r.k, 0, `the ${b} build’s body through his ${t}: ${r.k} vertices, worst ${r.worst} mm`);
  }
  assert.ok(CLOTH_STATS.fits >= fits + 2, 'fitted again when his build changed');
});

test('the live cloth only close up: a cape moves in the wind at ultra near, is baked past clothNear and at low', async () => {
  const back = tier('ultra');
  try {
    const f = new OperatorFigure(A);
    f.play('idle', { fade: 0 });
    f.setLooks({ cloth: { g: [templateGarment('cloak')] } });
    await settle(f);
    f.cloth.force = 2;
    setFurWind(0, -10, 0.5);
    for (let i = 0; i < 20; i++) f.update(1 / 30);
    const it = f.cloth.items[0];
    assert.equal(f.cloth.stats().mode, 'live');
    assert.ok(it.liveMesh?.visible && !it.mesh.visible, 'drawn by its live mesh');
    // blown back (the wind from his front: −z), against where the drape hung
    const P = it.liveMesh.geometry.attributes.position.array, D = it.D;
    let dz = 0, n = 0;
    for (let i = 0; i < D.n; i++) if (D.live[i] > 0.5) (dz += P[i * 3 + 2] - D.pos[i * 3 + 2]), n++;
    assert.ok(dz / n < -0.02, `the cape blown back ${(dz / n).toFixed(3)} m`);
    assert.ok(Array.from(P).every(Number.isFinite));
    f.cloth.force = 30;
    // (eased back onto the drape over a moment first: test/clothRungs.test.js)
    for (let i = 0; i < 15; i++) f.update(1 / 30);
    assert.equal(f.cloth.stats().mode, 'baked', 'past clothNear: baked');
    assert.ok(it.mesh.visible && !it.liveMesh.visible);
    tier('low');
    f.cloth.force = 1;
    f.update(1 / 30);
    assert.equal(f.cloth.stats().mode, 'baked', 'low: never live');
  } finally {
    setFurWind(0, 0, 0);
    back();
  }
});

test('saved with the agent: compact in his looks, worn again by a figure from the saved agent', async () => {
  const g = templateGarment('jacket', { col: '#225533', mat: 'denim' });
  g.panels[0].pts[3][0] += 0.02;
  const agent = normalizeAgent({ kind: 'human', name: 'Dressed', looks: { cloth: { g: [templateGarment('tshirt'), g] } } });
  const saved = JSON.parse(JSON.stringify(agent));
  assert.ok(JSON.stringify(saved.looks.cloth).length < 2500, `${JSON.stringify(saved.looks.cloth).length} chars`);
  const again = normalizeAgent(saved);
  assert.deepEqual(normalizeCloth(again.looks.cloth), normalizeCloth({ g: [templateGarment('tshirt'), g] }));
  const f = new OperatorFigure(A);
  f.setLooks(again.looks);
  await settle(f);
  assert.equal(f.cloth.stats().garments, 2);
  assert.equal(f.cloth.items.find((it) => it.g.t === 'jacket').g.mat, 'denim');
  assert.deepEqual(encodeCloth(again.looks.cloth), again.looks.cloth, 'kept as encoded');
});

test('kit sits over cloth: his plate carrier pushed out over a shirt and a jacket, the clothes under it within it', async () => {
  const f = new OperatorFigure(A);
  f.setArmour(true);
  const C = { g: [templateGarment('shirt'), templateGarment('smock')] };
  f.setLooks({ cloth: C });
  await settle(f);
  const carrier = f.lod.find(([, k]) => k === 'carrier')[0];
  const cap = kitCap(normalizeCloth(C).g);
  assert.ok(f.cloth.kit > 0.005, `the carrier pushed out ${f.cloth.kit.toFixed(3)} m`);
  assert.ok(carrier.geometry.userData.clothKit > 0, 'its geometry inflated');
  // the carrier's inner face (its vertices over his chest and back, outside his skin: the sculpt keeps hidden
  // faces inside him) at least as far out as the cloth under it
  const P = carrier.geometry.attributes.position.array;
  const ds = [];
  for (let i = 0; i < P.length; i += 3) if (P[i + 1] > 1.1 && P[i + 1] < 1.38 && Math.abs(P[i]) < 0.08) ds.push(bodyDistance([P[i], P[i + 1], P[i + 2]]));
  const out = ds.filter((d) => d > 0).sort((a, b) => a - b);
  const inner = out[Math.floor(out.length * 0.1)];
  const base = carrier.geometry.userData.clothBase.attributes.position.array;
  const ds0 = [];
  for (let i = 0; i < base.length; i += 3) if (base[i + 1] > 1.1 && base[i + 1] < 1.38 && Math.abs(base[i]) < 0.08) ds0.push(bodyDistance([base[i], base[i + 1], base[i + 2]]));
  const out0 = ds0.filter((d) => d > 0).sort((a, b) => a - b);
  assert.ok(inner > out0[Math.floor(out0.length * 0.1)] + 0.004, `its inner face out from ${out0[Math.floor(out0.length * 0.1)].toFixed(3)} to ${inner.toFixed(3)}`);
  let outer = 0;
  for (const it of f.cloth.items) {
    const D = it.D;
    for (let i = 0; i < D.n; i++) if (D.pos[i * 3 + 1] > 1.1 && D.pos[i * 3 + 1] < 1.38 && Math.abs(D.pos[i * 3]) < 0.08) outer = Math.max(outer, bodyDistance([D.pos[i * 3], D.pos[i * 3 + 1], D.pos[i * 3 + 2]]));
  }
  assert.ok(outer <= cap + 0.004, `the clothes under it within ${outer.toFixed(3)} of his skin (cap ${cap.toFixed(3)})`);
  assert.ok(inner >= outer - 0.004, `the carrier's inside ${inner.toFixed(3)} over the cloth's outside ${outer.toFixed(3)}`);
  // armour off: his carrier as it was
  f.setArmour(false);
  f.update(1 / 30);
  f.setArmour(true);
  f.setLooks({ hair: 'short' });
  assert.ok(!carrier.geometry.userData.clothKit, 'without clothes his carrier as it was');
});

test('the period garments and the knight’s tabard rebuilt as patterns; the tavern’s hats sat on the head', () => {
  const f = new OperatorFigure(A);
  f.setOutfit({ id: 'knight', cloth: [0.18, 0.2, 0.42], mix: 1, metal: [0.62, 0.63, 0.66] });
  const tab = f.outfitParts.knight.find((m) => m.userData.cloth === 'tabard');
  assert.ok(tab?.isSkinnedMesh, 'the tabard a draped garment');
  assert.ok(!f.outfitParts.knight.some((m) => m.geometry?.type === 'BoxGeometry' && m.geometry.parameters.height > 0.5), 'no board for a tabard');
  const P = tab.geometry.attributes.position.array;
  let lo = 9, inBox = 0;
  for (let i = 0; i < P.length; i += 3) {
    lo = Math.min(lo, P[i + 1]);
    const q = [Math.abs(P[i]) - 0.185, Math.abs(P[i + 1] - 1.3) - 0.18, Math.abs(P[i + 2] - 0.005) - 0.135];
    if (q[0] < -0.01 && q[1] < -0.01 && q[2] < -0.01) inBox++;
  }
  assert.ok(lo < 0.65 && lo > 0.3, `to his knees: ${lo.toFixed(2)}`);
  assert.equal(inBox, 0, 'over his breastplate, not through it');
  // a tavern's keeper: his apron draped; a woman: her long skirt
  const k = new OperatorFigure(A);
  k.setOutfit({ id: 'period', mix: 1, cloth: [0.86, 0.83, 0.76], waistcoat: [0.3, 0.2, 0.14], apron: [0.88, 0.86, 0.8], breeches: [0.32, 0.26, 0.2], hat: 'felt' });
  const parts = Object.values(k.outfitParts).flat();
  assert.ok(parts.some((m) => m.userData.cloth === 'apron'), 'the apron a draped garment');
  // his felt hat: its brim down where his head is as wide as the crown (it floated over his crown)
  const brim = parts.find((m) => m.geometry?.type === 'LatheGeometry');
  assert.ok(brim && brim.position.y < 0.065, `the brim at ${brim?.position.y}`);
  const w = new OperatorFigure(A);
  w.setOutfit({ id: 'period', mix: 1, cloth: [0.8, 0.78, 0.7], dress: [0.4, 0.2, 0.2], shawl: [0.5, 0.45, 0.4] });
  const sk = Object.values(w.outfitParts).flat().find((m) => m.userData.cloth === 'skirt');
  assert.ok(sk, 'her skirt a draped garment');
  let skLo = 9;
  const SP = sk.geometry.attributes.position.array;
  for (let i = 1; i < SP.length; i += 3) skLo = Math.min(skLo, SP[i]);
  assert.ok(skLo < 0.25, `to her ankles: ${skLo.toFixed(2)}`);
  assert.ok(!Object.values(w.outfitParts).flat().some((m) => m.geometry?.type === 'CylinderGeometry' && m.geometry.parameters.height > 0.8), 'no cone for a skirt');
});

test('the Rig’s Cloth tab: templates, a pattern’s points, curves and seams edited, saved into his looks and draped on him', async () => {
  const fig = new OperatorFigure(A);
  fig.play('idle', { fade: 0 });
  fig.update(1 / 30);
  const scene = new THREE.Scene();
  scene.add(fig.group);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 100);
  camera.position.set(0, 1.4, 4);
  const controls = { target: new THREE.Vector3(0, 1, 0), enabled: true, update() {} };
  const canvas = doc.createElement('canvas');
  const man = { name: 'Tailored', fig, body: null, looks: {} };
  const ui = openSculpt({ renderer: { domElement: canvas }, camera, controls, scene, man, setBody: () => {}, anatomy: () => {}, anatomyMode: () => 'off' });
  await ui.ready;
  const body = doc.body.querySelector('.ov-body');
  assert.ok(body.querySelector('[data-id="tab-cloth"]'), 'the 👕 Cloth tab beside Body and Groom');
  ui.setTab('cloth');
  assert.ok(body.querySelector('[data-id="clothAdd"]'), 'add a garment');
  const T = ui.cloth.api;
  T.add('tshirt');
  T.add('trousers');
  assert.ok(body.querySelector('[data-id="clothCanvas"]'), 'its pattern drawn');
  await new Promise((r) => setTimeout(r, 450));
  assert.equal(normalizeCloth(man.looks.cloth).g.length, 2, 'saved into his looks');
  assert.ok(fig.cloth && fig.cloth.on, 'drawn on him on the Cloth tab');
  // a point moved, a curve bent, a point added and taken off, a seam unpicked and sewn again
  T.select(0);
  const g0 = () => normalizeCloth(man.looks.cloth).g[0];
  T.movePoint(0, 3, 0.26, 0.24);
  T.setBulge(0, 0, 0.3);
  T.insertPoint(0, 3, 0.5);
  await new Promise((r) => setTimeout(r, 450));
  assert.equal(g0().panels[0].pts.length, 9, 'a point added on the side seam');
  assert.equal(g0().panels[0].pts[3][0], 0.26);
  assert.equal(g0().panels[0].pts[0][2], 0.3);
  const seams = g0().seams.length;
  T.unpick(0, 1);
  T.deletePoint(0, 4);
  await new Promise((r) => setTimeout(r, 450));
  assert.equal(g0().panels[0].pts.length, 8);
  assert.ok(g0().seams.length < seams, 'unpicked');
  T.sew(0, 1, 1, g0().panels[1].e.indexOf('shL'));
  T.toggleLive(0);
  await new Promise((r) => setTimeout(r, 450));
  assert.ok(g0().panels[0].live === 1);
  assert.match(body.querySelector('[data-id="clothRead"]').textContent, /garment/);
  // the Body tab: the bare body to sculpt (his clothes put away)
  ui.setTab('body');
  assert.equal(fig.cloth.on, false);
  ui.close();
  assert.ok(fig.cloth.on, 'his clothes on him again');
  assert.equal(normalizeCloth(man.looks.cloth).g.length, 2);
});

test('the cost of a clothed man per frame (node): the baked drape costs no more than his old clothes; live only close up', async () => {
  const back = tier('medium');
  try {
    const plain = new OperatorFigure({ ...A, lo: A }), dressed = new OperatorFigure({ ...A, lo: A });
    for (const f of [plain, dressed]) f.play('walk', { fade: 0 });
    dressed.setLooks({ cloth: { g: [templateGarment('shirt'), templateGarment('cargo'), templateGarment('boots')] } });
    await settle(dressed);
    const time = (f, n = 30) => {
      const t0 = performance.now();
      for (let i = 0; i < n; i++) f.update(1 / 30);
      return (performance.now() - t0) / n;
    };
    const best = (f) => Math.min(...Array.from({ length: 5 }, () => time(f)));
    dressed.cloth.force = 8;
    time(plain);
    time(dressed);
    const p = best(plain), d = best(dressed);
    assert.equal(dressed.cloth.stats().mode, 'baked');
    assert.ok(d < p * 1.25 + 0.05, `baked ${d.toFixed(3)} ms a frame against ${p.toFixed(3)} without`);
    dressed.cloth.force = 60;
    dressed.setDetail(false);
    const far = best(dressed);
    assert.equal(dressed.cloth.stats().mode, 'far');
    dressed.setDetail(true);
    // near, a coat's tails live at medium
    const coat = new OperatorFigure(A);
    coat.play('walk', { fade: 0 });
    coat.setLooks({ cloth: { g: [templateGarment('coat')] } });
    await settle(coat);
    coat.cloth.force = 2;
    time(coat, 5);
    const live = best(coat);
    assert.equal(coat.cloth.stats().mode, 'live');
    assert.ok(live < 25, `a live coat ${live.toFixed(2)} ms a frame`);
    console.log(`# cloth cost (medium): plain ${p.toFixed(3)} ms, baked ${d.toFixed(3)} ms, far ${far.toFixed(3)} ms, live coat ${live.toFixed(3)} ms a frame`);
  } finally {
    back();
  }
});
