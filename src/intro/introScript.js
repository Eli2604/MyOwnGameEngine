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

export const INTRO_SCRIPT = {
  cast: CAST,
  // the picture's look for every shot (models/camera.js params; a shot's `lens` over it)
  look: { letterbox: '2.39:1', grain: 0.12, vignette: 0.35, bloom: 0.5, fstop: 4, dof: true },
  beats: [
    // ---------------------------------------------------------------- 1. the docks at sunset
    {
      id: 'dock',
      title: 'Sunset at the docks',
      place: DOCK_PLACE,
      dur: 80,
      fadeIn: 2.5,
      fadeOut: 0.8,
      weather: DOCK_WEATHER,
      // (the sun low in the west behind her, the quay's side of her hull in her own shade: the picture opened up
      // a stop and warmed, so the evening reads as golden, not as dusk)
      look: { exposure: 0.9, whiteBalance: 7400 },
      enter(I) {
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
      cues: [
        { at: 0.5, do: (I) => I.caption('The harbour, in the year of our Lord 1781') },
        { at: 6, do: (I) => I.caption(null) },
        // the dialogue (the dialogue box: who says it, the line)
        { at: (I) => I.arrived('player') || I.bt > 24, do: (I) => (I.talkT = I.bt) },
        ...[
          ['you', 'You', 'Good evening to you, Captain. Is it your ship that sails on the evening tide?'],
          ['captain', 'The captain', 'She is, sir: the Santa Rosalía, out for the islands and the Main beyond. Who asks?'],
          ['you', 'You', 'A plain man of the town, with his passage money and little else. Have you room for one more?'],
          ['captain', 'The captain', 'Hm. Room enough in the gunroom, if you mind the motion and keep from under my people’s feet.'],
          ['captain', 'The captain', 'Your name goes on the list. Twelve pieces of eight, paid aboard.'],
          ['you', 'You', 'Done, and gladly.'],
          ['captain', 'The captain', 'Then up the brow with you, and these others with you. We cast off within the hour.'],
        ].map(([who, name, text], k) => ({ at: (I) => I.talkT != null && I.bt >= I.talkT + 0.6 + k * 3.7, do: (I) => {
          I.line({ who, name, text });
          // (the yard's captain: his papers lowered to one hand as he speaks, the other out; read again as you do)
          const cap = I.stage.sim(DOCK_PLACE).world.shipyard?.captains.get(I.ours());
          if (cap) cap.speaking = who === 'captain';
        } })),
        { at: (I) => I.talkT != null && I.bt >= I.talkT + 0.6 + 7 * 3.7, do: (I) => {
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
        } },
        { at: (I) => I.saw('agreed') && PASSENGERS.every((id) => I.arrived(id)), do: (I) => {
          I.mark('passengersAboard');
          // the captain after them (the yard's man: up the brow to his quarterdeck)
          const Y = I.stage.sim(DOCK_PLACE).world.shipyard, F = I.ours();
          const cap = Y?.captains.get(F);
          if (cap && cap.on !== F) cap.plan = [...Y.board(cap, F, 'brow'), ...Y.aboard(cap, F, SHIP_SPOTS.quarterdeck, SHIP_SPOTS.entryTop)];
        } },
      ],
      until: (I) => I.since('passengersAboard') > 5,
      shots: [
        // the quay, the frigate alongside in the low sun: a slow push in
        { at: 0, name: 'the quay', cam: 'move', from: (I) => add(I.dock.Sp.camera, [7.9, 4.3, -10.3]), to: (I) => add(I.dock.Sp.camera, [1.9, 1.8, -8.8]), look: (I) => I.dock.Sp.cameraTarget, dur: 10, lens: { focal: 24 } },
        // you, down the quay: tracked from the land's side
        { at: 10, name: 'you on the quay', cam: 'track', subject: 'player', radius: 4.2, height: 0.25, side: 1.2, lag: 0.6, lens: { focal: 40, fstop: 2.8 } },
        // the talk: over your shoulder at the captain, then back at you
        { at: 17, name: 'the captain and you', cam: 'static', pos: (I) => add(I.dock.stand, [2.4, 1.7, -3.2]), look: (I) => add(I.dock.Sp.captain, [0.7, 1.4, 0]), lens: { focal: 35, fstop: 2.8 } },
        { at: 22.5, name: 'the captain', cam: 'static', pos: (I) => add(I.dock.stand, [1.7, 1.55, -0.9]), look: (I) => add(I.dock.Sp.captain, [0, 1.55, 0]), lens: { focal: 55, fstop: 2.2 } },
        { at: 26.2, name: 'you, asking', cam: 'static', pos: (I) => add(I.dock.Sp.captain, [-1.5, 1.6, 0.9]), look: (I) => add(I.dock.stand, [0, 1.6, 0]), lens: { focal: 55, fstop: 2.2 } },
        // (from in front of him, off his left shoulder past yours, where the papers are: his face, his hands and the sheets in one frame)
        { at: 29.9, name: 'the captain, his papers', cam: 'static', pos: (I) => papersCam(I.dock.Sp).pos, look: (I) => papersCam(I.dock.Sp).look, lens: { focal: 40, fstop: 4 } },
        { at: 37.3, name: 'you: done', cam: 'static', pos: (I) => add(I.dock.Sp.captain, [-1.5, 1.6, 0.9]), look: (I) => add(I.dock.stand, [0, 1.6, 0]), lens: { focal: 55, fstop: 2.2 } },
        { at: 41, name: 'the captain: up the brow', cam: 'static', pos: (I) => add(I.dock.stand, [2.4, 1.7, -3.2]), look: (I) => add(I.dock.Sp.captain, [0.7, 1.4, 0]), lens: { focal: 35, fstop: 2.8 } },
        { at: 46, name: 'the brow', cam: 'static', pos: (I) => I.ours().ship.toWorld(BROW_SHOT.pos), look: (I) => add(I.dock.Sp.browFoot, [0, 1.3, 0]), lens: { focal: 28 }, light: { at: (I) => I.ours().ship.toWorld(BROW_SHOT.fill), color: 0xffd6a8, intensity: 6, distance: 16 } },
        { at: 60, name: 'aboard', cam: 'move', from: (I) => add(I.dock.Sp.camera, [0, 0.3, -2]), to: (I) => add(I.dock.Sp.camera, [0, 7, -5]), look: (I) => I.dock.Sp.cameraTarget, dur: 14, lens: { focal: 30 } },
      ],
    },
    // ---------------------------------------------------------------- 2. she sails
    {
      id: 'departure',
      title: 'She sails',
      place: DOCK_PLACE,
      dur: 34,
      fadeIn: 0.6,
      fadeOut: 2.2,
      weather: { ...DOCK_WEATHER, time: 19.0 },
      look: { exposure: 0.6, whiteBalance: 7200 },
      enter(I) {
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
      cues: [{ at: 1, do: (I) => I.ours().crew?.order('trim') }],
      shots: [
        { at: 0, name: 'from the quay', cam: 'move', from: (I) => add(spots(I).camera, [-2, 0.5, -4]), to: (I) => add(spots(I).camera, [-2, 9, -7]), look: 'ours', dur: 10, lens: { focal: 35 } },
        { at: 10, name: 'astern of her', cam: 'follow', subject: 'ours', radius: 75, height: 16, lag: 1.4, lens: { focal: 35 } },
        { at: 19, name: 'round her', cam: 'orbit', subject: 'ours', radius: 90, height: 24, speed: 6, startYaw: 0.6, lens: { focal: 32 } },
        { at: 27, name: 'on her quarterdeck', cam: 'ship', on: 'ours', pos: [-18.2, 8.0, -1.2], look: [-12.8, 7.3, -3.9], lens: { focal: 35, fstop: 2.8 } },
      ],
    },
    // ---------------------------------------------------------------- 3. night falls, the storm builds
    {
      id: 'night',
      holdPlace: true,
      title: 'Night, and a storm',
      place: SEA_PLACE,
      dur: 34,
      fadeIn: 2,
      weather: { time: 21.2, day: 245, windSpeed: 10, windDir: 270, rain: 0, clouds: 0.6, cloudKind: 'storm', sunshine: 0.25, fog: 0, lightning: 0, ambient: 15, humidity: 0.85 },
      enter(I) {
        atSea(I);
        allAboard(I, 'idle', true);
        I.ours().crew?.order('secure');
        offStage(I);
      },
      step(I, dt, u) {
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
      cues: [
        { at: 0.8, do: (I) => I.caption('That night the wind came round into the south, and rose') },
        { at: 6.5, do: (I) => I.caption(null) },
        { at: 16, do: (I) => {
          // the passengers take hold where they can
          for (const id of ['merchant', 'parson']) I.cast.get(id).anim = 'sitGround';
        } },
        ...[22, 27.5, 31].map((at, k) => ({ at, do: (I) => lightning(I, 'ours', [[300, -260], [-340, 220], [180, 380]][k]) })),
      ],
      shots: [
        { at: 0, name: 'night falls', cam: 'static', fix: true, pos: (I) => I.ours().ship.toWorld([-30, 4.5, -150]), look: 'ours', lookLag: 0.6, lens: { focal: 40 } },
        { at: 11, name: 'the passengers', cam: 'ship', on: 'ours', pos: NIGHT_PASSENGERS.pos, look: NIGHT_PASSENGERS.look, lens: { focal: 30, shake: 0.08, exposure: 0.5 }, light: { at: NIGHT_PASSENGERS.lantern, color: 0xffc27a, intensity: 1.3, distance: 8 } },
        { at: 21, name: 'the gale', cam: 'follow', subject: 'ours', radius: 85, height: 32, lag: 1.6, lens: { focal: 30 } },
      ],
    },
    // ---------------------------------------------------------------- 4. the pirates
    {
      id: 'pirates',
      holdPlace: true,
      title: 'A sail in the dark: pirates',
      place: SEA_PLACE,
      dur: 64,
      weather: STORM,
      enter(I) {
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
      cues: [
        { at: 0.6, do: (I) => I.caption('Out of the rain to windward, a sail; and no colours a Christian would fly') },
        { at: 2.5, do: (I) => lightning(I, 'pirates', [140, 120]) },
        { at: 7, do: (I) => I.caption(null) },
        // (closer, behind a cut: on her weather beam within the guns' range, a parallel course; both captains take her in)
        { at: 12, do: (I) => {
          const F = I.ours(), P = I.pirates();
          const q = F.ship.toWorld([-20, 0, 240]);
          placeShip(P, q[0], q[2], F.ship.body.yaw, 4.5);
          I.mark('pirateSighted');
          P.captain.order('engage', F);
          F.captain.order('engage', P);
        } },
        // the broadsides: hers first, then the pirate's, and again
        { at: 15, do: (I) => broadside(I, I.ours(), I.pirates()) },
        { at: 17, do: (I) => lightning(I, 'pirates', [-200, 300]) },
        { at: 20, do: (I) => broadside(I, I.pirates(), I.ours()) },
        { at: 29, do: (I) => broadside(I, I.ours(), I.pirates()) },
        { at: 33, do: (I) => broadside(I, I.pirates(), I.ours()) },
        // (alongside, behind a cut: she has run down on her to board, the grapnels go over)
        { at: 38, do: (I) => {
          const F = I.ours(), P = I.pirates();
          const q = F.ship.toWorld([4, 0, 24]);
          placeShip(P, q[0], q[2], F.ship.body.yaw, Math.hypot(F.ship.body.vx, F.ship.body.vz));
          P.captain.order('board', F);
        } },
        { at: 44, do: (I) => lightning(I, 'ours', [-250, -260]) },
      ],
      until: (I) => I.since('grapnels') > 8,
      shots: [
        { at: 0, name: 'a sail to windward', cam: 'ship', on: 'ours', pos: [-21, 9.0, -1.5], look: 'pirates', lookLag: 0.4, lens: { focal: 85 } },
        { at: 12, name: 'the black flag', cam: 'ship', on: 'pirates', pos: [-30, 13, 14], look: [-22, 22, 0], lens: { focal: 40 } },
        { at: 18, name: 'broadside', cam: 'static', fix: true, pos: (I) => I.ours().ship.toWorld([-10, 3.2, -95]), look: 'ours', lookLag: 0.5, lens: { focal: 30 } },
        // (outboard off her quarter on the engaged side, low, looking forward along it: the guns run out
        // through their ports in a line, her broadside at 29 going off down it, the smoke rolling out)
        { at: 28, name: 'her guns', cam: 'static', pos: (I) => onPirateSide(I, [-36, 3.4, 13]), look: (I) => onPirateSide(I, [14, 2.6, 6.4]), lens: { focal: 30, shake: 0.12 } },
        // (behind the cut she is alongside, 24 m off our port side: from over the gap between the hulls,
        // astern and up, looking forward down it: her grapnels flying over, the lines drawing the ships together)
        // (lifted, still night: the picture opened up, the moon through a break in the rack over the gap between the hulls)
        { at: 38, name: 'grapnels', cam: 'ship', on: 'ours', pos: [-34, 15, 11], look: [6, 4.2, 12], lens: { focal: 28, shake: 0.1, exposure: NIGHT_LIFT.exposure }, light: { at: [-6, 18, 12], ...NIGHT_LIFT.moon } },
      ],
    },
    // ---------------------------------------------------------------- 5. the kraken
    {
      id: 'kraken',
      holdPlace: true,
      title: 'The kraken',
      place: SEA_PLACE,
      dur: 75,
      weather: STORM,
      enter(I) {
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
      cues: [
        { at: (I) => I.krakenUp || I.bt > 14, do: (I) => {
          // her captain sees it: the lines cut, she runs before the gale (src/ship/tactics.js flee)
          const sim = I.stage.sim(SEA_PLACE), F = I.ours(), P = I.pirates();
          standDown(sim, F);
          P.battle && (P.battle.forced = null);
          F.captain.order('flee', I.kraken.contact);
          I.mark('fled');
          I.line({ who: 'captain', name: 'The captain', text: 'Cut the lines! Cut them! All hands, make sail, and run before it, for your lives!' });
        } },
        { at: (I) => I.since('fled') > 4.5, do: (I) => I.line(null) },
        ...[9, 20, 33, 47, 60].map((at, k) => ({ at, do: (I) => lightning(I, 'pirates', [[-180, -160], [220, 140], [-150, 260], [260, -200], [120, 300]][k]) })),
      ],
      until: (I) => I.since('kraken:draggedUnder') > 7,
      shots: [
        { at: 0, name: 'something in the sea', cam: 'ship', on: 'ours', pos: [-6, 8.4, -2.5], look: (I) => I.point('kraken') ?? I.point('pirates'), lookLag: 0.5, lens: { focal: 45 } },
        { at: 12, name: 'it rises', cam: 'static', fix: true, pos: (I) => I.pirates().ship.toWorld([-70, 6, 110]), look: (I) => I.point('kraken') ?? I.point('pirates'), lookLag: 0.6, lens: { focal: 28 } },
        { at: 26, name: 'run!', cam: 'follow', subject: 'ours', radius: 70, height: 18, lag: 1.0, look: 'pirates', lens: { focal: 28 } },
        // (from beyond her, away from our ship: the camera stands 95 m off her on the far side from us, 16 m up, looking back
        // down at her low over the sea: the arms over her rail against the dark, our ship running in the distance)
        { at: 38, name: 'its arms round her', cam: 'static', fix: true, pos: (I) => farSide(I, 95, 16), look: (I) => add(I.point('pirates') ?? [0, 0, 0], [0, -5, 0]), lookLag: 0.5, lens: { focal: 40, exposure: NIGHT_LIFT.exposure }, light: { at: (I) => add(I.point('pirates') ?? [0, 0, 0], [12, 34, 0]), ...NIGHT_LIFT.moon, intensity: NIGHT_LIFT.moon.intensity * 2, distance: 150 } },
        { at: 54, name: 'dragged under', cam: 'ship', on: 'ours', pos: [-22, 9.2, 0.5], look: 'pirates', lookLag: 0.4, lens: { focal: 60, exposure: NIGHT_LIFT.exposure * 0.6 } },
      ],
    },
    // ---------------------------------------------------------------- 6. the wreck
    {
      id: 'wreck',
      holdPlace: true,
      title: 'On the rocks',
      place: SEA_PLACE,
      dur: 45,
      fadeIn: 2,
      black: [],
      weather: { ...STORM, time: 4.8, day: 246 },
      enter(I) {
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
      cues: [
        { at: 0.8, do: (I) => I.caption('All night she ran before it, leaking, her mizzen gone; and before dawn, land') },
        { at: 6, do: (I) => I.caption(null) },
        ...[8, 16, 23].map((at, k) => ({ at, do: (I) => lightning(I, 'ours', [[-90, -120], [120, -160], [-60, -200]][k]) })),
        { at: (I) => !!I.ours().aground, do: (I) => {
          I.mark('wrecked');
          // (her fore and main masts by the board as she strikes; she lies over on the rock)
          const sim = I.stage.sim(SEA_PLACE), F = I.ours();
          dismast(sim, F, ['fore', 'main']);
          F.lean = { side: 1, N: 1.5e6 };
          for (const id of PASSENGERS) I.cast.get(id).anim = id === 'player' ? 'downed' : 'woundedDown';
          // the blow, then black
          I.beat.black.push([I.bt + 1.6, I.beat.dur + 5]);
          I.wreckT = I.bt;
        } },
      ],
      until: (I) => I.wreckT != null && I.bt > I.wreckT + 4,
      shots: [
        { at: 0, name: 'the reef', cam: 'static', pos: [WRECK.strike[0] - 16, WRECK.sea + 4.5, WRECK.strike[1] - 9], look: 'ours', lookLag: 0.4, lens: { focal: 28 } },
        { at: 11, name: 'over her bow', cam: 'ship', on: 'ours', pos: [-6, 9.4, 1.5], look: [40, 5, -1], lens: { focal: 24, shake: 0.3 } },
        // (wide: from off the reef's east end, the stacks, the ledge's white water and her coming onto it)
        { at: 18, name: 'she strikes', cam: 'static', pos: [WRECK.strike[0] + 95, WRECK.sea + 16, WRECK.strike[1] + 55], look: [WRECK.strike[0], WRECK.sea + 4, WRECK.strike[1] + 8], lookLag: 0.3, lens: { focal: 28, shake: 0.06 } },
      ],
    },
    // ---------------------------------------------------------------- 7. the morning
    {
      id: 'morning',
      holdPlace: true,
      title: 'Morning',
      place: SEA_PLACE,
      dur: 24,
      blackIn: 2,
      fadeIn: 3.5,
      look: { exposure: -0.2 },
      weather: { time: 7.4, day: 246, windSpeed: 3, windDir: 270, rain: 0, clouds: 0.18, cloudKind: 'auto', sunshine: 1, fog: 0.02, lightning: 0, ambient: 17, humidity: 0.75 },
      enter(I) {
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
      cues: [
        { at: 7.5, do: (I) => (I.cast.get('player').anim = 'sitGround') },
        { at: 11, do: (I) => {
          const c = I.cast.get('player');
          const p = c.at.q;
          I.walk('player', [W([p[0] + 0.6, p[1], p[2] + 1.0])], { speed: 0.6, face: 'ours' });
        } },
        { at: 15, do: (I) => I.caption('Wreck Point. The game begins.') },
      ],
      shots: [
        { at: 0, name: 'the sand', cam: 'static', pos: (I) => add(WRECK.beach, [1.4, 0.45, 1.6]), look: (I) => add(I.cast.get('player').e.p, [0, 0.25, 0]), lens: { focal: 50, fstop: 2 } },
        { at: 10, name: 'the wreck', cam: 'move', from: (I) => add(WRECK.beach, [-2.5, 1.7, -3]), to: (I) => add(WRECK.beach, [-5, 8.5, -10]), look: 'player', lookTo: 'ours', dur: 12, lens: { focal: 32 } },
      ],
    },
  ],

  /** The world's events the movie keeps (its key events: test/introMovie.test.js). */
  onEvent(I, e) {
    const n = e.name ?? '';
    if (e.type === 'cannon') I.mark('broadside');
    else if (e.type === 'seaBattle') {
      if (/grapnels/.test(n)) I.mark('grapnels');
      else if (/beat to quarters/.test(n)) I.mark('engaged');
      else if (/aground/.test(n)) I.mark('aground', { pos: e.pos });
      else if (/flees/.test(n)) I.mark('flees');
    } else if (e.type === 'kraken' && e.kind) I.mark(`kraken:${e.kind}`);
  },

  /** The game begins: you, where you woke, walking (src/intro/introPlayer.js: the walk-through). */
  handOver(I) {
    const c = I.cast.get('player');
    const p = c?.e.p ?? WRECK.beach.slice();
    const to = I.ours()?.ship.toWorld([0, 0, 0]) ?? [WRECK.strike[0], 0, WRECK.strike[1]];
    const yaw = Math.atan2(to[0] - p[0], to[2] - p[2]);
    // (you are him now: his figure goes)
    I.drop('player');
    I.stage.handOver?.({ place: SEA_PLACE, p: [p[0], p[1], p[2]], yaw });
  },
};
