import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Frigate } from '../src/ship/frigateSim.js';
import { frigateSpray } from '../src/ship/frigateWorld.js';
import { waveSpectrum } from '../src/sim/buoyancy.js';
import { linePointsNow, sagLine } from '../src/ship/rigging.js';

const D = Math.PI / 180;
/** The weather's windDir (degrees, where it blows to) for the wind from `twa` degrees off her bow (+ from starboard), her heading 0. */
const windDirFor = (twa) => (Math.atan2(Math.sin(twa * D), -Math.cos(twa * D)) * 180) / Math.PI;

/** A ship held still (as in a dock: no way on her) with all sail set, in a wind from `twa`. */
function heldShip(twa, speed = 12, near = true) {
  const s = new Frigate({ sails: 'set' });
  s.hold = { x: 0, z: 0, yaw: 0, period: 6 };
  const env = { wind: { speed, dir: windDirFor(twa) }, near };
  return { s, env };
}

/** Under way: all plain sail, the helmsman holding her heading, the yards trimmed as the apparent wind goes. */
function sail(twa, seconds, { speed = 12, near = false, each } = {}) {
  const s = new Frigate({ sails: 'set' });
  s.steer(0);
  const env = { wind: { speed, dir: windDirFor(twa) }, near };
  for (let k = 0; k < seconds * 30; k++) {
    s.step(1 / 30, env);
    if (k % 30 === 0) s.trim(0.3);
    each?.(s, k);
  }
  return s;
}

test('a sail bellies out to leeward in the wind, and the force on it goes with the wind', () => {
  const { s, env } = heldShip(90);
  s.braceAll(-0.5, 10);
  for (let k = 0; k < 30 * 20; k++) s.step(1 / 30, env);
  const top = s.sails.mainTopsail;
  assert.ok(top.cloth, 'near the camera: cloth');
  // the wind from starboard (−z) blows to port: the sail is pushed to port and forward (braced for it), its cloth out that way
  assert.ok(top.F[2] > 5000 && top.F[0] > 2000, `pushed to leeward and ahead (${(top.F[0] / 1000).toFixed(1)}, ${(top.F[2] / 1000).toFixed(1)} kN)`);
  assert.ok(top.belly > 1, `a belly of ${top.belly.toFixed(2)} m`);
  const width = Math.hypot(top.anchors.a[0] - top.anchors.b[0], top.anchors.a[2] - top.anchors.b[2]);
  assert.ok(top.belly < 0.25 * width, `not a balloon (${((top.belly / width) * 100).toFixed(0)} % of its width)`);
  // its middle out to leeward of the line between its yardarms
  const P = top.cloth.P;
  const mid = (4 * 8 + 4) * 3;
  const head = (0 * 8 + 4) * 3;
  assert.ok(P[mid + 2] > P[head + 2] + 0.5, `its middle ${(P[mid + 2] - P[head + 2]).toFixed(2)} m to port of its head`);
  // a jib with the wind abeam: its clew blown out to leeward, the sheet holding it
  const jib = s.sails.jib;
  const cl = jib.cloth.P.slice(63 * 3, 63 * 3 + 3);
  assert.ok(cl[2] > 0.6, `the jib's clew ${cl[2].toFixed(2)} m to port`);
  assert.ok(jib.F[2] > 3000 && jib.luff < 0.3, `the jib full (luffing ${(jib.luff * 100).toFixed(0)} %)`);
});

test('head to wind the fore-and-aft sails shake (luff) and the square sails are taken aback', () => {
  const { s, env } = heldShip(0);
  let luff = 0, n = 0;
  const z = [];
  for (let k = 0; k < 30 * 20; k++) {
    s.step(1 / 30, env);
    if (k > 30 * 5) {
      luff += s.sails.jib.luff;
      n++;
      z.push(s.sails.jib.cloth.P[(4 * 8 + 4) * 3 + 2]);
    }
  }
  assert.ok(luff / n > 0.25, `the jib luffs (${((luff / n) * 100).toFixed(0)} % of it shaking)`);
  // (it flaps: its middle moving from side to side)
  const swing = Math.max(...z) - Math.min(...z);
  assert.ok(swing > 0.15, `its middle flapping over ${swing.toFixed(2)} m`);
  const jibF = Math.hypot(...s.sails.jib.F);
  const sq = s.sails.mainTopsail;
  assert.ok(sq.backed, 'the main topsail aback');
  assert.ok(sq.F[0] < -3000, `pressed aft against the mast (${(sq.F[0] / 1000).toFixed(1)} kN)`);
  assert.ok(sq.belly < -0.5, `its belly aft (${sq.belly.toFixed(2)} m)`);
  // and abeam with the yards square: the wind along a square sail, it shakes too
  const b = heldShip(90);
  for (let k = 0; k < 30 * 10; k++) b.s.step(1 / 30, b.env);
  assert.ok(b.s.sails.mainTopsail.luff > 0.3, `square to a beam wind, the topsail luffs (${(b.s.sails.mainTopsail.luff * 100).toFixed(0)} %)`);
  assert.ok(jibF < 0.5 * Math.hypot(...b.s.sails.jib.F), 'the jib head to wind: little force on it');
});

