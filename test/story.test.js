import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newStory, addNode, addEdge, newRun, feed, holds, replay, storylines, removeNode } from '../src/story/story.js';

// the catacombs: kill the guards or slip past; free the phoenix or not
function catacombs() {
  const s = newStory('The catacombs');
  const start = s.nodes[0];
  const vault = addNode(s, { kind: 'scene', label: 'The catacombs', scene: 'fantasy', place: 'catacombs' });
  const fought = addNode(s, { kind: 'moment', label: 'Fought through' });
  const sneaked = addNode(s, { kind: 'moment', label: 'Slipped past' });
  const free = addNode(s, { kind: 'ending', label: 'The phoenix flies free' });
  const dark = addNode(s, { kind: 'ending', label: 'Back into the dark' });
  addEdge(s, start.id, vault.id, { label: 'Go down', when: {}, action: { load: 'fantasy', place: 'catacombs' } });
  const kill = addEdge(s, vault.id, fought.id, { label: 'Kill two guards', when: { event: 'enemyDown', count: 2 }, set: { add: { kills: 2 }, flags: { loud: true } } });
  addEdge(s, vault.id, sneaked.id, { label: 'Reach the crypt unseen', when: { all: [{ reach: 'crypt' }, { not: { event: 'shout' } }] } });
  addEdge(s, fought.id, free.id, { label: 'Free the phoenix', when: { event: 'phoenixFree' } });
  addEdge(s, sneaked.id, free.id, { label: 'Free the phoenix', when: { event: 'phoenixFree' } });
  addEdge(s, fought.id, dark.id, { label: 'Leave it', when: { time: 120 } });
  return { s, ids: { start, vault, fought, sneaked, free, dark }, kill };
}

test('a playthrough follows the world events through the graph: counts, conditions, sets', () => {
  const { s, ids } = catacombs();
  const run = newRun(s);
  let taken = feed(s, run, [], 0.1);
  assert.equal(run.at, ids.vault.id, 'on at once into the first scene');
  assert.equal(taken[0].action.load, 'fantasy', "the game's action: load that scene");
  feed(s, run, [{ type: 'enemyDown', name: 'enemy' }], 1);
  assert.equal(run.at, ids.vault.id, 'one is not two');
  taken = feed(s, run, [{ type: 'enemyDown', name: 'enemy' }], 1);
  assert.equal(run.at, ids.fought.id);
  assert.equal(run.counters.kills, 2);
  assert.equal(run.flags.loud, true);
  feed(s, run, [{ type: 'phoenixFree' }], 1);
  assert.equal(run.at, ids.free.id);
  assert.equal(run.done, true, 'an ending');
  assert.deepEqual(run.path.map((p) => p.to), [ids.vault.id, ids.fought.id, ids.free.id]);
});

test('the other branch: reached unseen; time; conditions all / any / not', () => {
  const { s, ids } = catacombs();
  const run = newRun(s);
  feed(s, run, [], 0.1);
  feed(s, run, [], 1, { place: 'crypt' });
  assert.equal(run.at, ids.sneaked.id, 'reached the crypt with no shout');
  // a shout first: not unseen
  const r2 = newRun(s);
  feed(s, r2, [], 0.1);
  feed(s, r2, [{ type: 'shout' }], 1);
  feed(s, r2, [], 1, { place: 'crypt' });
  assert.equal(r2.at, ids.vault.id, 'seen: that way is shut');
  // waited too long after the fight: the dark ending
  const r3 = newRun(s);
  feed(s, r3, [], 0.1);
  feed(s, r3, [{ type: 'enemyDown' }, { type: 'enemyDown' }], 1);
  for (let k = 0; k < 130; k++) feed(s, r3, [], 1);
  assert.equal(r3.at, ids.dark.id);
  assert.equal(holds({ any: [{ flag: 'x' }, { counter: 'kills', atLeast: 2 }] }, r3), true);
});

test('a playthrough kept and replayed ends where it did; the storylines from start to every ending', () => {
  const { s, ids } = catacombs();
  const run = newRun(s);
  feed(s, run, [], 0.1);
  feed(s, run, [{ type: 'enemyDown' }, { type: 'enemyDown' }], 2);
  feed(s, run, [{ type: 'phoenixFree' }], 3);
  const again = replay(s, JSON.parse(JSON.stringify(run.path)));
  assert.equal(again.at, run.at);
  assert.deepEqual(again.flags, run.flags);
  const lines = storylines(s);
  assert.equal(lines.length, 3, 'fought → free, fought → dark, sneaked → free');
  assert.ok(lines.every((l) => l[0] === ids.start.id));
  removeNode(s, ids.sneaked.id);
  assert.equal(storylines(s).length, 2, 'a node taken out with its edges');
});

test('a story run in Play: the world’s new events through it, its actions done, the playthrough kept at an ending', async () => {
  const { StoryRunner } = await import('../src/story/runner.js');
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const { s, ids } = catacombs();
  const world = { events: [{ type: 'enemyDown' }], time: 0 };
  const loads = [], said = [];
  const R = new StoryRunner({ getSim: () => ({ world }), place: () => null, load: (k, p) => loads.push([k, p]), say: (t) => said.push(t) });
  R.start(s);
  assert.equal(R.run.at, ids.vault.id);
  assert.deepEqual(loads[0], ['fantasy', 'catacombs'], 'its first scene loaded');
  R.frame(1);
  assert.equal(R.run.at, ids.vault.id, 'the event before it started is not news');
  world.events.push({ type: 'enemyDown' }, { type: 'enemyDown' });
  R.frame(1);
  assert.equal(R.run.at, ids.fought.id);
  world.events.push({ type: 'phoenixFree' });
  R.frame(1);
  assert.equal(R.run.done, true);
  const kept = JSON.parse(store.get('fireSim.storyRuns'))[s.id];
  assert.equal(kept.length, 1);
  assert.equal(kept[0].at, ids.free.id);
  delete globalThis.localStorage;
});
