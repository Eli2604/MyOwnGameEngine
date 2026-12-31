// The woman-in-a-dress run's second pass (FEAT-495, WP-SCRIPTRUN2): a halter cut and read, strappy sandals with a heel
// post and metal straps read, her gait in a long fitted gown, her ends' colour lifted, soft waves not corkscrew cards,
// her skin fitted as pigments, her torso's widths read and fitted by sim/measure.js, calm hands relaxed, tight cloth not
// ridged. Code-drawn pictures only (objects/gownPicture.js): no real person.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/sim/clothPattern.js';
import * as S from '../src/objects/pictureSubject.js';
import { gownPicture } from '../src/objects/gownPicture.js';
import { animationPlan } from '../src/objects/pictureSteps.js';
import { isCurly, CARD_RULES } from '../src/operator/hairCards.js';
import { pigmentFor, albedoOf, TONES } from '../src/render/skinPigment.js';
import { drapeGarment } from '../src/sim/clothDrape.js';
import { handPoseOf } from '../src/operator/figureDetail.js';
import HAIR from '../src/files/rules/hairStyles.json' with { type: 'json' };
import GARMENTS from '../src/files/rules/garments.json' with { type: 'json' };
import PF from '../src/files/rules/personFromPicture.json' with { type: 'json' };

const readOf = (o) => {
  const { px, pose, truth } = gownPicture(o);
  const shaped = S.shapePerson(pose, px, { height: 1.75 });
  return { shaped, dressed: S.dressPerson(pose, px, shaped), truth, px, pose };
};
const styleOf = (r) => r.dressed.garments.find((g) => g.t === 'gown')?.style;

test('a halter gown: cut with a cord round the neck and its back strapless; read back from its picture', () => {
  assert.ok(C.GOWN_TOPS.includes('halter'));
  const g = C.styledGarment('gown', { top: 'halter' });
  const made = C.gownMade(g.style ?? C.gownStyle({ top: 'halter' }));
  const names = made.panels.map((p) => p.n ?? p.name ?? p.id);
  assert.ok(names.includes('cord'), names.join(', '));
  assert.ok(made.seams.some((s) => JSON.stringify(s).includes('cord')), 'the cord sewn to the front\'s straps');
  const h = readOf({ style: { top: 'halter', silhouette: 'fitted', length: 'floor', slit: { side: 'L', height: 0.62 } } });
  assert.equal(styleOf(h).top, 'halter');
  // (straps over the shoulders, and strapless, are not read as a halter)
  assert.equal(styleOf(readOf({ style: { top: 'straps', silhouette: 'fitted', length: 'floor' } })).top, 'straps');
  assert.equal(styleOf(readOf({ style: { top: 'strapless', silhouette: 'fitted', length: 'floor' } })).top, 'strapless');
});