test('the drive falls off as she points higher (the yards braced up sharp)', () => {
  const drive = {};
  for (const twa of [100, 80, 65, 50, 35]) {
    const { s, env } = heldShip(twa, 12, false);
    s.braceAll(-0.61, 10);
    for (let k = 0; k < 30 * 4; k++) s.step(1 / 30, env);
    drive[twa] = s.state.drive;
  }
  const d = (t) => (drive[t] / 1000).toFixed(0);
  assert.ok(drive[100] > drive[80] && drive[80] > drive[65] && drive[65] > drive[50], `drive ${d(100)} > ${d(80)} > ${d(65)} > ${d(50)} kN`);
  assert.ok(drive[35] < 0.15 * drive[100], `pinching at 35°: ${d(35)} kN (the square sails aback)`);
});

test('she sails a beam reach at 5–9 knots in 12 m/s, heeled under 15°; close-hauled at 70° she makes ground to windward; she cannot sail into the wind', () => {
  const beam = sail(90, 150);
  const S = beam.state;
  assert.ok(S.knots > 5 && S.knots < 9, `beam reach: ${S.knots.toFixed(2)} kn`);
  assert.ok(S.heel > 3 * D && S.heel < 15 * D, `heeled ${(S.heel / D).toFixed(1)}° to leeward`);
  assert.ok(Math.abs(S.leeway) > 2 * D && Math.abs(S.leeway) < 12 * D, `leeway ${(S.leeway / D).toFixed(1)}°`);
  assert.ok(Math.abs(S.heading) < 10 * D, 'the helmsman holds her course');
  const close = sail(70, 150).state;
  // her way to windward: her speed over the ground along where the wind comes from
  const vmg = close.speed * Math.cos(close.twa + Math.abs(close.leeway));
  assert.ok(close.knots > 3 && vmg > 0.3, `close-hauled: ${close.knots.toFixed(2)} kn, ${(vmg * 1.944).toFixed(2)} kn to windward (leeway ${(close.leeway / D).toFixed(1)}°)`);
  const run = sail(180, 120).state;
  assert.ok(run.knots > 4, `running: ${run.knots.toFixed(2)} kn`);
  const head = sail(0, 90).state;
  assert.ok(head.surge < 0.1, `head to wind: ${(head.surge * 1.944).toFixed(2)} kn ahead (sternway)`);
  const pinch = sail(40, 120).state;
  const vmgP = pinch.speed * Math.cos(pinch.twa + Math.abs(pinch.leeway));
  assert.ok(vmgP < vmg, 'pinching at 40° gains less to windward');
});

test('her heel is bounded in a gale (topgallants and flying jib in) and she rights herself when it drops', () => {
  const s = new Frigate({ sails: 'set' });
  for (const id of ['foreTopgallant', 'mainTopgallant', 'mizzenTopsail', 'flyingJib']) s.furl(id, 10);
  s.steer(0);
  let max = 0;
  const env = { wind: { speed: 20, dir: windDirFor(90) }, near: false };
  for (let k = 0; k < 30 * 90; k++) {
    s.step(1 / 30, env);
    if (k % 30 === 0) s.trim(0.3);
    max = Math.max(max, Math.abs(s.body.roll));
  }
  assert.ok(max > 8 * D && max < 25 * D, `heeled at most ${(max / D).toFixed(1)}° in 20 m/s`);
  env.wind = { speed: 0, dir: 0 };
  for (let k = 0; k < 30 * 60; k++) s.step(1 / 30, env);
  assert.ok(Math.abs(s.body.roll) < 1 * D, `upright again (${(s.body.roll / D).toFixed(2)}°)`);
  assert.ok(Math.abs(s.body.pitch) < 0.5 * D);
  const H = s.H;
  assert.ok(H.GM > 1 && H.KG < 5 && H.periods.roll > 6.5 && H.periods.roll < 11, `GM ${H.GM} m, KG ${H.KG.toFixed(2)} m over the keel, rolling in ${H.periods.roll.toFixed(1)} s`);
});

