/**
 * Films scripted as data (PLAN3 DO): the script track of a scene file, without three.js
 * (test/filmScript.test.js). The same data drives a place's 🎬 Movie (a sequence's `script`, beside
 * its camera clips: cinema/scriptPlayer.js plays it) and a whole film of places (the scene's `film`:
 * the intro, the office raid, the spell hall: the director plays it, cinema/filmDirector.js).
 *
 *  script: { look?, beats: [Beat], marks?: [EventMark], setup?: Ref, handOver?: Ref, hooks?: 'office' }
 *  Beat:   { id, title, place?, dur (s), fadeIn?, fadeOut?, blackIn?, black?: [[from, to, fade]],
 *            weather?, look? (library/models/camera.json params: { grade: 'Black & white', grain, … }),
 *            holdPlace?, enter?: Actions (its setup: it must stand on its own, a beat can be jumped to),
 *            step?: Ref, until?: Cond (an early end), cues: [Cue], shots?: [Shot] (a film's cameras) }
 *  Cue:    { id?, label?, at: s into the beat | Cond, do: Actions }
 *  Cond:   { after: '<mark>', wait: s }   that long after the film marked it ({ saw: '<mark>' }: once it has)
 *          { event: '<w.events type>', match: { field: value | true }, count: 1 }   the world's events
 *                                       since the beat began (the Story's EVENTS: story/story.js)
 *          { flag: 'name', is: true }   a flag set by an action ({ act: 'flag' })
 *          { arrived: '<who>' }         he has walked to the end of his way
 *          { time: s }                  this far into the beat
 *          { past: s }                  more than this far into the beat (not at it)
 *          { all: [ … ] } / { any: [ … ] } / { not: { … } }
 *          { hook: '<name>', …args }    a named piece of a film's own code (its hooks)
 *  Action: { act, … } (ACTIONS below: say, feel, caption, walk, run, put, pose, board, leave, fire, kill, strike,
 *          play, spawn, remove, effect, weather, time, sound, music, wait, later, flag, mark, if, vessel, damage,
 *          creature, rig, cast, grab, fling, restore, hook). The vessels' and creatures' (vessel, damage, creature, effect 'lightning',
 *          the { vessel, is } condition) are cinema/vesselActions.js's, the place's people, cars, helicopter and
 *          building's (drive, adopt, stations, heli, ropeEntry, laser, power, charge, gas, flare, …: the office
 *          raid's; the place's magic: restore, cast, grab, fling, toss, shoot, throwStone: the spell hall's) cinema/worldActions.js's, registered here by registerFilmActions (PLAN3 HE: what were the
 *          films' hooks). { act: 'if', cond, do, else }: one branch by a condition now. WP-EMOKEYS: { act: 'feel', who, emotion,
 *          amount, for, side? }: his face shows the emotion (sim/faceEmotions.js's by name) over his state's for that long,
 *          eased in and out (sim/emotionKeys.js; e.feel on his world's clock, a preview's own: the player's feelClock).
 *  Spot:   a point a film names as data where it needs one (a shot's pos, look, from, to, light; an
 *          action's at, to): { spot: 'aboard', vessel, at: [x, y, z] (her frame) } | { spot: 'near', of:
 *          '<subject>' | [x, y, z] | Spot } | { spot: 'car', of: '<car>' } | { spot: 'between', of: [a, b] },
 *          each with or (used when it is not there: a point or a Spot), set ([x, y, z], null keeps: the
 *          found point's axes set) and add ([dx, dy, dz]).
 *  Shot:   a film's camera ({ at, cam: 'static' | 'move' | 'ship' | 'car' | 'follow' | …, pos, look,
 *          lens }: the directors' frame()); any value may be a Ref.
 *  Ref:    { hook: '<name>', …args }: hooks[name] (a film's code, where a film still has some;
 *          the intro's and the office raid's are data, PLAN3 HE), called (I, args) where it takes args.
 *  EventMark: { event, match?, mark: 'kind' or 'kraken:{kind}', again?, with?: ['pos'] } the world's
 *          events the film keeps as its marks (the first rule that matches).
 *
 * The film's player I (a director, or ScriptPlayer) has: t, bt (s into the beat), beat, log, mark,
 * saw, since, later, line, caption, weather, put, walk, sim(), w; optionally fire, kill, board,
 * leave, play (the directors' own; otherwise done here on the world).
 */
import { cueSink } from '../audio/cues.js';
import { feelAgent } from '../sim/emotionKeys.js';

