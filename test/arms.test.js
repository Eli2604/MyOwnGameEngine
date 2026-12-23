import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PlayerArms } from '../src/player/arms.js';
import { viewModeOf, VIEW_MODES, nextView } from '../src/player/view/viewMode.js';
import { defaults, load, ACTIONS } from '../src/ui/settings.js';

/** A seeded random, the same in both runs. */
function seeded(seed = 7) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/**
 * A script of controls over 12 s: aim, fire a string, reload tactically, fire it dry, reload
 * empty, scope in a step, hold the breath, step out, crouch, prone.
 */
function script(t) {
  const i = {};
  i.canFire = true;
  i.stance = { moving: t > 9 && t < 10, running: t > 9.5 && t < 10, crouch: t > 10.5, prone: t > 11.2 };
  i.aim = (t > 0.2 && t < 3) || (t > 7.5 && t < 9);
  i.trigger = (t > 0.5 && t < 1.2) || (t > 4.4 && t < 7);
  i.reload = Math.abs(t - 2) < 0.009 || Math.abs(t - 7.1) < 0.009;
  i.holdBreath = t > 8 && t < 8.8;
  return i;
}
function play(view) {
  const a = new PlayerArms({ primary: 'rifle', mags: 3, attach: { optic: 'scope', muzzle: 'suppressor', under: 'gl', glRounds: 2 } }, { view });
  const rand = seeded();
  const log = [];
  const dt = 1 / 100;
  for (let k = 0; k < 1200; k++) {
    const t = k * dt;
    if (k === 760) a.zoomStep(1);
    const ev = a.step(dt, t, script(t), rand);
    for (const e of ev) log.push([+t.toFixed(2), e.type, e.offset ? e.offset.map((v) => +v.toFixed(6)) : null, e.rounds ?? null, e.kept ?? null]);
  }
  // the launcher: to it, fire, load, back
  a.toggleGL();
  const g1 = a.step(dt, 12, { trigger: true, canFire: true }, rand);
  a.step(dt, 12.01, { canFire: true }, rand);
  a.step(dt, 12.02, { reload: true, canFire: true }, rand);
  const g2 = a.step(dt, 20, { canFire: true }, rand);
  for (const e of [...g1, ...g2]) log.push([e.type]);
  return { log, snap: a.snapshot(), fx: a.fx };
}

test('the same actions give the same results in first and in third person', () => {
  const A = play('first'), B = play('third');
  assert.deepEqual(A.log, B.log, 'every event, at the same time, the same way');
  assert.deepEqual(A.snap, B.snap, 'the same state after');
  // and the script did what it says: shots, a tactical reload keeping the part-used magazine, a dry reload
  const shots = A.log.filter((e) => e[1] === 'shot').length;
  assert.ok(shots > 30, `${shots} rounds`);
  const outs = A.log.filter((e) => e[1] === 'magOut');
  assert.equal(outs.length, 2);
  assert.equal(outs[0][4], true, 'the first reload: tactical, the part-used magazine kept');
  assert.equal(outs[1][4], false, 'the second: dry, the empty one dropped');
  assert.ok(A.log.some((e) => e[1] === 'bolt'), 'the bolt worked after the dry one');
  assert.ok(A.log.some((e) => e[0] === 'gl') && A.log.some((e) => e[0] === 'glLoaded'));
  assert.equal(A.snap.zoom, 8);
  assert.ok(A.fx.suppressed);
});

test('no shot while reloading; the aim drops while reloading; the hip scatters more than the sight', () => {
  const a = new PlayerArms({ primary: 'rifle', mags: 2 });
  a.step(0.01, 0, { reload: true, canFire: true });
  assert.ok(a.gun.reload === null, 'a full magazine: nothing to reload');
  for (let i = 0; i < 10; i++) a.step(0.01, 0.01 * i, { trigger: true, canFire: true });
  const ev = a.step(0.01, 0.2, { reload: true, aim: true, canFire: true });
  assert.ok(ev.some((e) => e.type === 'reloadStart'));
  let blocked = true;
  for (let t = 0.21; t < 1.5; t += 0.01) if (a.step(0.01, t, { trigger: true, aim: true, canFire: true }).some((e) => e.type === 'shot')) blocked = false;
  assert.ok(blocked, 'held back while reloading');
  assert.ok(a.aimK < 0.1, 'the sight comes down to reload');
  const hip = new PlayerArms({ primary: 'rifle' }), aimed = new PlayerArms({ primary: 'rifle' });
  aimed.aimK = 1;
  const spread = (p) => {
    let s = 0;
    for (let i = 0; i < 200; i++) s += Math.hypot(...p.offset());
    return s / 200;
  };
  assert.ok(spread(hip) > spread(aimed) * 3);
});

test('first or third person is a setting (the menu) and a key, H or F6', () => {
  assert.deepEqual(VIEW_MODES, ['first', 'third']);
  assert.equal(defaults().game.view, 'first');
  const st = { getItem: () => JSON.stringify({ game: { view: 'third' } }) };
  assert.equal(load(st).game.view, 'third');
  assert.equal(load({ getItem: () => JSON.stringify({ game: { view: 'sideways' } }) }).game.view, 'first');
  assert.equal(viewModeOf({ game: { view: 'third' } }), 'third');
  assert.equal(nextView('first'), 'third');
  const view = ACTIONS.find((a) => a.id === 'view');
  assert.deepEqual(view.keys, ['KeyH', 'F6']);
  assert.ok(ACTIONS.find((a) => a.id === 'bulletCam') && ACTIONS.find((a) => a.id === 'followCam'));
});
