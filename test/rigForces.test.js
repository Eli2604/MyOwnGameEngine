// FEAT-201 (PLAN3 GV `rigForces`): forces from a rig's animation, in its rig file, handled by the physics. The format
// (contacts on a bone or zone with a shape and an area; force clips keyed over time: push, pull, grip, strike, ram, a
// joint motor), the engine (sim/rigForces.js: pure, allocation-free, measured), the answers (a body by its mass and
// friction, a stuff by its strength, a motor against its load, a strike through resolveImpact), and the hand-coded
// cases moved onto the files giving the same results as their code did (test/fixtures/rigForcesGolden.json, recorded
// from the old code by test/rigForcesGolden.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CONTACT_SHAPES, FORCE_KINDS, shapeArea, normalizeContact, normalizeTrack, normalizeRigForces, contactAt, contactFace, keyValue,
  compileRigForces, sampleRigForces, answerBody, answerSolid, answerMotor, motorEnergy, motorSpeed, rigRamEnergy, strikeOutcome,
  stepRigForces, rigTrack, rigContact, sampleText, CRUSH,
} from '../src/sim/rigForces.js';
import { rigOf, readRigFile, rigFileText, BUILTIN_RIG_FILES, rigFileOfItem, withRigEdits, rigFile } from '../src/rig/rigFiles.js';

const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));

const RIG = {
  contacts: {
    palm: { bone: 'handR', shape: 'box', size: [0.1, 0.1, 0.03], mass: 3 },
    sucker: { bone: 'arm1', u: 0.8, shape: 'disc', size: [0.15, 0.02], mu: 1.2 },
    tip: { bone: 'arm1', u: 1, shape: 'sphere', size: [0.1], scale: 'k', mass: 10 },
  },
  forces: {
    shove: { length: 1, tracks: [{ contact: 'palm', kind: 'push', dir: [0, 0, 2], keys: [[0, 0], [0.5, 1000], [1, 0]] }] },
    jab: { length: 0.4, tracks: [{ contact: 'palm', kind: 'strike', keys: [[0.2, 6]] }] },
    pullIn: { length: 2, tracks: [{ contact: 'sucker', kind: 'grip', dir: [0, 0, -1], keys: [[0, 5000]] }, { joint: 'arm1', kind: 'motor', maxTorque: 2000, arm: 2, keys: [[0, 1.5]] }, { contact: 'tip', kind: 'push', by: 'arm1' }] },
  },
};

test('the format: contacts with a shape and an area, force tracks keyed over time; checked with the reason', () => {
  assert.deepEqual(CONTACT_SHAPES, ['box', 'sphere', 'disc', 'capsule', 'patch']);
  assert.deepEqual(FORCE_KINDS, ['push', 'pull', 'grip', 'strike', 'ram', 'motor', 'lift']);
  assert.ok(near(shapeArea('box', [0.1, 0.2, 1]), 0.02));
  assert.ok(near(shapeArea('sphere', [0.1]), Math.PI * 0.01));
  assert.ok(near(shapeArea('capsule', [0.1, 2]), 0.4));
  const c = normalizeContact('palm', RIG.contacts.palm);
  assert.ok(near(c.area, 0.01), 'its area from its shape when the file gives none');
  assert.equal(normalizeContact('x', { shape: 'patch', size: [0.2, 0.3], area: 0.05 }).area, 0.05, 'or as given');
  const t = normalizeTrack(RIG.forces.shove.tracks[0]);
  assert.deepEqual(t.dir, [0, 0, 1], 'its direction a unit vector');
  assert.deepEqual(t.keys[1], [0.5, 1000]);
  assert.deepEqual(normalizeTrack({ contact: 'a', keys: [{ t: 1, value: 2 }, { t: 0, value: 1 }] }).keys, [[0, 1], [1, 2]], 'keys as objects, sorted');
  assert.throws(() => normalizeTrack({ kind: 'push' }), /on a contact/);
  assert.throws(() => normalizeTrack({ kind: 'motor' }), /on a joint/);
  assert.throws(() => normalizeRigForces({ contacts: {}, forces: { a: { tracks: [{ contact: 'nope' }] } } }), /no contact “nope”/);
  // at a scale: a contact × k (area × k², mass × k³)
  const tip = contactAt(normalizeContact('tip', RIG.contacts.tip), 2);
  assert.ok(near(tip.area, Math.PI * 0.04) && tip.mass === 80 && tip.width === 0.4);
  // its face on a structure: no less than its least patch, as deep as it goes in
  const f = contactFace(normalizeContact('c', { shape: 'capsule', size: [0.2, 0.7], minVoxels: [1, 1, 1.5] }), 1, 0.4, 0);
  assert.deepEqual([f.width, f.height, +f.depth.toFixed(6)], [0.7, 0.4, 0.6]);
  assert.equal(contactFace(normalizeContact('c', { size: [1, 1, 0], min: [0, 0, 1.2] }), 1, 0.4, 2).depth, 2, 'into a thick wall: its thickness');
});

