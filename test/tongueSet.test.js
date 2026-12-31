// PLAN FEAT-233 T9 (tongue sets) and T6 (creatures' and objects' heads on the teeth and tongue sets): the sets as library
// data (from chains, validation), each tip's shape, each motion's curve, a face naming a set, its motions on a face close up
// only, creatures' teeth from teeth sets as today for the default sets, the creatures' tongue motions, objects' heads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  TONGUE_SET_IDS, TIP_KINDS, tongueSetId, validateTongueSet, resolveTongueSet, tongueSet, tongueMotionAt, motionOf, motionLength,
  packTongue, HUMAN_TONGUE, creatureTongueAt, creatureMotion,
} from '../src/people/body/tongueSet.js';
import { tonguePoint, tongueShape, tongueAt, deformHead, FC, FID } from '../src/operator/faceRig.js';
import { TC, TONGUE_TE, teethUniforms } from '../src/operator/faceTeeth.js';
import { FaceAnim } from '../src/operator/faceAnim.js';
import { normalizeFace } from '../src/sim/faceSculpt.js';
import { faceParts, creatureSlot, CREATURE_TEETH, sculptData } from '../src/render/creatureSculpt.js';
import { faceOf } from '../src/render/apeAnatomy.js';
import { resolveTeethSet } from '../src/people/body/teethSet.js';
import { normalizeObjectHead, resolveObjectHead } from '../src/objects/headFace.js';
import { GARMENT_VERT_DECL } from '../src/operator/garment.js';
import { FACE_VERT } from '../src/operator/faceRig.js';

const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

test('the shipped tongue sets resolve without errors, each from its chain; the folder has them all', () => {
  const dirs = fs.readdirSync(new URL('../public/library/objects/anatomy/tongues/', import.meta.url)).sort();
  assert.deepEqual(dirs, TONGUE_SET_IDS.map((id) => id.split('/').pop()).sort());
  for (const id of TONGUE_SET_IDS) {
    const S = resolveTongueSet(id);
    assert.ok(S.found, id);
    assert.deepEqual(S.errors, [], `${id}: ${S.errors.join('; ')}`);
    assert.ok(TIP_KINDS.includes(S.shape.tip), id);
  }
  assert.equal(tongueSetId('snake'), 'anatomy/tongues/snake');
  assert.equal(tongueSetId('Anatomy/Tongues/Dog'), 'anatomy/tongues/dog');
  assert.equal(tongueSetId('anatomy/teeth/pirate'), null);
  // (the chains: a lizard from the snake from the human; its own fields over theirs)
  const L = resolveTongueSet('lizard');
  assert.deepEqual(L.chain, ['anatomy/tongues/lizard', 'anatomy/tongues/snake', 'anatomy/tongues/human']);
  assert.equal(L.shape.tip, 'forked');
  assert.equal(L.shape.thickness, resolveTongueSet('snake').shape.thickness);
  assert.equal(L.shape.fork, 0.2);
  assert.equal(L.motions.flick.out, 1); // (the snake's)
  assert.equal(L.motions.flick.dur, 0.3); // (its own)
  // (the human is the base: today's tongue (T3) — its shape all ones, round, the colour and wetness the shader had)
  const H = resolveTongueSet('human');
  assert.deepEqual(H.shape, HUMAN_TONGUE.shape);
  assert.equal(H.colour, HUMAN_TONGUE.colour);
  assert.equal(H.wet, HUMAN_TONGUE.wet);
  assert.equal(tongueSet('frog')?.shape.tip, 'club');
});

