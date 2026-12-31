// FEAT-270, FEAT-303 (WP-DESIGNTHUMBS): the picture page (tools/objectThumbs.html, src/editor/objectThumb.js drawObject)
// loaded model files only, so the objects made by their design with no model file (the head presets and the ICT head,
// teeth, tongues, the outfits, the figure, the water wheel, the frigate's cabin light) had no picture. Now each is built
// from its entry as human.html builds it (src/editor/designedThumb.js designedPlan, designedScene): a head preset as a
// head, teeth and a tongue in the open mouth, an outfit on the bare figure, the wheel from its parameters, framed so the
// whole thing shows. The figures are built in a browser (the bake: node scripts/objectThumbs.mjs --only <ids>); here
// what is built and how it is framed.
// WP-DESIGNTHUMBS2 (the lead's bake of the 50): the figure under a head, teeth or a tongue wore the soldier's painted
// camouflage and held a boxer's guard (a fist before the face); an outfit's legs were camouflage (pictured before his
// garments were in); the teeth were framed with the mouth at the bottom edge, the eyes shut; the cabin light's panes were
// flat grey. Now: the plain dress and the arms down, an outfit's own garments alone, the face held neutral with the eyes open,
// the mouth framed on its own landmarks, head and shoulders from the front, the panes lit.
// WP-DESIGNTHUMBS3 (the lead's bake after it): the heads' shoulders still camouflage, the knight's legs camouflage and none
// of his garments (pictured when the settle's time ran out, his bare body not in). Now his cloth is drawn at the near rung on
// his bare body with his painted clothes off (dressForPicture), or no picture; an outfit with no garments wears the plain dress.
// WP-DESIGNTHUMBS4 (the lead's bakes: the first batch of a run, 24 figures, all "not dressed in 60 s"): the clock ran from
// before his loads, a fresh page's took it all; now his loads on a clock of their own, his dressing from his build
// (settleVerdict), a failure saying what was pending (waitState). The dog tongue's dark marks: the tongue box's faded edge drawn
// as the mouth's inside but moved out over the lip with a long tongue (face.json ictTongue.shade).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { designedPlan, designedBuildable, frameRules, regionBox, grownBox, mouthAt, cabinLightPanes, DESIGNED, outfitGarments, pointsBox, unionBox, headShouldersBox, mouthBox, litGlass, dressForPicture, pictureCloth, settleVerdict, waitState } from '../src/editor/designedThumb.js';
import { dressFor, outfitDress } from '../src/people/kit/outfits.js';
import { thumbFrame, THUMB_RULES, composedParts, composedBounds, designedShapes } from '../src/editor/objectThumb.js';

const LIB = new URL('../public/library/objects/', import.meta.url);
const I = JSON.parse(fs.readFileSync(new URL('index.json', LIB), 'utf8'));
const entryOf = (id) => JSON.parse(fs.readFileSync(new URL(`${id.split('/').map(encodeURIComponent).join('/')}/entry.json`, LIB), 'utf8'));
const hasModel = (E) => (E.files ?? []).some((f) => /\.(glb|gltf|obj|fbx|ply|stl)$/i.test(f.name));
const designed = I.items.map((it) => entryOf(it.id)).filter((E) => E.design?.from && !hasModel(E));

test('every object made by its design with no model file is built by the picture page', () => {
  assert.ok(designed.length >= 50, `${designed.length}`);
  const not = designed.filter((E) => !designedBuildable(E)).map((E) => `${E.id} (${E.design.from})`);
  assert.deepEqual(not, [], 'not built by the picture page');
  // (the ids to bake: those with a plan of their own, WP-DESIGNTHUMBS)
  const ids = designed.filter((E) => designedPlan(E)).map((E) => E.id);
  console.log(`(bake, ${ids.length}: node scripts/objectThumbs.mjs --url http://localhost:5174 --only ${ids.join(',')})`);
});

