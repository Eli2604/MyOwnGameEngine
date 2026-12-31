import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openScenario } from './scenes.js';
import { defaultParams } from '../src/models/index.js';
import { createSimulation } from '../src/sim/createSimulation.js';
import { stepCarList } from '../src/sim/cars.js';
import { startEngine, pedals } from '../src/sim/carPhysics.js';
import { marksOf, marksStats, footfall, trackFeet, beastFoot } from '../src/sim/groundMarks.js';
import { snowPress, GC } from '../src/sim/contactImage.js';
import { SPECIES, footOfSpecies } from '../src/files/creatures.js';
import { dogFoot } from '../src/sim/dogs.js';

// The user, 2026-12-24: "the freezing morning scene: the human doesn't leave a trail in the snow any
// longer?!" The driver's walk to his car and round it (sim/occupants.js) is stepped before the step's
// men are watched moving (Simulation menInPlants: their feet), so it left no print; and the contact
// image's snow rule (FEAT-246) packed snow only up to what a pressure packs it to, so a boot on settled
// or trodden snow left nothing. Both in the scene's own world (?scenario=winterMorning).

function winterMorning() {
  const sc = openScenario('winterMorning');
  for (const o of sc.objects) o.params = { ...defaultParams(o.type), ...o.params };
  const sim = createSimulation(sc);
  sim.step(0.1);
  return { sim, w: sim.world, F: sim.world.snow };
}

test('winterMorning: the driver walking to his car leaves boot prints a stride apart in the yard\'s snow', () => {
  const { sim, w, F } = winterMorning();
  const man = w.enemies.find((e) => e.civilian);
  assert.ok(man, 'the driver');
  const d0 = Float32Array.from(F.depth);
  let walked = 0;
  for (let t = 0; t < 30; t += 0.1) {
    sim.step(0.1);
    if (man.anim === 'walk') walked += 0.1;
  }
  assert.ok(walked > 2, `he walked (${walked.toFixed(1)} s)`);
  const P = marksOf(w).prints.filter((p) => p.kind === 'snow');
  assert.ok((marksStats(w).stampsBy.person ?? 0) >= 4 && P.length >= 4, `his prints in the snow: ${P.length} (stamps ${JSON.stringify(marksStats(w).stampsBy)})`);
  // a stride apart (one foot then the other: the pace along his way, his feet ~0.2 m apart)
  const gaps = [];
  for (let k = 1; k < P.length; k++) gaps.push(Math.hypot(P[k].x - P[k - 1].x, P[k].z - P[k - 1].z));
  gaps.sort((a, b) => a - b);
  const mid = gaps[gaps.length >> 1];
  assert.ok(mid > 0.5 && mid < 1.1, `a stride apart: ${mid.toFixed(2)} m (${gaps.map((g) => g.toFixed(2)).join(', ')})`);
  // each a dent in the snow field (thinner and denser there), a few cm in the night's 10 cm
  for (const p of P) {
    const j = F.cell(p.x, p.z);
    assert.ok(d0[j] - F.depth[j] > 0.02 && p.d > 0.02, `pressed at ${p.x.toFixed(2)}, ${p.z.toFixed(2)}: ${((d0[j] - F.depth[j]) * 100).toFixed(1)} cm`);
  }
});

test('winterMorning: a car driven across the yard packs the snow under its wheels only, between them it stays', () => {
  const { sim, w, F } = winterMorning();
  // (the red car, frosted and left standing: driven along the yard by hand)
  const c = w.cars[2];
  const z = c.z;
  c.player = true;
  startEngine(c);
  const ctx = { world: w, sim };
  for (let t = 0; t < 7; t += 1 / 30) {
    c.input = t < 1 ? { throttle: 0, brake: 1, steer: 0 } : { ...pedals(c, Math.max(0, Math.min(0.6, (4 - (c.u ?? 0)) * 0.4)), 0), steer: 0 };
    w.time += 1 / 30;
    stepCarList([c], 1 / 30, ctx);
  }
  assert.ok(c.x > 14, `it drove (${c.x.toFixed(1)})`);
  const x = 12.5, zt = z + c.spec.track / 2;
  const under = F.depthAt(x, zt), between = F.depthAt(x, z);
  assert.ok(under < between * 0.8, `under the wheel ${(under * 100).toFixed(1)} cm, between the wheels ${(between * 100).toFixed(1)} cm`);
  assert.ok(between > 0.095, `between the wheels the night's snow (${(between * 100).toFixed(1)} cm)`);
});

