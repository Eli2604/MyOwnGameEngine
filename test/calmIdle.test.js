// The calm rest (FEAT-478 stage 3, WP-GOWN3; the user, 2026-12-31: "It rigs but puts the soldier stance on it, instead use
// calm rest position and make it walk"): a person from a picture, and any civilian, stands at rest (arms relaxed at the
// sides, weight even) and walks with loose arms (src/operator/rig.js calmIdle, calmWalk, CALM_AS); a soldier unchanged
// (fists up: the guard; empty-handed: the knife's stance; a sword: its guard).
import test from 'node:test';
import assert from 'node:assert/strict';
import { OperatorFigure, operatorClips, CALM_AS, CALM_HANDS, LABELS } from '../src/operator/rig.js';

const fig = (o) => Object.assign(Object.create(OperatorFigure.prototype), o);

test('a calm figure (a picture\'s person, a civilian): at rest and walking calmly, bare-handed or with nothing held', () => {
  for (const weapon of ['fists', 'none']) {
    const f = fig({ weapon, calm: true });
    assert.equal(f.clipName('idle'), 'calmIdle', weapon);
    assert.equal(f.clipName('walk'), 'calmWalk', weapon);
    // (the kit's own: a blank person's bare hands)
    assert.equal(fig({ weapon, calmKit: true }).clipName('idle'), 'calmIdle', `${weapon}, the person's kit`);
  }
  assert.deepEqual(CALM_AS, { idle: 'calmIdle', walk: 'calmWalk' });
  assert.ok(LABELS.calmIdle && LABELS.calmWalk);
});

test('a soldier unchanged: fists up the guard, empty-handed the knife\'s stance, a sword its guard; calm false or a held weapon wins', () => {
  assert.equal(fig({ weapon: 'fists' }).clipName('idle'), 'guard');
  assert.equal(fig({ weapon: 'none' }).clipName('idle'), 'idle_k');
  assert.equal(fig({ weapon: 'fists', calm: true, sword: { userData: { kind: 'longsword' } } }).clipName('idle'), 'swordGuard');
  assert.equal(fig({ weapon: 'fists', calm: false, calmKit: true }).clipName('idle'), 'guard');
  assert.equal(fig({ weapon: 'rifle', armed: true, calm: true }).clipName('idle'), 'idle', 'a rifle: his own idle');
  // (other clips than rest and walk his own)
  assert.equal(fig({ weapon: 'fists', calm: true }).clipName('run'), fig({ weapon: 'fists' }).clipName('run'));
});

test('the calm clips baked: the rest still but for breathing, the walk a loop of the legs; the hands low at the sides', () => {
  const C = operatorClips();
  const idle = C.calmIdle, walk = C.calmWalk;
  assert.ok(idle && idle.tracks.length > 0, 'calmIdle');
  assert.ok(walk && walk.tracks.length > 0, 'calmWalk');
  assert.ok(walk.duration > 0 && idle.duration > 0);
  assert.ok(walk.tracks.length >= idle.tracks.length * 0.5);
  // (the hands' rest: at the sides, below the hips' height share, mirrored)
  assert.ok(CALM_HANDS.l[1] < 1 && CALM_HANDS.r[1] < 1);
  assert.equal(CALM_HANDS.l[0], -CALM_HANDS.r[0]);
});
