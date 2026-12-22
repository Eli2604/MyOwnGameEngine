// The spell hall (src/spellHall/, ?scenario=spellHall; PLAN3 DW): a magician casting every spell of the
// skill tree's Magic branch, one beat each, the hall put back between them. Played headless.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DISCIPLINES } from '../src/ai/skills.js';
import { SCENARIOS } from './scenes.js';
import { MODELS } from '../src/models/index.js';
import { hasMovie, defaultStart } from '../src/editor/sceneFile.js';
import { spellFilm, spellScript } from '../src/cinema/spellFilm.js';
import { magicNodes, ruleOf, DEFAULT_RULE, SPELL_RULES } from '../src/cinema/spellRules.js';
import { runSpellHall, makeSpellStage } from '../src/cinema/filmRuns.js';
import { FilmDirector as SpellDirector } from '../src/cinema/filmDirector.js';
import { body } from '../src/cinema/spellActions.js';
import { SPELL_FILM } from '../src/cinema/films.js';
import { missingHooks, ACTIONS } from '../src/cinema/filmScript.js';
import { SPELL_OPS } from '../src/cinema/spellFilm.js';
import { HALL } from '../src/cinema/spellRules.js';

const F_BURNING = 8;
const finite = (a) => Array.isArray(a) && a.every(Number.isFinite);

/** The whole film once (about 5½ min of film; ~1½ min in node), what each beat did. */
let RUN = null;
function film() {
  if (RUN) return RUN;
  const beats = {};
  const frames = { n: 0, bad: 0 };
  const R = runSpellHall({
    onStep(I, sim) {
      const w = sim.world;
      const id = I.beat?.id;
      const B = (beats[id] ??= { events: [], first: null, burnMax: 0, rainMax: 0 });
      if (!B.first) {
        // (the first step of a beat: the hall as its reset left it)
        let burn = 0;
        for (let i = 0; i < w.N; i++) if (w.flags[i] & F_BURNING) burn++;
        const W = sim.weather;
        B.first = { burn, rain: W.rain ?? 0, fog: W.fog ?? 0, time: W.time, ambient: W.ambient, zones: (w.gravityZones?.length ?? 0) + (w.timeZones?.length ?? 0) + (w.weatherZones?.filter((Z) => Z.spell).length ?? 0), men: Object.fromEntries([...I.cast.entries()].map(([k, c]) => [k, c.e.p.slice()])), chair: body(I, 'chair')?.pos.slice() };
      }
      let burn = 0;
      for (let i = 0; i < w.N; i++) if (w.flags[i] & F_BURNING) burn++;
      B.burnMax = Math.max(B.burnMax, burn);
      B.rainMax = Math.max(B.rainMax, sim.weather.rain ?? 0);
      B.events.push(...w.events.splice(0));
      const f = I.frame(0.2);
      frames.n++;
      if (f.pos && !(finite(f.pos) && finite(f.target))) frames.bad++;
    },
  });
  return (RUN = { ...R, beats, frames });
}

test('the spell hall is a scene: walls of four materials, a house with a door, a pond, dummies, brutes, apprentices, a dog, things to lift', () => {
  const sc = SCENARIOS.spellHall;
  assert.ok(sc?.spellHall, 'a scenario');
  assert.ok(hasMovie(sc) && defaultStart(sc).as === 'movie', 'it starts as its film');
  assert.ok(MODELS.trainingDummy, 'the training dummy is a model');
  const stage = makeSpellStage();
  const sim = stage.sim();
  const w = sim.world;
  const mats = new Set(sc.objects.filter((o) => o.type === 'wall').map((o) => o.params.material));
  for (const m of ['stone', 'brick', 'wood', 'steel']) assert.ok(mats.has(m), `a ${m} wall`);
  assert.equal(w.doors?.length, 1, 'the house’s door');
  assert.ok(sc.objects.some((o) => o.type === 'terrain' && o.params.areas.some((a) => a.surface === 'water')), 'a pond');
  const names = w.enemies.map((e) => e.name);
  for (const n of ['Magus', 'Ada', 'Bo', 'Brute 1', 'Brute 2', 'Brute 3']) assert.ok(names.includes(n), n);
  assert.equal(w.enemies.find((e) => e.name === 'Magus').skills, undefined, 'the magician has no tree of his own: every spell, a new one too');
  assert.equal(w.dogs?.length, 1);
  const kinds = new Set(w.furniture.map((f) => f.kind));
  for (const k of ['chair', 'sideTable', 'vase', 'pot']) assert.ok(kinds.has(k), `a ${k} to lift`);
  assert.equal(SPELL_FILM.Director, SpellDirector, 'the browser plays the same director');
});