test('firm snow still takes a boot\'s print; a ball marks only soft snow; fresh powder takes a deeper print', () => {
  const S = GC.surfaces.snow;
  const boot = 95 * 9.81 * 1.15 / 0.026;
  // the rule: a boot landing on settled snow (450 kg/m³, denser than a boot packs it: ~390)
  const firm = snowPress(0.1, 450, boot, true);
  assert.ok(firm && 0.1 - firm.d > 0.003, `a boot on settled snow: ${firm ? ((0.1 - firm.d) * 1000).toFixed(1) : 0} mm`);
  assert.ok(Math.abs(firm.d * firm.rho - 0.1 * 450) < 1e-9, 'its mass kept');
  // trodden snow (packed by boots already): each landing packs it a little more
  const trod = snowPress(0.1, 390, boot, true);
  assert.ok(trod && 0.1 - trod.d > 0.003, 'a boot on a trodden path');
  // a ball (~1 kPa, no print) on settled snow: nothing; on fresh powder a little
  assert.equal(snowPress(0.1, 450, 1000, false), null, 'a ball on firm snow: nothing');
  const ball = snowPress(0.1, S.rhoFresh, 1000, false);
  assert.ok(ball && 0.1 - ball.d < 0.015, 'a ball on fresh powder: a shallow trail');
  // fresh powder on top: the deeper print
  const fresh = snowPress(0.1, S.rhoFresh, boot, true);
  assert.ok(0.1 - fresh.d > 10 * (0.1 - firm.d), `fresh powder ${((0.1 - fresh.d) * 1000).toFixed(0)} mm, firm ${((0.1 - firm.d) * 1000).toFixed(1)} mm`);
  // in the scene's world: a walker over the yard where its snow has settled hard
  const { w, F } = winterMorning();
  for (let j = 0; j < F.rho.length; j++) if (F.depth[j] > 0) F.rho[j] = 450;
  const st = {};
  const before = marksOf(w).prints.length;
  for (let x = 3; x < 9; x += 0.05) footfall(w, st, [x, 0.2, 2.5], Math.PI / 2, 0.05, 0.05 / 1.4, { by: 'person', weight: 95, sole: 'boot' });
  const P = marksOf(w).prints.slice(before);
  assert.ok(P.length >= 6 && P.every((p) => p.kind === 'snow' && p.d > 0.003), `prints on settled snow: ${P.map((p) => (p.d * 1000).toFixed(1)).join(', ')} mm`);
});

test('winterMorning: a dog and a horse crossing the yard leave their prints in its snow', () => {
  const { w } = winterMorning();
  const dog = { p: [4, 0.2, 2], yaw: Math.PI / 2, kg: 32, size: 1 };
  for (let k = 0; k < 120; k++) {
    dog.p[0] += 0.05;
    trackFeet(w, dog, 1 / 30, { by: 'dog', weight: 32, legs: 4, foot: dogFoot(dog), gauge: 0.11, pace: 0.3 });
  }
  const horse = { p: [4, 0.2, 23], yaw: Math.PI / 2 };
  const H = SPECIES.horse;
  for (let k = 0; k < 120; k++) {
    horse.p[0] += 0.06;
    trackFeet(w, horse, 1 / 30, { by: 'horse', weight: H.kg, legs: 4, foot: beastFoot(footOfSpecies(H, 1)), gauge: H.shoulder * 0.35, pace: H.shoulder * 0.45 });
  }
  const P = marksOf(w).prints.filter((p) => p.kind === 'snow');
  const paws = P.filter((p) => p.shape === 4).length, hooves = P.filter((p) => p.shape === 3).length;
  assert.ok(paws >= 5 && hooves >= 5, `paws ${paws}, hooves ${hooves} in the snow`);
});