test('the rig files carry them: the dragon (its chest, its belly, its tail; the charge, the slam, the sweep) and the fighter (fist, foot, body; his strikes and kicks)', () => {
  for (const name of ['dragon', 'human']) {
    const f = readRigFile(BUILTIN_RIG_FILES[name]);
    assert.deepEqual(readRigFile(rigFileText(f)), f);
    const r = Object.values(f.rigs)[0];
    const N = normalizeRigForces(r);
    assert.ok(Object.keys(N.contacts).length >= 3 && Object.keys(N.forces).length >= 3, name);
  }
  const D = compileRigForces(rigOf('dragon'));
  assert.equal(rigTrack(D, 'charge', { kind: 'ram' }).share, 0.55);
  assert.equal(D.clips.sweep.tracks.filter((t) => t.by === 'tail').length, 6, 'six parts of the tail swung by its motor');
  const F = compileRigForces(rigOf('human'));
  assert.equal(rigContact(F, 'foot').mass, 8);
  assert.equal(rigContact(F, 'fist').mass, 3);
  // the strikes' clips say when each lands and how fast: the martial arts read them from the file (no numbers in code)
  return Promise.all([import('../src/ai/martialArts.js'), import('../src/ai/closeCombat.js')]).then(([{ MARTIAL }, { CLOSE }]) => {
    const src = readFileSync(new URL('../src/ai/martialArts.js', import.meta.url), 'utf8');
    let n = 0;
    for (const [id, M] of Object.entries(MARTIAL)) {
      if (!M.limb || !['kick', 'strike', 'sweep'].includes(M.kind)) continue;
      n++;
      const T = rigTrack(F, id, { kind: 'strike' });
      assert.ok(T, `${id} has its clip`);
      assert.deepEqual([...T.kt], M.hits ?? [M.hit], `${id}: when it lands`);
      assert.ok([...T.kv].every((v) => v === M.v), `${id}: at ${M.v} m/s`);
      assert.equal(M.dur, rigOf('human').forces[id].length, `${id}: as long as its clip`);
      assert.equal(CLOSE[id], M, `${id}: the same move in close combat's table`);
      assert.doesNotMatch(src.match(new RegExp(`^  ${id}: \\{.*$`, 'm'))[0], /\b(dur|hit|hits|v): /, `${id}: no moment or speed in code`);
      // (a punch lands on the knuckles, FEAT-202: the fingers' own contact; any other hand blow on the fist)
      assert.equal(T.contact, M.limb === 'hand' ? (id === 'chainPunch' ? 'knucklesR' : 'fist') : 'foot');
    }
    assert.equal(n, 13, 'the thirteen struck moves of the arts');
    // (the struck disarms and kicks of close combat: their moment and length too)
    for (const id of ['wristLock', 'forearmStrike', 'kickDisarm', 'pushKick', 'stomp']) {
      const c = rigOf('human').forces[id];
      assert.deepEqual([CLOSE[id].dur, CLOSE[id].hit], [c.length, c.tracks[0].keys[0][0]], id);
    }
  });
});

