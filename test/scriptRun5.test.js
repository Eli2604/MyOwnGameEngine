// The woman-in-a-dress run's fifth pass (FEAT-495, WP-SCRIPTRUN5): calm hands in a gown with the palm against the outside of
// the thigh (the target from the body: the thigh's surface plus a gap; the hand turned by its own fingers' roots), the
// halter's cord a thin round cord to a knot at the nape (no crowd jewellery filled in over it), the hairline's shells
// root-coloured with a soft edge, the elbow's skin blended over a long stretch (no knob over a ledge).
// Code-drawn shapes and made-up numbers only: no real person.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import * as C from '../src/sim/clothPattern.js';
import { drapeGarment } from '../src/sim/clothDrape.js';
import { fastenItems } from '../src/sim/clothFasten.js';
import { sexBody } from '../src/sim/bodyDesign.js';
import { normalizeAgent } from '../src/ai/agents.js';
import { shellEdge } from '../src/operator/hairBuild.js';
import { handFrame, thighProfile, thighRadius, HAND_REACH_RULES } from '../src/operator/handReach.js';
import GARMENTS from '../src/files/rules/garments.json' with { type: 'json' };
import FASTEN from '../src/files/rules/fastenings.json' with { type: 'json' };
import HAIR from '../src/files/rules/hairStyles.json' with { type: 'json' };
import CARDS from '../src/files/rules/hairCards.json' with { type: 'json' };

const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
const R = await import('../src/operator/rig.js');
const { personOver } = await import('../src/objects/pictureSubject.js');
const FD = await import('../src/operator/figureDetail.js');
const AN = await R.loadAnatAssets({ lod: 'game', sync: true });

test('no jewellery read from a picture: none worn (an empty list kept), not a crowd\'s necklace and chain filled in', () => {
  const P = personOver({ looks: { hair: 'long' }, body: {} }, null, {});
  const looks = P.looks ?? P.agent?.looks;
  assert.deepEqual(looks.jewellery, [], 'the picture\'s person: none');
  assert.deepEqual(normalizeAgent({ looks: { jewellery: [] } }).looks.jewellery, [], 'an empty list said is kept');
  assert.equal(normalizeAgent({ looks: {} }).looks?.jewellery, undefined, 'none said: left to his seed, as before');
});

test('the halter\'s cord and knot drawn as round cords of a few mm: their panels\' cloth not drawn, the cords along them', () => {
  const H = GARMENTS.gown.halter, TB = H.cord.tube;
  assert.ok(TB && TB.r >= 0.001 && TB.r <= 0.004 && TB.knot > TB.r, 'a thin cord, the knot thicker');
  assert.ok(FASTEN.tube?.step > 0);
  const g = C.normalizeGarment(C.styledGarment('gown', { top: 'halter', silhouette: 'fitted', length: 'floor' }));
  const names = g.panels.map((p) => p.n), cord = g.panels[names.indexOf('cord')], knot = g.panels[names.indexOf('knot')];
  assert.ok(cord.tube?.length === 1 && knot.tube?.length === 3, 'the cord one line, the knot its cross and two ends');
  const items = fastenItems(g, null).filter((it) => it.k === 'tube');
  assert.equal(items.length, 4);
  const ci = items.find((it) => it.p === names.indexOf('cord'));
  assert.ok(ci.pts.length > 10 && Math.abs(ci.r - TB.r) < 1e-9, 'the cord stepped along its panel');
  // (a knot's end from the cord: its first point on the cord's panel)
  assert.ok(items.some((it) => it.p === names.indexOf('knot') && it.pts.some((q) => q[2] === names.indexOf('cord'))));
  const D = drapeGarment(g, { L: sexBody('female').layers });
  assert.ok(D?.tubes, 'the drape marks the corded panels');
  assert.equal(D.tubes[names.indexOf('cord')], 1);
  assert.equal(D.tubes[names.indexOf('knot')], 1);
  assert.ok(D.tubes.filter(Boolean).length === 2, 'the gown\'s cloth drawn as before');
});

test('the hairline\'s shells: none past a soft band in front of the line, root-coloured there; the shells\' white lobe low', () => {
  const L = HAIR.hairline;
  assert.ok(L.shells[0] < L.shells[1] && L.shells[1] <= 0, 'the band ends at the line');
  const at = (dy, az = 0) => [Math.sin(az) * 0.09, L.y[0][1] + dy, Math.cos(az) * 0.09];
  assert.equal(shellEdge(at(0.01)), 1, 'behind the line: whole');
  assert.equal(shellEdge(at(-0.06)), 0, 'well in front: none');
  let last = -1;
  for (let dy = -0.05; dy <= 0.005; dy += 0.0025) {
    const s = shellEdge(at(dy));
    assert.ok(s >= last - 1e-9, 'rising towards the line');
    last = s;
  }
  const mid = shellEdge(at((L.shells[0] + L.shells[1]) / 2));
  assert.ok(mid > 0.3 && mid < 0.7, 'soft: halfway in the band\'s middle');
  // (the colour: the roots' in front of the line, its own tips behind)
  assert.ok(shellEdge(at(L.shellsRoot[0] - 0.002), L, 'shellsRoot') === 0 && shellEdge(at(L.shellsRoot[1] + 0.002), L, 'shellsRoot') === 1);
  assert.ok(CARDS.shellLight.kk[1] < 0.1, 'the white lobe low (the frost)');
});

