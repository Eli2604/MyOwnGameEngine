// The flare gun (sim/signalFlares.js): a star rising, its parachute at the top, falling slowly
// with the wind while it burns; its light for the AI's eyes; heat and ignition where it lands
// still burning; a signal flare seen by friendly teams (who come) and by the enemy (who look);
// an illumination flare lighting the ground at night; the teams' own decisions to fire one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fireFlare, stepSignalFlares, considerFlares, flareLight, hasFlare, FLARE } from '../src/sim/signalFlares.js';
import { beamsIn, lightAt } from '../src/ai/perception.js';

const DT = 1 / 30;
/** A stand-in for a team (what the flares read of ai/squad.js). */
function team(unit, side, men, o = {}) {
  const sq = {
    unit, side, time: 0, said: [], orders: [], looks: [], threat: o.threat ?? null, seen: o.seen ?? [],
    host: { side, dark: () => !!o.dark, visibility: () => o.vis ?? 600, sightLine: (a, b) => ({ clear: !(o.blind?.(a, b) ?? false) }) },
    members: () => men, radioMan: () => men[0],
    say: (m, text, kind) => sq.said.push({ text, kind }),
    applyOrder: (ord) => sq.orders.push(ord),
    investigate: (p, why) => sq.looks.push({ p, why }),
  };
  return sq;
}
const man = (p, side, extra = {}) => ({ p: p.slice(), yaw: 0, side, health: 100, ...extra });
function scene(squads, { wind = 0, ignite = null } = {}) {
  const w = { time: 0, events: [], noises: [], enemies: squads.flatMap((s) => s.members()) };
  const lit = [];
  const sim = { world: w, squads, weather: { windSpeed: wind, windDir: 0 }, ignite: ignite ?? ((p, r, m, dry) => (lit.push({ p: p.slice(), r, dry, t: w.time }), 1)) };
  const run = (secs, each) => {
    for (let k = 0; k < secs / DT; k++) {
      w.time += DT;
      for (const s of squads) s.time = w.time;
      stepSignalFlares(sim, DT);
      if (each?.(w.time) === true) return;
    }
  };
  return { sim, w, lit, run };
}

test('a signal flare: a red star up from his raised hand, lit, its parachute at the top, then falling slowly and drifting with the wind while it burns', () => {
  const m = man([50, 0, 50], 'blue', { flares: 2 });
  const A = team('Alpha', 'blue', [m]);
  const { sim, w, run } = scene([A], { wind: 5 });
  const F = fireFlare(sim, m, { kind: 'signal', colour: 'red' });
  assert.ok(F);
  assert.equal(m.flares, 1, 'a cartridge spent');
  assert.equal(F.colour, 'red');
  assert.ok(F.p[1] > 2 && F.v[1] > 40, 'up from the gun held over his head');
  assert.ok(w.noises.some((n) => n.kind === 'flare'), 'the shot is heard');
  let peak = 0, chuteAt = null, litAt = null, fall = [], drift0 = null;
  run(FLARE.signal.burn + 2, (t) => {
    peak = Math.max(peak, F.p[1]);
    if (F.burning && litAt == null) litAt = t;
    if (F.chute && chuteAt == null) (chuteAt = t), (drift0 = F.p[0]);
    if (F.chute && !F.landed && t > chuteAt + 3) fall.push(-F.v[1]);
  });
  assert.ok(litAt < 0.5, 'lit just out of the barrel');
  assert.ok(peak > 45 && peak < 110, `it rose ${peak.toFixed(0)} m`);
  assert.ok(chuteAt > 1.5 && chuteAt < 6, `the parachute at the top (${chuteAt.toFixed(1)} s)`);
  const vf = fall.reduce((a, b) => a + b, 0) / fall.length;
  assert.ok(Math.abs(vf - FLARE.signal.fall) < 0.3, `falling at ${vf.toFixed(1)} m/s under it`);
  assert.ok(F.p[0] - drift0 > 12, `drifting downwind (${(F.p[0] - drift0).toFixed(0)} m)`);
  assert.ok(F.spent && !F.burning, 'burnt out');
  assert.ok(w.events.some((e) => e.type === 'flareFired') && w.events.some((e) => e.type === 'flareChute') && w.events.some((e) => e.type === 'flareOut'));
  assert.equal(fireFlare(sim, man([0, 0, 0], 'blue')), null, 'no flare gun: none');
  assert.ok(!hasFlare(man([0, 0, 0], 'blue', { flares: 2, outfit: { id: 'knight' } })), 'a knight has none');
});