test('strappy sandals: thin straps and a heel post where the shell was a closed shoe; their straps read strapped', () => {
  const plain = C.normalizeGarment({ t: 'sandals', heel: 0.09 });
  const strap = C.normalizeGarment({ t: 'sandals', heel: 0.09, straps: 1 });
  assert.equal(strap.straps, 1);
  assert.notEqual(C.garmentKey?.(plain) ?? JSON.stringify(plain), C.garmentKey?.(strap) ?? JSON.stringify(strap));
  const a = drapeGarment(plain), b = drapeGarment(strap);
  assert.ok(a && b, 'both draped');
  // (WP-SCRIPTRUN3: the straps' shell now keeps a sole, a back stay and a heel post, its triangles about the closed shoe's;
  // what it covers is far less: its surface under half the closed shoe's)
  const area = (D) => {
    let s = 0;
    for (let i = 0; i < D.idx.length; i += 3) {
      const [p, q, r] = [0, 1, 2].map((k) => [0, 1, 2].map((j) => D.pos[3 * D.idx[i + k] + j]));
      const u = q.map((v, j) => v - p[j]), w = r.map((v, j) => v - p[j]);
      s += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2;
    }
    return s;
  };
  assert.ok(area(b) < 0.5 * area(a), `the straps under half the closed shoe's surface (${area(b).toFixed(4)} < ${area(a).toFixed(4)} / 2)`);
  // her heel's pose: lifted by the heel, the feet pitched
  const P = C.heelPose(0.09);
  assert.ok(P.lift > 0.08 && P.pitch > 0.2, JSON.stringify(P));
  assert.equal(C.clothHeel({ v: 1, g: [{ t: 'sandals', heel: 0.09, straps: 1 }] }), 0.09);
  const r = readOf({ shoes: 'sandals', style: { top: 'straps', silhouette: 'fitted', length: 'calf' } });
  const s = r.dressed.garments.find((g) => g.t === 'sandals');
  assert.ok(s, r.dressed.garments.map((g) => g.t).join(', '));
  assert.equal(s.straps, 1);
  // (the code-drawn sandals' straps are brown, not metal)
  assert.equal(s.mat, undefined);
  const over = S.personOver(r.shaped, r.dressed, { sexAge: { sex: 'female', ageYears: 30 } });
  assert.equal(over.looks.cloth.g.find((g) => g.t === 'sandals').straps, 1);
});

test('metal straps: grey, light pixels round her foot read as silver straps in the glittering cloth', () => {
  const { px, pose } = gownPicture({ shoes: 'sandals', style: { top: 'straps', silhouette: 'fitted', length: 'calf' } });
  const P = S.posePoints(pose, px.w, px.h);
  const span = Math.hypot(P.shoulderL[0] - P.shoulderR[0], P.shoulderL[1] - P.shoulderR[1]);
  assert.equal(S.metalStraps(px, P, span), null, 'brown straps are not metal');
  // (silver painted over the ankle straps)
  const d = px.data.slice(), M = { ...px, data: d };
  for (const s of ['L', 'R']) {
    const [x, y] = P['ankle' + s];
    for (let dy = -2; dy <= 2; dy++) for (let dx = -8; dx <= 8; dx++) {
      const i = ((Math.round(y) + dy) * px.w + Math.round(x) + dx) * 4;
      (d[i] = 190), (d[i + 1] = 188), (d[i + 2] = 192);
    }
  }
  const m = S.metalStraps(M, P, span);
  assert.ok(m && m.n >= S.SUBJECT_RULES.dress.gown.metal.minN, JSON.stringify(m));
  assert.ok(Math.abs(m.col[0] - 190) < 12, 'their colour the silver');
});

test('a long fitted gown: her own gait (short steps, slower), the bench\'s walk at its pace', () => {
  const cloth = { v: 1, g: [{ t: 'gown', style: { top: 'halter', silhouette: 'fitted', length: 'floor' } }] };
  assert.equal(C.clothGait(cloth), 'gown');
  assert.equal(C.clothGait({ v: 1, g: [{ t: 'gown', style: { top: 'straps', silhouette: 'flared', length: 'knee' } }] }), null);
  const W = C.gaitOf('gown');
  assert.ok(W.amp < 0.42 && W.speed < PF.animate.walk.speed, JSON.stringify(W));
  const plan = animationPlan(PF, { clips: PF.animate.sequence, speed: W.speed });
  const walk = plan.clips.find((c) => c.travel);
  const run = walk.frames.at(-1).x - walk.frames[0].x;
  assert.ok(run < PF.animate.walk.speed * 2.2 && run > 0, `${run} m`);
  assert.ok(W.speed * PF.animate.sequence.find((c) => c.travel).sec >= PF.animate.walk.minTravel, 'still across the bench');
});

