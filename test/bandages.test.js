import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

// FEAT-435 (WP-BANDAGE; the user's request of 2026-12-30: "make bandages for fingers, head, body and also allow this to be
// used for crowds, and through the editor"): bandages as entries in his looks (sim/bandages.js), fitted round his skin and
// drawn by rung (operator/bandages.js), worn by crowds by personLooks.json's rules, put on in the editor and by the assistant
// (editor/assistantBandages.js), drawn where the simulation bandaged a wound and stopping its bleeding when put on by hand.

const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
const B = await import('../src/sim/bandages.js');
const { BANDAGES, BANDAGE_KINDS, normalizeBandage, normalizeBandages, withBandage, withoutBandage, coversWound, simBandages, crowdBandages, hullRadii, fitBand, bandArrays, bloodTint, bandageSegs } = B;
const { personLooks, PERSON_RULES } = await import('../src/sim/personLooks.js');
const { stepPhysiology } = await import('../src/sim/physiology.js');
const { anatomyRecord } = await import('../src/sim/wounds.js');
const { normalizeAgent } = await import('../src/ai/agents.js');
const OB = await import('../src/operator/bandages.js');
const { REST, BI, BONES } = await import('../src/operator/rig.js');
const { bandagedOn } = await import('../src/render/bodyWeatherFx.js');

test('the rules: every kind has its place, width and turns; every state its look; the sim maps every anatomy segment', () => {
  assert.deepEqual(BANDAGE_KINDS, ['plaster', 'finger', 'hand', 'wrist', 'forearm', 'upperArm', 'thigh', 'shin', 'torso', 'forehead', 'eye', 'chin', 'pad', 'sling']);
  for (const [k, K] of Object.entries(BANDAGES.kinds)) {
    assert.ok(['finger', 'hand', 'wrist', 'limb', 'torso', 'head', 'pad', 'sling'].includes(K.on), k);
    assert.ok(K.width[0] <= K.width[2] && K.width[2] <= K.width[1], `${k} width`);
    assert.ok(K.turns[0] <= K.turns[2] && K.turns[2] <= K.turns[1], `${k} turns`);
    assert.ok(BANDAGES.colours[K.colour], `${k} colour`);
    assert.ok(Array.isArray(BANDAGES.covers[k]), `${k} covers`);
  }
  assert.deepEqual(Object.keys(BANDAGES.states), ['clean', 'bloodied', 'dirty', 'wet']);
  for (const seg of ['head', 'neck', 'chest', 'abdomen', 'pelvis', 'upperArm', 'foreArm', 'hand', 'thigh', 'shin', 'foot']) assert.ok(BANDAGES.kinds[BANDAGES.fromSeg[seg]], seg);
  // (detail by distance: the full wrap close up, a band near and as a figure, none in the crowd; small ones gone sooner)
  assert.deepEqual(BANDAGES.ladder.close, 'full');
  assert.equal(BANDAGES.ladder.crowd, 'none');
  assert.equal(BANDAGES.ladder.small.figure, 'none');
});