/** What a script's actions do, with the fields their forms show (the film pane, the timeline). */
export const ACTIONS = {
  say: { label: '💬 Says a line', fields: ['who', 'name', 'text', 'dur'] },
  feel: { label: '😠 Feels (his face)', fields: ['who', 'emotion', 'amount', 'for', 'side'] },
  caption: { label: '🔤 Caption', fields: ['text'] },
  walk: { label: '🚶 Walks to', fields: ['who', 'to', 'speed', 'anim', 'face', 'delay'] },
  run: { label: '🏃 Runs to', fields: ['who', 'to', 'speed', 'face', 'delay'] },
  put: { label: '📍 Stands at', fields: ['who', 'at', 'anim', 'face', 'yaw'] },
  board: { label: '🚗 Boards a vehicle', fields: ['who', 'vehicle', 'seat'] },
  leave: { label: '🚪 Leaves the vehicle', fields: ['who'] },
  fire: { label: '🔫 Fires at', fields: ['who', 'at', 'rounds'] },
  play: { label: '🎞 Plays a clip', fields: ['who', 'clip', 'dur'] },
  pose: { label: '🧍 Takes a pose', fields: ['who', 'anim'] },
  kill: { label: '☠ Is killed', fields: ['who', 'how'] },
  strike: { label: '🥊 Strikes', fields: ['who', 'at', 'move', 'power'] },
  spawn: { label: '➕ Spawn an object', fields: ['object', 'at', 'rot', 'tag'] },
  remove: { label: '➖ Remove objects', fields: ['what'] },
  effect: { label: '💥 Effect', fields: ['kind', 'at', 'power'] },
  weather: { label: '🌦 Weather', fields: ['rain', 'windSpeed', 'fog', 'clouds', 'lightning'] },
  time: { label: '🕓 Time of day', fields: ['hour'] },
  sound: { label: '🔊 Sound cue', fields: ['sound', 'volume', 'at'] },
  music: { label: '🎵 Music cue', fields: ['sound', 'volume'] },
  wait: { label: '⏳ Wait until…', fields: ['until', 'do'] },
  later: { label: '⏱ After a while', fields: ['after', 'do'] },
  flag: { label: '🚩 Set a flag', fields: ['name', 'is'] },
  mark: { label: '📌 Mark (for cues and shots)', fields: ['kind'] },
  vessel: { label: '⛵ Orders a vessel', fields: ['vessel', 'order', 'target', 'crew', 'place', 'sail', 'cruise'] },
  damage: { label: '🪓 Damages a vessel', fields: ['vessel', 'batter', 'dismast', 'refit', 'lean'] },
  creature: { label: '🐙 Raises a creature', fields: ['kind', 'prey', 'from', 'dist', 'flag', 'hold', 'attack', 'side'] },
  rig: { label: '🎛 Sets a rig control or event', fields: ['object', 'control', 'value', 'signal'] },
  cast: { label: '✨ Casts a spell', fields: ['who', 'spell', 'at', 'r', 'self', 'to', 'power', 'dir', 'mark'] },
  grab: { label: '🫴 Takes hold by telekinesis', fields: ['who', 'spell', 'person', 'furniture', 'at', 'aimUp', 'mark'] },
  fling: { label: '🫳 Throws what he holds', fields: ['who', 'at', 'speed', 'mark'] },
  restore: { label: '⏪ The place put back', fields: [] },
  if: { label: '❓ If…', fields: ['cond', 'do', 'else'] },
  hook: { label: '⚙ The film’s code', fields: ['name'] },
};
/**
 * The actions and conditions other modules give the film script (cinema/vesselActions.js: vessel,
 * damage, creature, lightning; the { vessel, is } condition): registerFilmActions({ act: (I, a) => … }, { cond: (I, c) => … }).
 */
export const FILM_ACTIONS = {};
export const FILM_CONDS = {};
export const FILM_SPOTS = {};
/** Shot kinds by a key of the shot (cinema/worldActions.js { cctv: 'Car park' }: a security camera's picture): (shot) → the shot played. */
export const FILM_SHOTS = {};
export function registerFilmActions(actions = {}, conds = {}, spots = {}, shots = {}) {
  Object.assign(FILM_ACTIONS, actions);
  Object.assign(FILM_CONDS, conds);
  Object.assign(FILM_SPOTS, spots);
  Object.assign(FILM_SHOTS, shots);
}
export const ACTION_KINDS = Object.keys(ACTIONS);
/** What the effect action makes (energy J of a blast; the radius of a fire). */
export const EFFECTS = { explosion: { power: 4e6 }, fire: { power: 1.2 }, spell: { power: 6e5 } };
/** The kinds of a cue's condition, for its form. */
export const CONDITIONS = { time: 'at a time', after: 'after a mark', event: 'on an event of the world', flag: 'a flag set', arrived: 'he got there', vessel: 'a vessel is (aground, wrecked, sunk, boarded)', hook: 'the film’s code' };

