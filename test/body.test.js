import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BODY_FIELDS, BODY_KEYS, BODY_PRESETS, BODY_PRESET_KEYS, normalizeBody, bodyPreset, stature, bodyStats, legK, isAverage } from '../src/sim/body.js';
import { SEGMENTS, segmentsOf, structuresOf, vesselRun, hitAt, pathThrough, posed } from '../src/sim/anatomy.js';
import { anatomyRecord } from '../src/sim/wounds.js';
import { normalizeAgent, putAgent, saveLibrary, loadLibrary, agentToMan, squadFromAgents } from '../src/ai/agents.js';
import { mobility } from '../src/ai/loadout.js';
import { MODELS } from '../src/models/index.js';
import { buildScene } from '../src/models/voxelizer.js';
import { climbDims, BODY as CLIMB_BODY } from '../src/ai/climb.js';
import { operatorClips, OperatorFigure, weaponKit, solve, pose0, REST } from '../src/operator/rig.js';
import { AnatomyVision, anatomyGroups } from '../src/render/anatomyVision.js';

const EXTREMES = {
  ...Object.fromEntries(BODY_PRESET_KEYS.map((k) => [k, bodyPreset(k)])),
  allMin: normalizeBody(Object.fromEntries(BODY_KEYS.map((k) => [k, BODY_FIELDS[k].min]))),
  allMax: normalizeBody(Object.fromEntries(BODY_KEYS.map((k) => [k, BODY_FIELDS[k].max]))),
  longThin: normalizeBody(Object.fromEntries(BODY_KEYS.map((k) => [k, /W$|torsoW|hips|shoulders/.test(k) ? BODY_FIELDS[k].min : BODY_FIELDS[k].max]))),
  shortWide: normalizeBody(Object.fromEntries(BODY_KEYS.map((k) => [k, /W$|torsoW|hips|shoulders/.test(k) ? BODY_FIELDS[k].max : BODY_FIELDS[k].min]))),
};

test('body: the bones\' lengths give the height (not a scale); the average man is 1.80 m and null', () => {
  assert.equal(normalizeBody({}), null, 'the average man: nothing kept');
  assert.equal(bodyPreset('average'), null);
  assert.ok(Math.abs(stature(null) - 1.8) < 1e-9);
  // each length adds its own share, and only its own
  const longer = (k, cm) => assert.ok(Math.abs(stature(normalizeBody({ [k]: 1.1 })) - 1.8 - cm / 1000) < 1e-6, k);
  longer('thigh', 43);
  longer('shin', 42);
  longer('chest', 37);
  longer('neck', 13);
  for (const k of ['upperArm', 'foreArm', 'hand', 'torsoW', 'shoulders', 'hips', 'thighW']) assert.ok(Math.abs(stature(normalizeBody({ [k]: 1.15 })) - 1.8) < 1e-9, `${k} does not change the height`);
  // fields kept in their range
  const n = normalizeBody({ thigh: 9, shin: -2, head: 'big' });
  assert.equal(n.thigh, BODY_FIELDS.thigh.max);
  assert.equal(n.shin, BODY_FIELDS.shin.min);
  assert.equal(n.head, 1);
  assert.equal(normalizeBody({ preset: 'tallLean' }).thigh, BODY_PRESETS.tallLean.thigh, 'a preset fills what is not given');
});

