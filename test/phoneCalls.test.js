// FEAT-458 WP-PHONECALL: a phone call and a text. The phone clips keep their object (clipObjects.json: type phone, its
// held track), their places (phoneCalls.json), the poses (operator/rig.js), the hands' poses (human.rig.json), the city's
// residents' calls and the actors' act, the library's phone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { clipObjectOf, clipObjectState, clipLength, clipObjectTracks } from '../src/sim/clipObjects.js';
import { PHONE_RULES, PHONE_CLIPS, PHONE_LOOPS, phonePlace, phonePlaceAt, phoneSteps, stepsLength, phoneAnimAt, phoneHandPose, murmurLine, residentPhone, actorPhone, hash01 } from '../src/sim/phoneCalls.js';
// (the actor's acts: its model file's act options, public/library/models/actor.json, WP-MODELFILES4)
import { MODELS } from '../src/models/index.js';
const ACTOR_ACTS = MODELS.actor.params.act.options;
import { clipObjectEdits } from '../src/rig/clipObjectEdits.js';

const len = (v) => Math.hypot(...v);

test('each phone clip keeps the phone: its type, its library object, its held track', () => {
  assert.deepEqual(PHONE_CLIPS.sort(), ['phoneCall', 'phoneFromEar', 'phoneStow', 'phoneTake', 'phoneText', 'phoneToEar']);
  for (const n of PHONE_CLIPS) {
    const C = clipObjectOf(n);
    assert.equal(C?.object?.type, 'phone', n);
    assert.equal(C.object.id, PHONE_RULES.object, n);
    assert.ok(clipLength(n) > 0, n);
    assert.ok(typeof C.label === 'string' && C.label.length > 5, n);
  }
  // (out of the pocket into the hand; back into it; in the hand all through the rest)
  assert.equal(clipObjectState('phoneTake', 0).held, 0);
  assert.equal(clipObjectState('phoneTake', clipLength('phoneTake')).held, 1);
  assert.equal(clipObjectState('phoneStow', 0).held, 1);
  assert.equal(clipObjectState('phoneStow', clipLength('phoneStow')).held, 0);
  for (const n of ['phoneToEar', 'phoneCall', 'phoneFromEar', 'phoneText']) for (const t of [0, clipLength(n) / 2, clipLength(n)]) assert.equal(clipObjectState(n, t).held, 1, n);
  // (the door clips hold nothing: held 0)
  assert.equal(clipObjectState('doorPush', 0.5).held, 0);
  // (the clip editor keys the held track)
  assert.ok(clipObjectTracks('phoneTake').held.length >= 2);
  const storage = { m: {}, getItem(k) { return this.m[k] ?? null; }, setItem(k, v) { this.m[k] = v; } };
  assert.deepEqual(clipObjectEdits('phoneTake', { storage }).tracks().map((t) => t.id), ['held']);
});

test('the places: the hand at the ear for the call, before him for the text; the phone\'s way unit and square', () => {
  for (const id of Object.keys(PHONE_RULES.places)) {
    const P = phonePlace(id);
    assert.ok(Math.abs(len(P.dir) - 1) < 1e-9 && Math.abs(len(P.edge) - 1) < 1e-9, id);
    const dot = P.dir[0] * P.edge[0] + P.dir[1] * P.edge[1] + P.dir[2] * P.edge[2];
    assert.ok(Math.abs(dot) < 0.2, `${id}: its long axis and width near square (${dot})`);
  }
  const ear = phonePlaceAt('phoneCall', 1);
  assert.equal(ear.kW, 1);
  assert.ok(ear.at[0] < 0 && ear.at[1] > 1.5, 'at his right ear');
  assert.ok(ear.head[2] > 0, 'the head tilted to the phone');
  const text = phonePlaceAt('phoneText', 1);
  assert.ok(text.head[0] > 0.3, 'the head down');
  assert.equal(text.leftW, 1, 'both hands on it');
  // (the take starts with the hand at his side, no phone in it; the stow ends so)
  assert.equal(phonePlaceAt('phoneTake', 0).kW, 0);
  assert.equal(phonePlaceAt('phoneStow', clipLength('phoneStow')).kW, 0);
  // (eased between: no jump at the pocket)
  const a = phonePlaceAt('phoneTake', 0.44), b = phonePlaceAt('phoneTake', 0.46);
  assert.ok(Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1], a.at[2] - b.at[2]) < 0.02);
});

test('a call\'s and a text\'s steps, in turn', () => {
  const C = phoneSteps('call', 20);
  assert.deepEqual(C.map((s) => s.anim), ['phoneTake', 'phoneToEar', 'phoneCall', 'phoneFromEar', 'phoneStow']);
  assert.equal(C[2].dur, 20);
  assert.equal(C[0].dur, clipLength('phoneTake'));
  const T = phoneSteps('text', 10);
  assert.deepEqual(T.map((s) => s.anim), ['phoneTake', 'phoneText', 'phoneStow']);
  assert.equal(phoneAnimAt(C, 0).anim, 'phoneTake');
  assert.equal(phoneAnimAt(C, clipLength('phoneTake') + clipLength('phoneToEar') + 5).anim, 'phoneCall');
  assert.equal(phoneAnimAt(C, stepsLength(C) + 0.1).done, true);
  assert.equal(actorPhone('text')[1].dur, PHONE_RULES.actor.textFor[0]);
  assert.ok(ACTOR_ACTS.includes('phone') && ACTOR_ACTS.includes('phoneText'));
  assert.ok(PHONE_LOOPS.phoneCall && PHONE_LOOPS.phoneText && !PHONE_LOOPS.phoneTake);
});