test('an entry kept whole and compact: a finger its segment and side, a sided kind its side, widths and turns within range, the defaults left out', () => {
  assert.deepEqual(normalizeBandage('forehead'), { kind: 'forehead' });
  assert.deepEqual(normalizeBandage({ kind: 'plaster', at: 'ringL1' }), { kind: 'plaster', at: 'ringL1', side: 'L' });
  assert.deepEqual(normalizeBandage({ kind: 'finger', at: 'nonsense' }), { kind: 'finger', at: 'indexR2', side: 'R' });
  assert.equal(normalizeBandage({ kind: 'forearm' }).side, 'R');
  assert.equal(normalizeBandage({ kind: 'forearm', side: 'L', at: 7 }).at, 1);
  assert.equal(normalizeBandage({ kind: 'forearm', width: 9 }).width, BANDAGES.kinds.forearm.width[1]);
  assert.equal(normalizeBandage({ kind: 'forearm', width: BANDAGES.kinds.forearm.width[2] }).width, undefined, 'the default left out');
  assert.equal(normalizeBandage({ kind: 'torso', at: 3 }).at, BANDAGES.kinds.torso.range[1]);
  assert.deepEqual(normalizeBandage({ kind: 'thigh', state: 'bloodied', blood: 2, layer: 'over' }), { kind: 'thigh', side: 'R', state: 'bloodied', blood: 1, layer: 'over' });
  assert.equal(normalizeBandage({ kind: 'thigh', state: 'clean', blood: 0.5 }).blood, undefined, 'blood only on a bloodied one');
  assert.equal(normalizeBandage({ kind: 'nope' }), null);
  assert.equal(normalizeBandages([]), null);
  assert.equal(normalizeBandages(null), null);
  assert.deepEqual(normalizeBandages('forehead,pad').map((e) => e.kind), ['forehead', 'pad']);
  // (at most max: the oldest dropped)
  let L = null;
  for (let i = 0; i < BANDAGES.max + 3; i++) L = withBandage(L, { kind: 'pad', p: [0, 1 + i * 0.01, 0.1] });
  assert.equal(L.length, BANDAGES.max);
  assert.ok(Math.abs(L.at(-1).p[1] - (1 + (BANDAGES.max + 2) * 0.01)) < 1e-6, 'the newest kept');
  assert.equal(withoutBandage(L, 'all'), null);
  assert.equal(withoutBandage(L, 0).length, BANDAGES.max - 1);
});

test('what a bandage covers: its kind\'s segments on its side; a pad near the wound; a wound bandaged by hand bleeds less in the sim', () => {
  assert.deepEqual(bandageSegs({ kind: 'forearm', side: 'L' }), ['foreArmL']);
  assert.deepEqual(bandageSegs({ kind: 'plaster', at: 'indexR2' }), ['handR']);
  assert.deepEqual(bandageSegs({ kind: 'torso' }), ['chest', 'abdomen']);
  assert.ok(coversWound([{ kind: 'shin', side: 'L' }], { seg: 'shinL', at: [0.1, 0.3, 0] }));
  assert.ok(!coversWound([{ kind: 'shin', side: 'R' }], { seg: 'shinL', at: [0.1, 0.3, 0] }));
  assert.ok(coversWound([{ kind: 'pad', p: [0.05, 1.2, 0.12] }], { seg: 'chest', at: [0.06, 1.21, 0.11] }));
  assert.ok(!coversWound([{ kind: 'pad', p: [0.05, 1.2, 0.12] }], { seg: 'chest', at: [-0.1, 1.0, 0.11] }));
  // (sim/physiology.js: a new wound under a bandage he wears from the editor is bandaged: what clots bleeds a fifth)
  const m = { p: [0, 0, 0], yaw: 0, health: 1e6, kit: { medkit: 'none' } };
  const r = anatomyRecord(m, 'armR', 'knife', [-0.26, 1.02, 0.03], [0, 0, -1]);
  assert.ok(r, 'a wound');
  const side = /[LR]$/.exec(r.seg)?.[0] ?? 'R';
  const kind = /^foreArm/.test(r.seg) ? 'forearm' : /^upperArm/.test(r.seg) ? 'upperArm' : 'hand';
  m.looks = { bandages: [{ kind, side }] };
  m.woundList = [{ ...r, t: 0 }];
  stepPhysiology({ world: { time: 0, enemies: [m], events: [] }, ai: { damage() {} } }, 0.5);
  assert.equal(m.woundList[0].ph.bandaged, true, `${r.seg} under a ${kind} bandage`);
  const n = { p: [0, 0, 0], yaw: 0, health: 1e6, kit: { medkit: 'none' }, looks: { bandages: [{ kind: 'forehead' }] }, woundList: [{ ...r, t: 0 }] };
  stepPhysiology({ world: { time: 0, enemies: [n], events: [] }, ai: { damage() {} } }, 0.5);
  assert.equal(n.woundList[0].ph.bandaged, false, 'a bandage elsewhere does not');
});

