import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newStory, addNode, addEdge, newRun, feed, replay, storylines, waiting, watched, movieOf, normalizeNodes, loadStories, saveStories, NODE_KINDS, MOVIES } from '../src/story/story.js';

// A story's movie node (story/story.js 'movie', story/runner.js playMovie): the story waits there while its
// movie plays (the intro, or a sequence of the place's 🎬 Movie), then goes on along its edges when it ends
// or is skipped; and the Fantasy world's example story that starts with the intro (story/examples.js wreckStory).

function memory() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}
globalThis.localStorage ??= memory();

function withMovie(o = {}) {
  const s = newStory('A movie');
  const start = s.nodes[0];
  const movie = addNode(s, { kind: 'movie', label: 'The intro', film: 'intro', ...o });
  const beach = addNode(s, { kind: 'scene', label: 'The beach', scene: 'intro', place: 'wreck', text: 'The beach' });
  const end = addNode(s, { kind: 'ending', label: 'Night' });
  addEdge(s, start.id, movie.id, { label: 'Begin' });
  addEdge(s, movie.id, beach.id, { label: 'Ashore' });
  addEdge(s, beach.id, end.id, { label: 'Night falls', when: { time: 5 } });
  return { s, start, movie, beach, end };
}

test('a movie node: its kind, its fields made sound (one film or one sequence, skip only when false)', () => {
  assert.equal(NODE_KINDS.movie, 'Movie');
  assert.ok('intro' in MOVIES);
  const s = newStory();
  const a = addNode(s, { kind: 'movie' });
  assert.equal(a.film, 'intro', 'none given: the intro');
  assert.equal(a.skip, undefined, 'skippable by default: not written');
  const b = addNode(s, { kind: 'movie', sequence: 'Opening', skip: false });
  assert.deepEqual([b.film, b.sequence, b.skip], [undefined, 'Opening', false]);
  assert.deepEqual(movieOf(b), { film: null, sequence: 'Opening', skip: false });
  assert.deepEqual(movieOf({ kind: 'movie', film: 'officeMovie' }), { film: 'officeMovie', sequence: null, skip: true });
  // read back from a file or the store: junk out, both given: the film
  const S = { nodes: [{ kind: 'movie', film: 'intro', sequence: 'x', skip: 'no' }, { kind: 'movie', film: 3 }, { kind: 'scene', film: 'kept as it was' }] };
  normalizeNodes(S);
  assert.deepEqual(S.nodes[0], { kind: 'movie', film: 'intro' });
  assert.deepEqual(S.nodes[1], { kind: 'movie', film: 'intro' });
  assert.equal(S.nodes[2].film, 'kept as it was', 'other kinds untouched');
  // saved and loaded in the browser's store
  const st = memory();
  const { s: M } = withMovie({ skip: false });
  saveStories([M], st);
  const L = loadStories(st)[0];
  const m = L.nodes.find((n) => n.kind === 'movie');
  assert.deepEqual([m.film, m.skip], ['intro', false]);
});

test('the story waits at a movie node till it is watched (ended or skipped), then goes on; a replay goes through it', () => {
  const { s, movie, beach, end } = withMovie();
  const run = newRun(s);
  feed(s, run, [], 0.1);
  assert.equal(run.at, movie.id, 'on to the movie at once');
  assert.ok(waiting(s, run));
  for (let i = 0; i < 20; i++) feed(s, run, [{ type: 'enemyDown' }], 1);
  assert.equal(run.at, movie.id, 'its “at once” edge waits for the movie');
  assert.ok(watched(s, run, 'skipped'));
  assert.equal(run.since, 0, 'the time in the node from its end');
  assert.ok(!waiting(s, run));
  feed(s, run, [], 0.1);
  assert.equal(run.at, beach.id, 'on along its edge');
  assert.equal(watched(s, run), false, 'not at a movie: nothing');
  feed(s, run, [], 5);
  assert.ok(run.done && run.at === end.id);
  assert.deepEqual(run.path.filter((p) => p.movie), [{ movie: movie.id, how: 'skipped', t: run.path.find((p) => p.movie).t }]);
  const again = replay(s, run.path);
  assert.equal(again.at, end.id, 'replayed to the same ending');
  assert.equal(again.watched[movie.id], 'skipped');
  assert.deepEqual(storylines(s).length, 1);
});

test('a movie come to again plays again', () => {
  const s = newStory();
  const movie = addNode(s, { kind: 'movie', film: 'intro' });
  const hub = addNode(s, { kind: 'moment' });
  addEdge(s, s.nodes[0].id, movie.id);
  addEdge(s, movie.id, hub.id);
  addEdge(s, hub.id, movie.id, { when: { flag: 'again' } });
  const run = newRun(s);
  feed(s, run, [], 0.1);
  watched(s, run);
  feed(s, run, [], 0.1);
  assert.equal(run.at, hub.id);
  run.flags.again = true;
  feed(s, run, [], 0.1);
  assert.equal(run.at, movie.id, 'back at the movie: it waits again');
  feed(s, run, [], 0.1);
  assert.equal(run.at, movie.id);
});

