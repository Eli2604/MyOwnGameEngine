import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Frigate } from '../src/ship/frigateSim.js';
import { Crew, crewNav, deckOf, inRecoilPath, aloftRoute, CREW } from '../src/ship/crew.js';
import { CREW_CLIPS, CLIP, customClipDefs } from '../src/ship/crewClips.js';
import { GUN, ventOf } from '../src/ship/guns.js';

const DT = 1 / 30;
const ENV = { wind: { speed: 6, dir: 180 }, floor: () => -10, near: false };

function make(o = {}) {
  const ship = new Frigate({});
  const crew = new Crew(ship, { size: o.size ?? 50, seed: o.seed ?? 3, pace: o.pace ?? 1 });
  const run = (sec, until, each) => {
    const n = Math.round(sec / DT);
    for (let k = 0; k < n; k++) {
      crew.step(DT);
      ship.step(DT, o.env ?? ENV);
      each?.(k);
      if (until?.()) return true;
    }
    return false;
  };
  return { ship, crew, run };
}

test('the ways aboard: every deck reaches every other (ladders between them), and a route keeps to the decks', () => {
  const nav = crewNav();
  assert.ok(nav.nodes.length > 80 && nav.nodes.length < 250, `${nav.nodes.length} nodes`);
  const decks = [...new Set(nav.nodes.map((n) => n.deck))];
  for (const d of ['gun', 'upper', 'quarterdeck', 'forecastle', 'gangway.port', 'gangway.starboard']) assert.ok(decks.includes(d), d);
  for (let i = 0; i < nav.n; i++) for (let j = 0; j < nav.n; j++) assert.ok(nav.D[i * nav.n + j] < Infinity, `${i} → ${j}`);
  // from the gun deck aft to the forecastle: up a companion ladder, then the ladder at the break
  const segs = nav.route([-15, 1.5, 1.1], [18, 6, -1.7]);
  const ladders = segs.filter((s) => s.kind === 'ladder');
  assert.ok(ladders.length >= 2, `${ladders.length} ladders on the way`);
  for (const s of segs) for (const p of [s.a, s.b]) assert.notEqual(deckOf(p), 'aloft');
  const total = segs.reduce((a, s) => a + s.len, 0);
  assert.ok(total < 60, `${total.toFixed(1)} m`);
});

test('the way aloft: up the ratlines, over the futtocks to the top, up the topmast ratlines to the yard, out along its footrope', () => {
  const ship = new Frigate({});
  const L = ship.L;
  const r = aloftRoute(L, ship.yards, 'main', 'port', { yard: 'mainTopsailYard', z: 4.2 });
  const kinds = r.segs.map((s) => s.kind);
  assert.deepEqual(kinds, ['mount', 'ratline', 'futtock', 'onto', 'mount', 'ratline', 'step', 'yard']);
  assert.ok(r.segs[1].y1 > r.segs[1].y0 + 5, 'up the lower ratlines');
  const lowerYard = aloftRoute(L, ship.yards, 'fore', 'starboard', { yard: 'foreYard', z: -5 });
  assert.deepEqual(lowerYard.segs.map((s) => s.kind), ['mount', 'ratline', 'step', 'yard'], 'the fore yard is reached from the lower ratlines');
  const tg = aloftRoute(L, ship.yards, 'main', 'port', { yard: 'mainTopgallantYard', z: 2 });
  assert.ok(tg.segs.some((s) => s.kind === 'shroud'), 'the topgallant yard: up its shrouds from the crosstrees');
});