test('the hands\' poses on the phone: the call\'s grip, the thumbs in turn writing; the lips\' murmur', () => {
  assert.deepEqual(phoneHandPose('phoneCall', 0), { R: PHONE_RULES.handPose.hold });
  const H = PHONE_RULES.handPose;
  const a = phoneHandPose('phoneText', 0), b = phoneHandPose('phoneText', H.tapEvery * 1.01);
  assert.notEqual(a.R, b.R);
  assert.ok([a.R, a.L].includes(H.tap) && [a.R, a.L].includes(H.thumb));
  assert.equal(phoneHandPose('walk', 0), null);
  assert.ok(murmurLine(0).length > 3);
  // (the rig file has the thumbs' poses)
  const rig = JSON.parse(readFileSync(new URL('../public/examples/rigs/human.rig.json', import.meta.url), 'utf8')).rigs.human;
  assert.ok(rig.poses[H.thumb]?.curl?.thumb, 'phoneThumb in the rig file');
  assert.ok(rig.poses[H.tap]?.curl?.thumb, 'phoneTap in the rig file');
});

test('a city resident standing about takes a call now and then, only if he stays for it, and drops it when he moves on', () => {
  const C = PHONE_RULES.city;
  let started = 0;
  const people = Array.from({ length: 60 }, (_, i) => ({ resident: i }));
  for (let now = 0; now < 3600; now += 1) {
    for (const e of people) {
      const was = e.phone;
      residentPhone(e, now, { standing: true, left: Infinity, id: e.resident, age: 'adult' });
      if (!was && e.phone) started++;
    }
  }
  // (60 people an hour: some 60 × 3600 / every calls, by the hash; at least some, not every tick)
  const expect = (60 * 3600) / C.every;
  assert.ok(started > expect * 0.3 && started < expect * 3, `${started} calls (about ${expect})`);
  // (the same again: the hash, no stream)
  const e1 = { resident: 7 }, e2 = { resident: 7 };
  for (let now = 0; now < 2000; now += 2) {
    const a = residentPhone(e1, now, { standing: true, left: Infinity, id: 7 });
    const b = residentPhone(e2, now, { standing: true, left: Infinity, id: 7 });
    assert.equal(a, b);
  }
  // (not when he leaves before it would end)
  const e3 = { resident: 3 };
  for (let now = 0; now < 5000; now += 1) residentPhone(e3, now, { standing: true, left: 5, id: 3 });
  assert.equal(e3.phone ?? null, null);
  // (on a call, moved on: the phone gone at once)
  const e4 = { resident: 4 };
  let now = 0;
  while (!e4.phone && now < 1e6) residentPhone(e4, (now += C.tick), { standing: true, left: Infinity, id: 4 });
  assert.ok(e4.phone, 'a call came');
  assert.equal(residentPhone(e4, now + 1, { standing: true, left: Infinity, id: 4 }), 'phoneTake');
  assert.equal(residentPhone(e4, now + 2, { standing: false, left: Infinity, id: 4 }), null);
  assert.equal(e4.phone, null);
  assert.ok(hash01(1, 2) >= 0 && hash01(1, 2) < 1);
});

test('the phone clips\' poses: the hand reaches the ear and the text; the clips are listed, the take and the stow once', async () => {
  const R = await import('../src/operator/rig.js');
  for (const n of PHONE_CLIPS) assert.ok(R.LABELS[n], `${n} labelled (the Rig's list, the assistant's listClips)`);
  assert.ok(R.ONCE.phoneTake && R.ONCE.phoneStow && R.ONCE.phoneToEar && R.ONCE.phoneFromEar);
  assert.ok(!R.ONCE.phoneCall && !R.ONCE.phoneText, 'the call and the text loop');
  for (const [n, t] of [['phoneCall', 1], ['phoneText', 1], ['phoneTake', 0.5], ['phoneTake', 1.3]]) {
    const p = R.phoneClipPose(n, t);
    const S = R.solve(p);
    assert.ok(S.reach.R < 0.03, `${n} at ${t}: the right hand gets there (${S.reach.R})`);
  }
  const call = R.phoneClipPose('phoneCall', 0.5);
  assert.equal(call.kW, 1, 'the hand turned to the phone');
  assert.ok(call.lW === 1 && call.lTW[2] > 0.15, 'the free hand before him');
  // (looped: its end is its start)
  const a = R.phoneClipPose('phoneCall', 0), b = R.phoneClipPose('phoneCall', clipLength('phoneCall') - 1e-6);
  assert.ok(Math.hypot(a.lTW[0] - b.lTW[0], a.lTW[1] - b.lTW[1], a.lTW[2] - b.lTW[2]) < 1e-3);
});

test('the library\'s phone: its entry, its levels', () => {
  const dir = new URL('../public/library/objects/kit/tools/cellphone/', import.meta.url);
  const E = JSON.parse(readFileSync(new URL('entry.json', dir), 'utf8'));
  assert.equal(E.id, PHONE_RULES.object);
  for (const f of ['object.glb', 'lod1.glb', 'lod2.glb']) assert.ok(existsSync(new URL(f, dir)), f);
  assert.ok(E.lod?.levels?.length >= 2);
  const idx = JSON.parse(readFileSync(new URL('../public/library/objects/index.json', import.meta.url), 'utf8'));
  assert.ok(idx.items.some((x) => x.id === E.id), 'in the index');
});