test('the film is made from the skill tree: a beat per node of the Magic branch, its caption naming the spell and its node, every hook it names there', () => {
  const nodes = Object.keys(DISCIPLINES.magic.nodes);
  assert.deepEqual(magicNodes().map((n) => n.id), nodes);
  const F = spellFilm();
  const ids = F.beats.map((B) => B.id);
  assert.equal(ids[0], 'intro');
  assert.equal(ids.at(-1), 'end');
  assert.deepEqual(ids.slice(1, -1), nodes.map((id) => `spell:${id}`), 'one beat per spell, in the tree’s order');
  for (const id of nodes) {
    const B = F.beats.find((x) => x.id === `spell:${id}`);
    const cap = B.cues.flatMap((c) => c.do).find((a) => a.act === 'caption');
    assert.ok(cap.text.includes(DISCIPLINES.magic.nodes[id].label) && cap.text.includes(`Magic › ${id}`), `${id}: ${cap.text}`);
    assert.ok(B.cues.some((c) => c.do.some((a) => a.act === 'spell' && a.op === 'cast' && a.spell === id)), `${id} is cast`);
    assert.ok(B.enter.some((a) => a.act === 'spell' && a.op === 'reset'), `${id}: the hall put back first`);
    assert.ok(B.shots.length >= 1 && B.shots.every((S) => S.cam && (S.pos || S.from)), `${id}: its camera`);
    assert.ok(SPELL_RULES[id], `${id} has a rule of its own`);
  }
  // (FEAT-205: no hook: every act of the hall the generic 'spell' action, its op one the hall knows)
  assert.deepEqual(missingHooks(F, {}), []);
  assert.ok(!/"act":"hook"/.test(JSON.stringify(F)), 'no hook action');
  assert.ok(ACTIONS.spell, 'the spell action is one of the script actions');
  const ops = [];
  JSON.stringify(F, (k, v) => (v && v.act === 'spell' && ops.push(v.op), v));
  assert.ok(ops.length && ops.every((op) => SPELL_OPS[op]), 'every op known');
  assert.deepEqual(F.handOver, [{ act: 'spell', op: 'handOver', at: [HALL.mark[0], 24], yaw: Math.PI }]);
  // (a film saved while they were hooks: read as the actions)
  const old = spellFilm({ handOver: { hook: 'handOver' }, beats: [{ id: 'intro', title: 'x', dur: 3, enter: [{ act: 'hook', name: 'reset' }], cues: [], shots: [] }] });
  assert.equal(old.beats[0].enter[0].act, 'spell');
  assert.equal(old.handOver[0].op, 'handOver');
  assert.doesNotThrow(() => spellScript(F));
  // a node added to the tree later: a beat of its own, cast by the default rule; a saved film keeps its beats and gets it
  const N = DISCIPLINES.magic.nodes;
  N.testSpell = { label: 'A spell of the future', tier: 2, acts: ['testSpell'] };
  try {
    const G = spellFilm();
    assert.ok(G.beats.some((B) => B.id === 'spell:testSpell'), 'a new node joins by itself');
    assert.equal(ruleOf('testSpell'), DEFAULT_RULE);
    const saved = structuredClone(F);
    saved.beats[1].title = 'Edited in the film pane';
    const M = spellFilm(saved);
    assert.equal(M.beats[1].title, 'Edited in the film pane', 'the saved film kept');
    assert.equal(M.beats.at(-2).id, 'spell:testSpell', 'the new node before the end');
  } finally {
    delete N.testSpell;
  }
});