test('a hand\'s own frame by its fingers\' roots: the knuckles\' way, across them, the palm\'s way by the side', () => {
  for (const s of ['R', 'L']) {
    const h = new THREE.Bone(), bones = { ['hand' + s]: h };
    // (made-up knuckles: up the hand's y, the index's side +x on both, the palm's middle forward of them)
    const k = { index: [0.022, 0.09, 0.01], middle: [0.002, 0.095, 0.01], ring: [-0.016, 0.09, 0.01], little: [-0.032, 0.08, 0.008] };
    for (const [n, p] of Object.entries(k)) {
      const b = new THREE.Bone();
      b.position.set(...p);
      h.add(b);
      bones[n + s + '1'] = b;
    }
    const F = handFrame({ bones }, s);
    assert.ok(F, s);
    assert.ok(F.a.y > 0.95, `${s}: to the knuckles`);
    assert.ok(F.b.x > 0.95, `${s}: across from the little finger`);
    assert.ok(Math.abs(F.pn.z) > 0.95 && Math.sign(F.pn.z) === (s === 'R' ? 1 : -1), `${s}: the palm's way by the side`);
    assert.ok(Math.abs(F.palm.y - 0.088 * HAND_REACH_RULES.handFrame.along) < 0.003, `${s}: the palm's middle along`);
    assert.equal(handFrame({ bones }, s), F, 'kept');
  }
});

test('calm hands in a gown: the palm to the thigh\'s own surface, gently curled, the left index with the others; the pirate\'s rest as it was', async () => {
  const K = HAND_REACH_RULES.kinds.thigh, Rs = HAND_REACH_RULES.rest;
  assert.ok(K.frame === 'digits' && K.hand === 'calm' && K.chest === false);
  assert.ok(Rs.clips.includes('gownIdle') && !Rs.clips.includes('calmIdle') && Rs.gap > 0 && Rs.gap < 0.03);
  const rig = FD.humanDetailRig(), calm = rig.poses.calm, relaxed = rig.poses.relaxed;
  assert.ok(calm.oppose.indexL < 0 && !relaxed?.oppose?.indexL, 'the left index drawn in (towards the middle finger: against its axis2), the calm pose only');
  assert.ok(rig.digits.indexL.swing && rig.digits.indexL.axis2, 'the left index swung: its axis2 by scripts/rigDigits.mjs');
  const A0 = await R.loadOperatorAssets({ lod: 'game', sync: true });
  const f = new R.OperatorFigure({ ...A0, person: [AN[0], A0.person[1], AN[2], AN[3]] }, { zones: false, loadout: 'unarmed' });
  f.autoDetail = false;
  f.update(1 / 30);
  const T = thighProfile(f);
  assert.ok(T, 'his thighs\' surface');
  for (const s of ['L', 'R']) {
    const P = T[s];
    // (straight out at his side, along the thigh: a thigh's radius, thinning to the knee)
    const top = thighRadius(P, 0.1, 0), low = thighRadius(P, 0.4, 0);
    assert.ok(top > 0.06 && top < 0.14, `${s}: the thigh at its top ${top}`);
    assert.ok(low > 0.03 && low < top, `${s}: narrower to the knee ${low}`);
    assert.equal(thighProfile(f), T, 'kept');
  }
  f.calm = true;
  f.weapon = 'none';
  f.play('calmIdle', { force: true, fade: 0 });
  f.update(1 / 30);
  assert.equal(FD.handPoseOf(f, 'L'), 'relaxed', 'the plain calm rest (the pirate\'s) as before');
});

test('the elbow\'s skin from the upper arm\'s to the forearm\'s over a long blend; the arm\'s none of the hand\'s', () => {
  // (the skin: forearm's from t 0.72 over 0.56; the arm none of the hand's, its cuffs' skin not turned with it)
  assert.ok(R.SKIN_SEAM.elbow[1] >= 0.5);
  const g = AN[0], aG = g.attributes.aG.array, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
  const share = (i, b) => [0, 1, 2, 3].reduce((x, k) => x + (SI.getComponent(i, k) === b ? SW.getComponent(i, k) : 0), 0);
  let early = 0, hand = 0;
  for (let i = 0; i < aG.length / 2; i++) {
    if (Math.round(aG[i * 2]) !== 1) continue;
    const t = aG[i * 2 + 1], side = g.attributes.position.array[i * 3] > 0 ? 'L' : 'R';
    if (t > 0.8 && t < 0.86 && share(i, R.BI['foreArm' + side]) > 0.02) early++;
    hand = Math.max(hand, share(i, R.BI['hand' + side]));
  }
  assert.ok(early > 20, `the forearm's share begun above the elbow (${early})`);
  assert.ok(hand < 0.02, `the arm's skin none of the hand's (${hand.toFixed(3)})`);
});
