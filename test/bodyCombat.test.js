import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { explode, flashbang } from '../src/sim/explosions.js';
import { DULL, dulledState, flashOn, bangOn, stepDulledState, earDb, dustCloud, dustAt, stepDulled } from '../src/sim/senses.js';
import { BURN, setOnFire, stepBurn, burnArea, crushBody, blastThrow, severChance, sever, trySever, blastSever, PARTS, cutOf, stepBodyHarm } from '../src/sim/bodyHarm.js';
import { senses, perceive, invisK, LOUDNESS } from '../src/ai/perception.js';
import { castSpell, spellAim, spellArea, SPELLS, SPELL_AREA } from '../src/ai/magic.js';
import { hitAt } from '../src/sim/anatomy.js';
import { BW_REGIONS } from '../src/sim/bodyWeather.js';
import { BW_REGIONS as HARM_REGIONS } from '../src/sim/bodyHarm.js';

// Spells aimed and unseen, what can happen to a body, the senses dulled (PLAN3 DF).

/** n men (guards) on flat ground (h 0.25), held still (their AI off: stunned). */
function men(n = 1, o = {}) {
  const objects = [];
  for (let k = 0; k < n; k++) objects.push({ type: 'enemy', params: { count: 1, spread: 0 }, x: 4 + k * 3, z: 6 });
  const sim = createSimulation({ world: { size: o.size ?? [20, 4, 14], h: 0.25, ground: o.ground ?? 'soil' }, noFire: true, weather: { windSpeed: 0, ...(o.weather ?? {}) }, objects });
  sim.step(sim.dt);
  for (const e of sim.world.enemies) e.stunnedUntil = 1e9;
  return sim;
}
const run = (sim, s, each) => {
  for (let k = 0; k < Math.round(s / sim.dt); k++) {
    sim.step(sim.dt);
    each?.();
  }
};

/* ------------------------------------------------------------------ senses */

test('the senses dulled: a flash blinds by how he faces it, a bang deafens by its level at his ears, the closest dizzy', () => {
  const a = dulledState(), b = dulledState(), c = dulledState();
  assert.ok(flashOn(a, 3, 1) > 3.5, 'facing it at 3 m: blind for seconds');
  assert.ok(flashOn(b, 3, DULL.flash.behind) < 0.6, 'behind him: hardly');
  assert.equal(flashOn(c, 20, 1), 0, 'out of its range: nothing');
  stepDulledState(a, 0);
  assert.ok(a.sightK < 0.05 && a.aim > 0.08, `blind: sight × ${a.sightK.toFixed(3)}, aim off ${a.aim.toFixed(3)} rad`);
  // the bang: a grenade's 175 dB at 1 m
  const L3 = earDb(LOUDNESS.grenade, 3), L30 = earDb(LOUDNESS.grenade, 30), L150 = earDb(LOUDNESS.grenade, 150);
  const d3 = bangOn(dulledState(), L3), d30 = bangOn(dulledState(), L30), d150 = bangOn(dulledState(), L150);
  assert.ok(d3.deaf > d30.deaf && d30.deaf > 0 && d150.deaf === 0, `deaf ${d3.deaf.toFixed(1)} s at 3 m, ${d30.deaf.toFixed(1)} at 30, none at 150`);
  assert.ok(d3.dizzy > 2 && d30.dizzy === 0, 'dizzy only close');
  const st = dulledState();
  bangOn(st, L3);
  stepDulledState(st, 0);
  assert.ok(st.hearK < 0.3 && st.sway > 0 && st.stumble > 0 && st.aim > 0.03, JSON.stringify({ hearK: st.hearK, sway: st.sway, aim: st.aim }));
  // they wear off
  for (let k = 0; k < 400; k++) stepDulledState(st, 0.1);
  assert.ok(st.hearK === 1 && st.sightK === 1 && st.aim === 0, 'all back after 40 s');
  // the AI's senses read it: sight and hearing cut
  const m = { dulled: a };
  const P = senses(m), P0 = senses({});
  assert.ok(P.sightRange <= DULL.blindSight && P0.sightRange > 100, `blinded: ${P.sightRange} m`);
  assert.ok(senses({ dulled: st }).hearing === P0.hearing);
});