const isRef = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && typeof v.hook === 'string' && !('act' in v);
/** A point named as data (see Spot above). */
export const isSpot = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && typeof v.spot === 'string';
const argsOf = (r) => {
  const { hook, ...a } = r;
  return a;
};
const r3 = (v) => Math.round(v * 1000) / 1000;
let seq = 1;
const uid = (p) => `${p}${Date.now().toString(36).slice(-4)}${(seq++).toString(36)}`;

// ---------------------------------------------------------------------------- making and editing

export function newScript() {
  return { beats: [newBeat({ id: 'beat1', title: 'Beat 1', dur: 10 })] };
}
export function newBeat(o = {}) {
  return { id: o.id ?? uid('b'), title: o.title ?? 'A beat', dur: o.dur ?? 10, cues: [], ...o };
}
export function newCue(o = {}) {
  return { id: uid('c'), at: 0, do: [], ...o };
}
/** A new action of a kind, its fields at their defaults. */
export function newAction(act) {
  const d = {
    say: { who: '', name: '', text: '…' }, feel: { who: '', emotion: 'anger', amount: 1, for: 3 }, caption: { text: '…' }, walk: { who: '', to: [[0, 0, 0]], speed: 1.4 }, run: { who: '', to: [[0, 0, 0]], speed: 3.6 },
    put: { who: '', at: [0, 0, 0] }, cast: { who: '', spell: 'gust', at: [0, 1, 0] }, grab: { who: '', spell: 'telekinesis', furniture: 'chair' }, fling: { who: '', at: [0, 1, 0], speed: 14 }, board: { who: '', vehicle: '' }, leave: { who: '' }, fire: { who: '', at: '', rounds: 3 }, play: { who: '', clip: 'wave', dur: 2 },
    spawn: { object: '', at: [0, 0, 0] }, remove: { what: '' }, effect: { kind: 'explosion', at: [0, 1, 0] }, weather: { rain: 0 }, time: { hour: 12 },
    sound: { sound: 'thump', volume: 1 }, music: { sound: 'musicTension', volume: 0.8 }, wait: { until: { after: '', wait: 0 }, do: [] }, later: { after: 1, do: [] },
    flag: { name: 'flag', is: true }, mark: { kind: 'mark' }, hook: { name: '' },
  }[act] ?? {};
  return { act, ...structuredClone(d) };
}

/** A script with every field, its beats and cues as data (in place; a missing one: empty). */
export function normalizeScript(s) {
  if (!s || typeof s !== 'object') return newScript();
  s.beats = Array.isArray(s.beats) ? s.beats.filter(Boolean) : [];
  s.beats.forEach((B, i) => {
    B.id ??= `beat${i + 1}`;
    B.dur = Math.max(0.1, Number(B.dur) || 10);
    B.cues = Array.isArray(B.cues) ? B.cues.filter(Boolean) : [];
    for (const c of B.cues) c.do = Array.isArray(c.do) ? c.do : c.do ? [c.do] : [];
  });
  return s;
}

