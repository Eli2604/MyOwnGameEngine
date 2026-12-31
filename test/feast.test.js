// The king's feast in the castle's great hall and the jester's fire show (PLAN3 BT: library/models/greatHall.json,
// sim/feast.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAT } from '../src/sim/materials.js';
import { F_BURNING } from '../src/sim/world.js';
import { SCENARIOS, cloneScene } from './scenes.js';
import { createSimulation, buildWorld } from '../src/sim/createSimulation.js';
import { setFeast, feastTime, showAt, JESTER_ACTS, SHOW_T, BREATH, FEAST_DRESS } from '../src/sim/feast.js';
import { StoryRunner } from '../src/story/runner.js';
import { newStory, addNode, addEdge } from '../src/story/story.js';

const finite = (v) => (Array.isArray(v) ? v.every(finite) : Number.isFinite(v));
const feastScene = (time = 20.5) => {
  const sc = cloneScene(SCENARIOS.feast);
  sc.weather = { ...sc.weather, time };
  return createSimulation(sc);
};
const run = (sim, s) => {
  for (let t = 0; t < s - 1e-9; t += 0.1) sim.step(0.1);
};

test('the great hall stands in the castle: walls, its roof, the dais and throne, tables, tapestries, the fireplace lit, candles', () => {
  const sim = createSimulation({ ...cloneScene(SCENARIOS.fantasy), zone: 'castle', noFire: false });
  const w = sim.world;
  assert.equal(w.feasts?.length, 1, 'its feast');
  const F = w.feasts[0];
  const P = SCENARIOS.fantasy.zones.castle;
  const hall = P.objects.find((o) => o.type === 'greatHall');
  assert.ok(hall && hall.rotation === -90, 'turned with the castle');
  assert.equal(F.seats.filter((s) => s.role === 'king').length, 1);
  assert.ok(F.seats.filter((s) => s.role === 'bench').length >= 8);
  // fabric on its walls (the tapestries), oak (its furniture), candles and torches (light), a fire in the hearth
  let fabric = 0, oak = 0;
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (w.owner[i] !== P.objects.indexOf(hall)) continue;
    if (w.mat[i] === MAT.fabric) fabric++;
    if (w.mat[i] === MAT.oak) oak++;
  }
  assert.ok(fabric > 50 && oak > 200, `tapestries ${fabric}, furniture ${oak}`);
  assert.ok(w.heaters.filter((h) => h.kind === 'candle').length >= 20, 'candles');
  assert.ok(w.heaters.filter((h) => h.label === 'torch').length >= 4, 'torches in sconces');
  // the hall inside the castle's walls, behind the pond (its front wall north of the courtyard's middle)
  const zs = F.box.map((q) => q[2] + P.origin[2]);
  assert.ok(Math.min(...F.box.map((q) => q[0] + P.origin[0])) > 112 && Math.max(...zs) < 60);
  run(sim, 3);
  const hearth = F.hearth;
  let burning = 0;
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    const [x, y, z] = w.coords(i);
    if (w.flags[i] & F_BURNING && Math.hypot((x + 0.5) * w.h - hearth[0], (z + 0.5) * w.h - hearth[2]) < 1.2) burning++;
  }
  assert.ok(burning > 3, `the fire in the hearth: ${burning}`);
});

