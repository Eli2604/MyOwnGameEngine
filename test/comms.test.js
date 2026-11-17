import { test } from 'node:test';
import assert from 'node:assert/strict';
import { radioOf, hasRadio, hasComms, radioPeers, radioStrike, lostFromNet, VOICE_R } from '../src/ai/comms.js';
import { SquadAI, SHARE_R } from '../src/ai/squad.js';
import { wound } from '../src/sim/wounds.js';

/** Two friendly teams (Alpha, Bravo) and their men, on one host list. */
function teams() {
  const men = [];
  const mk = (unit, codes, x) => codes.map((squad, i) => ({ p: [x + i, 0, 0], yaw: 0, squad, unit, side: 'blue', health: 100, kit: { radio: squad === 'CMD' ? 'manpack' : 'handheld' } }));
  men.push(...mk('Alpha', ['CMD', 'MG', 'R1', 'R2'], 0), ...mk('Bravo', ['CMD', 'MG', 'R1', 'R2'], 30));
  const squads = [];
  const said = [];
  const host = (unit) => ({
    unit,
    side: 'blue',
    members: () => men,
    peers: () => squads,
    radio: (m, text) => said.push({ how: 'radio', unit: m.unit, text }),
    shout: (m, text) => said.push({ how: 'shout', unit: m.unit, text }),
  });
  for (const u of ['Alpha', 'Bravo']) {
    const sq = new SquadAI(host(u));
    sq.alive = () => true;
    squads.push(sq);
  }
  return { men, squads, said, A: squads[0], B: squads[1] };
}

test('radios: his set from his kit; a team in the net reaches the others; one with no working set reaches no one', () => {
  const { men, A, B } = teams();
  assert.equal(radioOf({}), 'handheld', 'no kit: a handheld');
  assert.equal(radioOf({ kit: { radio: 'none' } }), 'none');
  assert.ok(hasComms(A) && hasComms(B));
  assert.deepEqual(radioPeers(A), [B]);
  for (const m of men) if (m.unit === 'Bravo') m.radioBroken = true;
  assert.equal(hasComms(B), false);
  assert.deepEqual(radioPeers(A), [], 'Bravo is out of the net');
  assert.deepEqual(radioPeers(B), [], 'and calls no one');
});

test('radios: the radio man is one with a working set; with none left he shouts it', () => {
  const { men, A, said } = teams();
  const alpha = men.filter((m) => m.unit === 'Alpha');
  assert.equal(A.radioMan().squad, 'CMD');
  alpha[0].radioBroken = true;
  assert.equal(A.radioMan().squad, 'MG', 'the next man with a set');
  A.say(A.radioMan(), 'Alpha, contact', 'contact');
  assert.equal(said.at(-1).how, 'radio');
  for (const m of alpha) m.radioBroken = true;
  A.say(A.radioMan(), 'Alpha, contact', 'contact');
  assert.equal(said.at(-1).how, 'shout', 'no set left: a shout');
});

test('radios: the others notice a team gone quiet; what it sees reaches them only by voice', () => {
  const { men, A, B } = teams();
  lostFromNet(A);
  for (const m of men) if (m.unit === 'Bravo') m.radioBroken = true;
  assert.deepEqual(lostFromNet(A), [B], 'Bravo dropped out');
  assert.deepEqual(lostFromNet(A), [], 'noticed once');
  // Bravo (30 m off) sees a hostile; Alpha hears of it only by radio, so no longer
  const foe = { p: [80, 0, 0], dead: false };
  B.seen = [foe];
  A.seen = [];
  A.known = new Map();
  assert.ok(30 > VOICE_R && 30 < SHARE_R);
  assert.equal(A.knownHostiles().includes(foe), false);
  for (const m of men) m.radioBroken = false;
  assert.ok(A.knownHostiles().includes(foe), 'with the radio: shared');
});

test('a round through his radio breaks it (a handheld from in front, high on the left of his chest; a manpack from behind)', () => {
  const man = (radio) => ({ p: [0, 0, 0], yaw: 0, kit: { radio } });
  // facing +z (yaw 0): his left is +x
  const hh = man('handheld');
  assert.equal(radioStrike(hh, [-0.1, 1.3, 0.12], [0, 0, -1]), false, 'right side of his chest: not the radio');
  assert.equal(radioStrike(hh, [0.12, 1.3, 0.12], [0, 0, 1]), false, 'from behind: not the pouch');
  assert.equal(radioStrike(hh, [0.12, 1.3, 0.12], [0, 0, -1]), true);
  assert.equal(hh.radioBroken, true);
  assert.equal(hasRadio(hh), false);
  const mp = man('manpack');
  assert.equal(radioStrike(mp, [0, 1.25, -0.25], [0, 0, 1]), true, 'into his pack from behind');
  assert.equal(radioStrike(man('none'), [0.12, 1.3, 0.12], [0, 0, -1]), false, 'no radio, nothing to break');
  // through the simulation's wounding: the event, and the set took some of the round
  const events = [];
  const dmg = [];
  const sim = { world: { time: 0, events, decals: [], drops: [], tracers: [] }, ai: { damage: (e, d) => dmg.push(d) }, rand: () => 0.99 };
  const e = { p: [0, 0, 0], yaw: 0, kit: { radio: 'handheld' }, health: 100 };
  wound(sim, e, 'torso', 'rifle', [0.12, 1.3, 0.12], [0, 0, -1]);
  const e2 = { p: [0, 0, 0], yaw: 0, kit: { radio: 'handheld' }, health: 100 };
  wound(sim, e2, 'torso', 'rifle', [-0.12, 1.3, 0.12], [0, 0, -1]);
  assert.ok(events.some((x) => x.type === 'radioHit'));
  assert.ok(e.radioBroken && !e2.radioBroken);
  assert.ok(dmg[0] < dmg[1], 'the set took some of it');
});
