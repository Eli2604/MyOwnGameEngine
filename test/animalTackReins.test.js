// WP-TACKREINS (FEAT-461, FEAT-465; triage 859): a horse led on foot by its reins in its handler's hand, the reins to the
// rider's posed hands at the close rung (the fixed point further off), a dog placed with its lead at heel with a man of its
// side holding it (else tied to the nearest post, else trailing).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TACK, leadMode, handOf, posedHand, reinHand, ledOffset, seekHandler, stepAnimalTack, tackLineOf, anchorOf } from '../src/sim/animalTack.js';
import { pointOf } from '../src/sim/lines.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const near = (a, b, eps = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) < eps);

test('WP-TACKREINS: the rules hold the new numbers', () => {
  assert.ok(TACK.hand.posed && Number.isFinite(TACK.hand.posed.rung) && TACK.hand.posed.grip > 0 && TACK.hand.posed.stale > 0);
  const R = TACK.lines.reins;
  assert.ok(R.hold > 0 && R.hold < R.length / 2, 'each rein held short of the middle: a bight between the hands');
  assert.ok(R.handGap > 0 && R.led.lat > 0 && R.led.back > 0);
  assert.ok(TACK.seek.every > 0 && TACK.seek.near > 0 && TACK.seek.postNear > 0);
});

test('WP-TACKREINS: a horse led on foot has its reins in its handler\'s hand, not on its neck', () => {
  const man = { p: [0, 0, 0], yaw: 0, name: 'Groom' };
  const horse = { species: 'horse', size: 1, p: [-1.2, 0, -0.9], yaw: 0, tack: true, handler: man, heelSide: 'left' };
  assert.equal(leadMode(horse), 'hand', 'led: in his hand');
  const O = ledOffset(horse);
  assert.ok(O && Math.abs(O.lat - TACK.lines.reins.led.lat) < 1e-9 && Math.abs(O.back - TACK.lines.reins.led.back) < 1e-9, 'at his shoulder');
  assert.equal(TACK.kinds.horse.ledSide, 'right');
  assert.equal(O.side, 'right', 'led from its left: the horse at his right, whatever his companion side');
  // (loose: on its neck still; no handler: on its neck; ridden: the rider's)
  assert.equal(leadMode({ ...horse, gear: { tack: ['saddle', 'bridle', 'reins'], lead: 'loose' } }), 'rest');
  assert.equal(leadMode({ ...horse, handler: null }), 'rest');
  assert.equal(ledOffset({ ...horse, handler: null }), null, 'not led: a big beast\'s heel');
  assert.equal(leadMode({ ...horse, rider: { p: [1.2, 1.5, -0.9] } }), 'rider');
  const w = { dogs: [], animals: [horse], enemies: [man], eye: [0, 1.7, -3], time: 0 };
  stepAnimalTack({ world: w }, 1 / 60);
  const L = tackLineOf(horse);
  assert.ok(L && L.mode === 'hand' && horse.tackLine === 'hand', 'a line in his hand');
  const mid = L.N.pins.get(pointOf(L.N, TACK.lines.reins.length / 2));
  assert.ok(mid && mid.kind === 'hand', 'the reins\' middle pinned to his hand');
  assert.ok(near(mid.at(), handOf(man, 'right', 0)), 'his right hand (the horse on his right)');
  assert.ok(man.tackHold >= w.time, 'marked as holding a line (his renderer poses his hands for it)');
  // (both bits pinned: the first point and the last, the right one by the line's length: 'end' was no point before)
  assert.equal(L.N.pins.get(0)?.kind, 'snag');
  assert.equal(L.N.pins.get(L.N.n - 1)?.kind, 'snag', 'the right rein\'s bit pinned');
  assert.ok(![...L.N.pins.keys()].some((k) => Number.isNaN(k)), 'no pin at no point');
});

test('WP-TACKREINS: a followed horse led by its reins walks at its handler\'s shoulder (sim/animals.js followStep)', () => {
  const src = read('src/sim/animals.js');
  assert.match(src, /const O = ledOffset\(a\) \?\? heelOffset\(a\.species\);/);
  assert.match(src, /heelSpot\(h, O\.side \?\? a\.heelSide, O\.lat, O\.back\)/);
});

