/**
 * The film script's generic actions (PLAN3 HE, FEAT-205): points named as data (spots), the cast's orders
 * (pose, kill, strike), the vessels' and creatures' actions (cinema/vesselActions.js), a rig's control and
 * signal; the films by kind (cinema/films.js: one path in main.js); no film's code left (hooks).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spotPoint, runActions, holdsCond, hydrateFilm, missingHooks, ACTIONS, FILM_ACTIONS } from '../src/cinema/filmScript.js';
import { vesselOf } from '../src/cinema/vesselActions.js';
import { filmKindOf, isFilm, filmOf, filmEndTitle } from '../src/cinema/films.js';

/** A ship in the place frame: her frame turned by yaw about y, at (X, Z). */
const ship = (X, Z, yaw = 0, nation = 'spain') => {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const calls = [];
  return { nation, calls, captain: { order: (k, t) => calls.push(['order', k, t]) }, crew: { order: (...a) => calls.push(['crew', ...a]) }, ship: { body: { X, Z, yaw, vx: 3, vz: -4 }, toWorld: ([x, y, z]) => [X + x * c + z * s, y, Z - x * s + z * c] } };
};

test('a spot is a point named as data: aboard a vessel, near a subject or a car, between two; its or, set and add', () => {
  const ours = ship(100, 50);
  const cast = new Map([['a1', { e: { p: [1, 2, 3] } }]]);
  const I = { ours: () => ours, cast, point: (v) => (v === 'a1' ? [1, 2, 3] : Array.isArray(v) ? v.slice() : null), car: (n) => (n === 'van' ? { x: 10, y: 0.5, z: 20 } : null) };
  assert.deepEqual(spotPoint(I, { spot: 'aboard', vessel: 'ours', at: [-30, 4.5, -150] }), [70, 4.5, -100]);
  assert.deepEqual(spotPoint(I, { spot: 'near', of: 'a1', add: [0, 0.5, 0] }), [1, 2.5, 3]);
  assert.deepEqual(spotPoint(I, { spot: 'near', of: 'nobody', or: [9, 9, 9] }), [9, 9, 9]);
  assert.deepEqual(spotPoint(I, { spot: 'near', of: 'nobody', or: [0, 0, 0], add: [0, -5, 0] }), [0, -5, 0], 'add: to the fallback too');
  assert.equal(spotPoint(I, { spot: 'near', of: 'nobody' }), null);
  assert.deepEqual(spotPoint(I, { spot: 'near', of: 'kraken', or: { spot: 'near', of: 'a1' } }), [1, 2, 3], 'a spot as the fallback');
  assert.deepEqual(spotPoint(I, { spot: 'car', of: 'van', set: [null, 9, 30], add: [70, 0, 0] }), [80, 9, 30]);
  assert.deepEqual(spotPoint(I, { spot: 'between', of: ['a1', [3, 4, 5]], set: [null, 1, null] }), [2, 1, 4]);
  // (in a film's shot: a function of the director, as the code's were)
  const S = hydrateFilm({ beats: [{ id: 'b', dur: 5, shots: [{ at: 0, cam: 'static', pos: { spot: 'aboard', vessel: 'ours', at: [0, 1, 0] }, look: 'a1' }] }] });
  assert.deepEqual(S.beats[0].shots[0].pos(I), [100, 1, 50]);
  assert.deepEqual(missingHooks({ beats: [{ shots: [{ pos: { spot: 'near', of: 'x' } }] }] }), []);
});

test('the cast ordered as data: a pose, killed, a strike, fire with its gap; a walk to a spot', () => {
  const got = [];
  const cast = new Map([['lad', { anim: 'idle' }]]);
  const I = {
    cast,
    point: (v) => (Array.isArray(v) ? v.slice() : null),
    kill: (...a) => got.push(['kill', ...a]),
    strike: (...a) => got.push(['strike', ...a]),
    fire: (...a) => got.push(['fire', ...a]),
    walk: (...a) => got.push(['walk', ...a]),
  };
  runActions(I, [
    { act: 'pose', who: 'lad', anim: 'sitGround' },
    { act: 'kill', who: 'g1' },
    { act: 'strike', who: 'a1', at: 'g1', move: 'cross', damage: false },
    { act: 'fire', who: 'a1', at: 'g1', rounds: 2, gap: 0.1 },
    { act: 'walk', who: 'a1', to: [{ spot: 'near', of: [1, 0, 1], add: [1, 0, 0] }, [5, 0, 5]], speed: 1.1, gait: 'aimWalk' },
  ]);
  assert.equal(cast.get('lad').anim, 'sitGround');
  assert.deepEqual(got[0], ['kill', 'g1', undefined]);
  assert.deepEqual(got[1], ['strike', 'a1', 'g1', 'cross', { damage: false }]);
  assert.deepEqual(got[2], ['fire', 'a1', 'g1', { rounds: 2, gap: 0.1 }]);
  assert.deepEqual(got[3].slice(0, 3), ['walk', 'a1', [[2, 0, 1], [5, 0, 5]]]);
  assert.equal(got[3][3].gait, 'aimWalk');
  for (const k of ['pose', 'kill', 'strike', 'vessel', 'damage', 'creature', 'rig']) assert.ok(ACTIONS[k]?.label, `${k} in the film pane's list`);
});