test('body: the presets are distinct (height, mass, build), and what follows from them (reach, stride, mobility)', () => {
  const S = BODY_PRESET_KEYS.map((k) => [k, bodyStats(bodyPreset(k))]);
  for (let i = 0; i < S.length; i++)
    for (let j = i + 1; j < S.length; j++) {
      const [a, A] = S[i], [b, B] = S[j];
      assert.ok(Math.abs(A.stature - B.stature) > 0.02 || Math.abs(A.mass - B.mass) > 5, `${a} and ${b} differ`);
    }
  const st = Object.fromEntries(S);
  assert.ok(st.tallLean.stature > 1.9 && st.shortStocky.stature < 1.65 && st.teen.stature < st.woman.stature && st.woman.stature < st.average.stature);
  assert.ok(st.heavy.mass > 100 && st.teen.mass < 60 && st.shortStocky.mass > st.average.mass, 'mass by volume');
  assert.ok(st.tallLean.reach > st.average.reach && st.average.reach > st.woman.reach);
  assert.ok(st.tallLean.stride > 1 && st.shortStocky.stride < 1);
  // his stride and reach in his mobility (ai/loadout.js): a tall man walks faster and climbs higher
  const m0 = mobility(30), mt = mobility(30, { build: bodyPreset('tallLean') }), ms = mobility(30, { build: bodyPreset('shortStocky') });
  assert.ok(mt.walk > m0.walk && m0.walk > ms.walk);
  assert.ok(mt.climb > m0.climb && m0.climb > ms.climb);
  assert.ok(mobility(30, { build: bodyPreset('heavy') }).fraction < m0.fraction, 'a heavy man carries the same load more easily');
});

test('anatomy: bones, vessels and organs scale with the body and stay inside it, for every preset and the extremes', () => {
  assert.equal(segmentsOf(null), SEGMENTS, 'the average man: SEGMENTS themselves');
  const inCapsule = (s, p, slack = 0) => {
    const ab = s.b.map((v, i) => v - s.a[i]);
    const L2 = ab.reduce((q, v) => q + v * v, 0);
    let t = ab.reduce((q, v, i) => q + v * (p[i] - s.a[i]), 0) / L2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(...p.map((v, i) => v - (s.a[i] + ab[i] * t))) <= s.r + slack;
  };
  for (const [name, B] of Object.entries(EXTREMES)) {
    const segs = segmentsOf(B);
    assert.equal(segs.length, SEGMENTS.length);
    const S = Object.fromEntries(segs.map((s) => [s.id, s]));
    for (const s of segs) {
      assert.ok(s.bone.r < s.r, `${name}: ${s.id}'s bone inside it`);
      if (s.bone.back) assert.ok(s.bone.back + s.bone.r < s.r, `${name}: ${s.id}'s spine inside it`);
      for (const v of s.vessels) for (const t of [v.t[0], (v.t[0] + v.t[1]) / 2, v.t[1]]) assert.ok(vesselRun(v, t)[1] * s.r + v.r < s.r, `${name}: ${v.name} inside ${s.id}`);
    }
    // the organs (sim/anatomy.js STRUCTURES) inside his trunk or head, moved with them
    const inside = (p) => segs.some((s) => inCapsule(s, p, s.dz ? 0.02 : 0));
    for (const o of structuresOf(B)) {
      if (o.kind === 'organ' && o.ell) assert.ok(inside(o.ell.c), `${name}: ${o.name}'s centre inside him`);
    }
    // the joints meet: each limb starts where the one above it ends
    for (const t of ['L', 'R']) {
      for (const [p, c] of [['upperArm', 'foreArm'], ['foreArm', 'hand'], ['thigh', 'shin'], ['shin', 'foot']]) assert.ok(Math.hypot(...S[p + t].b.map((v, i) => v - S[c + t].a[i])) < 1e-9, `${name}: ${p}${t} to ${c}${t}`);
    }
    // standing on his feet, his head at his height
    assert.ok(Math.abs(S.footL.a[1] - 0.1 * (B?.foot ?? 1)) < 1e-9, `${name}: his ankle over the ground`);
    const top = S.head.b[1] + S.head.r * 0.4;
    assert.ok(Math.abs(top - stature(B)) < 0.12, `${name}: his head near his height (${top.toFixed(2)} for ${stature(B).toFixed(2)})`);
  }
  // scaled with their bones: a broad man's femur thicker, a tall man's longer
  const fem = (B) => segmentsOf(B).find((s) => s.id === 'thighL');
  assert.ok(fem(bodyPreset('heavy')).bone.r > fem(null).bone.r && fem(bodyPreset('heavy')).bone.fracture > fem(null).bone.fracture);
  const len = (s) => Math.hypot(...s.b.map((v, i) => v - s.a[i]));
  assert.ok(len(fem(bodyPreset('tallLean'))) > len(fem(null)) * 1.1);
});