test('WP-TACKREINS: each rein to the rider\'s posed hand while fresh, else the fixed point across the withers', () => {
  const rider = { p: [0, 1.5, 0], yaw: 0 };
  const horse = { species: 'horse', size: 1, p: [0, 0, 0], yaw: 0, tack: true, rider };
  const H = anchorOf(horse, 'hands');
  const gap = TACK.lines.reins.handGap;
  // (none posed: the fixed point, half the gap out each side; its left +x)
  assert.ok(near(reinHand(horse, 'left', 0), [H[0] + gap / 2, H[1], H[2]]));
  assert.ok(near(reinHand(horse, 'right', 0), [H[0] - gap / 2, H[1], H[2]]));
  // (posed at the close rung: his hands)
  rider.handPose = { L: [0.2, 2, 0.5], R: [-0.2, 2, 0.5], t: 10 };
  assert.deepEqual(reinHand(horse, 'left', 10.1), [0.2, 2, 0.5]);
  assert.deepEqual(reinHand(horse, 'right', 10.1), [-0.2, 2, 0.5]);
  assert.deepEqual(posedHand(rider, 'right', 10), [-0.2, 2, 0.5]);
  // (stale: its renderer stopped posing him, he went past the close rung)
  assert.equal(posedHand(rider, 'left', 10 + TACK.hand.posed.stale + 0.1), null);
  assert.ok(near(reinHand(horse, 'left', 20), [H[0] + gap / 2, H[1], H[2]]), 'stale: the fixed point again');
  // (the line: each rein pinned hold m from its bit to the hand on its side)
  const w = { dogs: [], animals: [horse], eye: [0, 1.7, -3], time: 10 };
  stepAnimalTack({ world: w }, 1 / 60);
  const L = tackLineOf(horse);
  assert.equal(L?.mode, 'rider');
  const R = TACK.lines.reins;
  const pl = L.N.pins.get(pointOf(L.N, R.hold)), pr = L.N.pins.get(pointOf(L.N, R.length - R.hold));
  assert.ok(pl?.kind === 'hand' && pr?.kind === 'hand', 'two hands');
  assert.deepEqual(pl.at(), [0.2, 2, 0.5]);
  assert.deepEqual(pr.at(), [-0.2, 2, 0.5]);
  assert.ok(!L.N.pins.has(pointOf(L.N, R.length / 2)) || R.length / 2 === R.hold, 'not the middle any more: the bight hangs');
  assert.ok(rider.tackHold >= w.time, 'the rider marked: his hands posed for it');
});

test('WP-TACKREINS: a dog\'s lead to its handler\'s posed hand while fresh', () => {
  const man = { p: [0, 0, 0], yaw: 0, handPose: { L: [0.3, 0.9, 0.2], R: [-0.3, 0.9, 0.2], t: 5 } };
  assert.deepEqual(handOf(man, 'left', 5.2), [0.3, 0.9, 0.2]);
  const est = handOf(man, 'left', 9);
  assert.ok(near(est, [TACK.hand.side, TACK.hand.up, TACK.hand.fwd]), 'stale: the rules\' estimate by his side');
});

test('WP-TACKREINS: a dog placed with its lead and default params starts at heel, its lead in the nearest man\'s hand', async () => {
  const dogModel = (await import('../src/models/fileModel.js')).fileModel('dog');
  const D = dogModel.build({ breed: 'shepherd', kit: 'collar, leash' }).dogs[0];
  assert.equal(D.mode, 'heel');
  assert.equal(D.unit, null, 'no squad: no handler of its own');
  D.p = [3, 0, 3];
  const far = { p: [40, 0, 0], yaw: 0, side: 'red' };
  const blue = { p: [3.5, 0, 3], yaw: 0, side: 'blue' };
  const man = { p: [5, 0, 5], yaw: Math.PI / 2, side: 'red' };
  const w = { dogs: [D], animals: [], enemies: [far, blue, man], eye: [3, 1.7, 0], time: 0 };
  stepAnimalTack({ world: w }, 1 / 60);
  assert.equal(D.handler, man, 'the nearest man of its side (not the other side\'s, not the far one)');
  assert.equal(D.heelSide, 'left');
  const dd = Math.hypot(D.p[0] - man.p[0], D.p[2] - man.p[2]);
  assert.ok(dd < 1.5, 'it starts at his heel');
  assert.equal(leadMode(D), 'hand');
  assert.equal(tackLineOf(D)?.mode, 'hand', 'its lead held');
  const N = tackLineOf(D).N;
  assert.equal(N.pins.get(N.n - 1)?.kind, 'hand', 'its far end in his hand');
  assert.ok(man.tackHold >= 0);
});

