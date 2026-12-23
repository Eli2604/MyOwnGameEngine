import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit, clipInfo, LABELS, ONCE } from '../src/operator/rig.js';
import { newClip, normalizeClip, installCustom, recordFrom, mirrorAt, mirrorClip, copyPose, pastePose, snapIK, exportAll, importAll, saveCustom, loadCustom, fallbackClip, clipId, disciplineKey } from '../src/ai/customAnims.js';
import { CUSTOM } from '../src/ai/customReg.js';
import { evalKeys, setKey } from '../src/operator/animAdjust.js';
import { DISCIPLINES, DISCIPLINE_KEYS, NODES, can, treePoints } from '../src/ai/skills.js';
import { MELEE, startMelee, resolveMelee, pickMelee } from '../src/ai/melee.js';
import { animationGroups, clipAllowed } from '../src/editor/animations.js';
import { layoutTree } from '../src/editor/skillTree.js';

/**
 * New animations (ai/customAnims.js): made from blank or a duplicate, recorded, keyed (keys
 * interpolate), the root moving the body, mirrored, with events that fire at their times (a hit
 * window is a melee move that lands), placed in a discipline that is there or a new one, played by
 * an agent who has learnt the node and not by one who has not, round-tripping through export and
 * import, and a clip that is gone played as idle.
 */
function figure(loadout = 'rifle') {
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const A = Object.assign({
    person: [geo()], carrier: geo(), sling: geo(), rifle: geo(), mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null, drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips(),
  }, weaponKit());
  return new OperatorFigure(A, { zones: false, loadout });
}
const at = (f, u) => {
  f.setPhase(u);
  f.update(0);
  f.group.updateMatrixWorld(true);
  return f;
};
const angle = (a, b) => {
  const p = a.clone().normalize(), q = b.clone().normalize();
  const d = Math.min(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z, p.w - q.w), Math.hypot(p.x + q.x, p.y + q.y, p.z + q.z, p.w + q.w));
  return 4 * Math.asin(Math.min(1, d / 2));
};
const wp = (f, b) => f.bones[b].getWorldPosition(new THREE.Vector3());

test('a new clip from blank (the rest pose) and from a duplicate; recorded from a clip', () => {
  const c = newClip({ name: 'Spin kick', group: 'Close combat', length: 1.2 });
  assert.equal(c.id, 'c_spinKick');
  assert.equal(c.base, '_rest');
  assert.equal(c.length, 1.2);
  assert.equal(c.loop, false);
  const d = newClip({ name: 'Proud walk', group: 'Moving', from: 'duplicate', source: 'walk' }, clipInfo('walk'));
  assert.equal(d.base, 'walk', 'played over the walk');
  assert.equal(d.length, clipInfo('walk').duration);
  assert.equal(d.loop, true);
  installCustom({ clips: { [c.id]: c, [d.id]: d } });
  assert.equal(LABELS.c_spinKick, 'Spin kick');
  assert.ok(ONCE.c_spinKick && !ONCE.c_proudWalk);
  // blank: the rest pose; the duplicate: the walk itself
  const f = figure(), w = figure();
  f.play('c_spinKick', { fade: 0, restart: true });
  assert.equal(f.shown, 'c_spinKick');
  assert.equal(f.current.getClip().name, '_rest');
  f.play('c_proudWalk', { fade: 0, restart: true });
  assert.ok(Math.abs(f.current.getEffectiveTimeScale() - 1) < 1e-9, 'at the walk’s own rate (its length)');
  w.play('walk', { fade: 0, restart: true });
  for (const u of [0.2, 0.6]) assert.ok(angle(at(f, u).bones.thighR.quaternion, at(w, u).bones.thighR.quaternion) < 1e-3, 'the walk under it');
  // recorded: the walk's poses as keys over the rest pose: played, close to the walk at its keys
  const r = recordFrom(newClip({ name: 'Walk copy', loop: true, length: clipInfo('walk').duration }), operatorClips().walk, operatorClips()._rest, 8);
  assert.ok(Object.keys(r.bones).length >= 6 && r.bones.thighR.keys.length === 8, 'eight poses keyed');
  installCustom({ clips: { [r.id]: r } });
  f.play(r.id, { fade: 0, restart: true });
  for (const u of [0, 0.25, 0.5]) assert.ok(angle(at(f, u).bones.thighR.quaternion, at(w, u).bones.thighR.quaternion) < 0.02, `as recorded at ${u}`);
});

