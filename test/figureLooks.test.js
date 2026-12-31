import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { People, RUNG, rungAllows, rungOf, ladderOf, peopleTier, LEVEL } from '../src/render/people.js';
import { QUALITY_LEVELS, QUALITY_PRESETS, LIVE } from '../src/render/quality.js';
import { FaceAnim, EXPRESSIONS, expressionOf, faceStateOf, lifeOf, bruisesOf, attendOf, VOCAL_FACE, speechDuration, faceView } from '../src/operator/faceAnim.js';
import { chillOf, createBodyWeather, stepBodyWeather } from '../src/sim/bodyWeather.js';
import { GARMENT_UNIFORMS, GARMENT_VERT_NORMAL, GARMENT_FRAG, GARMENT_FRAG_FN } from '../src/operator/garment.js';
import { SKIN_AFTER, SKIN_FRAG_FN } from '../src/operator/skinShader.js';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit, P, BI, BRUISE_AT, jewelMeshes } from '../src/operator/rig.js';
import { buildViewModel, supportOffset, PISTOL_SUPPORT } from '../src/player/view/viewModel.js';
import { VOCALS, voiceOf } from '../src/audio/voice.js';
import { portraitStep } from '../src/sim/portrait.js';
const portrait = (await import('../src/models/fileModel.js')).fileModel('portrait');

// PLAN3 ET: one level-of-detail ladder for a human, faces that live, goosebumps,
// the first-person hands (the round-3 known problem).

const tier = (name, keys = ['figFar', 'figFull', 'figDetail', 'faceNear', 'faceFar', 'figureLadder', 'hair', 'cloth']) => {
  const was = Object.fromEntries(keys.map((k) => [k, LIVE[k]]));
  for (const k of keys) LIVE[k] = QUALITY_PRESETS[name][k];
  return () => Object.assign(LIVE, was);
};

test('the ladder: four rungs by tier, their reaches growing, their budgets; less of him on each rung down, the silhouette on every one', () => {
  for (const q of QUALITY_LEVELS) {
    const L = ladderOf(QUALITY_PRESETS[q]);
    assert.deepEqual(L.map((r) => r.name), ['close', 'near', 'figure', 'crowd']);
    for (let i = 1; i < L.length; i++) assert.ok(L[i].reach >= L[i - 1].reach * 0.99, `${q}: ${L[i].name} reaches past ${L[i - 1].name}`);
    assert.ok(L[0].budget >= 1 && L[0].budget <= L[1].budget * 2, `${q}: the close rung's budget (${L[0].budget})`);
    for (let i = 1; i < L.length; i++) {
      const a = L[i - 1].allows, b = L[i].allows;
      for (const k of ['face', 'skin', 'hair', 'cloth']) assert.ok(b[k] <= a[k], `${q}: ${k} no more on ${L[i].name} than on ${L[i - 1].name}`);
      assert.ok(!b.jewel || a.jewel);
    }
    assert.ok(L.every((r) => r.allows.silhouette), 'the silhouette kept at every rung');
    assert.equal(L[0].allows.face, 2, 'the face alive at the close rung');
    assert.equal(L[1].allows.face, 1, 'it blinks near');
    assert.equal(L[2].allows.face, 0);
    assert.equal(L[1].allows.cloth, 0, 'the cloth skinned past the close rung');
    assert.ok(L[1].allows.hair <= 1, 'no strands past the close rung');
  }
  // the better the tier, the more figures on the close rung and the further it reaches
  const close = QUALITY_LEVELS.map((q) => ladderOf(QUALITY_PRESETS[q])[0]);
  for (let i = 1; i < close.length; i++) assert.ok(close[i].budget <= close[i - 1].budget && close[i].reach <= close[i - 1].reach);
  assert.equal(rungOf(LEVEL.DETAIL, true), RUNG.CLOSE);
  assert.equal(rungOf(LEVEL.DETAIL, false), RUNG.NEAR);
  assert.equal(rungOf(LEVEL.FIGURE, true), RUNG.FIGURE);
  assert.equal(rungOf(LEVEL.CROWD), RUNG.CROWD);
});