test('a head preset is the figure with that head, his sex\'s body and hair, his head framed; the ICT head the plain one', () => {
  const heads = designed.filter((E) => E.design.from === 'headPreset');
  assert.ok(heads.length >= 6);
  for (const E of heads) {
    const P = designedPlan(E);
    assert.equal(P.kind, 'figure');
    assert.equal(P.frame, 'head');
    assert.equal(P.preset, E.id);
    assert.equal(P.looks.face.head, E.id);
    assert.equal(P.body, E.headPreset.woman ? 'female' : 'male', E.id);
    assert.equal(P.looks.sex, E.headPreset.woman ? 'woman' : 'man', E.id);
    assert.equal(P.looks.person, false, `${E.id}: no person drawn over him (his head the preset's)`);
  }
  const ict = designedPlan(entryOf('anatomy/heads/ict-face'));
  assert.equal(ict.kind, 'figure');
  assert.equal(ict.frame, 'head');
  assert.equal(ict.looks.face, undefined);
});

test('a teeth set is in his open mouth, a tongue set out of it, the mouth framed from the front', () => {
  for (const E of designed.filter((E) => E.design.from === 'teethSet')) {
    const P = designedPlan(E);
    assert.equal(P.frame, 'mouth');
    assert.equal(P.looks.face.teeth, E.id);
    assert.ok(P.pose.jaw >= 0.5, `${E.id}: the mouth open (${P.pose.jaw})`);
  }
  for (const E of designed.filter((E) => E.design.from === 'tongueSet')) {
    const P = designedPlan(E);
    assert.equal(P.frame, 'tongue');
    assert.equal(P.looks.face.tongue, E.id);
    assert.ok(P.pose.jaw >= 0.5 && P.pose.tOut >= 0.5, `${E.id}: the tongue out`);
  }
  // (the mouth's box in front of the head joint, small; the camera close, in front of him, nearly level)
  const R = frameRules('mouth');
  assert.ok(R.minElevationDeg < THUMB_RULES.minElevationDeg);
  const head = [0, 1.6, 0];
  const at = mouthAt(head, [0, 0, 0, 1], DESIGNED.frames.mouth.at);
  assert.ok(at[2] > head[2] + 0.05 && Math.abs(at[1] - head[1]) < 0.05, `the mouth before the head joint: ${at}`);
  // (turned with his head: a head turned half round has its mouth behind)
  const back = mouthAt(head, [0, 1, 0, 0], DESIGNED.frames.mouth.at);
  assert.ok(back[2] < head[2] - 0.05);
  const f = thumbFrame(regionBox(at, DESIGNED.frames.mouth.half), THUMB_RULES.width / THUMB_RULES.height, R);
  assert.ok(f.distance < 0.6, `close (${f.distance.toFixed(2)} m)`);
  assert.ok(f.position[2] > at[2] + 0.1, 'from his front');
  assert.ok(f.position[1] - at[1] < f.distance * 0.2, 'nearly level');
});

test('an outfit is worn on the bare figure, the figure is the bare body, both whole', () => {
  const outfits = designed.filter((E) => E.design.from === 'outfit');
  assert.ok(outfits.length >= 20);
  for (const E of outfits) {
    const P = designedPlan(E);
    assert.equal(P.frame, 'whole');
    assert.equal(P.outfit, E.id);
    assert.equal(P.seed, DESIGNED.seed);
  }
  const H = designedPlan(entryOf('creatures/humans/human'));
  assert.equal(H.frame, 'whole');
  assert.deepEqual(H.outfit, { id: 'bare' });
  // (the whole figure's box grown all round; framed from his front's side)
  const b = grownBox({ min: [-0.3, 0, -0.15], max: [0.3, 1.78, 0.15] }, DESIGNED.frames.whole.pad);
  assert.ok(b.min[1] < 0 && b.max[1] > 1.78);
  const f = thumbFrame(b, THUMB_RULES.width / THUMB_RULES.height, frameRules('whole'));
  assert.ok(f.position[2] > 1, 'in front of him');
});

test('the water wheel from its parameters, the cabin light\'s panes', () => {
  const E = entryOf('props/water/water-wheel');
  const P = designedPlan(E);
  assert.equal(P.kind, 'wheel');
  const R = E.params.radius.value;
  assert.equal(P.shapes.filter((s) => s.part === 'paddle').length, DESIGNED.wheel.paddles);
  assert.ok(P.shapes.some((s) => s.part === 'axle') && P.shapes.some((s) => s.part === 'rim'));
  assert.ok(Math.abs(P.centre[1] - R - DESIGNED.wheel.lift) < 1e-9, 'standing on the ground');
  for (const s of P.shapes) assert.ok(E.wheel.looks[s.look], `${s.part}: its look ${s.look}`);
  const C = designedPlan(entryOf('ships/parts/frigate-cabin-light'));
  assert.equal(C.kind, 'cabinLight');
  assert.equal(C.panes.filter((p) => p.look === 'shipCabinGlass').length, DESIGNED.cabinLight.panes);
  assert.equal(cabinLightPanes().length, DESIGNED.cabinLight.panes * 2);
  assert.ok(C.panes.every((p) => p.pos[1] > 0), 'over the ground');
});

