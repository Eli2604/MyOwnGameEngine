// Films scripted in the editor (PLAN3 DO): the script track as data in the scene file, its one player
// (cinema/filmScript.js, cinema/scriptPlayer.js), and the coded films (the office raid, the intro) made
// data: their scene files' `film` played the same as the code played them (test/fixtures/filmScriptRef.json:
// their runs from before the conversion).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeScript, newBeat, newCue, newAction, hydrateFilm, holdsCond, runActions, missingHooks, beatTimes, cueList, moveCue, reorder, markEvent, ACTIONS, actionText, condText } from '../src/cinema/filmScript.js';
import { ScriptPlayer } from '../src/cinema/scriptPlayer.js';
import { lookOf, lookName, LOOK_NAMES } from '../src/cinema/filmLook.js';
import { toSceneFile, sceneFileText, readSceneFile, sceneOfFile, hasMovie } from '../src/editor/sceneFile.js';
import { migrateMovie, newSequence, addClip } from '../src/cinema/timeline.js';
import { reorderClips } from '../src/editor/filmPane.js';

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));

/** A place's movie with a sequence whose script has a beat of cues: at times, on an event, on a mark. */
function sampleScene() {
  const seq = newSequence('Main');
  addClip(seq, 'Cam A', 0, 6);
  seq.look = { grade: 'Black & white' };
  seq.clips[0].look = { grade: 'Vintage film', grain: 0.4 };
  seq.script = {
    beats: [
      {
        id: 'open', title: 'The opening', dur: 6,
        cues: [
          { id: 'c1', at: 1, do: [{ act: 'caption', text: 'Dawn' }] },
          { id: 'c2', at: 2, do: [{ act: 'say', who: 'Bob', name: 'Bob', text: 'Over there!' }, { act: 'walk', who: 'Bob', to: [[4, 0, 0]], speed: 2 }] },
          { id: 'c3', at: { event: 'explosion' }, do: [{ act: 'mark', kind: 'boom' }, { act: 'flag', name: 'loud' }] },
          { id: 'c4', at: { after: 'boom', wait: 0.5 }, do: [{ act: 'caption', text: null }, { act: 'wait', until: { flag: 'loud' }, do: [{ act: 'mark', kind: 'waited' }] }] },
          { id: 'c5', at: { arrived: 'Bob' }, do: [{ act: 'later', after: 0.4, do: [{ act: 'mark', kind: 'rested' }] }] },
        ],
      },
      { id: 'two', title: 'Then', dur: 3, until: { flag: 'stop' }, cues: [{ at: 0.2, do: [{ act: 'flag', name: 'stop' }] }] },
    ],
  };
  return { name: 'Script test', world: { size: [10, 4, 10], h: 0.5, ground: 'soil' }, objects: [], movie: { version: 2, active: 0, sequences: [seq] } };
}
/** A world enough for the player: its agents, its events, its time. */
function fakeSim() {
  const w = { time: 0, events: [], enemies: [{ id: 'e1', name: 'Bob', p: [0, 0, 0], yaw: 0 }], cars: [] };
  return { world: w, weather: { rain: 0 } };
}

test('the script track goes into the scene file and comes back as it was (with the sequence’s and the clip’s look)', async () => {
  const scene = sampleScene();
  const text = sceneFileText(toSceneFile(scene, { id: 'scriptTest' }));
  const back = await sceneOfFile(readSceneFile(text));
  const seq = migrateMovie(back.movie).sequences[0];
  assert.deepEqual(seq.script, scene.movie.sequences[0].script, 'the script, as data');
  assert.deepEqual(seq.look, { grade: 'Black & white' });
  assert.deepEqual(seq.clips[0].look, { grade: 'Vintage film', grain: 0.4 });
  assert.ok(hasMovie(back), 'a scene with a movie');
  assert.ok(!JSON.stringify(JSON.parse(text)).includes('function'), 'nothing in it is code');
  // the looks: the clip's over the sequence's, the camera's grades the first names
  assert.deepEqual(lookOf(seq.look, seq.clips[0].look), { grade: 'Vintage film', grain: 0.4 });
  assert.equal(lookName('Thermal'), 'Thermal');
  assert.deepEqual(LOOK_NAMES.slice(0, 3), ['Neutral', 'Warm', 'Cool']);
  assert.deepEqual(lookOf(null, 'manga'), { style: 'manga' }, 'a drawn style (item 12) kept by name');
});