test('hits: the same world point meets different structures in a tall and a short man; each his own', () => {
  const man = (B) => ({ p: [0, 0, 0], yaw: 0, body: B });
  const tall = man(bodyPreset('tallLean')), short = man(bodyPreset('shortStocky')), avg = man(null);
  // at the height of a tall man's chest: a short man's neck or head
  assert.equal(hitAt(tall, [0, 1.45, 0.05]).seg.id, 'chest');
  assert.notEqual(hitAt(short, [0, 1.45, 0.05]).seg.id, 'chest');
  // a round from the front at 1.5 m: through a tall man's heart, a short man's skull and brain
  const shot = (e, y) => anatomyRecord(e, 'torso', 'rifle', [0.02, y, 0.06], [0, 0, -1]);
  const rt = shot(tall, 1.5), rs = shot(short, 1.5);
  assert.equal(rt.seg, 'chest');
  assert.ok(rt.organs.includes('heart') && !rt.bone);
  assert.equal(rs.seg, 'head');
  assert.ok(rs.organs.includes('brain') && rs.boneName === 'skull');
  // low: a tall man's knee is higher; a round at 0.55 m meets his shin, an average man's thigh
  const knee = (e) => hitAt(e, [0.115, 0.55, 0.03])?.seg.id;
  assert.equal(knee(tall), 'shinL');
  assert.equal(knee(avg), 'thighL');
  // crouched, he folds at his own knees
  const ct = posed({ ...tall, crouch: true }).find((P) => P.seg.id === 'head'), ca = posed({ ...avg, crouch: true }).find((P) => P.seg.id === 'head');
  assert.ok(ct.b[1] > ca.b[1] + 0.1, 'a tall man crouched is still taller');
  // the path is through his own segments
  const P = hitAt(tall, [0.02, 1.42, 0.08]);
  const path = pathThrough(tall, P, [0.02, 1.42, 0.08], [0, 0, -1], 0.45);
  assert.ok(path.organs.includes('heart') && pathThrough(avg, hitAt(avg, [0.02, 1.42, 0.08]), [0.02, 1.42, 0.08], [0, 0, -1], 0.45).organs.every((o) => o !== 'heart'), "his heart higher than the average man's");
});

/** Stand-in assets: boxes for the sculpted meshes (no workers, no document), the real clips and weapon kit. */
const clips = operatorClips();
function stubAssets() {
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  return Object.assign({
    person: [geo()], carrier: geo(), sling: geo(), rifle: geo(), mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null,
    drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips,
  }, weaponKit());
}