test('a layout with parameters that lays library objects (the drone camp) is built at its defaults from them, as the world lays it (WP-PARKS3)', () => {
  const E = entryOf('props/military/drone-camp');
  assert.equal(E.main, null);
  assert.equal(designedShapes(E).length, 0, 'no shapes of its own');
  assert.equal(designedPlan(E), null, 'no plan: composed from its parts (objectThumb.js drawObject composedModel)');
  assert.ok(designedBuildable(E), 'buildable');
  const P = composedParts(E);
  const ids = new Set(P.map((q) => q.object));
  for (const id of ['props/military/hesco-bastion', 'props/military/tent-command', 'props/military/tent-crew', 'props/military/launch-pad']) assert.ok(ids.has(id), `its ${id}`);
  for (const id of ids) assert.ok(I.items.some((it) => it.id === id), `${id}: in the library`);
  // (the ring at its default radius: its bastions round it, the gate's gap left; its kit on by default)
  const bastions = P.filter((q) => q.object === 'props/military/hesco-bastion');
  const r = E.params.radius.value;
  assert.ok(bastions.length > 30, `${bastions.length} bastions`);
  for (const q of bastions) assert.ok(Math.abs(Math.hypot(q.matrix[12], q.matrix[14]) - r) < 0.05, 'on the ring');
  // its bounds with its pieces laid in: about the ring's size
  const boxOf = (id) => {
    const S = entryOf(id).shape;
    return S?.min ? { min: S.min, max: S.max } : null;
  };
  const B = composedBounds(E, boxOf);
  assert.ok(B && B.max[0] - B.min[0] > 2 * r && B.max[0] - B.min[0] < 2 * r + 4, 'framed round the ring');
});

test('an object with a model file or no design has no plan', () => {
  assert.equal(designedPlan({ id: 'x', files: [{ name: 'a.glb' }] }), null);
  assert.equal(designedPlan({ id: 'x', design: { from: 'example' } }), null);
  assert.equal(designedBuildable({ id: 'x' }), false);
});

test('under a head, teeth, a tongue and as the figure: the plain dress (no outfit, no soldier\'s), the arms down, the eyes open', () => {
  const plainT = DESIGNED.plain.g.map((g) => g.t);
  assert.ok(plainT.length >= 1 && plainT.includes('tshirt'), 'a plain top');
  const these = designed.filter((E) => ['headPreset', 'ictHead', 'teethSet', 'tongueSet', 'figure'].includes(E.design.from));
  assert.ok(these.length >= 24, `${these.length}`);
  for (const E of these) {
    const P = designedPlan(E);
    assert.deepEqual(P.outfit, { id: 'bare' }, `${E.id}: no outfit`);
    assert.equal(P.garments, null, `${E.id}: no outfit garments`);
    assert.deepEqual(P.looks.cloth.g.map((g) => g.t), plainT, `${E.id}: the plain dress only`);
    assert.equal(P.arms, 'rest', `${E.id}: arms down`);
    assert.equal(P.pose.lid, 0, `${E.id}: eyes open`);
    assert.equal(P.pose.gx, 0);
    assert.equal(P.pose.gy, 0);
  }
  // (a head preset's face at rest: the mouth shut, the brows and corners still)
  const H = designedPlan(entryOf('anatomy/heads/female'));
  for (const k of ['jaw', 'browIn', 'browOut', 'corner', 'lipUp', 'squint']) assert.equal(H.pose[k], 0, k);
  // (teeth: the jaw open and the upper lip raised off them; a tongue out)
  const T = designedPlan(entryOf('anatomy/teeth/vampire'));
  assert.ok(T.pose.jaw >= 0.4 && T.pose.lipUp > 0.3, 'the lips parted off the teeth');
  const U = designedPlan(entryOf('anatomy/tongues/dog'));
  assert.ok(U.pose.tOut >= 0.8);
  // (the plan's own copy: one plan changed leaves the rules)
  T.looks.cloth.g[0].col = '#ff0000';
  assert.notEqual(DESIGNED.plain.g[0].col, '#ff0000');
});

