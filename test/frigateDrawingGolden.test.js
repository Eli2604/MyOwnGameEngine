// The frigate against what the old code did (test/frigateDrawingGolden.mjs, test/fixtures/frigateDrawingGolden.json,
// recorded before she is drawn from her library file, FEAT-200, PLAN3 GW): GN's sea battle step for step (on the
// seeded stream: her holes and where, the water in her, each sail's tear, each mast's hits), and her drawing doing
// what it did (shot holes on her planking facing out, a sail torn, shot away and mended, a mast lost), at no more cost.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { frigateDrawing, seaBattle } from './frigateDrawingGolden.mjs';

const GOLD = JSON.parse(readFileSync(new URL('./fixtures/frigateDrawingGolden.json', import.meta.url), 'utf8'));

test('the sea battle as the old code fought it, step for step: the shot, the holes, the sails torn, the masts hit', () => {
  const N = JSON.parse(JSON.stringify(seaBattle()));
  assert.deepEqual(N.events, GOLD.battle.events);
  assert.deepEqual(N.track, GOLD.battle.track);
});

test('her drawing does what it did: the holes on her side facing out, a sail torn, shot away and mended, a mast lost; no dearer', async () => {
  const G = GOLD.drawing, N = await frigateDrawing();
  assert.deepEqual(Object.keys(N.sails), Object.keys(G.sails), 'the same sails');
  for (const id of Object.keys(G.sails)) assert.equal(N.sails[id].nu, G.sails[id].nu, `${id}: its cloth's grid`);
  assert.equal(N.holes.length, G.holes.length);
  N.holes.forEach((h, k) => {
    const g = G.holes[k];
    assert.ok(Math.hypot(h[0] - g[0], h[1] - g[1], h[2] - g[2]) < 0.12, `hole ${k} on her planking`);
    assert.ok(h[3] * g[3] + h[4] * g[4] + h[5] * g[5] > 0.95, `hole ${k} facing out`);
  });
  assert.equal(N.stove, G.stove);
  assert.deepEqual(N.torn, G.torn);
  assert.deepEqual(N.away, G.away);
  assert.deepEqual(N.mastLost.stumps, G.mastLost.stumps);
  assert.ok(N.mastLost.trisDrop > 0, 'the mast gone from the drawing');
  assert.deepEqual(N.box, G.box);
  // (one call more than the old code at each level: the great cabin's windows in a glass of their own, lit by their
  // piece light schedule at night (ships/parts/frigate-cabin-light, shipCabinGlass, 2026-12-19); the rest no dearer)
  const CABIN_GLASS = 1;
  N.levels.forEach((L, k) => {
    assert.ok(L.calls <= G.levels[k].calls + CABIN_GLASS, `level ${k}: ${L.calls} draw calls (${G.levels[k].calls} + ${CABIN_GLASS})`);
    assert.ok(L.tris <= G.levels[k].tris * 1.1, `level ${k}: ${L.tris} triangles (${G.levels[k].tris})`);
  });
});
