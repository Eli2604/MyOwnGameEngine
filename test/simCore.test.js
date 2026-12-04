// The simulation core (PLAN3 DZ): one event queue read through cursors, the simulation's own random
// stream, ids per world, "0 means auto" params.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventList, cursor, emit, trimEvents, recent, MAX, KEEP } from '../src/sim/events.js';
import { World } from '../src/sim/world.js';

test('events: a cursor never misses or repeats an event across trims, a clear, a splice and a world swap', () => {
  const w = new World({ size: [0.4, 0.4, 0.4], h: 0.1 });
  assert.ok(w.events instanceof EventList);
  const owner = {};
  const got = [];
  let n = 0;
  const push = (k) => {
    for (let i = 0; i < k; i++) w.events.push({ type: 'e', n: n++ });
  };
  const read = () => {
    for (const e of cursor(owner, 'test').read(w)) got.push(e.n);
  };
  push(5);
  read();
  push(3);
  trimEvents(w, 1); // (a stage's trim: the cursor read none of the 3 trimmed yet... 2 of them are lost)
  read();
  assert.deepEqual(got, [0, 1, 2, 3, 4, 7], 'a trim past unread events: the kept ones, none twice');
  assert.equal(cursor(owner, 'test').missed, 2);
  push(4);
  read();
  w.events.splice(0, w.events.length - 2); // (the dragon stage's old splice)
  push(2);
  read();
  w.events.length = 0; // (a stage emptying it)
  push(1);
  read();
  assert.deepEqual(got, [0, 1, 2, 3, 4, 7, 8, 9, 10, 11, 12, 13, 14], 'in order, each once');
  // the list bounds itself: past MAX down to KEEP, a cursor that reads each step loses nothing
  const before = got.length;
  for (let i = 0; i < MAX * 2; i++) {
    push(1);
    if (i % 7 === 0) read();
  }
  read();
  assert.ok(w.events.length <= MAX && w.events.length >= KEEP - 1, `bounded (${w.events.length})`);
  assert.equal(got.length - before, MAX * 2, 'every event read once');
  for (let i = 1; i < got.length; i++) assert.equal(got[i] > got[i - 1], true);
  // a new world: the cursor starts on its list (from its start; 'now': only new events)
  const w2 = new World({ size: [0.4, 0.4, 0.4], h: 0.1 });
  emit(w2, { type: 'built', n: -1 });
  assert.deepEqual(cursor(owner, 'test').read(w2).map((e) => e.n), [-1]);
  const late = cursor(owner, 'late', { from: 'now' });
  assert.equal(late.read(w2).length, 0);
  emit(w2, { type: 'x', n: -2 });
  assert.deepEqual(late.read(w2).map((e) => e.n), [-2]);
  assert.deepEqual(late.read(w2), []);
  // a plain array (a test's or a stage's world) upgraded on first read; `w.events = []` starts again
  const pw = { events: [{ type: 'a' }] };
  assert.equal(cursor(pw, 'p').read().length, 1);
  assert.ok(pw.events instanceof EventList);
  pw.events = [];
  pw.events.push({ type: 'b' });
  assert.deepEqual(cursor(pw, 'p').read().map((e) => e.type), ['b']);
  // the HUD's helper: the last few that pass, oldest first
  assert.deepEqual(recent(w2, 2).map((e) => e.n), [-1, -2]);
  // an event pushed while the consumer is reading comes next read, not lost
  const c3 = cursor({}, 'live');
  c3.read(w2);
  emit(w2, { n: 1 });
  for (const e of c3.read(w2)) if (e.n === 1) emit(w2, { n: 2 });
  assert.deepEqual(c3.read(w2).map((e) => e.n), [2]);
});