test('an outfit carries only its own garments: no plain dress, no soldier\'s pieces; one with none the plain dress', () => {
  const outfits = designed.filter((E) => E.design.from === 'outfit');
  const plainT = DESIGNED.plain.g.map((g) => g.t);
  let none = 0;
  for (const E of outfits) {
    const P = designedPlan(E);
    assert.equal(P.arms, 'rest');
    const want = (outfitDress(dressFor(E.id, DESIGNED.seed)).cloth?.g ?? []).map((g) => g.t);
    assert.deepEqual(P.garments, want, E.id);
    assert.deepEqual(outfitGarments(E), want);
    // (garments of its own: his looks' clothes none, they would win over the outfit's; none (the civilian's are chosen
    // elsewhere): the plain dress, else his old painted clothes, the camouflage, were all he wore)
    if (want.length) assert.equal(P.looks.cloth, undefined, `${E.id}: his looks' clothes would win over the outfit's`);
    else (none++, assert.deepEqual(P.looks.cloth?.g?.map((g) => g.t), plainT, `${E.id}: no garments of its own, the plain dress`));
  }
  assert.ok(none >= 1 && designedPlan(entryOf('kit/outfits/civilian')).looks.cloth, 'the civilian in the plain dress');
  const K = designedPlan(entryOf('kit/outfits/knight'));
  assert.ok(K.garments.includes('trousers') && K.garments.includes('tabard'), K.garments.join());
  assert.deepEqual(outfitGarments({ id: 'kit/outfits/no-such' }), []);
});

test('the mouth framed centred and close on its own landmarks; head and shoulders centred', () => {
  const F = DESIGNED.frames.mouth;
  const head = [0.02, 1.62, 0.01];
  // (the lips as posed: top, bottom (the jaw open), the corners)
  const pts = [[0.02, 1.555, 0.105], [0.02, 1.515, 0.1], [0.045, 1.535, 0.085], [-0.005, 1.535, 0.085]];
  const b = mouthBox(pts, head, F);
  const mid = [0.02, 1.535, 0.095];
  const c = b.min.map((v, k) => (v + b.max[k]) / 2);
  c.forEach((v, k) => assert.ok(Math.abs(v - mid[k] - (F.shift?.[k] ?? 0)) < 1e-9, `centred on the mouth (${k})`));
  for (const p of pts) p.forEach((v, k) => assert.ok(v >= b.min[k] && v <= b.max[k], 'every landmark in the frame'));
  // (close: the camera's target the mouth's centre, under 0.5 m off, from his front, nearly level)
  const R = frameRules('mouth');
  const f = thumbFrame(b, THUMB_RULES.width / THUMB_RULES.height, R);
  f.target.forEach((v, k) => assert.ok(Math.abs(v - c[k]) < 1e-6, 'the camera on the mouth'));
  assert.ok(f.distance < 0.5, `close (${f.distance.toFixed(2)} m)`);
  assert.ok(f.position[2] > c[2] + 0.1, 'from his front');
  // (a mouth wider than the least half: its own extent and pad)
  const wide = mouthBox([[-0.06, 1.53, 0.09], [0.1, 1.53, 0.09]], head, F);
  assert.ok(wide.max[0] - wide.min[0] >= 0.16 + 2 * F.pad - 1e-9);
  // (not posed yet, or none: null, the head joint's offset then)
  assert.equal(mouthBox(null, head, F), null);
  assert.equal(mouthBox([[0, 0, 0]], head, F), null, 'far from the head joint');
  // (the tongue's frame: lower and further out than the teeth's)
  const T = mouthBox(pts, head, DESIGNED.frames.tongue);
  assert.ok(T.min[1] < b.min[1] && T.max[2] > b.max[2]);
  // (the framing's own numbers not passed on as the camera's)
  for (const k of ['landmarks', 'shift', 'near', 'half', 'at', 'pad']) assert.equal(R[k], undefined, k);
  // (head and shoulders: his head's region with his shoulders, centred on him, from the front)
  const hb = { min: [-0.1, 1.42, -0.12], max: [0.1, 1.82, 0.12] };
  const hs = headShouldersBox(hb, [[-0.18, 1.45, 0], [0.18, 1.45, 0]], DESIGNED.frames.head.pad);
  assert.ok(Math.abs(hs.min[0] + hs.max[0]) < 1e-9, 'centred');
  assert.ok(hs.max[1] === hb.max[1] && hs.min[0] < -0.18, 'the crown and the shoulders in');
  const fh = thumbFrame(hs, THUMB_RULES.width / THUMB_RULES.height, frameRules('head'));
  assert.ok(Math.abs(fh.position[0] - fh.target[0]) < 0.15 * fh.distance, 'face to camera');
  assert.equal(pointsBox([]), null);
  assert.deepEqual(unionBox(null, hb), hb);
});