test('figure: his feet stay on the ground and his hands reach the grip, whatever his body; the bind follows the bones', () => {
  const A = stubAssets();
  const wp = (o) => o.getWorldPosition(new THREE.Vector3());
  const grip = (f, s) => f.bones.weapon.localToWorld(REST['hand' + s].clone().sub(REST.weapon));
  const at = (B, clip) => {
    const f = new OperatorFigure(A);
    f.setBody(B);
    f.play(clip, { fade: 0 });
    f.current.time = 0; // (a clip may start at a phase of its own: the same for both)
    for (let i = 0; i < 12; i++) f.update(1 / 30);
    f.group.updateMatrixWorld(true);
    return f;
  };
  for (const clip of ['idle', 'aim', 'crouch', 'kneelAim', 'walk']) {
    const f0 = at(null, clip);
    for (const k of ['tallLean', 'woman', 'shortStocky', 'heavy']) {
      const B = bodyPreset(k);
      const f = at(B, clip);
      // the ankle as high as the clip has the average man's, by his legs (planted: at his ankle's height)
      for (const s of ['L', 'R']) {
        const want = 0.1 * (B.foot ?? 1) + legK(B) * (wp(f0.bones['foot' + s]).y - 0.1);
        assert.ok(Math.abs(wp(f.bones['foot' + s]).y - want) < 0.004, `${k} ${clip}: foot${s} ${wp(f.bones['foot' + s]).y.toFixed(3)} for ${want.toFixed(3)}`);
      }
      // the hands on the weapon's grips (a short man's arms within a couple of cm at full stretch)
      for (const s of ['L', 'R']) if (wp(f0.bones['hand' + s]).distanceTo(grip(f0, s)) < 0.005) assert.ok(wp(f.bones['hand' + s]).distanceTo(grip(f, s)) < 0.02, `${k} ${clip}: hand${s} on the grip`);
    }
  }
  // standing still, his head where his height puts it
  for (const k of ['tallLean', 'shortStocky']) {
    const B = bodyPreset(k);
    const f = at(B, 'idle');
    assert.ok(Math.abs(wp(f.bones.head).y - wp(at(null, 'idle').bones.head).y - (stature(B) - 1.8 - 0.2 * ((B.head ?? 1) - 1))) < 0.03, k);
  }
  // the bind: each bone's inverse carries its map (the shared sculpt skinned onto his bones), the average man's back again
  const f = at(bodyPreset('tallLean'), 'idle');
  const i = f.skel.bones.indexOf(f.bones.thighR);
  const v = new THREE.Vector3(-0.112, 0.52, 0.045).applyMatrix4(f.skel.boneInverses[i]);
  assert.ok(v.length() > 0.47, 'the knee further down the tall man\'s thigh');
  f.setBody(null);
  assert.ok(isAverage(f.body));
  assert.ok(new THREE.Vector3(-0.112, 0.52, 0.045).applyMatrix4(f.skel.boneInverses[i]).distanceTo(new THREE.Vector3(-0.012, -0.43, 0.045)) < 1e-6);
  assert.ok(f.bones.shinR.position.distanceTo(REST.shinR.clone().sub(REST.thighR)) < 1e-9);
  // his helmet and hit zones with him; a beard bound later keeps his body's inverses
  const g = at(bodyPreset('shortStocky'), 'idle');
  assert.ok(Math.abs(g.parts.helmet.scale.x - BODY_PRESETS.shortStocky.head) < 1e-6);
  const zt = g.zones.find((m) => m.userData.zone.k === 'thighR');
  assert.ok(zt.scale.y < 0.43 * 0.9 && zt.scale.x > 0.095 * 1.1, 'the thigh zone shorter and wider');
  const before = g.skel.boneInverses[i].clone();
  g.setLooks({ hair: 'beard' });
  assert.ok(g.skel.boneInverses[i].equals(before));
});

test('figure: the x-ray and echo of his own anatomy on his bones (the Rig), and the world\'s vision by his body', () => {
  const f = new OperatorFigure(stubAssets());
  f.setBody(bodyPreset('tallLean'));
  f.showAnatomy('xray');
  // (cheap: one skinned mesh a material on his skeleton, a bone per segment in it)
  assert.equal(f.anatomyParts.length, 2, 'the bones and the outline of his body: two draws');
  assert.ok(f.anatomyParts.every((m) => m.isSkinnedMesh && m.skeleton === f.skel));
  assert.ok(f.anatomyParts.reduce((n, m) => n + m.geometry.userData.parts, 0) >= 2 * SEGMENTS.length);
  f.group.updateMatrixWorld(true);
  f.skel.update();
  /** The skinned vertices on a bone of his (the world). */
  const onBone = (bone) => {
    const k = f.skel.bones.indexOf(bone), out = [];
    for (const m of f.anatomyParts) {
      const si = m.geometry.attributes.skinIndex;
      for (let i = 0; i < si.count; i++) if (si.getX(i) === k) out.push(m.localToWorld(m.getVertexPosition(i, new THREE.Vector3())));
    }
    return out;
  };
  // the skull on his head, at his height
  const sk = onBone(f.bones.head);
  const c = sk.reduce((s, v) => s.add(v), new THREE.Vector3()).multiplyScalar(1 / sk.length);
  assert.ok(Math.abs(c.y - segmentsOf(f.body).find((s) => s.id === 'head').a[1] - 0.1) < 0.12, `skull at ${c.y}`);
  f.showAnatomy('echo');
  assert.ok(f.anatomyParts.length <= 5, `echo: ${f.anatomyParts.length} draws`);
  assert.ok(onBone(f.bones.spine).length > 100, 'the great vessels on his spine');
  f.setBody(bodyPreset('teen'));
  assert.equal(f.anatomyMode, 'echo', 'kept through a change of body');
  f.showAnatomy('off');
  assert.equal(f.anatomyParts.length, 0);
  // the world's vision: a figure per body
  const v = new AnatomyVision(new THREE.Group());
  v.setWorld({ enemies: [{ p: [0, 0, 0], body: bodyPreset('tallLean') }, { p: [1, 0, 0] }] });
  v.setMode('xray');
  v.update(0.016, [0, 1.6, 0]);
  assert.equal(Object.keys(v.cache).length, 2, 'his own, and the average man\'s');
  // (a group a segment: the anatomy's structures with the segment each moves with)
  assert.equal(anatomyGroups('echo', null).size, SEGMENTS.length);
});