test('the simulation\'s bandaged wounds as entries: the kind its segment is drawn as, over its hit mark, bloodied; on the figure by bodyWeatherFx', () => {
  const W = [
    { seg: 'foreArmL', at: [0.26, 1.0, 0.05], t: 3, bleed: 0.5, ph: { bandaged: true } },
    { seg: 'chest', at: [0.05, 1.25, 0.14], t: 4, bleed: 2, ph: { bandaged: false } },
    { seg: 'neck', at: [0.02, 1.5, 0.05], t: 5, bleed: 0.2, ph: { bandaged: true } },
  ];
  const marks = [{ t: 3, p: [0.27, 1.01, 0.06] }, { t: 9, p: [0, 0, 0] }];
  const S = simBandages(W, marks);
  assert.equal(S.length, 2);
  assert.deepEqual([S[0].kind, S[0].side, S[0].state, S[0].layer], ['forearm', 'L', 'bloodied', 'over']);
  assert.deepEqual(S[0].w, [0.27, 1.01, 0.06], 'over its hit mark');
  assert.ok(S[0].blood > BANDAGES.sim.blood[0] && S[0].blood <= BANDAGES.sim.blood[1]);
  assert.equal(S[1].kind, 'pad');
  assert.deepEqual(S[1].p, [0.02, 1.5, 0.05], 'a pad where it went in, no mark at its time');
  assert.equal(simBandages([{ seg: 'chest', ph: {} }]), null);
  // (render/bodyWeatherFx.js: worked out again only when the count changes)
  const f = {}, e = { woundList: W, hitMarks: marks };
  bandagedOn(f, e);
  assert.equal(f.simBandages.length, 2);
  const was = f.simBandages;
  bandagedOn(f, e);
  assert.equal(f.simBandages, was, 'the same while nothing changed');
  W[1].ph.bandaged = true;
  bandagedOn(f, e);
  assert.equal(f.simBandages.length, 3);
});

test('crowds: none by default; a preset or a share of them by seed, the same each time; his own bandages win (personLooks.json bandages)', () => {
  const R = PERSON_RULES.bandages;
  assert.ok(R?.presets?.fieldHospital && R.presets.everyday && R.presets.battle, 'the presets');
  for (const P of Object.values(R.presets)) for (const k of Object.keys(P.where ?? {})) assert.ok(BANDAGES.kinds[k], k);
  assert.equal(crowdBandages('a', undefined, R), null, 'the default: nobody');
  const N = 400;
  const share = (w) => Array.from({ length: N }, (_, i) => crowdBandages('p' + i, w, R)).filter(Boolean).length / N;
  const fh = share('fieldHospital');
  assert.ok(Math.abs(fh - R.presets.fieldHospital.share) < 0.08, `field hospital ${fh}`);
  const ev = share('everyday');
  assert.ok(ev < 0.1, `everyday ${ev}`);
  assert.ok(Math.abs(share(0.5) - 0.5) < 0.08, 'a share');
  assert.deepEqual(crowdBandages('p7', 'fieldHospital', R), crowdBandages('p7', 'fieldHospital', R), 'by seed');
  // (through personLooks: his looks' wounded; his own list wins)
  const seeds = Array.from({ length: 60 }, (_, i) => 'q' + i);
  const L = seeds.map((s) => personLooks({ seed: s, wounded: 'fieldHospital' }));
  assert.ok(L.filter((x) => x.bandages?.length).length > 30, 'most of a field hospital bandaged');
  assert.ok(seeds.every((s) => !personLooks({ seed: s }).bandages), 'nobody unasked');
  const own = [{ kind: 'eye', side: 'L' }];
  assert.equal(personLooks({ seed: 'q1', wounded: 'fieldHospital', bandages: own }).bandages, own);
});

