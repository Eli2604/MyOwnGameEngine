// WP-HUMANPOSE (round 315, FEAT-289): human.html's wind for the hair swing (&wind=, WP-HAIRSWING) and its arms held in a
// pose (&arm=, a raised forearm's rivulets running towards the elbow: WP-RIVULETS), within the human joint ranges.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { HUMAN_POSE, ARM_MENU, windOf, windVector, armId, armOf, armIK } from '../src/ui/humanPose.js';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit } from '../src/operator/rig.js';
import { jointReport } from '../src/operator/jointLimits.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const q = (s) => new URLSearchParams(s);
const near = (a, b, e = 1e-9) => a.every((v, i) => Math.abs(v - b[i]) < e);

test('&wind=: the speed, the heading (the way it blows) and the gust read; the defaults the rules\'', () => {
  assert.equal(windOf(q('')), null);
  assert.equal(windOf(q('wind=')), null);
  assert.equal(windOf(q('wind=calm')), null);
  const W = windOf(q('wind=6'));
  assert.equal(W.speed, 6);
  assert.equal(W.heading, HUMAN_POSE.wind.heading);
  assert.equal(W.gust, HUMAN_POSE.wind.gust);
  assert.ok(near(W.v, windVector(6, HUMAN_POSE.wind.heading)));
  // (0 from his face to his back: −z; 90 from his right to his left: +x, his left; 180 from behind: +z)
  assert.ok(near(windOf(q('wind=6,0')).v, [0, 0, -6]));
  assert.ok(near(windOf(q('wind=6,90')).v, [6, 0, 0]));
  assert.ok(near(windOf(q('wind=6,180')).v, [0, 0, 6]));
  assert.ok(near(windOf(q('wind=6,-90')).v, [-6, 0, 0]));
  assert.equal(windOf(q('wind=6,-90')).heading, 270);
  // (the gust within 0..1, the speed within 0..max)
  assert.equal(windOf(q('wind=6,90,0.2')).gust, 0.2);
  assert.equal(windOf(q('wind=6,90,7')).gust, 1);
  assert.equal(windOf(q('wind=-3')).speed, 0);
  assert.equal(windOf(q('wind=999')).speed, HUMAN_POSE.wind.max);
  assert.equal(windOf(q('wind=4,,0')).heading, HUMAN_POSE.wind.heading, 'an empty heading: the default');
});

test('&arm=: raise, raiseL, raiseR, down in any case and by alias; none for the clip\'s own arms', () => {
  assert.deepEqual(ARM_MENU.map((o) => o.id), ['raise', 'raiseL', 'raiseR', 'down', 'slingL', 'slingR', 'sneezeR']); // (FEAT-435: the sling's arm; FEAT-457: the sneeze into the elbow)
  for (const o of ARM_MENU) assert.ok(o.label, o.id);
  for (const id of ['raise', 'raiseL', 'raiseR', 'down']) assert.equal(armOf(q(`arm=${id}`)), id);
  assert.equal(armOf(q('arm=RAISEL')), 'raiseL');
  assert.equal(armOf(q('arm=up')), 'raise');
  assert.equal(armOf(q('arm=right')), 'raiseR');
  for (const s of ['', 'arm=', 'arm=none', 'arm=off', 'arm=nonsense']) assert.equal(armOf(q(s)), null, s);
  assert.equal(armId(null), null);
  assert.equal(armIK({ bones: null }, 'raise'), null);
});

/** The sculpted operator in node: its skeleton and clips on stand-in meshes (as test/climbGymLimits.test.js). */
function figure() {
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const A = Object.assign({
    person: [geo()], carrier: geo(), sling: geo(), rifle: geo(), mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null, drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips(),
  }, weaponKit());
  const f = new OperatorFigure(A, { zones: false, loadout: 'unarmed' });
  f.play('idle', { fade: 0 });
  return f;
}
/** His arms held in the pose (as human.html does each frame: the targets from his shoulders, then his update). */
function held(f, id, frames = 3) {
  for (let i = 0; i < frames; i++) {
    f.setIKPose(armIK(f, id));
    f.update(1 / 30);
  }
  f.group.updateMatrixWorld(true);
  return f;
}
const wp = (b) => b.getWorldPosition(new THREE.Vector3());
/** The forearm's slope: + the hand over the elbow (its water runs towards the elbow), in its length. */
const slope = (f, s) => {
  const e = wp(f.bones['foreArm' + s]), h = wp(f.bones['hand' + s]);
  return (h.y - e.y) / h.distanceTo(e);
};
/** How far any of the arms' joints is past its range (degrees; operator/jointLimits.js jointReport). */
const worstOver = (f, sides = ['L', 'R']) => {
  const J = jointReport(f.bones);
  let w = 0;
  for (const s of sides) w = Math.max(w, J['shoulder' + s].over, J['shoulder' + s].twistOver, J['elbow' + s].over, J['elbow' + s].side, J['wrist' + s].over, J['wrist' + s].twistOver);
  return w;
};

