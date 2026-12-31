// What a picture shows and what is made of it (FEAT-166, WP-PICPERSON; the user's answer 717, 2026-12-30): a person
// by the Pose Landmarker's whole body, else an animal by the mesh's shape (legs, their length, its length, wings)
// nearest a library species, else an object; the person the blank person shaped by the picture and dressed in the
// library's garments matched to it; the animal its species' agent coloured by the picture (src/objects/pictureSubject.js,
// src/files/rules/pictureSubject.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as S from '../src/objects/pictureSubject.js';
import { SPECIES } from '../src/files/creatures.js';
import { BREEDS } from '../src/files/creatures.js';
import { BLANK_PERSON, blankPerson } from '../src/ai/agents.js';

const R = S.SUBJECT_RULES;
const ROOT = path.resolve(import.meta.dirname, '..');
const MOCK = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/personFromPicture/mock-person.json'), 'utf8'));
const hasEntry = (id) => fs.existsSync(path.join(ROOT, 'public/library/objects', ...id.split('/'), 'entry.json'));

/** Boxes as one mesh: [[x0, y0, z0, x1, y1, z1]]. */
function boxes(list) {
  const pos = [], idx = [];
  for (const [x0, y0, z0, x1, y1, z1] of list) {
    const b = pos.length / 3;
    for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) pos.push(x, y, z);
    for (const q of [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]) idx.push(b + q[0], b + q[1], b + q[2], b + q[0], b + q[2], b + q[3]);
  }
  return { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) };
}
/** A four-legged animal of boxes: its body 1.6 long from 0.8 to 1.3 m, four legs, a head up in front. */
const quadruped = () => boxes([[-0.25, 0.8, -0.8, 0.25, 1.3, 0.8], ...[-0.18, 0.18].flatMap((x) => [-0.65, 0.65].map((z) => [x - 0.06, 0, z - 0.06, x + 0.06, 0.82, z + 0.06])), [-0.1, 1.2, 0.75, 0.1, 1.75, 1.05]]);
/** A snake lying on the ground: long and low. */
const snake = () => boxes([[-0.02, 0, -0.4, 0.02, 0.04, 0.4]]);
/** A thing: a crate. */
const crate = () => boxes([[-0.5, 0, -0.5, 0.5, 0.6, 0.5]]);

/** The mock's picture with a strip from a to b (the pose's points by name) painted col (RGB), r of the shoulders' span. */
function paint(px, pose, a, b, r, col) {
  const P = S.posePoints(pose, px.w, px.h);
  const A = P[a], B = P[b], rad = r * Math.hypot(P.shoulderL[0] - P.shoulderR[0], P.shoulderL[1] - P.shoulderR[1]);
  const dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy || 1;
  for (let y = 0; y < px.h; y++)
    for (let x = 0; x < px.w; x++) {
      const t = Math.max(0, Math.min(1, ((x - A[0]) * dx + (y - A[1]) * dy) / L2));
      if (Math.hypot(x - A[0] - dx * t, y - A[1] - dy * t) > rad) continue;
      const i = (y * px.w + x) * 4;
      (px.data[i] = col[0]), (px.data[i + 1] = col[1]), (px.data[i + 2] = col[2]), (px.data[i + 3] = 255);
    }
}
const rgb = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));

test('the species table: each a library entry with its rig, its agent a species or a breed the engine has', () => {
  const ids = Object.keys(R.species).filter((k) => k !== '_');
  assert.ok(ids.length >= 20, `${ids.length} species`);
  for (const id of ids) {
    const sp = R.species[id];
    assert.ok(hasEntry(sp.entry), `${id}: ${sp.entry}`);
    if (sp.agent.kind === 'dog') assert.ok(BREEDS[sp.agent.breed], `${id}: breed ${sp.agent.breed}`);
    else assert.ok(SPECIES[sp.agent.species], `${id}: species ${sp.agent.species}`);
    assert.ok([0, 2, 4].includes(sp.legs) && sp.lengthShare > 0 && sp.height > 0, id);
  }
  for (const t of Object.values(R.dress.templates)) assert.ok(hasEntry(t.object), t.object);
});