test('its light: nothing before it is lit; under it the ground is lit for the AI\'s eyes (a beam in beamsIn), less far off, nothing beyond its range; gone when it has burnt out', () => {
  const m = man([50, 0, 50], 'blue', { illumFlares: 1 });
  const A = team('Alpha', 'blue', [m]);
  const { sim, w, run } = scene([A]);
  const F = fireFlare(sim, m, { kind: 'illum' });
  assert.equal(F.colour, 'white');
  assert.equal(flareLight(w, [50, 0, 50]), 0, 'not lit yet');
  run(8);
  assert.ok(F.burning && F.chute && F.p[1] > 50, `hanging at ${F.p[1].toFixed(0)} m`);
  const under = [F.p[0], 0, F.p[2]], off = [F.p[0] + 120, 0, F.p[2]], far = [F.p[0] + 400, 0, F.p[2]];
  const beams = beamsIn(w);
  assert.equal(beams.length, 1, 'a beam for the eyes of the AI');
  assert.ok(lightAt(beams, under) > 0.4, `the ground under it is lit (${lightAt(beams, under).toFixed(2)})`);
  assert.ok(lightAt(beams, off) < lightAt(beams, under) && lightAt(beams, off) > 0.05, 'less at 120 m');
  assert.equal(lightAt(beams, far), 0, 'nothing at 400 m');
  assert.ok(flareLight(w, under) > flareLight(w, off) && flareLight(w, far) === 0);
  const y0 = F.p[1];
  run(5);
  assert.ok(F.p[1] < y0 - 8 && F.beam.from === F.p, 'the light moves with it as it comes down');
  run(FLARE.illum.burn);
  assert.equal(beamsIn(w).length, 0, 'burnt out: dark again');
});

test('landing still burning: a source of ignition where it lies, until it has burnt out', () => {
  const m = man([50, 0, 50], 'blue', { flares: 1 });
  const A = team('Alpha', 'blue', [m]);
  const { sim, w, lit, run } = scene([A]);
  // fired low and flat: it comes down long before it has burnt out
  const F = fireFlare(sim, m, { kind: 'signal', dir: [1, 0.35, 0] });
  run(FLARE.signal.burn + 3);
  const land = w.events.find((e) => e.type === 'flareLanded');
  assert.ok(land && land.burning, 'it landed burning');
  assert.ok(land.pos[0] > 70, `well down range (x ${land.pos[0].toFixed(0)})`);
  assert.ok(lit.length >= 5, `it set light to what lay there, again and again (${lit.length})`);
  assert.ok(lit.every((l) => Math.hypot(l.p[0] - land.pos[0], l.p[2] - land.pos[2]) < 0.1 && l.r < 0.6 && l.dry === true), 'where it lies, a small radius, only what is dry');
  const last = lit[lit.length - 1].t;
  assert.ok(last < FLARE.signal.lit + FLARE.signal.burn + 0.6, 'not after it has burnt out');
  assert.ok(F.out, 'and it is gone');
  // one that burns out in the air sets nothing alight
  const B = scene([team('Alpha', 'blue', [man([50, 0, 50], 'blue', { flares: 1 })])]);
  fireFlare(B.sim, B.sim.squads[0].members()[0], { kind: 'signal' });
  B.run(FLARE.signal.burn + 30);
  assert.equal(B.lit.length, 0);
});