test('WP-TACKREINS: no one near: tied to the nearest post; no post: trailing; a man who comes near takes it', async () => {
  const dogModel = (await import('../src/models/fileModel.js')).fileModel('dog');
  const D = dogModel.build({ breed: 'labrador', kit: 'collar, leash' }).dogs[0];
  D.p = [0, 0, 0];
  const w = { dogs: [D], animals: [], enemies: [], tiePosts: [[4, 0.62, 0], [30, 0.62, 0]], time: 0 };
  assert.equal(seekHandler(w, D), false);
  assert.ok(D.tieAuto && near(D.tie, [4, 0.62, 0]), 'the nearest post within reach');
  assert.equal(leadMode(D), 'post');
  // (a man of its side comes near later: he takes it, untied)
  const man = { p: [2, 0, 1], yaw: 0, side: 'red' };
  w.enemies.push(man);
  w.time = TACK.seek.every + 0.1;
  assert.equal(seekHandler(w, D), true);
  assert.equal(D.handler, man);
  assert.equal(D.tie, null);
  assert.equal(leadMode(D), 'hand');
  // (no one, no post: trailing)
  const D2 = dogModel.build({ breed: 'husky', kit: 'collar, leash' }).dogs[0];
  D2.p = [0, 0, 0];
  seekHandler({ dogs: [D2], animals: [], enemies: [], time: 0 }, D2);
  assert.equal(leadMode(D2), 'loose');
  // (a squad's dog, a pet, a companion, one with no leash: left as they are)
  for (const extra of [{ unit: 'Alpha' }, { mode: 'pet' }, { companion: true }, { gear: { tack: ['collar'] } }]) {
    const d = { ...dogModel.build({ breed: 'husky', kit: 'collar, leash' }).dogs[0], p: [0, 0, 0], ...extra };
    seekHandler({ dogs: [d], animals: [], enemies: [{ p: [1, 0, 0], yaw: 0, side: 'red' }], time: 0 }, d);
    assert.ok(!d.handler, JSON.stringify(extra));
  }
});

test('WP-TACKREINS: the renderer poses the holder\'s hands at the close rung only', async () => {
  const THREE = await import('three');
  const { publishHands } = await import('../src/render/animalTack.js');
  const root = new THREE.Group();
  const mk = (x) => {
    const fore = new THREE.Object3D(), hand = new THREE.Object3D();
    fore.position.set(x, 1.0, 0);
    hand.position.set(0, -0.26, 0);
    fore.add(hand);
    root.add(fore);
    return { fore, hand };
  };
  const L = mk(0.25), R = mk(-0.25);
  root.updateMatrixWorld(true);
  const f = { bones: { handL: L.hand, handR: R.hand, foreArmL: L.fore, foreArmR: R.fore } };
  const m = { tackHold: 3 };
  publishHands(f, m, { rung: 0, now: 2 });
  assert.ok(m.handPose && m.handPose.t === 2);
  const g = TACK.hand.posed.grip;
  assert.ok(near(m.handPose.L, [0.25, 1.0 - 0.26 - g, 0], 1e-5), 'the grip past the wrist along the forearm');
  assert.ok(near(m.handPose.R, [-0.25, 1.0 - 0.26 - g, 0], 1e-5));
  publishHands(f, m, { rung: TACK.hand.posed.rung + 1, now: 2 });
  assert.equal(m.handPose, null, 'further off: none (the fixed points)');
  publishHands(f, m, { rung: 0, now: 5 });
  assert.equal(m.handPose, null, 'holding nothing: none');
  assert.match(read('src/render/enemies.js'), /publishHands\(f, e, \{ rung: f\.lodRung/);
});

test('WP-TACKREINS: sim/animalTack.js imports nothing from render, models, editor or ui', () => {
  const src = read('src/sim/animalTack.js');
  for (const m of src.matchAll(/^import .* from '([^']+)'/gm)) assert.ok(!/\/(render|models|editor|ui)\//.test(m[1]), m[1]);
});
