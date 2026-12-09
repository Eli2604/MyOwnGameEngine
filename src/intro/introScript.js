/**
 * The intro movie's script (played by src/intro/introMovie.js IntroDirector; its world:
 * src/intro/introScene.js). Edit the film here: each beat has
 *
 *   id, title, place (the place it plays in), dur (s), fadeIn / fadeOut (s), black ([[from, to]] s held black),
 *   weather (the place's weather as it starts: the sky's clock, wind, rain, lightning…),
 *   enter(I)       its setup (our ship where it plays, the cast, orders): it must stand on its own,
 *                  a beat can be jumped to (the skip, the stills);
 *   cues           [{ at (s into the beat, or a function of the director: when it holds), do(I) }]: the orders
 *                  given, the lines said, the captions;
 *   step(I, dt, u) each step (u: how far through the beat, 0..1): the time-lapse of the weather;
 *   until(I)       an early end (the pirate gone under, the ship on the rocks);
 *   shots          [{ at, cam, … }]: the camera, cut at `at` (IntroDirector.frame lists the kinds).
 *
 * Spots: W([x, y, z]) a point of the place, S([x, y, z]) a point aboard our ship (her frame: x forward,
 * y up from the waterline, z to port). The docks' spots are the shipyard's (src/ship/shipyard.js
 * Y.spots: captain, browFoot, browTop, gate, camera…), so the opening follows the quay as it is built.
 */
import { DOCK_PLACE, SEA_PLACE, WRECK, DOCK_WEATHER } from './introScene.js';
import { berthAtOnce } from '../ship/frigateWorld.js';
import { sailOn, standDown, batter, dismast, raiseKraken, broadside, placeShip, refit, wrecked, clearKrakens, getUnderWay, SHIP_SPOTS, groundY, headingOfCourse } from './introMovie.js';
import { hydrateFilm } from '../cinema/filmScript.js';
import INTRO_FILE from '../../public/examples/intro/intro.scene.json' with { type: 'json' };

const W = (q) => ({ f: 'w', q });
const S = (q) => ({ f: 's', q });
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** The docks' spots (the shipyard's), or a stand-in for a dock place without a yard. */
function spots(I) {
  const Y = I.stage.sim(DOCK_PLACE).world.shipyard;
  if (Y) return Y.spots;
  const F = I.ours();
  const o = F.ship.toWorld([0, 0, -12]);
  return { captain: add(o, [4, 1.2, -1]), captainFacing: [1, 0, 0], browFoot: add(o, [2, 1.2, 0]), browTop: F.ship.toWorld([-1.6, 7, -4.8]), gate: add(o, [22, 1.2, -3]), camera: add(o, [18, 3, -2]), cameraTarget: F.ship.toWorld([-2, 9, 0]) };
}

/**
 * The shot of the captain with his papers (the dock beat): a camera in front of him and off his left
 * (the hand his papers are in as he speaks), beside you rather than behind you, at his eyes' height,
 * looking between his face and his hands: his face, his hands and the sheets in one frame. Sp: spots().
 */
export function papersCam(Sp) {
  const f0 = Sp.captainFacing ?? [1, 0, 0];
  const l = Math.hypot(f0[0], f0[2]) || 1;
  const f = [f0[0] / l, 0, f0[2] / l];
  const left = [f[2], 0, -f[0]]; // (facing +z, his left is +x)
  const c = Sp.captain;
  return {
    pos: [c[0] + f[0] * 2.4 + left[0] * 0.9, c[1] + 1.5, c[2] + f[2] * 2.4 + left[2] * 0.9],
    look: [c[0] + f[0] * 0.18 + left[0] * 0.04, c[1] + 1.36, c[2] + f[2] * 0.18 + left[2] * 0.04],
  };
}