test('the player: cues at their times, on a world event, after a mark; waits, flags, later, a walk, an early end', () => {
  const sim = fakeSim();
  const said = [], caps = [];
  const P = new ScriptPlayer({ script: sampleScene().movie.sequences[0].script, getSim: () => sim, line: (L) => said.push(L), caption: (t) => caps.push(t) });
  const at = (k) => P.log.find((e) => e.kind === k)?.t;
  for (let i = 0; i < 80 && !P.done; i++) {
    if (Math.abs(P.t - 3) < 0.05) sim.world.events.push({ type: 'explosion', pos: [1, 0, 1] });
    sim.world.time += 0.1;
    P.update(0.1);
  }
  assert.deepEqual(caps, ['Dawn', null]);
  assert.equal(said[0].text, 'Over there!');
  assert.ok(Math.abs(at('line') - 2) < 0.11, `the line at 2 s (${at('line')})`);
  assert.ok(at('boom') >= 3 && at('boom') < 3.3, `the explosion's cue as it came (${at('boom')})`);
  assert.ok(at('waited') >= at('boom') + 0.5, 'the wait after the mark');
  const bob = sim.world.enemies[0];
  assert.deepEqual(bob.p, [4, 0, 0], 'Bob walked there');
  assert.ok(at('rested') > 0, 'later: after he got there');
  assert.ok(at('beat:two') >= 6 && at('end') < at('beat:two') + 0.5, `the second beat ended early on its flag (${at('beat:two')}, ${at('end')})`);
  assert.equal(bob.filmId, null, 'given back to his AI at the end');
});

test('a place script’s walk goes round what is in the way (the AI’s paths); previewed at Edit world’s playhead, the cast where they are then, put back after', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { MAT } = await import('../src/sim/materials.js');
  const sim = createSimulation({ world: { size: [12, 4, 12], h: 0.25, ground: 'concrete' }, objects: [{ type: 'enemy', params: { count: 1 }, x: 2, z: 6 }] });
  sim.step(sim.dt);
  const w = sim.world;
  // a wall across the way, 6 m long, from z 3 to 9 at x 6 (the way round its ends)
  for (let z = Math.round(3 / w.h); z < Math.round(9 / w.h); z++) for (let y = 1; y < Math.round(2.5 / w.h); y++) for (const x of [Math.round(6 / w.h)]) w.setVoxel(w.idx(x, y, z), MAT.concrete);
  w.rebuildLists?.();
  const bob = w.enemies[0];
  bob.name = 'Bob';
  const y0 = bob.p[1];
  const script = { beats: [{ id: 'go', title: 'Go', dur: 20, cues: [{ id: 'c1', at: 0.5, do: [{ act: 'walk', who: 'Bob', to: [[10, y0, 6]], speed: 2 }] }] }] };
  const wallAt = (p) => Math.abs(p[0] - 6.1) < 0.35 && p[2] > 3 && p[2] < 9;
  const P = new ScriptPlayer({ script, getSim: () => sim });
  let through = 0, far = 0;
  for (let i = 0; i < 160 && !P.done; i++) {
    w.time += 0.1;
    P.update(0.1);
    if (wallAt(bob.p)) through++;
    far = Math.max(far, Math.abs(bob.p[2] - 6));
  }
  assert.equal(through, 0, 'never through the wall');
  assert.ok(far > 2.9, `round its end (${far.toFixed(1)} m off the straight line)`);
  assert.ok(Math.hypot(bob.p[0] - 10, bob.p[2] - 6) < 0.05, `there (${bob.p.map((v) => v.toFixed(2))})`);
  // the preview: the world still, the cast where the script has them at the playhead
  bob.p = [2, y0, 6];
  bob.actTask = null;
  bob.filmId = null;
  const V = new ScriptPlayer({ script, getSim: () => sim, preview: true });
  const t0 = w.time;
  V.seek(4);
  const at4 = bob.p.slice();
  assert.ok(Math.hypot(at4[0] - 2, at4[2] - 6) > 3, `on his way at 4 s (${at4.map((v) => v.toFixed(1))})`);
  assert.equal(bob.actTask, 'film', 'held from his AI while previewed');
  V.seek(12);
  assert.ok(Math.hypot(bob.p[0] - 10, bob.p[2] - 6) < 0.05, 'there at 12 s');
  V.seek(4);
  assert.deepEqual(bob.p.map((v) => +v.toFixed(3)), at4.map((v) => +v.toFixed(3)), 'back at 4 s, where he was then (rewound)');
  assert.equal(w.time, t0, 'the world still');
  V.release();
  assert.deepEqual(bob.p, [2, y0, 6], 'put back where he stood');
  assert.equal(bob.actTask, null, 'given back to his AI');
});