/** Where each beat starts (s of the film; beats one after the other) and the film's length. */
export function beatTimes(script) {
  let t = 0;
  const starts = (script?.beats ?? []).map((B) => {
    const s = t;
    t += Math.max(0, B.dur ?? 0);
    return s;
  });
  return { starts, total: t };
}
/** A cue's time into its beat when it is set by a time (or a condition that is a time); null: on an event. */
export function cueTime(cue) {
  const a = cue?.at;
  if (typeof a === 'number') return a;
  if (a && typeof a.time === 'number') return a.time;
  return null;
}
/** Every cue of the script on the film's clock: [{ beat, bi, cue, ci, t (s of the film or null), start (its beat's) }]. */
export function cueList(script) {
  const { starts } = beatTimes(script);
  const out = [];
  (script?.beats ?? []).forEach((B, bi) =>
    (B.cues ?? []).forEach((cue, ci) => {
      const ct = cueTime(cue);
      out.push({ beat: B, bi, cue, ci, start: starts[bi], t: ct == null ? null : r3(starts[bi] + ct) });
    }),
  );
  return out;
}
/** The beat at film time t: { bi, beat, local }. */
export function beatAt(script, t) {
  const { starts } = beatTimes(script);
  let bi = 0;
  while (bi + 1 < starts.length && t >= starts[bi + 1]) bi++;
  return { bi, beat: script?.beats?.[bi] ?? null, local: t - (starts[bi] ?? 0) };
}
/** Move a cue to film time t (a cue set by a time: into the beat then, its time there). */
export function moveCue(script, bi, ci, t) {
  const B = script.beats[bi];
  const cue = B?.cues[ci];
  if (!cue) return null;
  const at = beatAt(script, Math.max(0, t));
  const local = r3(Math.max(0, Math.min(at.beat.dur, at.local)));
  if (at.bi !== bi) {
    B.cues.splice(ci, 1);
    at.beat.cues.push(cue);
  }
  if (typeof cue.at === 'number' || cue.at == null) cue.at = local;
  else if (typeof cue.at?.time === 'number') cue.at.time = local;
  sortCues(at.beat);
  return { bi: at.bi, ci: at.beat.cues.indexOf(cue) };
}
/** A beat's cues by their time (the ones on an event keep their place after the ones before them). */
export function sortCues(B) {
  const timed = B.cues.map((c, i) => ({ c, i, t: cueTime(c) }));
  let last = -Infinity;
  for (const x of timed) x.k = x.t ?? last, (last = x.k);
  timed.sort((a, b) => a.k - b.k || a.i - b.i);
  B.cues = timed.map((x) => x.c);
  return B;
}
/** Move an item of a list from index i to j (the pane's drag to reorder: beats, cues, clips). */
export function reorder(list, i, j) {
  if (i === j || i < 0 || i >= list.length) return list;
  const [x] = list.splice(i, 1);
  list.splice(Math.max(0, Math.min(list.length, j)), 0, x);
  return list;
}
/** A one-line summary of an action (the pane's, the lane's tooltip). */
export function actionText(a) {
  if (!a) return '';
  const who = a.who ? `${a.who}: ` : '';
  switch (a.act) {
    case 'say': return a.text == null ? '💬 (the line cleared)' : `💬 ${a.name || a.who || ''}: “${String(a.text).slice(0, 60)}”`;
    case 'feel': return `😠 ${who}${a.emotion ?? '?'}${a.amount != null && a.amount !== 1 ? ` ×${a.amount}` : ''}${a.for != null ? ` for ${a.for} s` : ''}${a.side ? ` (${a.side})` : ''}`;
    case 'caption': return a.text == null ? '🔤 (the caption cleared)' : `🔤 “${String(a.text).slice(0, 60)}”`;
    case 'walk': case 'run': return `${ACTIONS[a.act].label.split(' ')[0]} ${who}${a.act} to ${(a.to ?? []).length} point(s)`;
    case 'hook': return `⚙ ${a.name}`;
    case 'effect': return `💥 ${a.kind ?? 'explosion'}`;
    case 'sound': case 'music': return `${a.act === 'music' ? '🎵' : '🔊'} ${a.sound ?? a.file ?? ''}`;
    case 'weather': { const { act, ...p } = a; return `🌦 ${Object.entries(p).map(([k, v]) => `${k} ${v}`).join(', ')}`; }
    case 'time': return `🕓 ${a.hour}h`;
    case 'flag': return `🚩 ${a.name} = ${a.is ?? true}`;
    case 'mark': return `📌 ${a.kind}`;
    default: return `${ACTIONS[a.act]?.label ?? a.act} ${who}`.trim();
  }
}
/** A cue's condition in words. */
export function condText(c) {
  if (typeof c === 'number') return `at ${c} s`;
  if (!c) return 'at once';
  if (c.time != null) return `at ${c.time} s`;
  if (c.past != null) return `past ${c.past} s`;
  if (c.after) return `${c.wait ?? 0} s after “${c.after}”`;
  if (c.saw) return `once “${c.saw}”`;
  if (c.event) return `on ${c.event}${c.match ? ` (${Object.entries(c.match).map(([k, v]) => `${k} ${v}`).join(', ')})` : ''}${(c.count ?? 1) > 1 ? ` ×${c.count}` : ''}`;
  if (c.flag) return `flag ${c.flag}${c.is === false ? ' unset' : ''}`;
  if (c.arrived) return `${c.arrived} got there`;
  if (c.vessel) return `${c.vessel} ${c.is ?? 'is'}`;
  if (c.hook) return `⚙ ${c.hook}`;
  if (c.all) return c.all.map(condText).join(' and ');
  if (c.any) return c.any.map(condText).join(' or ');
  if (c.not) return `not ${condText(c.not)}`;
  return '?';
}