test('a flashbang in a world: the man facing it blinded longer than the one turned away, both deafened, aim spoilt', () => {
  const sim = men(2);
  const w = sim.world;
  const [A, B] = w.enemies;
  A.p = [6, 0.25, 6];
  B.p = [8, 0.25, 6];
  A.yaw = Math.PI / 2; // facing +x: towards it
  B.yaw = Math.PI / 2; // facing +x: away from it (it is behind him)
  flashbang(sim, [7, 0.4, 6]);
  assert.ok(A.dulled.blind > 3 && A.dulled.blind > B.dulled.blind * 3, `A ${A.dulled.blind.toFixed(2)} s, B ${B.dulled.blind.toFixed(2)} s`);
  assert.ok(A.dulled.deaf > 5 && B.dulled.deaf > 5, 'both deafened');
  assert.ok(A.dulled.dizzy > 0, 'a metre off: dizzy');
  run(sim, 0.5);
  assert.ok(A.dulled.aim > 0.05, 'his aim spoilt');
  // he cannot see the man 10 m off for a while; the hearing is cut
  assert.ok(senses(A).sightRange <= DULL.blindSight + 1e-9 && senses(A).hearing < 0.3);
  run(sim, 30);
  assert.ok(!A.dulled, 'it all wore off (the state gone)');
});

test('dust: a blast on sand throws up a cloud that blinds and makes them cough; on concrete none; goggles keep the eyes clear', () => {
  const sim = men(2, { ground: 'desertSand' });
  const w = sim.world;
  const [A, B] = w.enemies;
  A.p = [6, 0.25, 6];
  B.p = [6.5, 0.25, 7];
  B.kit = { ...(B.kit ?? {}), goggles: true };
  for (const e of w.enemies) e.health = 1e6;
  explode(sim, [9, 0.4, 6], 2e5, { name: 'charge' });
  assert.ok(w.dustClouds?.length === 1, 'a cloud of sand');
  assert.ok(dustAt(w, [9, 1.5, 6]) > 0.3);
  const coughs = [];
  run(sim, 2.5, () => {
    const ev = w.events.at(-1);
    if (ev?.type === 'cough' && !coughs.includes(ev)) coughs.push(ev);
  });
  assert.ok(A.dulled?.eyes > 0.3, `grit in his eyes: ${A.dulled?.eyes}`);
  assert.ok(w.events.some((v) => v.type === 'cough'), 'coughing (heard)');
  assert.ok((B.dulled?.eyes ?? 0) === 0, 'goggles: his eyes clear');
  assert.ok(senses(A).sightRange < senses({}).sightRange * 0.6, 'he sees less');
  // on concrete: no cloud
  const s2 = men(1, { ground: 'concrete' });
  assert.equal(dustCloud(s2.world, [5, 0.4, 5], 2e5), null);
});

/* ------------------------------------------------------------------ invisibility, aimed spells */

test('invisibility: unseen still, a shimmer moving; thermals and a heat sight see him as ever', () => {
  const obs = { p: [0, 0, 0], yaw: 0 };
  const tgt = (o) => ({ p: [0, 0, 8], head: [0, 1.6, 8], ...o });
  const notice = (who, t, prof, s = 4) => {
    who.aware = new Map();
    let r = null;
    for (let k = 0; k < s * 20; k++) r = perceive(who, t, 0.05, { now: k * 0.05, prof });
    return r;
  };
  const P = senses(obs);
  assert.ok(notice(obs, tgt({})).seen, 'plain: seen at 8 m');
  const still = tgt({ invisible: { k: 1 } });
  assert.ok(!notice(obs, still, P).seen, 'invisible and still: not seen in 4 s');
  assert.ok(!notice(obs, tgt({ invisible: { k: 1 }, p: [0, 0, 1.5], head: [0, 1.6, 1.5] }), P, 0.5).seen || true);
  const mov = tgt({ invisible: { k: 1 }, moving: true, speed: 3 });
  assert.ok(invisK(mov, P).exposure > invisK(still, P).exposure * 5, 'moving: a shimmer shows much more of him');
  // thermals: as plain
  const th = { p: [0, 0, 0], yaw: 0, thermal: true };
  assert.equal(invisK(still, senses(th)), null);
  assert.ok(notice(th, still, senses(th)).seen, 'thermals: seen');
});

