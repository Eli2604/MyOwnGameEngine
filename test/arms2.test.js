// WP-ARMS2 (FEAT-271, FEAT-216): the firearms held by their rig file's hold; the fingers wrapped to each grip's size; a
// swing stopped at another man's shield with a hit; the veteran's crutch and pistol in two hands; the bow drawn to the
// anchor under the jaw, its handle in the left fist, put back on his back by a clip, the quiver at his hip. All by numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { OperatorFigure, P, WEAPON_STYLE, GUN_HOLD, gunPoints, operatorClips } from '../src/operator/rig.js';
import { assets } from './opAssets.js';
import { fullKit, PRIMARY } from '../src/ai/loadout.js';
import { retune, tuningTable, setTuningValue } from '../src/rig/rigTuning.js';
import { rigFile, RIG_FILE_NAMES } from '../src/rig/rigFiles.js';
import { poseCurl, normalizeDetail } from '../src/rig/rigDetail.js';
import { handPoseOf } from '../src/operator/figureDetail.js';
import { SHIELD_STOP, gripOf, shieldShape, shieldDepth, heldPoints, bodyCapsules } from '../src/operator/heldItems.js';
import { exampleAgent, KIT_AGENTS } from '../src/ai/kitAgents.js';
import { BOW, CARRY, bowTimes, bowPhase, anchor, TAKE_GRAB } from '../src/ai/archery.js';
import { fistAxis, QUIVER_ID } from '../src/operator/bowRig.js';
import { loadObjectFiles, objectFileReady } from '../src/render/objectFiles.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const close = (a, b, tol = 1e-9) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol);

/* ---------------------------------------------------------------- 1. the firearms' holds from their rig file */

// (operator/rig.js WEAPON_STYLE and gunPoints as they were in code before WP-ARMS2)
const WAS = {
  style: { rifle: null, carbine: null, shotgun: { lGo: [0.015, 0.008, 0], carry: { wOff: [0, -0.02, 0], wRot: [0.14, 0, 0] }, lean: 0.07, wide: 0.04, muzzle: 0.97 }, mg: { lGo: [-0.07, 0.075, 0.012], carry: { wOff: [0.03, -0.1, 0.04], wRot: [0.1, 0, 0.04] }, lean: 0.1, wide: 0.07, muzzle: 1.1 }, marksman: { lGo: [0.04, 0.02, 0], carry: { wOff: [0, -0.02, 0], wRot: [0.08, 0, 0] }, lean: 0.03, muzzle: 1.25 }, pistol: { lGo: [-0.255, -0.05, -0.012], carry: { wOff: [0.1, 0.08, 0.03], wRot: [0.4, -0.9, 0] }, aOff: [0.15, 0, 0.18], square: 0.75, muzzle: 0.43, oneHand: { run: 1, walk: 1, stairsUp: 1, stairsDown: 1, jump: 1, slide: 1 }, oneHandAim: { leanLeft: [0.34, 1.42, 0.3], leanRight: [-0.1, 1.38, 0.34], sliceLeft: [0.3, 1.3, 0.25], sliceRight: [-0.05, 1.3, 0.3] } }, torch: { carry: { wOff: [0.01, -0.08, 0.04], wRot: [0.2, 0, 0] }, aOff: [0.06, -0.22, 0], aPitch: 0.14, square: 0.3, muzzle: 1 } },
  points: { rifle: { grip: [0.28, -0.078, 0], fore: [0.56, -0.046, 0], muzzle: 1.03 }, carbine: { grip: [0.28, -0.078, 0], fore: [0.56, -0.046, 0], muzzle: 0.84 }, shotgun: { grip: [0.28, -0.078, 0], fore: [0.575, -0.038, 0], muzzle: 0.97 }, mg: { grip: [0.28, -0.078, 0], fore: [0.49, 0.029, 0.012], muzzle: 1.1 }, marksman: { grip: [0.28, -0.078, 0], fore: [0.6, -0.026, 0], muzzle: 1.25 }, pistol: { grip: [0.28, -0.078, 0], fore: [0.305, -0.096, -0.012], muzzle: 0.43 }, torch: { grip: [0.28, -0.078, 0], fore: [0.56, -0.046, 0], muzzle: 1 } },
};
/** Deep-equal with numbers within tol. */
function same(a, b, tol, at = '') {
  if (typeof a === 'number' || typeof b === 'number') return assert.ok(Math.abs(a - b) <= tol, `${at}: ${a} vs ${b}`);
  if (a === null || b === null) return assert.equal(a, b, at);
  if (Array.isArray(a)) return assert.ok(Array.isArray(b) && close(a, b, tol), `${at}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`);
  assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), `${at}: its keys`);
  for (const k of Object.keys(a)) same(a[k], b[k], tol, `${at}.${k}`);
}