test('the mesh\'s shape: two legs, four legs, none', () => {
  const person = S.meshShape(Float32Array.from(MOCK.pos), Uint32Array.from(MOCK.idx));
  assert.equal(person.legs, 2, JSON.stringify(person));
  assert.ok(person.legShare > 0.3 && person.legShare < 0.6, `the legs' top ${person.legShare}`);
  assert.equal(person.wings, false);
  const q = quadruped();
  const four = S.meshShape(q.pos, q.idx);
  assert.equal(four.legs, 4, JSON.stringify(four));
  assert.ok(Math.abs(four.legShare - 0.8 / 1.75) < 0.04, `the legs' top ${four.legShare}`);
  assert.ok(Math.abs(four.lengthShare - 1.85 / 1.75) < 0.05, `its length ${four.lengthShare}`);
  const s = snake();
  const none = S.meshShape(s.pos, s.idx);
  assert.equal(none.legs, 0);
  assert.ok(none.lengthShare > 15);
  assert.equal(S.meshShape(new Float32Array(3)), null);
});

test('what it shows: a whole person by the pose; else an animal by the shape; else an object; the user\'s choice over it', () => {
  const { pose } = S.averagePose();
  const q = quadruped();
  const four = S.meshShape(q.pos, q.idx);
  const person = S.classifySubject({ pose, shape: four });
  assert.equal(person.kind, 'person');
  assert.equal(person.found.kind, 'person');
  // (a pose without the knees and ankles seen: not a whole person; the mesh decides)
  const half = { ...pose, lm: pose.lm.map((p, i) => (i >= 25 ? [p[0], p[1], 0.1] : p)) };
  const animal = S.classifySubject({ pose: half, shape: four });
  assert.equal(animal.kind, 'animal');
  assert.equal(R.species[animal.species].legs, 4);
  assert.ok(animal.nearest.length === R.match.top && animal.nearest[0].id === animal.species);
  const s = snake();
  assert.ok(['adder', 'grassSnake'].includes(S.classifySubject({ shape: S.meshShape(s.pos, s.idx) }).species));
  const c = crate();
  assert.equal(S.classifySubject({ shape: S.meshShape(c.pos, c.idx) }).kind, 'object');
  const man = S.meshShape(Float32Array.from(MOCK.pos), Uint32Array.from(MOCK.idx));
  assert.equal(S.classifySubject({ shape: man }).kind, 'object', 'a person\'s mesh without his pose is no animal');
  assert.equal(S.classifySubject({ shape: null }).kind, 'object');
  // the choice
  const ch = S.classifySubject({ pose, shape: four, choice: 'animal:horse' });
  assert.deepEqual([ch.kind, ch.species, ch.found.kind, ch.choice], ['animal', 'horse', 'person', 'animal:horse']);
  assert.equal(S.classifySubject({ pose, shape: four, choice: 'animal' }).kind, 'animal');
  assert.equal(S.classifySubject({ pose, shape: four, choice: 'object' }).kind, 'object');
  assert.throws(() => S.parseSubject('plant'), /subject/);
  assert.throws(() => S.parseSubject('animal:unicorn'), /no species/);
  assert.deepEqual(S.parseSubject('animal:deer'), { kind: 'animal', species: 'deer' });
  // the import's options: person, every species, object; the found one marked
  const opts = S.subjectOptions(animal);
  assert.equal(opts[0].value, 'person');
  assert.equal(opts[opts.length - 1].value, 'object');
  assert.equal(opts.filter((o) => o.found).length, 1);
  assert.equal(opts.find((o) => o.found).value, `animal:${animal.species}`);
  assert.equal(opts.length, 2 + Object.keys(R.species).filter((k) => k !== '_').length);
});