test('the feast starts at dusk: the king on his throne, the guests seated, servants, minstrels, the jester', () => {
  assert.ok(feastTime(19) && feastTime(23.5) && feastTime(0.5) && !feastTime(14) && !feastTime(8));
  const day = feastScene(14);
  run(day, 1);
  assert.equal(day.world.feasts[0].state, 'waiting', 'not by day');
  const sim = feastScene(20.5);
  run(sim, 1);
  const F = sim.world.feasts[0];
  assert.equal(F.state, 'on');
  assert.ok(sim.world.events.some((e) => e.type === 'feast' && e.what === 'start'));
  const roles = (r) => F.people.filter((P) => P.role === r);
  assert.equal(roles('king').length, 1);
  assert.equal(roles('king')[0].e.outfit.id, 'royal');
  assert.equal(roles('jester')[0].e.outfit.id, 'jester');
  assert.equal(roles('servant').length, 2);
  assert.equal(roles('minstrel').length, 2);
  const seated = F.people.filter((P) => P.e.seated);
  assert.equal(seated.length, F.seats.length, 'every seat taken');
  for (const P of seated) {
    assert.equal(P.e.seated.by, P.e);
    assert.ok(Math.abs(P.e.p[1] - (P.e.seated.p[1] - 0.47)) < 1e-6, 'sitting on it');
  }
  assert.ok(F.people.every((P) => P.e.actTask === 'feast' && P.e.civilian), 'their AI held off');
  run(sim, 12);
  const anims = new Set(F.people.filter((P) => P.role === 'guest').map((P) => P.e.anim));
  assert.ok([...anims].some((a) => ['eatSit', 'drinkSit', 'talkSit', 'applaudSit', 'laughSit'].includes(a)), [...anims].join());
  // the servants go to and fro
  const sv = roles('servant')[0];
  assert.ok(sv.e.p[2] !== F.door[2] || sv.e.p[0] !== F.door[0], 'a servant has gone in');
  // the dress: plain data (a later branch's king and knights can take it)
  assert.equal(JSON.stringify(FEAST_DRESS.king), JSON.stringify(JSON.parse(JSON.stringify(FEAST_DRESS.king))));
  assert.equal(FEAST_DRESS.knight(0).id, 'knight');
});

test("a story starts the feast: { feast: 'start' }; and stops it", () => {
  const sim = feastScene(10);
  run(sim, 0.5);
  const F = sim.world.feasts[0];
  assert.equal(F.state, 'waiting');
  const S = newStory('The feast');
  const n = addNode(S, { kind: 'moment', label: 'The king calls for his feast' });
  addEdge(S, S.nodes[0].id, n.id, { action: { feast: 'start' } });
  new StoryRunner({ getSim: () => sim, say() {}, load() {} }).start(S);
  assert.equal(F.state, 'on');
  const n0 = sim.world.enemies.length;
  setFeast(sim.world, 'stop');
  assert.equal(F.state, 'waiting');
  assert.ok(sim.world.enemies.length < n0, 'the hall emptied');
});

test("the jester's show: torches on their arcs carry real fire; poi; the acts in turn; the hall claps", () => {
  assert.deepEqual(JESTER_ACTS.map((a) => a.act), ['bow', 'juggle', 'breathe', 'poi', 'bow']);
  const Fr = { p: [0, 0, 0], f: [1, 0, 0], a: [0, 0, -1] };
  const S = showAt(5, Fr);
  assert.equal(S.act, 'juggle');
  assert.equal(S.torches.length, 3);
  for (const q of S.torches) assert.ok(q[1] > 1 && q[1] < 2.1 && finite(q), 'up in the air before him');
  // the torches move: a moment later they are elsewhere
  const S2 = showAt(5.2, Fr);
  assert.ok(S.torches.some((q, k) => Math.hypot(q[0] - S2.torches[k][0], q[1] - S2.torches[k][1], q[2] - S2.torches[k][2]) > 0.05));
  const sim = feastScene(20.5);
  run(sim, 6); // (into the juggling)
  const F = sim.world.feasts[0];
  assert.equal(F.show.act_, 'juggle');
  const hs = F.heaters.slice(0, 3);
  assert.ok(hs.every((h) => h.on && h.power > 0 && sim.world.heaters.includes(h)), 'three lit torches: heaters of the fire simulation');
  const t0 = hs.map((h) => h.pos.slice());
  run(sim, 0.3);
  assert.ok(hs.some((h, k) => Math.hypot(h.pos[0] - t0[k][0], h.pos[1] - t0[k][1], h.pos[2] - t0[k][2]) > 0.05), 'their flames move with them');
  // the air above a torch head is heated
  const a = sim.world.airIdx(...hs[0].pos.map((v, k) => Math.floor((v + (k === 1 ? 0.25 : 0)) / sim.world.ah)));
  assert.ok(sim.world.airT[a] > sim.world.ambient + 5, `hot air over a torch: ${sim.world.airT[a]}`);
  run(sim, 24); // (the breath, the poi)
  const types = sim.world.events.map((e) => e.type);
  assert.ok(types.includes('fireBreath') && types.includes('applause'));
  assert.ok(sim.world.events.some((e) => e.type === 'jesterAct' && e.act === 'poi'));
  assert.ok(Number.isFinite(SHOW_T) && SHOW_T > 20);
});

