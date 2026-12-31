import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { normalizeBody } from '../src/sim/body.js';
import { GroomDoc, HUMAN_CELL, normalizeGroom } from '../src/sim/groom.js';
import { LIVE, QUALITY_PRESETS } from '../src/render/quality.js';
import { FUR_WIND, setFurWind, FurSpring } from '../src/render/furShade.js';

// The sculpting tool's phase 3 on the figures: a man's hair, beard and brows drawn from his groom
// (operator/hairGroom.js) by tier and distance, the dogs' and animals' coats from theirs
// (render/furGroom.js), the Rig's Groom tab and its waiting state (rig/sculptPanel.js, rig/groomPanel.js).

const doc = installFakeDom();
const mk = doc.createElement.bind(doc);
const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
globalThis.cancelAnimationFrame ??= (i) => clearTimeout(i);
const { loadOperatorAssets, OperatorFigure } = await import('../src/operator/rig.js');
const { mirrorGroomHit, browMask } = await import('../src/operator/hairGroom.js');
const A = await loadOperatorAssets({ lod: 'low', sync: true, distant: false });

const tier = (name) => {
  const was = { hair: LIVE.hair, hairNear: LIVE.hairNear, figureLadder: LIVE.figureLadder };
  LIVE.hair = QUALITY_PRESETS[name].hair;
  LIVE.hairNear = QUALITY_PRESETS[name].hairNear;
  LIVE.figureLadder = QUALITY_PRESETS[name].figureLadder;
  return () => Object.assign(LIVE, was);
};
const finite = (g) => Array.from(g.attributes.position.array).every(Number.isFinite);

test('hairstyles on the figure: short, long, ponytail, a beard; shells where it grows, cards for what hangs, skinned with his body’s inverses', () => {
  const f = new OperatorFigure(A);
  for (const [hair, hangs] of [['short', false], ['long', true], ['ponytail', true], ['beard', false]]) {
    f.setLooks({ hair, beard: hair === 'beard' ? 'full' : 'stubble', hairColour: '#6b4a2a' });
    f.update(1 / 30);
    assert.ok(f.hair, hair);
    const S = f.hair.stats();
    assert.equal(S.mode, 'shells', 'medium, close: shells');
    assert.ok(f.hair.shells[0].geometry.userData.verts > 100, `${hair}: shells over the scalp`);
    assert.ok(finite(f.hair.shells[0].geometry));
    // (FEAT-342, AAA A7: at medium what hangs is drawn as cards from the guides, one a guide, over the scalp's cap; the fine
    // strand cards not drawn; WP-HAIR2: short hair as short cards over the cap, medium's level 2)
    assert.equal(S.level, 2, 'medium: its level, 2');
    assert.ok(S.clump > 0, `${hair}: cards`);
    assert.equal(f.hair.clump.geometry.userData.guides > 0, hangs, `${hair}: cards from guides ${hangs}`);
    assert.ok(S.cap || hair === 'beard', `${hair}: the scalp's cap`);
    assert.ok(!f.hair.cards?.visible, 'the fine strand cards not drawn at medium');
    if (hangs) {
      const g = f.hair.clump.geometry;
      assert.ok(finite(g));
      // long hair hangs below his head (to the shoulders and past), not above it
      const P = g.attributes.position.array;
      let lo = 9, hi = -9;
      for (let i = 1; i < P.length; i += 3) (lo = Math.min(lo, P[i])), (hi = Math.max(hi, P[i]));
      assert.ok(lo < 1.45 && hi < 1.9, `${hair}: ${lo.toFixed(2)}..${hi.toFixed(2)}`);
    }
    // (WP-HAIR3: the card meshes on his bones and the long hair's chains after them: his bones and inverses first)
    for (const m of f.hair.meshes) assert.ok(m.isSkinnedMesh && (m.skeleton === f.skel || (m.skeleton.bones.length > f.skel.bones.length && f.skel.bones.every((b, i) => m.skeleton.bones[i] === b && m.skeleton.boneInverses[i] === f.skel.boneInverses[i]))));
  }
  // (FEAT-468, WP-AGEBIND: his seeded person's age reshapes his body in setLooks (operator/rig.js bodyAt), so his inverses are
  // his aged body's: the same as a bare figure given that body has, the hair having changed none of them)
  const inv = new OperatorFigure(A).setBody(f.body).skel.boneInverses;
  assert.ok(f.skel.boneInverses.every((m, i) => m.equals(inv[i])), 'his body’s inverses kept');
  // a beard: more of the face grown than stubble
  f.setLooks({ hair: 'none', beard: 'stubble' });
  const stub = f.hair.shells[0].geometry.userData.verts;
  f.setLooks({ hair: 'none', beard: 'full' });
  const full = f.hair.shells[0].geometry.userData.verts;
  assert.ok(full >= stub, 'a full beard at least where stubble is');
  assert.ok(browMask(0.033, 0.046, 0.09) > 0.5 && browMask(0, 0, 0.1) === 0, 'the brows');
  // none: taken off
  f.setLooks(null);
  assert.equal(f.hair, null);
});