test('the engine: the tracks sampled at a time, the pressure the force over the area; strikes land in their step; a motor’s parts by their lever', () => {
  const R = compileRigForces(RIG);
  assert.equal(keyValue(R.clips.shove.tracks[0].kt, R.clips.shove.tracks[0].kv, 0.25), 500);
  assert.equal(sampleRigForces(R, 'shove', 0.24, 0.25), 1);
  const S = R.samples[0];
  assert.equal(S.F, 500);
  assert.ok(near(S.pressure, 5e4), '50 kPa on the palm');
  assert.match(sampleText(S), /push 500 N on palm \(0\.010 m²\): 50\.0 kPa/);
  // a strike: only in the step its moment falls in; its impulse, its energy, its peak force over the contact time
  assert.equal(sampleRigForces(R, 'jab', 0, 0.19), 0);
  assert.equal(sampleRigForces(R, 'jab', 0.19, 0.21), 1);
  assert.equal(R.samples[0].J, 18);
  assert.equal(R.samples[0].E, 54);
  assert.equal(R.samples[0].F, 1800, '18 N·s over 10 ms');
  assert.equal(sampleRigForces(R, 'jab', 0.21, 0.3), 0, 'once');
  // a grip, a motor, a part it swings (its torque at the part's lever: 2000 / (1 × 2))
  assert.equal(sampleRigForces(R, 'pullIn', 0, 1), 3);
  assert.equal(R.samples[1].kind, 'motor');
  assert.equal(R.samples[1].F, 1000);
  assert.equal(R.samples[2].F, 1000);
  assert.equal(sampleRigForces(R, 'nope', 0, 1), 0);
});

test('the other body answers by its mass and friction (held, slid, lifted); a stuff by its strength; a motor against its load', () => {
  // a 1 t container on steel (μ 0.4): 3 kN does not move it, 5 kN slides it, 12 kN up lifts it
  const box = { mass: 1000, mu: 0.4 };
  assert.equal(answerBody([3000, 0, 0], box).state, 'held');
  const s = answerBody([5000, 0, 0], box);
  assert.equal(s.state, 'slid');
  assert.ok(near(s.a[0], (5000 - 0.4 * 9810) / 1000), `${s.a[0]} m/s²`);
  const l = answerBody([0, 12000, 0], box);
  assert.equal(l.state, 'lifted');
  assert.ok(near(l.a[1], (12000 - 9810) / 1000));
  // pressed down it grips better: friction on the weight plus the push
  assert.equal(answerBody([4500, -2000, 0], box).state, 'held');
  // the pressure against the stuff: a boot's 2 kN on 0.025 m² (80 kPa) does not crush brick; a chisel's 2 kN on 1 cm² does
  assert.equal(answerSolid(2000 / 0.025, 'brick').crush, false);
  assert.equal(answerSolid(2000 / 0.0001 * 1000, 'brick').crush, true);
  assert.ok(CRUSH.steel > CRUSH.concrete && CRUSH.concrete > CRUSH.wood);
  // an arm (300 N·m at most) pushing a heavy container: held back; a light one: driven at its speed
  const arm = { maxTorque: 300, arm: 0.6 };
  const heavy = answerMotor(arm, 1000 * 9.81 * 0.4 * 0.6, 1.5);
  assert.ok(heavy.stalled && heavy.speed === 0 && near(heavy.force, 500), 'stalled: its 500 N at the hand');
  const light = answerMotor(arm, 100, 1.5);
  assert.ok(!light.stalled && light.speed === 1.5 && near(light.margin, 2 / 3));
  // the swung part's energy and speed; the ram's
  assert.ok(near(motorSpeed({ swing: 1.2, time: 0.4 }), 6));
  assert.ok(near(motorEnergy({ mass: 0.14, body: 2.5, inertia: 3 }, 3000, 3.6, 6), 0.5 * ((0.14 * 3000 * 3.6 * 3.6) / 3) * 36 * 2.5));
  assert.ok(near(rigRamEnergy({ mass: 3000, share: 0.55 }, 9, 1), 0.5 * 3000 * 81 * 0.55));
});

test('a strike goes through the one impact model (ballistics.js resolveImpact): a fist into flesh stops in it, a boot off steel at a graze glances', () => {
  const R = compileRigForces(RIG);
  sampleRigForces(R, 'jab', 0.19, 0.21);
  const S = R.samples[0];
  const flesh = strikeOutcome(S, 'flesh', [0, 0, 1], [0, 0, -1], { layer: [['flesh', 0.3]] });
  assert.equal(flesh.outcome, 'embed');
  assert.ok(flesh.depth > 0 && flesh.absorbed === 54, `all 54 J into him, ${flesh.depth.toFixed(4)} m in`);
  const glance = strikeOutcome(S, 'steel', [Math.cos(0.1), -Math.sin(0.1), 0], [0, 1, 0]);
  assert.equal(glance.outcome, 'ricochet');
});

