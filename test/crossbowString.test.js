import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { XBOW, xbowPhase, xbowCycle, spanTimes } from '../src/ai/crossbow.js';
import { retune } from '../src/rig/rigTuning.js';
import { gearRigs } from '../src/ai/gearRigs.js';
import { weaponModel } from '../src/operator/kitGear.js';
import { rigCrossbow, setCrossbowDraw, crossbowNock } from '../src/operator/crossbowRig.js';
import { operatorClips, OperatorFigure, solve, pose0, weaponKit, P, BI } from '../src/operator/rig.js';
import { fullKit } from '../src/ai/loadout.js';

/* WP-XBOW (FEAT-198's last part): the crossbow's string drawn as the bow's: across the prod's tips, spanned to the latch
   holding the bolt, snapping forward at the shot, spanned again; its numbers in the crossbow's rig file */

const FILE = JSON.parse(fs.readFileSync(new URL('../public/examples/rigs/bows.rig.json', import.meta.url), 'utf8'));

test('the crossbow\'s string is its rig file\'s: the latch, the bend and the times; the cycle through a shot', () => {
  const tu = FILE.rigs.crossbow.tuning;
  for (const k of ['latch', 'bend', 'loose', 'quiver', 'spanAfter', 'every']) assert.equal(XBOW[k], tu[`draw.${k}`].value, k);
  // (spanned and loaded by hand: the spanning clip's steps, span.* in the file: test/crossbowSpan.test.js)
  const T = spanTimes();
  assert.ok(xbowCycle() <= XBOW.every, 'spanned and loaded again before the next shot');
  assert.deepEqual(xbowPhase(Infinity), { stage: 'cocked', draw: 1, bolt: true, since: -1, step: null, u: 0, t: -1, carry: -1 });
  const L = xbowPhase(XBOW.loose / 2);
  assert.equal(L.stage, 'loose');
  assert.ok(L.draw < 1 && L.draw > 0 && !L.bolt);
  assert.equal(xbowPhase(XBOW.loose + 0.01).stage, 'braced');
  assert.equal(xbowPhase(XBOW.loose + 0.01).draw, 0);
  const sp = xbowPhase(XBOW.spanAfter + T.brace + T.hook + T.draw / 2);
  assert.equal(sp.stage, 'span');
  assert.ok(Math.abs(sp.draw - 0.5) < 1e-9);
  assert.equal(xbowPhase(XBOW.spanAfter + T.span + T.load / 2).stage, 'load');
  assert.equal(xbowPhase(xbowCycle() + 0.01).bolt, true);
  // an edit of the file's wait: the cycle longer by as much (live)
  const ref = gearRigs('weapon').find((r) => r.id === 'crossbow');
  const table = JSON.parse(JSON.stringify(tu));
  const c0 = xbowCycle();
  table['draw.spanAfter'].value = tu['draw.spanAfter'].value + 1;
  retune(`${ref.file}#crossbow`, table);
  try {
    assert.ok(Math.abs(xbowCycle() - c0 - 1) < 1e-9);
    assert.equal(xbowPhase(XBOW.spanAfter - 0.05).stage, 'braced');
  } finally {
    retune(`${ref.file}#crossbow`, tu);
  }
  assert.equal(XBOW.spanAfter, tu['draw.spanAfter'].value);
});

