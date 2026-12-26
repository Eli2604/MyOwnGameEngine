import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { XBOW, SPAN, SPAN_STEPS, spanTimes, spanBy, xbowPhase, xbowCycle } from '../src/ai/crossbow.js';
import { retune } from '../src/rig/rigTuning.js';
import { gearRigs } from '../src/ai/gearRigs.js';
import { SPAN_CLIPS } from '../src/operator/crossbowRig.js';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit, P, BI, HAND_GRIP, clipInfo } from '../src/operator/rig.js';
import { fullKit } from '../src/ai/loadout.js';

/* WP-SPAN (FEAT-249): the crossbow spanned by hand, a clip: braced (his foot in the stirrup, or the stock at his hip
   for the goat's-foot lever), the string drawn to the latch by his hands (or the lever in his right hand), a bolt from
   the quiver laid in the groove, lifted back into his hand; its times and reach points in the crossbow's rig file */

const FILE = JSON.parse(fs.readFileSync(new URL('../public/examples/rigs/bows.rig.json', import.meta.url), 'utf8'));
const TU = FILE.rigs.crossbow.tuning;
const REF = gearRigs('weapon').find((r) => r.id === 'crossbow');

test('the spanning\'s way, times and reach points are the crossbow\'s rig file\'s; the cycle and the clips by them', () => {
  for (const k of Object.keys(SPAN)) assert.deepEqual(SPAN[k], TU[`span.${k}`]?.value, `span.${k} in the file`);
  assert.equal(spanBy(), TU['span.by'].value);
  const T = spanTimes();
  let sum = 0;
  for (const k of SPAN_STEPS) (sum += T[k]), assert.equal(T[k], TU[`span.${k}`].value, k);
  assert.ok(Math.abs(T.clip - sum) < 1e-9);
  assert.ok(Math.abs(xbowCycle() - (Math.max(XBOW.loose, XBOW.spanAfter) + sum)) < 1e-9);
  assert.ok(xbowCycle() <= XBOW.every, 'spanned and loaded before the next shot');
  // (the clips as long as the file's steps; held, not looped)
  const C = operatorClips();
  for (const n of Object.values(SPAN_CLIPS)) {
    assert.ok(Math.abs(C[n].duration - T.clip) < 1e-6, n);
    assert.equal(clipInfo(n).loops, false);
  }
  // the steps in order through the clip
  let at = XBOW.spanAfter;
  for (const k of SPAN_STEPS) {
    const ph = xbowPhase(at + T[k] / 2);
    assert.equal(ph.step, k);
    assert.equal(ph.stage, ['brace', 'hook', 'draw'].includes(k) ? 'span' : 'load');
    at += T[k];
  }
  // an edit of the file's draw: that step longer, the clip's steps after it later (live)
  const table = JSON.parse(JSON.stringify(TU));
  table['span.draw'].value = T.draw + 1;
  retune(`${REF.file}#crossbow`, table);
  try {
    assert.equal(spanTimes().draw, T.draw + 1);
    assert.equal(xbowPhase(XBOW.spanAfter + T.span + 0.5).step, 'draw');
  } finally {
    retune(`${REF.file}#crossbow`, TU);
  }
  assert.equal(spanTimes().draw, T.draw);
});