test('the step: each active contact posed, what it touches found and answered; allocation-free and measured', () => {
  const R = compileRigForces(RIG);
  const box = { mass: 50, mu: 0.5 };
  const ans = { state: 'held', a: [0, 0, 0], N: 0, grip: 0 };
  const Fw = [0, 0, 0];
  const seen = [];
  const world = {
    pose: (S, pos, dir) => ((pos[0] = 0), (pos[1] = 1), (pos[2] = 0.4), true),
    touch: (S, pos) => (pos[2] > 0.3 ? box : null),
    apply: (S, hit) => {
      Fw[0] = S.dir[0] * S.F;
      Fw[1] = S.dir[1] * S.F;
      Fw[2] = S.dir[2] * S.F;
      answerBody(Fw, hit, ans);
      seen.push(ans.state);
    },
  };
  assert.equal(stepRigForces(R, 'shove', 0, 0.1), 0, 'no world: nothing');
  void world;
  const ids = R.samples.map((s) => s);
  const dt = 1 / 60;
  for (let t = 0; t < 1; t += dt) stepRigForces(R, 'shove', t, t + dt, world);
  assert.ok(seen.includes('held') && seen.includes('slid'), 'the crate held, then slid once the push beat its friction (245 N)');
  assert.ok(R.samples.every((s, i) => s === ids[i]), 'the same samples each step');
  // its cost: a clip of 24 tracks stepped 60 000 times
  const big = { contacts: Object.fromEntries(Array.from({ length: 24 }, (_, i) => [`c${i}`, { shape: 'sphere', size: [0.05], mass: 3 }])), forces: { all: { length: 1, tracks: Array.from({ length: 24 }, (_, i) => ({ contact: `c${i}`, kind: i % 3 ? 'push' : 'strike', dir: [0, 0, 1], keys: [[0, 0], [0.5, 900], [1, 0]] })) } } };
  const B = compileRigForces(big);
  const W = { pose: () => true, touch: () => box, apply: (S, hit) => answerBody(S.dir, hit, ans) };
  const t0 = performance.now();
  for (let n = 0; n < 60000; n++) stepRigForces(B, 'all', (n % 60) / 60, ((n % 60) + 1) / 60, W);
  const us = ((performance.now() - t0) * 1000) / 60000;
  console.log(`# rigForces: a 24-track clip step ${us.toFixed(2)} µs (${(us / 24).toFixed(3)} µs a track)`);
  assert.ok(us < 200, `${us.toFixed(1)} µs a step`);
  assert.equal(B.stats.steps, 60000);
});

test('the hand-coded cases on the files give the same results as their code did (the dragon’s walls; the strikes and kicks)', async () => {
  const { capture } = await import('./rigForcesGolden.mjs');
  const G = JSON.parse(readFileSync(new URL('./fixtures/rigForcesGolden.json', import.meta.url), 'utf8'));
  const N = capture();
  for (const k of Object.keys(G)) assert.deepEqual(N[k], G[k], k);
  assert.ok(G.chargeThin.ram.through && !G.chargeStout.ram.through && G.sweep.sweep.broke > 0 && G.slams[1].r.broke > G.slams[0].r.broke);
  assert.ok(Object.values(G.strikes).every((s) => s.hit), 'every strike landed');
});