test('set a sail: the topmen climb the ratlines to the yard and cast off the gaskets; the set rises only while the gang hauls; furled again it comes in', () => {
  const { ship, crew, run } = make();
  run(2);
  const s = ship.sails.mainTopsail;
  const Y = ship.yards.mainTopsailYard;
  const T = crew.order('setSail', 'mainTopsail');
  assert.ok(!T.done);
  let maxUp = 0, onRatlines = 0, rose = 0, roseWhileNot = 0, prev = s.set;
  const done = run(240, () => T.done, () => {
    for (const m of T.topmen ?? []) {
      maxUp = Math.max(maxUp, m.p[1]);
      if (m.aloft?.segs[m.aloft.i]?.kind === 'ratline') onRatlines++;
    }
    if (s.set > prev + 1e-9) {
      rose++;
      if (!T.hauling) roseWhileNot++;
    }
    if (T.state === 'aloft') assert.equal(s.set, 0, 'nothing sets while the topmen are aloft loosing it');
    prev = s.set;
  });
  assert.ok(done && T.ok, `set (${T.state})`);
  assert.equal(T.topmen.length, 4);
  assert.ok(onRatlines > 100, 'the topmen on the ratlines');
  assert.ok(maxUp >= Y.def.lowered - 1.4, `up to the yard (${maxUp.toFixed(1)} m; the yard at ${Y.def.lowered} m)`);
  assert.ok(T.topmen.every((m) => m.loosed), 'every gasket cast off');
  assert.ok(rose > 100 && roseWhileNot === 0, `the set rose in ${rose} steps, all of them hauling`);
  assert.equal(s.set, 1);
  assert.equal(s.hoist, 1, 'the yard hoisted');
  const states = T.history.map((h) => h.state);
  assert.deepEqual(states, ['aloft', 'haul', 'belay']);
  // the gang stopped: nothing moves
  const F = crew.order('furl', 'mainTopsail');
  let fell = 0, fellWhileNot = 0;
  prev = s.set;
  let maxF = 0;
  const done2 = run(300, () => F.done, () => {
    if (s.set < prev - 1e-9) {
      fell++;
      if (!F.hauling) fellWhileNot++;
    }
    prev = s.set;
    for (const m of F.topmen ?? []) maxF = Math.max(maxF, m.p[1]);
  });
  assert.ok(done2 && F.ok, `furled (${F.state})`);
  assert.equal(s.set, 0);
  assert.equal(s.hoist, 0, 'the yard lowered');
  assert.ok(fell > 100 && fellWhileNot === 0, 'the clewlines hauled: in only while they haul');
  assert.ok(F.topmen.every((m) => m.furled), 'the gaskets passed round the furled sail');
  assert.ok(maxF >= Y.def.lowered - 1.4, 'out on the lowered yard');
  assert.deepEqual(F.history.map((h) => h.state), ['haulUp', 'furlAloft', 'belay']);
});

test('a gang that stops hauling stops the sail', () => {
  const { ship, crew, run } = make();
  const s = ship.sails.jib;
  const T = crew.order('setSail', 'jib');
  run(120, () => s.set > 0.3);
  assert.ok(T.state === 'haul' && s.set > 0.3);
  for (const m of T.gang) m.hauling = false;
  const at = s.set;
  run(5, null, () => {
    for (const m of T.gang) m.hauling = false;
  });
  assert.equal(s.set, at, 'nobody hauling: it stands');
  run(120, () => T.done, () => {
    for (const m of T.gang) if (m.cur?.clip === CLIP.haul) m.hauling = true;
  });
  assert.ok(T.done && s.set === 1);
});