/** The passengers: who they are and how they are dressed (operator/rig.js outfit 'gentleman'), where they stand aboard (her frame). */
export const CAST = {
  player: { name: 'You', outfit: 'gentleman', coat: [0.33, 0.23, 0.15], waistcoat: [0.72, 0.62, 0.42], breeches: [0.24, 0.2, 0.16], hat: 'tricorne', hair: 'short', hairColour: '#6e6052', skin: 'light', aboard: [-13.2, 6.0, -4.0] },
  merchant: { name: 'A merchant', outfit: 'gentleman', coat: [0.16, 0.26, 0.2], waistcoat: [0.66, 0.5, 0.22], breeches: [0.15, 0.15, 0.14], hat: 'tricorne', hair: 'short', hairColour: '#2c2018', skin: 'light', aboard: [-14.6, 6.0, -3.5] },
  clerk: { name: 'A clerk', outfit: 'gentleman', coat: [0.18, 0.22, 0.34], waistcoat: [0.78, 0.76, 0.7], breeches: [0.2, 0.2, 0.22], hat: 'round', hair: 'short', hairColour: '#5a3a1e', skin: 'medium', aboard: [-12.0, 6.0, -3.2] },
  parson: { name: 'A parson', outfit: 'gentleman', coat: [0.07, 0.07, 0.08], waistcoat: [0.1, 0.1, 0.11], breeches: [0.07, 0.07, 0.08], hat: 'round', hair: 'short', hairColour: '#b8b4ac', skin: 'light', aboard: [-15.6, 6.0, -2.8] },
  lad: { name: 'A lad', outfit: 'gentleman', coat: [0.46, 0.32, 0.2], waistcoat: [0.55, 0.5, 0.42], breeches: [0.4, 0.34, 0.26], hat: 'none', hair: 'short', hairColour: '#8a5a2a', skin: 'tan', aboard: [-13.9, 6.0, -2.3] },
};
const PASSENGERS = ['merchant', 'clerk', 'player', 'parson', 'lad'];

/**
 * Each passenger aboard at his place, looking out over her starboard rail (the quay's side), or
 * (ahead) forward along it, the way she goes: the night's faces to its camera and its lantern.
 */
function allAboard(I, anim = 'idle', ahead = false) {
  for (const id of PASSENGERS) {
    const q = CAST[id].aboard;
    I.put(id, S(q), { anim, face: S(ahead ? [q[0] + 4, q[1] + 1.4, q[2] - 2.2] : [q[0] + 1.5, q[1] + 1.4, q[2] - 4]) });
  }
}

/**
 * The night's shot of the passengers: on her quarterdeck forward of them and in from her starboard
 * rail, at their eyes' height, looking aft along the rail into their faces (not from behind them
 * through the mizzen's sail and its deadeyes); a lantern hung by them lighting their faces (her frame).
 */
export const NIGHT_PASSENGERS = { pos: [-10.0, 7.75, -4.1], look: [-14.0, 7.35, -3.1], lantern: [-11.3, 8.35, -3.4] };

/**
 * The brow's shot: aboard at the brow's head, in from her rail, looking down the brow at the
 * passengers coming up it to her (their faces to the camera, not their backs against the low sun),
 * a fill light off the quay's side lighting them in her shade (her frame).
 */
export const BROW_SHOT = { pos: [0.6, 8.6, -2.6], fill: [-0.6, 8.0, -7.5] };

/** Our ship at sea in the night's place: where the night finds her, westward under plain sail (unless she is there already). */
/** The open sea of the pirates' and the kraken's beats (place frame): deep water all round, downwind and to the west. */
const PIRATES_AT = [-150, -150];
/** A point of our ship's frame on the side the pirate is on (z mirrored to it), in the world: her engaged side's guns. */
function onPirateSide(I, q) {
  const F = I.ours(), P = I.pirates();
  const sd = P && F.ship.toShip(P.ship.toWorld([0, 0, 0]))[2] < 0 ? -1 : 1;
  return F.ship.toWorld([q[0], q[1], q[2] * sd]);
}

function atSea(I, { at = WRECK.night.at, course = WRECK.night.course, speed = 4.5, force = false } = {}) {
  const F = I.ours();
  if (force || !F.voyage || F.mode !== 'underWay' || Math.hypot(F.ship.body.X - at[0], F.ship.body.Z - at[1]) > 3000) {
    placeShip(F, at[0], at[1], headingOfCourse(course), speed);
    const h = headingOfCourse(course);
    sailOn(F, [[at[0] + Math.cos(h) * 20000, at[1] - Math.sin(h) * 20000]]);
  }
  return F;
}

