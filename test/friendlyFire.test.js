import { test } from 'node:test';
import assert from 'node:assert/strict';
import { friendlyInLine, friendlyFireOn, teamLooks, TEAM } from '../src/ai/friendlyFire.js';

test('team colours: blue and red soldiers wear their side over the camouflage; looks of his own stay', () => {
  const b = teamLooks({ side: 'blue' }), r = teamLooks({}), own = { skin: 'dark' };
  assert.equal(b.team, TEAM.blue);
  assert.equal(r.team, TEAM.red, 'a soldier with no side is red');
  assert.ok(b.teamAmount > 0);
  assert.notEqual(b.team, r.team);
  assert.equal(teamLooks({ side: 'blue' }), b, 'one object per side (the figure is not re-dressed each frame)');
  assert.equal(teamLooks({ side: 'blue', looks: own }), own);
});

test('friendly fire off: a blue soldier in your line of fire holds your rifle; a red one does not, nor one behind a wall', () => {
  const blue = { p: [10, 0, 0], side: 'blue' }, red = { p: [10, 0, 3], side: 'red' };
  const w = { enemies: [blue, red] };
  assert.equal(friendlyInLine(w, [0, 1.5, 0], [1, 0, 0]), blue, 'in the line');
  assert.equal(friendlyInLine(w, [0, 1.5, 3], [1, 0, 0]), null, 'a red one: fire');
  assert.equal(friendlyInLine(w, [0, 1.5, 0], [1, 0, 0.5]), null, 'aimed past him');
  assert.equal(friendlyInLine(w, [0, 1.5, 0], [-1, 0, 0]), null, 'behind you');
  assert.equal(friendlyFireOn({ world: {} }), false, 'off by default');
  assert.equal(friendlyFireOn({ world: { friendlyFire: true } }), true);
});
