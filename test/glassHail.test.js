import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GLASS_RAIN, updateGlassRain } from '../src/render/glassRain.js';
import { HailRenderer, hailShare, HAIL_MELT } from '../src/render/hail.js';
import { paintDents, dentUniforms, DENT_RES } from '../src/render/hailDents.js';
import { hailstone } from '../src/sim/ballistics.js';

// PLAN3 phase DM: glass and hail (branch glassHail)

test('rain on car glass: clear beads, smooth tilts, mipmapped (not a crazed, milky pane)', () => {
  for (let k = 0; k < 40; k++) updateGlassRain(0.25, { rain: 12, windSpeed: 3, ambient: 11 });
  const t = GLASS_RAIN.tex;
  assert.equal(t.image.width, 512);
  assert.ok(t.generateMipmaps && t.minFilter !== 1006, 'mipmapped: at a distance the beads come to their mean');
  const D = t.image.data;
  let wet = 0, maxTilt = 0, n = 0;
  for (let k = 0; k < D.length; k += 4) {
    n++;
    if (D[k + 2] > 0) wet++;
    maxTilt = Math.max(maxTilt, Math.abs(D[k] - 128), Math.abs(D[k + 1] - 128));
  }
  assert.ok(wet > 0 && wet / n < 0.8, `beads on ${((100 * wet) / n).toFixed(0)}% of the tile`);
  // (a bead's tilt to 0.8 at its rim: never the clamped 0/255 texels that glittered)
  assert.ok(maxTilt <= 103, `tilt ${maxTilt}`);
});

test('hail drawn: white balls of a spread of sizes at their own terminal speeds, bouncing, lying, melting', () => {
  const R = new HailRenderer({ add() {} }, 3000);
  const nx = 80, nz = 80, h = 0.25;
  const mat = new Uint8Array(nx * 2 * nz).fill(0);
  const w = { h, nx, ny: 2, nz, colTop: new Int16Array(nx * nz).fill(0), mat, idx: (x, y, z) => x + nx * (y + 2 * z), hailNow: { rate: 10, size: 0.05, max: 10 } };
  const weather = { ambient: 22, sunshine: 0.1, windSpeed: 0, windDir: 0 };
  const eye = [10, 1.7, 10];
  const t0 = performance.now();
  for (let k = 0; k < 60 * 20; k++) R.update(1 / 60, w, weather, eye);
  const ms = (performance.now() - t0) / 1200;
  const lying = R.s.filter((s) => s.rest > 0), falling = R.s.filter((s) => !(s.rest > 0) && !s.bounces);
  assert.ok(lying.length > 50, `${lying.length} lying after 20 s`);
  assert.ok(falling.length > 5, `${falling.length} falling`);
  // sizes: none over the storm's, most smaller
  const D = falling.map((s) => s.r * 2); // (the lying are melting)
  assert.ok(Math.max(...D) <= 0.05 + 1e-9 && Math.min(...D) >= 0.05 * hailShare(0) - 0.004);
  // each falls at its own terminal velocity
  for (const s of falling.slice(0, 20)) {
    const v = hailstone(s.r * 2).v;
    assert.ok(-s.v[1] > 0.85 * v && -s.v[1] < 1.15 * v, `${(-s.v[1]).toFixed(1)} vs ${v.toFixed(1)} m/s`);
  }
  // melting: a golf ball at 22 °C gone in a couple of minutes
  assert.ok(0.025 / (HAIL_MELT * 22) < 180);
  console.log(`  hail drawn: ${R.s.length} (${lying.length} lying), ${ms.toFixed(3)} ms a frame`);
  assert.ok(ms < 3, `${ms} ms a frame`);
  // off a hard face they bounce
  const B = new HailRenderer({ add() {} }, 500);
  B.surface = () => [0, 'concrete'];
  B.update(1 / 60, w, weather, eye);
  let bounced = 0;
  for (let k = 0; k < 120; k++) {
    B.update(1 / 60, w, weather, eye);
    bounced = Math.max(bounced, B.s.filter((s) => s.bounces > 0).length);
  }
  assert.ok(bounced > 0, 'some bounced off the concrete');
});