test('the firearms\' grips, carry, aim and muzzle from firearms.rig.json (hold.*), as the code had them; no table in rig.js', () => {
  for (const k of Object.keys(WAS.style)) same(WEAPON_STYLE[k], WAS.style[k], 1e-12, k);
  for (const k of Object.keys(WAS.points)) same(gunPoints(k), WAS.points[k], 1e-12, k);
  // (the file has them: each firearm its hold, the flame gun its own rig there)
  const F = rigFile('firearms');
  for (const id of ['pistol', 'rifle', 'carbine', 'marksman', 'shotgun', 'mg', 'flameGun']) for (const k of ['grip', 'fore', 'muzzle']) assert.ok(F.rigs[id].tuning[`hold.${k}`], `${id}: hold.${k}`);
  // (nothing of it left as a literal in the code)
  const src = fs.readFileSync(new URL('../src/operator/rig.js', import.meta.url), 'utf8');
  for (const lit of ['lGo: [-0.255', 'lGo: [0.015', 'lGo: [-0.07', 'leanLeft: [0.34', 'CARBINE_MUZZLE', "=== 'carbine' ? 0.82", "=== 'carbine' ? 0.6"]) assert.ok(!src.includes(lit), `rig.js still has ${lit}`);
  // an edit of the file plays: the pistol's left hand moved, its points follow
  const T0 = tuningTable('firearms#pistol');
  try {
    retune('firearms#pistol', setTuningValue(T0, 'hold.fore', [0.31, -0.1, -0.012]));
    assert.deepEqual(gunPoints('pistol').fore, [0.31, -0.1, -0.012]);
    assert.ok(GUN_HOLD.pistol.fore[0] === 0.31);
  } finally {
    retune('firearms#pistol', T0);
  }
  same(gunPoints('pistol'), WAS.points.pistol, 1e-12, 'pistol after');
});

/* ---------------------------------------------------------------- 2. the fingers wrapped to each grip's size */

function figure(kit, clip = 'idle', t = 0.5) {
  const loadout = PRIMARY[kit.primary]?.loadout ?? 'unarmed';
  const fig = new OperatorFigure(assets(), { zones: false, loadout });
  fig.setLoadout(fullKit(undefined, JSON.parse(JSON.stringify(kit))));
  fig.play(clip, { fade: 0, restart: true });
  for (let k = 0; k < Math.round(t / 0.05); k++) fig.update(0.05);
  fig.group.updateMatrixWorld(true);
  return fig;
}