test('the fit: a taut hull round the skin (a circle its radius, a square no smaller than it), ring by ring along the band', () => {
  const circ = [];
  for (let k = 0; k < 64; k++) circ.push(0.05 * Math.cos((k / 64) * 2 * Math.PI), 0.05 * Math.sin((k / 64) * 2 * Math.PI));
  const H = hullRadii(circ, 64, 24, 0.01);
  for (const r of H) assert.ok(Math.abs(r - 0.05) < 0.0015, `circle ${r}`);
  const sq = [-0.04, -0.04, 0.04, -0.04, 0.04, 0.04, -0.04, 0.04, 0, 0, 0.01, 0.01];
  const S = hullRadii(sq, 6, 16, 0.01);
  for (const r of S) assert.ok(r >= 0.0399 && r <= 0.0566, `square ${r}`);
  assert.ok(hullRadii([0.1, 0], 1, 8, 0.03).every((r) => r === Math.fround(0.03)), 'too few: the fallback');
  // (a cylinder of points along y of radius 0.045 round x = 0.2: the band's radii 0.045 at every ring)
  const P = [];
  for (let y = 0.9; y <= 1.1; y += 0.005) for (let k = 0; k < 32; k++) P.push(0.2 + 0.045 * Math.cos((k / 32) * 2 * Math.PI), y, 0.045 * Math.sin((k / 32) * 2 * Math.PI));
  const frame = { c: [0.2, 1, 0], ax: [0, 1, 0], u: [0, 0, 1], v: [1, 0, 0] };
  const Rr = fitBand(new Float32Array(P), frame, { half: 0.04, rings: 5, bear: 20, cap: 0.12 });
  assert.equal(Rr.length, 100);
  for (const r of Rr) assert.ok(Math.abs(r - 0.045) < 0.002, `ring ${r}`);
  // (a farther limb beyond the cap not taken)
  const far = [...P, 0.5, 1, 0, 0.5, 1.01, 0.01];
  for (const r of fitBand(new Float32Array(far), frame, { half: 0.04, rings: 5, bear: 20, cap: 0.12 })) assert.ok(r < 0.05);
});

test('the band\'s mesh: close up its lips and lapped turns, far a plain band; the blood fresh at the wound, clean far from it', () => {
  const frame = { c: [0, 1, 0], ax: [0, 1, 0], u: [0, 0, 1], v: [1, 0, 0] };
  const R = new Float32Array(4 * 12).fill(0.04);
  const full = bandArrays(frame, R, { half: 0.03, bear: 12, thick: 0.002, turns: 3, detail: true, ridge: 0.7, lip: 0.6, sub: 2 });
  const band = bandArrays(frame, new Float32Array(2 * 6).fill(0.04), { half: 0.03, bear: 6, thick: 0.002, turns: 3, detail: false });
  assert.equal(full.rows, (4 - 1) * 2 + 1 + 2, 'the rows and a lip at each end');
  assert.equal(band.rows, 2);
  assert.equal(full.idx.length, (full.rows - 1) * 12 * 6);
  const radius = (A, i) => Math.hypot(A.pos[i * 3], A.pos[i * 3 + 2]);
  // (the lips down near his skin; the turns lapped: their radius between thick and thick × (1 + ridge))
  assert.ok(radius(full, 0) < 0.04 + 0.002, 'the lip');
  let lo = 1, hi = 0;
  for (let i = full.cols; i < full.verts - full.cols; i++) (lo = Math.min(lo, radius(full, i))), (hi = Math.max(hi, radius(full, i)));
  assert.ok(lo >= 0.0419 && hi <= 0.04 + 0.002 * 1.71 && hi - lo > 0.0005, `the turns ${lo} ${hi}`);
  for (let i = 0; i < band.verts; i++) assert.ok(Math.abs(radius(band, i) - 0.042) < 1e-6, 'the far band plain');
  const T = bloodTint(full.pos, [0, 1, 0.042], { amount: 0.8 });
  let red = 0, clean = 0;
  for (let i = 0; i < full.verts; i++) {
    const d = Math.hypot(full.pos[i * 3], full.pos[i * 3 + 1] - 1, full.pos[i * 3 + 2] - 0.042);
    if (d < 0.01) (assert.ok(T[i * 3] < 0.6 && T[i * 3 + 1] < 0.2, 'red at the wound'), red++);
    // (the stain's edge at most radius × √amount × (1 + noise / 2) ≈ 0.063 m: past 0.07 none)
    if (d > 0.07) (assert.deepEqual([T[i * 3], T[i * 3 + 1], T[i * 3 + 2]], [1, 1, 1]), clean++);
  }
  assert.ok(red && clean);
  assert.ok(bloodTint(full.pos, [0, 1, 0.042], { amount: 0 }).every((v) => v === 1), 'clean: none');
});