test('keys interpolate; the root moves (and turns) the body; IK keys put a hand on a point', () => {
  const c = newClip({ name: 'Bow down', length: 2 });
  setKey((c.bones.spine = { amp: 1, keys: [] }).keys, 0, [0, 0, 0]);
  setKey(c.bones.spine.keys, 1, [0.8, 0, 0]);
  c.root = [[0, 0, 0, 0, 0, 0, 0], [1, 0.3, 0.5, 1.0, 0, 0.4, 0]];
  c.ik.handR = { keys: [[0.5, -0.3, 1.6, 0.4, 1]] };
  installCustom({ clips: { [c.id]: c } });
  const f = figure(), r = figure();
  f.play(c.id, { fade: 0, restart: true });
  r.play('c_bowDown'.replace('c_bowDown', '_rest'), { fade: 0, restart: true });
  at(r, 0.5);
  at(f, 0.5);
  assert.ok(Math.abs(angle(f.bones.spine.quaternion, r.bones.spine.quaternion) - 0.4) < 0.02, `half way: 0.4 rad (${angle(f.bones.spine.quaternion, r.bones.spine.quaternion).toFixed(3)})`);
  // the root: half way at u 0.5 (once: held at the ends), the hips moved
  const d = wp(f, 'hips').sub(wp(r, 'hips'));
  assert.ok(Math.abs(d.z - 0.5) < 0.02 && Math.abs(d.y - 0.25) < 0.02 && Math.abs(d.x - 0.15) < 0.02, `moved (${d.toArray().map((v) => v.toFixed(3))})`);
  assert.ok(f.adjLayer.rootMotion.distanceTo(new THREE.Vector3(0.15, 0.25, 0.5)) < 0.02, 'its root motion, for whoever moves him');
  // the hand on its point (figure space), the figure turned and moved
  f.group.position.set(2, 0, 3);
  f.group.rotation.y = 1.1;
  at(f, 0.5);
  const want = f.group.localToWorld(new THREE.Vector3(-0.3, 1.6, 0.4));
  assert.ok(wp(f, 'handR').distanceTo(want) < 0.02, `on its point (${wp(f, 'handR').distanceTo(want).toFixed(3)} m)`);
});

test('mirror: a pose here and the whole clip, left for right; copy a pose and paste it', () => {
  const c = newClip({ name: 'Wave', length: 1 });
  setKey((c.bones.upperArmR = { amp: 1, keys: [] }).keys, 0.5, [0.2, 0.3, -1.2]);
  setKey((c.bones.spine = { amp: 1, keys: [] }).keys, 0.5, [0.1, 0.25, 0.05]);
  c.root = [[0.5, 0.1, 0, 0, 0, 0.3, 0.1]];
  c.ik.handR = { keys: [[0.5, -0.4, 1.7, 0.2, 1]] };
  mirrorAt(c, 0.5);
  const v = (b) => evalKeys(c.bones[b].keys, 0.5, false, [0, 0, 0]);
  assert.deepEqual(v('upperArmL'), [0.2, -0.3, 1.2], 'the left arm as the right was');
  assert.ok(v('upperArmR').every((x) => x === 0), 'the right as the left was (at rest)');
  assert.deepEqual(v('spine'), [0.1, -0.25, -0.05], 'the spine turned the other way');
  assert.deepEqual(c.root[0], [0.5, -0.1, 0, 0, 0, -0.3, -0.1]);
  assert.deepEqual(c.ik.handL.keys[0], [0.5, 0.4, 1.7, 0.2, 1]);
  // the whole clip: twice is as it was
  const before = JSON.stringify(c);
  mirrorClip(mirrorClip(c));
  assert.equal(JSON.stringify(c).replace(/-0(?![.\d])/g, '0'), before.replace(/-0(?![.\d])/g, '0'));
  // copy at 0.5, paste at 0.9
  const P = copyPose(c, 0.5);
  pastePose(c, 0.9, P);
  assert.deepEqual(evalKeys(c.bones.upperArmL.keys, 0.9, false, [0, 0, 0]), [0.2, -0.3, 1.2]);
  snapIK(c, 0.2, 'footL', [0.1, 0.05, 0.3]);
  assert.deepEqual(c.ik.footL.keys[0], [0.2, 0.1, 0.05, 0.3, 1]);
  // on the figure: mirrored, the left arm where the right was, mirrored
  installCustom({ clips: { [c.id]: c } });
  const f = figure('unarmed');
  f.play(c.id, { fade: 0, restart: true });
  at(f, 0.5);
  const L = f.group.worldToLocal(wp(f, 'foreArmL')), R = f.group.worldToLocal(wp(f, 'foreArmR'));
  assert.ok(L.y > R.y + 0.1, 'the left elbow up');
});

