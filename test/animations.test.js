import { test } from 'node:test';
import assert from 'node:assert/strict';
import { animationGroups, clipAllowed, DOG_CLIPS } from '../src/editor/animations.js';

test('the animations in groups, as the skill tree is: every clip in one', () => {
  const G = animationGroups({ kind: 'human' });
  const names = G.map((g) => g.group);
  for (const n of ['Moving', 'Weapons', 'Close combat', 'Blades and bows', 'Vehicles']) assert.ok(names.includes(n), n);
  const ids = G.flatMap((g) => g.clips.map((c) => c.id));
  assert.equal(new Set(ids).size, ids.length, 'each once');
  assert.ok(ids.includes('carEnter') && ids.includes('jab') && ids.includes('bowDraw'));
  assert.ok(G.find((g) => g.group === 'Vehicles').clips.some((c) => c.id === 'carEnter'));
});

test('what an agent can do follows from its gear and its skills; a dog has its own', () => {
  assert.equal(clipAllowed('aim', { kit: { primary: 'rifle' } }).allowed, true);
  assert.equal(clipAllowed('aim', { kit: { primary: 'longsword' } }).allowed, false, 'a knight: no firearm');
  assert.equal(clipAllowed('bowDraw', { kit: { primary: 'bow' } }).allowed, true);
  assert.equal(clipAllowed('bowDraw', { kit: { primary: 'rifle' } }).allowed, false);
  assert.equal(clipAllowed('flame', { kit: { primary: 'rifle' } }).why, 'needs the flame gun');
  // skills: a clip a skill lists needs it (none given: the role's own tree, all of them)
  assert.equal(clipAllowed('vaultSpeed', { skills: null }).allowed, true);
  assert.equal(clipAllowed('vaultSpeed', { skills: ['firearms'] }).allowed, false);
  assert.match(clipAllowed('vaultSpeed', { skills: ['firearms'] }).why, /needs/);
  const dog = animationGroups({ kind: 'dog' });
  assert.equal(dog.length, 1);
  assert.deepEqual(dog[0].clips.map((c) => c.id), Object.keys(DOG_CLIPS));
});
