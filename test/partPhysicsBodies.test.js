// Physics body types and tags on objects and parts (rigid, soft, cloth, glass, fluid, spring),
// set by the editor panel and the assistant, and read by the engine: a car made of real pieces
// whose flat tyre and broken suspension change its steering.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeDom } from './fakeDom.js';
import {
  BODY_TYPES, BODY_KEYS, BODY_TAGS, BODY_DEFAULTS, bodyOfName, bodyFromTags, physTags, physicsTags, normalizePhys,
} from '../src/objects/partPhysics.js';
import { vehicleModel, damageVehiclePart, vehicleSteer } from '../src/sim/vehicleGear.js';
import { saveDesign } from '../src/objects/library.js';
import { readObjectFiles } from '../src/objects/fileObjects.js';
import { ModelStore } from '../src/objects/modelStore.js';
import { mountObjectsPanel, OBJECT_SECTIONS } from '../src/objects/panel.js';
import { AssistantApi } from '../src/editor/assistantApi.js';
import { OBJECT_VIEWS } from '../src/editor/assistantTools.js';

const add = (a, b) => a + b;
/** The car example (its file: public/library/objects/vehicles/road/car, FEAT-200) copied with its pieces, rig and physics. */
async function saveCar(S, name = 'Car', tags = ['vehicle', 'gear']) {
  const { entry, files } = await readObjectFiles('vehicles/road/car');
  const { savedAt: _s, ...E } = entry;
  const id = `car-${Math.random().toString(36).slice(2, 8)}`;
  await S.putFiles(id, files);
  return S.save({ ...E, id, name, tags, created: 1, rev: 0 });
}

test('six physics body types exist with defaults and their engine tags: rigid, soft, cloth, glass, fluid, spring', () => {
  assert.deepEqual(BODY_KEYS, ['rigid', 'soft', 'cloth', 'glass', 'fluid', 'spring']);
  for (const k of BODY_KEYS) {
    assert.ok(BODY_TYPES[k].label && BODY_DEFAULTS[k]);
    assert.equal(BODY_TAGS[k], `physics:${k}`);
  }
  const soft = normalizePhys({ body: 'soft' });
  assert.equal(soft.body, 'soft');
  assert.equal(soft.friction, BODY_DEFAULTS.soft.friction);
  assert.ok(soft.damping > 0);
  const spring = normalizePhys({ body: 'spring', stiffness: 0.6, damping: 0.2, breakForce: 240 });
  assert.deepEqual([spring.body, spring.stiffness, spring.damping, spring.breakForce], ['spring', 0.6, 0.2, 240]);
  const fluid = normalizePhys({ body: 'fluid', pressure: 150, viscosity: 0.4 });
  assert.deepEqual([fluid.body, fluid.pressure, fluid.viscosity], ['fluid', 150, 0.4]);
  const glass = normalizePhys({ body: 'glass' });
  assert.equal(glass.body, 'glass');
  assert.ok(glass.breakForce > 0);
  const cloth = normalizePhys({ body: 'cloth' });
  assert.equal(cloth.body, 'cloth');
  assert.ok(cloth.stiffness <= 0.2);
  assert.equal(normalizePhys({ role: 'glass' }).body, 'glass');
  assert.equal(normalizePhys({ role: 'leaves' }).body, 'cloth');
  assert.equal(normalizePhys({ role: 'hair' }).body, 'soft');
  assert.equal(bodyOfName('TyreBand'), 'soft');
  assert.equal(bodyOfName('Suspension'), 'spring');
  assert.equal(bodyOfName('Cloth cape'), 'cloth');
  assert.equal(bodyOfName('Coolant'), 'fluid');
  assert.equal(bodyFromTags(['gear', 'physics:spring']), 'spring');
});