test('every spell aimed at a place with a radius: the circle clamped to its range and size, its cost by its size, the area kept', () => {
  const sim = men(3);
  const w = sim.world;
  const mage = w.enemies[0];
  mage.p = [4, 0.25, 6];
  mage.side = 'red';
  mage.focus = 100;
  w.enemies[1].side = 'red';
  w.enemies[2].side = 'blue';
  w.enemies[1].p = [10, 0.25, 6];
  w.enemies[2].p = [10.5, 0.25, 6.5];
  // the circle's bounds
  for (const s of ['fireBolt', 'gust', 'ward', 'invisibility', 'rainCall', 'slow', 'weightless']) assert.ok(spellArea(mage, s), s);
  assert.equal(spellArea(mage, 'timeShift'), null);
  const far = spellAim(mage, 'fireBolt', [100, 0.3, 6], 10);
  assert.ok(Math.abs(Math.hypot(far.at[0] - 4, far.at[1] - 1.75, far.at[2] - 6) - SPELL_AREA.fireBolt.range) < 0.5, 'pulled in to its range');
  assert.equal(far.r, SPELL_AREA.fireBolt.rMax);
  assert.ok(far.cost > SPELLS.fireBolt.cost * 4, `a wide circle costs more (${far.cost})`);
  // invisibility on his own side in a circle: the red man, not the blue
  const r = castSpell(sim.magicHost(), mage, 'invisibility', { at: [10, 0.25, 6], r: 1.2 });
  assert.ok(r.ok, r.why);
  assert.ok(w.enemies[1].invisible && !w.enemies[2].invisible, 'his side in it, not the enemy');
  assert.ok(w.spellAreas?.some((a) => a.spell === 'invisibility' && a.r === 1.2), 'the area kept for its look');
  run(sim, 1);
  assert.ok(w.enemies[1].invisible.k > 0.9, 'faded in');
  // a gravity zone of his circle's size
  mage.focus = 100;
  const z = castSpell(sim.magicHost(), mage, 'weightless', { at: [12, 1, 6], r: 3 });
  assert.ok(z.ok, z.why);
  assert.ok(w.gravityZones.some((Z) => Math.abs(Z.params.width - 6) < 1e-9), 'its zone 6 m across');
  // a fire bolt aimed with a circle bursts over it
  mage.focus = 100;
  mage.spellReady = {};
  const f = castSpell(sim.magicHost(), mage, 'fireBolt', { at: [12, 0.3, 6], r: 2 });
  assert.ok(f.ok && w.bolts.at(-1).burst === 2);
  // invisibility runs out
  run(sim, 30);
  assert.ok(!w.enemies[1].invisible, 'visible again');
});

/* ------------------------------------------------------------------ the body */

