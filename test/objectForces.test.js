// FEAT-382: the 📦 Objects editor's physics as the user laid it out — Push it and Splat it each a folding group (every
// group of Physics folding, remembered), the throw's buttons plain, a push by a click (a drag: its way and force), forces
// as elements in the view (objects/forceElements.js; drawn by objects/forceStage.js). FEAT-383: 🗿 Sculpt this head.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { installFakeDom } from './fakeDom.js';
import { ModelStore } from '../src/objects/modelStore.js';
import { mountObjectsPanel, sculptLinkOf } from '../src/objects/panel.js';
import { saveDesign, startMesh } from '../src/objects/library.js';
import { meshBounds } from '../src/objects/design.js';
import { objectSplat } from '../src/objects/splatTool.js';
import { foldOf } from '../src/ui/tree.js';
import { forceStage } from '../src/objects/forceStage.js';
import { FORCE_RULES, FORCE_TYPES, pushOfClick, pushOfDrag, forceAt, fieldPushed, createForceSet, placeElement, normalizeForceElement } from '../src/objects/forceElements.js';

const doc = installFakeDom();

test('a push by a click: into the surface from the camera, or along an axis; a drag sets its way and force', () => {
  assert.deepEqual(pushOfClick({ dir: 'view', viewDir: [0, 0, -2], strength: 50 }), { direction: [0, 0, -1], strength: 50 });
  assert.deepEqual(pushOfClick({ dir: '+y', strength: 1e9 }).direction, [0, 1, 0]);
  assert.equal(pushOfClick({ dir: '+y', strength: 1e9 }).strength, FORCE_RULES.push.maxN, 'held to the file’s most');
  assert.equal(pushOfDrag([0, 0, 0], [0.5, 0, 0], { px: FORCE_RULES.push.dragPx - 1 }), null, 'too short: a click');
  const D = pushOfDrag([0, 0, 0], [0.5, 0, 0], { px: 40 });
  assert.deepEqual(D.direction, [1, 0, 0]);
  assert.equal(D.strength, 0.5 * FORCE_RULES.push.dragNPerMetre, 'longer is harder');
});

test('forces as elements: a wind and a fan push along their arrow (the world’s wind jet), a blast out, a well in; nothing while off', () => {
  const wind = normalizeForceElement({ type: 'wind', p: [-1, 0, 0], dir: [1, 0, 0] });
  const F = forceAt(wind, [0, 0, 0]);
  assert.ok(F[0] > 1 && Math.abs(F[1]) < 1e-9, `wind along +x: ${F}`);
  const bigger = forceAt({ ...wind, size: 2 }, [0, 0, 0]);
  assert.ok(bigger[0] > F[0] * 3, 'its size is its strength (v²)');
  assert.deepEqual(forceAt({ ...wind, on: false }, [0, 0, 0]), [0, 0, 0], 'off: nothing');
  const fan = normalizeForceElement({ type: 'fan', p: [0, 0, -1], dir: [0, 0, 1] });
  assert.ok(forceAt(fan, [0, 0, 0])[2] > 0);
  const blast = normalizeForceElement({ type: 'blast', p: [0, 0, 0] });
  assert.ok(forceAt(blast, [0.5, 0, 0])[0] > 0, 'a blast pushes out');
  const well = normalizeForceElement({ type: 'well', p: [0, 0, 0] });
  assert.ok(forceAt(well, [0.5, 0, 0])[0] < 0, 'a well pulls in');
  for (const k of Object.keys(FORCE_TYPES)) assert.ok(FORCE_TYPES[k].label && FORCE_TYPES[k].icon && FORCE_TYPES[k].colour, k);
});

