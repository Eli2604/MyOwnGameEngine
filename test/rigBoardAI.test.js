import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SquadAI } from '../src/ai/squad.js';
import { vehicleOf, boardingRun } from '../src/ai/vehicles.js';
import { setPartLibrary, partClip, normalizePartClip } from '../src/rig/rigParts.js';
import { stepRun } from '../src/sim/boarding.js';

/** A team by a boat, told to fall back to it (as test/squadVehicle.test.js's). */
function team(boat) {
  const ms = [['CMD', -2, 0], ['R1', -0.7, 0.4], ['MG', 0.7, 0.2], ['R2', 2, 0.5]].map(([r, x, z]) => ({ p: [x, 0, z], yaw: Math.PI, squad: r, unit: 'Alpha', health: 100, mag: 30, mags: 5, skill: 'regular' }));
  const sq = new SquadAI({
    unit: 'Alpha', members: () => ms, solid: (x, y) => y < 0, lineOfSight: () => true, seed: 3, floor: () => 0,
    bounds: [-20, -20, 20, 30], threat: [0, 0, -14], hostiles: () => [{ p: [0, 0, -14] }],
    radio: () => {}, shout: () => {}, fire: () => {}, vehicles: () => [boat], retreat: { order: true }, din: () => 65,
  });
  return { sq, ms };
}

test('the AI gets in by the clip: over the boat’s side by its gunwale step, the step out and back, seated at its end', () => {
  setPartLibrary({});
  const boat = { kind: 'boat', p: [0, 0, 14], yaw: 0, params: { length: 4.3, beam: 1.45, thwarts: 3 } };
  const { sq, ms } = team(boat);
  const seen = new Map(); // man → { clip, t, anims, maxStep }
  let maxStep = 0;
  for (let t = 0; t < 200 && !(sq.lastBoard && !sq.board); t += 0.05) {
    sq.step(0.05);
    const J = sq.board?.cur;
    if (J?.run) {
      const m = J.man;
      const S = seen.get(m) ?? { clip: J.run.c.id, t: 0, anims: new Set() };
      S.t += 0.05;
      S.anims.add(m.anim);
      seen.set(m, S);
    }
    maxStep = Math.max(maxStep, boat.rigOpen?.gunwaleStep ?? 0);
  }
  assert.equal(seen.size, 4, `all four by the clip (${seen.size})`);
  const L = partClip('boat.board').length;
  for (const [m, S] of seen) {
    assert.equal(S.clip, 'boat.board', m.squad);
    assert.ok(S.t >= L - 0.1, `${m.squad} took the clip's time (${S.t.toFixed(2)} of ${L})`);
    assert.ok(S.anims.has('stairsUp') && S.anims.has('boatSit'), `${m.squad}: up over the side, then sat (${[...S.anims]})`);
  }
  assert.ok(maxStep > 0.95, `the step folded out (${maxStep.toFixed(2)})`);
  assert.ok((boat.rigOpen?.gunwaleStep ?? 0) < 0.01, 'and back');
  const V = vehicleOf(boat);
  assert.ok(ms.every((m) => !m.dead) && sq.lastBoard.seq.length === 4, 'all in their seats');
  assert.ok(V.rigKind === 'boat');
});

test('the AI plays the clip as edited in the Rig: a longer getting-in clip, a longer getting in', () => {
  const longer = normalizePartClip({ ...partClip('boat.board'), length: 6, person: { w: [[0, 0], [5, 1]], up: [[0, 0]], turn: [[0, 0], [5, 1]] } });
  setPartLibrary({ clips: { 'boat.board': longer } });
  const boat = { kind: 'boat', p: [0, 0, 14], yaw: 0, params: { length: 4.3, beam: 1.45, thwarts: 3 } };
  const V = vehicleOf(boat);
  const m = { p: V.entry(1), yaw: 0 };
  const R = boardingRun(V, m, 1);
  let n = 0;
  while (stepRun(R, 0.05)) n++;
  assert.ok(n * 0.05 > 5.8, `six seconds of it (${(n * 0.05).toFixed(2)})`);
  setPartLibrary({});
});