test('a person: the blank person shaped by the picture (the mock: the average man), his skin and hair read', () => {
  const { px, pose } = S.mockPicture();
  const m = S.pictureMeasures(pose, px);
  const a = S.averageMeasures();
  for (const k of ['shoulders', 'hips', 'upperArm', 'thigh', 'shin', 'torso', 'eyeSpacing', 'mouthWidth']) assert.ok(Math.abs(m[k] / a[k] - 1) < 0.03, `${k}: ${m[k]} against ${a[k]}`);
  const s = S.shapePerson(pose, px, { height: 1.75 });
  assert.ok(Math.abs(s.numbers.stature - 1.75) < 0.02, `his stature ${s.numbers.stature}`);
  for (const k of ['shoulders', 'thigh', 'torsoW']) assert.ok(Math.abs(s.body[k] - (k === 'torsoW' ? 1 : 1.75 / 1.8)) < 0.04, `${k} ${s.body[k]}`);
  assert.equal(s.face, null, 'the average face: no slider moved');
  assert.equal(s.looks.skin, 'medium');
  assert.equal(s.looks.hair, 'short');
  assert.equal(s.looks.hairColour, R.mock.colours.hair);
  assert.equal(s.looks.beard, 'clean');
  assert.ok(S.shapeStep(s, 1.75).ok);
  // taller, and wider by the mesh (the guide)
  const t = S.shapePerson(pose, px, { height: 1.95, guide: { depth: 0.5, height: 1.75 } });
  assert.ok(t.numbers.stature > 1.9 && t.body.torsoW > s.body.torsoW, JSON.stringify(t.numbers));
  // a wider-eyed face
  const wide = { ...pose, lm: pose.lm.map((p, i) => ([2, 3].includes(i) ? [p[0] + 0.006, p[1], 1] : [5, 6].includes(i) ? [p[0] - 0.006, p[1], 1] : p)) };
  assert.ok(S.shapePerson(wide, px).face?.eyeSpacing > 0.2);
  // (darker skin read from the face)
  const dark = S.mockPicture();
  paint(dark.px, dark.pose, 'nose', 'mouthMid', 0.3, rgb(R.person.skinTones.dark));
  assert.equal(S.shapePerson(dark.pose, dark.px).looks.skin, 'dark');
});

test('dressed from the picture: each garment\'s kind, colour, cut and length; its library garment', () => {
  const { px, pose } = S.mockPicture();
  const s = S.shapePerson(pose, px);
  const d = S.dressPerson(pose, px, s);
  assert.deepEqual(d.garments.map((g) => [g.t, g.col, g.object]), [
    ['shirt', R.mock.colours.shirt, 'kit/garments/shirt'],
    ['trousers', R.mock.colours.trousers, 'kit/garments/trousers'],
    ['boots', R.mock.colours.boots, 'kit/garments/boots'],
  ]);
  assert.deepEqual([d.sleeves, d.hem, d.legs, d.feet], ['long', 'hip', 'trousers', 'boots']);
  assert.ok(d.garments.every((g) => g.cut === 'fitted' && g.length));
  assert.ok(S.dressStep(d, hasEntry).ok);
  assert.equal(S.dressStep(d, () => false).ok, false, 'a garment the library lacks fails');
  const skin = rgb(R.mock.colours.skin), shirt = rgb(R.mock.colours.shirt), trousers = rgb(R.mock.colours.trousers);
  // bare forearms: a T-shirt; bare shins: breeches
  const t = S.mockPicture();
  for (const side of ['L', 'R']) paint(t.px, t.pose, `elbow${side}`, `wrist${side}`, 0.12, skin), paint(t.px, t.pose, `knee${side}`, `ankle${side}`, 0.16, skin);
  const dt = S.dressPerson(t.pose, t.px, S.shapePerson(t.pose, t.px));
  assert.deepEqual([dt.top, dt.sleeves, dt.legs], ['tshirt', 'short', 'breeches']);
  assert.equal(dt.garments.find((g) => g.t === 'breeches').length, 'knee');
  // the shirt's colour on down between the legs to the ankles: a dress (no legs of its own)
  const dr = S.mockPicture();
  paint(dr.px, dr.pose, 'hipMid', 'ankleMid', 0.5, shirt);
  const dd = S.dressPerson(dr.pose, dr.px, S.shapePerson(dr.pose, dr.px));
  assert.deepEqual([dd.top, dd.hem, dd.legs], ['dress', 'ankle', 'none']);
  // to the knees over the trousers: a coat, the trousers under it
  const co = S.mockPicture();
  paint(co.px, co.pose, 'hipMid', 'kneeMid', 0.5, shirt);
  const dc = S.dressPerson(co.pose, co.px, S.shapePerson(co.pose, co.px));
  assert.deepEqual([dc.top, dc.hem, dc.legs], ['coat', 'knee', 'trousers']);
  assert.equal(dc.garments.find((g) => g.t === 'trousers').col, R.mock.colours.trousers);
  // between the thighs in the legs' colour, bare shins: a skirt
  const sk = S.mockPicture();
  paint(sk.px, sk.pose, 'hipMid', 'kneeMid', 0.5, trousers);
  for (const side of ['L', 'R']) paint(sk.px, sk.pose, `knee${side}`, `ankle${side}`, 0.16, skin);
  assert.equal(S.dressPerson(sk.pose, sk.px, S.shapePerson(sk.pose, sk.px)).legs, 'skirt');
  // bare feet: no boots
  const bf = S.mockPicture();
  for (const side of ['L', 'R']) paint(bf.px, bf.pose, `ankle${side}`, `foot${side}`, 0.2, skin);
  assert.equal(S.dressPerson(bf.pose, bf.px, S.shapePerson(bf.pose, bf.px)).feet, 'bare');
});

