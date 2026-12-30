// WP-SKILLDOOR: interaction clips keep their object (clipObjects.json), the climber's own archetype and tree, and the
// library's preset update (old saves that named the climber a soldier).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLIP_OBJECT_RULES, CLIP_OBJECT_CLIPS, clipObjectOf, clipLength, clipObjectState, handleAt, handTarget, startOf } from '../src/sim/clipObjects.js';
import { DOOR_WALK } from '../src/sim/doorWalk.js';
import { ARCHETYPES, SCULPTS } from '../src/ai/archetypes.js';
import { presetTree, DISCIPLINES } from '../src/ai/skills.js';
import { updateFromPresets } from '../src/ai/agents.js';

test('every clip with an object names a known type and has tracks', () => {
  const types = new Set(['curtain', 'door', 'doorSliding', 'doorDouble', 'car', 'phone']); // (doorDouble: WP-DOORS2; phone: WP-PHONECALL)
  assert.ok(CLIP_OBJECT_CLIPS.length >= 10);
  for (const n of CLIP_OBJECT_CLIPS) {
    const C = clipObjectOf(n);
    assert.ok(types.has(C.object?.type), n);
    assert.ok(clipLength(n) > 0, n);
  }
});

test('the curtain clip stands while he draws it and steps through after', () => {
  const S = CLIP_OBJECT_RULES.curtain;
  const a = clipObjectState('curtainAside', 0.1).travel;
  const b = clipObjectState('curtainAside', S.stepFrom - 0.05).travel;
  assert.ok(Math.hypot(a[0], a[1]) < 1e-6 && Math.hypot(b[0], b[1]) < 1e-6, 'no step before stepFrom');
  const e = clipObjectState('curtainAside', clipLength('curtainAside')).travel;
  assert.ok(e[1] > 0.3, 'he steps through at the end');
  assert.ok(S.standPace < 0.3);
});

test('the push door opens, his hand is on its handle, within reach', () => {
  assert.equal(clipObjectState('doorPush', 0).open, 0);
  assert.ok(clipObjectState('doorPush', clipLength('doorPush')).open > 0.99);
  const t = startOf(clipObjectOf('doorPush').open, true) + 0.3;
  const H = handTarget('doorPush', t);
  assert.ok(H && H.w > 0.5, 'hand on the handle while it opens');
  const [sx, sy] = CLIP_OBJECT_RULES.shoulder;
  const d = Math.hypot(H.p[0] - (H.s === 'L' ? sx : -sx), H.p[1] - sy, H.p[2]);
  assert.ok(d <= CLIP_OBJECT_RULES.reach + 1e-6);
  assert.ok(handleAt('doorPush', t)[1] > 0.8, 'the handle is at handle height');
});

test('the sliding door clips slide, the car clips name the car rig', () => {
  assert.equal(clipObjectOf('doorSlideL').object.type, 'doorSliding');
  assert.equal(clipObjectOf('carEnter').object.type, 'car');
  assert.ok(handleAt('carEnter', 0.5) === null);
  assert.ok(DOOR_WALK.closeChance >= 0 && DOOR_WALK.closeChance <= 1);
});

test('the climber is no soldier: lean sculpt, no weapons, the climbing tree', () => {
  const A = ARCHETYPES.climber;
  assert.ok(A && SCULPTS.climber);
  assert.ok(A.skills.includes('climbing'));
  assert.ok(!A.skills.includes('military'));
  assert.ok(DISCIPLINES.climbing);
  const T = presetTree('climber', 'veteran');
  const ids = [...T];
  assert.ok(ids.includes('belaying'), 'a veteran belays');
  assert.ok(!ids.some((k) => DISCIPLINES.military?.nodes?.[k]), 'no military nodes');
  assert.ok(ARCHETYPES.civilian);
});

test('the preset update replaces only what the save still has from the old preset', () => {
  const presets = [{ name: 'Climber', kind: 'human', archetype: 'climber', notes: 'new' }];
  const R = { version: 1, agents: { Climber: { fields: ['archetype', 'notes'], was: { archetype: 'soldier', notes: 'old' } } } };
  const lib = [
    { name: 'Climber', kind: 'human', archetype: 'soldier', notes: 'old' },
    { name: 'Climber', kind: 'human', archetype: 'soldier', notes: 'my own' },
  ];
  assert.equal(updateFromPresets(lib, presets, R), 2);
  assert.equal(lib[0].archetype, 'climber');
  assert.equal(lib[0].notes, 'new');
  assert.equal(lib[1].archetype, 'climber');
  assert.equal(lib[1].notes, 'my own', 'his own notes are kept');
});