test('the crossbow from its file: the string from the prod\'s tips to the latch, the bolt laid against it; braced at the tips\' line', () => {
  const g = weaponModel('crossbow');
  const S = rigCrossbow(g);
  assert.ok(S, 'its pieces found (Prod, String, Bolt)');
  const names = [];
  g.traverse((m) => m.isMesh && names.push(m.name));
  for (const n of ['Prod', 'String', 'Bolt', 'Bolt head']) assert.ok(names.includes(n), `${n} its own mesh`);
  assert.equal(S.string.material.userData?.matSrc?.kind, 'rope', 'the string in the library\'s rope');
  // (the prod across the deck: its tips at its ends, on the deck)
  const pb = new THREE.Box3().setFromObject(S.prod);
  assert.ok(pb.max.z - pb.min.z < 0.03, 'the prod flat on the deck');
  assert.ok(Math.abs(Math.abs(S.tipL.x) - pb.max.x) < 0.012 && Math.abs(S.tipR.x - pb.max.x) < 0.012, 'its tips at its ends');
  // cocked: the nock at the latch; the string's ends at the tips (bent back by the bend)
  const N = crossbowNock(g);
  assert.ok(Math.abs(N.y - XBOW.latch) < 1e-6, `the nock at the latch (${N.y.toFixed(3)})`);
  S.string.geometry.computeBoundingBox();
  const sb = S.string.geometry.boundingBox;
  assert.ok(Math.abs(sb.max.y - (S.tipL.y - XBOW.bend)) < 0.004, 'the string to the bent tips');
  assert.ok(sb.min.x < S.tipL.x + 0.003 && sb.max.x > S.tipR.x - 0.003, 'tip to tip');
  for (const b of S.bolt) assert.ok(b.visible, 'the bolt laid');
  const bolt = new THREE.Box3().setFromObject(S.bolt[0]);
  assert.ok(Math.abs(bolt.min.y - XBOW.latch) < 1e-6, 'its nock against the string');
  // braced (after the shot): the nock on the tips' line, the prod straight
  setCrossbowDraw(S, 0, 0);
  assert.ok(Math.abs(S.nock.y - (S.tipL.y + S.tipR.y) / 2) < 1e-6, 'braced at the tips\' line');
  assert.ok(Math.abs(new THREE.Box3().setFromObject(S.prod).min.y - pb.min.y - XBOW.bend) < 0.003, 'the prod unbent');
});

/* ---------------- on the figure (the operator's boxes for meshes, as archery.test.js) ---------------- */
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

test('the crossbowman: carried cocked with a bolt; at his shot the string snaps forward and the bolt is gone; spanned and loaded again', () => {
  const fig = new OperatorFigure(assets(), { zones: false, loadout: 'unarmed' });
  fig.setLoadout(fullKit(undefined, { primary: 'crossbow' }));
  const g = fig.sword;
  assert.equal(g?.userData.kind, 'crossbow', 'a crossbow in his hand');
  const dt = 1 / 30;
  fig.update(dt);
  const S = g.userData.crossbow;
  assert.ok(S, 'its string rigged');
  assert.equal(S.stage, 'cocked');
  assert.ok(Math.abs(S.nock.y - XBOW.latch) < 1e-6);
  assert.ok(S.bolt.every((b) => b.visible));
  fig.play('aim');
  fig.loose();
  const brace = (S.tipL.y + S.tipR.y) / 2;
  const seen = new Set();
  let maxY = -Infinity, sawBolt = false;
  for (let t = 0; t < xbowCycle() + 0.3; t += dt) {
    fig.update(dt);
    seen.add(S.stage);
    if (S.stage === 'loose' || S.stage === 'braced') maxY = Math.max(maxY, S.nock.y);
    // (a bolt in his hand from the quiver only once the string is on the latch: crossbowSpan.test.js)
    if (S.stage !== 'cocked' && S.stage !== 'load' && S.bolt.some((b) => b.visible)) sawBolt = true;
    if (S.stage === 'braced' && fig.clock - fig.loosedAt > XBOW.loose + 0.4) assert.ok(Math.abs(S.nock.y - brace) < 1e-3, 'at rest on the tips\' line');
  }
  assert.deepEqual([...seen], ['loose', 'braced', 'span', 'load', 'cocked'].filter((s) => seen.has(s)));
  for (const s of ['braced', 'span', 'cocked']) assert.ok(seen.has(s), s);
  assert.ok(maxY > brace - 0.01, 'snapped forward to the tips');
  assert.equal(sawBolt, false, 'no bolt until one is laid');
  assert.equal(S.stage, 'cocked');
  assert.ok(Math.abs(S.nock.y - XBOW.latch) < 1e-6, 'spanned again');
  assert.ok(S.bolt.every((b) => b.visible), 'a bolt laid again');
});

test('the shot: the soldier\'s crossbow shoots at most its rig file\'s draw.every; the world\'s figure told of it', () => {
  const src = fs.readFileSync(new URL('../src/ai/soldier.js', import.meta.url), 'utf8');
  assert.ok(/Math\.max\(XBOW\.every, xbowCycle\(\)\)/.test(src));
  const ren = fs.readFileSync(new URL('../src/render/enemies.js', import.meta.url), 'utf8');
  assert.ok(/e\.loosedAt[\s\S]{0,200}f\.loose\?\.\(\)/.test(ren), 'render/enemies.js calls the figure\'s loose()');
});
