import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SCENARIOS, cloneScene } from './scenes.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { KRAKEN, spawnKraken, stepKrakens } from '../src/sim/kraken.js';
import { swellAt } from '../src/sim/swells.js';
import { damageOf } from '../src/vehicles/core/shipDamage.js';
import { snatchedOf } from '../src/vehicles/core/deckRagdoll.js';
import { KrakenRenderer } from '../src/render/kraken.js';
import { floorAt } from '../src/vehicles/water/frigateWorld.js';

/** The kraken scene (a frigate at sea, a kraken deep under her), the camera far off. */
function scene(edit) {
  const sc = cloneScene(SCENARIOS.kraken);
  edit?.(sc);
  const sim = createSimulation(sc);
  sim.world.eye = [-5000, 0, -5000];
  sim.step(sim.dt);
  return sim;
}

let RUN = null;
/** One attack watched: its arms in her rig and in each other, the men it takes, its voice. */
function attack() {
  if (RUN) return RUN;
  const sim = scene();
  const w = sim.world;
  const K = w.krakens[0], F = w.frigates[0];
  const R = { sim, w, K, F, rigWorst: 0, apartWorst: 0, held: 0, crushSteps: 0, bottomWorst: Infinity };
  const caps = () => K.target?.rigCapsules?.() ?? [];
  for (let k = 0; k < 1500 && K.state !== 'lurk' || k < 50; k++) {
    sim.step(sim.dt);
    if (K.state === 'crush' || K.state === 'drag') {
      R.crushSteps++;
      // no free point of an arm inside her rig (its own thickness in it at most a little)
      const T = K.target;
      for (const a of K.arms)
        for (let j = 2; j < a.n; j++) {
          if (a.grip[j] || a.eng[j]) continue;
          const q = T.toShip([a.x[j * 3], a.x[j * 3 + 1], a.x[j * 3 + 2]]);
          for (const c of caps()) {
            // (as the arms are kept: one going for a mast not off its own, one round her hull through the shrouds' feet)
            if ((a.path?.kind === 'mast' && c[7] === a.path.mast) || (a.path?.kind === 'hull' && c[8] === 'shroud')) continue;
            const ex = c[3] - c[0], ey = c[4] - c[1], ez = c[5] - c[2];
            const u = Math.max(0, Math.min(1, ((q[0] - c[0]) * ex + (q[1] - c[1]) * ey + (q[2] - c[2]) * ez) / (ex * ex + ey * ey + ez * ez)));
            const d = Math.hypot(q[0] - c[0] - ex * u, q[1] - c[1] - ey * u, q[2] - c[2] - ez * u);
            R.rigWorst = Math.max(R.rigWorst, c[6] + a.rad[j] * 0.85 - d);
          }
        }
    }
    R.held = Math.max(R.held, snatchedOf(w).filter((E) => E.held).length);
    if (K.state === 'crush' && k % 5 === 0) {
      // two arms' free points: never one through the other (their thickness apart, a little give)
      for (const a of K.arms)
        for (const b of K.arms) {
          if (b.i <= a.i) continue;
          for (let i = 4; i < a.n; i += 2)
            for (let j = 4; j < b.n; j += 2) {
              if (a.grip[i] || a.eng[i] || b.grip[j] || b.eng[j]) continue;
              const d = Math.hypot(a.x[i * 3] - b.x[j * 3], a.x[i * 3 + 1] - b.x[j * 3 + 1], a.x[i * 3 + 2] - b.x[j * 3 + 2]);
              R.apartWorst = Math.max(R.apartWorst, (a.rad[i] + b.rad[j]) * 0.9 - d);
            }
        }
    }
    const fy = floorAt(w, K.p[0], K.p[2], K.level);
    R.bottomWorst = Math.min(R.bottomWorst, K.p[1] - fy);
  }
  return (RUN = R);
}

test('its arms are kept out of her masts, yards and shrouds, and out of each other', () => {
  const R = attack();
  assert.ok(R.crushSteps > 100, 'it had her');
  assert.ok((R.K.rigHits ?? 0) > 0, 'her rig was in their way');
  // (checked after its step: the arms' own segments may pull a point back in a little)
  assert.ok(R.rigWorst < 1.0, `in her rig at most ${R.rigWorst.toFixed(2)} m`);
  assert.ok((R.K.apart ?? 0) >= 0);
  assert.ok(R.apartWorst < 0.8, `free points of two arms in each other at most ${R.apartWorst.toFixed(2)} m`);
});

test('it takes a man off her deck: lifted in its arm, his body swinging, dragged under', () => {
  const R = attack();
  const { K, F, w } = R;
  assert.ok(K.taken.length >= 1, `${K.taken.length} men taken`);
  assert.ok(R.held >= 1, 'held in an arm (a body in the world’s physics)');
  for (const m of K.taken) {
    assert.ok(m.dead && m.taken === 'kraken', `${m.name}: dragged under`);
    assert.ok(F.crew.men.includes(m), 'one of hers');
  }
  assert.ok(w.events.some((e) => e.type === 'kraken' && e.kind === 'snatched'));
  // its voice: a roar as it broke the surface, took her, took a man
  assert.ok(w.events.filter((e) => e.type === 'roar' && e.kind === 'kraken').length >= 3);
  // the holes it stove in her are drawn (her damage's marks: the kraken's breach)
  assert.ok(damageOf(F).marks.some((mk) => mk.kind === 'crush'));
});

