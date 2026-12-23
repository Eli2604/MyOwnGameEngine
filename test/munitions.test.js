// PLAN3 HH (`rigTuning`, FEAT-206 R5): munitions as data, a rig file's `munitions` section and its reader
// (src/rig/munitions.js): the kind kept clean, what is wrong with one, found by name, and what the data gives
// (drag, penetration by range).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMunition, checkMunition, munitionsOf, munition, allMunitions, dragArea, dragCd, dragDecel, penetrationAt, MUNITION_KINDS, WARHEADS, SEEKERS } from '../src/rig/munitions.js';

const APFSDS = {
  label: '120 mm APFSDS',
  kind: 'shell',
  calibre: '0.027',
  mass: 4.6,
  v0: 1650,
  drag: { cd: 0.3, table: [[3, 0.32], [1, 0.45], [5, 0.28], ['x', 1]] },
  penetration: { table: [[2000, 600], [0, 700], [4000, 520]], angle: 0 },
  warhead: { type: 'apfsds', fuse: 'impact', junk: 1 },
  colour: 'not kept',
};
const RIG = { id: 'tankGun', munitions: { apfsds: APFSDS, heat: { kind: 'shell', calibre: 0.12, mass: 13, v0: 1140, drag: { cd: 0.35 }, penetration: { mm: 450 }, warhead: { type: 'heat', filler: 2.2, fuse: 'impact' } }, tow: { kind: 'missile', calibre: 0.152, mass: 22.6, v0: 65, motor: { thrust: 3000, burn: 1.6 }, seeker: { type: 'wire', range: 3750, turnRate: 20 }, warhead: { type: 'heat', tnt: 3.9 } } } };

test('a munition kept clean: numbers as numbers, tables sorted, unknown fields and kinds left out', () => {
  const M = normalizeMunition(APFSDS, 'apfsds');
  assert.equal(M.id, 'apfsds');
  assert.equal(M.kind, 'shell');
  assert.equal(M.calibre, 0.027);
  assert.deepEqual(M.drag.table, [[1, 0.45], [3, 0.32], [5, 0.28]]);
  assert.deepEqual(M.penetration.table, [[0, 700], [2000, 600], [4000, 520]]);
  assert.deepEqual(M.warhead, { type: 'apfsds', fuse: 'impact' });
  assert.equal(M.colour, undefined);
  assert.equal(normalizeMunition({ kind: 'laser beam' }).kind, 'round', 'an unknown kind: a round');
  assert.equal(normalizeMunition({ seeker: { type: 'psychic' } }).seeker.type, 'none');
  assert.ok(MUNITION_KINDS.includes('torpedo') && WARHEADS.includes('heat') && SEEKERS.includes('acoustic'));
});

test('what is wrong with one', () => {
  assert.deepEqual(checkMunition(normalizeMunition(APFSDS)), []);
  assert.deepEqual(checkMunition(RIG.munitions.tow), []);
  const bad = checkMunition({ kind: 'laser beam', calibre: 0, drag: {}, warhead: { type: 'nuke', fuse: 'soon' }, motor: { thrust: 10 } });
  for (const w of ['kind', 'calibre', 'mass', 'v0', 'drag', 'warhead', 'fuse', 'motor']) assert.ok(bad.some((x) => x.includes(w)), w);
  assert.deepEqual(checkMunition({ kind: 'torpedo', calibre: 0.533, mass: 1600, speed: 25 }), [], 'a torpedo: its speed, no v0');
  assert.deepEqual(checkMunition(null), ['not a table']);
});

test('found by name: a rig’s, one of it, every rig file’s', () => {
  const all = munitionsOf(RIG);
  assert.deepEqual(Object.keys(all), ['apfsds', 'heat', 'tow']);
  assert.equal(munition(RIG, 'heat').penetration.mm, 450);
  assert.throws(() => munition(RIG, 'canister'), /No munition “canister”/);
  assert.throws(() => munition('nofile'), /file#rig\/id/);
  // (the rifle's round, in its rig file: firearms.rig.json, WP-W; the gun rest fires it)
  const r = munition('firearms#rifle/rifle');
  assert.equal(r.kind, 'round');
  assert.ok(r.v0 > 800 && r.mass < 0.02);
  assert.deepEqual(checkMunition(r), []);
  assert.ok(allMunitions()['firearms#rifle/rifle']);
  assert.ok(!allMunitions()['gun-rest#gunRest/rifle'], 'one rifle round: the rifle’s');
  assert.deepEqual(munitionsOf({ id: 'none' }), {});
});

test('what the data gives: drag by Mach (its table, held at its ends), slowing, penetration by range', () => {
  const M = munition(RIG, 'apfsds');
  assert.equal(dragArea(M).toFixed(7), (Math.PI * 0.0135 ** 2).toFixed(7), 'its calibre’s disc');
  assert.equal(dragCd(M, 0.5), 0.45);
  assert.equal(dragCd(M, 2), (0.45 + 0.32) / 2);
  assert.equal(dragCd(M, 9), 0.28);
  assert.equal(dragCd(munition(RIG, 'heat'), 3), 0.35, 'its one cd');
  const a = dragDecel(M, 1650);
  assert.ok(Math.abs(a - (0.5 * 1.225 * dragCd(M, 1650 / 343) * dragArea(M) * 1650 ** 2) / 4.6) < 1e-9);
  assert.ok(dragDecel(M, 1650, 1000, 1500) > a * 100, 'in water');
  assert.equal(penetrationAt(M, 0), 700);
  assert.equal(penetrationAt(M, 1000), 650);
  assert.equal(penetrationAt(M, 9000), 520);
  assert.equal(penetrationAt(munition(RIG, 'heat'), 3000), 450, 'heat: the same at any range');
  assert.equal(penetrationAt(munition(RIG, 'tow')), 0);
});
