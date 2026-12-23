import { test } from 'node:test';
import assert from 'node:assert/strict';
import { castSpell, stepMagic, whyNotSpell, blinkSpot, SPELLS, FOCUS_MAX, BLINK_R } from '../src/ai/magic.js';
import { grab, release, stepTelekinesis, holdPoint, MAX_KG, tkLevel } from '../src/ai/telekinesis.js';
import { airStirAt } from '../src/sim/stirrers.js';
import { PhysicsWorld, Box, VoxelGridCollider } from '../src/physics/index.js';

const mage = (skills) => ({ p: [0, 0, 0], yaw: Math.PI / 2, ...(skills ? { skills } : {}) }); // (facing +x)
/** A world with a wall at x ≥ 6 (solid), what was set alight. */
const host = () => {
  const lit = [];
  const w = { time: 0, events: [], projectiles: [] };
  return { world: w, solid: (x) => x >= 6, ignite: (p, r) => lit.push({ p, r }), lit, casters: () => [] };
};

test('a spell needs its skill, the focus for it, and its cooldown past; both arms hurt: none', () => {
  const m = mage(['gust']);
  assert.equal(whyNotSpell(m, 'fireBolt'), 'not learnt');
  assert.equal(whyNotSpell(m, 'gust'), '');
  m.focus = 5;
  assert.equal(whyNotSpell(m, 'gust'), 'not enough focus');
  m.focus = FOCUS_MAX;
  const H = host();
  assert.ok(castSpell(H, m, 'gust').ok);
  assert.equal(m.focus, FOCUS_MAX - SPELLS.gust.cost);
  assert.equal(whyNotSpell(m, 'gust', 0.5), 'not ready');
  assert.equal(whyNotSpell(m, 'gust', 9), '');
  m.wounds = { armL: 1, armR: 1 };
  assert.equal(whyNotSpell(m, 'gust', 9), 'cannot raise his hands');
});

test('a fire bolt flies where he aims and lights the wall it strikes (nothing short of it)', () => {
  const H = host();
  const m = mage();
  assert.ok(castSpell(H, m, 'fireBolt', { dir: [1, 0, 0] }).ok);
  for (let i = 0; i < 60 && H.world.bolts.length; i++) {
    H.world.time += 1 / 60;
    stepMagic(H, 1 / 60);
  }
  assert.equal(H.lit.length, 1);
  assert.ok(Math.abs(H.lit[0].p[0] - 6) < 0.2, `at the wall: x ${H.lit[0].p[0].toFixed(2)}`);
  assert.ok(H.world.events.some((e) => e.type === 'boltStrike' && e.hit));
});

test('a gust: a blast of air from his hands for a moment, then gone', () => {
  const H = host();
  const m = mage();
  castSpell(H, m, 'gust', { dir: [1, 0, 0] });
  const a = airStirAt(H.world, [3, 1.2, 0]);
  assert.ok(a[0] > 4, `the air at 3 m: ${a[0].toFixed(1)} m/s`);
  assert.ok(Math.abs(airStirAt(H.world, [3, 1.2, 3])[0]) < 0.5, 'not off to the side');
  H.world.time = SPELLS.gust.duration + 0.1;
  stepMagic(H, 0.1);
  assert.equal(H.world.stirrers.length, 0, 'spent');
});

test('a ward: a wall of mist across where he points; blink: as far as is free, not through the wall', () => {
  const H = host();
  const m = mage();
  castSpell(H, m, 'ward', { dir: [1, 0, 0] });
  const smoke = H.world.projectiles.filter((g) => g.type === 'smoke');
  assert.equal(smoke.length, 5);
  const zs = smoke.map((g) => g.p[2]);
  assert.ok(Math.max(...zs) - Math.min(...zs) > 4 && smoke.every((g) => Math.abs(g.p[0] - 4) < 0.1), 'across, 4 m out');
  const to = blinkSpot(H, m, [20, 0, 0]);
  assert.ok(to && to[0] < 6 && to[0] > 5, `up to the wall: ${to?.[0]}`);
  const b = mage();
  assert.ok(castSpell(H, b, 'blink', { at: [4, 0, 0] }).ok);
  assert.ok(Math.abs(b.p[0] - 4) < 0.3);
  assert.ok(BLINK_R > 5);
});

