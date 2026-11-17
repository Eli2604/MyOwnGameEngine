import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SEGMENTS, SEGMENT, hitAt, pathThrough, posed, stanceOf, toLocal, toWorld } from '../src/sim/anatomy.js';
import { anatomyRecord } from '../src/sim/wounds.js';

const man = (o = {}) => ({ p: [0, 0, 0], yaw: 0, ...o });

test('anatomy: every segment has its bone; vessels and organs where they belong; left is +x', () => {
  for (const s of SEGMENTS) {
    assert.ok(s.r > 0 && s.bone?.r > 0, s.id);
    for (const v of s.vessels ?? []) assert.ok(v.rate > 0 && v.t[0] < v.t[1], `${s.id}: ${v.name}`);
  }
  assert.ok(SEGMENT.thighL.a[0] > 0 && SEGMENT.thighR.a[0] < 0);
  assert.ok(SEGMENT.chest.organs.some((o) => o.name === 'heart'));
  // his frame and back
  const e = man({ p: [3, 0, 2], yaw: 1.1 });
  const q = toLocal(e, toWorld(e, [0.2, 1, 0.3]));
  assert.ok(q.every((v, i) => Math.abs(v - [0.2, 1, 0.3][i]) < 1e-9));
});

test('hits: head, chest, his left arm; lying, a low round finds him; crouched, a round over him misses', () => {
  const e = man();
  assert.equal(hitAt(e, [0, 1.66, 0.05]).seg.id, 'head');
  assert.equal(hitAt(e, [0, 1.25, 0.12]).seg.zone, 'torso');
  assert.equal(hitAt(e, [0.25, 1.1, 0.02]).seg.zone, 'armL');
  assert.equal(hitAt(e, [0, 1.7, 0.6]), null);
  const prone = man({ crawling: true });
  assert.equal(stanceOf(prone), 'lie');
  assert.ok(hitAt(prone, [0, 0.15, 0.6]), 'lying: his body along the ground, his head the way he faces');
  assert.equal(hitAt(prone, [0, 1.2, 0]), null, 'nothing of him at chest height');
  const crouched = man({ anim: 'crouchAim' });
  assert.equal(stanceOf(crouched), 'crouch');
  assert.equal(hitAt(crouched, [0, 1.62, 0.05]), null, 'over his head');
  assert.ok(posed(crouched).find((P) => P.seg.id === 'head').a[1] < 1.3);
});

test('a round through the inner thigh cuts the femoral artery; through the outer thigh it does not; through the chest the heart', () => {
  const e = man();
  // from his front, at mid thigh: on the inner side (towards his middle) and on the outer
  // (his thigh's front surface is ~7 cm in front of its axis)
  const inner = hitAt(e, [0.08, 0.75, 0.07]);
  const pIn = pathThrough(e, inner, [0.08, 0.75, 0.07], [0, 0, -1], 0.45);
  assert.ok(pIn.vessels.includes('femoral artery'), JSON.stringify(pIn));
  assert.ok(pIn.bleed >= 2.5);
  const pOut = pathThrough(e, hitAt(e, [0.15, 0.75, 0.04]), [0.15, 0.75, 0.04], [0, 0, -1], 0.45);
  assert.ok(!pOut.vessels.includes('femoral artery'), JSON.stringify(pOut));
  const chest = pathThrough(e, hitAt(e, [0.02, 1.28, 0.16]), [0.02, 1.28, 0.16], [0, 0, -1], 0.45);
  assert.ok(chest.organs.includes('heart'), JSON.stringify(chest));
  // a fist goes in nowhere: a bruise, no vessels
  const rec = anatomyRecord(e, 'head', 'fist', [0, 1.66, 0.1], [0, 0, -1]);
  assert.equal(rec.type, 'blunt');
  assert.equal(rec.vessels.length, 0);
  // a stab: its type, where it went in (his own frame)
  const stab = anatomyRecord(man({ p: [5, 0, 5], yaw: 0.5 }), 'torso', 'knife', toWorld(man({ p: [5, 0, 5], yaw: 0.5 }), [0.05, 1.05, 0.12]), [0, 0, -1]);
  assert.equal(stab.type, 'stab');
  assert.ok(Math.abs(stab.at[1] - 1.05) < 1e-9 && Math.abs(stab.at[2] - 0.12) < 1e-9);
});