test('the field: the mesh pushed by those on, held to a share of its size, its part’s flexibility times; the set per object', () => {
  const m = startMesh('box');
  const B = meshBounds(m);
  const E = placeElement('wind', B, 0);
  assert.ok(E.p[0] < B.min[0], 'placed out from its side');
  assert.ok(E.dir[0] > 0.99, 'aimed at its middle');
  const { pos, peak } = fieldPushed(m, [E]);
  const size = Math.hypot(...B.size);
  assert.ok(peak > 0 && peak <= FORCE_RULES.field.maxShare * size + 1e-9, `peak ${peak}`);
  let moved = 0;
  for (let i = 0; i < pos.length; i += 3) if (pos[i] > m.pos[i] + 1e-6) moved++;
  assert.ok(moved > 0, 'pushed along +x');
  assert.equal(fieldPushed(m, [E], { flex: () => 0 }).peak, 0, 'a rigid part (flexibility 0) holds');
  assert.equal(fieldPushed(m, [{ ...E, on: false }]).peak, 0);
  const S = createForceSet();
  const seen = [];
  S.onChange((id, what) => seen.push(what));
  const a = S.add('crate', E);
  const b = S.add('crate', E);
  assert.notEqual(a.id, b.id, 'one id each');
  assert.equal(S.toggle('crate', a.id).on, false);
  S.set('crate', b.id, { size: 99 });
  assert.equal(S.of('crate')[1].size, FORCE_RULES.field.maxSize);
  assert.equal(S.of('ball').length, 0, 'per object');
  S.remove('crate', a.id);
  assert.deepEqual(seen, ['add', 'add', 'toggle', 'set', 'remove']);
});

async function physicsPanel(extra = {}) {
  const S = new ModelStore();
  const E = await saveDesign(S, startMesh('box'), { name: 'Crate' });
  const box = doc.createElement('div');
  doc.body.append(box);
  const set = createForceSet();
  const forceField = {
    list: () => set.of(E.id),
    add: (type) => set.add(E.id, placeElement(type, null, set.of(E.id).length)),
    toggle: (id) => set.toggle(E.id, id),
    remove: (id) => set.remove(E.id, id),
    select: () => null,
    selected: () => null,
    mode: (m) => m,
  };
  const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 100);
  const said = [];
  const splat = objectSplat({ camera, view: () => null, doc: () => P.doc(), say: (t) => said.push(t), onArm: () => P.armPush(false) });
  const P = mountObjectsPanel(box, { store: S, objectId: E.id, splatTool: splat, forceField, ...extra });
  await P.ready;
  P.section('physics');
  return { P, E, set, splat, q: (id) => P.el.props.querySelector(`[data-id="${id}"]`) };
}

test('Physics: every group folds (Push it and Splat it each their own), remembered; the throw’s buttons plain', async () => {
  const { P, q, splat } = await physicsPanel();
  const heads = P.el.props.querySelectorAll('.lab').filter((h) => h.classList.contains('fhead'));
  const ids = heads.map((h) => h.dataset.fold ?? h.textContent);
  for (const id of ['name', 'type', 'collision', 'push', 'splat', 'forces']) assert.ok(ids.includes(id), `${id} folds (${ids.join(', ')})`);
  const push = heads.find((h) => h.dataset.fold === 'push');
  push.click();
  assert.equal(foldOf('objects.physics', 'push'), true, 'remembered');
  assert.ok(q('objPushArm').parentNode.classList.contains('ffolded'), 'its rows folded away');
  P.section('io');
  P.section('physics');
  assert.ok(q('objPushArm').parentNode.classList.contains('ffolded'), 'still folded when drawn again');
  P.el.props.querySelectorAll('.lab').find((h) => h.dataset.fold === 'push').click();
  assert.equal(foldOf('objects.physics', 'push'), false);
  // the throw: a labelled toggle, a plain throw at the middle, no bare "Off" / "Throw at it"
  const texts = P.el.props.querySelectorAll('button').map((b) => b.textContent);
  assert.ok(!texts.includes('Off') && !texts.includes('Throw at it'), texts.join(' | '));
  assert.equal(q('objSplatPick').textContent, '💦 Click to throw: off');
  assert.equal(q('objSplatThrow').textContent, '🎯 Throw at the middle');
  assert.ok(q('objSplatOff').title && q('objSplatPick').title && q('objSplatThrow').title, 'each with its tooltip');
  // one click tool at a time: arming the push turns the throw off, and the other way round
  splat.arm(true);
  assert.ok(splat.wants());
  q('objPushArm').click();
  assert.equal(P.pushArmed(), true);
  assert.equal(splat.wants(), false, 'the throw off');
  assert.equal(q('objPushArm').textContent, '👆 Click to push: on');
  assert.ok(q('objPushArm').classList.contains('on'));
  splat.arm(true);
  assert.equal(P.pushArmed(), false, 'the push off');
});

