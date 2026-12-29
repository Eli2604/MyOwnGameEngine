import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Frigate } from '../src/vehicles/ship/frigateSim.js';
import { Crew, crewNav, deckOf, inRecoilPath, aloftRoute, CREW } from '../src/ai/crews/crew.js';
import { CREW_CLIPS, CLIP, customClipDefs } from '../src/ai/crews/crewClips.js';
import { GUN, ventOf } from '../src/vehicles/ship/cannon.js';
import { budgetNow, PARALLEL_SLACK } from './costBudget.js';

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
  // (the best of rounds: a loaded machine, the full suite in parallel, only ever slows one; test/costBudget.js)
  let avg = Infinity, over = Infinity, n = 0;
  for (let r = 0; r < 3; r++) {
    let sum = 0, hot = 0, k = 0;
    run(60, null, () => {
      sum += crew.cost.step;
      if (crew.cost.step > 10) hot++;
      k++;
    });
    avg = Math.min(avg, sum / k);
    over = Math.min(over, hot);
    n = k;
  }
  const avgBudget = budgetNow(0.5 * PARALLEL_SLACK);
  assert.ok(avg < avgBudget, `${avg.toFixed(3)} ms a step on average (budget ${avgBudget.toFixed(2)}: 0.5 × ${PARALLEL_SLACK} for the suite's parallel load, ×${(avgBudget / 0.5).toFixed(2)} the idle machine's)`);
  // (a single step over 10 ms is a pause of the machine, not the crew; a real regression shows in the average too)
  assert.ok(over <= 2, `${over} of ${n} steps over 10 ms`);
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

test('the seaman\'s body: the sculpt bare (no shemagh, ear cups, glasses, beard; his ears and eyes, his hands bare), the soldier as he was', async () => {
  const { loadOperatorAssets, loadSailorAssets, OperatorFigure } = await import('../src/operator/rig.js');
  // (the sculpt in node, sync, at its coarsest; its flash's texture drawn on a canvas that does nothing)
  const doc = globalThis.document;
  const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }) });
  globalThis.document ??= { createElement: () => ({ getContext: () => ctx }) };
  let A, S;
  try {
    A = await loadOperatorAssets({ lod: 'low', sync: true });
    S = await loadSailorAssets({ lod: 'low', sync: true });
  } finally {
    globalThis.document = doc;
  }
  const ids = (g) => new Set(g.attributes.aId.array);
  // the soldier: the shemagh on his body; the ear cups and the beard on his face; gloves (his sunglasses,
  // the lenses' 7, are out of the sculpt since GU, FEAT-198: a library object he wears, operator/kitGear.js wearDefaultFace)
  assert.ok(ids(A.person[0]).has(9), 'his shemagh');
  for (const id of [2, 8]) assert.ok(ids(A.person[2]).has(id), `his face's ${id}`);
  assert.ok(!ids(A.person[2]).has(7), 'his sunglasses not in his sculpt (worn as an object)');
  assert.ok(ids(A.person[3]).has(4), 'his gloves');
  // the seaman: none of it; skin, hair and eyes on his head, bare hands; the legs the same
  assert.ok(!ids(S.person[0]).has(9), 'no shemagh');
  const face = ids(S.person[2]);
  for (const id of [2, 5, 7, 8]) assert.ok(!face.has(id), `no ${id} on his face`);
  for (const id of [1, 16, 19]) assert.ok(face.has(id), `his ${id}`);
  assert.ok(!ids(S.person[3]).has(4) && ids(S.person[3]).has(1), 'bare hands');
  // (the legs his own: the boots shrink-wrapped onto bare feet, operator/rig.js bareFeet; the soldier's untouched)
  assert.ok(S.person[1] !== A.person[1] && S.person[1].attributes.position.count === A.person[1].attributes.position.count, 'his legs: bare feet (the soldier keeps his boots)');
  // (his bare hands their own sculpt, not the gloves recoloured: FEAT-284 WP-HANDS2, sculpt.js handsBare; skin only, no
  // glove's knuckle pad (12))
  assert.ok(S.person[3] !== A.person[3] && S.person[3].userData.digitsRigid, 'his own bare hands');
  assert.deepEqual([...ids(S.person[3])], [1], 'skin only on his hands');
  // closed and no dearer: every edge of the bare face in two triangles; fewer triangles than the soldier's
  const edges = new Map(), I = S.person[2].index.array;
  for (let t = 0; t < I.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = I[t + e], b = I[t + ((e + 1) % 3)], k = a < b ? `${a},${b}` : `${b},${a}`;
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
  const open = [...edges.values()].filter((n) => n !== 2).length;
  assert.ok(open / edges.size < 0.002, `the bare head closed (${open} open edges of ${edges.size})`);
  const tris = (P) => P.reduce((s, g) => s + g.index.count / 3, 0);
  assert.ok(tris(S.person) < tris(A.person), `${tris(S.person)} < ${tris(A.person)}`);
  // the operator's other parts shared; a figure built on it
  assert.equal(S.rifle, A.rifle);
  const fig = new OperatorFigure(S, { zones: false, loadout: 'unarmed' });
  fig.setOutfit({ id: 'sailor', cloth: [0.9, 0.9, 0.88], mix: 1, hat: 'knit', skin: 'tan', barefoot: true });
  fig.update(1 / 30);
  assert.equal(fig.group.getObjectByName('person').children[0].geometry, S.person[0]);
});