test('the sea’s bottom stops it: in the open sea’s 30 m it lurks on the bottom, not under it; its arms over it', () => {
  const R = attack();
  assert.ok(R.bottomWorst >= KRAKEN.belly * KRAKEN.size - 0.05, `its belly over the bottom (${R.bottomWorst.toFixed(2)} m)`);
  const K = R.K;
  const fy = floorAt(R.w, K.p[0], K.p[2], K.level);
  for (const a of K.arms) for (let j = 1; j < a.n; j++) assert.ok(a.x[j * 3 + 1] >= fy + a.rad[j] - 0.01);
  // a kraken told to lurk at 60 m in 30 m of water lies on the bottom
  const sim = scene((sc) => sc.objects.splice(1, 2));
  const K2 = spawnKraken(sim.world, { at: [300, 300], depth: 60 });
  for (let k = 0; k < 300; k++) stepKrakens(sim, 0.1);
  const f2 = floorAt(sim.world, K2.p[0], K2.p[2], K2.level);
  assert.ok(K2.p[1] >= f2 + KRAKEN.belly * K2.size - 0.05, `on the bottom (${(K2.p[1] - f2).toFixed(1)} m over it)`);
  assert.ok(K2.p[1] < K2.level - 15);
});

test('ships and boats ride its swell', () => {
  const sim = scene((sc) => {
    sc.objects[2].params.attack = 'none';
  });
  const w = sim.world;
  const F = w.frigates[0], K = w.krakens[0];
  for (let k = 0; k < 20; k++) sim.step(sim.dt);
  const y0 = F.ship.toWorld([0, 0, 0])[1];
  // a swell right under her (as when it comes up beneath her)
  const b = F.ship.body;
  K.swell.x = b.X;
  K.swell.z = b.Z;
  K.swell.r = 22;
  K.swell.h = 2.2;
  assert.ok(Math.abs(swellAt(w, b.X, b.Z) - 2.2) < 1e-6);
  let top = -Infinity;
  for (let k = 0; k < 40; k++) {
    K.swell.x = b.X;
    K.swell.z = b.Z;
    K.swell.h = 2.2;
    sim.step(sim.dt);
    top = Math.max(top, F.ship.toWorld([0, 0, 0])[1]);
  }
  assert.ok(top - y0 > 0.8, `she rose on it (${(top - y0).toFixed(2)} m)`);
});

test('a boat in its arms is pulled for real: its own way through the water, the water’s drag on it', () => {
  const sim = scene((sc) => {
    sc.objects[1] = { type: 'rowBoat', params: { length: 5.5, beam: 1.9, depth: 0.9, crew: 0, moored: false }, x: 30, z: 30, y: 7.5 };
    sc.objects[2].params.attack = 'none';
  });
  const w = sim.world;
  for (let k = 0; k < 10; k++) sim.step(sim.dt);
  const f = w.floats[0];
  const K = w.krakens[0];
  K.p[0] = 55;
  K.p[2] = 40;
  K.p[1] = w.sea.level - 25;
  K.attack(f);
  const X0 = f.body.X, Z0 = f.body.Z;
  let vmax = 0;
  for (let k = 0; k < 400 && K.state !== 'drag'; k++) {
    sim.step(sim.dt);
    vmax = Math.max(vmax, Math.hypot(f.body.vx ?? 0, f.body.vz ?? 0));
  }
  assert.ok(K.target?.rowed, 'a boat with a way of its own');
  assert.ok(vmax > 0.3, `its way under the arms' pull (${vmax.toFixed(2)} m/s)`);
  assert.ok(Math.hypot(f.body.X - X0, f.body.Z - Z0) > 1, 'moved');
  assert.ok(K.target.hv[0] === 0 && K.target.hv[1] === 0, 'not the old drift');
});

test('hurt past bearing it flees in a cloud of its ink (drawn: a slick on the sea, a cloud under it)', () => {
  const sim = scene();
  const w = sim.world;
  const K = w.krakens[0];
  for (let k = 0; k < 600 && K.state !== 'crush'; k++) sim.step(sim.dt);
  K.health = 0.2;
  K.flinch(0.9, K.p);
  assert.equal(K.state, 'submerge');
  assert.equal(w.inkClouds?.length, 1, 'ink');
  assert.ok(w.events.some((e) => e.type === 'kraken' && e.kind === 'ink'));
  assert.ok(w.events.some((e) => e.type === 'roar' && e.kind === 'kraken'), 'its roar as it flees');
  for (let k = 0; k < 20; k++) sim.step(sim.dt);
  const R = new KrakenRenderer(new THREE.Group());
  assert.equal(R.drawInk(w), 7, 'a slick and six blobs');
  assert.ok(R.ink.visible);
  // gone after a while
  w.time += KRAKEN.ink + 1;
  sim.step(sim.dt);
  assert.equal(w.inkClouds.length, 0);
  assert.equal(R.drawInk(w), 0);
});