test('events fire at their times; a hit window is a melee move that lands; a release throws', () => {
  const c = newClip({ name: 'Palm strike', group: 'Close combat', length: 0.8 });
  c.events = [
    { u: 0.1, type: 'sound', sound: 'whoosh' },
    { u: 0.4, type: 'hit', to: 0.6, damage: 17, reach: [0.4, 1.1], zone: 'head' },
    { u: 0.75, type: 'footstep' },
    { u: 0.9, type: 'release' },
  ];
  installCustom({ clips: { [c.id]: normalizeClip(c) } });
  const f = figure('unarmed');
  const fired = [], released = [], windows = [];
  // (the phase of the clip it plays on: the events are at phases of it)
  const ph = () => f.current.time / f.current.getClip().duration;
  f.onClipEvent = (ev) => fired.push([ev.type, ph()]);
  f.onRelease = (p) => released.push(p.clone());
  f.play(c.id, { fade: 0, restart: true });
  for (let i = 0; i < 60; i++) {
    f.update(1 / 60);
    if (f.hitWindow) windows.push(ph());
  }
  assert.deepEqual(fired.map((x) => x[0]), ['sound', 'hit', 'footstep', 'release'], 'in order, once each');
  // (0.8 s long: a frame of 1/60 s is 1/48 of it)
  for (const [type, u] of fired) {
    const e = c.events.find((x) => x.type === type);
    assert.ok(u >= e.u - 1e-6 && u < e.u + 1 / 48 + 1e-6, `${type} at ${u.toFixed(3)} (${e.u})`);
  }
  assert.equal(released.length, 1);
  assert.ok(windows.length >= 8 && Math.min(...windows) >= 0.4 - 1e-6 && Math.max(...windows) <= 0.6 + 1e-6, 'its window open from 0.32 to 0.48 s of it');
  // the AI's melee: a move with its window, reach and damage
  const M = MELEE[c.id];
  assert.ok(M && M.kind === 'strike' && Math.abs(M.hit - 0.32) < 1e-9 && M.dmg === 17);
  const att = { p: [0, 0, 0], skills: null }, def = { p: [0, 0, 0.8], health: 100 };
  startMelee(att, c.id, 10);
  assert.equal(att.anim, c.id, 'his clip');
  const res = resolveMelee(att, def, c.id, 0.8, { now: 10.32, rand: () => 0.99 });
  assert.ok(res.hit && res.dmg === 17 && res.zone === 'head', 'lands');
  assert.equal(resolveMelee(att, def, c.id, 1.6, { now: 10.32 }).hit, false, 'out of reach');
  // the AI picks it (when it is the strike that reaches)
  const picks = new Set();
  for (let i = 0; i < 60; i++) picks.add(pickMelee({ skills: [c.id] }, { p: [0, 0, 1] }, 1.0, { rand: () => i / 60 }));
  assert.ok(picks.has(c.id), 'picked by the AI');
});