// ---------------------------------------------------------------------------- conditions

/** Does a world event match { event, match }? (match: a value, a string it contains (no case), or true: it has one.) */
export function eventMatches(ev, c) {
  if (!ev || ev.type !== c.event) return false;
  for (const [k, v] of Object.entries(c.match ?? {})) {
    if (v === true ? !ev[k] : ev[k] !== v && !(typeof ev[k] === 'string' && typeof v === 'string' && ev[k].toLowerCase().includes(v.toLowerCase()))) return false;
  }
  return true;
}
/** Is condition c met for the player I now? */
export function holdsCond(I, c, hooks = {}) {
  if (c == null) return true;
  if (typeof c === 'number') return I.bt >= c;
  if (typeof c === 'function') return !!c(I);
  if (c.all) return c.all.every((q) => holdsCond(I, q, hooks));
  if (c.any) return c.any.some((q) => holdsCond(I, q, hooks));
  if (c.not) return !holdsCond(I, c.not, hooks);
  if (c.hook) {
    const f = hooks[c.hook];
    return f ? !!f(I, argsOf(c)) : false;
  }
  if (c.after) return !!I.saw(c.after) && I.since(c.after) > (c.wait ?? 0);
  if (c.saw) return !!I.saw(c.saw);
  if (c.time != null) return I.bt >= c.time;
  if (c.past != null) return I.bt > c.past;
  if (c.event) return eventsSince(I).filter((e) => eventMatches(e, c)).length >= (c.count ?? 1);
  if (c.flag) return (I.flags?.[c.flag] ?? false) === (c.is ?? true);
  if (c.arrived) return !!I.arrived?.(c.arrived);
  if (c.vessel) return !!FILM_CONDS.vessel?.(I, c);
  // (the conditions other modules give: cinema/worldActions.js { place }, { jumped }, { alive }, { car }, …)
  for (const k of Object.keys(c)) if (FILM_CONDS[k]) return !!FILM_CONDS[k](I, c);
  return false;
}
/** The world's events since the beat began (the player keeps them: I.beatEvents). */
function eventsSince(I) {
  return I.beatEvents ?? [];
}
/** A condition as the directors take it: a number stays (s into the beat), else a function of I. */
export function compileCond(c, hooks = {}) {
  if (c == null || typeof c === 'number' || typeof c === 'function') return c;
  if (isRef(c) && !Object.keys(argsOf(c)).length && hooks[c.hook]) return hooks[c.hook];
  if (c.after && !Object.keys(c).some((k) => k !== 'after' && k !== 'wait')) {
    const k = c.after, w = c.wait ?? 0;
    return (I) => !!I.saw(k) && I.since(k) > w;
  }
  return (I) => holdsCond(I, c, hooks);
}

// ---------------------------------------------------------------------------- actions

/** The man a script names: the player's cast (an id it took), else an agent of the world by name or id. */
export function agentNamed(w, who) {
  if (!who || !w) return null;
  const low = String(who).toLowerCase();
  const is = (e) => e.filmId === who || e.id === who || String(e.name ?? '').toLowerCase() === low;
  // (a person first; else a dog: a group's dog walked, put, made to sit or bark by name: PLAN3 FR)
  return (w.enemies ?? []).find(is) ?? (w.dogs ?? []).find((d) => !d.dead && is(d)) ?? null;
}
/** A point the film names: a Spot, else the player's own (a subject's name, a spot of his, [x, y, z]). */
function pointOf(I, v) {
  if (v == null) return null;
  if (isSpot(v)) return spotPoint(I, v);
  if (I.point) return I.point(v);
  return Array.isArray(v) ? v.slice() : null;
}
/** A Spot's point now (the place frame), or null when what it names is not there (and it has no `or`). */
export function spotPoint(I, s) {
  let p = null;
  switch (s.spot) {
    case 'aboard': {
      const F = FILM_ACTIONS.vesselOf?.(I, s.vessel);
      let q = s.at ?? [0, 0, 0];
      // (side: z to the side of her another vessel is on: her engaged side)
      if (F?.ship && s.side) {
        const G = FILM_ACTIONS.vesselOf?.(I, s.side);
        const sd = G && F.ship.toShip(G.ship.toWorld([0, 0, 0]))[2] < 0 ? -1 : 1;
        q = [q[0], q[1], q[2] * sd];
      }
      p = F?.ship ? F.ship.toWorld(q) : null;
      break;
    }
    case 'near':
      p = pointOf(I, s.of);
      break;
    case 'car': {
      const c = I.car?.(s.of) ?? vehicleNamed(I.w ?? I.sim?.()?.world, s.of);
      p = c ? [c.x, c.y ?? 0, c.z] : null;
      break;
    }
    case 'between': {
      const a = pointOf(I, s.of?.[0]), b = pointOf(I, s.of?.[1]);
      p = a && b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] : null;
      break;
    }
    default:
      // (the spots other modules give: cinema/worldActions.js 'agent', 'flare'; cinema/vesselActions.js 'yard')
      p = FILM_SPOTS[s.spot]?.(I, s) ?? null;
  }
  if (p) {
    p = p.slice();
    // (set: the found point's axes; the fallback is given whole)
    if (s.set) s.set.forEach((v, k) => v != null && (p[k] = v));
  } else {
    if (s.or == null) return null;
    p = pointOf(I, s.or);
    if (!p) return null;
  }
  return s.add ? [p[0] + s.add[0], p[1] + s.add[1], p[2] + s.add[2]] : p;
}
const vehicleNamed = (w, v) => {
  if (!w || v == null) return null;
  const low = String(v).toLowerCase();
  return (w.cars ?? []).find((c, i) => c.params?.film === v || c.name === v || String(c.name ?? '').toLowerCase() === low || String(i) === String(v) || `car ${i + 1}` === low) ?? null;
};