/* ---------- on a figure ---------- */

/** A figure's stand-in: his bones at rest and his skeleton, a body of tubes round his limbs and trunk skinned to their bones. */
function figure(looks = null) {
  const group = new THREE.Group(), bones = {};
  for (const [n, par] of BONES) {
    const b = new THREE.Bone();
    b.name = n;
    b.position.copy(REST[n]).sub(par ? REST[par] : new THREE.Vector3());
    bones[n] = b;
    if (par) bones[par].add(b);
  }
  group.add(bones.root);
  group.updateMatrixWorld(true);
  const skel = new THREE.Skeleton(BONES.map((b) => bones[b[0]]));
  const P = [], I = [];
  const tube = (a, b, r, bone) => {
    const A = REST[a].toArray(), Bv = (typeof b === 'string' ? REST[b].toArray() : b);
    const ax = Bv.map((v, i) => v - A[i]), len = Math.hypot(...ax), n = ax.map((v) => v / len);
    let u = [0, 0, 1];
    const d = u[0] * n[0] + u[1] * n[1] + u[2] * n[2];
    u = u.map((v, i) => v - d * n[i]);
    const ul = Math.hypot(...u);
    u = u.map((v) => v / ul);
    const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    for (let t = 0; t <= 1.0001; t += 0.02) for (let k = 0; k < 24; k++) {
      const th = (k / 24) * 2 * Math.PI;
      for (let i = 0; i < 3; i++) P.push(A[i] + ax[i] * t + r * (Math.cos(th) * u[i] + Math.sin(th) * v[i]));
      I.push(BI[bone]);
    }
  };
  for (const s of ['L', 'R']) {
    tube('upperArm' + s, 'foreArm' + s, 0.05, 'upperArm' + s);
    tube('foreArm' + s, 'hand' + s, 0.04, 'foreArm' + s);
    tube('thigh' + s, 'shin' + s, 0.075, 'thigh' + s);
    tube('shin' + s, 'foot' + s, 0.05, 'shin' + s);
    tube('hand' + s, REST['hand' + s].toArray().map((v, i) => v + [0, -0.1, 0.02][i]), 0.03, 'hand' + s);
  }
  tube('hips', 'spine', 0.15, 'hips');
  tube('spine', 'chest', 0.15, 'spine');
  tube('chest', 'neck', 0.16, 'chest');
  tube('neck', 'head', 0.055, 'neck');
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
  const n = P.length / 3, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) (si[i * 4] = I[i]), (sw[i * 4] = 1);
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  const person = new THREE.Group();
  group.add(person);
  const body = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial());
  person.add(body);
  body.bind(skel, new THREE.Matrix4());
  return { group, bones, skel, lod: [[body, 'person', 0]], looks, rung: 0 };
}
const shown = (f) => f.bandages.parts.map((p) => (p.full?.visible ? 'full' : p.band?.visible ? 'band' : 'none'));