test('the far crew: the seaman\'s stand-in (shirt, breeches, bare calves or stockings, kerchief, the hat\'s brim) in his colours, about as cheap as the plain one', async () => {
  const { CrowdFigures, crowdFigureGeometry, sailorFigureGeometry, FIG_FLAG } = await import('../src/render/crowdFigures.js');
  const { CrewDrawing } = await import('../src/render/frigateCrew.js');
  const plain = crowdFigureGeometry(), sail = sailorFigureGeometry();
  assert.ok(sail.index.count / 3 < (plain.index.count / 3) * 1.5, `${sail.index.count / 3} triangles`);
  const zones = new Set(sail.attributes.aZone.array), parts = new Set(sail.attributes.aPart.array);
  for (const z of [0, 1, 2, 3, 5, 6, 7]) assert.ok(zones.has(z), `zone ${z}`);
  assert.ok(parts.has(7) && !parts.has(5), 'a brim, no shield');
  // his look: the flags, the kerchief, the cap's red as the figure's (not pink), a striped shirt mixed
  const look = (k) => CrewDrawing.prototype.lookOf.call({ looks: new Map() }, { id: 3, look: { shirt: [0.9, 0.9, 0.88], breeches: [0.18, 0.22, 0.38], kerchief: [0.7, 0.1, 0.1], skin: 'tan', hairColour: '#3b2a1a', ...k } });
  const a = look({ hat: 'knit', barefoot: true });
  assert.equal(a.flags, FIG_FLAG.bare);
  assert.deepEqual(a.head, [0.32, 0.04, 0.035]);
  assert.deepEqual(a.extra, [0.7, 0.1, 0.1]);
  const b = look({ hat: 'tarred', barefoot: false, stripe: [0.12, 0.18, 0.42] });
  assert.equal(b.flags, FIG_FLAG.brim);
  assert.ok(b.cloth[2] > b.cloth[0], 'the blue stripe in the shirt from afar');
  const c = look({ hat: 'none' });
  assert.ok(c.head[0] < 0.1 && c.head[0] > 0.01, 'his hair (linear, not darkened twice)');
  const C = new CrowdFigures(4, { kind: 'sailor' });
  C.begin();
  C.add(0, 0, 0, 0, a, { speed: 1.3, seed: 1 });
  C.end(1);
  assert.equal(C.n, 1);
  assert.deepEqual([...C.extra.array.slice(0, 3)].map((v) => +v.toFixed(3)), [0.7, 0.1, 0.1]);
  assert.equal(C.walk.array[3] & FIG_FLAG.bare, FIG_FLAG.bare);
  // the plain one carries a third colour too (the waistcoat showing in front of an open coat)
  assert.ok(new CrowdFigures(2).extra, 'the plain one: its waistcoat');
  // a captain from afar: his cocked hat, his coat's skirts
  const cap = look({ hat: 'cocked', coat: [0.1, 0.13, 0.3] });
  assert.equal(cap.flags & (FIG_FLAG.tri | FIG_FLAG.coat | FIG_FLAG.brim), FIG_FLAG.tri | FIG_FLAG.coat);
});