test('letting go: the pawls knocked out, the stopper off, the cable runs out with the capstan spinning backwards; weighing: it turns only while the men push, slower under tension, the anchor up to the cathead', () => {
  const { ship, crew, run } = make();
  const A = 'bower.starboard';
  const a = ship.anchors[A];
  const G = crew.order('letGo', A, { scope: 22 });
  let pawlsOutAt = null, fellAt = null, back = 0, minRate = 0;
  run(120, () => G.done, () => {
    if (!ship.capstan.pawls && pawlsOutAt == null) pawlsOutAt = crew.t;
    if (a.state === 'falling' && fellAt == null) fellAt = crew.t;
    if (ship.capstan.rate < -0.01) back++;
    minRate = Math.min(minRate, ship.capstan.rate);
  });
  assert.ok(G.done && G.ok, `let go (${G.state})`);
  assert.ok(pawlsOutAt != null && fellAt != null && pawlsOutAt < fellAt, 'the pawls out before the stopper is knocked off');
  assert.equal(a.state, 'bottom');
  assert.ok(Math.abs(a.out - 22) < 1e-6, `veered to its scope (${a.out.toFixed(1)} m)`);
  assert.ok(back > 30 && minRate < -1, `the capstan spun backwards (${minRate.toFixed(1)} rad/s)`);
  assert.equal(ship.capstan.bars, false, 'its bars out while it spins');
  run(30);
  // weigh
  const W = crew.order('weigh', A);
  const samples = [];
  let turnedIdle = 0;
  let stopped = false, stoppedAngle = 0, stopTurn = 0;
  const done = run(900, () => W.done, () => {
    if (W.state !== 'heave' && Math.abs(ship.capstan.rate) > 1e-6 && a.state !== 'stowed') turnedIdle++;
    if (W.state === 'heave') {
      samples.push([a.tension, ship.capstan.rate, W.pushing]);
      // (a breather: the men stop pushing for a moment)
      if (!stopped && a.out < 18) {
        stopped = crew.t;
        stoppedAngle = ship.capstan.angle;
      }
      if (stopped && crew.t - stopped < 3) {
        for (const B of W.bars) B.m.pushing = false;
      } else if (stopped && crew.t - stopped < 3.1) for (const B of W.bars) B.m.pushing = true;
      if (stopped && crew.t - stopped > 0.2 && crew.t - stopped < 2.9) stopTurn = Math.max(stopTurn, Math.abs(ship.capstan.angle - stoppedAngle));
    }
  });
  assert.ok(done && W.ok, `weighed (${W.state}, ${a.state})`);
  assert.equal(turnedIdle, 0, 'it turns only while they heave');
  assert.ok(stopTurn < 0.05, `nobody pushing: it stood (${stopTurn.toFixed(3)} rad)`);
  assert.ok(samples.every(([, r, n]) => r === 0 || n > 0), 'turning only with men at the bars');
  const light = samples.filter(([T, r]) => T < 3000 && r > 0).map((x) => x[1]);
  const heavy = samples.filter(([T, r]) => T > 15000 && r > 0).map((x) => x[1]);
  const avg = (l) => l.reduce((x, y) => x + y, 0) / l.length;
  assert.ok(light.length && heavy.length && avg(heavy) < avg(light) * 0.75, `slower under tension: ${avg(light).toFixed(2)} rad/s light, ${avg(heavy).toFixed(2)} heavy`);
  assert.ok(W.bars.length >= 8 && W.bars.length <= 12, `${W.bars.length} men at the bars`);
  assert.equal(a.state, 'stowed', 'at the cathead');
  assert.ok(ship.fx.some((e) => e.kind === 'catted'), 'catted');
  assert.ok(ship.capstan.clicks > 10, `the pawls clicked ${ship.capstan.clicks} times`);
  assert.equal(ship.capstan.bars, false, 'the bars unshipped');
});

/** The drill watched: each of the gun's step functions as the crew calls it (the man doing it, his props). */
function watchDrill(ship, crew, gunId) {
  const calls = [];
  for (const fn of ['openPort', 'runIn', 'sponge', 'loadCartridge', 'loadWad', 'loadShot', 'ram', 'prime', 'runOut', 'elevate', 'fire']) {
    const f = ship[fn].bind(ship);
    ship[fn] = (id, ...args) => {
      const r = f(id, ...args);
      if (id === gunId) {
        const gc = crew.guns[gunId];
        const g = ship.guns[gunId];
        const props = gc ? Object.fromEntries(Object.entries(gc.m).map(([role, m]) => [role, [...(m.pose.props ?? []), ...m.carry].map((p) => p.kind)])) : {};
        calls.push({ fn, ok: r?.ok !== false, primed: g.loaded.primed, props, args, x: g.x, t: crew.t, vent: ventOf(g) });
      }
      return r;
    };
  }
  return calls;
}