test('on a figure: a forearm wrap fitted round his forearm and skinned to it, a plain band near, none in the crowd; the weave close up only', () => {
  const f = figure({ bandages: [{ kind: 'forearm', side: 'R', state: 'bloodied', blood: 0.7 }] });
  OB.bandagesStep(f);
  assert.equal(f.bandages.parts.length, 1);
  const p = f.bandages.parts[0];
  assert.ok(p.full.isSkinnedMesh && p.band.isSkinnedMesh && p.full.skeleton === f.skel);
  assert.equal(p.full.name, 'bandage');
  // (round his forearm (radius 0.04): out by the gauze's thickness, a little more on the lapped turns)
  const a = REST.foreArmR, b = REST.handR, ax = b.clone().sub(a).normalize(), pos = p.full.geometry.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).sub(a);
    const r = v.clone().sub(ax.clone().multiplyScalar(v.dot(ax))).length();
    assert.ok(r > 0.0395 && r < 0.04 + BANDAGES.thick * 2.2 + 0.003, `radius ${r}`);
  }
  // (skinned to his forearm: his nearest skin's bones)
  const si = p.full.geometry.getAttribute('skinIndex');
  let fa = 0;
  for (let i = 0; i < si.count; i++) if (si.getX(i) === BI.foreArmR) fa++;
  assert.ok(fa / si.count > 0.9, `on the forearm ${fa}/${si.count}`);
  // (bloodied: the vertex colours red somewhere, white somewhere)
  const col = p.full.geometry.getAttribute('color');
  let r = 0;
  for (let i = 0; i < col.count; i++) if (col.getY(i) < 0.5) r++;
  assert.ok(r > 0 && r < col.count, 'a stain, not all of it');
  assert.ok(p.full.material.map, 'the weave close up');
  assert.ok(!p.band.material.map, 'none far off');
  assert.ok(p.band.geometry.getAttribute('position').count < pos.count / 3, 'the far band a few vertices');
  assert.deepEqual(shown(f), ['full']);
  f.rung = 1;
  OB.bandagesStep(f);
  assert.deepEqual(shown(f), ['band']);
  f.rung = 2;
  OB.bandagesStep(f);
  assert.deepEqual(shown(f), ['band']);
  f.rung = 3;
  OB.bandagesStep(f);
  assert.deepEqual(shown(f), ['none']);
  // (none: taken off and freed)
  f.looks = {};
  OB.bandagesStep(f);
  assert.equal(f.bandages, null);
  assert.equal(f.lod[0][0].parent.children.filter((m) => m.name === 'bandage').length, 0);
});

test('on a figure: a finger\'s plaster on its segment, on the hand and then the finger\'s own bone; gone past the near rung', () => {
  const f = figure({ bandages: [{ kind: 'plaster', at: 'indexR2' }, { kind: 'finger', at: 'thumbL1' }] });
  OB.bandagesStep(f);
  assert.equal(f.bandages.parts.length, 2);
  assert.ok(f.bandages.fingers);
  const m = f.bandages.parts[0].full;
  assert.ok(!m.isSkinnedMesh);
  assert.equal(m.parent, f.bones.handR);
  const D = m.userData.digit;
  assert.ok(D.bone && D.at, 'its finger\'s joint');
  // (the close rung's digits made: on the finger's own bone, where it was put)
  const bone = new THREE.Bone();
  bone.position.set(...D.at).sub(REST.handR);
  f.bones.handR.add(bone);
  f.dd = { attached: true, bones: { [D.bone]: bone } };
  OB.followFingerBandages(f);
  assert.equal(m.parent, bone);
  assert.deepEqual(m.position.toArray().map((x) => +x.toFixed(4)), D.at.map((x) => +(-x).toFixed(4)));
  f.dd = null;
  OB.followFingerBandages(f);
  assert.equal(m.parent, f.bones.handR, 'back on the hand');
  f.rung = 2;
  OB.bandagesStep(f);
  assert.deepEqual(shown(f), ['none', 'none'], 'small: none as a figure');
});

