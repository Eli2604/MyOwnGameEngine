// FEAT-270, FEAT-303 (WP-DESIGNTHUMBS): the picture page (tools/objectThumbs.html, src/editor/objectThumb.js drawObject)
// loaded model files only, so the objects made by their design with no model file (the head presets and the ICT head,
// teeth, tongues, the outfits, the figure, the water wheel, the frigate's cabin light) had no picture. Now each is built
// from its entry as human.html builds it (src/editor/designedThumb.js designedPlan, designedScene): a head preset as a
// head, teeth and a tongue in the open mouth, an outfit on the bare figure, the wheel from its parameters, framed so the
// whole thing shows. The figures are built in a browser (the bake: node scripts/objectThumbs.mjs --only <ids>); here
// what is built and how it is framed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { designedPlan, designedBuildable, frameRules, regionBox, grownBox, mouthAt, cabinLightPanes, DESIGNED } from '../src/editor/designedThumb.js';
import { thumbFrame, THUMB_RULES } from '../src/editor/objectThumb.js';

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
    assert.equal(P.frame, 'mouth');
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

test('an object with a model file or no design has no plan', () => {
  assert.equal(designedPlan({ id: 'x', files: [{ name: 'a.glb' }] }), null);
  assert.equal(designedPlan({ id: 'x', design: { from: 'example' } }), null);
  assert.equal(designedBuildable({ id: 'x' }), false);
});
