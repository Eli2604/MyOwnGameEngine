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

test('the Story’s actions with objects: one of the 📦 Objects library put into the running world (where, turned, tagged), seen by the object condition, then taken out by its tag', async () => {
  const { StoryRunner } = await import('../src/story/runner.js');
  const { ModelStore } = await import('../src/objects/modelStore.js');
  const { saveDesign, startMesh } = await import('../src/objects/library.js');
  const { buildScene } = await import('../src/models/voxelizer.js');
  const { unregisterEntry } = await import('../src/objects/modelLibrary.js');
  const { objectsNamed } = await import('../src/story/objectActions.js');
  const E = await saveDesign(new ModelStore(), startMesh('box', { size: 0.6 }), { name: 'Crate' });
  const { world } = buildScene({ world: { size: [6, 4, 6], h: 0.1 }, objects: [] });
  world.time = 0;
  world.events = [];
  const s = newStory('Loot');
  const st = s.nodes[0];
  const there = addNode(s, { kind: 'moment', label: 'The crate is there' });
  const gone = addNode(s, { kind: 'ending', label: 'Gone again' });
  addEdge(s, st.id, there.id, { action: { spawnObject: 'Crate', at: [3, 0, 2], rot: 90, tag: 'loot' } });
  addEdge(s, there.id, gone.id, { when: { object: 'Crate', state: 'present' }, action: { removeObject: 'loot' } });
  const R = new StoryRunner({ getSim: () => ({ world }), place: () => null, say: () => {} });
  R.start(s);
  assert.equal(R.run.at, there.id);
  const k = world.objectTree.length - 1;
  assert.equal(world.objectTree[k].rec.params.id, E.id, 'built as an imported object of its library id');
  assert.equal(world.objectTree[k].tag, 'loot');
  assert.equal(world.objectTree[k].rec.rotation, 90);
  let n = 0;
  for (let q = 0; q < world.solidCount; q++) if (world.owner[world.solids[q]] === k) n++;
  assert.ok(n > 50, `its voxels in the world (${n})`);
  assert.ok(Math.abs(world.origins[k][0] - 3) < 0.1 && Math.abs(world.origins[k][2] - 2) < 0.1, 'where it was said');
  assert.ok(world.props.some((p) => p.owner === k && p.type === 'statueMesh' && p.imported === E.id), 'its mesh drawn over them (a prop that came later)');
  assert.ok(world.events.some((e) => e.type === 'objectSpawned' && e.object === 'Crate' && e.tag === 'loot'));
  assert.deepEqual(objectsNamed(world, 'Crate'), [k], 'by its name');
  assert.deepEqual(objectsNamed(world, E.id), [k], 'by its id');
  // (the condition is measured at most every 0.4 s)
  await new Promise((r) => setTimeout(r, 450));
  R.frame(1);
  assert.equal(R.run.at, gone.id, 'the object condition saw it there');
  n = 0;
  for (let q = 0; q < world.solidCount; q++) if (world.owner[world.solids[q]] === k) n++;
  assert.equal(n, 0, 'taken out by its tag: its voxels gone');
  assert.ok(world.props.filter((p) => p.owner === k).every((p) => p.gone), 'its mesh with them');
  assert.ok(world.events.some((e) => e.type === 'objectRemoved' && e.count === 1));
  assert.deepEqual(objectsNamed(world, 'loot'), [], 'none of that tag left');
  unregisterEntry(E.id);
});