test('the close rung: within its reach and among the tier\'s nearest few of everyone; held at its edges; a rung forced for the tools', () => {
  const back = tier('medium');
  try {
    const P = new People();
    const T = peopleTier();
    const crowd = Array.from({ length: 12 }, (_, i) => ({ id: i, d: 0.8 + i * 0.3 }));
    let got = [];
    for (let f = 0; f < 3; f++) {
      P.begin();
      got = crowd.filter((m) => P.close(m, m.d));
    }
    assert.equal(got.length, T.closeN, `the ${T.closeN} nearest (medium)`);
    assert.deepEqual(got.map((m) => m.id), crowd.slice(0, T.closeN).map((m) => m.id));
    // past the reach: never, however few
    const lone = {};
    P.begin();
    assert.equal(P.close(lone, T.close * 1.3), false);
    assert.equal(P.close({}, T.close * 0.5, 0.4), false, 'a reach given (the view\'s faceNear) overrides the tier\'s');
    // the hysteresis: one that had it keeps it a little past the reach
    const m = {};
    P.begin();
    assert.equal(P.close(m, T.close * 0.9), true);
    P.begin();
    assert.equal(P.close(m, T.close * 1.05), true, 'kept just past the reach');
    P.begin();
    assert.equal(P.close(m, T.close * 1.2), false);
    // forced
    P.force = RUNG.NEAR;
    P.begin();
    assert.equal(P.close(m, 0.1), false);
    assert.equal(P.ask('t', m, 0.5), LEVEL.DETAIL);
    P.force = RUNG.FIGURE;
    assert.equal(P.ask('t', {}, 0.5), LEVEL.FIGURE);
    P.force = RUNG.CROWD;
    assert.equal(P.ask('t', {}, 0.5), LEVEL.CROWD);
    assert.equal(P.ask('t', {}, 0.5, { crowd: false }), LEVEL.FIGURE, 'no far form: the figure');
    P.force = null;
    // the stats count the close rung
    P.begin();
    P.close({}, 1);
    P.begin();
    assert.equal(P.stats().close, 1);
  } finally {
    back();
  }
});

test('faces: joy, surprise and disgust by the face\'s muscles; the nostrils, the ears, tears, red eyes, a blind eye, the flush, freckles', () => {
  const run = (expr, s = 2) => {
    const F = new FaceAnim({ seed: 3, eyes: true }).setState(expr);
    for (let i = 0; i < s * 60; i++) F.update(1 / 60, 2);
    return F;
  };
  const joy = run('joy'), sur = run('surprise'), dis = run('disgust'), calm = run('calm'), anger = run('anger');
  assert.ok(joy.B[2] > 0.8, `joy: the corners up (${joy.B[2].toFixed(2)})`);
  assert.ok(joy.G[2] > 0.5, 'joy: the cheeks raised under the eyes (a true smile)');
  assert.ok(sur.B[0] > 0.8 && sur.B[1] > 0.8, 'surprise: the brows up');
  assert.ok(sur.A[0] > 0.35, 'surprise: the jaw dropped');
  assert.ok(dis.B[3] > 0.8 && dis.B[2] < -0.4, 'disgust: the upper lip raised, the corners down');
  assert.ok(dis.L[0] > 0.5 && anger.L[0] > 0.5, 'the nostrils flared (disgust, anger)');
  assert.ok(calm.L[0] < 0.05, 'not at rest');
  // (WP-SKINTONE cdc198b12: anger's redness is the face's blood by anger, FaceAnim H[2] (skin.json pigment.map), its flush
  // 0.6 → 0.25 in faceLife.json; both together)
  assert.ok(anger.M[2] > calm.M[2] + 0.2, 'anger flushes the face');
  assert.ok(anger.H[2] > calm.H[2] + 0.4, `anger's blood in the face (${anger.H[2].toFixed(2)})`);
  for (const e of ['joy', 'surprise', 'disgust']) assert.ok(EXPRESSIONS[e]);
  // the ears still at rest (FEAT-254: human.rig.json face.ear 0), a small twitch on a surprise (face.earSurprise)
  const F = new FaceAnim({ seed: 9, eyes: true });
  let ear = 0;
  for (let i = 0; i < 60 * 30; i++) (F.update(1 / 60, 2), (ear = Math.max(ear, F.L[1])));
  assert.equal(ear, 0, 'no ear twitch at rest');
  F.setState('surprise');
  for (let i = 0; i < 60 * 2; i++) (F.update(1 / 60, 2), (ear = Math.max(ear, F.L[1])));
  assert.ok(ear > 0.1, 'a twitch on a surprise');
  // tears and red eyes come over seconds; a blind eye and freckles at once (and at any level)
  const T = new FaceAnim({ seed: 2, eyes: true }).setLife({ tears: 1, red: 0.8, blindL: 2, freckles: 0.6 });
  assert.deepEqual([T.M[0], T.M[1], T.M[3]], [2, 0, 0.6]);
  for (let i = 0; i < 60 * 6; i++) T.update(1 / 60, 2);
  assert.ok(T.L[2] > 0.9 && T.L[3] > 0.7, `tears ${T.L[2].toFixed(2)}, red ${T.L[3].toFixed(2)}`);
  // far off (level 0): written once, nothing moves; the nostrils and ears at rest, the tears kept as colour
  T.update(1 / 60, 0);
  assert.equal(T.L[0], 0);
  assert.ok(T.L[2] > 0.9);
  // the state's new faces
  assert.equal(expressionOf({ surprised: true }), 'surprise');
  assert.equal(expressionOf({ disgusted: true }), 'disgust');
  assert.equal(expressionOf({ joy: true }), 'joy');
  assert.equal(expressionOf({ expression: 'disgust', hurt: true }), 'disgust', 'a scene\'s own first');
  assert.equal(expressionOf({ expression: 'joy', dead: true }), 'dead');
  assert.equal(faceStateOf({ startleAt: 9.5 }, 10).surprised, true);
  assert.equal(faceStateOf({ anim: 'laugh' }, 0).joy, true);
});