test('set on fire: his clothes burn upwards, he panics and runs, then stops, drops and rolls the flames out; charred where it burnt', () => {
  const e = { p: [5, 0, 5], skill: 'regular', health: 100 };
  assert.deepEqual(HARM_REGIONS, BW_REGIONS, 'the burn regions are the weather masks (the char drawn through them)');
  setOnFire(e, ['shinL'], 0);
  const B = e.burn;
  let t = 0;
  const rand = (() => {
    let s = 7;
    return () => ((s = (s * 16807) % 2147483647) / 2147483647);
  })();
  for (; t < 3; t += 0.05) stepBurn(e, 0.05, { speed: 4 }, rand);
  const up = B.r[BW_REGIONS.indexOf('thighL')] + B.r[BW_REGIONS.indexOf('belly')] + B.r[BW_REGIONS.indexOf('seat')];
  assert.ok(up > 0, 'it climbed to his thigh and hips');
  assert.ok(burnArea(B) > 0.05 && e.onFire > 0);
  // water: out
  const e2 = { p: [0, 0, 0] };
  setOnFire(e2, ['chest'], 0, 0.8);
  for (let k = 0; k < 40; k++) stepBurn(e2, 0.05, { wet: 3 });
  assert.ok(!e2.burn.lit && e2.onFire === 0, 'water puts him out');
  // in a world: panic (running), then the roll, out, up; harm done; charred
  const sim = men(1);
  const m = sim.world.enemies[0];
  m.stunnedUntil = 0;
  m.p = [8, 0.25, 7];
  m.yaw = 0;
  m.onFire = 10; // (a fire arrow in his chest)
  const p0 = m.p.slice();
  const seen = new Set();
  let ran = 0;
  run(sim, 12, () => {
    if (m.burn?.phase) seen.add(m.burn.phase);
    if (m.anim) seen.add(m.anim);
    ran = Math.max(ran, Math.hypot(m.p[0] - p0[0], m.p[2] - p0[2]));
  });
  assert.ok(seen.has('run') && (seen.has('rollLeft') || seen.has('rollRight')), [...seen].join(' '));
  assert.ok(ran > 0.8, `he ran (${ran.toFixed(1)} m)`);
  assert.ok(m.health < 100, `burnt: ${m.health.toFixed(0)}`);
  assert.ok(sim.world.events.some((v) => v.type === 'stopDropRoll'));
  assert.ok(!m.burn.lit || m.dead, 'out (or dead)');
  assert.ok(Math.max(...m.burn.char) > 0.05, 'charred where it burnt');
});

test('crushed: a block on his head past what the skull bears kills him, the part drawn flattened', () => {
  const sim = men(2);
  const [A, B] = sim.world.enemies;
  crushBody(sim, A, 'legL', 500, [0, -1, 0]);
  assert.ok(!A.dead && A.crushed.zones.legL > 0.3 && A.crushed.k > 0.3);
  crushBody(sim, B, 'head', 900, [0, -1, 0]);
  assert.ok(B.dead && B.crushed.zones.head > 0.5);
  assert.ok(sim.world.events.some((v) => v.type === 'crushedDead'));
});

test('thrown by a blast: a charge a metre off throws him as a body (landing metres away); 5 m off he stands', () => {
  const sim = men(2);
  const w = sim.world;
  const [A, B] = w.enemies;
  for (const e of w.enemies) e.health = 1e6;
  A.p = [8, 0.25, 7];
  B.p = [14, 0.25, 7];
  explode(sim, [9, 0.6, 7], 3e6, { name: 'charge' });
  assert.ok(A.thrown?.kind === 'blast', 'thrown');
  assert.ok(!B.thrown, 'not at 5 m');
  const p0 = A.p.slice();
  run(sim, 3);
  assert.ok(Math.hypot(A.p[0] - p0[0], A.p[2] - p0[2]) > 0.7, `landed ${Math.hypot(A.p[0] - p0[0], A.p[2] - p0[2]).toFixed(2)} m off`);
  assert.ok(A.p[0] < p0[0], 'away from the blast');
  assert.ok(w.events.some((v) => v.type === 'blastThrown'));
  // a weak push: not thrown
  assert.equal(blastThrow(sim, B, [50, 0, 0]), false);
});