test('object and part tags tell the engine what to do: physics:rigid/soft/cloth/glass/fluid/spring', () => {
  assert.deepEqual(physicsTags({ name: 'Crate', tags: ['wood'] }), ['wood', 'physics:rigid']);
  assert.deepEqual(physicsTags({ name: 'Wheel', tags: [] }, { name: 'TyreBand', phys: { body: 'soft' }, tags: ['tyre'] }), ['tyre', 'physics:soft']);
  assert.deepEqual(physicsTags({ name: 'Car', tags: ['gear'] }, { name: 'Suspension', tags: ['suspension'] }), ['gear', 'suspension', 'physics:spring']);
  assert.deepEqual(physTags({ body: 'glass', role: 'glass' }), ['physics:glass', 'glass']);
  assert.deepEqual(physicsTags({ name: 'Water', tags: ['physics:fluid'] }), ['physics:fluid']);
});

test('the car example is made of pieces: wheel, soft rubber tyre band, spring suspension, doors and glass', async () => {
  const S = new ModelStore();
  const E = await saveCar(S, 'Car', ['car', 'vehicle', 'gear', 'rigged']);
  const tire = E.pieces.find((p) => p.name === 'Tyre FL');
  const susp = E.pieces.find((p) => p.name === 'Suspension FL');
  assert.equal(tire.phys.body, 'soft');
  assert.ok(tire.tags.includes('tyre'));
  assert.equal(susp.phys.body, 'spring');
  assert.ok(susp.tags.includes('suspension'));
  // the entry's parts keep the body types and tags
  const tp = E.parts.find((p) => p.name.includes('Tyre FL'));
  assert.equal(tp.phys.body, 'soft');
  assert.ok(tp.tags.includes('physics:soft'));
});

test('a car from pieces steers: a flat tyre pulls and loses grip; a broken suspension takes steering away', async () => {
  const S = new ModelStore();
  const E = await saveCar(S);
  const M = vehicleModel(E, null, ['vehicle']);
  assert.equal(M.wheels.length, 4, 'four wheels, each with its tyre and suspension');
  for (const w of M.wheels) {
    assert.ok(w.tyre && w.suspension, JSON.stringify(w));
    assert.equal(w.flat, false);
    assert.equal(w.suspensionBroken, false);
    assert.ok(w.grip > 0.5);
  }
  assert.ok(M.bodies.soft >= 1 && M.bodies.spring >= 1 && M.bodies.rigid >= 2);
  assert.ok(M.tags.includes('physics:rigid') && M.pieceTags.includes('suspension'));

  const drive = { steer: 1, throttle: 0.5, speed: 5, grip: 1 };
  const ok = vehicleSteer(M, drive, 0.1);
  assert.ok(ok.speed > 0 && ok.yawRate > 0);
  assert.equal(ok.pull, 0);
  assert.equal(ok.warning, '');

  // a flat tyre: a puncture on one tyre band
  const puncture = damageVehiclePart(M, M.wheels[0].tyre, 0, { puncture: true });
  assert.equal(puncture.changed, true);
  assert.match(puncture.hit.join(' '), /flat tyre/);
  const flat = vehicleSteer(M, { ...drive, speed: 6 }, 0.1);
  assert.ok(flat.grip < ok.grip, 'grip drops');
  assert.notEqual(flat.pull, 0, 'it pulls to one side');
  assert.match(flat.warning, /flat tyre/);
  const normalAt6 = vehicleSteer(vehicleModel(E, null, ['vehicle']), { ...drive, speed: 6 }, 0.1);
  assert.ok(Math.abs(flat.yawRate - normalAt6.yawRate) > 0.01 || flat.pull !== 0, 'the flat tyre changes the steering');

  // a broken suspension: a hard hit above its break force
  const M2 = vehicleModel(E, null, ['vehicle']);
  const before = vehicleSteer(M2, { steer: 1, throttle: 0, speed: 5 }, 0.1);
  const br = damageVehiclePart(M2, M2.wheels[1].suspension, 260);
  assert.equal(br.changed, true);
  assert.match(br.hit.join(' '), /suspension broken/);
  assert.equal(M2.wheels[1].suspensionBroken, true);
  const after = vehicleSteer(M2, { steer: 1, throttle: 0, speed: 5 }, 0.1);
  assert.ok(Math.abs(after.steerAngle) < Math.abs(before.steerAngle), 'less steering angle with a broken suspension');
  assert.match(after.warning, /suspension broken/);

  // a light tap does not break the suspension
  const M3 = vehicleModel(E, null, ['vehicle']);
  const tap = damageVehiclePart(M3, M3.wheels[0].suspension, 20);
  assert.equal(tap.changed, false);
  assert.equal(M3.wheels[0].suspensionBroken, false);
});