test('every weapon, shield, tool and the crutch has its grip\'s size; each finger curled round it within its joints\' limits', () => {
  const H = normalizeDetail(rigFile('human').rigs.human);
  const fingers = Object.keys(H.digits).filter((id) => /^(index|middle|ring|pinky|thumb)/i.test(H.digits[id].role ?? id) || H.digits[id].kind === 'finger' || H.digits[id].kind === 'thumb').filter((id) => !/toe/i.test(id) && H.digits[id].kind !== 'toe');
  assert.ok(fingers.length >= 10, `his fingers (${fingers.length})`);
  const total = (r) => fingers.reduce((a, id) => a + poseCurl(H, 'grip', id, { raw: true, radius: r }).reduce((x, y) => x + y, 0), 0);
  let n = 0;
  const radii = new Set();
  for (const f of RIG_FILE_NAMES)
    for (const [id, r] of Object.entries(rigFile(f)?.rigs ?? {})) {
      if (!['weapon', 'shield', 'wand', 'heldTool', 'heldGun'].includes(r.gear) || id === 'tools') continue;
      assert.ok(r.grip?.radius > 0.004 && r.grip.radius < 0.04, `${f}#${id}: its grip's radius (${r.grip?.radius})`);
      radii.add(r.grip.radius);
      for (const d of fingers) {
        const c = poseCurl(H, 'grip', d, { raw: true, radius: r.grip.radius });
        const D = H.digits[d];
        c.forEach((v, k) => assert.ok(v >= D.min[k] - 1e-9 && v <= D.max[k] + 1e-9, `${id} ${d} joint ${k}: ${v} within ${D.min[k]}..${D.max[k]}`));
      }
      n++;
    }
  assert.ok(n >= 35, `${n} grips`);
  assert.ok(radii.size >= 6, 'not one size for all');
  // a thinner grip closes the fist further (the dagger's against the goedendag's)
  assert.ok(total(gripOf('dagger').radius) > total(gripOf('goedendag').radius) + 0.3, `${total(gripOf('dagger').radius)} vs ${total(gripOf('goedendag').radius)}`);
  assert.equal(gripOf('kit/tools/crutch').radius, gripOf('crutch').radius, 'by its object too');
});

test('his hands closed on what they hold, by its grip\'s size (the pose each hand is in)', () => {
  const r = (k) => `grip:${gripOf(k).radius}`;
  const sabre = figure({ primary: 'sabre', gear: { shield: 'round' } });
  assert.equal(handPoseOf(sabre, 'R'), r('sabre'));
  assert.equal(handPoseOf(sabre, 'L'), r('round'), 'the shield\'s grip');
  const mace = figure({ primary: 'mace' });
  assert.equal(handPoseOf(mace, 'R'), r('mace'));
  const shotgun = figure({ primary: 'shotgun' }, 'aim');
  assert.equal(handPoseOf(shotgun, 'R'), `grip:${gripOf('shotgun').radius}`);
  assert.equal(handPoseOf(shotgun, 'L'), `grip:${gripOf('shotgun').fore}`, 'the pump');
  const pistol = figure({ primary: 'pistol' }, 'aim');
  assert.equal(handPoseOf(pistol, 'R'), `grip:${gripOf('pistol').radius}`);
  const rifle = figure({ primary: 'rifle' }, 'aim');
  if (rifle.armed !== false) assert.ok(['grip:bind', 'fist', 'relaxed'].includes(handPoseOf(rifle, 'R')), 'the rifle as sculpted');
  // (the bow in the left fist, closed round its grip)
  const bow = figure({ primary: 'bow' }, 'bowDraw', BOW.nock + BOW.draw);
  assert.equal(handPoseOf(bow, 'L'), r('bow'));
});

/* ---------------------------------------------------------------- 3. a swing stopped at another man's shield */

function duel(dist, x, clip, on) {
  SHIELD_STOP.on = on;
  SHIELD_STOP.events.length = 0;
  const scene = new THREE.Scene();
  const A = figure({ primary: 'sabre' }, 'idle', 0);
  const D = figure({ primary: 'sabre', gear: { shield: 'round' } }, 'swordGuard', 0);
  scene.add(A.group, D.group);
  D.group.position.set(x, 0, dist);
  D.group.rotation.y = Math.PI;
  A.play(clip, { fade: 0, restart: true });
  const dt = 1 / 60, dur = A.current.getClip().duration;
  let worst = 0, loads = 0, hitF = 0;
  for (let t = 0; t < dur; t += dt) {
    D.update(dt);
    A.update(dt);
    scene.updateMatrixWorld(true);
    loads = Math.max(loads, (D.loads ?? []).filter((L) => L.kind === 'shieldHit').length);
    for (const L of D.loads ?? []) hitF = Math.max(hitF, Math.hypot(...L.F));
    if (A.shown !== clip) continue;
    const sh = D.kitGear.shield, S = shieldShape(sh), Si = sh.matrixWorld.clone().invert();
    const g = A.bones.handR.getWorldPosition(V()).applyMatrix4(Si);
    for (const l of heldPoints(A.sword)) worst = Math.max(worst, shieldDepth(S, l.clone().applyMatrix4(A.sword.matrixWorld).applyMatrix4(Si), g, null, true));
  }
  const out = { worst, hits: (D.shieldHits ?? []).slice(), events: SHIELD_STOP.events.slice(), loads, hitF };
  SHIELD_STOP.on = true;
  return out;
}