test('hair: a long soft wave is not the corkscrew; lighter ends lifted', () => {
  assert.equal(isCurly(HAIR.styles?.longWavy ?? HAIR.longWavy), false);
  assert.equal(isCurly(HAIR.styles?.curly ?? HAIR.curly), true);
  assert.ok(CARD_RULES.curly.minWave > 0);
  const root = [74, 49, 23], tip = [188, 134, 80];
  const up = S.tipLifted(root, tip, S.SUBJECT_RULES.segment.hair.tipLift);
  const L = (c) => (Math.max(...c) + Math.min(...c)) / 510;
  assert.ok(L(up) > L(tip) + 0.1, `${up} lighter than ${tip}`);
  // (ends no lighter than the roots: as read)
  assert.deepEqual(S.tipLifted(tip, root, S.SUBJECT_RULES.segment.hair.tipLift), root);
});

test('skin as pigments: a seen colour fitted (ΔE small), each tone found back', () => {
  for (const [k, P] of Object.entries(TONES)) {
    const rgb = albedoOf(P).map((v) => Math.round(Math.pow(Math.min(1, v), 1 / 2.2) * 255));
    const f = pigmentFor(rgb);
    assert.equal(f.tone, k);
    assert.ok(f.dE < 3, `${k}: ΔE ${f.dE}`);
  }
  const f = pigmentFor([214, 160, 123]);
  assert.ok(f.mel > TONES.light.mel && f.mel < TONES.tan.mel, JSON.stringify(f));
});

test('her torso: widths read on the clothes class; fitted by solveSizing then her chest\'s fat', () => {
  // (a picture with classes: the gown's pixels marked clothes; sleeved, her chest covered)
  const { px, pose } = gownPicture({ style: { top: 'sleeves', silhouette: 'fitted', length: 'floor' } });
  const P = S.posePoints(pose, px.w, px.h);
  assert.equal(S.torsoWidths(px, P, 400, 1.75), null, 'no classes: not read');
  const cls = new Uint8Array(px.w * px.h);
  const gown = [0x7a, 0x1f, 0x3d];
  for (let i = 0; i < cls.length; i++) {
    const d = Math.hypot(px.data[i * 4] - gown[0], px.data[i * 4 + 1] - gown[1], px.data[i * 4 + 2] - gown[2]);
    cls[i] = d < 30 ? 4 : px.data[i * 4] > 250 && px.data[i * 4 + 1] > 250 ? 0 : 2;
  }
  const seg = { w: px.w, h: px.h, cls };
  const W = S.torsoWidths({ ...px, seg }, P, 460, 1.75);
  assert.ok(W, 'read');
  assert.ok(W.hips > W.waist && W.chest > 0.15 && W.chest < 0.5, JSON.stringify(W));
  // the fit, on a stand-in measure: widths linear in torsoW, hips and the chest's fat
  const measure = (B) => {
    const t = B.torsoW ?? 1, h = B.hips ?? 1, c = B.layers?.fat?.chest ?? 1;
    return { chest: 30 * t + 2 * c, underBust: 29 * t, waist: 26 * t, hips: 36 * h };
  };
  const body = { preset: 'woman', torsoW: 0.9, hips: 1 };
  const photo = { chest: 0.28, underBust: 0.25, waist: 0.21, hips: 0.33 };
  const f = S.fitTorso(body, photo, measure);
  assert.ok(Math.abs(f.after.hips - 33) < 1, JSON.stringify(f.after));
  assert.ok(Math.abs(f.ratio.after - f.ratio.photo) <= Math.abs(f.ratio.before - f.ratio.photo), JSON.stringify(f.ratio));
});

test('calm hands hang relaxed, not as fists; tight cloth stretched smooth', () => {
  const fig = { weapon: 'fists', shown: 'calmIdle', calmNow: () => true, bones: {}, parts: {} };
  assert.equal(handPoseOf(fig, 'L'), 'relaxed');
  assert.equal(handPoseOf({ ...fig, calmNow: () => false, shown: 'idle' }, 'L'), 'fist');
  assert.ok(GARMENTS.wrinkle.tight.ease < 0 && GARMENTS.wrinkle.tight.depth < 0.5);
});