test('hail dents on a car: a height map of bowls over its plan, nothing elsewhere', () => {
  const U = dentUniforms();
  const n = paintDents(U, [{ at: [0.5, 1.45, 0.2], r: 0.07, depth: 0.007 }, { at: [-1.2, 1.2, -0.4], r: 0.07, depth: 0.007 }], { L: 4.2, W: 1.8 });
  assert.equal(n, 2);
  assert.equal(U.uDentOn.value, 1);
  const D = U.uDentMap.value.image.data;
  const [NX] = DENT_RES;
  const at = (u, v) => D[Math.floor(((u + 2.1) / 4.2) * NX) + NX * Math.floor(((v + 0.9) / 1.8) * DENT_RES[1])];
  assert.ok(at(0.5, 0.2) > 50, `deepest at its middle: ${at(0.5, 0.2)}`);
  assert.equal(at(1.5, -0.6), 0);
  paintDents(U, [], { L: 4.2, W: 1.8 });
  assert.equal(U.uDentOn.value, 0);
});

test('hail on the yard: cars dented in their frame, tiles cracked and drawn, panes chipped', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { SCENARIOS, cloneScene } = await import('../src/scenarios.js');
  const sim = createSimulation(cloneScene(SCENARIOS.hailstorm));
  const w = sim.world;
  for (let t = 0; t < 14; t += sim.dt) sim.step(sim.dt);
  const dents = w.cars.flatMap((c) => (Array.isArray(c.dents) ? c.dents.map((d) => [c, d]) : []));
  assert.ok(dents.length > 0, 'dents');
  for (const [c, d] of dents) assert.ok(Math.abs(d.at[0]) <= (c.spec?.L ?? 4.5) / 2 && Math.abs(d.at[2]) <= (c.spec?.W ?? 1.9) / 2);
  assert.ok((w.decals ?? []).some((d) => d.kind === 'crack'), 'cracks drawn on the tiles');
});

test('hurt by glass: falling shards cut the men under the window; a trained man takes a shard for a mirror', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { SCENARIOS, cloneScene } = await import('../src/scenarios.js');
  const { breakPane } = await import('../src/sim/windows.js');
  const sc = cloneScene(SCENARIOS.glassGallery);
  sc.objects.push({ type: 'enemy', params: { count: 3, spread: 0.5 }, x: 4, z: 9 });
  const sim = createSimulation(sc);
  const w = sim.world;
  sim.step(sim.dt);
  // (the float window's panes broken from inside, the men stood under it on the side they fall to,
  // close to the wall: a man's trunk is 25 cm deep, not the 34 its round capsule was: sim/anatomy.js, PLAN3 DQ)
  const W = w.windows[0];
  w.enemies.forEach((e, k) => {
    e.p = [W.origin[0] - 0.3 + 0.3 * k, e.p[1], W.origin[2] + W.out[2] * (0.18 + 0.1 * k)];
    e.hold = true;
  });
  W.panes.forEach((_, k) => breakPane(sim, 0, k, { side: -1, speed: 3 }));
  const ev = [];
  for (let t = 0; t < 2; t += sim.dt) {
    sim.step(sim.dt);
    for (const e of w.events) if (e.type === 'glassCut' || e.type === 'pickShard') ev.push(e.type);
  }
  const cut = w.enemies.some((e) => e.cuts?.length || e.wounds);
  assert.ok(cut || ev.includes('glassCut'), 'a cut from the falling glass');
  for (let t = 0; t < 3; t += sim.dt) {
    sim.step(sim.dt);
    for (const e of w.events) if (e.type === 'pickShard') ev.push(e.type);
  }
  assert.ok(w.enemies.some((e) => e.mirror === 'shard') || ev.includes('pickShard'), 'a shard picked up as a mirror');
});