test('the mouth with his voice: a line at his voice\'s pace, louder opens wider; his vocal sounds each with its mouth and face', () => {
  const text = 'I should have brought a coat.';
  const slow = new FaceAnim({ seed: 1 }).speak(text, null, { rate: 0.7, loud: 1 });
  const fast = new FaceAnim({ seed: 1 }).speak(text, null, { rate: 1.4, loud: 1 });
  assert.ok(Math.abs(slow.track.dur - speechDuration(text) / 0.7) < 1e-9);
  assert.ok(fast.track.dur < slow.track.dur * 0.6, 'a quick talker');
  const jawMax = (F) => {
    let j = 0;
    for (let i = 0; i < 120; i++) (F.update(1 / 60, 2), (j = Math.max(j, F.A[0])));
    return j;
  };
  const quiet = jawMax(new FaceAnim({ seed: 1 }).speak('Father, are you there?', 2, { loud: 0.7 }));
  const loud = jawMax(new FaceAnim({ seed: 1 }).speak('Father, are you there?', 2, { loud: 1.3 }));
  assert.ok(loud > quiet + 0.05, `louder, wider (${quiet.toFixed(2)} → ${loud.toFixed(2)})`);
  for (const k of VOCALS) assert.ok(VOCAL_FACE[k], `a mouth for ${k}`);
  const L = new FaceAnim({ seed: 4, eyes: true }).vocal('laugh', 1.2);
  let jaw = 0, corner = 0;
  for (let i = 0; i < 60; i++) (L.update(1 / 60, 2), (jaw = Math.max(jaw, L.A[0])), (corner = Math.max(corner, L.B[2])));
  assert.ok(jaw > 0.3 && corner > 0.5, `a laugh: the mouth open (${jaw.toFixed(2)}), the corners up (${corner.toFixed(2)})`);
  const C = new FaceAnim({ seed: 4, eyes: true }).vocal('cry', 2);
  for (let i = 0; i < 150; i++) C.update(1 / 60, 2);
  assert.ok(C.L[2] > 0.3, 'crying brings tears');
  for (let i = 0; i < 60 * 4; i++) C.update(1 / 60, 2);
  assert.equal(C.vocalExpr, null, 'its face over once it is done');
});