test('validation: a base gives every field; bad tips, motions and fields, a field repeating its from’s, loops and missing sets are errors', () => {
  const E = (T) => ({ id: 'anatomy/tongues/x', tongueSet: { v: 1, ...T } });
  assert.ok(validateTongueSet(E({ base: 'x' })).some((e) => /a base set gives shape/.test(e)));
  assert.ok(validateTongueSet(E({ from: 'anatomy/tongues/human', shape: { tip: 'spoon' } })).some((e) => /shape.tip spoon/.test(e)));
  assert.ok(validateTongueSet(E({ from: 'anatomy/tongues/human', shape: { fork: 0.9 } })).some((e) => /shape.fork 0.9/.test(e)));
  assert.ok(validateTongueSet(E({ from: 'anatomy/tongues/human', motions: { wiggle: {} } })).some((e) => /motion wiggle/.test(e)));
  assert.ok(validateTongueSet(E({ from: 'anatomy/tongues/human', motions: { flick: { speed: 2 } } })).some((e) => /no field speed/.test(e)));
  assert.ok(validateTongueSet(E({ from: 'anatomy/tongues/human', colour: 'red' })).some((e) => /colour red/.test(e)));
  assert.ok(validateTongueSet(E({ from: 'human' })).some((e) => /not a set's id/.test(e)));
  assert.deepEqual(validateTongueSet(E({ from: 'anatomy/tongues/human', shape: { tip: 'forked', fork: 0.3 } })), []);
  const db = {
    'anatomy/tongues/a': { tongueSet: { v: 1, from: 'anatomy/tongues/human', colour: '#a84d4d' } },
    'anatomy/tongues/b': { tongueSet: { v: 1, from: 'anatomy/tongues/c' } },
    'anatomy/tongues/c': { tongueSet: { v: 1, from: 'anatomy/tongues/b' } },
    'anatomy/tongues/d': { tongueSet: { v: 1, from: 'anatomy/tongues/nope' } },
    'anatomy/tongues/human': JSON.parse(fs.readFileSync(new URL('../public/library/objects/anatomy/tongues/human/entry.json', import.meta.url), 'utf8')),
  };
  const get = (id) => db[id] ?? null;
  assert.ok(resolveTongueSet('a', get).errors.some((e) => /colour repeats its from's/.test(e)));
  assert.ok(resolveTongueSet('b', get).errors.some((e) => /loops/.test(e)));
  assert.ok(resolveTongueSet('d', get).errors.some((e) => /nope: not found/.test(e)));
});

/** The tongue's top's point at rest for a set's shape (S: packTongue's 8 numbers; null a human's). */
const shaped = (u, v, S, R = null) => tongueShape(tonguePoint(u, v, true), u, 3 + v, S, R);

test('the shapes by tip: forked split back from the tip by its depth, the tines ahead of the notch; a club a bulb; pointed narrower', () => {
  // (a human's: all 0, the tongue as T3 had it)
  assert.deepEqual([...packTongue(null)], [0, 0, 0, 0, 0, 0, 0, 0]);
  const H = packTongue(resolveTongueSet('human'));
  assert.deepEqual([...H.slice(0, 4)], [0, 0, 0, 0]);
  assert.equal(H[4], 0xa84d4d);
  for (const [u, v] of [[0, 1], [0.5, 0.9], [-0.75, 0.4]]) assert.deepEqual(shaped(u, v, H), tonguePoint(u, v, true));
  // forked (the snake's 0.4): the middle of its tip pulled back to the fork's base, a tine's tip well ahead of it
  const Sn = packTongue(resolveTongueSet('snake'));
  assert.ok(near(Sn[3], 2.4, 1e-6), `tip code ${Sn[3]}`);
  const notch = shaped(0, 1, Sn), tine = shaped(0.6, 1, Sn);
  assert.ok(near(tonguePoint(0, 1, true)[2] - notch[2], 0.4 * FC.TL, 1e-6), `notch back ${(tonguePoint(0, 1, true)[2] - notch[2]) * 1000} mm`);
  assert.ok(tine[2] - notch[2] > 0.25 * 0.4 * FC.TL, `tine ahead of the notch by ${(tine[2] - notch[2]) * 1000} mm`);
  // (the lizard's shallower fork: its notch less deep)
  const Lz = packTongue(resolveTongueSet('lizard'));
  assert.ok(tonguePoint(0, 1, true)[2] - shaped(0, 1, Lz)[2] < 0.25 * FC.TL);
  // (and narrower, thinner: the snake's width 0.35)
  assert.ok(near(Math.abs(shaped(-1, 0, Sn)[0]), 0.35 * FC.TW, 1e-9));
  // club (the chameleon's): a bulb behind the tip, wider than the tongue just behind it and than a human's there
  const Ch = packTongue(resolveTongueSet('chameleon'));
  assert.equal(Math.floor(Ch[3]), 3);
  const wC = Math.abs(shaped(1, 0.85, Ch)[0]), wN = Math.abs(shaped(1, 0.5, Ch)[0]), wH = Math.abs(tonguePoint(1, 0.85, true)[0]);
  assert.ok(wC > 1.2 * wN && wC > 1.6 * 0.55 * wH, `club ${wC * 1000} mm, neck ${wN * 1000} mm, a human's ${wH * 1000} mm`);
  // pointed: its tip narrower than a round one's
  const P = new Float32Array(8);
  P[3] = 1;
  assert.ok(Math.abs(shaped(1, 0.9, P)[0]) < 0.7 * Math.abs(tonguePoint(1, 0.9, true)[0]));
  // the motions' channels: side moves the tip to his left (+x), the flicker spreads a forked tip's tines
  assert.ok(shaped(0, 1, null, [0, 0, 1, 0])[0] > 0.01);
  assert.ok(shaped(0.6, 1, Sn, [0, 0, 0, 1])[0] - tine[0] > 0.003 && shaped(-0.6, 1, Sn, [0, 0, 0, 1])[0] < shaped(-0.6, 1, Sn)[0] - 0.003);
});

test('a longer tongue reaches further out with tongueOut; at rest every tongue lies in the mouth', () => {
  const Sn = packTongue(resolveTongueSet('snake')), d = [0, 0, 0], h = [0, 0, 0];
  tongueAt(0, 4, [0, 1], h, null);
  tongueAt(0, 4, [0, 1], d, Sn);
  assert.ok(near(d[2] - h[2], 2 * FC.TL, 1e-9), `${(d[2] - h[2]) * 1000} mm further`);
  tongueAt(0, 4, [0, 0], d, Sn);
  assert.deepEqual(d.map((x) => +x.toFixed(12)), [0, 0, 0]);
  // (the head's deform: the tip of a snake's tongue out ~4 cm ahead of a human's; at rest within 1 mm of it)
  const TE = new Float32Array(TC.NTE * 4);
  const pose = (T, S) => {
    TE.fill(0);
    if (S) packTongue(S, TE, TONGUE_TE);
    return { A: [0.2, 0, 0, 0], B: [0, 0, 0, 0], G: [0, 0, 0, 0], T, R: [0, 0, 0, 0], TE: TE.slice() };
  };
  const tip = tonguePoint(0.5, 1, true);
  const out = (S, T) => deformHead(tip, FID.mouth, [0.5, 4], pose(T, S))[2];
  assert.ok(out(resolveTongueSet('snake'), [0, 1, 0, 0]) - out(null, [0, 1, 0, 0]) > 0.035);
  assert.ok(Math.abs(out(resolveTongueSet('snake'), [0, 0, 0, 0]) - out(null, [0, 0, 0, 0])) < 0.001);
  // (teethUniforms keeps the tongue's numbers)
  packTongue(resolveTongueSet('dog'), TE, TONGUE_TE);
  const keep = TE.slice(TONGUE_TE, TONGUE_TE + 8);
  teethUniforms(null, {}, TE);
  assert.deepEqual([...TE.slice(TONGUE_TE, TONGUE_TE + 8)], [...keep]);
  // (the shaders read them: uTE has the two vec4s, the vertex shader shapes the tongue from uTE[36])
  assert.equal(TC.NTE, 38);
  assert.ok(GARMENT_VERT_DECL.includes('uTE[38]') && FACE_VERT.includes('uTE[36]') && FACE_VERT.includes('uFR.w'));
});

test('the motions over time: a flick out and in within its time; a pant’s rhythm; a shot’s reach and return; a lick side to side; a curl up', () => {
  const o = {};
  // flick (the snake's: 0.16 s, a pause of 0.05)
  const Sn = resolveTongueSet('snake'), F = Sn.motions.flick;
  assert.equal(tongueMotionAt(Sn, 'flick', 0, o).out, 0);
  assert.ok(near(tongueMotionAt(Sn, 'flick', F.dur / 2, o).out, F.out, 1e-9));
  assert.ok(tongueMotionAt(Sn, 'flick', F.dur * 0.999, o).out < 0.01);
  assert.ok(!tongueMotionAt(Sn, 'flick', F.dur + F.pause / 2, o).done && tongueMotionAt(Sn, 'flick', F.dur + F.pause + 1e-3, o).done);
  assert.ok(near(motionLength(Sn, 'flick'), F.dur + F.pause, 1e-9));
  let fl = 0;
  for (let t = 0; t < F.dur; t += 0.002) fl = Math.max(fl, tongueMotionAt(Sn, 'flick', t, o).flicker);
  assert.ok(fl > 0.5 * F.flicker, `the tines flicker ${fl}`);
  // pant (the dog's): periodic once in, out and down, never done
  const Dg = resolveTongueSet('dog'), P = Dg.motions.pant;
  for (const t of [0.5, 0.77, 1.3]) {
    const a = tongueMotionAt(Dg, 'pant', t, o).out, b = tongueMotionAt(Dg, 'pant', t + P.period, o).out;
    assert.ok(near(a, b, 1e-9), `pant at ${t}: ${a} vs ${b}`);
    assert.ok(o.up < 0 && !o.done);
  }
  const outs = Array.from({ length: 40 }, (_, k) => tongueMotionAt(Dg, 'pant', 1 + (k * P.period) / 40, o).out);
  assert.ok(near(Math.max(...outs) - Math.min(...outs), P.out * P.depth, 0.01), 'a breath moves it by its depth');
  // shot (the chameleon's): its full reach by `fire`, held, back to 0 after `back`, done
  const Ch = resolveTongueSet('chameleon'), S = Ch.motions.shot;
  assert.ok(tongueMotionAt(Ch, 'shot', S.fire * 0.5, o).out > 0.8 * S.out, 'ballistic: most of the way in half its time');
  assert.ok(near(tongueMotionAt(Ch, 'shot', S.fire + S.hold / 2, o).out, S.out, 1e-9));
  assert.ok(tongueMotionAt(Ch, 'shot', S.fire + S.hold + S.back * 0.999, o).out < 0.01);
  assert.ok(tongueMotionAt(Ch, 'shot', S.fire + S.hold + S.back + 1e-3, o).done);
  assert.ok(S.back > 3 * S.fire, 'pulled back slower than shot out');
  // lick: the tip swept to both sides, up; curl: up
  const sides = Array.from({ length: 50 }, (_, k) => tongueMotionAt(HUMAN_TONGUE, 'lick', (k / 50) * 0.9, o).side);
  assert.ok(Math.max(...sides) > 0.5 && Math.min(...sides) < -0.5);
  assert.ok(tongueMotionAt(HUMAN_TONGUE, 'curl', 0.4, o).up > 0.9);
  // (a set without a motion: its defaults; no such motion: nothing)
  assert.equal(motionOf(HUMAN_TONGUE, 'shot').fire, 0.07);
  assert.equal(motionOf(HUMAN_TONGUE, 'roll'), null);
  assert.ok(tongueMotionAt(HUMAN_TONGUE, 'roll', 0.1, o).done);
});

test('a face names a tongue set; its motions play close up only (level 2), over speech, and end', () => {
  assert.deepEqual(normalizeFace({ tongue: 'snake', teeth: 'vampire' }), { teeth: 'anatomy/teeth/vampire', tongue: 'anatomy/tongues/snake' });
  assert.equal(normalizeFace({ tongue: 'nope/x' }), null);
  const F = new FaceAnim({ seed: 3 });
  const Sn = resolveTongueSet('snake');
  F.tongueMotion('flick', Sn, { loop: true });
  // (level 1: nothing of it)
  for (let k = 0; k < 10; k++) F.update(1 / 60, 1);
  assert.deepEqual([F.T[1], F.R[2], F.R[3]], [0, 0, 0]);
  let out = 0, fl = 0;
  for (let k = 0; k < 30; k++) F.update(1 / 120, 2), (out = Math.max(out, F.T[1])), (fl = Math.max(fl, F.R[3]));
  assert.ok(out > 0.9 && fl > 0.3, `flick out ${out}, flicker ${fl}`);
  assert.ok(F.A[0] >= Sn.motions.flick.jaw * 0.5);
  // (once: done after its time, the tongue in again)
  F.tongueMotion('lick', HUMAN_TONGUE);
  let side = 0;
  for (let k = 0; k < 60; k++) F.update(1 / 60, 2), (side = Math.max(side, Math.abs(F.R[2])));
  assert.ok(side > 0.5 && F.tm === null && F.R[2] === 0 && F.T[1] === 0);
  // (pant loops)
  F.tongueMotion('pant', resolveTongueSet('dog'));
  for (let k = 0; k < 300; k++) F.update(1 / 60, 2);
  assert.ok(F.tm && F.T[1] > 0.3 && F.T[0] < 0);
  F.tongueMotion(null);
  F.update(1 / 60, 2);
  assert.equal(F.T[1], 0);
  // the cost: a face's frame with a motion playing (µs; the logic only)
  const G = new FaceAnim({ seed: 4 });
  const bench = (on) => {
    G.tongueMotion(on ? 'flick' : null, Sn, { loop: true });
    const t0 = performance.now();
    for (let k = 0; k < 20000; k++) G.update(1 / 60, 2);
    return ((performance.now() - t0) / 20000) * 1000;
  };
  bench(true), bench(false);
  const off = (bench(false) + bench(false)) / 2, on = (bench(true) + bench(true)) / 2;
  console.log(`# FaceAnim.update: ${off.toFixed(3)} µs without a tongue motion, ${on.toFixed(3)} µs with a flick`);
  assert.ok(on - off < 1, `a motion costs ${(on - off).toFixed(3)} µs a face a frame`);
});

test('creatures’ teeth from teeth sets: the default sets give today’s teeth exactly; a set’s states, lengths and colours change them', () => {
  const F0 = faceOf('silverback');
  assert.ok(F0?.teeth, 'the silverback’s face is read');
  assert.equal(CREATURE_TEETH.ape, 'anatomy/teeth/ape');
  // (the slots: 2..13 above, 18..29 below; the canines 5 and 10)
  const slots = [0, 1].flatMap((r) => Array.from({ length: 12 }, (_, i) => creatureSlot(r, i))).sort((a, b) => a - b);
  assert.deepEqual(slots, [...Array.from({ length: 12 }, (_, k) => k + 2), ...Array.from({ length: 12 }, (_, k) => k + 18)]);
  assert.deepEqual([creatureSlot(0, 2), creatureSlot(0, 8), creatureSlot(1, 0)], [10, 5, 24]);
  const parts = (set) => faceParts({ ...F0, teeth: { ...F0.teeth, ...(set ? { set } : {}) } }, { lids: false, mouth: false });
  const base = parts(null);
  for (const id of ['human-adult', 'ape']) {
    const M = parts(resolveTeethSet(id));
    assert.equal(M.vertices, base.vertices, id);
    assert.deepEqual([...M.position], [...base.position], id);
    assert.deepEqual([...M.color], [...base.color], id);
  }
  // (sculptData gives the worker the kind's set resolved)
  const D = sculptData('ape', 'silverback');
  assert.equal(D?.face?.teeth?.set?.id, 'anatomy/teeth/ape');
  // the vampire's upper fangs: longer canines; the pirate's: teeth missing (fewer vertices), stained
  const span = (M) => {
    let lo = Infinity, hi = -Infinity;
    for (let v = 0; v < M.vertices; v++) (lo = Math.min(lo, M.position[v * 3 + 1])), (hi = Math.max(hi, M.position[v * 3 + 1]));
    return hi - lo;
  };
  assert.ok(span(parts(resolveTeethSet('vampire'))) > span(base) + 0.002, 'fangs reach further down');
  const Pi = parts(resolveTeethSet('pirate'));
  assert.ok(Pi.vertices < base.vertices, `${Pi.vertices} < ${base.vertices}`);
});

test('creatures’ tongues read their sets: the dragon’s flick as before, the dog’s pant as before, the snake’s flick', () => {
  const o = {};
  for (const p of [0.1, 0.3, 0.5, 0.8]) assert.ok(near(creatureTongueAt('dragon', 'flick', p * creatureMotion('dragon', 'flick').dur, o).out, Math.sin(p * Math.PI), 1e-9));
  const P = creatureMotion('dog', 'pant');
  assert.ok(near(P.jaw, 0.3) && near(0.32 * P.depth, 0.08, 1e-9) && near((2 * Math.PI) / P.period, 16, 0.01));
  const F = creatureMotion('snake', 'flick');
  assert.ok(F.dur < 0.25 && F.flicker > 0.5);
  // (the dragon's tongue colour: its set's, the material's as before)
  assert.equal(tongueSet('dragon').colour, '#4a2f52');
  assert.ok(near(1 - tongueSet('dragon').wet, 0.25, 1e-9));
});

test('objects’ heads name a teeth set and a tongue set (headFace.teeth, headFace.tongue)', () => {
  assert.equal(normalizeObjectHead({ v: 1 }), null);
  const h = normalizeObjectHead({ v: 1, teeth: 'ogre', tongue: 'dragon' });
  assert.deepEqual([h.teeth, h.tongue], ['anatomy/teeth/ogre', 'anatomy/tongues/dragon']);
  const R = resolveObjectHead({ headFace: h }, [], null);
  assert.equal(R.teethSet?.id, 'anatomy/teeth/ogre');
  assert.equal(R.tongueSet?.shape.tip, 'forked');
});
