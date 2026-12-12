// A group's morale (ai/groupMorale.js): down under losses, fire, odds; it breaks and flees, then rallies.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMorale, newMorale, stepMorale, moraleLabel } from '../src/ai/groupMorale.js';
import { normalizeGroup } from '../src/ai/groups.js';
import { previewWorld, stepGroup } from '../src/ai/groupBehaviour.js';
import { stepSquadMorale } from '../src/ai/strategy.js';

test('its settings: kept in bounds; it rallies above where it breaks; on for a squad, off for a drilled unit', () => {
  const c = normalizeMorale({ breakAt: 0.6, rallyAt: 0.2 });
  assert.ok(c.rallyAt > c.breakAt);
  assert.equal(normalizeMorale({}).on, true);
  assert.equal(normalizeMorale({}, true).on, false);
  assert.equal(normalizeGroup({ kind: 'squad' }).behaviour.morale.on, true);
});

test('losses and fire bring it down; below its break point it flees; quiet, it rallies', () => {
  const cfg = normalizeMorale({});
  const S = newMorale(cfg);
  stepMorale(S, cfg, { lost: 1, size: 5 }, 0.1);
  assert.ok(S.level < cfg.start && S.state === 'steady');
  // (a small group feels a man lost more than a large one)
  const big = newMorale(cfg);
  stepMorale(big, cfg, { lost: 1, size: 20 }, 0.1);
  assert.ok(big.level > S.level);
  stepMorale(S, cfg, { leaderDown: true, fire: 1, ratio: 3 }, 2);
  for (let i = 0; i < 40 && S.state !== 'fleeing'; i++) stepMorale(S, cfg, { fire: 1, ratio: 3 }, 0.5);
  assert.equal(S.state, 'fleeing');
  assert.match(moraleLabel(S), /fleeing/);
  for (let i = 0; i < 4000 && S.state === 'fleeing'; i++) stepMorale(S, cfg, {}, 0.5);
  assert.equal(S.state, 'steady');
  assert.equal(S.why, 'rallied');
  // (a weight of 0: that does not touch it)
  const deaf = normalizeMorale({ k: { underFire: 0 } }), D = newMorale(deaf);
  stepMorale(D, deaf, { fire: 1 }, 10);
  assert.equal(D.level, deaf.start);
});

test('the preview: a threat close by breaks a group with morale, and it runs from it even with Flee off', () => {
  const g = normalizeGroup({ kind: 'herd', members: [{ species: 'deer', count: 6 }], behaviour: { mode: 'graze', flee: { on: false }, morale: { on: true, start: 0.5, breakAt: 0.4, k: { underFire: 0.3 } } } });
  const w = previewWorld(g, [], { seed: 3 });
  w.threat = [0, 3];
  const c0 = w.members.reduce((a, m) => a + Math.hypot(m.p[0] - 0, m.p[2] - 3), 0) / w.members.length;
  for (let i = 0; i < 300; i++) stepGroup(w, 1 / 30);
  assert.equal(w.morale.state, 'fleeing');
  const c1 = w.members.reduce((a, m) => a + Math.hypot(m.p[0] - 0, m.p[2] - 3), 0) / w.members.length;
  assert.ok(c1 > c0 + 2, 'away from the threat');
});

test('a squad of the world: its men lost and its leader down read off it; broken, its plan is looked at again', () => {
  const cfg = normalizeMorale({});
  const men = [0, 1, 2, 3, 4].map((i) => ({ squad: i === 0 ? 'CMD' : 'A', moraleLive: cfg, p: [i, 0, 0] }));
  const sq = { members: () => men, contacted: true, threat: [0, 0, -20], seen: [{}, {}, {}, {}, {}, {}, {}, {}], time: 0, host: { now: () => sq.time } };
  stepSquadMorale(sq, 0.1);
  const l0 = sq.morale.level;
  men[0].dead = true;
  men[1].down = true;
  stepSquadMorale(sq, 0.1);
  assert.ok(sq.morale.level < l0 - 0.2, 'two men and the leader lost');
  for (let i = 0; i < 200 && sq.morale.state !== 'fleeing'; i++) {
    sq.time += 0.5;
    for (const m of men) m.shotAt = { time: sq.time };
    stepSquadMorale(sq, 0.5);
  }
  assert.equal(sq.morale.state, 'fleeing');
  assert.equal(sq.stratT, 0);
  // (no group morale on its men: none)
  assert.equal(stepSquadMorale({ members: () => [{ squad: 'A' }] }, 0.1), null);
});
