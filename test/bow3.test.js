// WP-BOW3 (FEAT-216): the draw hand a fist hooked on the string (the human rig's pose bowString close up, a plain fist
// further: the bow's draw.handRung); on the move the bow stays in his hand, onto his back only by its clip (bowStow) once
// he stands; the soldier's shot on the bow's clips (bowTake, bowDraw), the arrow away at the loose from the string's nock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { OperatorFigure } from '../src/operator/rig.js';
import { assets } from './opAssets.js';
import { fullKit, PRIMARY } from '../src/ai/loadout.js';
import { rigFile } from '../src/rig/rigFiles.js';
import { poseCurl, normalizeDetail } from '../src/rig/rigDetail.js';
import { handPoseOf } from '../src/operator/figureDetail.js';
import { BOW, bowTimes, bowPhase, nockWorld } from '../src/ai/archery.js';
import { drawHandPose, DRAW_POSE, DRAW_POSE_FAR } from '../src/operator/bowRig.js';
import { retune } from '../src/rig/rigTuning.js';
import { gearRigs } from '../src/ai/gearRigs.js';
import { bowShotTurn } from '../src/ai/soldier.js';

const FILE = JSON.parse(fs.readFileSync(new URL('../public/examples/rigs/bows.rig.json', import.meta.url), 'utf8'));
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

function figure(kit, clip = 'idle', t = 0.05) {
  const loadout = PRIMARY[kit.primary]?.loadout ?? 'unarmed';
  const fig = new OperatorFigure(assets(), { zones: false, loadout });
  fig.setLoadout(fullKit(undefined, JSON.parse(JSON.stringify(kit))));
  fig.play(clip, { fade: 0, restart: true });
  for (let k = 0; k < Math.round(t / 0.05); k++) fig.update(0.05);
  fig.group.updateMatrixWorld(true);
  return fig;
}

/* ---------------------------------------------------------------- 1. the draw grip: a fist on the string */

test('the human rig\'s draw grip (bowString): a fist hooked on the string, each finger within its joints\' limits', () => {
  const H = normalizeDetail(rigFile('human').rigs.human);
  assert.ok(H.poses?.[DRAW_POSE], 'the pose bowString in human.rig.json');
  const fingers = Object.keys(H.digits).filter((id) => H.digits[id].kind === 'finger' && /R$/.test(id));
  assert.ok(fingers.length >= 4, `the right hand's fingers (${fingers})`);
  for (const id of fingers) {
    const d = H.digits[id];
    const c = poseCurl(H, DRAW_POSE, id, { raw: true });
    const rel = poseCurl(H, 'relaxed', id, { raw: true });
    c.forEach((v, k) => assert.ok(v >= d.min[k] - 1e-9 && v <= d.max[k] + 1e-9, `${id} joint ${k} in its limits`));
    // (closed: each finger's middle joint as a fist's, far past the relaxed hand's two-finger hook)
    assert.ok(c[1] >= 1.4, `${id}'s middle joint closed (${c[1]})`);
    assert.ok(c.reduce((a, b) => a + b, 0) > rel.reduce((a, b) => a + b, 0) + 1, `${id} curled well past relaxed`);
  }
});

test('the draw hand\'s pose by his rung: the draw grip at draw.handRung or closer, a plain fist further, none off the string', () => {
  const tu = FILE.rigs.bow.tuning;
  assert.equal(BOW.handRung, tu['draw.handRung'].value, 'from the bow\'s rig file');
  const fig = { sword: { userData: { bow: { onString: true } } } };
  assert.equal(drawHandPose(fig, 0), BOW.handRung >= 0 ? DRAW_POSE : DRAW_POSE_FAR);
  assert.equal(drawHandPose(fig, BOW.handRung + 1), DRAW_POSE_FAR);
  assert.equal(drawHandPose({ sword: { userData: { bow: { onString: false } } } }, 0), null);
  assert.equal(drawHandPose({}, 0), null);
  // (an edit of the file's rung: the near rung gets it too)
  const ref = gearRigs('weapon').find((r) => r.id === 'bow');
  const table = JSON.parse(JSON.stringify(tu));
  table['draw.handRung'].value = 1;
  retune(`${ref.file}#bow`, table);
  try {
    assert.equal(drawHandPose(fig, 1), DRAW_POSE);
    assert.equal(drawHandPose(fig, 2), DRAW_POSE_FAR);
  } finally {
    retune(`${ref.file}#bow`, tu);
  }
});

