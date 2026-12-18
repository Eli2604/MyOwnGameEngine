import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runIntro, makeNodeStage } from '../src/intro/introStage.js';
import { INTRO_SCRIPT, NIGHT_PASSENGERS, BROW_SHOT, CAST } from '../src/intro/introScript.js';
import { DOCK_PLACE } from '../src/intro/introScript.js';
import { innerHalf, railY, DECK_Y } from '../src/ship/frigateLayout.js';

/** Jump as the browser's console does (src/intro/introPlayer.js jump): its setup, then `at` s of it played. */
function jumpTo(I, stage, id, at) {
  I.jump(id);
  for (let t = 0; t < at && !I.done; t += 0.2) {
    I.update(0.2);
    stage.sim(stage.current()).step(0.2);
  }
}

test('jumping back to the docks after she sailed: her berth, the talk again, the papers shot (not the departure)', () => {
  const stage = makeNodeStage();
  // the film played into the night (the docks and her departure behind it)
  const { I } = runIntro({ until: 'night', stage });
  const F = I.ours();
  assert.notEqual(F.mode, 'berth', 'under way');
  jumpTo(I, stage, 'dock', 30.6);
  assert.equal(I.beat.id, 'dock', 'still the dock beat');
  assert.equal(stage.current(), DOCK_PLACE);
  assert.equal(F.mode, 'berth', 'back in her berth');
  assert.ok(Math.hypot(F.ship.body.X - F.berth.x, F.ship.body.Z - F.berth.z) < 1.5, 'over her berth');
  assert.ok(!I.saw('agreed') && !I.saw('passengersAboard'), 'the talk not over yet');
  const f = I.frame(0.2);
  assert.equal(f.shot, 'the captain, his papers');
  assert.ok(f.pos && f.target && f.black < 1);
  // and on to the brow: the passengers going up it, in their order
  jumpTo(I, stage, 'dock', 52);
  assert.equal(I.beat.id, 'dock');
  assert.equal(I.frame(0.2).shot, 'the brow');
});

test("the brow's camera stands in air aboard with a clear view down the brow, its fill light by it", () => {
  const stage = makeNodeStage();
  const { I } = runIntro({ until: 'departure', stage, maxT: 47.5 });
  assert.equal(I.beat.id, 'dock');
  const w = stage.sim(DOCK_PLACE).world;
  const at = (p) => {
    const ix = Math.floor(p[0] / w.h), iy = Math.floor(p[1] / w.h), iz = Math.floor(p[2] / w.h);
    if (ix < 0 || iy < 0 || iz < 0 || ix >= w.nx || iy >= w.ny || iz >= w.nz) return 0;
    return w.mat[w.idx(ix, iy, iz)];
  };
  const f = I.frame(0.2);
  assert.equal(f.shot, 'the brow');
  assert.equal(at(f.pos), 0, `the camera in air: ${f.pos.map((v) => v.toFixed(1))}`);
  // (nothing solid between it and the brow's foot: her bulwark and the quay's edge are under its line)
  for (let t = 0; t <= 0.92; t += 0.02) assert.equal(at(f.pos.map((c, i) => c + (f.target[i] - c) * t)), 0, `clear at ${t.toFixed(2)}`);
  assert.ok(f.light && f.light.intensity > 0 && Math.hypot(...f.light.pos.map((v, i) => v - f.pos[i])) < 8, 'a fill by the camera');
  assert.ok(BROW_SHOT.pos[1] > DECK_Y.gangway + 1.5 && Math.abs(BROW_SHOT.pos[2]) < innerHalf(BROW_SHOT.pos[0], 7), 'aboard, in from her side');
});

test("the night's passengers: the camera aboard, forward of them and looking into their faces, a lantern by them", () => {
  const sh = INTRO_SCRIPT.beats.find((B) => B.id === 'night').shots.find((s) => s.name === 'the passengers');
  const [x, y, z] = NIGHT_PASSENGERS.pos;
  assert.ok(y > DECK_Y.quarterdeck + 1.2 && y > railY(x) + 0.3, 'over her deck and her rail');
  assert.ok(Math.abs(z) < innerHalf(x, railY(x)) - 0.2, 'in from her side');
  assert.ok(sh.light && sh.light.intensity > 0, 'a lantern');
  // each passenger in front of the camera (within its view) and facing it more than away from it
  const look = NIGHT_PASSENGERS.look;
  const fwd = [look[0] - x, look[2] - z];
  const lf = Math.hypot(...fwd);
  for (const id of ['merchant', 'clerk', 'player', 'parson', 'lad']) {
    const q = CAST[id].aboard;
    const to = [q[0] - x, q[2] - z];
    const cos = (to[0] * fwd[0] + to[1] * fwd[1]) / (Math.hypot(...to) * lf);
    assert.ok(cos > Math.cos((32 * Math.PI) / 180), `${id} in the frame (${cos.toFixed(2)})`);
    // (the night faces them forward along the rail: allAboard ahead)
    const face = [4, -2.2];
    const back = [-to[0], -to[1]];
    assert.ok(face[0] * back[0] + face[1] * back[1] > 0, `${id} faces the camera`);
  }
});

test('the dark night shots lifted: opened up and lit, still night', () => {
  const B = (id) => INTRO_SCRIPT.beats.find((b) => b.id === id);
  for (const [beat, shot] of [['pirates', 'grapnels'], ['kraken', 'its arms round her']]) {
    const s = B(beat).shots.find((q) => q.name === shot);
    assert.ok(s.lens.exposure > 0.8 && s.lens.exposure < 2.5, `${shot}: opened up`);
    assert.ok(s.light && s.light.intensity > 0, `${shot}: a light`);
  }
  assert.ok(B('pirates').weather.time > 21, 'still night');
});