test('in a gale and its sea she pitches and rolls, the spray flies off her bow and sides, and she stays upright', () => {
  const s = new Frigate({ sails: 'furled' });
  s.setFraction('foreTopsail', 1, 1);
  s.setFraction('mainTopsail', 1, 1);
  s.steer(0);
  const W = { windSpeed: 17, windDir: windDirFor(60) };
  const spec = waveSpectrum(W);
  const w = { time: 0 };
  const F = { ship: s, level: 0, floor: () => -40, seen: 0 };
  let maxRoll = 0, maxPitch = 0, impacts = 0, heave = [Infinity, -Infinity];
  for (let k = 0; k < 30 * 90; k++) {
    w.time = k / 30;
    s.step(1 / 30, { wind: { speed: W.windSpeed, dir: W.windDir }, waves: spec, t: w.time, near: false });
    if (k % 30 === 0) s.trim(0.3);
    const r = frigateSpray(w, F, 1 / 30, spec, w.time);
    impacts += r.impacts;
    if (k > 30 * 20) {
      maxRoll = Math.max(maxRoll, Math.abs(s.body.roll));
      maxPitch = Math.max(maxPitch, Math.abs(s.body.pitch));
      heave = [Math.min(heave[0], s.body.Y), Math.max(heave[1], s.body.Y)];
    }
  }
  assert.ok(maxPitch > 0.3 * D, `she pitches (${(maxPitch / D).toFixed(1)}°) in a ${spec.Hs.toFixed(1)} m sea`);
  assert.ok(heave[1] - heave[0] > 0.2, `and heaves ${(heave[1] - heave[0]).toFixed(2)} m`);
  assert.ok(maxRoll < 25 * D, `rolling at most ${(maxRoll / D).toFixed(1)}°`);
  assert.ok(impacts > 20 && (w.waveImpacts?.length ?? 0) > 0, `the seas on her: ${impacts} impacts`);
  assert.ok(w.waveImpacts.some((e) => e.kind === 'hull' || e.kind === 'bow'), 'spray off her hull');
});

test('the rigging: the weather shrouds and the sheets taut under the sails, the lee shrouds slack, every line sagging by its tension', () => {
  const s = sail(90, 40, { near: true });
  const T = s.tension;
  // the wind from starboard: the starboard (weather) main shrouds take the mast's load
  const wea = T['main.shroud.starboard.3'], lee = T['main.shroud.port.3'];
  assert.ok(wea > 3 * lee && wea > 8000, `weather shroud ${(wea / 1000).toFixed(1)} kN, lee ${(lee / 1000).toFixed(1)} kN`);
  assert.ok(T['mainTopsail.sheet.port'] > 3000, 'the topsail sheets taut');
  // the braces hold the yardarms back against the sail and the yard against its turning moment
  const br = [T['mainYard.brace.port'], T['mainYard.brace.starboard']];
  assert.ok(Math.min(...br) > 1500 && br[0] !== br[1], `the main braces: ${br.map((x) => (x / 1000).toFixed(1))} kN`);
  const sag = (id) => {
    const pts = linePointsNow(s.rig, s.lineAttach, id);
    const R = s.L.rigging.find((r) => r.id === id);
    const c = sagLine(pts, T[id], R.radius, [0, -1, 0], 9);
    const a = pts[0], b = pts[pts.length - 1];
    // the curve's farthest from the straight lead
    let m = 0;
    for (const p of c) {
      const t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1]) + (p[2] - a[2]) * (b[2] - a[2])) / ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 + (b[2] - a[2]) ** 2);
      const q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      m = Math.max(m, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
    }
    return m;
  };
  assert.ok(sag('main.shroud.port.3') > 2 * sag('main.shroud.starboard.3'), `the lee shroud sags ${sag('main.shroud.port.3').toFixed(3)} m, the weather one ${sag('main.shroud.starboard.3').toFixed(3)} m`);
  // a yard's brace goes where its yardarm has gone
  const pts = linePointsNow(s.rig, s.lineAttach, 'mainYard.brace.port');
  const Y = s.yards.mainYard;
  assert.ok(Math.abs(pts[0][0] - (Y.mastX + 0.55 * Math.cos(Y.brace) + (Y.def.length / 2 - 0.3) * Math.sin(Y.brace))) < 0.05, 'the brace on the yardarm, braced round');
});