test('fire breathing heats the air, and sets a tapestry within its reach alight; the guests near flinch', () => {
  const sim = feastScene(20.5);
  const w = sim.world;
  run(sim, 1);
  const F = w.feasts[0];
  const je = F.people.find((P) => P.role === 'jester').e;
  // a tapestry hung right where his breath goes: he turns to it, close
  const T = F.tapestries[1];
  // (the back wall's: the fabric furthest to -z, in the middle of the hall's length, at mid height)
  let tap = null;
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (w.mat[i] !== MAT.fabric) continue;
    const c = w.center(...w.coords(i));
    if (c[1] > 2.4 && c[1] < 3.2 && (!tap || c[2] < tap[2] - 1e-6 || (Math.abs(c[2] - tap[2]) < 1e-6 && Math.abs(c[0] - 8) < Math.abs(tap[0] - 8)))) tap = c;
  }
  assert.ok(tap && T, 'a tapestry');
  // (stand him so the jet, up and out, reaches the tapestry's middle)
  const d = [BREATH.len * 0.78 * 0.7, BREATH.len * 0.62 * 0.7];
  F.t = JESTER_ACTS[0].dur + JESTER_ACTS[1].dur - 0.5; // (just before the breathing)
  let lit = 0, hot = 0;
  for (let k = 0; k < 80; k++) {
    // facing the back wall (-z), close before the tapestry
    je.p = [tap[0], F.jester.p[1], tap[2] + d[0] + 0.3];
    je.yaw = Math.PI;
    sim.step(0.1);
    if (F.show.breath?.on) {
      const B = F.show.breath;
      const q = [B.p[0] + B.dir[0] * 1.2, B.p[1] + B.dir[1] * 1.2, B.p[2] + B.dir[2] * 1.2];
      const a = w.airIdx(Math.floor(q[0] / w.ah), Math.floor(q[1] / w.ah), Math.floor(q[2] / w.ah));
      hot = Math.max(hot, w.airT[a]);
    }
  }
  for (let k = 0; k < w.solidCount; k++) if (w.mat[w.solids[k]] === MAT.fabric && w.flags[w.solids[k]] & F_BURNING) lit++;
  assert.ok(hot > w.ambient + 100, `the jet's air: ${hot.toFixed(0)} °C`);
  assert.ok(F.lit > 0 && lit > 0, `the tapestry caught: ${lit} burning (${F.lit} lit)`);
  assert.ok(F.flinches > 0, 'they flinched');
  // with the jester on the open floor (the show as it is), the tapestries are out of reach
  const s2 = feastScene(20.5);
  run(s2, 30);
  let lit2 = 0;
  for (let k = 0; k < s2.world.solidCount; k++) if (s2.world.mat[s2.world.solids[k]] === MAT.fabric && s2.world.flags[s2.world.solids[k]] & F_BURNING) lit2++;
  assert.equal(lit2, 0, 'nothing caught from the open floor');
});

test('the feast: no NaN anywhere (its people, the show, its heaters)', () => {
  const sim = feastScene(20.5);
  run(sim, SHOW_T + 2);
  const F = sim.world.feasts[0];
  for (const P of F.people) assert.ok(finite(P.e.p) && Number.isFinite(P.e.yaw), P.e.name);
  for (const h of F.heaters) assert.ok(finite(h.pos), 'heater');
  assert.ok(finite(F.show.torches.flat()) && finite(F.show.poi.flat()));
});

test("the feast's opening camera (and the hall spot) stand in the hall with a clear view down it, not inside its front wall", () => {
  const { world: w } = buildWorld(cloneScene(SCENARIOS.feast));
  const at = (p) => w.mat[Math.floor(p[0] / w.h) + w.nx * (Math.floor(p[1] / w.h) + w.ny * Math.floor(p[2] / w.h))];
  for (const [cam, look] of [[SCENARIOS.feast.view.camera, SCENARIOS.feast.view.target], [SCENARIOS.feast.view.shots.hall.camera, SCENARIOS.feast.view.shots.hall.target]]) {
    assert.equal(at(cam), 0, `the camera in air: ${cam}`);
    // (nothing solid on the first half of its line of sight: the floor and the tables lie further on)
    for (let t = 0; t <= 0.5; t += 0.02) assert.equal(at(cam.map((c, i) => c + (look[i] - c) * t)), 0, `clear at ${t.toFixed(2)}`);
  }
});