test('the level of detail: strands and all cards close on ultra, shells at medium (its draws bounded), painted far off', () => {
  const f = new OperatorFigure(A);
  f.setLooks({ hair: 'long', beard: 'full' });
  let back = tier('ultra');
  f.hair.force = 1;
  f.update(1 / 30);
  let S = f.hair.stats();
  assert.equal(S.mode, 'strands');
  assert.equal(S.shells, 12);
  // (FEAT-342: every card a guide from the guides, and a share of the fine strand cards over them as flyaways)
  const kg = f.hair.clump.geometry, fine = f.hair.cards.geometry.userData.cards;
  assert.equal(S.level, 4);
  assert.equal(S.clump, kg.userData.cards + kg.userData.fly.reduce((x, y) => x + y, 0), 'all the cards from the guides and the flyaways');
  assert.ok(S.cards > S.clump && S.cards < S.clump + fine * 0.5, 'and a share of the fine ones');
  back();
  // medium: few shells, a card a guide; the hair two draws at most
  back = tier('medium');
  for (const d of [0.5, 2, 5]) {
    f.hair.force = d;
    f.update(1 / 30);
    S = f.hair.stats();
    assert.notEqual(S.mode, 'strands');
    assert.ok(S.shells <= 4, 'few shells');
    assert.ok(S.level === (S.mode === 'shells' ? 2 : 0), `level ${S.level} at ${d} m`);
    if (S.level) assert.equal(S.clump, f.hair.clump.geometry.userData.guides, 'a card a guide');
    assert.ok(S.draws <= 2, `${S.draws} draws`);
  }
  // the instanced shells: one draw however many shells
  assert.equal(f.hair.shells[0].geometry.instanceCount, 3);
  // far off: painted (no shells), long hair's silhouette only
  f.hair.force = 40;
  f.update(1 / 30);
  S = f.hair.stats();
  assert.equal(S.mode, 'painted');
  assert.equal(f.hair.shells[0].visible, false);
  assert.ok(S.cards > 0 && S.cards < f.hair.cards.geometry.userData.cards * 0.15);
  back();
  // (WP-HAIR2) low: no shells or strands, but near him the opaque cards (level 1, solid), painted past lowNear
  back = tier('low');
  f.hair.force = 0.8;
  f.update(1 / 30);
  S = f.hair.stats();
  assert.equal(S.mode, 'painted');
  assert.equal(S.level, 1, 'low near: its opaque cards');
  assert.equal(f.hair.clumpMat.userData.hair.uHcSolid.value.x, 1, 'cut hard, no dither');
  assert.equal(S.clump, f.hair.clump.geometry.userData.guides, 'a card a guide');
  assert.ok(!f.hair.cards?.visible, 'not the see-through fine cards');
  f.hair.force = 40;
  f.update(1 / 30);
  assert.equal(f.hair.stats().level, 0, 'painted far off');
  back();
  // the camera's distance (operator/rig.js: before his body is drawn): seen, then used
  f.hair.force = null;
  const cam = new THREE.PerspectiveCamera();
  cam.position.set(0, 1.6, 50);
  cam.updateMatrixWorld(true);
  f.group.updateMatrixWorld(true);
  f.lod[0][0].onBeforeRender(null, null, cam);
  f.update(1 / 30);
  assert.equal(f.hair.stats().mode, 'painted');
});