test('a cut or a thrust that meets another man\'s shield stops at its face, and the shield takes the hit', () => {
  let before = 0, after = 0, met = 0;
  for (const clip of ['swordCut', 'swordThrust'])
    for (const [d, x] of [[0.9, 0], [0.9, 0.3], [1.1, 0], [1.1, 0.3], [1.3, 0]]) {
      const off = duel(d, x, clip, false), on = duel(d, x, clip, true);
      before = Math.max(before, off.worst);
      after = Math.max(after, on.worst);
      assert.ok(on.worst <= 0.025, `${clip} at ${d} m, ${x} m aside: ${(on.worst * 100).toFixed(1)} cm into the shield`);
      if (off.worst > 0.05) {
        met++;
        // (registered: on the shield's bearer, the forces on his shield hand, the combat's events)
        assert.ok(on.hits.length >= 1, `${clip} at ${d}: a hit on the shield`);
        const h = on.hits[0];
        assert.equal(h.shield, 'round');
        assert.equal(h.weapon, 'sabre');
        assert.ok(h.speed > 1 && h.F > 100, `its speed ${h.speed.toFixed(1)} m/s, ${h.F.toFixed(0)} N`);
        assert.ok(on.loads >= 1 && on.hitF > 100, 'a push on his shield hand (fig.loads)');
        assert.ok(on.events.some((e) => e.type === 'impact' && e.target === 'shield' && e.kind === 'block'), 'the blade\'s impact on the shield');
        assert.ok(on.events.some((e) => e.type === 'shieldBlock' && e.name === 'round'), 'the shield block');
      }
    }
  console.log(`a swing into another man's shield: ${(before * 100).toFixed(1)} cm through before, ${(after * 100).toFixed(1)} cm after (${met} met)`);
  assert.ok(met >= 6 && before > 0.4, 'the check sees what it fixes');
});

/* ---------------------------------------------------------------- 4. the veteran's crutch and pistol */

test('the veteran: the crutch in his left hand, the pistol in his right; no agent\'s crutch in his weapon\'s hand', () => {
  const kit = exampleAgent('veteran')?.kit ?? JSON.parse(fs.readFileSync(new URL('../public/examples/agents/veteran.agent.json', import.meta.url), 'utf8')).agents[0].kit;
  const fig = figure(kit, 'idle');
  const K = fig.kitGear;
  assert.equal(K.crutch.side, 'L', 'the crutch in his left');
  assert.equal(K.crutch.obj.parent, fig.bones.handL);
  assert.equal(fig.primaryKind, 'pistol');
  assert.equal(handPoseOf(fig, 'L'), `grip:${gripOf('crutch').radius}`, 'his left hand closed on the crutch\'s handle');
  // (every agent with a crutch and a weapon: the two in different hands)
  for (const id of Object.keys(KIT_AGENTS)) {
    const k = exampleAgent(id)?.kit;
    if (!k?.gear?.crutch || !k.primary || k.primary === 'none') continue;
    const f = figure(k, 'idle', 0.1);
    if (f.kitGear?.crutch) assert.notEqual(f.kitGear.crutch.side, 'R', `${id}: the crutch not in his weapon hand`);
  }
  // a lame left leg and a sword: the crutch goes to the left hand (not with the sword in his right)
  const f2 = figure({ primary: 'longsword', gear: { limbs: { legL: 'weak' }, crutch: true } });
  assert.equal(f2.kitGear.crutch.side, 'L');
});