test('the files are the source: a contact changed in the file changes what the physics does', async () => {
  const { DRAGON_FORCES, slam } = await import('../src/ai/dragonWalls.js');
  const { FIGHTER_FORCES, limbContact } = await import('../src/sim/closeCombat.js');
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const mk = () => {
    const sim = createSimulation({ world: { size: [20, 10, 14], h: 0.4, ground: 'soil' }, objects: [{ type: 'dragon', params: {}, x: 4, z: 7 }, { type: 'wall', params: { length: 6, height: 2.8, thickness: 1, material: 'brick' }, x: 12, z: 7 }], noFire: true });
    sim.step(0.05);
    return sim;
  };
  const go = () => {
    const sim = mk();
    const ai = Object.values(sim).find((x) => x?.constructor?.name === 'DragonAI') ?? sim.dragonAI;
    return slam(ai, sim.world.dragons[0], sim.world, [12, 0.4 + 2.8, 7], 16, 1);
  };
  const belly = rigContact(DRAGON_FORCES, 'belly');
  const was = go();
  const size = belly.size.slice();
  belly.size[0] = belly.size[1] = 0.6; // (a narrow belly: the same energy on a smaller patch goes deeper, fewer wide)
  const narrow = go();
  belly.size.splice(0, 3, ...size);
  assert.notDeepEqual(narrow, was, `the belly's face from the file (${JSON.stringify(was)} → ${JSON.stringify(narrow)})`);
  assert.deepEqual(go(), was, 'and back');
  // a fist of 3 kg, then of 30
  assert.equal(limbContact('hand').mass, 3);
  assert.equal(limbContact('foot').mass, 8);
  assert.equal(limbContact(undefined).id, 'body');
  assert.ok(FIGHTER_FORCES.contacts.length >= 3);
});

test('the Rig: the human’s rig file (his attach points, his contacts and forces); its contacts and forces saved with the editor’s changes', () => {
  const F = rigFileOfItem('human');
  assert.equal(F?.file, 'human');
  const file = withRigEdits(rigFile('human'), { human: { contacts: { ...F.rig.contacts, knee: { bone: 'kneeR', shape: 'sphere', size: [0.06], mass: 6 } }, forces: { ...F.rig.forces, kneeStrike: { length: 0.6, tracks: [{ contact: 'knee', kind: 'strike', keys: [[0.3, 5]] }] } } } });
  assert.ok(file.rigs.human.contacts.knee && file.rigs.human.forces.kneeStrike && file.rigs.human.attach);
  const R = compileRigForces(file.rigs.human);
  sampleRigForces(R, 'kneeStrike', 0.2, 0.4);
  assert.equal(R.samples[0].J, 30);
});