test('telekinesis: a crate lifted and held in front of him; one too heavy stays; let go with a throw it flies along his aim; out of focus it drops', () => {
  const W = new PhysicsWorld({ collider: new VoxelGridCollider({ h: 0.1, nx: 120, ny: 40, nz: 120, solid: (x, y) => y === 0, material: () => 0 }) });
  const crate = W.createBody({ shape: new Box(0.2, 0.2, 0.2), position: [6, 0.3, 6], density: 400 }); // (~26 kg)
  const block = W.createBody({ shape: new Box(0.5, 0.5, 0.5), position: [4, 0.62, 6], density: 2400 }); // (2.4 t)
  const m = { p: [3, 0.1, 6], yaw: Math.PI / 2, pitch: 0, skills: ['gust', 'telekinesis'] };
  assert.equal(tkLevel(m), 'regular');
  assert.match(grab(m, block).why, /too heavy/);
  assert.ok(grab(m, crate).ok);
  for (let i = 0; i < 180; i++) {
    stepTelekinesis(m, 1 / 60);
    W.step(1 / 60);
  }
  const h = holdPoint(m);
  assert.ok(Math.hypot(crate.pos[0] - h[0], crate.pos[1] - h[1], crate.pos[2] - h[2]) < 0.3, `held: ${crate.pos.map((v) => v.toFixed(2))} vs ${h.map((v) => v.toFixed(2))}`);
  assert.ok(m.focus < FOCUS_MAX, 'it costs him');
  release(m, { throw: 12 });
  W.step(1 / 60);
  assert.ok(crate.vel[0] > 8, `thrown along his aim: ${crate.vel[0].toFixed(1)} m/s`);
  // held until his focus is gone: then it drops
  assert.ok(grab(m, crate).ok);
  m.focus = 0.01;
  stepTelekinesis(m, 1 / 60);
  assert.equal(m.tk, null);
  assert.ok(MAX_KG.elite > MAX_KG.novice * 10);
});

test('in the simulation: a fire bolt at a wooden wall sets it alight', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const sim = createSimulation({
    world: { size: [12, 4, 6], h: 0.1, ground: 'stone' },
    objects: [{ type: 'wall', params: { length: 4, height: 2.5, thickness: 0.2, material: 'wood' }, x: 8, z: 3, rotation: 90 }],
    noFire: true,
  });
  const w = sim.world;
  const me = { p: [2, 0.1, 3], focus: 100 };
  const r = sim.castSpell(me, 'fireBolt', { dir: [1, 0, 0] });
  assert.ok(r.ok, r.why);
  for (let i = 0; i < 40; i++) sim.step(sim.dt);
  const strike = w.events.find((e) => e.type === 'boltStrike');
  assert.ok(strike?.hit, 'it struck the wall');
  assert.ok(strike.lit > 3, `it set ${strike.lit} of its voxels alight`);
  assert.ok(Math.abs(strike.pos[0] - 7.9) < 0.4, `at the wall: ${strike.pos[0].toFixed(2)}`);
});