test('the archer\'s right hand: the draw grip on the string from the nock to the loose (close up), a fist at the near rung, not after the loose', () => {
  const fig = figure({ primary: 'bow' });
  // (his hands as the detail sees them at a rung: the figure itself left as it is, no detail made in node)
  const at = (rung) => handPoseOf(Object.assign(Object.create(fig), { detail: true, rung }), 'R');
  const T = bowTimes(), dt = 1 / 30;
  fig.play('bowTake');
  for (let t = 0; t < T.take; t += dt) fig.update(dt);
  fig.play('bowDraw');
  let onFull = null, after = null, near = null;
  for (let k = 0; k < Math.round(T.shot / dt) - 1; k++) {
    fig.update(dt);
    const ph = bowPhase(fig.current.time);
    if (ph.draw === 1 && !ph.loosed && !onFull) {
      onFull = at(0);
      near = at(1);
    }
    if (ph.loosed && ph.since > 0.1) after = at(0);
  }
  assert.equal(onFull, DRAW_POSE, 'the draw grip at full draw, close up');
  assert.equal(near, DRAW_POSE_FAR, 'a plain fist at the near rung');
  assert.notEqual(after, DRAW_POSE, 'not after the loose');
});

/* ---------------------------------------------------------------- 2. on the move: in his hand, onto his back by its clip */

test('on the move the bow stays in his hand past draw.stowAfter; standing, it goes onto his back by the stow clip', () => {
  const fig = figure({ primary: 'bow' });
  const B = fig.bones, bow = fig.sword, S = bow.userData.bow;
  const T = bowTimes(), dt = 1 / 30;
  fig.play('bowTake');
  for (let t = 0; t < T.take + 0.05; t += dt) fig.update(dt);
  fig.play('bowDraw');
  for (let t = 0; t < T.shot + 0.1; t += dt) fig.update(dt);
  assert.equal(bow.parent, B.handL, 'in his hand after the shot');
  fig.play('walk', { fade: 0.1 });
  for (let t = 0; t < BOW.stowAfter + 2; t += dt) {
    fig.update(dt);
    assert.equal(bow.parent, B.handL, `in his hand while he walks (${t.toFixed(2)} s, ${fig.shown})`);
    assert.equal(S.at, 'hand');
  }
  fig.play('run', { fade: 0.1 });
  for (let t = 0; t < 1; t += dt) fig.update(dt);
  assert.equal(bow.parent, B.handL, 'and while he runs');
  // (he stops: the stow clip puts it on his back)
  fig.play('idle', { fade: 0.1 });
  const seen = new Set();
  for (let t = 0; t < T.stow + 0.6; t += dt) {
    fig.update(dt);
    seen.add(fig.shown);
  }
  assert.ok(seen.has('bowStow'), `the stow clip played (${[...seen]})`);
  assert.equal(bow.parent, B.chest, 'on his back');
});

test('a take while the bow is still in his hand (he walked on with it): it never leaves the hand', () => {
  const fig = figure({ primary: 'bow' });
  const B = fig.bones, bow = fig.sword;
  const T = bowTimes(), dt = 1 / 30;
  fig.play('bowTake');
  for (let t = 0; t < T.take + 0.05; t += dt) fig.update(dt);
  fig.play('walk', { fade: 0.1 });
  for (let t = 0; t < BOW.stowAfter + 0.5; t += dt) fig.update(dt);
  assert.equal(bow.parent, B.handL);
  fig.play('bowTake');
  for (let t = 0; t < T.take; t += dt) {
    fig.update(dt);
    assert.equal(bow.parent, B.handL, `in his hand through the take (${t.toFixed(2)} s)`);
  }
});