test('the editing sums: beats laid end to end, cues on the film clock, moved across beats, reordered; words for the forms', () => {
  const sc = normalizeScript(sampleScene().movie.sequences[0].script);
  assert.deepEqual(beatTimes(sc), { starts: [0, 6], total: 9 });
  const L = cueList(sc);
  assert.equal(L.length, 6);
  assert.equal(L[2].t, null, 'a cue on an event has no time');
  assert.equal(L[5].t, 6.2);
  const to = moveCue(sc, 0, 0, 7.5);
  assert.deepEqual(to, { bi: 1, ci: 1 });
  assert.equal(sc.beats[1].cues[1].at, 1.5);
  reorder(sc.beats, 1, 0);
  assert.equal(sc.beats[0].id, 'two');
  const seq = newSequence();
  addClip(seq, 'A', 0, 2);
  addClip(seq, 'B', 2, 3);
  addClip(seq, 'C', 5, 1);
  reorderClips(seq, 2, 0);
  assert.deepEqual(seq.clips.map((c) => [c.camera, c.start]), [['C', 0], ['A', 1], ['B', 3]]);
  for (const k of Object.keys(ACTIONS)) assert.ok(actionText(newAction(k)), k);
  assert.equal(condText({ after: 'boom', wait: 0.5 }), '0.5 s after “boom”');
  assert.equal(newCue().do.length, 0);
  assert.equal(newBeat({ dur: 4 }).dur, 4);
});