test('raise: both forearms up, the hands over the elbows, the upper arms out; every arm joint within its range', () => {
  const f = figure();
  f.update(1 / 30);
  held(f, 'raise');
  const P = f.ikPose;
  assert.equal(P.limits, true, 'the climbers\' IK within the human ranges');
  assert.deepEqual(Object.keys(P.hands).sort(), ['L', 'R']);
  for (const s of ['L', 'R']) {
    assert.ok(slope(f, s) > 0.2, `${s}: the forearm rises to the hand (${slope(f, s).toFixed(2)}): its water runs towards the elbow`);
    const S = wp(f.bones['upperArm' + s]), E = wp(f.bones['foreArm' + s]);
    assert.ok(Math.abs(E.y - S.y) < 0.6 * E.distanceTo(S), `${s}: the upper arm about level, not hanging`);
    assert.ok((s === 'L' ? 1 : -1) * (E.x - S.x) > 0.1, `${s}: the elbow out to his side`);
    assert.ok(wp(f.bones['hand' + s]).distanceTo(P.hands[s]) < 0.05, `${s}: the hand on its target`);
  }
  const w = worstOver(f);
  assert.ok(w < 0.5, `within the joints' ranges: worst ${w.toFixed(2)}° past`);
});

test('raiseL, raiseR: one arm raised, the other the clip\'s; down: both hanging; turned, the pose turns with him', () => {
  const f = figure();
  f.update(1 / 30);
  const clipR = slope(f, 'R');
  held(f, 'raiseL');
  assert.deepEqual(Object.keys(f.ikPose.hands), ['L']);
  assert.ok(slope(f, 'L') > 0.2, 'the left forearm up');
  assert.ok(Math.abs(slope(f, 'R') - clipR) < 0.05, 'the right arm as the clip has it');
  assert.ok(worstOver(f, ['L']) < 0.5);
  const g = figure();
  g.update(1 / 30);
  held(g, 'raiseR');
  assert.deepEqual(Object.keys(g.ikPose.hands), ['R']);
  assert.ok(slope(g, 'R') > 0.2, 'the right forearm up');
  assert.ok(worstOver(g, ['R']) < 0.5);
  // (down: the forearms hanging, the water to the hands)
  const d = figure();
  d.update(1 / 30);
  held(d, 'down');
  for (const s of ['L', 'R']) assert.ok(slope(d, s) < -0.7, `${s}: the forearm hangs (${slope(d, s).toFixed(2)})`);
  assert.ok(worstOver(d) < 0.5);
  // (turned and moved: the targets from his shoulders where they are now, so the arm rises out to his own side)
  const t = figure();
  t.group.position.set(2, 0, -1);
  t.group.rotation.y = 1.2;
  t.update(1 / 30);
  held(t, 'raiseL');
  const inv = t.group.matrixWorld.clone().invert();
  const S = wp(t.bones.upperArmL).applyMatrix4(inv), E = wp(t.bones.foreArmL).applyMatrix4(inv);
  assert.ok(E.x - S.x > 0.1, 'the elbow out to his left in his own frame');
  assert.ok(slope(t, 'L') > 0.2);
  // (let go: the clip's arms again)
  t.setIKPose(null);
  t.update(1 / 30);
  assert.equal(t.ikPose, null);
});

test('human.html: &wind= and &arm= read, the controls tab\'s Wind slider and arm buttons, the usage text; the docs', () => {
  const html = read('human.html');
  assert.match(html, /import \{ windOf, windVector, armId, armOf, armIK, ARM_MENU, HUMAN_POSE \} from '\.\/src\/ui\/humanPose\.js'/);
  assert.match(html, /const W = windOf\(qs\);/);
  // (WP-HAIRWIND: the wind set through ui/humanWind.js, the world's figureWind each frame)
  assert.match(html, /windHW\.step\(/);
  assert.match(html, /if \(armOf\(qs\)\) lab\.arm\(armOf\(qs\)\)/);
  assert.match(html, /f\.setIKPose\(armIK\(f, f\.armHeld\)\)/, 'the targets from his shoulders again each frame');
  assert.match(html, /windGroup\(windHW\)/);
  assert.match(html, /b\.dataset\.id = 'faceArm'/);
  assert.match(html, /&wind=<m\/s>\[,<heading>\[,<gusts 0\.\.1>\]\]/);
  assert.match(html, /&arm=raise\|raiseL\|raiseR\|down/);
  const doc = read('docs/engine/people/hair-and-faces.md');
  assert.match(doc, /&wind=/);
  assert.match(doc, /&arm=raise/);
  assert.match(read('docs/engine/people/body.md'), /&arm=raise/);
});

test('the user checks of WP-HAIRSWING and WP-RIVULETS use them', async () => {
  const { CHECKS } = await import('../scripts/planChecks.data.mjs');
  const all = Object.values(CHECKS).flat();
  const swing = all.filter((c) => c.wp === 'WP-HAIRSWING');
  assert.ok(swing.some((c) => /human\.html\?[^ ]*hair=long[^ ]*&wind=6/.test(c.link + ' ' + c.steps.join(' '))), 'the wind on human.html');
  const riv = all.filter((c) => c.wp === 'WP-RIVULETS');
  assert.ok(riv.some((c) => /bodyWet=1&arm=raise/.test(c.link + ' ' + c.steps.join(' '))), 'a raised arm on human.html');
});