test('the runner plays the movie through its hook once it can, and goes on when it is done; none to play: it goes on', async () => {
  const { StoryRunner } = await import('../src/story/runner.js');
  const world = { events: [], time: 0, enemies: [] };
  const played = [], said = [], loaded = [];
  let can = false, done = null;
  const R = new StoryRunner({
    getSim: () => ({ world }),
    place: () => 'wreck',
    say: (t) => said.push(t),
    load: (k, p) => loaded.push([k, p]),
    canPlay: () => can,
    movie: (m, d) => (played.push(m), (done = d), true),
  });
  const { s, movie, beach } = withMovie({ skip: false });
  R.start(s);
  assert.equal(R.run.at, movie.id);
  assert.equal(played.length, 0, 'not while it cannot (the editor not in Play, a scene loading)');
  can = true;
  R.frame(0.016);
  assert.deepEqual(played, [{ film: 'intro', sequence: null, skip: false }]);
  R.frame(0.016);
  assert.equal(played.length, 1, 'played once');
  for (let i = 0; i < 10; i++) R.frame(1);
  assert.equal(R.run.at, movie.id, 'held while it plays');
  assert.equal(done('ended'), true);
  assert.equal(done('ended'), false, 'once');
  R.frame(0.016);
  assert.equal(R.run.at, beach.id, 'on to the beach');
  assert.deepEqual(loaded.at(-1), ['intro', 'wreck'], 'the scene node: the intro’s scene, Wreck Point');
  assert.ok(said.includes('The beach'));
  // a hook that cannot play it (or none): counted as watched ('missing'), the story goes on
  const R2 = new StoryRunner({ getSim: () => ({ world }), movie: () => false });
  R2.start(withMovie().s);
  R2.frame(0.016);
  assert.equal(R2.run.path.find((p) => p.movie)?.how, 'missing');
  assert.equal(R2.run.at, R2.story.nodes.find((n) => n.kind === 'scene').id);
  const R3 = new StoryRunner({ getSim: () => ({ world }) });
  R3.start(withMovie().s);
  R3.frame(0.016);
  assert.equal(R3.story.nodes.find((n) => n.id === R3.run.at).kind, 'scene');
});

test('the Fantasy world’s example story begins with the intro movie, then the beach of Wreck Point', async () => {
  const { exampleStories, wreckStory } = await import('../src/story/examples.js');
  const ex = exampleStories().find((q) => q.name === 'Castaway on Wreck Point');
  assert.ok(ex, 'among the examples');
  assert.equal(ex.id, 'example-wreck');
  const S = wreckStory();
  const first = S.edges.find((e) => e.from === S.nodes[0].id);
  const movie = S.nodes.find((n) => n.id === first.to);
  assert.deepEqual([movie.kind, movie.film], ['movie', 'intro']);
  const next = S.nodes.find((n) => n.id === S.edges.find((e) => e.from === movie.id).to);
  assert.deepEqual([next.kind, next.scene, next.place], ['scene', 'intro', 'wreck']);
  const { SCENARIOS } = await import('../src/scenarios.js');
  assert.ok(SCENARIOS.intro?.intro && SCENARIOS.intro.zones?.wreck, 'the intro’s scene, with Wreck Point');
  // played: the movie, then the beach, the beats after it, an ending
  const run = newRun(S);
  feed(S, run, [], 0.1);
  assert.equal(run.at, movie.id);
  watched(S, run, 'ended');
  for (let t = 0; t < 120 && !run.done; t += 1) feed(S, run, [], 1);
  assert.ok(run.done);
  assert.equal(S.nodes.find((n) => n.id === run.at).label, 'Castaway');
  assert.equal(run.flags.salvaged, true);
  // or the sea takes you
  const r2 = newRun(S);
  feed(S, r2, [], 0.1);
  watched(S, r2);
  feed(S, r2, [], 0.1); // (on to the beach)
  feed(S, r2, [], 9); // (on your feet: alone on the sand)
  feed(S, r2, [{ type: 'swept' }], 0.1);
  assert.equal(S.nodes.find((n) => n.id === r2.at).label, 'Taken by the sea');
  // as a file (editor/libraryFiles.js): its movie node kept
  const { normalizeStory } = await import('../src/editor/libraryFiles.js');
  const N = normalizeStory(ex);
  assert.deepEqual(N.nodes.find((n) => n.kind === 'movie').film, 'intro');
});