test('the weather spells: each turns the real weather to its own over a few seconds (wind his way, rain, fog, hail, snow, clear), the day spell the clock', async () => {
  const { WEATHER_SPELLS, WEATHER_RAMP, TIMES } = await import('../src/ai/weatherMagic.js');
  const W = { ambient: 15, humidity: 0.5, windSpeed: 1, windDir: 0, rain: 0, fog: 0, sunshine: 1, clouds: 0.2, time: 10 };
  const H = { ...host(), weather: () => W };
  const m = { p: [0, 0, 0], yaw: 0, focus: 1e9 };
  const run = (s) => {
    for (let t = 0; t < s; t += 0.1) {
      H.world.time += 0.1;
      stepMagic(H, 0.1);
    }
  };
  const go = (spell, o = {}) => {
    m.spellReady = {};
    m.focus = 1e9;
    const r = castSpell(H, m, spell, o);
    assert.ok(r.ok, `${spell}: ${r.why}`);
  };
  // the wind the way he points (+z: 90°), rising over the ramp, not at once
  go('windStorm', { dir: [0, 0, 1] });
  run(1);
  assert.ok(W.windSpeed > 1 && W.windSpeed < 10, `rising (${W.windSpeed.toFixed(1)} m/s)`);
  run(WEATHER_RAMP);
  assert.ok(W.windSpeed > 15 && Math.abs(W.windDir - 90) < 1, `a storm wind his way (${W.windSpeed.toFixed(1)} m/s at ${W.windDir.toFixed(0)}°)`);
  go('rainCall');
  run(WEATHER_RAMP + 1);
  assert.ok(W.rain > 80 && W.sunshine < 0.2, 'a downpour');
  go('fogCall');
  run(WEATHER_RAMP + 1);
  assert.ok(W.fog > 0.8, 'thick fog');
  go('hailCall');
  run(WEATHER_RAMP + 1);
  assert.ok(W.hail > 0.99 && W.cloudKind === 'storm' && W.ambient <= 6, 'hail (the weather\'s hail field: the hail branch), a storm sky, cold');
  go('snowCall');
  run(WEATHER_RAMP + 1);
  assert.ok(W.ambient < 0 && W.rain > 0, 'snow: freezing, and falling');
  go('clearSky');
  run(WEATHER_RAMP + 1);
  assert.ok(W.rain === 0 && W.fog === 0 && W.sunshine === 1 && W.hail === 0, 'clear');
  // the day: on to dusk, then round the night to dawn
  go('timeShift', { to: 'dusk' });
  run(WEATHER_RAMP + 1);
  assert.ok(Math.abs(W.time - TIMES.dusk) < 1e-6, `dusk (${W.time.toFixed(2)})`);
  go('timeShift', { to: 'dawn' });
  run(2);
  assert.ok(W.time > TIMES.dusk || W.time < TIMES.dawn, `on through the evening (${W.time.toFixed(2)}), not back`);
  run(WEATHER_RAMP);
  assert.ok(Math.abs(W.time - TIMES.dawn) < 1e-6, `dawn (${W.time.toFixed(2)})`);
  for (const k of Object.keys(WEATHER_SPELLS)) assert.ok(SPELLS[k]?.cost > 0 && SPELLS[k].cooldown > 0, `${k}: its cost and cooldown`);
  // the cast: his clip, and the swirl over him
  go('timeShift', { to: 'noon' });
  assert.equal(m.anim, 'castSky');
  assert.ok(m.casting && H.world.spellFx.some((f) => f.kind === 'time'));
});

test('the weather and day spells are in the magician\'s skill tree; a local spell is a weather zone round him', async () => {
  const { NODES, knows } = await import('../src/ai/skills.js');
  for (const k of ['windStorm', 'rainCall', 'fogCall', 'hailCall', 'snowCall', 'clearSky', 'timeShift']) assert.equal(NODES[k]?.d, 'magic', `${k} in Magic`);
  assert.equal(knows({ skills: ['gust'] }, 'rainCall'), false, 'learnt, not given');
  const W = { rain: 0, fog: 0, windSpeed: 0, ambient: 12 };
  const H = { ...host(), weather: () => W };
  const m = { p: [5, 0, 5], yaw: 0, focus: 100 };
  assert.ok(castSpell(H, m, 'rainCall', { local: true }).ok);
  for (let t = 0; t < 8; t += 0.1) {
    H.world.time += 0.1;
    stepMagic(H, 0.1);
  }
  assert.equal(W.rain, 0, "the scene's weather as it was");
  const Z = H.world.weatherZones[0];
  assert.ok(Z.params.rain > 80 && Z.c[0] === 5, 'a downpour in a zone round him');
});