/* ---------------------------------------------------------------- 5. the bow */

test('the bow: the full draw at the anchor under his jaw (within 2 cm), his face on the aim, the handle in the left fist', async () => {
  const fig = figure({ primary: 'bow' }, 'idle', 0.05);
  const B = fig.bones, bow = fig.sword, S = bow.userData.bow;
  const T = bowTimes(), dt = 1 / 30;
  fig.play('bowTake');
  for (let t = 0; t < T.take; t += dt) fig.update(dt);
  fig.play('bowDraw');
  const hook = V(...P.rw(P.pg.c)).sub(V(...P.WR));
  let full = null, worstAxis = 0, worstGrip = 0;
  for (let k = 0; k < Math.round(T.release / dt) - 1; k++) {
    fig.update(dt);
    fig.group.updateMatrixWorld(true);
    const ph = bowPhase(fig.current.time);
    // (the handle in the fist: its grip where the fist's is, along the fist's way through it)
    const gp = B.handL.localToWorld(S.grip.p.clone());
    worstGrip = Math.max(worstGrip, gp.distanceTo(bow.getWorldPosition(V())));
    const up = V(0, 1, 0).applyQuaternion(bow.getWorldQuaternion(new THREE.Quaternion()));
    worstAxis = Math.max(worstAxis, fistAxis(fig).angleTo(up));
    if (ph.draw === 1 && !ph.loosed && ph.raise === 1) {
      const J = fig.headFrame.localToWorld(V(...BOW.jaw));
      const face = V(0, 0, 1).applyQuaternion(fig.headFrame.getWorldQuaternion(new THREE.Quaternion()));
      full = { d: B.handR.localToWorld(hook.clone()).distanceTo(J), J, yaw: Math.atan2(face.x, face.z), bowUp: up.y };
    }
  }
  assert.ok(full, 'at full draw');
  console.log(`the draw hand ${(full.d * 100).toFixed(1)} cm from the anchor under his jaw; his face ${full.yaw.toFixed(3)} rad off the aim`);
  assert.ok(full.d <= 0.02, `the draw hand at the anchor under the jaw (${(full.d * 100).toFixed(1)} cm)`);
  assert.ok(Math.abs(full.yaw) < 0.1, `his face on the aim (${full.yaw.toFixed(3)} rad)`);
  // (the file's anchor is where the jaw point is at full draw: the arrow leaves from there, sim/acts.js)
  assert.ok(full.J.distanceTo(V(...anchor())) < 0.01, `draw.anchor at the jaw (${full.J.distanceTo(V(...anchor())).toFixed(3)} m)`);
  assert.ok(full.bowUp > 0.97, 'the bow upright on the aim');
  assert.ok(worstGrip < 1e-3, `the handle at the fist's grip (${worstGrip})`);
  assert.ok(worstAxis < 0.05, `the handle along the fist's way through it (${worstAxis.toFixed(3)} rad)`);
  assert.equal(handPoseOf(fig, 'L'), `grip:${gripOf('bow').radius}`, 'the fist closed on its grip');
});