test('a film of places as data: its hooks named, its marks from the world’s events, numbers kept as numbers', () => {
  const hooks = { setup: () => {}, 'b.enter': function (I) { I.entered = this.id; }, 'b.cue': (I, a) => I.mark('hooked', { n: a.n }), when: (I) => I.bt > 1 };
  const data = { look: { grade: 'Warm' }, setup: { hook: 'setup' }, marks: [{ event: 'kraken', match: { kind: true }, mark: 'kraken:{kind}' }], beats: [{ id: 'b', dur: 5, enter: { hook: 'b.enter' }, until: { hook: 'when' }, cues: [{ at: 0.5, do: [{ act: 'hook', name: 'b.cue', n: 3 }] }, { at: { after: 'hooked', wait: 0.2 }, do: [{ act: 'caption', text: 'x' }] }], shots: [{ at: 0, cam: 'static', pos: [1, 2, 3], look: { hook: 'when' } }] }] };
  assert.deepEqual(missingHooks(data, hooks), []);
  assert.deepEqual(missingHooks(data, {}).sort(), ['b.cue', 'b.enter', 'setup', 'when']);
  const S = hydrateFilm(data, hooks);
  assert.equal(S.beats[0].cues[0].at, 0.5);
  assert.equal(typeof S.beats[0].cues[1].at, 'function');
  assert.equal(S.beats[0].shots[0].look, hooks.when);
  const log = [];
  const I = { t: 0, bt: 0, mark: (k, m = {}) => log.push({ kind: k, ...m }), saw: (k) => log.find((e) => e.kind === k), since: () => 1, caption: () => {} };
  S.beats[0].enter(I);
  assert.equal(I.entered, 'b', 'the beat its code’s this');
  S.beats[0].cues[0].do(I);
  assert.deepEqual(log[0], { kind: 'hooked', n: 3 });
  assert.ok(markEvent(I, data.marks, { type: 'kraken', kind: 'surfaced' }));
  assert.equal(log.at(-1).kind, 'kraken:surfaced');
  assert.ok(!markEvent(I, data.marks, { type: 'kraken' }), 'no kind: not marked');
  assert.ok(holdsCond({ ...I, beatEvents: [{ type: 'glass', name: 'a screen cracked' }] }, { event: 'glass', match: { name: 'screen' } }));
  runActions(I, [{ act: 'flag', name: 'f' }]);
  assert.ok(holdsCond(I, { flag: 'f' }) && !holdsCond(I, { not: { flag: 'f' } }));
});

test('the office raid and the intro are data: their scene files hold their films, every hook their code names', async () => {
  const office = read('../public/examples/scenes/officeMovie/officeMovie.scene.json');
  const intro = read('../public/examples/scenes/intro/intro.scene.json');
  const { OFFICE_HOOKS, OFFICE_SCRIPT, officeScript } = await import('../src/office/officeScript.js');
  const { INTRO_HOOKS, INTRO_SCRIPT, introScript } = await import('../src/intro/introScript.js');
  for (const [file, hooks, S, make] of [[office, OFFICE_HOOKS, OFFICE_SCRIPT, officeScript], [intro, INTRO_HOOKS, INTRO_SCRIPT, introScript]]) {
    const F = file.scene.film;
    assert.ok(F?.beats?.length === 7, `${file.id}: seven beats in the file`);
    assert.deepEqual(missingHooks(F, hooks), [], `${file.id}: every hook there`);
    assert.deepEqual(S.beats.map((B) => B.id), F.beats.map((B) => B.id), 'the code plays the file’s beats');
    assert.deepEqual(S.beats.map((B) => B.dur), F.beats.map((B) => B.dur));
    // what is plain in it: its lines and captions are data, not code
    const says = F.beats.flatMap((B) => (B.cues ?? []).flatMap((c) => c.do.filter((a) => a.act === 'say' && a.text)));
    assert.ok(says.length >= 7, `${file.id}: ${says.length} lines as data`);
    // an edited copy plays its edit
    const E = structuredClone(F);
    E.beats[0].dur = 3;
    assert.equal(make(E).beats[0].dur, 3);
  }
});