test('in the simulation: called rain puts out a fire (a grass fire: the rain on it, as it falls)', async () => {
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const make = () => createSimulation({
    world: { size: [10, 3, 10], h: 0.2, ground: 'grass' },
    weather: { windSpeed: 1, rain: 0, ambient: 22, humidity: 0.3, season: 'summer' },
    objects: [],
    fireStarts: [{ p: [5, 0.3, 5], radius: 0.4 }],
  });
  const burning = (sim) => {
    const w = sim.world;
    let n = 0;
    for (let i = 0; i < w.flags.length; i++) if (w.flags[i] & 8) n++;
    return n;
  };
  const a = make(), b = make();
  for (let t = 0; t < 15; t += a.dt) a.step(a.dt), b.step(b.dt);
  assert.ok(burning(a) > 50, `it burns (${burning(a)})`);
  const me = { p: [1, 0.2, 1], focus: 100, skills: null };
  assert.ok(b.castSpell(me, 'rainCall').ok);
  for (let t = 0; t < 25; t += a.dt) a.step(a.dt), b.step(b.dt);
  assert.ok(b.weather.rain > 80, 'raining');
  assert.ok(burning(b) < burning(a) * 0.1, `put out by the rain (${burning(b)} burning, ${burning(a)} without it)`);
});

test('the magician in a fight: fire bolts at a man in sight; a man at arm\'s length lifted by telekinesis and flung; hurt and pressed: fog and a blink', async () => {
  const { stepMagicAI, isMagician } = await import('../src/ai/magicAI.js');
  const { castPose } = await import('../src/operator/rig.js');
  const casts = [];
  const mageM = { p: [0, 0, 0], yaw: 0, side: 'blue', archetype: 'magician', focus: 100, health: 100, name: 'mage' };
  const foe = { p: [0, 0, 15], side: 'red', health: 100, name: 'foe' };
  const w = { time: 0, events: [], projectiles: [], enemies: [mageM, foe] };
  const W = { time: 22, rain: 0, fog: 0, windSpeed: 0, ambient: 15 };
  const H = { world: w, solid: () => false, ignite: () => 0, casters: () => [mageM], weather: () => W };
  const sim = { world: w, ai: null, magicHost: () => H, castSpell: (m, s, o) => (casts.push(s), castSpell(H, m, s, o)) };
  assert.ok(isMagician(mageM));
  const run = (s) => {
    for (let t = 0; t < s; t += 0.1) {
      w.time += 0.1;
      stepMagic(H, 0.1);
      stepMagicAI(sim, 0.1);
    }
  };
  run(2);
  assert.ok(casts.includes('fireBolt'), `a fire bolt at him (${casts})`);
  assert.ok(Math.abs(mageM.yaw) < 0.05, 'facing him');
  // at arm's length: lifted and flung away
  foe.p = [0, 0, 3];
  run(2.5);
  assert.ok(w.events.some((e) => e.type === 'magicAI') || mageM.tk || foe.thrown, 'he acts');
  assert.ok(foe.thrown?.phase === 'air' && foe.thrown.v[2] > 3, 'lifted and flung away from him');
  // hurt, the enemy close: fog round him and away (the foe with thermals on: unseen is no use, PLAN3 DF; a shield
  // first, the book's, when he is pressed)
  foe.thrown = null;
  foe.limp = null;
  foe.thermal = true;
  foe.p = [0, 0, 8];
  mageM.health = 30;
  mageM.focus = 100;
  mageM.spellReady = {};
  run(5);
  assert.ok(casts.includes('fogCall') && w.weatherZones?.length, `fog round him (${casts})`);
  assert.ok(!casts.includes('invisibility'), 'not unseen: he has thermals on');
  assert.ok(casts.includes('blink') && mageM.p[2] < -1, `and away (${mageM.p[2].toFixed(1)})`);
  // …and when the foe has no thermals on: unseen first
  foe.thermal = false;
  foe.p = [0, 0, 8];
  Object.assign(mageM, { p: [0, 0, 0], health: 30, focus: 100, spellReady: {}, fogged: null, invisible: false });
  casts.length = 0;
  run(3);
  assert.ok(casts.includes('invisibility'), `unseen (${casts})`);
  // the clips
  assert.ok(castPose('castSky', 1.5).lTW[1] > 1.8, 'the arms to the sky');
  assert.ok(castPose('castSpell', 0.3).rTW[2] > 0.4, 'the staff thrust out');
});