/** Where an action puts or walks one of the cast: a Spot's point, a point of a ship's frame ({ f: 's', q }: the director keeps him on her deck), [x, y, z]. */
const placeOf = (I, p) => (isSpot(p) ? spotPoint(I, p) : p.f ? { f: p.f, q: p.q.slice() } : p.slice());
/** What he faces: a Spot where it is now (then it stands), else as given (a subject's name, a point, a ship-frame point). */
const faceOf = (I, f) => (f == null ? null : isSpot(f) ? spotPoint(I, f) : f);

/** Do the actions (in order) for player I; beat: `this` for the film's code. */
export function runActions(I, list, hooks = {}, beat = null) {
  for (const a of Array.isArray(list) ? list : list ? [list] : []) runAction(I, a, hooks, beat);
}
export function runAction(I, a, hooks = {}, beat = null) {
  if (!a) return;
  if (typeof a === 'function') return a.call(beat, I);
  const sim = () => I.sim?.();
  const w = () => sim()?.world;
  switch (a.act) {
    case 'say': {
      const { act, ...L } = a;
      return I.line(a.text == null ? null : L);
    }
    case 'feel':
      return feelAction(I, a);
    case 'caption':
      return I.caption(a.text ?? null);
    case 'mark': {
      const { act, kind, ...more } = a;
      return I.mark(kind, more);
    }
    case 'walk':
    case 'run':
      return I.walk(a.who, (a.to ?? []).map((p) => placeOf(I, p)), { speed: a.speed ?? (a.act === 'run' ? 3.6 : 1.4), anim: a.anim ?? 'idle', face: faceOf(I, a.face), delay: a.delay ?? 0, ...(a.gait ? { gait: a.gait } : {}) });
    case 'put':
      return I.put(a.who, placeOf(I, a.at), { anim: a.anim ?? 'idle', face: faceOf(I, a.face), ...(a.yaw != null ? { yaw: a.yaw } : {}) });
    case 'if':
      // (the actions of one branch: its condition now)
      return runActions(I, holdsCond(I, a.cond, hooks) ? a.do : a.else, hooks, beat);
    case 'pose': {
      // (the stance of one of the cast where he is: sat on the deck, asleep, downed)
      const c = I.cast?.get?.(a.who);
      if (c) c.anim = a.anim ?? 'idle';
      return;
    }
    case 'kill':
      return I.kill?.(a.who, a.how);
    case 'strike': {
      const o = {};
      if (a.power != null) o.power = a.power;
      if (a.damage != null) o.damage = a.damage;
      return I.strike?.(a.who, a.at, a.move, o);
    }
    case 'board': {
      if (I.board) return I.board(a.who, a.vehicle, a.seat);
      return;
    }
    case 'leave':
      return I.leave?.(a.who);
    case 'fire':
      return I.fire?.(a.who, a.at, { rounds: a.rounds ?? 3, ...(a.gap != null ? { gap: a.gap } : {}), ...(a.miss ? { miss: true } : {}) });
    case 'play':
      return I.play?.(a.who, a.clip, a.dur ?? 2);
    case 'spawn':
    case 'remove':
      return I.objects?.(a);
    case 'effect':
      // (lightning over the sea: cinema/vesselActions.js; the rest the player's own)
      if (a.kind === 'lightning' && FILM_ACTIONS.lightning) return FILM_ACTIONS.lightning(I, a);
      return I.effect?.(a);
    case 'rig':
      return rigAction(I, a);
    case 'weather': {
      const { act, ...patch } = a;
      return I.weather(patch);
    }
    case 'time':
      return I.weather({ time: a.hour });
    case 'sound':
    case 'music':
      try {
        cueSink()?.({ cue: { t: 0, sound: a.sound, file: a.file ?? null, volume: a.volume ?? 1, music: a.act === 'music' || undefined }, clip: null, dur: a.dur ?? null, at: a.at ?? null, by: 'film' });
      } catch (e) {
        console.warn('film sound:', e);
      }
      return I.mark?.(`sound:${a.sound}`, { again: true });
    case 'flag':
      (I.flags ??= {})[a.name] = a.is ?? true;
      return;
    case 'wait':
      (I.waits ??= []).push({ cond: compileCond(a.until, hooks), fn: (J) => runActions(J, a.do, hooks, beat), beat: I.beat });
      return;
    case 'later':
      return I.later(a.after ?? 0, (J) => runActions(J, a.do, hooks, beat));
    case 'hook': {
      const f = hooks[a.name];
      if (!f) throw new Error(`film script: no hook ${a.name}`);
      const { act, name, ...args } = a;
      return f.call(beat, I, args);
    }
    default:
      if (FILM_ACTIONS[a.act]) return FILM_ACTIONS[a.act](I, a, hooks, beat);
      console.warn('film script: unknown action', a.act);
  }
}