/* ---------------- on the figure (the operator's boxes for meshes, as crossbowString.test.js) ---------------- */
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
const V = () => new THREE.Vector3();
/** The distance from p to the segment a–b. */
function toSegment(p, a, b) {
  const ab = b.clone().sub(a);
  const t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / ab.lengthSq()));
  return p.distanceTo(a.clone().addScaledVector(ab, t));
}
/** The crossbowman shooting, then through the cycle frame by frame: what each frame shows (world points). */
function run(by) {
  if (by !== TU['span.by'].value) {
    const table = JSON.parse(JSON.stringify(TU));
    table['span.by'].value = by;
    retune(`${REF.file}#crossbow`, table);
  }
  try {
    const fig = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
    fig.setLoadout(fullKit(undefined, { primary: 'crossbow' }));
    const g = fig.sword, B = fig.bones, dt = 1 / 30;
    // (aiming as he does before a shot (the sim's ai/soldier.js), the clip's blend in done)
    fig.play('aim');
    for (let i = 0; i < 20; i++) fig.update(dt);
    const S = g.userData.crossbow;
    const feet0 = ['L', 'R'].map((s) => B['foot' + s].getWorldPosition(V()));
    // (the shot)
    fig.loose();
    const frames = [];
    for (let t = 0; t < xbowCycle() + 0.4; t += dt) {
      fig.update(dt);
      g.updateMatrixWorld(true);
      const grip = (s) => B['hand' + s].localToWorld(HAND_GRIP[s].clone());
      const tb = (S.tipL.y + S.tipR.y) / 2 - XBOW.bend * S.k;
      const w = (x, y, z) => g.localToWorld(new THREE.Vector3(x, y, z));
      frames.push({
        stage: S.stage, step: S.step, u: xbowPhase(fig.clock - fig.loosedAt).u, shown: fig.shown, k: S.k, nockY: S.nock.y, parent: g.parent,
        gripR: grip('R'), gripL: grip('L'), feet: ['L', 'R'].map((s) => B['foot' + s].getWorldPosition(V())),
        nock: g.localToWorld(S.nock.clone()), tipL: w(S.tipL.x, tb, S.tipL.z), tipR: w(S.tipR.x, tb, S.tipR.z),
        stirrup: w(...SPAN.stirrup), lever: S.lever.group.visible ? S.lever.handle.localToWorld(new THREE.Vector3(0, 1, 0)) : null,
        bolt: S.bolt.some((b) => b.visible), boltNock: S.bolt[0].visible ? S.bolt[0].localToWorld(new THREE.Vector3(0, S.boltFrom - S.boltY0[0], 0)) : null,
        boltLaid: S.bolt[0].position.distanceTo(new THREE.Vector3(0, S.boltY0[0] + XBOW.latch - S.boltFrom, S.boltZ)),
        quiver: fig.group.localToWorld(new THREE.Vector3(...SPAN.quiver)), root: fig.group,
      });
    }
    return { fig, g, S, B, frames, feet0 };
  } finally {
    retune(`${REF.file}#crossbow`, TU);
  }
}

test('spanned in the stirrup: his front foot in it, both hands on the string drawing it to the latch, a bolt from the quiver to the groove', () => {
  const { fig, g, S, B, frames, feet0 } = run('stirrup');
  assert.deepEqual([...new Set(frames.filter((f) => f.stage === 'span' || f.stage === 'load').map((f) => f.step))], SPAN_STEPS, 'every step, in order');
  assert.ok(frames.filter((f) => f.step).every((f) => f.shown === SPAN_CLIPS.stirrup), 'the clip plays through');
  // his feet stay planted (where he stood before the shot) all through
  let slide = 0;
  for (const f of frames) for (let i = 0; i < 2; i++) slide = Math.max(slide, f.feet[i].distanceTo(feet0[i]));
  assert.ok(slide < 0.02, `the feet planted (${(slide * 100).toFixed(1)} cm)`);
  // braced: the stirrup over the toes of the foot in front
  const front = feet0[0].z > feet0[1].z ? 0 : 1;
  const toe = feet0[front].clone().add(new THREE.Vector3(...SPAN.toe));
  for (const f of frames.filter((f) => f.step === 'hook' || f.step === 'draw' || f.step === 'fetch' || f.step === 'lay')) {
    assert.equal(f.parent, B.root, 'set down off his hand');
    assert.ok(f.stirrup.distanceTo(toe) < 0.02, `his foot in the stirrup (${f.stirrup.distanceTo(toe).toFixed(3)} m)`);
  }
  // drawing: each hand's grip on the string (the cord from the nock to the tip on its side), the string with them
  const draw = frames.filter((f) => f.step === 'draw');
  assert.ok(draw.length > 10);
  let off = 0, prev = -1;
  for (const f of draw) {
    // (each on the cord to the tip on its side)
    const on = (G) => Math.min(toSegment(G, f.nock, f.tipR), toSegment(G, f.nock, f.tipL));
    off = Math.max(off, on(f.gripR), on(f.gripL));
    assert.ok(f.k >= prev - 0.02, 'drawn on, not back');
    prev = f.k;
  }
  assert.ok(off < 0.035, `the hands on the string (${(off * 100).toFixed(1)} cm)`);
  assert.ok(draw[0].k < 0.15, 'taken at the tips\' line');
  const end = draw[draw.length - 1];
  assert.ok(end.k > 0.98 && Math.abs(end.nockY - XBOW.latch) < 0.005, `drawn to the latch (${end.k.toFixed(3)})`);
  // (the string is where the hands are, not a time: its draw as the hands' heights say at each frame)
  const mid = draw[Math.floor(draw.length / 2)];
  const tip = mid.gripR.distanceTo(mid.tipR) < mid.gripR.distanceTo(mid.tipL) ? mid.tipR : mid.tipL;
  const r = mid.gripR.distanceTo(tip) / mid.nock.distanceTo(tip);
  assert.ok(r > 0.3 && r < 1, 'the right hand between the nock and the tip');
  // before the draw the string stays braced; after, on the latch
  for (const f of frames.filter((f) => f.step === 'brace' || f.step === 'hook')) assert.ok(f.k < 0.01, 'braced until drawn');
  for (const f of frames.filter((f) => f.stage === 'load')) assert.ok(f.k > 0.995, 'on the latch');
  assertBolt(frames);
  // back in his hand, cocked, his clip as before
  assert.equal(S.stage, 'cocked');
  assert.equal(g.parent, B.handR);
  assert.ok(S.bolt.every((b) => b.visible));
  assert.equal(fig.spanning, null);
  assert.notEqual(fig.shown, SPAN_CLIPS.stirrup);
});