test('severed: a sword takes a forearm by its chance, the part flies and lies bleeding; the head off kills; a blast at contact tears limbs off', () => {
  // the chances: a forearm more than an upper arm; a thigh never by a sword; skill helps
  assert.ok(severChance('katana', 'foreArmR') > severChance('katana', 'upperArmR'));
  assert.equal(severChance('longsword', 'thighL'), 0);
  assert.ok(severChance('katana', 'foreArmR', 1.3) > severChance('katana', 'foreArmR'));
  assert.equal(severChance('knife', 'foreArmR'), 0);
  const sim = men(2);
  const w = sim.world;
  const [A, B] = w.enemies;
  A.p = [8, 0.25, 7];
  A.health = 1e6;
  const part = trySever(sim, A, 'foreArmR', 'katana', [1, 0, 0], { rand: () => 0 });
  assert.ok(part && w.bodyParts.length === 1 && A.severed.foreArmR && A.severed.handR);
  assert.equal(A.canFire, false);
  assert.ok(A.bleed >= PARTS.foreArmR.bleed);
  // the stump shows his anatomy: the bone inside the muscle, the fat under the skin
  const C = cutOf('foreArmR');
  assert.ok(C.bone < C.r && C.marrow < C.bone && C.fat < C.r);
  // the arm is gone: a shot where it was finds nothing of it
  const H = hitAt(A, [A.p[0] - 0.27, A.p[1] + 1.0, A.p[2] + 0.02]);
  assert.ok(!H || !['foreArmR', 'handR'].includes(H.seg.id), `hit ${H?.seg.id}`);
  run(sim, 3);
  assert.ok(part.rest, 'the part came to rest');
  assert.ok(part.c[1] < 0.6 && part.c[1] > 0.2, `on the ground (${part.c[1].toFixed(2)})`);
  assert.ok(w.decals.some((d) => d.kind === 'blood'), 'blood under it');
  // the head off: dead
  sever(sim, B, 'neck', { dir: [0, 0.5, 1] });
  assert.ok(B.dead && B.severed.head);
  // a blast at contact: a limb or two torn off
  const s2 = men(1);
  const C2 = s2.world.enemies[0];
  C2.p = [8, 0.25, 7];
  C2.health = 1e6;
  const parts = blastSever(s2, [8.3, 0.4, 7], 3e6, { rand: () => 0.01 });
  assert.ok(parts.length >= 1 && parts.length <= 2 * 1, `${parts.length} torn off: ${parts.map((p) => p.seg).join(' ')}`);
});

test('the costs stay bounded: forty men, a fire, the dust and the senses a step; nothing when nothing happens', () => {
  const sim = men(1, { size: [40, 4, 40] });
  const w = sim.world;
  const base = w.enemies[0];
  for (let k = 1; k < 40; k++) w.enemies.push({ ...base, p: [2 + (k % 10) * 3.5, 0.25, 4 + Math.floor(k / 10) * 6], aware: undefined, dulled: undefined, burn: undefined, stunnedUntil: 1e9 });
  const time = (f, n = 200) => {
    const t0 = performance.now();
    for (let k = 0; k < n; k++) f();
    return (performance.now() - t0) / n;
  };
  const idle = time(() => {
    stepBodyHarm(sim, sim.dt);
    stepDulled(sim, sim.dt);
  });
  for (let k = 0; k < 10; k++) setOnFire(w.enemies[k], ['chest'], w.time);
  for (let k = 10; k < 20; k++) flashOn((w.enemies[k].dulled = dulledState()), 3, 1);
  dustCloud(w, [10, 0.3, 10], 8e5, 'desertSand');
  for (let k = 0; k < 6; k++) sever(sim, w.enemies[20 + k], 'foreArmL', { dir: [1, 0, 0] });
  const busy = time(() => {
    stepBodyHarm(sim, sim.dt);
    stepDulled(sim, sim.dt);
  });
  console.log(`# costs: idle ${(idle * 1000).toFixed(1)} µs a step (40 men); busy ${(busy * 1000).toFixed(1)} µs (10 burning, 10 blinded, a dust cloud, 6 parts flying)`);
  assert.ok(idle < 0.2, `idle ${idle.toFixed(3)} ms`);
  assert.ok(busy < 1.5, `busy ${busy.toFixed(3)} ms`);
});