test('a gun\'s crew: the drill in order, each step with its tool in hand; fired only primed, run out, the linstock at the vent; the recoil clear of them', () => {
  const { ship, crew, run } = make({ pace: 2.5 });
  const id = 'gun.port.7';
  const calls = watchDrill(ship, crew, id);
  crew.order('beatToQuarters', 'port', { guns: 1 });
  const gc = () => crew.guns[id];
  assert.ok(run(120, () => gc()?.state === 'ready'), 'ready');
  const order = calls.filter((c) => c.ok).map((c) => c.fn);
  assert.deepEqual(order, ['openPort', 'runIn', 'sponge', 'loadCartridge', 'loadWad', 'loadShot', 'ram', 'prime', 'runOut', 'elevate']);
  const by = Object.fromEntries(calls.map((c) => [c.fn, c]));
  assert.ok(by.sponge.props.sponger.includes('sponge'), 'the sponge in the sponger\'s hands');
  assert.ok(by.loadCartridge.props.loader.includes('cartridge'), 'the cartridge in the loader\'s');
  assert.ok(by.loadShot.props.loader.includes('ball'), 'the ball');
  assert.ok(by.ram.props.sponger.includes('rammer'), 'the rammer');
  assert.ok(by.prime.props.captain.some((k) => k === 'pricker' || k === 'horn'), 'the pricker and horn');
  assert.ok(by.prime.props.captain.includes('linstock') || gc().m.captain.carry.some((p) => p.kind === 'linstock'), 'the captain has his linstock');
  // waits for the order
  run(10);
  assert.equal(ship.guns[id].fired, 0, 'no order: no shot');
  const g = ship.guns[id];
  crew.order('fire', 'port');
  let maxRecoil = 0;
  run(10, () => gc().state === 'sponge', () => (maxRecoil = Math.max(maxRecoil, g.x)));
  const f = calls.find((c) => c.fn === 'fire' && c.ok);
  assert.ok(f, 'fired');
  assert.ok(f.primed && f.x <= 0.08, 'primed and run out when the match went to the vent');
  const ls = f.args[0];
  const vent = f.vent;
  const d = Math.hypot(ls.at[0] - vent[0], ls.at[1] - vent[1], ls.at[2] - vent[2]);
  assert.ok(ls.lit && ls.by === gc().m.captain.id && d <= GUN.touch, `the captain's lit match ${d.toFixed(2)} m from the vent`);
  assert.equal(g.fired, 1);
  assert.ok(maxRecoil > 1.0 && maxRecoil < g.def.recoil + 0.1, `recoiled ${maxRecoil.toFixed(2)} m, held by the breeching`);
  assert.equal(crew.men.filter((m) => m.hurt).length, 0, 'nobody in its way');
  assert.ok(ship.fx.some((e) => e.kind === 'muzzle' && e.gun === id), 'the shot');
});

test('the captain will not fire with a man in the recoil path; forced, the man is struck', () => {
  const { ship, crew, run } = make({ pace: 3 });
  const id = 'gun.starboard.7';
  crew.order('beatToQuarters', 'starboard', { guns: 1 });
  assert.ok(run(120, () => crew.guns[id]?.state === 'ready'));
  const G = ship.L.guns.find((q) => q.id === id);
  const g = ship.guns[id];
  // a man idling straight behind the gun
  const fool = crew.men.find((m) => !m.task && !m.aloft);
  const spot = [G.at[0], G.at[1], G.carriage.rear[2] - G.axis[2] * 0.9];
  assert.ok(inRecoilPath(G, g, spot));
  const pin = () => {
    fool.p = spot.slice();
    fool.plan = [{ k: 'wait', until: () => false }];
    fool.cur = null;
  };
  pin();
  crew.order('fire', 'starboard');
  run(3, null, () => {});
  // (he was told to stand clear: he moved, and then it fired)
  const gc = crew.guns[id];
  assert.ok(gc.log.some((l) => /stand clear/.test(l.text ?? '')), 'stand clear');
  run(5, () => g.fired > 0);
  assert.ok(!fool.hurt, 'he stood clear before it fired');
  // again, forced, with him held in the way
  assert.ok(run(60, () => gc.state === 'ready'));
  crew.fireOrder('starboard', { force: true });
  let held = 0;
  run(5, () => g.fired > 1, () => {
    if (!fool.hurt) {
      pin();
      held++;
    }
  });
  assert.equal(g.fired, 2);
  run(0.2);
  assert.ok(fool.hurt && fool.hurt.by === id, 'struck by the recoil');
  run(1);
  assert.equal(fool.pose.kind, 'down');
});