test('a combed and cut groom drawn: shorter where cut, laid along the comb where combed; symmetry by the head’s own frame', () => {
  const f = new OperatorFigure(A);
  f.setLooks({ hair: 'short' });
  const g0 = f.hair.shells[0].geometry, P0 = g0.attributes.position.array, A0 = g0.attributes.aHairA.array, D0 = g0.attributes.aHairDir.array;
  // the top of his head (the highest scalp vertex)
  let top = 0;
  for (let j = 0; j < g0.userData.verts; j++) if (P0[j * 3 + 1] > P0[top * 3 + 1]) top = j;
  const p = [P0[top * 3], P0[top * 3 + 1], P0[top * 3 + 2]];
  const D = new GroomDoc(HUMAN_CELL);
  D.begin();
  D.dab({ kind: 'cut', radius: 0.035, strength: 1, mirror: true }, { p, n: [0, 1, 0] }, mirrorGroomHit);
  D.dab({ kind: 'cut', radius: 0.035, strength: 1 }, { p, n: [0, 1, 0] });
  // a comb stroke towards his back (-z)
  for (let k = 0; k < 5; k++) D.dab({ kind: 'comb', radius: 0.05, strength: 1 }, { p: [p[0], p[1], p[2] + 0.02 - k * 0.01], n: [0, 1, 0], d: [0, 0, -1] });
  D.end();
  f.setLooks({ hair: 'short', groom: { cells: D.encode(), h: HUMAN_CELL } });
  const g1 = f.hair.shells[0].geometry, P1 = g1.attributes.position.array, A1 = g1.attributes.aHairA.array, D1 = g1.attributes.aHairDir.array;
  let near = -1;
  for (let j = 0; j < g1.userData.verts; j++) if (Math.hypot(P1[j * 3] - p[0], P1[j * 3 + 1] - p[1], P1[j * 3 + 2] - p[2]) < 0.004) near = j;
  assert.ok(near >= 0);
  assert.ok(A1[near * 4] < A0[top * 4] * 0.5, `cut: ${A1[near * 4]} < ${A0[top * 4]}`);
  assert.ok(D1[near * 4 + 2] < D0[top * 4 + 2] - 0.2 && D1[near * 4 + 2] < -0.3, `combed back: ${D0[top * 4 + 2]} → ${D1[near * 4 + 2]}`);
  // mirrored by his head's frame: back onto itself twice
  const h = { p: [0.05, 1.68, 0.03], n: [1, 0, 0] };
  const m2 = mirrorGroomHit(mirrorGroomHit(h));
  assert.ok(Math.hypot(...m2.p.map((x, i) => x - h.p[i])) < 1e-9);
  assert.ok(Math.abs(mirrorGroomHit(h).p[0] + h.p[0]) > 0.001, 'not across the figure’s x (his head is turned)');
});

test('the hair moves with the wind and his motion (a spring), and takes the wet and snow of his head’s mask', async () => {
  const { skinMasks } = await import('../src/operator/sculptLayers.js');
  const f = new OperatorFigure(A);
  f.setLooks({ hair: 'long' });
  // (FEAT-342: at medium the cards from the guides, their own material)
  const U = (f.hair.clumpMat ?? f.hair.cardMat).userData.hair;
  f.update(1 / 30);
  assert.ok(U.uFlow.value.length() < 1e-6, 'still air: still');
  setFurWind(12, 0, 0);
  for (let i = 0; i < 30; i++) f.update(1 / 30);
  assert.ok(U.uFlow.value.length() > 0.3, 'blown');
  setFurWind(0, 0, 0);
  for (let i = 0; i < 120; i++) f.update(1 / 30);
  assert.ok(U.uFlow.value.length() < 0.05, 'settled');
  // running: streams back
  const S = new FurSpring();
  for (let i = 0; i < 30; i++) S.update(new THREE.Vector3(0, 0, i * 0.2), 1 / 30);
  assert.ok(S.o.z < -0.2, 'behind him as he runs');
  assert.equal(FUR_WIND.value.x, 0);
  // the weather: his head's region of the masks (phase 5 sets them)
  skinMasks(f).set('head', 'wet', 0.8).set('head', 'snow', 0.4);
  f.update(1 / 30);
  assert.ok(Math.abs(U.uFurWx.value.x - 0.8) < 1e-6 && Math.abs(U.uFurWx.value.y - 0.4) < 1e-6);
  assert.ok(Math.abs(f.hair.shellMat.userData.hair.uFurWx.value.x - 0.8) < 1e-6);
});