test('his life off the sim: tear gas, grit, a blow, crying; his looks\' blind eye and freckles; fear\'s goosebumps; bruises where he was hurt', () => {
  const gas = lifeOf({ gasK: 2.5 }, 0);
  assert.ok(gas.tears > 0.9 && gas.red > 0.9, 'tear gas: eyes streaming and red');
  assert.ok(lifeOf({ dull: { eyes: 1 } }).tears > 0.7, 'grit in the eyes');
  assert.equal(lifeOf({ crying: true }).tears, 1);
  const L = lifeOf({ looks: { blindEye: 'right', blindKind: 'scarred', freckles: 0.4 } });
  assert.deepEqual([L.blindL, L.blindR, L.freckles], [0, 2, 0.4]);
  assert.equal(lifeOf({ looks: { blindEye: 'both' } }).blindL, 1);
  assert.equal(lifeOf({ suppressed: true }).goose, 0.8, 'fear raises them');
  assert.ok(lifeOf({ bw: { heat: 0.9 } }).flush > 0.8, 'hot and working: flushed');
  assert.ok(lifeOf({ lastHitT: 9, wounds: { head: 1 } }, 10).red > 0.5, 'a blow to the head: red eyes');
  const e = { wounds: { armL: 1, legR: 2 }, lastHitT: 0 };
  const B = bruisesOf(e, 0);
  assert.deepEqual(B.map((b) => b.zone).sort(), ['armL', 'legR']);
  assert.equal(bruisesOf(e, 1), B, 'the same array while nothing changed (no upload)');
  assert.ok(bruisesOf(e, 600)[0].age > 0.9, 'yellowed over ten minutes');
  assert.deepEqual(bruisesOf({ looks: { bruises: ['head'] } }).map((b) => b.zone), ['head']);
  for (const z of ['head', 'torso', 'armL', 'armR', 'legL', 'legR']) assert.equal(BRUISE_AT[z].length, 4);
});

test('the gaze by what he attends to: his target, the one he talks to, where he saw you, a noise; you while he speaks', () => {
  const cam = [0, 1.7, 0];
  assert.deepEqual(attendOf({ lookAt: [1, 2, 3] }, cam), [1, 2, 3]);
  assert.deepEqual(attendOf({ aimAt: { p: [5, 0, 5] } }, cam), [5, 1.6, 5], 'his target\'s head');
  assert.deepEqual(attendOf({ talkingTo: { p: [2, 0, 2] } }, cam), [2, 1.6, 2]);
  assert.deepEqual(attendOf({ alerted: true, lastSeen: [3, 0, 4] }, cam), [3, 1.5, 4]);
  assert.deepEqual(attendOf({ state: 'investigate', goal: [7, 0, 1] }, cam), [7, 1.2, 1]);
  assert.equal(attendOf({}, cam, true), cam);
  assert.equal(attendOf({}, cam, false), null);
});

test('goosebumps: his chill by the air as it feels (wind, wet skin) less his warmth; stepped with his weather', () => {
  assert.equal(chillOf(25, 0, 0, 0), 0, 'a warm day');
  assert.ok(chillOf(2, 4, 0, 0) > 0.8, 'a raw day');
  assert.ok(chillOf(10, 0, 1, 0) > chillOf(10, 0, 0, 0) + 0.3, 'wet skin colder');
  assert.ok(chillOf(2, 4, 0, 1) < chillOf(2, 4, 0, 0) * 0.3, 'warm from work');
  const st = createBodyWeather(0);
  const env = { T: 2, RH: 0.7, sun: 0, rain: 0, snow: 0, wind: [4, 0], open: 1, water: 0, puddle: 0, ground: null };
  for (let i = 0; i < 40; i++) stepBodyWeather(st, env, { speed: 0, stance: 'stand' }, 1);
  assert.ok(st.chill > 0.6, `cold after half a minute standing (${st.chill.toFixed(2)})`);
});

test('the shader: the face\'s life and the skin\'s rungs in the one program (uniforms, not programs)', () => {
  assert.ok(GARMENT_UNIFORMS.includes('uFL') && GARMENT_UNIFORMS.includes('uFM'));
  assert.ok(/uFL\.x\*gN/.test(GARMENT_VERT_NORMAL), 'the nostrils in the vertex shader');
  assert.ok(/uFL\.y\*gE/.test(GARMENT_VERT_NORMAL), 'the ears');
  assert.ok(/uFL\.z/.test(GARMENT_FRAG_FN) && /uFL\.w/.test(GARMENT_FRAG_FN), 'tears and red eyes on the face');
  assert.ok(/uFM\.x/.test(GARMENT_FRAG) && /uFL\.w/.test(GARMENT_FRAG), 'the eyeball: blind, red');
  assert.ok(/skinLife\(p,gFace\)/.test(SKIN_AFTER) && /uSkM\.w/.test(SKIN_FRAG_FN), 'goosebumps');
  assert.ok(/uScA\[i\]\.w<0\./.test(SKIN_FRAG_FN), 'bruises in the scars\' slots');
  const bal = (s) => [...s].reduce((n, ch) => n + (ch === '(' ? 1 : ch === ')' ? -1 : 0), 0);
  for (const s of [GARMENT_VERT_NORMAL, GARMENT_FRAG, GARMENT_FRAG_FN, SKIN_FRAG_FN]) assert.equal(bal(s), 0);
});

