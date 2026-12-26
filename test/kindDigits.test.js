// FEAT-202, WP-DIGITS: the other kinds' digits, muscles and per-bone lod in their own rig files (a dog's and a big
// cat's toes and dewclaws, the horse's hooves below the fetlock, a bird's toes and wing digits, a three-fingered alien,
// a robot's grippers), written by scripts/kindDigits.mjs from src/files/rules/kindDigits.json, by the human's mechanism
// (rig/rigDetail.js): the far rungs drop the digit bones.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { rigFile, rigFileOfItem } from '../src/rig/rigFiles.js';
import { normalizeDetail, detailAt, detailItems, poseCurl, digitPoints, setDetailLod, LOD_RUNGS } from '../src/rig/rigDetail.js';
import { rigItemOf, rigGroupOf, rigTargetForRigItem, OTHER_RIGS } from '../src/rig/rigItems.js';
import { kindTables } from '../scripts/kindDigits.mjs';

const KINDS = [['animals', 'dog'], ['animals', 'parted'], ['animals', 'bird'], ['horse', 'horse'], ['alien', 'alien'], ['robot', 'robot']];
const rig = (f, id) => rigFile(f).rigs[id];
const D = (f, id) => normalizeDetail(rig(f, id));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('the rig files hold what the rules lay on the figures (node scripts/kindDigits.mjs --check)', () => {
  const T = kindTables();
  for (const K of Object.values(T)) {
    const r = rig(K.file, K.rig);
    for (const k of ['bones', 'digits', 'chains', 'poses', 'muscles']) assert.deepEqual(r[k], JSON.parse(JSON.stringify(K.tables[k])), `${K.file}#${K.rig} ${k}`);
  }
  assert.deepEqual(Object.values(T).map((K) => `${K.file}#${K.rig}`).sort(), KINDS.map(([f, r]) => `${f}#${r}`).sort());
});

test('each kind: a lod per bone, its digits only up close (the figure and crowd rungs drop the digit bones), the quality only lowers it', () => {
  for (const [f, id] of KINDS) {
    const r = rig(f, id), N = D(f, id);
    assert.ok(Object.keys(N.bones).length >= 12, `${f}#${id} bones`);
    for (const [n, b] of Object.entries(r.bones)) assert.ok(LOD_RUNGS.includes(b.lod) && b.at?.length === 3, `${f}#${id} bone ${n}`);
    const close = detailAt(r, 'close'), figure = detailAt(r, 'figure'), crowd = detailAt(r, 'crowd');
    assert.ok(close.joints >= 12, `${f}#${id}: ${close.joints} digit joints up close`);
    assert.equal(figure.joints, 0, `${f}#${id}: no digit bones at the figure rung`);
    assert.equal(crowd.joints, 0, `${f}#${id}: none in a crowd`);
    assert.ok(crowd.bones < close.bones || f === 'alien' || f === 'robot', `${f}#${id}: fewer bones in a crowd`);
    assert.ok(close.muscles > 0 && crowd.muscles === 0, `${f}#${id}: its muscles up close, none in a crowd`);
    // (the quality's cap: no digits at all, or the whole pose only)
    assert.equal(detailAt(r, 'close', { digits: -1 }).joints, 0);
    // (each digit hangs from one of its bones, each muscle works one, each chain is its digits)
    for (const [k, d] of Object.entries(N.digits)) {
      assert.ok(N.bones[d.parent], `${f}#${id} ${k}: parent ${d.parent}`);
      assert.ok(d.joints.length >= 1 && d.min.length === d.joints.length && d.max.length === d.joints.length, `${f}#${id} ${k}: ranges`);
      for (let j = 0; j < d.joints.length; j++) assert.ok(d.min[j] < d.max[j], `${f}#${id} ${k} joint ${j}: a range`);
      assert.ok(Math.abs(Math.hypot(...d.axis) - 1) < 1e-3, `${f}#${id} ${k}: a unit axis`);
    }
    for (const [k, m] of Object.entries(N.muscles)) assert.ok(N.bones[m.joint] && m.chain.every((b) => N.bones[b]), `${f}#${id} muscle ${k}`);
    for (const [k, c] of Object.entries(N.chains)) assert.ok(c.digits.length && N.bones[c.parent], `${f}#${id} chain ${k}`);
    // (every pose's curl stays within each digit's range)
    for (const p of Object.keys(N.poses)) for (const k of Object.keys(N.digits)) poseCurl(N, p, k, { raw: true }).forEach((v, j) => assert.ok(v >= N.digits[k].min[j] - 1e-9 && v <= N.digits[k].max[j] + 1e-9));
    // (the LOD view's and the editor's list: an item each, editable)
    const items = detailItems(r);
    assert.ok(items.some((i) => i.kind === 'digit') && items.some((i) => i.kind === 'muscle') && items.some((i) => i.kind === 'bone'));
    const d0 = Object.keys(N.digits)[0];
    assert.equal(detailAt(setDetailLod(r, 'digit', d0, 'crowd'), 'crowd').digits, 1, 'a digit set to crowd runs there');
  }
});