test('the bow put back on his back by its clip (bowStow) when he is done with it; on his back clear of his body', () => {
  const fig = figure({ primary: 'bow' }, 'idle', 0.05);
  const B = fig.bones, bow = fig.sword;
  assert.ok(operatorClips().bowStow, 'a stow clip');
  const T = bowTimes(), dt = 1 / 30;
  fig.play('bowTake');
  for (let t = 0; t < T.take + 0.05; t += dt) fig.update(dt);
  fig.play('bowDraw');
  for (let t = 0; t < T.shot + 0.1; t += dt) fig.update(dt);
  assert.equal(bow.parent, B.handL, 'in his hand after the shot');
  const seen = new Set();
  let backAt = null;
  for (let t = 0; t < BOW.stowAfter + T.stow + 0.6; t += dt) {
    fig.update(dt);
    seen.add(fig.shown);
    if (backAt == null && bow.parent === B.chest) backAt = { shown: fig.shown, u: fig.current?.time / T.stow };
  }
  assert.ok(seen.has('bowStow'), `the stow clip played (${[...seen]})`);
  assert.ok(backAt && backAt.shown === 'bowStow' && backAt.u >= 1 - TAKE_GRAB - 0.1, `onto his back as the hand is over his shoulder (${JSON.stringify(backAt)})`);
  assert.equal(bow.parent, B.chest);
  // (on his back: none of it in his body's capsules)
  fig.play('idle', { fade: 0, restart: true });
  fig.update(0.3);
  fig.group.updateMatrixWorld(true);
  let deep = 0;
  const caps = bodyCapsules(fig);
  for (const l of heldPoints(bow)) {
    const p = l.clone().applyMatrix4(bow.matrixWorld);
    for (const C of caps) {
      const ab = C.b.clone().sub(C.a), t = Math.max(0, Math.min(1, p.clone().sub(C.a).dot(ab) / ab.lengthSq()));
      deep = Math.max(deep, C.r - p.distanceTo(C.a.clone().addScaledVector(ab, t)));
    }
  }
  assert.ok(deep <= 0.005, `the bow on his back not in him (${(deep * 100).toFixed(1)} cm)`);
});

test('the quiver: a library object made by script, worn at his right hip where the string hand takes an arrow', async () => {
  const E = JSON.parse(fs.readFileSync(new URL('../public/library/objects/kit/tools/quiver/entry.json', import.meta.url), 'utf8'));
  assert.equal(E.id, QUIVER_ID);
  assert.deepEqual(E.pieces.map((p) => p.name).sort(), ['Arrows', 'Belt loop', 'Fletching', 'Quiver', 'Rim']);
  await loadObjectFiles([QUIVER_ID]);
  assert.ok(objectFileReady(QUIVER_ID));
  const fig = figure({ primary: 'bow' }, 'idle', 0.05);
  const B = fig.bones, Q = fig.quiver;
  assert.ok(Q && Q.parent === B.hips, 'on his hips');
  assert.ok(Q.children.length, 'drawn from its file');
  // (clear of his body)
  fig.group.updateMatrixWorld(true);
  let deep = 0;
  for (const l of heldPoints(Q)) {
    const p = l.clone().applyMatrix4(Q.matrixWorld);
    for (const C of bodyCapsules(fig)) {
      const ab = C.b.clone().sub(C.a), t = Math.max(0, Math.min(1, p.clone().sub(C.a).dot(ab) / ab.lengthSq()));
      deep = Math.max(deep, C.r - p.distanceTo(C.a.clone().addScaledVector(ab, t)));
    }
  }
  assert.ok(deep <= 0.005, `the quiver not in him (${(deep * 100).toFixed(1)} cm)`);
  // the string hand at the arrows' nocks when it takes one (bowPhase fetch 1)
  const T = bowTimes(), dt = 1 / 120;
  fig.play('bowTake');
  for (let t = 0; t < T.take; t += 1 / 30) fig.update(1 / 30);
  fig.play('bowDraw');
  const hook = V(...P.rw(P.pg.c)).sub(V(...P.WR));
  let best = Infinity;
  for (let t = 0; t < BOW.nock; t += dt) {
    fig.update(dt);
    fig.group.updateMatrixWorld(true);
    if (Math.abs(bowPhase(fig.current.time).fetch - 1) > 0.1) continue;
    best = Math.min(best, B.handR.localToWorld(hook.clone()).distanceTo(Q.localToWorld(V(0, 0.12, 0))));
  }
  assert.ok(best < 0.03, `the hand at the nocks (${(best * 100).toFixed(1)} cm)`);
  assert.deepEqual(CARRY.quiver.length, 3);
});