test('on a figure: the head\'s three, the torso, a pad, a hand, a wrist and a sling all made; on his skin under his clothes hidden, over them not', () => {
  const all = [{ kind: 'forehead' }, { kind: 'eye', side: 'L' }, { kind: 'chin' }, { kind: 'torso', at: 1.15 }, { kind: 'pad', p: [0.05, 1.2, 0.16], n: [0, 0, 1] }, { kind: 'hand', side: 'L' }, { kind: 'wrist', side: 'R' }, { kind: 'sling', side: 'R' }, { kind: 'upperArm', side: 'L' }, { kind: 'thigh', side: 'R' }, { kind: 'shin', side: 'L' }];
  const f = figure({ bandages: all });
  OB.bandagesStep(f);
  // (the sling two parts: its cradle and its strap round his neck (WP-BANDAGE2: test/bandages2.test.js))
  assert.equal(f.bandages.parts.length, all.length + 1);
  for (const p of f.bandages.parts) {
    const pos = p.full.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) assert.ok(Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i)), p.entry.kind);
  }
  // (the head's on his head)
  for (const p of f.bandages.parts.filter((q) => ['forehead', 'eye', 'chin'].includes(q.entry.kind))) assert.equal(p.full.geometry.getAttribute('skinIndex').getX(0), BI.head);
  // (the torso round his trunk (radius 0.15 here) at its height)
  const tp = f.bandages.parts.find((p) => p.entry.kind === 'torso').full.geometry.getAttribute('position');
  for (let i = 0; i < tp.count; i++) assert.ok(Math.hypot(tp.getX(i), tp.getZ(i) - 0.01) > 0.14 && Math.abs(tp.getY(i) - 1.15) < 0.08);
  // (his shirt over his trunk: the torso's on his skin hidden; worn over the clothes, on them)
  const shirt = [];
  for (let y = 1.0; y <= 1.35; y += 0.01) for (let k = 0; k < 48; k++) shirt.push(0.17 * Math.cos((k / 48) * 2 * Math.PI), y, 0.01 + 0.17 * Math.sin((k / 48) * 2 * Math.PI));
  const g = figure({ bandages: [{ kind: 'torso', at: 1.15 }, { kind: 'torso', at: 1.2, layer: 'over' }] });
  g.cloth = { items: [{ D: { pos: new Float32Array(shirt) }, g: { thick: 1 } }] };
  OB.bandagesStep(g);
  assert.deepEqual(shown(g), ['none', 'full']);
  const op = g.bandages.parts[1].full.geometry.getAttribute('position');
  let lo = 1;
  for (let i = 0; i < op.count; i++) lo = Math.min(lo, Math.hypot(op.getX(i), op.getZ(i) - 0.01));
  assert.ok(lo > 0.169, `over the shirt ${lo}`);
});

test('placed by a click: its side, its place along the limb or up the trunk, the finger\'s segment, the pad\'s place; the wound under it', () => {
  const a = REST.foreArmL.toArray(), b = REST.handL.toArray();
  // (0.3 along his bent forearm and 4 cm out from it, square to the bone: the rest pose's forearm reaches forward)
  const ab = b.map((v, i) => v - a[i]), abl = Math.hypot(...ab), ax = ab.map((v) => v / abl);
  const out = [0, 0, 1].map((v, i) => v - ax[2] * ax[i]), ol = Math.hypot(...out);
  const mid = a.map((v, i) => v + ab[i] * 0.3 + (out[i] / ol) * 0.04);
  const e = OB.placeBandage('forearm', { p: mid, n: [0, 0, 1] }, { state: 'bloodied' });
  assert.equal(e.side, 'L');
  assert.ok(Math.abs(e.at - 0.3) < 0.05, `along ${e.at}`);
  assert.deepEqual(e.w, mid.map((x) => Math.round(x * 10000) / 10000));
  assert.equal(OB.placeBandage('torso', { p: [-0.1, 1.24, 0.15] }).at, 1.24);
  const pad = OB.placeBandage('pad', { p: [-0.05, 1.1, 0.15], n: [0, 0, 1] });
  assert.deepEqual([pad.p, pad.n], [[-0.05, 1.1, 0.15], [0, 0, 1]]);
  assert.equal(OB.placeBandage('eye', { p: [0.03, 1.69, 0.09] }).side, 'L');
  const site = OB.bandageSite({}, { kind: 'finger', at: 'middleR2' });
  const fin = OB.placeBandage('finger', { p: site.frame.c });
  assert.equal(fin.at, 'middleR2');
  assert.equal(OB.placeBandage('nope', { p: [0, 0, 0] }), null);
});

test('saved with him: his agent keeps his bandages normalized and his crowd\'s wounded', () => {
  const A = normalizeAgent({ name: 'Medic test', kind: 'human', looks: { bandages: [{ kind: 'eye', side: 'L', state: 'dirty' }, { kind: 'nope' }], wounded: 'fieldHospital' } });
  assert.deepEqual(A.looks.bandages, [{ kind: 'eye', side: 'L', state: 'dirty' }]);
  assert.equal(A.looks.wounded, 'fieldHospital');
  const Z = normalizeAgent({ name: 'Z', kind: 'human', looks: { bandages: [], wounded: 7 } });
  assert.equal(Z.looks.bandages, undefined);
  assert.equal(Z.looks.wounded, undefined);
});