/**
 * (WP-EMOKEYS) { act: 'feel', who, emotion, amount?, for?, side?, easeIn?, easeOut? }: the man named (the player's cast, else
 * the world's agent by name, left to his AI) shows it over his state's face that long, eased in and out (sim/emotionKeys.js feelAgent: e.feel),
 * timed by the player's feelClock (a preview's own clock) or his world's time; on the log as a mark 'feel'.
 */
function feelAction(I, a) {
  const w = I.w ?? I.sim?.()?.world;
  // (one of the cast as he is, else the world's man: not taken from his AI for it)
  const e = (a.who != null ? I.cast?.get?.(a.who)?.e : null) ?? agentNamed(w, a.who);
  const F = e ? feelAgent(e, a, I.feelClock?.(e) ?? w?.time ?? 0) : null;
  I.mark?.('feel', { again: true, who: a.who ?? null, emotion: a.emotion ?? null, ok: !!F });
  return F;
}

/**
 * { act: 'rig', object, control?, value?, signal? }: an object's rig control set (its rig state: what its
 * joints are driven by, rig/rigFiles.js jointsPose) and/or a named signal sent (the rig events' 'signal'
 * trigger: rig/rigEvents.js), as a world event { type: 'signal', signal, object }.
 */
function rigAction(I, a) {
  const w = I.w ?? I.sim?.()?.world;
  if (!w) return;
  if (a.control) {
    const o = vehicleNamed(w, a.object) ?? (w.frigates ?? []).find((F) => F.film === a.object || F.name === a.object) ?? null;
    if (o) (o.rigState ??= {})[a.control] = a.value;
  }
  if (a.signal) (w.events ??= []).push({ type: 'signal', signal: a.signal, object: a.object ?? null, time: w.time ?? 0 });
}

// ---------------------------------------------------------------------------- playing

/**
 * One step of a beat for any player (the directors' and ScriptPlayer's update): its cues that are
 * due (in order, each once), its own step, the timers that came due, the waits that hold.
 */
export function stepBeat(I, B, dt) {
  for (const [k, c] of (B.cues ?? []).entries()) {
    if (I.cueDone.has(k)) continue;
    const due = typeof c.at === 'function' ? c.at(I) : I.bt >= c.at;
    if (!due) continue;
    I.cueDone.add(k);
    c.do(I);
  }
  B.step?.(I, dt, I.bt / B.dur);
  if (I.timers.length) {
    const due = I.timers.filter((T) => T.at <= I.t);
    I.timers = I.timers.filter((T) => T.at > I.t);
    for (const T of due) T.fn(I);
  }
  if (I.waits?.length) {
    const left = [];
    for (const W of I.waits) {
      if (W.beat !== B) continue;
      if (W.cond == null || (typeof W.cond === 'function' ? W.cond(I) : I.bt >= W.cond)) W.fn(I);
      else left.push(W);
    }
    I.waits = left;
  }
}
/** The world's events into the film's marks (script.marks: the first rule that matches each). */
export function markEvent(I, rules, ev) {
  for (const r of rules) {
    if (!eventMatches(ev, r)) continue;
    const kind = r.mark.replace(/\{(\w+)\}/g, (_, k) => ev[k]);
    const more = {};
    if (r.again) more.again = true;
    for (const k of r.with ?? []) more[k] = ev[k];
    I.mark(kind, more);
    return true;
  }
  return false;
}