test('a vessel ordered, put beside another, its crew drilled; the conditions on a vessel; lightning; a rig control and signal', () => {
  const ours = ship(0, 0), pirates = ship(500, 500, 0, 'pirates');
  const events = [];
  const marks = [];
  const I = { ours: () => ours, pirates: () => pirates, point: (v) => (v === 'ours' ? [0, 0, 0] : null), w: { events, time: 7, sea: { level: 5 }, cars: [{ name: 'Jeep' }] }, mark: (k) => marks.push(k) };
  assert.equal(vesselOf(I, 'ours'), ours);
  assert.equal(vesselOf(I, 'nobody'), null);
  runActions(I, [
    { act: 'vessel', vessel: 'pirates', order: 'engage', target: 'ours' },
    { act: 'vessel', vessel: 'ours', crew: 'trim' },
    { act: 'vessel', vessel: 'ours', crew: 'setAll', concurrent: 3 },
    { act: 'effect', kind: 'lightning', near: 'ours', off: [300, -260] },
    { act: 'rig', object: 'Jeep', control: 'door', value: 1, signal: 'open' },
  ]);
  assert.deepEqual(pirates.calls[0], ['order', 'engage', ours]);
  assert.deepEqual(ours.calls, [['crew', 'trim'], ['crew', 'setAll', null, { concurrent: 3 }]], 'the drill as the code gave it');
  assert.deepEqual(events[0], { type: 'lightning', pos: [300, 5, -260], time: 7, name: 'lightning over the sea' });
  assert.equal(I.w.cars[0].rigState.door, 1);
  assert.deepEqual(events[1], { type: 'signal', signal: 'open', object: 'Jeep', time: 7 });
  ours.aground = true;
  assert.equal(holdsCond(I, { vessel: 'ours', is: 'aground' }), true);
  assert.equal(holdsCond(I, { vessel: 'pirates', is: 'aground' }), false);
  assert.ok(FILM_ACTIONS.vessel && FILM_ACTIONS.creature && FILM_ACTIONS.damage);
});

test('the films by kind: one path for the intro, the office raid and the spell hall', () => {
  const read = (p) => JSON.parse(readFileSync(new URL(`../public/examples/scenes/${p}`, import.meta.url), 'utf8')).scene;
  const intro = read('intro/intro.scene.json'), office = read('officeMovie/officeMovie.scene.json'), spell = read('spellHall/spellHall.scene.json');
  assert.equal(filmKindOf(intro), 'intro');
  assert.equal(filmKindOf(office), 'office');
  assert.equal(filmKindOf(spell), 'spellHall');
  assert.equal(filmKindOf({ name: 'x', world: {} }), null);
  assert.equal(isFilm(read('dunes/dunes.scene.json')), false);
  assert.equal(filmOf(intro).script.beats.length, 7);
  assert.equal(filmOf(office).script.beats[0].id, 'motorway');
  assert.ok(filmOf(office).Director, "the office's own director");
  assert.ok(filmOf(spell).script.beats.length >= 1);
  assert.equal(filmEndTitle(office), 'The lab');
  // (the intro's end title and skip button its film's data, FEAT-241: nothing of the intro's left in code)
  assert.equal(filmEndTitle(intro), 'Wreck Point');
  assert.equal(filmOf(intro).skipLabel, 'Skip intro ▸▸ (Esc)');
  assert.equal(filmEndTitle({ ...intro, film: { ...intro.film, endTitle: 'Elsewhere' } }), 'Elsewhere');
});

test("no film's code left: the intro's, the office raid's and the spell hall's films name no hook, all of them data", () => {
  const read = (p) => JSON.parse(readFileSync(new URL(`../public/examples/scenes/${p}`, import.meta.url), 'utf8')).scene.film;
  for (const f of ['intro/intro.scene.json', 'officeMovie/officeMovie.scene.json', 'spellHall/spellHall.scene.json']) {
    const F = read(f);
    assert.deepEqual(missingHooks(F, {}), [], `${f}: no hook named`);
    assert.ok(!/"act":"hook"/.test(JSON.stringify(F)), `${f}: no hook action`);
  }
});