test('Push it: a click’s push around the point (or the whole part), into the surface from the camera; a drag’s own way', async () => {
  const pushes = [];
  const { P, q } = await physicsPanel({ testForce: (p) => pushes.push(p) });
  P.armPush(true);
  const h = { p: [0.1, 0.2, 0.3], region: 0 };
  const A = P.pushOf(h, { viewDir: [0, 0, -1] });
  assert.equal(A.region, null);
  assert.deepEqual(A.point, [0.1, 0.2, 0.3]);
  assert.deepEqual(A.direction, [0, 0, -1]);
  assert.equal(A.strength, FORCE_RULES.push.strength);
  const drag = pushOfDrag([0, 0, 0], [0, 1, 0], { px: 50 });
  assert.deepEqual(P.pushOf(h, { drag }).direction, [0, 1, 0]);
  q('objForceWhere').value = 'region';
  q('objForceWhere').dispatch('change');
  const R = P.pushOf(h, { viewDir: [0, 0, -1] });
  assert.equal(R.region, 0, 'the whole part clicked');
  q('objPushAgain').click();
  assert.deepEqual(pushes.at(-1), R, 'pushed again as it was');
});

test('🌬 Forces in the view: added from the panel, on and off, removed; kept for the session', async () => {
  const { P, q, set, E } = await physicsPanel();
  q('objForceAdd-wind').click();
  const [w] = set.of(E.id);
  assert.equal(w.type, 'wind');
  assert.ok(q(`objForceOn-${w.id}`).classList.contains('on'));
  q(`objForceOn-${w.id}`).click();
  assert.equal(set.of(E.id)[0].on, false);
  assert.equal(q(`objForceOn-${w.id}`).textContent, 'Off');
  assert.ok(q('objForceGizmo-rotate') && q('objForceGizmo-scale'), 'turn and size by the gizmo');
  assert.match(P.el.props.textContent, /this session/);
  q(`objForceDel-${w.id}`).click();
  assert.equal(set.of(E.id).length, 0);
});

test('FEAT-383: a head preset offers 🗿 Sculpt this head, opening the Rig in sculpt mode on it', async () => {
  const L = sculptLinkOf({ id: 'anatomy/heads/female' });
  assert.equal(L.url, '?mode=rig&sculpt=head&head=anatomy%2Fheads%2Ffemale');
  assert.equal(L.label, '🗿 Sculpt this head');
  assert.match(L.title, /Rig/);
  assert.equal(sculptLinkOf({ id: 'anatomy/heads/ict-face' }), null, 'the ICT base is not a preset');
  assert.equal(sculptLinkOf({ id: 'crate-1' }), null);
  assert.equal(sculptLinkOf({ id: 'anatomy/hands/slim' }).url, '?mode=rig&sculpt=hands&preset=anatomy%2Fhands%2Fslim');
  const opened = [];
  const { P, q } = await physicsPanel({ openSculpt: (u) => opened.push(u) });
  assert.equal(q('objSculptPreset'), null, 'not on a plain object');
  P.doc().entry = { ...P.doc().entry, id: 'anatomy/heads/female', headPreset: { v: 1 } };
  P.redraw();
  q('objSculptPreset').click();
  assert.deepEqual(opened, ['?mode=rig&sculpt=head&head=anatomy%2Fheads%2Ffemale']);
});

test('the elements drawn in the view: a click finds one, off and on, the gizmo, the impact and a drag’s arrow, taken out', () => {
  const scene = new THREE.Scene(), holder = new THREE.Group(); scene.add(holder);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 100); camera.position.set(0, 0, 4); camera.lookAt(0,0,0); camera.updateMatrixWorld();
  const set = createForceSet();
  const F = forceStage({ scene, holder, camera, renderer: { domElement: doc.createElement('canvas') }, controls: { enabled: true }, set, objectId: () => 'a', objectSize: () => 1.7 });
  const E = set.add('a', placeElement('wind', { center: [0,0,0], size: [1,1,1] }, 0));
  F.sync(); F.show(true);
  scene.updateMatrixWorld(true);
  const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(0,0), camera);
  const ndc = new THREE.Vector3(...E.p).project(camera);
  rc.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera);
  assert.equal(F.pick(rc), E.id);
  set.toggle('a', E.id); F.sync();
  F.select(E.id); F.mode('scale');
  F.impact([0,0,0], [1,0,0], 100); F.tick(0.5); F.tick(1);
  F.preview([0,0,0],[0,1,0],50); F.preview(null);
  set.remove('a', E.id); F.sync();
  assert.equal(F.root.children.length, 0);
});