test('a dog’s coat from its groom: the breed’s by default, its parts groomed; one fur draw still; an animal’s markings', async () => {
  const { DogRenderer } = await import('../src/render/dogs.js');
  const { AnimalRenderer } = await import('../src/render/animals.js');
  const { creatureWeather, pickCreature, applyCreatureGroom } = await import('../src/render/furGroom.js');
  const root = new THREE.Scene();
  const R = new DogRenderer(root);
  const dogs = [
    { p: [0, 0, 0], breed: 'shepherd', size: 1 },
    { p: [2, 0, 0], breed: 'shepherd', size: 1, groom: normalizeGroom({ regions: { trunk: { len: 0.09, root: '#ffffff' } } }, 'dog') },
  ];
  R.update({ dogs }, 0, 0.016);
  const [Fa, Fb] = dogs.map((d) => R.figs.get(d));
  const fur = (F) => F.shells[0];
  const Ga = fur(Fa).geometry, Gb = fur(Fb).geometry;
  // the breed's own: every vertex as built (length × 1, all its strands, no paint)
  const Aa = Ga.attributes.aGroom.array;
  for (let v = 0; v < Aa.length / 4; v++) assert.ok(Aa[v * 4] === 1 && Aa[v * 4 + 1] === 1, 'as built');
  assert.ok(Ga.attributes.aGCol.array.every((x) => x === 0));
  // groomed: its trunk twice as long (0.09 over the shepherd's 0.045) and painted white, the rest as built
  const Rb = Gb.userData.groomRest, Ab = Gb.attributes.aGroom.array, Cb = Gb.attributes.aGCol.array;
  for (let v = 0; v < Rb.part.length; v++) {
    if (Rb.part[v] === 0) assert.ok(Math.abs(Ab[v * 4] - 2) < 1e-6 && Cb[v * 4 + 3] === 255);
    else assert.equal(Ab[v * 4], 1);
  }
  // still one draw for all its fur (the merged creature)
  let furDraws = 0;
  Fb.root.traverseVisible((o) => o.isMesh && o.material?.userData?.furU && furDraws++);
  assert.equal(furDraws, 1);
  // its rest frame: picked from its side, brushed, groomed there
  root.updateMatrixWorld(true);
  const hit = pickCreature(Fa, [-2, 0.5, 0.1], [1, 0, 0]);
  assert.ok(hit && hit.part === 0 && hit.n[0] < -0.5, 'its flank');
  const D = new GroomDoc(0.012);
  D.begin();
  D.dab({ kind: 'thin', radius: 0.08, strength: 1 }, hit);
  D.end();
  const { BREEDS } = await import('../src/files/creatures.js');
  applyCreatureGroom(Fa, 'dog', { breed: 'shepherd', size: 1 }, null, { BREEDS }, D);
  assert.ok(Array.from({ length: Aa.length / 4 }, (_, v) => Aa[v * 4 + 1]).some((x) => x < 0.9), 'thinned where brushed');
  // the weather on it (phase 5's), the wind through it
  creatureWeather(Fa, 0.7, 0.2);
  assert.ok(Math.abs(fur(Fa).material.userData.furU.uFurWx.value.x - 0.7) < 1e-6);
  dogs[0].wx = { wet: 0.3, snow: 0 };
  R.update({ dogs }, 0.1, 0.016);
  assert.ok(Math.abs(fur(Fa).material.userData.furU.uFurWx.value.x - 0.3) < 1e-6);
  // an animal: its markings by its groom's region pattern
  const AR = new AnimalRenderer(root);
  const animals = [{ p: [5, 0, 0], species: 'cat', coat: 'ginger', size: 1, groom: normalizeGroom({ regions: { trunk: { pattern: 'stripes', patCol: '#202020' } } }, 'animal') }];
  AR.update({ animals }, 0, 0.016, new THREE.Vector3(5, 1, 2));
  const Fc = AR.figs.get(animals[0]);
  assert.equal(fur(Fc).material.userData.furU.uMarkKind.value, 1, 'stripes');
  const Rc = fur(Fc).geometry.userData.groomRest, Cc = fur(Fc).geometry.attributes.aComb.array;
  assert.ok(Array.from({ length: Rc.part.length }, (_, v) => v).some((v) => Rc.part[v] === 0 && Cc[v * 4 + 3] === 127), 'its trunk marked');
});