test('walking over broken glass: it crunches; barefoot it cuts the soles, in boots not; crawling cuts the hands', async () => {
  const { stepGlassHurt, glassGuard, GUARD } = await import('../src/sim/glassHurt.js');
  const mk = (pl) => {
    const shards = [];
    for (let k = 0; k < 30; k++) shards.push({ p: [0.5 + k * 0.1, 0.002, 0.5], v: [0, 0, 0], rot: [0, 0, 0], spin: [0, 0, 0], size: 0.08, kind: 'shard', rest: true, mass: 0.05 });
    const w = { shards, enemies: [], events: [], time: 0, h: 0.1, nx: 40, ny: 4, nz: 10, mat: new Uint8Array(1600), idx: (x, y, z) => x + 40 * (y + 4 * z), windowsVersion: 1 };
    let seed = 7;
    return { world: w, ai: { player: pl, damage() {} }, rand: () => ((seed = (seed * 16807) % 2147483647) / 2147483647) };
  };
  const walk = (sim, pl) => {
    for (let k = 0; k < 40; k++) {
      pl.p[0] += 0.05;
      sim.world.time += 0.05;
      stepGlassHurt(sim, 0.05);
    }
  };
  const shod = { p: [0.4, 0, 0.5] }, bare = { p: [0.4, 0, 0.5], barefoot: true };
  const A = mk(shod), B = mk(bare);
  walk(A, shod);
  walk(B, bare);
  assert.ok(A.world.events.some((e) => e.type === 'glassCrunch'), 'it crunches');
  assert.ok(!(A.world.playerHits ?? []).length, 'boots: no cut');
  assert.ok((B.world.playerHits ?? []).some((h) => h.weapon === 'glass'), 'barefoot: cut');
  assert.ok(glassGuard(shod, 'feet') >= GUARD.boots && glassGuard(bare, 'feet') === 0);
  const crawler = { p: [0.4, 0, 0.5], pace: 'crawl', gloves: false };
  const C = mk(crawler);
  walk(C, crawler);
  assert.ok((C.world.playerHits ?? []).some((h) => h.weapon === 'glass'), 'crawling bare-handed: cut');
});

test('the light through the glass: each kind its own patch; the shafts only where the air scatters', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { SCENARIOS, cloneScene } = await import('../src/scenarios.js');
  const { GlassLight, glassTransmission, shaftAir } = await import('../src/render/glassLight.js');
  const THREE = await import('three');
  const sim = createSimulation(cloneScene(SCENARIOS.glassGallery));
  const w = sim.world;
  sim.step(sim.dt);
  const byKind = {};
  for (const W of w.windows) byKind[glassTransmission(W).kind] ??= glassTransmission(W);
  assert.deepEqual(Object.keys(byKind).sort(), ['clear', 'frosted', 'leaded', 'stained', 'thick']);
  // (over the opening's light: inside the frame, off its bars)
  const lit = (X) => {
    const out = [];
    for (let k = 0; k < X.nu * X.nv; k++) if (X.L[k * 3] + X.L[k * 3 + 1] + X.L[k * 3 + 2] > 0.1) out.push([X.L[k * 3], X.L[k * 3 + 1], X.L[k * 3 + 2]]);
    return out;
  };
  const mean = (X) => lit(X).reduce((s, c) => s.map((x, i) => x + c[i] / lit(X).length), [0, 0, 0]);
  const cames = (X) => { let n = 0; for (let k = 0; k < X.nu * X.nv; k++) if (X.L[k * 3] > 0.01 && X.L[k * 3] < 0.05) n++; return n / (X.nu * X.nv); };
  assert.ok(mean(byKind.clear)[0] > 0.75, 'float: clear');
  assert.ok(mean(byKind.frosted)[0] < 0.5 && byKind.frosted.pad > 0, 'frosted: dimmed, a glow round it');
  assert.ok(cames(byKind.leaded) > 0.05 && cames(byKind.clear) === 0, 'quarries: the cames dark');
  const st = mean(byKind.stained);
  assert.ok(Math.max(...st) - Math.min(...st) > 0.05, 'stained: coloured');
  assert.ok(lit(byKind.thick).some((c) => c[0] > 1.2), 'thick: caustics');
  // the shafts: in the dusty hall, not in the clean air outside; outdoors fog or rain shows them
  assert.ok(shaftAir(w, sim.weather, [12, 1.5, 5]) > 0.3);
  assert.equal(shaftAir(w, sim.weather, [12, 1.5, 13]), 0);
  assert.ok(shaftAir(w, { ...sim.weather, fog: 0.5 }, [12, 1.5, 13]) > 0.3);
  assert.ok(shaftAir(w, { ...sim.weather, rain: 10 }, [12, 1.5, 13]) > 0.1);
  // the patches on the floor behind the windows, moving with the sun
  const G = new GlassLight(new THREE.Group());
  G.setWorld(w);
  G.update(1, [0.37, 0.82, 0.43], 1, sim.weather);
  const P0 = G.items.map((it) => it.patch.geometry.attributes.position.getX(2));
  assert.ok(G.items.every((it) => it.g.visible && it.patch.geometry.attributes.position.getY(0) < 0.3), 'on the floor');
  assert.ok(G.items.every((it) => it.shafts.every((m) => m.visible)), 'shafts in the dust');
  G.update(1, [0.1, 0.82, 0.55], 1, sim.weather);
  const P1 = G.items.map((it) => it.patch.geometry.attributes.position.getX(2));
  assert.ok(P0.every((x, k) => Math.abs(x - P1[k]) > 0.1), 'moved with the sun');
  G.update(1, [0.1, 0.82, 0.55], 0, sim.weather);
  assert.ok(G.items.every((it) => !it.g.visible), 'under cloud: none');
  const t0 = performance.now();
  for (let k = 0; k < 20; k++) G.update(0.3, [0.37, 0.82, 0.43], 1, sim.weather);
  const ms = (performance.now() - t0) / 20;
  console.log(`  glass light: ${ms.toFixed(2)} ms an update (every 0.25 s), ${G.items.length} windows`);
  assert.ok(ms < 5);
});