test('a dog\'s and a big cat\'s paws: four toes each, a dewclaw on the fore legs only; the cat\'s claws sheathed standing, out to strike', () => {
  for (const id of ['dog', 'parted']) {
    const N = D('animals', id);
    for (const leg of ['LF', 'RF', 'LH', 'RH']) {
      const toes = Object.values(N.digits).filter((d) => d.parent === leg + 'paw' && d.role === 'toe');
      assert.equal(toes.length, 4, `${id} ${leg}: four toes`);
      assert.equal(!!N.digits['dewclaw' + leg], leg[1] === 'F', `${id} ${leg}: a dewclaw on the fore leg only`);
      // (the toes point forward and lie under the paw's bone)
      for (const t of toes) assert.ok(t.tip[2] > t.joints[0].at[2] && t.tip[1] < N.bones[leg + 'low'].at[1], `${id} ${leg}: forward, low`);
      // (the toes counted from the inside: the 2nd nearest the body's middle)
      assert.ok(Math.abs(N.digits[`toe2${leg}`].joints[0].at[0]) < Math.abs(N.digits[`toe5${leg}`].joints[0].at[0]), `${id} ${leg}: toe 2 inside`);
      assert.equal(N.chains['paw' + leg].whole, 'near');
    }
    assert.equal(N.digits.toe3LF.joints.length, id === 'dog' ? 2 : 3);
  }
  const C = D('animals', 'parted');
  assert.ok(poseCurl(C, 'stand', 'toe3LF', { raw: true })[2] < -0.5, 'the claw sheathed (bent up) standing');
  assert.ok(poseCurl(C, 'claws', 'toe3LF', { raw: true })[2] > 0, 'out to strike');
  // (the claw's tip drops when it is out)
  const d = C.digits.toe3LF;
  assert.ok(digitPoints(d, poseCurl(C, 'claws', 'toe3LF', { raw: true })).at(-1)[1] < digitPoints(d, poseCurl(C, 'stand', 'toe3LF', { raw: true })).at(-1)[1]);
  // (a big cat's shoulder and bite outdo a dog's)
  assert.ok(C.muscles.jaw.maxTorque > 10 * D('animals', 'dog').muscles.jaw.maxTorque);
});

test('the horse: one hoof a leg below the fetlock (its bone 3), the pastern sloped, the toe on the ground; it folds back lifted', () => {
  const N = D('horse', 'horse');
  for (const leg of ['LF', 'RF', 'LH', 'RH']) {
    const h = N.digits['hoof' + leg];
    assert.equal(h.parent, leg + '3');
    assert.deepEqual(h.joints.map((j) => j.name), [`fetlock${leg}`, `pastern${leg}`, `coffin${leg}`]);
    assert.deepEqual(h.joints[0].at, N.bones[leg + '3'].at, 'the fetlock at the leg\'s last bone');
    assert.equal(h.tip[1], 0, 'the hoof\'s toe on the ground');
    assert.ok(h.tip[2] > h.joints[0].at[2], 'the pastern sloped forward');
    const lifted = digitPoints(h, poseCurl(N, 'lift', 'hoof' + leg, { raw: true }));
    assert.ok(lifted.at(-1)[2] < h.joints[0].at[2] && lifted.at(-1)[2] < h.tip[2] - 0.1, `${leg}: the hoof folded back behind the fetlock`);
  }
  // (the hooves run out to the near rung, posed whole at the figure rung)
  assert.equal(detailAt(rig('horse', 'horse'), 'near').joints, 12);
  assert.equal(detailAt(rig('horse', 'horse'), 'figure').chains, 4);
});

test('a bird: four toes a foot (three forward, the hallux back), closed round a perch; its wing digits (alula, major, minor) fold', () => {
  const N = D('animals', 'bird');
  for (const s of ['L', 'R']) {
    const toes = Object.entries(N.digits).filter(([, d]) => d.parent === 'foot' + s);
    assert.equal(toes.length, 4);
    const hallux = N.digits['hallux' + s];
    assert.ok(hallux.tip[2] < hallux.joints[0].at[2], 'the hallux points back');
    assert.equal(toes.filter(([, d]) => d.tip[2] > d.joints[0].at[2]).length, 3, 'three forward');
    // (perched: every toe curled round the branch)
    for (const [k] of toes) assert.ok(poseCurl(N, 'perch', k, { raw: true }).every((v) => v > 0.2), `${k} curled on the perch`);
    for (const role of ['alula', 'major', 'minor']) assert.equal(N.digits[role + s].parent, 'wrist' + s);
    // (folding the major digit swings its tip back toward the tail)
    const m = N.digits['major' + s];
    assert.ok(digitPoints(m, [0.9, 0.5]).at(-1)[2] < m.tip[2] - 0.01, `${s}: the wing's hand folds back`);
    // (out along its own side)
    assert.equal(Math.sign(m.tip[0]), s === 'L' ? 1 : -1);
  }
  // (the wing digits run to the near rung, the toes only up close)
  const near = detailAt(rig('animals', 'bird'), 'near');
  assert.ok(near.ids.digits.every((k) => /^(alula|major|minor)/.test(k)) && near.ids.digits.length === 6);
});