test('the Rig’s sculpt mode: “Preparing the body…” with the figure hidden until the bare body is in; the Groom tab’s brushes saved into his looks', async () => {
  const { openSculpt } = await import('../src/rig/sculptPanel.js');
  const fig = new OperatorFigure(A);
  fig.setLooks({ hair: 'short', beard: 'stubble' });
  fig.play('idle', { fade: 0 });
  for (let i = 0; i < 3; i++) fig.update(1 / 30);
  const scene = new THREE.Scene();
  scene.add(fig.group);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 100);
  camera.position.set(0, 1.6, 2);
  const controls = { target: new THREE.Vector3(0, 1.6, 0), enabled: true, update() {} };
  const stage = doc.createElement('div');
  const canvas = doc.createElement('canvas');
  stage.append(canvas);
  doc.body.append(stage);
  const man = { name: 'Groomed', fig, body: normalizeBody(null), looks: { hair: 'short', beard: 'stubble' } };
  const looks = [];
  const ui = openSculpt({ renderer: { domElement: canvas }, camera, controls, scene, man, setBody: () => {}, setLooks: (L) => (looks.push(L), fig.setLooks(L)), anatomy: () => {}, anatomyMode: () => 'off' });
  // the waiting state: the figure hidden, the spinner shown
  assert.equal(ui.waiting, true);
  assert.equal(fig.group.visible, false, 'not his clothed body as skin without legs');
  assert.ok(stage.querySelector('[data-id="sculptPrep"]'), 'Preparing the body…');
  assert.ok(doc.body.querySelector('[data-id="sculptPrepPanel"]'));
  await ui.ready;
  assert.equal(ui.waiting, false);
  assert.equal(fig.group.visible, true);
  assert.equal(stage.querySelector('[data-id="sculptPrep"]'), null);
  // his hair shown in the sculpt mode (not hidden with his kit)
  assert.ok(fig.hair?.meshes.every((m) => m.layers.mask !== 0));
  // the Groom tab
  doc.body.querySelector('[data-id="tab-groom"]').click();
  assert.equal(ui.state.tab, 'groom');
  const body = doc.body.querySelector('.ov-body');
  for (const k of ['comb', 'grow', 'cut', 'fill', 'thin', 'clump', 'curl', 'paint', 'pattern', 'reset', 'mask', 'unmask']) assert.ok(body.querySelector(`[data-id="groom-${k}"]`), k);
  // a stroke on his scalp (the brush picks his skin under the hair: the bind pose)
  fig.group.updateMatrixWorld(true);
  const head = fig.bones.head.getWorldPosition(new THREE.Vector3());
  const R = new THREE.Ray(new THREE.Vector3(head.x, head.y + 0.5, head.z), new THREE.Vector3(0, -1, 0));
  assert.ok(ui.groom.down(R), 'on his head');
  ui.groom.move(new THREE.Ray(new THREE.Vector3(head.x, head.y + 0.5, head.z + 0.03), new THREE.Vector3(0, -1, 0)));
  assert.ok(ui.groom.up());
  assert.ok(ui.groom.doc.size > 0);
  const L = looks.at(-1);
  assert.ok(L.groom?.cells?.length > 4, 'saved into his looks');
  assert.equal(man.looks.groom.cells, L.groom.cells);
  // a region's field, the base style
  ui.groom.setRegion('scalp', 'len', 0.05);
  // (WP-BARBER: one history, a step at a time) undo: the region's length taken back, the stroke kept; again: the stroke
  ui.groom.undo();
  assert.equal(ui.groom.regions.scalp?.len, undefined, 'the last step (the length) undone');
  assert.ok(ui.groom.doc.size > 0, 'the stroke before it kept');
  ui.groom.undo();
  assert.equal(ui.groom.doc.size, 0);
  // redo both: the stroke, then the length
  ui.groom.redo();
  assert.ok(ui.groom.doc.size > 0);
  ui.groom.redo();
  assert.equal(ui.groom.regions.scalp?.len, 0.05);
  ui.close();
  assert.ok(looks.at(-1).groom?.regions?.scalp?.len === 0.05, 'kept on close');
});

test('a dog’s groom on a stand-in on the stage: its coat brushed, saved with the agent', async () => {
  const { openCreatureGroom } = await import('../src/rig/groomPanel.js');
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 100);
  const controls = { target: new THREE.Vector3(0, 0, 0), enabled: true, update() {} };
  const canvas = doc.createElement('canvas');
  const A = { name: 'Rex', kind: 'dog', dog: { breed: 'husky', size: 1, groom: null } };
  const saved = [];
  const G = await openCreatureGroom({ renderer: { domElement: canvas }, camera, controls, scene, A, setGroom: (g, b) => saved.push([g, b]) });
  const F = G.figure();
  assert.ok(F.root.parent === scene && F.shells.length === 1);
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(F.root), c = box.getCenter(new THREE.Vector3());
  // a cut along its back, from above
  assert.ok(G.down(new THREE.Ray(new THREE.Vector3(c.x, c.y + 1, c.z), new THREE.Vector3(0, -1, 0))));
  G.move(new THREE.Ray(new THREE.Vector3(c.x, c.y + 1, c.z + 0.05), new THREE.Vector3(0, -1, 0)));
  G.state.brush.kind = 'cut';
  G.stroke({ kind: 'cut', radius: 0.08, strength: 1 }, [{ p: [0, 0.6, 0], n: [0, 1, 0] }]);
  assert.ok(saved.length && saved.at(-1)[0]?.cells, 'saved with the agent');
  const Ag = F.shells[0].geometry.attributes.aGroom.array;
  assert.ok(Array.from({ length: Ag.length / 4 }, (_, v) => Ag[v * 4]).some((x) => x < 0.8), 'its back cut');
  G.close();
  assert.equal(F.root.parent, null, 'the stand-in gone');
});