test('the person\'s agent: the blank person, his looks and body from the picture, his clothes the garments read', () => {
  const { px, pose } = S.mockPicture();
  const s = S.shapePerson(pose, px, { height: 1.75 });
  const d = S.dressPerson(pose, px, s);
  const over = S.personOver(s, d, { name: 'Mock (picture)', blankLooks: BLANK_PERSON.looks, from: 'mock' });
  const a = blankPerson(over);
  assert.equal(a.kind, 'human');
  assert.deepEqual(a.kit, blankPerson().kit, 'his kit the blank person\'s: nothing');
  assert.equal(a.name, 'Mock (picture)');
  assert.equal(a.looks.skin, 'medium');
  assert.equal(a.looks.hairColour, R.mock.colours.hair);
  assert.equal(a.looks.age, BLANK_PERSON.looks.age, 'the blank\'s looks under the picture\'s');
  assert.ok(a.looks.cloth, 'his clothes kept');
  assert.ok(a.body && Math.abs(a.body.thigh - s.body.thigh) < 1e-6);
  assert.match(a.notes, /kit\/garments\/shirt/);
  // nothing read: the blank's base layer kept
  const bare = blankPerson(S.personOver(s, { garments: [] }, { blankLooks: BLANK_PERSON.looks }));
  assert.deepEqual(bare.looks.cloth, blankPerson().looks.cloth);
});

test('an animal: its species\' agent, the coat nearest the picture\'s colour, its size', () => {
  const brown = { w: 4, h: 4, data: new Uint8Array(64).map((_, i) => (i % 4 === 0 ? 120 : i % 4 === 1 ? 60 : i % 4 === 2 ? 25 : 255)) };
  const h = S.animalOf('horse', brown, { height: 1.6 });
  assert.equal(h.agent.kind, 'animal');
  assert.equal(h.agent.animal.species, 'horse');
  assert.ok(SPECIES.horse.coats.includes(h.coat), h.coat);
  assert.notEqual(h.coat, 'dappleGrey');
  assert.equal(h.size, +(1.6 / R.species.horse.height).toFixed(2));
  assert.equal(h.entry, 'creatures/animals/horse');
  assert.ok(S.animalStep(h, hasEntry).ok);
  const d = S.animalOf('dogShepherd', null);
  assert.deepEqual([d.agent.kind, d.agent.dog.breed, d.size], ['dog', 'shepherd', 1]);
  assert.throws(() => S.animalOf('unicorn', null), /No species/);
});

test('the subject step: its checks', () => {
  const q = quadruped();
  const shape = S.meshShape(q.pos, q.idx);
  const c = S.classifySubject({ shape });
  const st = S.subjectStep(c, { shape, poseFrom: 'none' });
  assert.ok(st.ok, JSON.stringify(st.checks));
  assert.equal(st.numbers.kind, 'animal');
  assert.equal(S.subjectStep(S.classifySubject({}), {}).ok, false, 'no shape read: fails');
});

test('stripCross (WP-SCRIPTRUN1): a strap a few pixels wide over a bare shoulder crosses every line of the strip; bare skin none', () => {
  const w = 120, h = 60, data = new Uint8Array(w * h * 4);
  // (skin everywhere, a 3 px dark strap down the middle)
  for (let p = 0; p < w * h; p++) data.set([200, 150, 120, 255], p * 4);
  const bare = { data: data.slice(), w, h };
  for (let y = 0; y < h; y++) for (let x = 60; x < 63; x++) data.set([34, 29, 27, 255], (y * w + x) * 4);
  const strap = { data, w, h };
  const dark = (c) => Math.hypot(c[0] - 34, c[1] - 29, c[2] - 27) <= 40;
  const a = [10, 30], b = [110, 30];
  assert.equal(S.stripCross(strap, a, b, [0.15, 0.85], 8, dark), 1);
  assert.equal(S.stripCross(bare, a, b, [0.15, 0.85], 8, dark), 0);
  // (the area share stays small: why the classes' share alone reads such a top as strapless)
  assert.ok(S.stripShare(strap, a, b, [0.15, 0.85], 8, (c) => dark(c)) < S.SUBJECT_RULES.dress.gown.strapShare);
});