test('an aimed circle: never wider than a full focus pays for; invisibility costs by the area it covers', async () => {
  const { spellArea, spellAim, areaCost, SPELL_AREA } = await import('../src/ai/magic.js');
  const m = { p: [0, 0, 0], yaw: 0, focus: FOCUS_MAX, magicSkill: 0.3 };
  // (every spell that is aimed with a circle: its widest castable on a full focus)
  for (const s of Object.keys(SPELLS)) {
    const A = spellArea(m, s);
    if (!A) continue;
    const a = spellAim(m, s, [0, 0, 5], 1e3);
    assert.ok(a.r <= A.rMax + 1e-9 && a.cost <= FOCUS_MAX, `${s}: its widest circle ${a.r.toFixed(2)} m costs ${a.cost}`);
  }
  // invisibility: by area (twice the radius, four times the cost), its widest the most a full focus pays
  const A = spellArea(m, 'invisibility');
  assert.equal(SPELL_AREA.invisibility.law, 'area');
  assert.ok(Math.abs(areaCost(A, 2 * A.r0) - 4) < 1e-9);
  assert.ok(A.capped && A.rMax < SPELL_AREA.invisibility.rMax, `capped at ${A.rMax.toFixed(2)} m`);
  assert.equal(spellAim(m, 'invisibility', [0, 0, 5], A.rMax).cost, FOCUS_MAX);
  assert.ok(spellAim(m, 'invisibility', [0, 0, 5], 2.5).cost <= 40, 'a circle round a man and the two beside him: its own cost');
  // (the rest as they were: a fire bolt's circle by its radius)
  assert.equal(spellArea(m, 'fireBolt').rMax, SPELL_AREA.fireBolt.rMax);
});

test('telekinesis on a man aimed at his chest: lifted clear off his feet, drawn in to him, his middle on the aim', async () => {
  const { grabPerson, PERSON_LIFT } = await import('../src/ai/telekinesis.js');
  const m = { p: [0, 0, 0], yaw: Math.PI / 2, skills: ['gust', 'fireBolt', 'ward', 'blink', 'telekinesis', 'telekinesisPerson'] };
  const man = { p: [8, 0, 0], yaw: 0 };
  // (his aim: at the man's chest, 1.3 m up, 8 m off: near level)
  const d = [8, 1.3 - 1.5, 0];
  const L = Math.hypot(...d);
  m.aimDir = d.map((x) => x / L);
  assert.ok(grabPerson(m, man).ok);
  for (let i = 0; i < 120; i++) stepTelekinesis(m, 1 / 60);
  assert.ok(man.p[1] > PERSON_LIFT - 0.1, `his feet ${man.p[1].toFixed(2)} m off the ground`);
  assert.ok(Math.abs(man.p[0] - 2.5) < 0.3, `drawn in to him (${man.p[0].toFixed(1)} m)`);
  // aimed up, he goes up with it
  m.aimDir = [Math.cos(0.5), Math.sin(0.5), 0];
  for (let i = 0; i < 120; i++) stepTelekinesis(m, 1 / 60);
  assert.ok(man.p[1] > PERSON_LIFT + 0.4, `raised with the aim (${man.p[1].toFixed(2)} m)`);
  release(m);
  assert.ok(man.thrown && !man.tkHeld, 'let go: he drops');
});