test('a shard as a knife: short, brittle, cutting a bare hand; wrapped when there is time; it saws bonds', async () => {
  const { shardStab, stepShardBlade, SHARD_BLADE, holdsShard } = await import('../src/sim/glassHurt.js');
  const { SHARD_REACH, KNIFE_REACH } = await import('../src/ai/soldier.js');
  assert.ok(SHARD_REACH < KNIFE_REACH && SHARD_BLADE.reach === SHARD_REACH);
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { SCENARIOS, cloneScene } = await import('../src/scenarios.js');
  const sc = cloneScene(SCENARIOS.glassGallery);
  sc.objects.push({ type: 'enemy', params: { count: 2, spread: 0.6 }, x: 10, z: 4 });
  const S = createSimulation(sc);
  S.step(S.dt);
  const [A, H] = S.world.enemies;
  const mk = () => S;
  const man = (o = {}) => Object.assign(Object.create(Object.getPrototypeOf(A)), A, { health: 100, dead: false, wounds: null, woundList: null, bleed: 0, cuts: null, mirror: null, mirrorShard: null, shardWrapped: false, blade: null, noKnife: false, bound: null, skills: ['knife'] }, o);
  // bare-handed: some stabs cut his own hand; some snap the shard
  let selfCuts = 0, snaps = 0, hits = 0;
  for (let k = 0; k < 60; k++) {
    const sim = mk();
    const e = man({ mirror: 'shard', mirrorShard: { size: 0.1 }, gloves: false, looks: { cloth: { g: [{ t: 'cargo' }, { t: 'smock' }] } } });
    const h = man({ p: [A.p[0] + 0.6, A.p[1], A.p[2]], health: 100 });
    const r = shardStab(sim, e, h, { rand: () => sim.rand() });
    if (r.selfCut) selfCuts++;
    if (r.snapped) (snaps++, assert.ok(!holdsShard(e), 'a snapped shard is gone'));
    if (r.hit) hits++;
  }
  assert.ok(hits > 30 && selfCuts > 5 && snaps > 5 && snaps < 45, `hits ${hits}, self-cuts ${selfCuts}, snaps ${snaps}`);
  // gloved, or wrapped: never his own hand
  for (let k = 0; k < 30; k++) {
    const sim = mk();
    const e = man({ mirror: 'shard', mirrorShard: { size: 0.1 }, shardWrapped: true });
    const r = shardStab(sim, e, man({ p: [A.p[0] + 0.6, A.p[1], A.p[2]] }), { rand: () => sim.rand() });
    assert.ok(!r.selfCut);
  }
  // no knife of his own and trained: the shard is his blade; a quiet moment: he wraps its grip
  const sim = mk();
  const e = man({ mirror: 'shard', mirrorShard: { size: 0.1 }, noKnife: true, looks: { cloth: { g: [{ t: 'cargo' }] } } });
  sim.world.enemies = [e];
  for (let t = 0; t < SHARD_BLADE.wrapT + 1; t += 0.1) (sim.world.time += 0.1), stepShardBlade(sim, 0.1);
  assert.equal(e.blade, 'shard');
  assert.equal(e.noKnife, false);
  assert.ok(e.shardWrapped, 'wrapped');
  // tied up with a shard: he saws through the rope
  const b = man({ mirror: 'shard', mirrorShard: { size: 0.08 }, bound: { by: 'x' }, state: 'bound' });
  sim.world.enemies.push(b);
  for (let t = 0; t < SHARD_BLADE.bonds + 1; t += 0.1) (sim.world.time += 0.1), stepShardBlade(sim, 0.1);
  assert.ok(!b.bound, 'cut free');
});