/** The film run as the reference was recorded (test/fixtures/filmScriptRef.json): its marks and, every 5 s, the cast and the camera. */
function sampler() {
  const r2 = (v) => Math.round(v * 100) / 100;
  const samples = [];
  let next = 0;
  return {
    samples,
    onStep(I) {
      if (I.t < next) return;
      next += 5;
      const cast = {};
      for (const [id, c] of I.cast) if (c.e?.p) cast[id] = c.e.p.map(r2);
      const f = I.frame(0.2);
      samples.push({ t: r2(I.t), beat: I.beat?.id, cast, cam: f?.pos ? f.pos.map(r2) : null, shot: f?.shot ?? null });
    },
  };
}
const REF = read('./fixtures/filmScriptRef.json');
for (const [name, until] of [['office', 'heliCall'], ['intro', 'night']]) {
  test(`the ${name} film from its file plays as the code played it (to ${until}: its marks at their times, the cast and the camera every 5 s)`, async () => {
    const R0 = REF[name];
    const S = sampler();
    const R = name === 'office' ? (await import('../src/office/officeStage.js')).runOffice({ until, onStep: S.onStep }) : (await import('../src/intro/introStage.js')).runIntro({ until, onStep: S.onStep });
    const log = R.I.log.map((e) => ({ t: e.t, beat: e.beat, kind: e.kind, who: e.who, text: e.text }));
    const want = R0.log.filter((e) => e.t < R.I.t - 0.01);
    assert.ok(want.length > 10, `${want.length} marks to compare`);
    assert.deepEqual(JSON.parse(JSON.stringify(log.slice(0, want.length))), want, 'the same marks at the same times');
    const ws = R0.samples.filter((s) => s.t < R.I.t - 0.01);
    assert.deepEqual(S.samples.slice(0, ws.length), ws, 'the cast and the camera where they were');
  });
}

test('the film pane edits a film’s shots: a new one from the view at its time, one put where the view is (no longer the code’s), in order of their times', async () => {
  const { newFilmShot, setShotFromView, sortShots } = await import('../src/editor/filmPane.js');
  const file = read('../public/examples/scenes/officeMovie/officeMovie.scene.json');
  const film = JSON.parse(JSON.stringify(file.scene.film));
  const B = film.beats.find((b) => b.id === 'upstairs');
  const n0 = B.shots.length;
  const sh = newFilmShot(B, 10, [27.123, 5.5, 17], [30, 5, 17.4]);
  assert.equal(B.shots.length, n0 + 1);
  assert.deepEqual(sh.pos, [27.12, 5.5, 17]);
  const times = B.shots.filter((q) => typeof q.at === 'number').map((q) => q.at);
  assert.deepEqual(times, times.slice().sort((a, b) => a - b), 'among them by its time');
  // the throw's look was found as the film runs (a Spot: between Hawk one and the guard): from the view it is a point of its own
  const thr = B.shots.find((q) => q.key === 'throw');
  assert.ok(thr.look?.spot === 'between', 'its look a spot first');
  setShotFromView(thr, [28, 5.4, 17.6], [27, 5, 16.4]);
  assert.deepEqual(thr.look, [27, 5, 16.4]);
  thr.at = 1;
  sortShots(B);
  assert.equal(B.shots[1], thr, 'moved to its new time');
  // and the film still reads (its hooks the code's, the edited shots its own)
  const H = hydrateFilm(film, new Proxy({}, { get: () => () => null }));
  const S = H.beats.find((b) => b.id === 'upstairs').shots.find((q) => q.key === 'throw');
  assert.deepEqual(S.look, [27, 5, 16.4]);
});

test('a film casts a dog by name (PLAN3 FR): walked and made to sit; its own AI holds off while the film has it', async () => {
  const { stepDogs } = await import('../src/sim/dogs.js');
  const sim = fakeSim();
  sim.world.dogs = [{ name: 'Kaya', p: [0, 0, 0], yaw: 0, mode: 'heel', skills: {}, anim: 'stand', speed: 0 }];
  const P = new ScriptPlayer({ script: { beats: [{ id: 'b', title: 'Search', dur: 10, cues: [{ at: 0, do: [{ act: 'walk', who: 'Kaya', to: [[4, 0, 0]], speed: 1.4, anim: 'sit' }] }] }] }, getSim: () => sim });
  for (let k = 0; k < 10; k++) {
    P.update(0.5);
    stepDogs(sim, 0.5);
    sim.world.time += 0.5;
  }
  const d = sim.world.dogs[0];
  assert.equal(d.actTask, 'film');
  assert.ok(Math.abs(d.p[0] - 4) < 0.01, `walked there: ${d.p}`);
  assert.equal(d.anim, 'sit');
});
