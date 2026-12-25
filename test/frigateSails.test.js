import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Frigate } from '../src/vehicles/ship/frigateSim.js';
import { frigateSpray } from '../src/vehicles/ship/frigateWorld.js';
import { waveSpectrum } from '../src/sim/buoyancy.js';
import { linePointsNow, sagLine } from '../src/vehicles/ship/rigging.js';
import { sailNetTier } from '../src/vehicles/ship/sails.js';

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
  const P = top.cloth.P, G = top.cloth.n, h = G >> 1;
  const mid = (h * G + h) * 3;
  const head = (0 * G + h) * 3;
  assert.ok(P[mid + 2] > P[head + 2] + 0.5, `its middle ${(P[mid + 2] - P[head + 2]).toFixed(2)} m to port of its head`);
  // a jib with the wind abeam: its clew blown out to leeward, the sheet holding it
  const jib = s.sails.jib;
  const jc = jib.cloth.n ** 2 - 1;
  const cl = jib.cloth.P.slice(jc * 3, jc * 3 + 3);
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
      const G = s.sails.jib.cloth.n, h = G >> 1;
      z.push(s.sails.jib.cloth.P[(h * G + h) * 3 + 2]);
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

// ------------------------------------------------------------------ the sails on the one line solver (PLAN3 FG)

test('her sails are nets of the one line solver; the force on her is the same whether they are stepped, swaying or not there', () => {
  const run = (cloth) => {
    const s = new Frigate({ sails: 'set' });
    s.steer(0);
    const env = { wind: { speed: 12, dir: windDirFor(90) }, cloth };
    for (let k = 0; k < 30 * 30; k++) {
      s.step(1 / 30, env);
      if (k % 30 === 0) s.trim(0.3);
    }
    return s;
  };
  const sim = run('sim'), sway = run('sway'), still = run('still');
  const net = sim.sails.mainTopsail.net;
  assert.ok(net && net.type === 'cloth' && net.cols === 8 && net.rows === 8 && net.force, 'a cloth of sim/lines.js with the wind as its outer force');
  assert.equal(sim.sails.mainTopsail.cloth.P, net.x, 'its points are the net`s');
  assert.ok(net._moved > 100 && sim.sails.mainTopsail.belly > 1, 'stepped: it bellies');
  assert.ok(sway.sails.mainTopsail.net && sway.sails.mainTopsail.lod === 'sway' && sway.sails.mainTopsail.net._fill && sway.sails.mainTopsail.belly === 0, 'swaying: a net laid as it fills, not stepped');
  assert.equal(still.sails.mainTopsail.net, null, 'far off: no net');
  for (const k of ['drive', 'side', 'heel', 'speed']) {
    assert.equal(sim.state[k], still.state[k], `${k} the same stepped or not`);
    assert.equal(sway.state[k], still.state[k], `${k} the same swaying`);
  }
  // the fleet's budget: the points left go to the sails in turn, the rest sway
  const s = new Frigate({ sails: 'set' });
  const budget = { points: sailNetTier().grid ** 2 * 5 };
  s.step(1 / 30, { wind: { speed: 10, dir: windDirFor(90) }, cloth: 'sim', clothBudget: budget });
  const lods = Object.values(s.sails).map((q) => q.lod);
  assert.equal(lods.filter((l) => l === 'sim').length, 5, 'five sails stepped');
  assert.equal(lods.filter((l) => l === 'sway').length, lods.length - 5, 'the others sway');
  assert.equal(budget.points, 0);
});

test('a round holes a sail; a blade slits it; a torn sail drives less', async () => {
  const { shotThroughSails, bladeThroughSails } = await import('../src/vehicles/ship/sails.js');
  const { s, env } = heldShip(90);
  s.braceAll(-0.5, 10);
  for (let k = 0; k < 30 * 10; k++) s.step(1 / 30, env);
  const top = s.sails.mainTopsail, net = top.net;
  const G = net.cols, h = G >> 1;
  const at = (i, j) => [0, 1, 2].map((q) => net.x[(j * G + i) * 3 + q]);
  const mid = at(h - 1, h - 1).map((v, q) => (v + at(h, h)[q]) / 2);
  const F0 = Math.hypot(top.F[0], top.F[2]);
  // a ball along her length through the middle of the main topsail
  const hit = shotThroughSails(s.sails, [mid[0] - 1.5, mid[1], mid[2] + 0.2], [mid[0] + 1.5, mid[1], mid[2] + 0.2], 0.08);
  assert.deepEqual(hit, ['mainTopsail'], 'through the main topsail');
  assert.equal(net.holes.length, 1, 'a hole kept in its grid');
  assert.ok(net.holes[0].r === 0.08 && Math.floor(net.holes[0].i) === 3 && Math.floor(net.holes[0].j) === 3, 'where it went through');
  assert.ok(net.dmg[3 + 3 * 7] > 0.5, 'the threads round it weakened');
  for (let k = 0; k < 60; k++) s.step(1 / 30, env);
  assert.ok(Math.abs(Math.hypot(top.F[0], top.F[2]) - F0) < 0.05 * F0, 'a hole alone: it draws as before');
  // a cutlass drawn across it: a slit, the threads it crosses parted
  const a = at(2, 5), b = at(5, 5);
  const cut = bladeThroughSails(s.sails, [a[0] - 1, a[1] + 0.9, a[2]], [a[0] + 1, a[1] + 0.9, a[2]], [b[0] - 1, b[1] + 0.9, b[2]], [b[0] + 1, b[1] + 0.9, b[2]]);
  assert.ok(cut >= 3, `${cut} threads cut`);
  assert.ok(top.torn > 0.02 && top.torn < 0.3, `torn ${top.torn.toFixed(2)}`);
  s.step(1 / 30, env);
  const F1 = Math.hypot(top.F[0], top.F[2]);
  assert.ok(F1 < F0 * (1 - 0.3 * top.torn) && F1 > 0.5 * F0, `it drives less: ${(F1 / 1000).toFixed(1)} of ${(F0 / 1000).toFixed(1)} kN`);
  // torn by shot far off (no net), then seen near: its net as torn; mended: a new one
  const far = new Frigate({ sails: 'set' });
  far.hold = { x: 0, z: 0, yaw: 0, period: 6 };
  far.sails.foreTopsail.torn = 0.5;
  far.step(1 / 30, { wind: env.wind, cloth: 'still' });
  far.step(1 / 30, { wind: env.wind, cloth: 'sim' });
  const fn = far.sails.foreTopsail.net;
  assert.ok(fn.gone >= 30 && Math.abs(far.sails.foreTopsail.torn - 0.5) < 0.02, `its net torn to match (${fn.gone} threads)`);
  far.sails.foreTopsail.torn = 0;
  far.step(1 / 30, { wind: env.wind, cloth: 'sim' });
  assert.ok(far.sails.foreTopsail.net !== fn && !far.sails.foreTopsail.net.gone, 'mended: a whole net');
});