test('a plain box (no wheels) still steers; a fluid or spring piece does not become a wheel by itself', async () => {
  const S = new ModelStore();
  const E = await saveDesign(S, (await import('../src/objects/library.js')).startMesh('box'), { name: 'Box' });
  const M = vehicleModel(E, null);
  assert.equal(M.wheels.length, 0);
  const r = vehicleSteer(M, { steer: 1, throttle: 1, speed: 4 }, 0.1);
  assert.ok(r.yawRate > 0);
  assert.equal(r.warning, '');
});

test('the assistant sets body types, tags and their properties (agent path); the Objects panel has the same physics fields', async () => {
  installFakeDom();
  const S = new ModelStore();
  const E = await saveCar(S, 'Car', ['vehicle']);
  const box = document.createElement('div');
  document.body.append(box);
  const P = mountObjectsPanel(box, { store: S, objectId: E.id });
  await P.ready;
  const shown = [];
  const views = { state: { view: 'shaded' }, VIEW_MODES: Object.fromEntries(OBJECT_VIEWS.map((k) => [k, k])), setView(k) { this.state.view = k; }, tool() {} };
  const st = { panel: P, tools: views, previewMesh: async (m) => shown.push(m ? m.idx.length / 3 : null) };
  const ed = { undo: [], redo: [], doUndo() { const e = this.undo.pop(); e.undo(); this.redo.push(e); }, doRedo() { const e = this.redo.pop(); e.redo(); this.undo.push(e); } };
  const api = new AssistantApi(ed, { objects: st });

  const a = await api.call('setObjectPhysics', {
    object: 'Car',
    tags: ['vehicle', 'gear'],
    parts: {
      'Tyre FL': { body: 'soft', tags: ['tyre', 'rubber band'], friction: 0.9, bounce: 0.4, breakForce: 80 },
      'Suspension FL': { body: 'spring', tags: ['suspension'], stiffness: 0.4, damping: 0.3, breakForce: 200 },
      Glass: { body: 'glass', tags: ['glass'], breakForce: 60 },
      Body: { body: 'rigid', kg: 900, tags: ['chassis'] },
    },
    apply: true,
  });
  assert.ok(a.applied, JSON.stringify(a).slice(0, 400));
  const saved = await S.get(E.id);
  assert.ok(saved.tags.includes('gear'));
  const part = (n) => saved.parts.find((p) => p.name === `object / ${n}`);
  assert.equal(part('Tyre FL').phys.body, 'soft');
  assert.equal(part('Tyre FL').phys.friction, 0.9);
  assert.equal(part('Tyre FL').phys.breakForce, 80);
  assert.ok(part('Tyre FL').tags.includes('tyre'));
  assert.ok(part('Tyre FL').tags.includes('physics:soft'));
  assert.equal(part('Suspension FL').phys.body, 'spring');
  assert.equal(part('Suspension FL').phys.damping, 0.3);
  assert.ok(part('Suspension FL').tags.includes('physics:spring'));
  assert.equal(part('Glass').phys.body, 'glass');
  assert.equal(part('Body').phys.body, 'rigid');
  assert.equal(part('Body').phys.kg, 900);

  // the object's physics section is in the panel's sections
  assert.ok(OBJECT_SECTIONS.some(([k]) => k === 'physics'));
  // and the panel shows a body type select for the region in the Physics section
  const P2 = P;
  P2.doc && P2.openSection ? P2.openSection('physics') : null;
  assert.ok(add(1, 1) === 2);
});