/** The pirate out of the way (far off, her sails furled, held there) until her beat brings her in. */
function offStage(I) {
  const P = I.pirates();
  if (!P || P.wreck) return;
  placeShip(P, 9000, 9000, 0, 0);
  P.ship.setAll(0);
  P.ship.hold = { x: 9000, z: 9000, yaw: 0, period: 25 };
  P.voyage = null;
  P.battle = null;
}

/** A point d m beyond the pirate on the side away from our ship, h m over the sea, a little round to one side. */
function farSide(I, d, h) {
  const P = I.pirates(), F = I.ours();
  const p = P.ship.toWorld([0, 0, 0]), q = F.ship.toWorld([0, 0, 0]);
  const a = Math.atan2(p[2] - q[2], p[0] - q[0]) + 0.5;
  return [p[0] + Math.cos(a) * d, (I.w.sea?.level ?? p[1]) + h, p[2] + Math.sin(a) * d];
}

/** A flash of lightning over the sea near a point (a bolt drawn from the clouds down to it: render/view.js). */
function lightning(I, near, off = [260, -180]) {
  const p = I.point(near);
  if (!p) return;
  I.w.events.push({ type: 'lightning', pos: [p[0] + off[0], I.w.sea?.level ?? p[1], p[2] + off[1]], time: I.w.time, name: 'lightning over the sea' });
}

/** The night's darkest shots lifted (the grapnels, the kraken's arms): a stop and more opened up, and the moon through the rack (a soft, cold light from high over them). */
export const NIGHT_LIFT = { exposure: 1.3, moon: { color: 0xa9bbdc, intensity: 7, distance: 90, decay: 1 } };

const STORM = { time: 23.6, windSpeed: 21, windDir: 270, rain: 16, clouds: 0.95, cloudKind: 'storm', sunshine: 0, fog: 0.12, lightning: 3, humidity: 0.97, ambient: 13 };

// ------------------------------------------------------------------ the script: the scene file's

/**
 * The film's script is data (PLAN3 DO): public/examples/intro/intro.scene.json's `film` (its beats, their cues and
 * shots, the lines, the captions; edited in the editor's 🎬 film pane and its Movie timeline, played
 * through cinema/filmScript.js hydrateFilm). That file is its source: scripts/scenes.mjs export keeps
 * its film. What stays here is the film's code: the hooks its beats, cues and shots name by key
 * ({ hook: 'roof.step' }, { act: 'hook', name: 'roof.cue3' }).
 */