test('a gale tears a weak sail to rags and leaves a sound one whole; wet canvas is heavier', () => {
  const { s, env } = heldShip(90, 22);
  s.braceAll(-0.5, 10);
  s.sails.mainTopsail.strength = 0.15; // (old, rotten canvas)
  for (let k = 0; k < 30 * 20; k++) s.step(1 / 30, env);
  const weak = s.sails.mainTopsail, sound = s.sails.foreTopsail;
  assert.ok(weak.torn > 0.3 && weak.rips > 0 && weak.net.gone > 20, `the weak topsail torn ${(weak.torn * 100).toFixed(0)} % (${weak.net.gone} threads)`);
  assert.ok(!(sound.torn > 0) && !sound.net.gone, 'the sound one whole');
  for (const q of Object.values(s.sails)) if (q !== weak) assert.ok(!(q.torn > 0), `the ${q.id} whole in 22 m/s`);
  assert.ok(Math.hypot(weak.F[0], weak.F[2]) < 0.7 * Math.hypot(sound.F[0], sound.F[2]), 'and it drives less than the smaller fore topsail');
  // rain: her canvas takes up water, its net weighs more
  const w = heldShip(90, 8);
  for (let k = 0; k < 30 * 60; k++) w.s.step(1 / 30, { ...w.env, rain: 1 });
  const q = w.s.sails.mainCourse;
  assert.ok(q.wet > 0.3 && q.net.wetNow === q.wet, `wet ${q.wet.toFixed(2)} of its weight`);
  for (let k = 0; k < 30 * 30; k++) w.s.step(1 / 30, w.env);
  assert.ok(q.wet < 0.5 && q.wet > 0, 'drying in the wind');
});

test('furled a sail has no net, reefed a smaller one; a sheet gone, it flogs; she heels and its cloth hangs by her frame', () => {
  const { s, env } = heldShip(120, 10);
  for (let k = 0; k < 30 * 5; k++) s.step(1 / 30, env);
  const t = s.sails.mainTopsail;
  const full = t.area;
  s.setFraction('mainTopsail', 0.5, 1);
  for (let k = 0; k < 30 * 5; k++) s.step(1 / 30, env);
  assert.ok(t.net && t.area < 0.8 * full && t.area > 0.3 * full, `clewed half up: ${t.area.toFixed(0)} of ${full.toFixed(0)} m²`);
  const G = t.net.cols, h = (G >> 1) - 1;
  const foot = t.net.x[((G - 1) * G + h) * 3 + 1], head = t.net.x[h * 3 + 1];
  assert.ok(head - foot < 0.75 * 11.4, `its foot hauled up (${(head - foot).toFixed(1)} m of cloth down)`);
  s.furl('mainTopsail', 1);
  for (let k = 0; k < 30 * 3; k++) s.step(1 / 30, env);
  assert.ok(!t.net && !t.cloth && t.F[0] === 0, 'furled: no net, no force');
  s.loose('mainTopsail', 1);
  s.hoist('mainTopsail', 1, 1);
  for (let k = 0; k < 30 * 4; k++) s.step(1 / 30, env);
  assert.ok(t.net && t.belly !== 0, 'loosed again: a new net');
  // the jib's sheet gone: its clew flies
  const j = s.sails.jib;
  const clew = () => j.net.x.slice((j.net.n - 1) * 3, j.net.n * 3);
  const held = clew();
  j.flogging = true;
  let far = 0;
  for (let k = 0; k < 30 * 6; k++) {
    s.step(1 / 30, env);
    const c = clew();
    far = Math.max(far, Math.hypot(c[0] - held[0], c[1] - held[1], c[2] - held[2]));
  }
  assert.ok(far > 2, `the clew flies ${far.toFixed(1)} m from where its sheet held it`);
  // becalmed and heeled: the cloth hangs down by gravity as her frame has it
  const c = new Frigate({ sails: 'set' });
  c.hold = { x: 0, z: 0, yaw: 0, period: 6 };
  const sp = c.sails.jib;
  for (let k = 0; k < 30 * 8; k++) {
    c.body.roll = 0.35;
    c.body.wx = 0;
    c.step(1 / 30, { wind: { speed: 0, dir: 0 }, near: true });
  }
  const z = sp.net.x[(sp.net.n - 1) * 3 + 2];
  assert.ok(Math.abs(z) > 0.3, `heeled 20°, the jib's clew hangs ${z.toFixed(2)} m to her low side of its stay, in her frame`);
});