/** The bolt: none until his hand closes on one in the quiver, then in his hand to the groove, laid there. */
function assertBolt(frames) {
  assert.ok(frames.filter((f) => f.stage !== 'load' && f.stage !== 'cocked').every((f) => !f.bolt), 'no bolt before the load');
  const first = frames.find((f) => f.boltNock);
  assert.equal(first.step, 'fetch');
  assert.ok(first.gripR.distanceTo(first.quiver) < 0.05, `his hand at the quiver (${first.gripR.distanceTo(first.quiver).toFixed(3)})`);
  assert.ok(first.boltNock.distanceTo(first.gripR) < 0.02, 'the bolt in his hand');
  for (const f of frames.filter((f) => f.step === 'lay' && f.u < 0.5)) assert.ok(f.boltNock.distanceTo(f.gripR) < 0.06, 'carried in his hand');
  const laid = frames.filter((f) => f.step === 'lift');
  assert.ok(laid.length && laid.every((f) => f.bolt && f.boltLaid < 1e-6), 'laid in the groove, its nock on the string');
}

test('spanned with the goat\'s-foot lever: braced at his hip, the right hand on the lever\'s handle, the string drawn by its claws to the latch', () => {
  const { g, S, B, frames, feet0 } = run('lever');
  assert.ok(frames.filter((f) => f.step).every((f) => f.shown === SPAN_CLIPS.lever), 'the lever\'s clip');
  let slide = 0;
  for (const f of frames) for (let i = 0; i < 2; i++) slide = Math.max(slide, f.feet[i].distanceTo(feet0[i]));
  assert.ok(slide < 0.02, `the feet planted (${(slide * 100).toFixed(1)} cm)`);
  const draw = frames.filter((f) => f.step === 'draw');
  let off = 0;
  for (const f of draw) {
    assert.ok(f.lever, 'the lever on its pegs');
    off = Math.max(off, f.gripR.distanceTo(f.lever));
  }
  assert.ok(off < 0.04, `his hand on the lever's handle (${(off * 100).toFixed(1)} cm)`);
  assert.ok(draw[0].k < 0.15 && draw[draw.length - 1].k > 0.98, 'the claws draw it from the tips\' line to the latch');
  // (the claws where the handle puts them: the nock on them)
  assert.ok(frames.filter((f) => f.stage === 'load').every((f) => !f.lever && f.k > 0.995), 'the lever off, the string on the latch');
  assertBolt(frames);
  assert.equal(S.stage, 'cocked');
  assert.equal(g.parent, B.handR);
});