test('the cabin light\'s panes lit: their glow at the night\'s intensity, solid', () => {
  const C = designedPlan(entryOf('ships/parts/frigate-cabin-light'));
  const o = litGlass({ transparent: true, opacity: 0.42, color: [0.5, 0.58, 0.58], emissive: 0xffb668, emissiveIntensity: 0.15 }, C);
  assert.equal(o.emissiveIntensity, DESIGNED.cabinLight.lit);
  assert.ok(o.emissiveIntensity > 1);
  assert.equal(C.opaque, true);
  assert.equal(o.transparent, false);
  assert.equal(o.opacity, 1);
  assert.equal(o.color, 0xffb668);
});

test('a designed figure is pictured in his garments at the near rung on his bare body, his painted clothes off', async () => {
  const { installFakeDom } = await import('./fakeDom.js');
  const doc = installFakeDom();
  const mk = doc.createElement.bind(doc);
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  doc.createElement = (t) => Object.assign(mk(t), t === 'canvas' ? { getContext: () => ctx } : {});
  globalThis.requestAnimationFrame ??= (f) => setTimeout(f, 0);
  const { loadSailorAssets, loadAnatAssets, OperatorFigure } = await import('../src/operator/rig.js');
  const { stripKit } = await import('../src/render/bareFigure.js');
  const { outfitFor } = await import('../src/ui/humanLabUx.js');
  const { paintedOn, prefetchAnat } = await import('../src/operator/clothFigure.js');
  const A0 = await loadSailorAssets({ lod: 'low', sync: true });
  await loadAnatAssets({ lod: 'low', sync: true });
  const A = { ...A0, lo: A0 };
  // (his bare body awaited first, as figureScene awaits it)
  await prefetchAnat(loadAnatAssets, A0.lod ?? 'low');
  for (const id of ['anatomy/heads/female', 'anatomy/teeth/vampire', 'creatures/humans/human', 'kit/outfits/knight', 'kit/outfits/civilian']) {
    const plan = designedPlan(entryOf(id));
    const fig = new OperatorFigure(A, { zones: false, loadout: 'unarmed' });
    fig.autoDetail = false;
    stripKit(fig, A);
    fig.setOutfit(typeof plan.outfit === 'string' ? outfitFor(plan.outfit, plan.seed) : plan.outfit);
    fig.setLooks(plan.looks);
    // (as a small picture's distance or a fresh page's late bare body had him: his far meshes, then his old painted clothes)
    fig.setDetail(false);
    fig.cloth.bareOff();
    fig.cloth.mode = null;
    fig.cloth.update(0);
    const was = pictureCloth(fig);
    assert.equal(was.ok, false, `${id}: painted before (${JSON.stringify(was)})`);
    assert.equal(was.painted || was.mode === 'painted' || !was.bare, true);
    const R = dressForPicture(fig, DESIGNED, paintedOn);
    for (let k = 0; k < 3; k++) fig.update(DESIGNED.settle.dt);
    const now = pictureCloth(fig);
    assert.ok(R.ok && now.ok, `${id}: ${JSON.stringify(now)}`);
    assert.notEqual(fig.cloth.mode, 'painted', `${id}: not the painted mode`);
    assert.notEqual(fig.cloth.mode, 'far', `${id}: not the far mode`);
    assert.equal(fig.cloth.bare, true, `${id}: his bare body under his garments`);
    assert.equal(fig.mat.userData.garment.uGOn.value[0], 0, `${id}: his painted clothes off`);
    assert.equal(fig.detail, true);
    const want = plan.garments?.length ? plan.garments : DESIGNED.plain.g.map((g) => g.t);
    assert.deepEqual(fig.cloth.items.map((it) => it.g.t).sort(), [...want].sort(), `${id}: his garments`);
    assert.ok(fig.cloth.items.every((it) => it.mesh.visible), `${id}: every garment drawn`);
    fig.dispose();
  }
  // (no clothes at all: nothing to wear, nothing to wait for)
  assert.equal(pictureCloth({ cloth: null }).ok, true);
});