test('played through: every magic node is cast (its cast event fires) in its own beat, nothing NaN, the hand-over at the end', () => {
  const R = film();
  assert.ok(R.I.done, `done (at ${R.I.t.toFixed(0)} s)`);
  assert.ok(R.stage.handed?.p, 'you walk the hall at the end');
  assert.equal(R.frames.bad, 0, 'every camera finite');
  for (const { id } of magicNodes()) {
    const B = R.beats[`spell:${id}`];
    assert.ok(B, `${id}: its beat played`);
    const cast = B.events.find((e) => e.type === 'spell' && e.name === id);
    assert.ok(cast, `${id}: cast (${JSON.stringify(R.I.casts.filter((c) => c.spell === id))})`);
    assert.ok(R.I.casts.some((c) => c.spell === id && c.ok && c.beat === `spell:${id}`), `${id}: cast in its beat`);
  }
  // and each did its work
  const ev = (id, type) => R.beats[`spell:${id}`].events.filter((e) => e.type === type);
  assert.ok(ev('fireBolt', 'boltStrike').some((e) => e.hit && e.lit > 0), 'the fire bolt set the dummy alight');
  assert.ok(R.beats['spell:fireBolt'].burnMax > 0);
  assert.equal(ev('blink', 'blink').length, 1);
  assert.equal(ev('invisibility', 'invisible')[0]?.n, 3, 'the magician and his two apprentices unseen');
  assert.ok(ev('dispel', 'dispel').length === 1, 'the heavy zone dispelled');
  for (const id of ['weightless', 'light', 'heavy', 'lift', 'well', 'push', 'slow', 'haste', 'stasis']) assert.ok(ev(id, 'zoneSpell').length && ev(id, 'zoneSpellEnd').length, `${id}: its zone came and went within its beat`);
  assert.ok(ev('heavy', 'zonePinned').length >= 1, 'heavy: a brute pinned');
  assert.ok(ev('weightless', 'zoneFloat').length >= 1 && ev('lift', 'zoneFloat').length >= 1, 'weightless, lift: off their feet');
  assert.ok(R.beats['spell:rainCall'].rainMax > 60, 'the rain called');
  assert.ok(ev('hailCall', 'hailImpact').length > 10, 'hail falling');
});

test('the hall is put back between spells: no fire, the weather, no zone, the men on their marks, the chair where it stood', () => {
  const R = film();
  const ids = ['intro', ...magicNodes().map((n) => `spell:${n.id}`), 'end'];
  const base = R.beats.intro.first;
  for (const id of ids) {
    const F = R.beats[id].first;
    assert.equal(F.burn, 0, `${id}: nothing burning as it begins`);
    assert.ok(F.rain === base.rain && F.fog === base.fog && Math.abs(F.time - base.time) < 0.01 && F.ambient === base.ambient, `${id}: the weather as it was (${JSON.stringify(F)})`);
    assert.equal(F.zones, 0, `${id}: no spell's zone left`);
    for (const k of ['brute1', 'brute2', 'brute3', 'ada', 'bo']) {
      const p = F.men[k], q = base.men[k] ?? p;
      if (p && q) assert.ok(Math.hypot(p[0] - q[0], p[2] - q[2]) < 0.3, `${id}: ${k} on his mark (${p.map((v) => v.toFixed(2))})`);
    }
    if (F.chair && base.chair) assert.ok(Math.hypot(F.chair[0] - base.chair[0], F.chair[2] - base.chair[2]) < 0.2, `${id}: the chair where it stood`);
    const reset = R.beats[id].events.find((e) => e.type === 'hallReset');
    assert.ok(reset || id === 'intro', `${id}: put back`);
  }
  // what the fire bolt burnt came back
  const after = R.beats['spell:ward'].events.find((e) => e.type === 'hallReset');
  assert.ok(after.voxels > 0, `the burnt straw put back (${after.voxels} voxels)`);
  // the thrown brute and the chair were moved by their spells
  const tk = R.beats['spell:telekinesis'];
  assert.ok(tk.events.some((e) => e.type === 'spell' && e.name === 'telekinesis'));
});