test('your shard: G cuts with it as their knife (a snap, your bare palm), and held out round a corner it is a mirror (the scene from your eye mirrored)', async () => {
  const { Walkthrough } = await import('../src/walk/walk.js');
  const { ShardMirror, shardNormal } = await import('../src/render/shardMirror.js');
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { SCENARIOS, cloneScene } = await import('../src/scenarios.js');
  const sc = cloneScene(SCENARIOS.glassGallery);
  sc.objects.push({ type: 'enemy', params: { count: 1 }, x: 10, z: 4 });
  const sim = createSimulation(sc);
  sim.step(sim.dt);
  const [H] = sim.world.enemies;
  let hits = 0, snaps = 0, selfCuts = 0, missed = 0;
  for (let k = 0; k < 40; k++) {
    const me = { mirrorShard: { size: 0.1 }, gloves: false, pos: { x: H.p[0] - 0.6, y: H.p[1], z: H.p[2] }, say() {} };
    sim.ai.player = { p: [me.pos.x, me.pos.y, me.pos.z] };
    H.health = 100;
    H.dead = false;
    const r = Walkthrough.prototype.shardStrike.call(me, sim, H, 0.6);
    if (r.hit) hits++;
    if (r.snapped) (snaps++, assert.equal(me.mirrorShard, null, 'a snapped shard is gone from your hand'));
    if (r.selfCut) selfCuts++;
    // (out of its reach: a slash at the air)
    const far = { mirrorShard: { size: 0.1 }, pos: me.pos, say() {} };
    if (!Walkthrough.prototype.shardStrike.call(far, sim, H, 1.6).hit) missed++;
  }
  assert.ok(hits > 15 && snaps > 2 && selfCuts > 2 && missed === 40, `hits ${hits}, snaps ${snaps}, your palm cut ${selfCuts}, out of reach ${missed} missed`);
  assert.ok((sim.world.playerHits ?? []).some((q) => q.weapon === 'glass'), 'your own cut a hit on you');
  // the mirror: a ray from your eye to the shard goes on ahead (along the view, past the corner)
  for (const p of [[0.75, -0.13, -0.42], [-0.6, -0.1, -0.42]]) {
    const n = shardNormal(p);
    const l = Math.hypot(...p), d = p.map((x) => x / l);
    const dn = d[0] * n[0] + d[1] * n[1] + d[2] * n[2];
    const r = d.map((x, k) => x - 2 * dn * n[k]);
    assert.ok(r[2] < -0.999, `reflected ${r.map((x) => x.toFixed(3))}`);
    assert.ok(dn < 0, 'its face to your eye');
  }
  const THREE = await import('three');
  const cam = new THREE.PerspectiveCamera();
  const S = new ShardMirror(cam);
  assert.equal(S.update(0.05), false, 'put away: not drawn');
  assert.ok(S.update(0.8, 0.1, 256) && S.group.visible && S.mirror?.isMesh && S.mirror.getRenderTarget().width === 256, 'held out: a planar reflection of its own');
  S.dispose();
});