test('the alien: three long fingers of four joints and an opposable thumb a hand, two toes a foot', () => {
  const N = D('alien', 'alien');
  for (const s of ['R', 'L']) {
    const hand = Object.values(N.digits).filter((d) => d.parent === 'hand' + s);
    assert.equal(hand.filter((d) => d.kind === 'finger').length, 3);
    assert.ok(hand.filter((d) => d.kind === 'finger').every((d) => d.joints.length === 4));
    const th = N.digits['thumb' + s];
    assert.ok(th.axis2, 'the thumb opposes');
    assert.equal(N.chains['hand' + s].digits.length, 4);
    assert.equal(Object.values(N.digits).filter((d) => d.parent === 'foot' + s).length, 2);
    // (a fist curls each finger's tip in toward the palm: the body's side)
    const f = N.digits['middle' + s], tip = digitPoints(f, poseCurl(N, 'fist', 'middle' + s, { raw: true })).at(-1);
    assert.ok(Math.abs(tip[0]) < Math.abs(f.tip[0]), `${s}: the fist closes toward the palm`);
  }
  assert.equal(detailAt(rig('alien', 'alien'), 'near').chains, 2, 'the hands posed whole at the near rung');
});

test('the robot: a three-jaw gripper a hand, the jaws 120° apart, closing on the wrist\'s axis; its actuators as muscles', () => {
  const N = D('robot', 'robot');
  for (const s of ['R', 'L']) {
    const jaws = [1, 2, 3].map((i) => N.digits[`jaw${i}${s}`]);
    const axis = N.bones['hand' + s].at;
    const r0 = jaws.map((j) => Math.hypot(j.joints[0].at[0] - axis[0], j.joints[0].at[2] - axis[2]));
    for (const r of r0) assert.ok(Math.abs(r - r0[0]) < 1e-3 && r > 0.01, 'round the axis');
    const ang = jaws.map((j) => Math.atan2(j.joints[0].at[2] - axis[2], j.joints[0].at[0] - axis[0]));
    const gap = (a, b) => Math.abs(((a - b + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    assert.ok(Math.abs(gap(ang[0], ang[1]) - Math.PI / 3) < 1e-3 || Math.abs(gap(ang[0], ang[1]) - (2 * Math.PI) / 3) < 1e-3, '120° apart');
    // (closed: the tips meet near the axis; open: apart)
    const tipR = (pose) => jaws.map((j, i) => { const p = digitPoints(j, poseCurl(N, pose, `jaw${i + 1}${s}`, { raw: true })).at(-1); return Math.hypot(p[0] - axis[0], p[2] - axis[2]); });
    assert.ok(Math.max(...tipR('closed')) < 0.015, `${s}: closed, the tips together (${tipR('closed').map((x) => x.toFixed(3))})`);
    assert.ok(Math.min(...tipR('open')) > r0[0], `${s}: open, the tips apart`);
    assert.ok(N.muscles['grip' + s].maxTorque > 0 && N.muscles['grip' + s].bulge === 0, 'a motor, no bulge');
  }
  // (the jaws' pose whole out to the figure rung: a robot's gripper is seen farther than a finger)
  assert.equal(detailAt(rig('robot', 'robot'), 'figure').chains, 2);
});

test('the alien and the robot are kinds the Rig lists: a rig file each, an item, a group, a marker standing in', () => {
  for (const k of ['alien', 'robot']) {
    const R = rigItemOf(k);
    assert.deepEqual([R.file, R.id], [k, k]);
    assert.notEqual(rigGroupOf(R), OTHER_RIGS);
    assert.equal(rigFileOfItem(k).rig.digits['jaw1R'] != null || rigFileOfItem(k).rig.digits['thumbR'] != null, true);
    const T = rigTargetForRigItem(k, {});
    assert.equal(T.standIn?.kind, 'rigItem');
    assert.equal(T.bench, k);
  }
});

test('the Rig\'s View › LOD draws a kind whose meshes do not name their bones at its file\'s places', async () => {
  const { RigBench } = await import('../src/rig/rigBench.js');
  const root = new THREE.Group();
  root.position.set(2, 0, 0);
  root.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
  root.updateMatrixWorld(true);
  const info = RigBench.prototype.lodOfFile.call({ root: () => root, T: { item: 'dogBreeds' } });
  assert.ok(info?.rig?.digits?.toe3LF);
  const body = info.boneAt('body');
  assert.deepEqual(body.toArray().map((x) => +x.toFixed(4)), [2 + info.rig.bones.body.at[0], info.rig.bones.body.at[1], info.rig.bones.body.at[2]]);
  const j = info.rig.digits.toe3LF.joints[0];
  assert.ok(info.boneAt(j.name, { digit: 'toe3LF', joint: j }).distanceTo(new THREE.Vector3(j.at[0] + 2, j.at[1], j.at[2])) < 1e-6);
  assert.equal(info.boneAt('nothing'), null);
  void dist;
});