test('placed in a discipline that is there, and in a new one; learnt: played; not learnt: not', () => {
  const a = newClip({ name: 'Elbow strike', group: 'Close combat' });
  a.skill = { discipline: 'kungfu', tier: 2, cost: 3, requires: ['strikes'] };
  const b = newClip({ name: 'Ginga', group: 'Capoeira moves', loop: true });
  const key = disciplineKey('Capoeira');
  assert.equal(key, 'd_capoeira');
  b.skill = { discipline: key, tier: 1, requires: [] };
  const c = newClip({ name: 'Au', group: 'Capoeira moves' });
  c.skill = { discipline: key, tier: 3, requires: [b.id, 'nope'] };
  const n0 = DISCIPLINE_KEYS.length;
  installCustom({ clips: { [a.id]: a, [b.id]: b, [c.id]: c }, disciplines: { [key]: { label: 'Capoeira', icon: '🌀', colour: '#33aa88' } } });
  assert.ok(DISCIPLINES.kungfu.nodes.c_elbowStrike, 'in kung-fu');
  assert.deepEqual(NODES.c_elbowStrike.requires, ['strikes']);
  assert.equal(treePoints(['c_elbowStrike']), 3, 'its cost');
  assert.equal(DISCIPLINE_KEYS.length, n0 + 1);
  assert.equal(DISCIPLINES.d_capoeira.colour, '#33aa88');
  assert.deepEqual(Object.keys(DISCIPLINES.d_capoeira.nodes), ['c_ginga', 'c_au']);
  assert.deepEqual(NODES.c_au.requires, ['c_ginga'], 'what is not there left out');
  // the tree draws the new discipline and its nodes
  const L = layoutTree('d_capoeira', 360);
  assert.ok(L.disciplines.some((d) => d.key === 'd_capoeira' && d.open));
  assert.deepEqual(L.nodes.map((n) => n.id).sort(), ['c_au', 'c_ginga']);
  // learnt: played; not learnt: not (the cards, the skills, the figure)
  const learnt = { kind: 'human', skills: ['c_ginga'], kit: { primary: 'none' } }, not = { kind: 'human', skills: ['strikes'], kit: { primary: 'none' } };
  assert.equal(clipAllowed('c_ginga', learnt).allowed, true);
  assert.equal(clipAllowed('c_ginga', not).allowed, false);
  assert.match(clipAllowed('c_ginga', not).why, /needs Ginga/);
  const G = animationGroups(learnt);
  const cap = G.find((g) => g.group === 'Capoeira moves');
  assert.ok(cap, 'a new group of cards');
  assert.deepEqual(cap.clips.map((x) => [x.id, x.allowed]), [['c_ginga', true], ['c_au', false]]);
  assert.ok(can({ skills: ['c_ginga'] }, 'c_ginga'));
  assert.ok(!can({ skills: ['strikes'] }, 'c_ginga'));
  const f = figure('unarmed');
  f.skills = ['strikes'];
  assert.equal(f.allows('c_ginga'), false);
  f.skills = ['c_ginga'];
  assert.equal(f.allows('c_ginga'), true);
  // what it needs in his hands and who plays it
  a.needs = { hands: 'sword', kinds: ['human'] };
  b.needs = { hands: 'any', kinds: ['human', 'dog'] };
  installCustom({ clips: { [a.id]: a, [b.id]: b }, disciplines: { [key]: { label: 'Capoeira' } } });
  assert.match(clipAllowed(a.id, { kind: 'human', skills: null, kit: { primary: 'rifle' } }).why, /needs a sword/);
  assert.equal(clipAllowed(a.id, { kind: 'human', skills: null, kit: { primary: 'katana' } }).allowed, true);
  assert.ok(animationGroups({ kind: 'dog' }).find((g) => g.group === 'Custom')?.clips.some((x) => x.id === b.id), 'a dog’s too');
  const g = figure('rifle');
  assert.equal(g.allows(a.id), false, 'not with a rifle in his hands');
  // taken out again: the tree as it was
  installCustom({ clips: {} });
  assert.equal(DISCIPLINE_KEYS.length, n0);
  assert.equal(DISCIPLINES.kungfu.nodes.c_elbowStrike, undefined);
  assert.equal(NODES.c_ginga, undefined);
  assert.equal(CUSTOM.c_ginga, undefined);
  assert.equal(MELEE.c_palmStrike, undefined);
});