test('a broadside: a side\'s guns manned, loaded and run out by trained crews within three minutes, then all fire together on the order', () => {
  const { ship, crew, run } = make({ size: 60, pace: 1 });
  crew.order('beatToQuarters', 'starboard');
  const crews = () => Object.values(crew.guns);
  const ok = run(240, () => crews().length && crews().every((c) => c.state === 'ready'));
  const tReady = crew.t;
  assert.ok(ok, `ready (${crews().map((c) => c.state).join(' ')})`);
  assert.ok(crews().length >= 13, `${crews().length} guns manned`);
  for (let k = 1; k <= 13; k++) assert.ok(crew.guns[`gun.starboard.${k}`], `the gun deck's gun ${k} manned`);
  assert.ok(tReady < 180, `ready in ${tReady.toFixed(0)} s`);
  crew.order('fire', 'starboard');
  const t0 = crew.t;
  const guns = crews().map((c) => ship.guns[c.gun]);
  run(5, () => guns.every((g) => g.fired > 0));
  const spread = crew.t - t0;
  assert.ok(guns.every((g) => g.fired === 1), 'every gun fired once');
  assert.ok(spread < 3, `within ${spread.toFixed(1)} s`);
  assert.equal(crew.men.filter((m) => m.hurt).length, 0);
  const shots = ship.fx.filter((e) => e.kind === 'muzzle');
  assert.equal(shots.length, crews().length);
  // and reloaded for the next: a trained crew, a minute and a half or so
  const ok2 = run(150, () => crews().every((c) => c.state === 'ready'));
  const cycle = crew.t - t0;
  assert.ok(ok2 && cycle > 60 && cycle < 120, `reloaded in ${cycle.toFixed(0)} s`);
});

test('the cost: a crew of 60 stepped at work costs well under a millisecond a step', () => {
  const { crew, run } = make({ size: 60 });
  crew.order('beatToQuarters', 'port', { guns: 6 });
  crew.order('setSail', 'foreTopsail');
  crew.order('setSail', 'jib');
  let worst = 0, sum = 0, n = 0;
  run(60, null, () => {
    sum += crew.cost.step;
    worst = Math.max(worst, crew.cost.step);
    n++;
  });
  const avg = sum / n;
  assert.ok(avg < 0.5, `${avg.toFixed(3)} ms a step on average`);
  assert.ok(worst < 20, `worst ${worst.toFixed(2)} ms`);
});

test('the clips: every crew clip is a custom clip in the Ship group, the acts the logic uses among its events', () => {
  const defs = customClipDefs();
  assert.equal(defs.length, Object.keys(CREW_CLIPS).length);
  for (const d of defs) {
    assert.ok(d.id.startsWith('c_ship') && d.group === 'Ship' && d.length > 0);
    for (const e of d.events) assert.equal(e.type, 'sound');
  }
  const acts = defs.flatMap((d) => d.events.map((e) => e.sound));
  for (const a of ['sponge', 'load', 'ram', 'prime', 'fire', 'strike', 'gasketsOff', 'gasketsPassed', 'barShipped', 'elevate']) assert.ok(acts.includes(a), a);
  assert.ok(CREW.pushF > 0);
});