/* ---------------- a figure on the ladder (the operator's boxes for meshes: playerView.test.js's) ---------------- */

function skinnedBox(at, bone, id = 4, s = 0.04) {
  const g = new THREE.BoxGeometry(s, s, s).translate(at[0], at[1], at[2]);
  const n = g.attributes.position.count;
  g.setAttribute('aId', new THREE.BufferAttribute(new Float32Array(n).fill(id), 1));
  g.setAttribute('aUV', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  g.setAttribute('aAO', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
  g.deleteAttribute('uv');
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) (si[v * 4] = bone), (sw[v * 4] = 1);
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return g;
}
function assets() {
  const geo = () => new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshStandardMaterial();
  const sl = solve(Object.assign(pose0(), { sling: 1 })), sl2 = solve(Object.assign(pose0(), { sling2: 1 }));
  const body = mergeGeometries([skinnedBox(P.ER, BI.foreArmR, 0, 0.08), skinnedBox(P.EL, BI.foreArmL, 0, 0.08), skinnedBox([0, 1.3, 0], BI.chest, 17, 0.3)]);
  const hands = mergeGeometries([skinnedBox(P.WR, BI.handR), skinnedBox(P.WL, BI.handL)]);
  const rifle = new THREE.BoxGeometry(1, 0.06, 0.04).translate(0.49, 0.045, 0);
  rifle.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(...P.R.x), new THREE.Vector3(...P.R.y), new THREE.Vector3(...P.R.z)));
  return Object.assign({
    person: [body, geo(), geo(), hands], carrier: geo(), sling: geo(), rifle, mag: geo(), helmet: geo(), pack: geo(), secondary: geo(), antenna: geo(), mic: geo(), foam: geo(),
    cords: [], black: mat, grenade: geo(), grenadeFuse: geo(), grenadeMat: mat, flashTex: null, drone: new THREE.Group(), goggles: new THREE.Group(), ctrl: new THREE.Group(),
    slungPos: sl.weaponPos, slungQ: sl.weapon, slung2Pos: sl2.weaponPos, slung2Q: sl2.weapon, clips: operatorClips(),
  }, weaponKit());
}

test('a figure on the ladder: his rung each frame; the skin, goosebumps, jewellery and the face by it; his bruises in the free slots', () => {
  const back = tier('medium');
  const was = { on: faceView.on };
  try {
    const fig = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
    fig.setLooks({ seed: 3, jewellery: ['necklace', 'earrings', 'ring'] });
    const U = fig.mat.userData;
    assert.equal(U.garment.uFL.value, fig.face.L, 'the life is the material\'s uniforms (no copy a frame)');
    assert.equal(U.garment.uFM.value, fig.face.M);
    fig.group.updateMatrixWorld(true);
    // no view (a lab): the close rung
    faceView.on = false;
    fig.bwOwner = { chill: 0.9 };
    fig.update(1 / 60);
    assert.equal(fig.rung, RUNG.CLOSE);
    assert.equal(U.uSkM.value[2], 3, 'the skin\'s fine detail');
    assert.ok(U.uSkM.value[3] > 0.9, `goosebumps in the cold (${U.uSkM.value[3]})`);
    assert.ok(fig.jewels && fig.jewels.visible, 'his jewellery');
    assert.equal(fig.jewels.userData.parts.length, 2 + 2 + 1, 'a necklace and its pendant, two earrings, a ring');
    // the view near but past the close rung's budget: the near rung
    faceView.on = true;
    Object.assign(faceView, { x: 0, y: 1.6, z: 2, near: 4, far: 6, zoom: 1 });
    const { people } = await_people;
    people.force = RUNG.NEAR;
    fig.update(1 / 60);
    assert.equal(fig.rung, RUNG.NEAR);
    assert.equal(U.uSkM.value[2], 2, 'baked colours only');
    assert.equal(U.uSkM.value[3], 0, 'no goosebumps');
    assert.equal(fig.jewels.visible, false, 'no jewellery');
    assert.ok(fig.faceLevel <= 1, 'the face blinks at most');
    people.force = null;
    // on his low meshes: the figure rung
    fig.detail = false;
    fig.update(1 / 60);
    assert.equal(fig.rung, RUNG.FIGURE);
    assert.equal(U.uSkM.value[2], 1);
    assert.equal(fig.faceLevel, 0);
    fig.detail = true;
    // bruises: in the slots the scars leave free, a width < 0
    fig.setLife({ bruises: [{ zone: 'armL', age: 0.2 }, { zone: 'head', age: 0.6 }] });
    fig.update(1 / 60);
    assert.equal(U.uSkM.value[0], 2);
    assert.ok(U.uScA.value[3] < 0 && U.uScA.value[7] < 0);
    assert.ok(Math.abs(U.uScB.value[7] - 0.6) < 1e-6, 'its age');
  } finally {
    faceView.on = was.on;
    back();
  }
});
const await_people = await import('../src/render/people.js');