test('the skill tree crowded: six new disciplines, all the Ship clips (32) in one of them; nothing on anything, the frame grows', async () => {
  const { customClipDefs } = await import('../src/ai/crews/crewClips.js');
  const { assertTreeClear } = await import('./treeCheck.js');
  const clips = {};
  customClipDefs().forEach((d, i, D) => (clips[d.id] = { ...d, skill: { discipline: 'd_seamanship', node: d.id, label: d.label, tier: 1 + (i % 4), requires: i % 4 ? [D[i - 1].id] : [] } }));
  const more = (disc, n) => {
    for (let i = 0; i < n; i++) {
      const c = newClip({ name: `${disc} move ${i}`, group: disc });
      c.skill = { discipline: 'd_' + disc, tier: 1 + (i % 2), requires: [] };
      clips[c.id] = c;
    }
  };
  more('juggling', 8);
  more('falconry', 2);
  more('signals', 5);
  more('capoeira', 3);
  const disciplines = Object.fromEntries(['seamanship', 'juggling', 'falconry', 'signals', 'capoeira', 'dance'].map((k) => ['d_' + k, { label: k[0].toUpperCase() + k.slice(1) }]));
  installCustom({ clips, disciplines });
  try {
    assert.equal(Object.keys(DISCIPLINES.d_seamanship.nodes).length, Object.keys(clips).filter((id) => clips[id].skill.discipline === 'd_seamanship').length);
    assert.ok(Object.keys(DISCIPLINES.d_seamanship.nodes).length >= 32, 'the boarding clips among them');
    for (const size of [360, 680]) {
      assertTreeClear(layoutTree(null, size), `closed ${size}`);
      for (const key of DISCIPLINE_KEYS) {
        const L = layoutTree(key, size);
        assert.equal(L.nodes.length, Object.keys(DISCIPLINES[key].nodes).length);
        assertTreeClear(L, `${key} ${size}`);
      }
    }
    const L = layoutTree('d_seamanship', 680);
    assert.ok(L.view.w > 680 || L.view.h > 680, 'grown outward to take them in');
  } finally {
    installCustom({ clips: {} });
  }
});

test('round-trip: the library through export and import, with the agents; kept in the browser', () => {
  const c = newClip({ name: 'Salute', group: 'Signals and radio', length: 1.5 });
  setKey((c.bones.upperArmR = { amp: 1, keys: [] }).keys, 0.5, [-1.2, 0, 0.4]);
  c.events = [{ u: 0.3, type: 'sound', sound: 'stomp' }];
  c.skill = { discipline: 'd_drill', tier: 1, requires: [] };
  const lib = { clips: { [c.id]: c }, disciplines: { d_drill: { label: 'Drill', icon: '🎌', colour: '#aa3355' } } };
  const json = exportAll({ agents: [{ name: 'Sarge', kind: 'human' }], animSets: { knight: { walk: { speed: 0.9 } } }, custom: lib });
  const back = importAll(json);
  assert.equal(back.agents[0].name, 'Sarge');
  assert.equal(back.animSets.knight.walk.speed, 0.9);
  assert.deepEqual(back.custom.clips[c.id], normalizeClip(c));
  assert.deepEqual(back.custom.disciplines.d_drill, { label: 'Drill', icon: '🎌', colour: '#aa3355' });
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  saveCustom(back.custom, storage);
  const L = loadCustom(storage);
  assert.deepEqual(L, back.custom);
  installCustom(L);
  assert.equal(NODES.c_salute.d, 'd_drill');
  assert.equal(clipId('  Spin   kick! '), 'c_spinKick');
  installCustom({ clips: {} });
});

test('a clip that is gone: idle, with a warning (once); stand-ins and crowds: its group’s built-in pose', () => {
  const f = figure();
  const warn = console.warn, said = [];
  console.warn = (m) => said.push(m);
  try {
    f.play('c_noSuchClip', { fade: 0 });
    f.play('walk', { fade: 0 });
    f.play('c_noSuchClip', { fade: 0 });
  } finally {
    console.warn = warn;
  }
  assert.equal(f.shown, 'idle');
  assert.equal(said.length, 1);
  assert.match(said[0], /c_noSuchClip.*idle/);
  // (a figure that has played nothing custom: no layer)
  assert.equal(f.adjLayer, null);
  const c = newClip({ name: 'Strut', group: 'Moving', loop: true });
  const k = newClip({ name: 'Chop', group: 'Close combat' });
  const o = newClip({ name: 'Odd', group: 'My own group' });
  installCustom({ clips: { [c.id]: c, [k.id]: k, [o.id]: o } });
  assert.equal(fallbackClip(c.id), 'walk');
  assert.equal(fallbackClip(k.id), 'jab');
  assert.equal(fallbackClip(o.id), 'idle');
  assert.equal(fallbackClip('c_gone'), 'idle');
  installCustom({ clips: {} });
});