test('the assistant\'s bandage: on, off, a crowd\'s wounded, one edit of the agents\' library; in the body group', async () => {
  const { BANDAGE_TOOLS, bandagePlans, BANDAGE_LIBRARY } = await import('../src/editor/assistantBandages.js');
  const { TOOL_GROUPS, toolNamed } = await import('../src/editor/assistantTools.js');
  assert.ok(toolNamed('bandage'));
  assert.ok(TOOL_GROUPS.body.tools.includes('bandage'));
  assert.equal(BANDAGE_LIBRARY.bandage, 'agents');
  assert.equal(BANDAGE_TOOLS[0].kind, 'edit');
  const T = { lib: [normalizeAgent({ name: 'Rex', kind: 'human' }), normalizeAgent({ name: 'Dog', kind: 'dog' })] };
  const r = await bandagePlans.bandage.call({ ed: { rigAgent: 'Rex' } }, { add: [{ kind: 'finger', at: 'ringL2' }, { kind: 'torso', state: 'bloodied', blood: 0.6 }] }, T);
  assert.match(r.summary, /Finger: a wrap/);
  assert.equal(T.lib[0].looks.bandages.length, 2);
  await bandagePlans.bandage.call({ ed: {} }, { name: 'Rex', remove: '0', wounded: 'battle' }, T);
  assert.deepEqual(T.lib[0].looks.bandages.map((e) => e.kind), ['torso']);
  assert.equal(T.lib[0].looks.wounded, 'battle');
  await bandagePlans.bandage.call({ ed: {} }, { name: 'Rex', remove: 'all', wounded: '0.3' }, T);
  assert.equal(T.lib[0].looks.bandages, undefined);
  assert.equal(T.lib[0].looks.wounded, 0.3);
  await assert.rejects(() => bandagePlans.bandage.call({ ed: {} }, { name: 'Rex', add: [{ kind: 'cast' }] }, T), /No bandage kind cast/);
  await assert.rejects(() => bandagePlans.bandage.call({ ed: {} }, { name: 'Dog', add: ['pad'] }, T), /for a human/);
  await assert.rejects(() => bandagePlans.bandage.call({ ed: {} }, { name: 'Rex' }, T), /Nothing changed/);
});

test('the editor\'s block: the choices make an entry; the Rig\'s Looks and Wounds, human.html and the stage\'s click wire it in', async () => {
  const { panelEntry, BANDAGE_PANEL } = await import('../src/rig/bandagePanel.js');
  assert.deepEqual(panelEntry({ ...BANDAGE_PANEL, kind: 'finger', side: 'L', finger: 'little', seg: 1, state: 'wet' }), { kind: 'finger', at: 'littleL1', side: 'L', state: 'wet' });
  assert.deepEqual(panelEntry({ ...BANDAGE_PANEL, kind: 'thigh', side: 'R', width: 0.2, turns: 9, state: 'bloodied', blood: 0.3, over: true }), { kind: 'thigh', side: 'R', width: 0.2, turns: 9, state: 'bloodied', blood: 0.3, layer: 'over' });
  const fs = await import('node:fs');
  const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
  assert.match(read('../src/rig/agentKitPanel.js'), /group\('bandages', '🩹 Bandages'\)/);
  assert.match(read('../src/rig/rigWorkbenchPanel.js'), /bandageEditor\(\{ looks: RB\.looks/);
  assert.match(read('../src/rig/stage.js'), /globalThis\.__rigBandage = \{/);
  const html = read('../human.html');
  assert.match(html, /rpActive === 'bandages'/);
  assert.match(html, /lab\.bandages = /);
  assert.match(html, /qs\.get\('bandages'\)/);
  // (the game: drawn from the sim's bandaged wounds each frame; the figure's ladder and the fingers' follow)
  assert.match(read('../src/render/bodyWeatherFx.js'), /bandagedOn\(f, e\)/);
  const rig = read('../src/operator/rig.js');
  assert.match(rig, /bandagesStep\(this\)/);
  assert.match(rig, /followFingerBandages\(this\)/);
  assert.match(rig, /dropBandages\(this\)/);
});