/**
 * A data script as the directors play it (the shape the intro's script had in code): beats
 * whose cues have `at` (a number or a function) and `do(I)`, enter(I), step, until, shots whose Refs
 * are functions; the film's own hooks for what is its code. opts.shot(S): a film's own shot kinds
 * (the office's security cameras).
 */
export function hydrateFilm(data, hooks = {}, opts = {}) {
  const fn = (v) => {
    // (a point named as data: resolved where it is needed, as the code's functions were)
    if (isSpot(v)) return (I) => spotPoint(I, v);
    if (isRef(v)) {
      const f = hooks[v.hook];
      if (!f) throw new Error(`film script: no hook ${v.hook}`);
      const a = argsOf(v);
      return Object.keys(a).length ? function (I, ...rest) { return f.call(this, I, a, ...rest); } : f;
    }
    if (Array.isArray(v)) return v.map(fn);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fn(x)]));
    return v;
  };
  const { beats = [], marks = null, setup, handOver, onEvent, ...rest } = structuredClone(data);
  const script = { ...rest, data };
  // (a film's setup of each beat, its hand-over: a Ref of its code, or actions)
  if (setup) script.setup = Array.isArray(setup) ? (I, B) => runActions(I, setup, hooks, B) : fn(setup);
  if (handOver) script.handOver = Array.isArray(handOver) ? (I) => runActions(I, handOver, hooks) : fn(handOver);
  if (onEvent) script.onEvent = fn(onEvent);
  else if (marks?.length) script.onEvent = (I, ev) => markEvent(I, marks, ev);
  script.beats = beats.map((B) => {
    const { enter, step, until, cues = [], shots, ...b } = B;
    const out = { ...b };
    if (enter != null) {
      if (isRef(enter)) out.enter = fn(enter);
      else out.enter = function (I) { runActions(I, enter, hooks, this); };
    }
    // (its step: a Ref, or actions done each step, I.stepDt the step's dt meanwhile: cinema/worldActions.js)
    if (Array.isArray(step))
      out.step = function (I, dt, u) {
        I.stepDt = dt;
        I.stepU = u;
        try {
          runActions(I, step, hooks, out);
        } finally {
          I.stepDt = null;
        }
      };
    else if (step) out.step = fn(step);
    if (until != null) out.until = compileCond(until, hooks);
    out.cues = cues.map((c) => {
      const list = Array.isArray(c.do) ? c.do : [c.do];
      const one = list.length === 1 && list[0]?.act === 'hook' && Object.keys(list[0]).length === 2 ? hooks[list[0].name] : null;
      if (list.length === 1 && list[0]?.act === 'hook' && !hooks[list[0].name]) throw new Error(`film script: no hook ${list[0].name}`);
      return { ...(c.id ? { id: c.id } : {}), ...(c.label ? { label: c.label } : {}), at: compileCond(c.at ?? 0, hooks), do: one ?? ((I) => runActions(I, list, hooks, out)) };
    });
    if (shots)
      out.shots = shots.map((S) => {
        const H = fn(S);
        // (a shot on while a condition holds: { saw: 'powerCut' } …)
        if (H.when && typeof H.when === 'object') H.when = compileCond(H.when, hooks);
        const kind = Object.keys(FILM_SHOTS).find((k) => S[k] != null);
        const K = kind ? FILM_SHOTS[kind](H) : H;
        return opts.shot ? opts.shot(K, S) : K;
      });
    return out;
  });
  return script;
}

/** The hooks a script names that the film's code does not have (a file opened with a film's code missing). */
export function missingHooks(data, hooks = {}) {
  const out = new Set();
  const walk = (v) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== 'object') return;
    if (isSpot(v)) return;
    if (isRef(v) && !hooks[v.hook]) out.add(v.hook);
    if (v.act === 'hook' && !hooks[v.name]) out.add(v.name);
    Object.values(v).forEach(walk);
  };
  walk(data);
  return [...out];
}
