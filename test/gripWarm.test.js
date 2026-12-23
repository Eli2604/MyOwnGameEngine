// The finger grip warmed while the page loads (FEAT-202, WP-H): the mesh grip's solve run once on a made-up handle, so
// play has no hitch on the first real grip (~230 ms cold in a loading page).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { builtinRigFile } from '../src/rig/rigFiles.js';
import { warmGripSolve, warmGripSoon, DETAIL_COST } from '../src/operator/figureDetail.js';

test('the grip solve warmed: both hands closed on a handle, nothing kept, once a rig', () => {
  const rig = builtinRigFile('human').rigs.human;
  const g0 = DETAIL_COST.grips;
  const W = warmGripSolve(rig);
  assert.ok(W, 'warmed');
  assert.equal(W.digits, 10, 'five digits a hand, both hands');
  assert.ok(W.touched >= 6, `the handle is where the fingers close: most digits touch it (${W.touched})`);
  assert.ok(W.ms >= 0 && DETAIL_COST.warmMs >= W.ms);
  assert.equal(DETAIL_COST.grips, g0, 'not counted as a grip of play');
  assert.equal(warmGripSolve(rig), W, 'once a rig: the second call does nothing');
  assert.equal(warmGripSolve(null), null);
});

test('warmGripSoon is a browser\'s only (node: nothing scheduled)', () => {
  assert.equal(typeof window, 'undefined');
  assert.equal(warmGripSoon(), undefined);
});