test('library: the body saved with the agent and loaded back; carried into a squad, its men, and Play', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const lib = [];
  putAgent(lib, { name: 'Tall', kind: 'human', body: { ...BODY_PRESETS.tallLean, preset: 'tallLean' } });
  putAgent(lib, { name: 'Dog', kind: 'dog', body: { thigh: 1.2 } });
  putAgent(lib, { name: 'Plain', kind: 'human' });
  assert.ok(saveLibrary(lib, storage));
  const back = loadLibrary(storage);
  const tall = back.find((a) => a.name === 'Tall');
  assert.deepEqual(tall.body, bodyPreset('tallLean'));
  assert.equal(back.find((a) => a.name === 'Dog').body, null, 'a dog has no human body');
  assert.equal(back.find((a) => a.name === 'Plain').body, null);
  assert.deepEqual(normalizeAgent(tall).body, tall.body, 'stable');
  // into a squad and its men in Play
  const man = agentToMan(tall);
  assert.deepEqual(man.body, tall.body);
  assert.equal(agentToMan(back.find((a) => a.name === 'Plain')).body, undefined);
  const node = squadFromAgents({ members: [tall, back.find((a) => a.name === 'Plain')] });
  assert.deepEqual(node.params.men[0].body, tall.body);
  const built = MODELS.squad.build(node.params);
  const e = built.enemies.find((q) => q.name === 'Tall');
  assert.deepEqual(e.body, tall.body, 'the man in the scene carries his body');
  assert.ok(!built.enemies.find((q) => q.name === 'Plain').body);
  // Play: the scene's man in the world carries it (his hit tests, his figure, his pace)
  const { world } = buildScene({ world: { size: [10, 4, 10], h: 0.2 }, objects: [{ ...node, x: 5, z: 5 }] });
  const w = world.enemies.find((q) => q.name === 'Tall');
  assert.deepEqual(w.body, tall.body);
  assert.equal(hitAt({ ...w, p: [0, 0, 0], yaw: 0 }, [0.115, 0.55, 0.03]).seg.id, 'shinL', 'his own anatomy');
  assert.ok(node.params.men[0].body && MODELS.squad.build(node.params).enemies.length >= 2);
});

test('climbing: his reach, legs and shoulders from his body (ai/climb.js)', () => {
  assert.equal(climbDims(null), CLIMB_BODY);
  const t = climbDims(bodyPreset('tallLean')), s = climbDims(bodyPreset('shortStocky'));
  assert.ok(t.arm > CLIMB_BODY.arm && t.leg > CLIMB_BODY.leg && s.arm < CLIMB_BODY.arm && s.shoulderW > CLIMB_BODY.shoulderW);
  assert.ok(s.mass > CLIMB_BODY.mass && t.mass < CLIMB_BODY.mass);
});