test('WP-DESIGNTHUMBS4: the settle\'s two clocks: his dressing timed from his build, not from his loads; a failure says what was pending', () => {
  const S = DESIGNED.settle;
  assert.ok(S.loadSec > 0 && S.maxSec > 0, 'a clock for his loads, one for his dressing');
  // (the page's own timeout over both: a figure cut off by it would go on in the page beside the next one)
  assert.ok(THUMB_RULES.bake.objectTimeoutSec > S.loadSec + S.maxSec + 5, `objectTimeoutSec ${THUMB_RULES.bake.objectTimeoutSec} over loadSec + maxSec`);
  // in from minFrames: settled, afterFrames more: ready
  let v = settleVerdict({ k: 0, ms: 0, inNow: true, settled: null }, S);
  assert.equal(v.settled, null, 'not before minFrames');
  v = settleVerdict({ k: S.minFrames, ms: 100, inNow: true, settled: null }, S);
  assert.equal(v.settled, S.minFrames);
  assert.equal(v.stop, S.afterFrames === 0 ? 'ready' : null);
  v = settleVerdict({ k: S.minFrames + S.afterFrames, ms: 200, inNow: true, settled: S.minFrames }, S);
  assert.equal(v.stop, 'ready');
  // (out again after it was in: still settled, as before)
  assert.equal(settleVerdict({ k: S.minFrames + S.afterFrames, ms: 200, inNow: false, settled: S.minFrames }, S).stop, 'ready');
  // the clock is his build's: a fresh page's long loads (the lead's bake: his loads took the 60 s) leave him his whole maxSec
  assert.equal(settleVerdict({ k: 1, ms: 1000, inNow: false, settled: null }, S).stop, null, 'one frame after his build: not given up');
  assert.equal(settleVerdict({ k: 50, ms: (S.maxSec - 1) * 1000, inNow: false, settled: null }, S).stop, null);
  assert.equal(settleVerdict({ k: 51, ms: S.maxSec * 1000 + 1, inNow: false, settled: null }, S).stop, 'timeout');
  // (the source: the settle timed from t1, his build, through settleVerdict; his loads on loadSec)
  const src = fs.readFileSync(new URL('../src/editor/designedThumb.js', import.meta.url), 'utf8');
  assert.match(src, /settleVerdict\(\{ k, ms: performance\.now\(\) - t1, inNow, settled \}/, 'the settle timed from his build');
  assert.match(src, /settle\.loadSec/, 'his loads on their own clock');
  assert.ok(!/performance\.now\(\) - t0 > D\.settle\.maxSec/.test(src), 'not the one clock from the start');
  // what a failure says: the phase, its times, his clothes, the drapes still asked for or made, his bare body, the workers
  const fig = { cloth: { cloth: { g: [] }, items: [], mode: null, waitDrape: true, bare: false }, mat: { userData: {} }, ictOn: true, ictMesh: { geometry: { userData: {} } } };
  const w = waitState(fig, { phase: 'dressing', loadMs: 61234.4, dressMs: 60001, drapesPending: () => 2, anatReady: () => true, hairPending: 0, workers: () => ({ size: 7, live: 7, busy: 7, queued: 3 }), sculptStatus: () => ({ pending: [{ part: 'anat@0.006' }] }) });
  assert.deepEqual({ ...w, cloth: w.cloth.ok }, { phase: 'dressing', loadMs: 61234, dressMs: 60001, cloth: false, waitDrape: true, drapes: 2, anat: true, head: true, hair: 0, workers: { size: 7, live: 7, busy: 7, queued: 3 }, sculpt: 1 });
  // (no figure yet: his loads' phase; a page function that throws: null, not a second failure)
  const n = waitState(null, { phase: 'bare body', anatReady: () => { throw new Error('x'); } });
  assert.equal(n.phase, 'bare body');
  assert.equal(n.anat, null);
  assert.equal(n.cloth.ok, true);
});

test('WP-DESIGNTHUMBS4: every tongue set out at the picture\'s pose: nothing drawn as the mouth\'s inside out over the lower lip (the dog\'s dark marks)', async () => {
  const [{ parseIctHead, setIctHead, IctHead, ictTongue, ictAttributes, ICT_TONGUE }, { SC }, { BI }, { packTongue, resolveTongueSet, TONGUE_SET_IDS }] = await Promise.all([
    import('../src/operator/ictHead.js'),
    import('../src/operator/sculpt.js'),
    import('../src/operator/rig.js'),
    import('../src/people/body/tongueSet.js'),
  ]);
  const DIR = new URL('anatomy/heads/ict-face/', LIB);
  const BIN = fs.readFileSync(new URL('head.bin', DIR));
  const D = setIctHead(parseIctHead(JSON.parse(fs.readFileSync(new URL('head.json', DIR), 'utf8')), BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.byteLength)));
  const F0 = SC.P.H;
  const toH = (p, i) => {
    const x = p[i * 3] - F0.o[0], y = p[i * 3 + 1] - F0.o[1], z = p[i * 3 + 2] - F0.o[2];
    return [x * F0.x[0] + y * F0.x[1] + z * F0.x[2], x * F0.y[0] + y * F0.y[1] + z * F0.y[2], x * F0.z[0] + y * F0.z[1] + z * F0.z[2]];
  };
  const t = ictTongue(D);
  const { uv } = ictAttributes(D, D.pos);
  const asTongue = (i) => uv[i * 2 + 1] > 2.5;
  // (what the tongue moves is drawn as the tongue down to the rules' shade: its faded edge too)
  assert.ok(ICT_TONGUE.shade > 0 && ICT_TONGUE.shade < 0.5, `shade ${ICT_TONGUE.shade}`);
  for (let j = 0; j < t.idx.length; j++) if (t.m[j] > ICT_TONGUE.shade) assert.ok(asTongue(t.idx[j]), 'a moved vertex drawn as the tongue');
  const H = new IctHead(D, { BI });
  const p = H.geometry.getAttribute('position').array;
  const M = DESIGNED.mouth.tongue;
  const pose = { A: [M.jaw, 0, 0, M.wide ?? 0], B: [0, 0, 0, M.lipUp ?? 0], G: [0, 0, 0, 0], T: [M.tUp ?? 0, M.tOut, 0, 0], R: [0, 0, 0, 0] };
  const rows = [];
  for (const id of TONGUE_SET_IDS) {
    const S = new Float32Array(8);
    packTongue(resolveTongueSet(id), S, 0);
    H.pose(pose, S);
    // (the lower lip's back edge by 2 mm across: a vertex past it is out of the mouth, over the lip)
    const NB = 30, zA = new Float32Array(NB).fill(9), bin = (x) => Math.floor((x + 0.03) / 0.002);
    for (const i of t.lip) {
      const h = toH(p, i), b = bin(h[0]);
      if (b >= 0 && b < NB) zA[b] = Math.min(zA[b], h[2]);
    }
    let out = 0, far = 0;
    for (const i of t.idx) {
      if (asTongue(i)) continue;
      const h = toH(p, i), b = bin(h[0]);
      if (b < 0 || b >= NB || zA[b] > 8 || h[2] <= zA[b]) continue;
      out++;
      far = Math.max(far, h[2] - zA[b]);
    }
    rows.push(`${id.split('/').pop()} ${out} (${(far * 1000).toFixed(1)} mm)`);
    // (at 0.5 the dog's: 49 of them up to 17 mm out, dark beside his pink tongue; the chameleon's 64 mm)
    assert.ok(far < 0.001, `${id}: drawn as the mouth's inside ${(far * 1000).toFixed(1)} mm out over the lip`);
  }
  console.log('# the mouth\'s inside out over the lip, by tongue set: ' + rows.join(' · '));
  H.dispose();
});