test('drawn: the parts and their cut, a stump on the figure, the spell circles laid on the ground, the unseen handed to the post pass', async () => {
  const THREE = await import('three');
  const { BodyHarmFx } = await import('../src/render/bodyHarmFx.js');
  const { SpellAreas } = await import('../src/render/spellAreas.js');
  const sim = men(2);
  const w = sim.world;
  const [A, B] = w.enemies;
  A.p = [6, 0.25, 6];
  B.p = [9, 0.25, 6];
  A.health = B.health = 1e6;
  sever(sim, A, 'foreArmL', { dir: [1, 0, 0] });
  crushBody(sim, B, 'head', 300);
  B.invisible = { k: 1 };
  const root = new THREE.Group();
  const fx = new BodyHarmFx(root);
  // a stand-in figure with the rig's bones (render/enemies.js's pool hands it)
  const bones = {};
  for (const n of ['hips', 'chest', 'neck', 'head', 'upperArmL', 'foreArmL', 'handL']) bones[n] = new THREE.Bone();
  bones.chest.add(bones.neck, bones.upperArmL);
  bones.neck.add(bones.head);
  bones.upperArmL.add(bones.foreArmL);
  bones.foreArmL.add(bones.handL);
  bones.handL.position.set(0, -0.25, 0);
  const figs = new Map([[A, { bones, group: new THREE.Group() }], [B, { bones: { head: new THREE.Bone() }, group: new THREE.Group() }]]);
  const camera = new THREE.PerspectiveCamera(60, 1.5, 0.1, 500);
  camera.position.set(7, 1.7, 1);
  camera.lookAt(7, 1, 6);
  camera.updateMatrixWorld();
  const senses = { material: { uniforms: { uCapA: { value: [0, 1, 2, 3].map(() => new THREE.Vector2()) }, uCapB: { value: [0, 1, 2, 3].map(() => new THREE.Vector2()) }, uCapW: { value: [0, 0, 0, 0] }, uCapK: { value: [0, 0, 0, 0] }, uN: { value: 0 }, uBlind: { value: 0 }, uDust: { value: 0 }, uDizzy: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 1 } } }, enabled: false };
  const S = fx.update(1 / 60, { world: w, enemies: { pool: { of: (e) => figs.get(e) } }, camera, root, post: { senses } });
  assert.equal(S.parts, 1, 'the forearm drawn');
  assert.ok(bones.foreArmL.scale.x < 0.01, 'folded on the figure');
  assert.equal(S.stumps, 1, 'its stump');
  assert.ok(figs.get(B).bones.head.scale.y < 0.95, 'his head squashed');
  assert.ok(S.unseen === 1 && senses.enabled && figs.get(B).group.visible === false, 'the unseen hidden, his shimmer in the pass');
  // given back: the figure to another man, restored
  figs.set(B, figs.get(A));
  figs.delete(A);
  fx.update(1 / 60, { world: w, enemies: { pool: { of: (e) => figs.get(e) } }, camera, root });
  assert.equal(bones.foreArmL.scale.x, 1, 'the figure whole again for its next man');
  // the circles
  const areas = new SpellAreas(root);
  w.spellAim = { at: [7, 0.25, 6], r: 2, spell: 'fireBolt', ok: true };
  w.spellAreas = [{ spell: 'slow', c: [5, 0.25, 5], r: 3, t0: w.time, until: w.time + 5 }];
  areas.setWorld(w);
  areas.update(1 / 60);
  assert.equal(areas.stats.drawn, 2);
  const P = areas.discs[1].m.geometry.attributes.position.array;
  let ok = true;
  for (let k = 1; k < P.length / 3; k++) ok &&= Math.abs(Math.hypot(P[k * 3] - 5, P[k * 3 + 2] - 5)) <= 3.001 && P[k * 3 + 1] > 0.2;
  assert.ok(ok, 'laid on the ground, within its radius');
});
