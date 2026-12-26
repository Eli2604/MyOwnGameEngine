/**
 * The films held to their golden recordings (PLAN3 HE): each beat of the intro, of the office raid and of the spell hall (FEAT-244) jumped to
 * and played to its end, the same marks at the same times and every 5 s the same cast, camera and ships as the
 * code played them before its hooks became the film script's generic actions (test/filmGolden.mjs recorded
 * test/fixtures/filmGolden.json from the old code).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playBeat, FILMS, readGolden } from './filmGolden.mjs';

const G = readGolden();
for (const [film, beats] of Object.entries(FILMS)) {
  for (const beat of beats) {
    test(`the ${film}'s ${beat} plays as the code played it (its marks, its cast, camera and ships every 5 s)`, async () => {
      const want = G[film]?.[beat];
      assert.ok(want, `${film} ${beat}: recorded`);
      const got = JSON.parse(JSON.stringify(await playBeat(film, beat))); // (as the file has it: -0 is 0)
      assert.deepEqual(got.log, want.log, 'the same marks at the same times');
      assert.deepEqual(got.samples, want.samples, 'the cast, the camera and the ships where they were');
      if (want.casts) assert.deepEqual(got.casts, want.casts, 'the same spells cast, when, and whether they were');
    });
  }
}