test('a beat jumped to stands on its own: the hall set up, the spell cast at its target', () => {
  let west = Infinity;
  const R = runSpellHall({ from: 'spell:telekinesisPerson', only: ['spell:telekinesisPerson'], onStep: (I) => I.beat?.id === 'spell:telekinesisPerson' && (west = Math.min(west, I.man('brute1').p[0])) });
  const c = R.I.casts.find((x) => x.spell === 'telekinesisPerson');
  assert.ok(c?.ok, JSON.stringify(R.I.casts));
  // flung from the court into the pond (west of the mark)
  assert.ok(west < HALL.pond[0], `the brute thrown west, into the pond: x ${west.toFixed(2)}`);
  assert.ok(R.I.casts.length === 1, 'nothing else cast');
  // the hall's people on your side once the film has them (a walk in it after the film is peaceful)
  assert.ok(R.sim.world.enemies.every((e) => e.side === 'blue'));
});

test('the snow called: it lies on the court as it falls, and the cold over the warm ground is no white veil of steam', () => {
  let depth = 0, steam = 0;
  runSpellHall({ from: 'spell:snowCall', only: ['spell:snowCall'], onStep: (I, sim) => {
    const S = sim.world.snow;
    let n = 0, s = 0;
    if (S) for (let i = 0; i < S.depth.length; i++) if (S.depth[i] > 0) (n++, (s += S.depth[i]));
    depth = n ? s / n : 0;
    let st = 0;
    for (let a = 0; a < sim.world.NA; a++) st += sim.world.steam[a];
    steam = Math.max(steam, st);
  } });
  assert.ok(depth > 0.004, `snow lying: ${(depth * 1000).toFixed(1)} mm`);
  // (the wet ground fumed ~13 mm of water an hour into the cold air before its evaporation was bounded: 37 kg of steam in 16 s)
  assert.ok(steam < 6, `steam over the court: ${steam.toFixed(2)} kg`);
});

test('the gravity push: the men at its circle\'s edge are thrown back too, less far than the one in its middle; landing they roll on, not stopped dead', () => {
  const moved = {}, rolled = {};
  runSpellHall({ from: 'spell:push', only: ['spell:push'], onStep: (I) => {
    for (const k of ['brute1', 'brute2', 'brute3']) {
      const m = I.man(k), h = HALL.brutes[k];
      moved[k] = Math.max(moved[k] ?? 0, Math.hypot(m.p[0] - h[0], m.p[2] - h[1]));
      if (m.thrown?.phase === 'ground' || m.thrown?.phase === 'lying') rolled[k] = Math.max(rolled[k] ?? 0, m.thrown.rolled ?? 0);
    }
  } });
  for (const k of ['brute1', 'brute3']) assert.ok(moved[k] > 1.5, `${k}, at the edge, thrown back ${moved[k].toFixed(1)} m`);
  assert.ok(moved.brute2 > moved.brute1 + 3, `the one in the middle the furthest (${moved.brute2.toFixed(1)} m)`);
  for (const k of ['brute1', 'brute2', 'brute3']) assert.ok(rolled[k] > 0.3, `${k} rolled on as he landed (${(rolled[k] ?? 0).toFixed(1)} m)`);
});