test('the Rig’s force test: a clip played against a test object (held, slid; holds or breaks in; a motor stalled by a heavy load), its contacts and tracks edited', async () => {
  const { FORCE_TESTS, startForcePreview, stepForcePreview, parseKeys, keysText, addContact, updateContact, removeContact, addForceClip, addForceTrack, updateForceTrack, removeForceTrack } = await import('../src/rig/rigForcesBench.js');
  assert.ok(FORCE_TESTS.crate && FORCE_TESTS.container && FORCE_TESTS.brickWall);
  const fighter = rigOf('human');
  // the shove: 600 N on a 50 kg crate (μ 0.5: 245 N) slides it; on a 24 t container it is held
  let P = startForcePreview(fighter, 'shove', 'crate');
  let f;
  for (let i = 0; i < 30; i++) f = stepForcePreview(P, 1 / 60);
  assert.ok(f.arrows.length === 1 && f.arrows[0].contact === 'fist' && f.arrows[0].F > 500, `an arrow on the fist: ${JSON.stringify(f.arrows[0])}`);
  assert.equal(f.object.state, 'slid');
  assert.ok(f.object.p[2] > 0.01, `pushed on: ${f.object.p}`);
  assert.match(f.lines.join('\n'), /push .* on fist .*kPa/);
  P = startForcePreview(fighter, 'shove', 'container');
  for (let i = 0; i < 30; i++) f = stepForcePreview(P, 1 / 60);
  assert.equal(f.object.state, 'held');
  assert.deepEqual(f.object.p, [0, 0, 0]);
  // a side kick on a brick wall: the boot’s pressure, it holds; through the impact model
  P = startForcePreview(fighter, 'sideKick', 'brickWall');
  const lines = [];
  for (let i = 0; i < 50; i++) lines.push(...stepForcePreview(P, 1 / 60).lines);
  assert.ok(lines.some((l) => /strike 7\.0 m\/s on foot .*→ .*it holds/.test(l)), lines.join(' | '));
  assert.ok(P.peak.F > 1000);
  // an arm motor against a container: stalled
  const arm = { contacts: { hand: { bone: 'handR', shape: 'sphere', size: [0.05] } }, forces: { lift: { length: 1, tracks: [{ joint: 'shoulderR', kind: 'motor', maxTorque: 300, arm: 0.6, keys: [[0, 1.5]] }] } } };
  P = startForcePreview(arm, 'lift', 'container');
  assert.match(stepForcePreview(P, 0.1).lines[0], /stalled/);
  P = startForcePreview(arm, 'lift', 'crate');
  assert.match(stepForcePreview(P, 0.1).lines[0], /drives at 1\.50/);
  assert.throws(() => startForcePreview(arm, 'nope'), /No force clip/);
  // editing: a knee, its clip, a track, its keys
  assert.deepEqual(parseKeys('0:0, 0.5:900 1:0'), [[0, 0], [0.5, 900], [1, 0]]);
  assert.equal(keysText([[0, 0], [0.5, 900]]), '0:0, 0.5:900');
  assert.throws(() => parseKeys('0:x'), /time:value/);
  let D = { contacts: fighter.contacts, forces: fighter.forces };
  D = addContact(D, { id: 'knee', bone: 'kneeR', shape: 'sphere', size: [0.06], mass: 6 });
  D = addContact(D, { id: 'knee' });
  assert.ok(D.contacts.knee && D.contacts.knee2, 'a name taken: the next');
  D = updateContact(D, 'knee', { size: [0.07] });
  D = addForceClip(D, 'kneeStrike', { length: 0.6 });
  assert.throws(() => addForceClip(D, 'kneeStrike'), /already/);
  D = addForceTrack(D, 'kneeStrike', { contact: 'knee', kind: 'strike', keys: [[0.3, 5]] });
  D = updateForceTrack(D, 'kneeStrike', 0, { keys: [[0.25, 5.5]] });
  assert.deepEqual(D.forces.kneeStrike.tracks[0].keys, [[0.25, 5.5]]);
  assert.throws(() => removeContact(D, 'knee'), /in clip/);
  D = removeForceTrack(D, 'kneeStrike', 0);
  D = removeContact(D, 'knee');
  assert.ok(!D.contacts.knee && fighter.contacts.knee === undefined, 'the file’s own untouched');
});

test('the workbench panel: Hit it › Forces plays a clip against an object, the arrows to the stage; contacts and tracks edited and saved into the rig file', async () => {
  const { installFakeDom } = await import('./fakeDom.js');
  installFakeDom();
  const { mountRigWorkbenchPanel, forceReadout } = await import('../src/rig/rigWorkbenchPanel.js');
  const m = new Map();
  const S = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  const frames = [];
  const host = document.createElement('div');
  document.body.append(host);
  const P = mountRigWorkbenchPanel({ host, storage: S, itemId: 'human', onForces: (f) => frames.push(f) });
  P.show('hit', 'human');
  assert.ok(Object.keys(P.forceDef().forces).includes('sideKick'), 'its rig file’s clips');
  P.playForces('shove', 'crate');
  assert.ok(P.forcePreview?.playing && frames.length === 1);
  for (let i = 0; i < 40; i++) P.tickForces(1 / 60);
  const f = frames.at(-1);
  assert.ok(f.arrows.length === 1 && f.object.state === 'slid');
  assert.match(forceReadout(f), /peak 0\.60 kN/);
  P.stopForces();
  assert.equal(frames.at(-1), null, 'the arrows off');
  // edited: a knee and its strike, saved into the human's file
  P.addContact({ id: 'knee', bone: 'kneeR', shape: 'sphere', size: [0.06], mass: 6 });
  P.addForceClip('kneeStrike', { length: 0.6 });
  P.addForceTrack('kneeStrike', { contact: 'knee', kind: 'strike', keys: [[0.3, 5]] });
  assert.equal(P.forceClip, 'kneeStrike');
  const file = await P.saveToFile({ download: false });
  assert.ok(file.rigs.human.contacts.knee && file.rigs.human.forces.kneeStrike.tracks.length === 1, 'in the file');
  assert.ok(file.rigs.human.forces.sideKick, 'with the rest of it');
  P.updateForceTrack('kneeStrike', 0, { contact: 'nope' });
  assert.match(P.status, /No contact “nope”/);
});