test('the yards brace, the sails loose and furl, the yards hoist at the rates the crew haul them', () => {
  const s = new Frigate({ sails: 'furled' });
  const env = { wind: { speed: 8, dir: windDirFor(120) }, near: false };
  assert.equal(s.sails.mainTopsail.set, 0);
  assert.equal(s.yards.mainTopsailYard.y, s.yards.mainTopsailYard.def.lowered, 'furled: the topsail yard lowered on the cap');
  s.loose('mainTopsail', 1 / 20);
  s.hoist('mainTopsail', 1, 1 / 40);
  s.brace('mainTopsailYard', -0.4, 0.05);
  for (let k = 0; k < 30 * 10; k++) s.step(1 / 30, env);
  const t = s.sails.mainTopsail;
  assert.ok(Math.abs(t.set - 0.5) < 0.02 && Math.abs(t.hoist - 0.25) < 0.02, `half loosed, a quarter hoisted after 10 s (${t.set.toFixed(2)}, ${t.hoist.toFixed(2)})`);
  assert.ok(Math.abs(s.yards.mainTopsailYard.brace + 0.4) < 1e-9 && s.state.drive > 0, 'braced round');
  for (let k = 0; k < 30 * 35; k++) s.step(1 / 30, env);
  assert.equal(t.set, 1);
  assert.equal(s.yards.mainTopsailYard.y, s.yards.mainTopsailYard.def.y, 'hoisted');
  const drive = t.F[0];
  s.furl('mainTopsail', 1 / 10);
  for (let k = 0; k < 30 * 12; k++) s.step(1 / 30, env);
  assert.equal(t.set, 0);
  assert.ok(Math.abs(t.F[0]) < 1 && drive > 2000, 'furled: no force');
  // the sheet eased: a jib's clew swings out further
  assert.ok(s.sheet('jib', 3, 1));
  assert.ok(s.brace('foreYard', 2) && Math.abs(s.yards.foreYard.braceTarget - 0.61) < 1e-9, 'braced no further than the shrouds let it');
});

test('the helm: the rudder turns her; the wheel follows the rudder', () => {
  const s = sail(120, 60);
  const h0 = s.body.yaw;
  s.helm(0.7, 1);
  for (let k = 0; k < 30 * 20; k++) s.step(1 / 30, { wind: s.wind, near: false });
  // + to port: her bow swings to port (yaw falls)
  assert.ok(s.body.yaw < h0 - 10 * D, `turned ${((h0 - s.body.yaw) / D).toFixed(0)}° to port in 20 s`);
  assert.ok(Math.abs(s.rudder.angle - 35 * D) < 1e-9 && Math.abs(s.wheel - 3.5 * Math.PI) < 1e-6, 'hard over at 35°: the wheel 1¾ turns round');
});

test('the cost: cloth sails near the camera, flat ones far', () => {
  const near = sail(90, 20, { near: true });
  const far = sail(90, 20, { near: false });
  let tn = 0, tf = 0;
  for (let k = 0; k < 120; k++) {
    near.step(1 / 30, { wind: near.wind, near: true });
    tn += near.cost.total;
    far.step(1 / 30, { wind: far.wind, near: false });
    tf += far.cost.total;
  }
  tn /= 120;
  tf /= 120;
  assert.ok(tn < 6, `near: ${tn.toFixed(2)} ms a step (14 cloth sails, the hull, the rigging)`);
  assert.ok(tf < 0.6 && tf < tn / 3, `far: ${tf.toFixed(3)} ms a step`);
  // (the numbers for the docs)
  console.log(`cost: near ${tn.toFixed(2)} ms, far ${tf.toFixed(3)} ms a step`);
});

test('under bare poles in a seaway she drifts down the wind: the waves do not drive her along (her heave damped on the vertical, not along her pitching axis; her rudder hard over in the rolling cross-flow does not scull her)', () => {
  const W = { windSpeed: 9, windDir: 180 };
  const spec = waveSpectrum(W);
  for (const [hd, helm] of [[0, 0], [0, 35], [180, -35]]) {
    const s = new Frigate({ heading: hd * D, sails: 'furled' });
    s.helm(helm * D, 10);
    const env = { wind: { speed: 9, dir: 180 }, waves: spec, floor: () => -40, near: false, t: 0 };
    for (let k = 0; k < 1500; k++) {
      env.t = k * 0.2;
      s.step(0.2, env);
    }
    const p = s.state.position;
    // (the wind blows to −x: downwind she goes, at a knot or less)
    assert.ok(p[0] < 0 && Math.hypot(p[0], p[2]) < 250 && s.state.speed < 1, `heading ${hd}°, helm ${helm}°: moved (${p[0].toFixed(0)}, ${p[2].toFixed(0)}) in 5 min, ${s.state.knots.toFixed(1)} kn`);
  }
});