test('the spell book: bookPull draws loose things in till they vanish; forcePush sends things and men away; shield takes harm first and breaks', async () => {
  const { BOOK_SPELLS, shieldAbsorb, shieldOf } = await import('../src/ai/bookMagic.js');
  const H = host();
  H.world.loose = [];
  H.world.enemies = [];
  const me = { p: [0, 0, 0], yaw: Math.PI / 2, focus: FOCUS_MAX, skills: ['gust', 'ward', 'telekinesis', 'bookPull', 'forcePush', 'shield'] };
  assert.equal(whyNotSpell(me, 'shield', 0), '');
  // (the nodes gate them: bookPull and forcePush need telekinesis; shield needs bookPull and ward)
  const noTk = mage(['gust', 'ward']);
  assert.equal(whyNotSpell(noTk, 'bookPull'), 'not learnt');
  assert.equal(whyNotSpell(noTk, 'forcePush'), 'not learnt');
  const noShield = mage(['gust', 'ward', 'telekinesis']);
  assert.equal(whyNotSpell(noShield, 'shield'), 'not learnt');
  const unlearnt = mage(['gust']);
  assert.equal(whyNotSpell(unlearnt, 'shield'), 'not learnt');
  const castS = castSpell(H, me, 'shield');
  assert.ok(castS.ok, castS.why);
  assert.equal(me.focus, FOCUS_MAX - BOOK_SPELLS.shield.cost);
  assert.ok(me.shield && me.shield.hp > 1 && me.shield.max === me.shield.hp);
  const full = me.shield.max;
  assert.equal(shieldAbsorb(H, me, 20), 0, 'the bubble took it all');
  const hpLeft = me.shield.hp;
  assert.ok(Math.abs(hpLeft - (full - 20)) < 1e-9, 'twenty off it');
  H.world.enemies = [me];
  assert.equal(shieldAbsorb(H, me, 1000), 1000 - hpLeft, 'the rest gets through once it breaks');
  assert.equal(me.shield, null, 'gone at none left');
  assert.ok(H.world.events.some((e) => e.type === 'shieldBreak'));
  assert.equal(shieldOf(H, me), null);
  const crate = { p: [3, 1.3, 0], mass: 12, label: 'a crate' };
  const held = { p: [2, 1.3, 1], held: true, label: 'a held thing' };
  const far = { p: [30, 1.3, 0], label: 'a far thing' };
  H.world.loose = [crate, held, far];
  me.focus = FOCUS_MAX; me.spellReady = {};
  const rp = castSpell(H, me, 'bookPull');
  assert.ok(rp.ok, rp.why);
  assert.equal(me.focus, FOCUS_MAX - BOOK_SPELLS.bookPull.cost);
  assert.ok(H.world.bookPulls?.length, 'the pull going');
  for (let i = 0; i < 600 && H.world.bookPulls.length; i++) {
    H.world.time += 1 / 60;
    stepMagic(H, 1 / 60);
  }
  assert.ok(crate.gone, 'the crate vanished into the book');
  assert.ok(!held.gone && !far.gone, 'held and far stay');
  assert.equal(H.world.bookPulls.length, 0, 'the pull done');
  const foe = { p: [4, 0, 0], yaw: 0, health: 100, name: 'foe' };
  H.world.enemies = [me, foe];
  const box = { p: [3, 1.2, 0], mass: 10, label: 'a box' };
  H.world.loose = [box];
  me.focus = FOCUS_MAX; me.spellReady = {};
  const rf = castSpell(H, me, 'forcePush', { dir: [1, 0, 0] });
  assert.ok(rf.ok, rf.why);
  // (forcePush is a blast, not a hold: he keeps nothing, unlike telekinesis)
  assert.ok(!me.tk, 'nothing held after a push');
  assert.equal(me.focus, FOCUS_MAX - BOOK_SPELLS.forcePush.cost);
  assert.ok(foe.thrown, 'the man flung');
  assert.ok(foe.thrown.v[0] > 3, `along his aim: ${foe.thrown.v[0].toFixed(1)} m/s`);
  assert.ok(box.v && box.v[0] > 3 && box.flying, `the box away: ${box.v?.[0].toFixed(1)} m/s`);
});