test('seen and answered: a friendly team that sees the star comes to where it went up and says so; a friendly team in a fight of its own does not; the enemy sees it too and goes to look; a team with no sight of it does nothing', () => {
  const caller = man([100, 0, 100], 'blue', { flares: 1 });
  const A = team('Alpha', 'blue', [caller]);
  const B = team('Bravo', 'blue', [man([300, 0, 100], 'blue')]);
  const foe = man([120, 0, 420], 'red');
  const C = team('Charlie', 'blue', [man([100, 0, 300], 'blue')], { threat: [110, 0, 320], seen: [foe] });
  const R = team('Red', 'red', [man([100, 0, 400], 'red')]);
  const blind = team('Delta', 'blue', [man([200, 0, 200], 'blue')], { blind: () => true }); // (in a cellar)
  const { sim, w, run } = scene([A, B, C, R, blind]);
  fireFlare(sim, caller, { kind: 'signal', colour: 'red', sq: A });
  run(6);
  assert.deepEqual(B.orders, [{ kind: 'flank', to: [100, 0, 100] }], 'Bravo is sent to where it went up');
  assert.match(B.said[0].text, /^Bravo: red flare, 200 metres west, moving to it$/);
  assert.equal(C.orders.length, 0, 'Charlie, in contact, stays');
  assert.match(C.said[0].text, /in contact, cannot move$/);
  assert.equal(R.looks.length, 1, 'the enemy goes to look');
  assert.deepEqual(R.looks[0].p, [100, 0, 100]);
  assert.equal(blind.orders.length + blind.said.length, 0, 'no sight of it: nothing');
  assert.equal(A.orders.length, 0, 'its own team is not called by it');
  const ev = w.events.filter((e) => e.type === 'flareSeen');
  assert.deepEqual(ev.map((e) => [e.name, e.answer]).sort(), [['Bravo', 'coming'], ['Charlie', 'engaged'], ['Red', 'investigating']]);
  run(20);
  assert.equal(B.orders.length, 1, 'once');
  // by day in thick fog it is not seen from far off
  const fogB = team('Bravo', 'blue', [man([700, 0, 100], 'blue')], { vis: 60 });
  const c2 = man([100, 0, 100], 'blue', { flares: 1 });
  const S2 = scene([team('Alpha', 'blue', [c2]), fogB]);
  fireFlare(S2.sim, c2, { kind: 'signal' });
  S2.run(10);
  assert.equal(fogB.orders.length, 0, 'lost in the fog');
});

test('the teams\' own flares: for help when half the team is down in a fight, or with no radio; light over the enemy at night when he is known but not seen', () => {
  // a fight, two of four down: the leader fires a red star, once
  const foe = man([60, 0, 20], 'red');
  const cmd = man([20, 0, 20], 'blue', { squad: 'CMD', flares: 2, illumFlares: 2, lastHitT: 0 });
  const men = [cmd, man([21, 0, 21], 'blue'), man([22, 0, 20], 'blue', { dead: true }), man([19, 0, 22], 'blue', { down: true })];
  const A = team('Alpha', 'blue', men, { threat: [60, 0, 20], seen: [foe] });
  const { sim, w, run } = scene([A]);
  run(3, () => considerFlares(sim, [A]));
  const fired = w.events.filter((e) => e.type === 'flareFired');
  assert.equal(fired.length, 1, 'one star for help');
  assert.equal(fired[0].colour, 'red');
  assert.equal(cmd.flares, 1);
  // a full-strength team with its radio does not
  const B = team('Bravo', 'blue', [man([20, 0, 20], 'blue', { flares: 2, lastHitT: 0 }), man([21, 0, 21], 'blue')], { threat: [60, 0, 20], seen: [foe] });
  const S2 = scene([B]);
  S2.run(3, () => considerFlares(S2.sim, [B]));
  assert.equal(S2.w.events.filter((e) => e.type === 'flareFired').length, 0);
  // the same team with its sets shot: the flare is its call
  for (const m of B.members()) m.radioBroken = true;
  S2.run(2, () => considerFlares(S2.sim, [B]));
  assert.equal(S2.w.events.filter((e) => e.type === 'flareFired').length, 1, 'no radio: a flare');
  // at night, the enemy known and not seen: an illumination flare towards him, one at a time
  const lead = man([20, 0, 20], 'blue', { squad: 'CMD', illumFlares: 2 });
  const N = team('Alpha', 'blue', [lead, man([21, 0, 21], 'blue')], { threat: [90, 0, 20], seen: [], dark: true });
  const S3 = scene([N]);
  S3.run(12, () => considerFlares(S3.sim, [N]));
  const il = S3.w.events.filter((e) => e.type === 'flareFired');
  assert.equal(il.length, 1, 'one illumination flare up');
  assert.equal(il[0].kind, 'illum');
  const F = S3.w.signalFlares[0];
  assert.ok(F.p[0] > 45 && F.p[0] < 140, `hanging towards the enemy (x ${F.p[0].toFixed(0)})`);
  assert.ok(flareLight(S3.w, [90, 0, 20]) > 0.3, 'the ground where he is known to be is lit');
  // by day: none
  const D = team('Alpha', 'blue', [man([20, 0, 20], 'blue', { illumFlares: 2 })], { threat: [90, 0, 20], seen: [] });
  const S4 = scene([D]);
  S4.run(4, () => considerFlares(S4.sim, [D]));
  assert.equal(S4.w.events.length, 0);
});