/* ---------------------------------------------------------------- 3. the soldier's shot on the clips */

function fakeSquad() {
  const sq = {
    time: 0,
    shots: [],
    anims: [],
    setAnim(m, a, dur) {
      if (m.anim !== a || dur) sq.anims.push([sq.time, a]);
      m.anim = a;
      m.animUntil = dur ? sq.time + dur : 0;
    },
    busy: (m) => m.animUntil > sq.time,
    face(m, p) {
      m.yaw = Math.atan2(p[0] - m.p[0], p[2] - m.p[2]);
    },
    host: { loose: (m, h, kind) => sq.shots.push({ t: sq.time, kind, h, anim: m.anim, from: nockWorld(m) }) },
  };
  return sq;
}

test('the soldier\'s bow: taken, then nocked, drawn, held and loosed on the clips; the arrow away at the loose, not as the shot starts', () => {
  const sq = fakeSquad();
  const m = { p: [0, 0, 0], yaw: 0, kit: { primary: 'bow' } };
  const h = { p: [0, 0, 20] };
  const T = bowTimes(), dt = 0.02;
  for (; sq.time < 12; sq.time += dt) bowShotTurn(sq, m, h, sq.time, dt);
  assert.equal(sq.anims[0][1], 'bowTake', 'the bow off his back first');
  const draws = sq.anims.filter((a) => a[1] === 'bowDraw');
  assert.ok(draws.length >= 2, `shots drawn (${sq.anims.map((a) => a[1])})`);
  assert.ok(Math.abs(draws[0][0] - T.take) <= dt + 1e-9, `the draw after the take (${draws[0][0]})`);
  assert.equal(sq.anims.filter((a) => a[1] === 'bowTake').length, 1, 'taken once: in his hand for the next');
  assert.ok(sq.shots.length >= 2);
  for (const s of sq.shots) assert.equal(s.kind, 'arrow');
  // (each arrow at its shot's loose: the draw's start and the release)
  sq.shots.forEach((s, i) => assert.ok(Math.abs(s.t - (draws[i][0] + T.release)) <= dt + 1e-9, `arrow ${i} at the loose (${s.t.toFixed(2)} vs ${(draws[i][0] + T.release).toFixed(2)})`));
  assert.ok(Math.abs(m.loosedAt - sq.shots.at(-1).t) < 1e-9, 'm.loosedAt the loose\'s time');
  for (let i = 1; i < sq.shots.length; i++) assert.ok(sq.shots[i].t - sq.shots[i - 1].t >= BOW.every - 1e-9, 'no more often than draw.every');
  // (from the string's nock under his jaw, facing the target)
  assert.ok(sq.shots[0].from[1] > 1.3 && sq.shots[0].from[2] > 0, `from the nock (${sq.shots[0].from})`);
});

test('the soldier\'s shot: an arrow not loosed when another clip took over his draw; the sim\'s loose from the nock; no instant shootBow', () => {
  const sq = fakeSquad();
  const m = { p: [0, 0, 0], yaw: 0, kit: { primary: 'bow' }, bowHeldUntil: 99 };
  const h = { p: [0, 0, 20] };
  const T = bowTimes(), dt = 0.02;
  bowShotTurn(sq, m, h, 0, dt);
  assert.equal(m.anim, 'bowDraw', 'in his hand: straight to the draw');
  m.anim = 'flinch';
  for (sq.time = dt; sq.time < T.shot + 0.1; sq.time += dt) bowShotTurn(sq, m, h, sq.time, dt);
  assert.equal(sq.shots.length, 0, 'no arrow from a draw cut off');
  const soldier = read('../src/ai/soldier.js');
  assert.ok(!/'shootBow', 0\.8/.test(soldier), 'no instant shootBow clip');
  assert.ok(/prim === 'bow'[\s\S]{0,120}bowShotTurn/.test(soldier), 'swordFight hands the bow to bowShotTurn');
  assert.ok(/kind === 'arrow' && e\.kit\?\.primary === 'bow' \? nockWorld\(e\)/.test(read('../src/sim/simulation.js')), 'the sim\'s loose from the nock');
});