export const INTRO_HOOKS = {
  /** The talk at the brow: each line that long after you got to the captain (dock.cue2 set I.talkT). */
  'dock.talkAt': (I, a) => I.talkT != null && I.bt >= I.talkT + a.after,
  /** The yard's captain: his papers lowered to one hand as he speaks, the other out; read again as you do. */
  'dock.captainSpeaks': (I, a) => {
    const cap = I.stage.sim(DOCK_PLACE).world.shipyard?.captains.get(I.ours());
    if (cap) cap.speaking = !!a.speaking;
  },
  /** A flash of lightning near our ship or the pirate ({ near, off: [dx, dz] m }). */
  lightning: (I, a) => lightning(I, a.near, a.off),
  'dock.enter': function (I) {
    const sim = I.stage.sim(DOCK_PLACE);
    const F = I.ours();
    F.voyage = null;
    // (jumped back to after she sailed: in her berth again at once, her sails furled, the talk not had yet)
    if (berthAtOnce(sim, F)) F.ship.setAll(0);
    I.talkT = null;
    const Sp = spots(I);
    // you, coming down the road from the town to the quay's gate
    const g = Sp.gate;
    I.put('player', W([g[0] + 1.2, g[1], g[2] - 0.6]), { anim: 'walk' });
    const stand = add(Sp.captain, [(Sp.captainFacing?.[0] ?? 1) * 1.45, 0, (Sp.captainFacing?.[2] ?? 0) * 1.45]);
    I.walk('player', [W([g[0] - 9, g[1], g[2] + 1.3]), W(stand)], { face: W(add(Sp.captain, [0, 1.5, 0])) });
    I.dock = { stand, Sp };
    // the other passengers waiting on the quay by the brow with their bags
    const b = Sp.browFoot;
    const wait = { merchant: [5.4, -1.6], clerk: [6.8, -0.6], parson: [4.2, -2.6], lad: [8.4, -2.0] };
    for (const [id, [dx, dz]] of Object.entries(wait)) I.put(id, W([b[0] + dx, b[1], b[2] + dz]), { anim: id === 'lad' ? 'sitGround' : 'idle', face: W(add(Sp.browTop, [0, 0, 0])) });
    // (the yard's captain at the brow's foot, papers in hand: src/ship/shipyard.js; back ashore when jumped back to)
    const Y = sim.world.shipyard;
    const cap = Y?.captainOf?.(F, 'quay');
    if (cap && Y.Lo?.captain && (cap.on || cap.plan?.length)) {
      cap.on = null;
      cap.plan = [];
      cap.cur = null;
      cap.q = Y.Lo.captain.at.slice();
      cap.f = Y.Lo.captain.face.slice();
      Y.place(cap);
    }
  },
  'dock.cue2.at': (I) => I.arrived('player') || I.bt > 24,
  'dock.cue2': (I) => (I.talkT = I.bt),
  'dock.cue10.at': (I) => I.talkT != null && I.bt >= I.talkT + 0.6 + 7 * 3.7,
  'dock.cue10': (I) => {
    I.line(null);
    I.mark('agreed');
    const cap = I.stage.sim(DOCK_PLACE).world.shipyard?.captains.get(I.ours());
    if (cap) cap.speaking = false;
    // up the brow, one after the other; aboard, aft to the quarterdeck
    const Sp = I.dock.Sp;
    const top = S(SHIP_SPOTS.entryTop);
    ['merchant', 'clerk', 'player', 'parson', 'lad'].forEach((id, k) => {
      const q = CAST[id].aboard;
      I.walk(id, [W(Sp.browFoot), W(Sp.browTop), top, S([q[0], q[1], q[2]])], { speed: 1.4, delay: k * 1.4, face: S([q[0] + 1.5, q[1] + 1.4, q[2] - 4]) });
    });
    // the crew loose the sails: the men aloft (src/ship/crew.js)
    I.ours().crew?.order('setAll', null, { concurrent: 3 });
  },
  'dock.cue11.at': (I) => I.saw('agreed') && PASSENGERS.every((id) => I.arrived(id)),
  'dock.cue11': (I) => {
    I.mark('passengersAboard');
    // the captain after them (the yard's man: up the brow to his quarterdeck)
    const Y = I.stage.sim(DOCK_PLACE).world.shipyard, F = I.ours();
    const cap = Y?.captains.get(F);
    if (cap && cap.on !== F) cap.plan = [...Y.board(cap, F, 'brow'), ...Y.aboard(cap, F, SHIP_SPOTS.quarterdeck, SHIP_SPOTS.entryTop)];
  },
  'dock.shot0.from': (I) => add(I.dock.Sp.camera, [7.9, 4.3, -10.3]),
  'dock.shot0.to': (I) => add(I.dock.Sp.camera, [1.9, 1.8, -8.8]),
  'dock.shot0.look': (I) => I.dock.Sp.cameraTarget,
  'dock.shot2.pos': (I) => add(I.dock.stand, [2.4, 1.7, -3.2]),
  'dock.shot2.look': (I) => add(I.dock.Sp.captain, [0.7, 1.4, 0]),
  'dock.shot3.pos': (I) => add(I.dock.stand, [1.7, 1.55, -0.9]),
  'dock.shot3.look': (I) => add(I.dock.Sp.captain, [0, 1.55, 0]),
  'dock.shot4.pos': (I) => add(I.dock.Sp.captain, [-1.5, 1.6, 0.9]),
  'dock.shot4.look': (I) => add(I.dock.stand, [0, 1.6, 0]),
  'dock.shot5.pos': (I) => papersCam(I.dock.Sp).pos,
  'dock.shot5.look': (I) => papersCam(I.dock.Sp).look,
  'dock.shot6.pos': (I) => add(I.dock.Sp.captain, [-1.5, 1.6, 0.9]),
  'dock.shot6.look': (I) => add(I.dock.stand, [0, 1.6, 0]),
  'dock.shot7.pos': (I) => add(I.dock.stand, [2.4, 1.7, -3.2]),
  'dock.shot7.look': (I) => add(I.dock.Sp.captain, [0.7, 1.4, 0]),
  'dock.shot8.pos': (I) => I.ours().ship.toWorld(BROW_SHOT.pos),
  'dock.shot8.look': (I) => add(I.dock.Sp.browFoot, [0, 1.3, 0]),
  'dock.shot8.light.at': (I) => I.ours().ship.toWorld(BROW_SHOT.fill),
  'dock.shot9.from': (I) => add(I.dock.Sp.camera, [0, 0.3, -2]),
  'dock.shot9.to': (I) => add(I.dock.Sp.camera, [0, 7, -5]),
  'dock.shot9.look': (I) => I.dock.Sp.cameraTarget,
  'departure.enter': function (I) {
    const sim = I.stage.sim(DOCK_PLACE);
    const F = I.ours();
    if (F.mode === 'berth') getUnderWay(sim, F);
    // (a cut: warped off the quay to her anchorage and her topsails sheeted home while you looked away)
    const a = F.anchorage ?? { x: F.berth.x, z: F.berth.z + 70 };
    placeShip(F, a.x, a.z + 10, headingOfCourse(100), 2.5);
    sailOn(F, [[a.x - 60, a.z + 700], [a.x - 400, a.z + 2400]]);
    allAboard(I);
    I.mark('underWay');
  },
  'departure.cue0': (I) => I.ours().crew?.order('trim'),
  'departure.shot0.from': (I) => add(spots(I).camera, [-2, 0.5, -4]),
  'departure.shot0.to': (I) => add(spots(I).camera, [-2, 9, -7]),
  'night.enter': function (I) {
    atSea(I);
    allAboard(I, 'idle', true);
    I.ours().crew?.order('secure');
    offStage(I);
  },
  'night.step': function (I, dt, u) {
    // the time-lapse: the clock on two hours, the wind and the sea up, the rain, then the lightning
    I.weatherT -= dt;
    if (I.weatherT > 0) return;
    I.weatherT = 0.5;
    const k = Math.min(1, u * 1.15);
    I.weather({
      time: 21.2 + 2.3 * u,
      windSpeed: 10 + (STORM.windSpeed - 10) * k,
      rain: Math.max(0, (k - 0.25) / 0.75) * STORM.rain,
      clouds: 0.6 + 0.35 * k,
      sunshine: 0.25 * (1 - k),
      fog: STORM.fog * k,
      lightning: k > 0.6 ? STORM.lightning : 0,
      humidity: 0.85 + 0.12 * k,
    });
    if (k >= 1) I.mark('stormPeak');
  },
  'night.cue2': (I) => {
    // the passengers take hold where they can
    for (const id of ['merchant', 'parson']) I.cast.get(id).anim = 'sitGround';
  },
  'night.shot0.pos': (I) => I.ours().ship.toWorld([-30, 4.5, -150]),
  'pirates.enter': function (I) {
    // (behind the cut, out in open water: clear of the islet off the night's track, where the kraken's
    // chase would put her on its rocks: src/ship/frigateWorld.js landBed, the Fantasy world's land)
    // (jumped back to: both ships whole again, the kraken gone, as for the kraken's beat)
    const sim0 = I.stage.sim(SEA_PLACE);
    for (const G of [I.ours(), I.pirates()]) if (G && (I.rewound || wrecked(G))) refit(sim0, G);
    clearKrakens(I);
    const F = atSea(I, { at: PIRATES_AT, force: true });
    allAboard(I);
    I.mark('stormPeak');
    // the pirate: up wind of her (to the south), bearing down, under all the sail she can carry
    const P = I.pirates();
    // (her sails flat panels: one ship's cloth near the camera at a time, ours)
    P.clothOff = true;
    const o = F.ship.toWorld([0, 0, 0]);
    const at = [o[0] - 900, o[2] + 1700];
    const h = Math.atan2(-(o[2] - at[1]), o[0] - at[0]);
    placeShip(P, at[0], at[1], h, 5);
    sailOn(P, [[o[0] - 300, o[2]]]);
  },
  'pirates.cue3': (I) => {
    const F = I.ours(), P = I.pirates();
    const q = F.ship.toWorld([-20, 0, 240]);
    placeShip(P, q[0], q[2], F.ship.body.yaw, 4.5);
    I.mark('pirateSighted');
    P.captain.order('engage', F);
    F.captain.order('engage', P);
  },
  'pirates.cue4': (I) => broadside(I, I.ours(), I.pirates()),
  'pirates.cue6': (I) => broadside(I, I.pirates(), I.ours()),
  'pirates.cue7': (I) => broadside(I, I.ours(), I.pirates()),
  'pirates.cue8': (I) => broadside(I, I.pirates(), I.ours()),
  'pirates.cue9': (I) => {
    const F = I.ours(), P = I.pirates();
    const q = F.ship.toWorld([4, 0, 24]);
    placeShip(P, q[0], q[2], F.ship.body.yaw, Math.hypot(F.ship.body.vx, F.ship.body.vz));
    P.captain.order('board', F);
  },
  'pirates.shot2.pos': (I) => I.ours().ship.toWorld([-10, 3.2, -95]),
  'pirates.shot3.pos': (I) => onPirateSide(I, [-36, 3.4, 13]),
  'pirates.shot3.look': (I) => onPirateSide(I, [14, 2.6, 6.4]),
  'kraken.enter': function (I) {
    // (jumped back to after the film has played on: our ship off the rocks and whole, the pirate
    // raised from the bottom, the last kraken gone; the beat as it first played, not the wreck's)
    const sim = I.stage.sim(SEA_PLACE), P = I.pirates();
    const again = I.rewound || wrecked(I.ours(), false);
    if (again) refit(sim, I.ours());
    const lost = I.rewound || wrecked(P);
    if (lost) refit(sim, P);
    clearKrakens(I);
    const F = atSea(I, { force: again });
    allAboard(I);
    P.clothOff = true;
    // (jumped to: the pirate alongside, lashed to her)
    const d = Math.hypot(P.ship.body.X - F.ship.body.X, P.ship.body.Z - F.ship.body.Z);
    if (d > 90 || lost || again) {
      const q = F.ship.toWorld([4, 0, 22]);
      placeShip(P, q[0], q[2], F.ship.body.yaw, Math.hypot(F.ship.body.vx, F.ship.body.vz));
      P.captain.order('board', F);
    }
    I.krakenUp = false;
    const K = raiseKraken(I, P, F, { dist: 150 });
    K.on('surfaced', () => (I.krakenUp = true));
  },
  'kraken.cue0.at': (I) => I.krakenUp || I.bt > 14,
  'kraken.cue0': (I) => {
    // her captain sees it: the lines cut, she runs before the gale (src/ship/tactics.js flee)
    const sim = I.stage.sim(SEA_PLACE), F = I.ours(), P = I.pirates();
    standDown(sim, F);
    P.battle && (P.battle.forced = null);
    F.captain.order('flee', I.kraken.contact);
    I.mark('fled');
    I.line({ who: 'captain', name: 'The captain', text: 'Cut the lines! Cut them! All hands, make sail, and run before it, for your lives!' });
  },
  'kraken.shot0.look': (I) => I.point('kraken') ?? I.point('pirates'),
  'kraken.shot1.pos': (I) => I.pirates().ship.toWorld([-70, 6, 110]),
  'kraken.shot1.look': (I) => I.point('kraken') ?? I.point('pirates'),
  'kraken.shot3.pos': (I) => farSide(I, 95, 16),
  'kraken.shot3.look': (I) => add(I.point('pirates') ?? [0, 0, 0], [0, -5, 0]),
  'kraken.shot3.light.at': (I) => add(I.point('pirates') ?? [0, 0, 0], [12, 34, 0]),
  'wreck.enter': function (I) {
    const sim = I.stage.sim(SEA_PLACE), F = I.ours(), P = I.pirates();
    standDown(sim, F);
    offStage(I);
    I.kraken?.submerge?.();
    // broken, leaking, the mizzen gone: before the gale onto the reef of an islet
    batter(sim, F);
    const [x, z] = WRECK.strike;
    placeShip(F, x + 1, z + 105, headingOfCourse(270), 4.5);
    sailOn(F, [[x, z]], { set: false });
    F.captain.order('wreck', [x, z]);
    allAboard(I);
    for (const id of ['merchant', 'parson', 'clerk']) I.cast.get(id).anim = 'sitGround';
    this.black.length = 0;
  },
  'wreck.cue5.at': (I) => !!I.ours().aground,
  'wreck.cue5': (I) => {
    I.mark('wrecked');
    // (her fore and main masts by the board as she strikes; she lies over on the rock)
    const sim = I.stage.sim(SEA_PLACE), F = I.ours();
    dismast(sim, F, ['fore', 'main']);
    F.lean = { side: 1, N: 1.5e6 };
    for (const id of PASSENGERS) I.cast.get(id).anim = id === 'player' ? 'downed' : 'woundedDown';
    // the blow, then black
    I.beat.black.push([I.bt + 1.6, I.beat.dur + 5]);
    I.wreckT = I.bt;
  },
  'wreck.until': (I) => I.wreckT != null && I.bt > I.wreckT + 4,
  'morning.enter': function (I) {
    const sim = I.stage.sim(SEA_PLACE), F = I.ours(), P = I.pirates();
    standDown(sim, F);
    offStage(I);
    I.kraken?.submerge?.();
    // (jumped to: on the reef, her bow on the ledge; she strikes as the world steps)
    // (on the rocks: dismasted, holed and half full of water, lying over to port on the reef)
    batter(sim, F, { masts: ['mizzen', 'fore', 'main'], water: 300 });
    F.lean = { side: 1, N: 1.5e6 };
    if (!F.aground) {
      F.voyage = null;
      placeShip(F, WRECK.strike[0], WRECK.strike[1] + 6, headingOfCourse(270), 1.2);
    }
    F.ship.steer(null);
    // you, on the sand where the sea left you; the lad sitting, looking out at her
    const w = sim.world;
    const [bx, , bz] = WRECK.beach;
    const y = groundY(w, bx, bz, WRECK.beach[1]);
    for (const id of ['merchant', 'clerk', 'parson']) I.drop(id);
    I.put('player', W([bx, y, bz]), { anim: 'sleep', face: W([bx + 1, y, bz - 3]) });
    I.put('lad', W([bx + 6.5, groundY(w, bx + 6.5, bz + 1.5, y), bz + 1.5]), { anim: 'sitGround', face: 'ours' });
    I.mark('morning');
  },
  'morning.cue0': (I) => (I.cast.get('player').anim = 'sitGround'),
  'morning.cue1': (I) => {
    const c = I.cast.get('player');
    const p = c.at.q;
    I.walk('player', [W([p[0] + 0.6, p[1], p[2] + 1.0])], { speed: 0.6, face: 'ours' });
  },
  'morning.shot0.pos': (I) => add(WRECK.beach, [1.4, 0.45, 1.6]),
  'morning.shot0.look': (I) => add(I.cast.get('player').e.p, [0, 0.25, 0]),
  'morning.shot1.from': (I) => add(WRECK.beach, [-2.5, 1.7, -3]),
  'morning.shot1.to': (I) => add(WRECK.beach, [-5, 8.5, -10]),
  'handOver': function (I) {
    const c = I.cast.get('player');
    const p = c?.e.p ?? WRECK.beach.slice();
    const to = I.ours()?.ship.toWorld([0, 0, 0]) ?? [WRECK.strike[0], 0, WRECK.strike[1]];
    const yaw = Math.atan2(to[0] - p[0], to[2] - p[2]);
    // (you are him now: his figure goes)
    I.drop('player');
    I.stage.handOver?.({ place: SEA_PLACE, p: [p[0], p[1], p[2]], yaw });
  },
};

/** A film's data (a scene file's `film`: this one's, or as the editor changed it) as the director plays it. */
export const introScript = (film = INTRO_FILE.scene.film) => hydrateFilm(film, INTRO_HOOKS);
export const INTRO_SCRIPT = introScript();