test('jewellery: small meshes on his bones, none casting a shadow', () => {
  const J = jewelMeshes(['necklace', 'studs', 'ringR', 'chain'], 'silver');
  assert.deepEqual([...new Set(J.map((j) => j.bone))].sort(), ['chest', 'handR', 'head']);
  assert.ok(J.every((j) => !j.mesh.castShadow));
  assert.ok(J.every((j) => j.mesh.geometry.index.count / 3 < 3000), 'small');
});

test('first person: the pistol one-handed at the hip, cupped by the other as it is raised; rounded and detailed', () => {
  assert.deepEqual(supportOffset('rifle', 0), [0, 0, 0]);
  const hip = supportOffset('pistol', 0), up = supportOffset('pistol', 1);
  assert.deepEqual(hip, PISTOL_SUPPORT.hip);
  assert.ok(hip[1] < -0.3, 'the left hand down out of view at the hip');
  assert.ok(Math.hypot(...up) < 1e-9, 'both hands on it at the eye');
  const mat = new THREE.MeshPhysicalMaterial();
  const pv = buildViewModel(assets(), { kind: 'pistol', attach: {}, mat });
  assert.equal(pv.draws, 1);
  // (the rounded slide, frame and grip, the finger grooves, the rail's slots, the levers: many more vertices than boxes)
  assert.ok(pv.mesh.geometry.attributes.position.count > 1500, `${pv.mesh.geometry.attributes.position.count} vertices`);
});

test('the sitter: his expressions in turn, his lines in his voice (events), facing where he is told', () => {
  const B = portrait.build({ ...Object.fromEntries(Object.entries(portrait.params).map(([k, v]) => [k, v.value])), expressions: 'joy,anger', every: 2, lines: 'Hello there.|laugh!', lineEvery: 3, freckles: 0.5, jewellery: 'ring', blindEye: 'right' });
  const e = { ...B.enemies[0], p: [1, 0, 1] };
  assert.equal(e.looks.freckles, 0.5);
  assert.deepEqual(e.looks.jewellery, ['ring']);
  assert.equal(e.looks.blindEye, 'right');
  const w = { events: [], time: 0 };
  portraitStep(w, e, 0.5);
  assert.equal(e.expression, 'joy');
  assert.ok(Math.abs(e.yaw - Math.PI) < 1e-9);
  portraitStep(w, e, 2.5);
  assert.equal(e.expression, 'anger');
  portraitStep(w, e, 1.2);
  portraitStep(w, e, 4.2);
  const said = w.events.map((x) => x.type + ':' + (x.text ?? x.vocal));
  assert.deepEqual(said, ['say:Hello there.', 'vocal:laugh']);
  assert.ok(w.events.every((x) => x.voice === voiceOf(e)), 'in his own voice (the events carry it)');
});

test('the silhouette far off: the crowd figure keeps his weapon (slung on his back), his helm, his robe and hood', async () => {
  const { figureLook, FIG_FLAG, crowdFigureGeometry } = await import('../src/render/crowdFigures.js');
  const { farDressOf } = await import('../src/render/people.js');
  assert.ok(figureLook({ loadout: 'rifle' }).flags & FIG_FLAG.weapon, 'a soldier');
  assert.ok(figureLook({ archetype: 'knight', outfit: { id: 'knight' } }).flags & FIG_FLAG.weapon, 'a knight');
  assert.equal(figureLook({ loadout: 'unarmed', kit: { primary: 'none' } }).flags & FIG_FLAG.weapon, 0, 'a civilian');
  const mage = figureLook(farDressOf({ archetype: 'magician' }));
  assert.ok(mage.flags & FIG_FLAG.hood && mage.flags & FIG_FLAG.coat, 'the robe and hood');
  const g = crowdFigureGeometry();
  const part = g.attributes.aPart.array;
  assert.ok(part.some((p) => p === 10), 'the weapon a part of its own (folded away unless armed)');
});
