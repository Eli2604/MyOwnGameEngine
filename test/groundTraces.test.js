import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { GC, newContactImage, drawContacts, imageStats, shareLoads, snowTarget, bekkerSink, texelAt } from '../src/sim/contactImage.js';
import { marksOf, marksStats, stampContacts, footfall, rutAt } from '../src/sim/groundMarks.js';
import { loadTraceScene, stepTraceScene, sceneLoads, rigGround, TRACES } from '../src/sim/traceRigs.js';
import { propGround } from '../src/sim/groundProps.js';
// (the cart's wheels' gauge: its rig file's, public/examples/rigs/ground-props.rig.json, FEAT-258)
const GA = propGround('ground-props#cart').parts[0].across;

// FEAT-246: every rigged thing's parts on the ground drawn into one contact image (seen from below:
// pressure, traction, slip, motion), applied by the surface's rules; loads shared by what links them.

function ground(material, { moist, size = [40, 4, 16], weather = {} } = {}) {
  const sim = createSimulation({ world: { size, h: 0.2, ground: material }, weather: { ambient: 15, windSpeed: 0, ...weather }, objects: [], noFire: true });
  const w = sim.world;
  if (moist != null) for (let i = 0; i < w.N; i++) if (w.mat[i]) w.moist[i] = moist;
  return { sim, w };
}
const snowy = (fresh = false) => {
  const g = ground('soil', { weather: { ambient: -6, snowCover: 0.25, sunshine: 0 } });
  // (fresh: new powder, 100 kg/m³, as it falls)
  if (fresh) g.w.snow.rho.fill(100);
  return g;
};
const run = async (w, name, T, at = {}) => {
  const scn = await loadTraceScene(name, { x: 6, y: 0.2, z: 8, yaw: Math.PI / 2, ...at });
  for (let t = 0; t < T; t += 1 / 30) {
    w.time += 1 / 30;
    stepTraceScene(w, scn, 1 / 30);
  }
  return scn;
};

test('the image: a part drawn by its shape, its pressure its load over its area, to its heel or toe by its bias', () => {
  const I = newContactImage();
  assert.equal(I.cell, GC.image.cell, 'the cell from the file');
  const sole = { shape: 'ellipse', x: 1, z: 1, yaw: 0, L: 0.28, W: 0.11, load: 800 };
  drawContacts(I, [sole]);
  const A = (Math.PI / 4) * 0.28 * 0.11;
  const s = imageStats(I);
  assert.ok(s.texels >= 6 && s.texels <= 20, `a sole covers ~${s.texels} texels of 5 cm`);
  const mid = I.p[texelAt(I, 1.0, 1.0)];
  assert.ok(Math.abs(mid - 800 / A) / (800 / A) < 0.3, `its pressure ${(mid / 1000).toFixed(1)} kPa ≈ load / area ${(800 / A / 1000).toFixed(1)} kPa`);
  // to the toe (+ along its heading, +z at yaw 0)
  drawContacts(I, [{ ...sole, bias: 0.8 }]);
  const toe = I.p[texelAt(I, 1.0, 1.07)], heel = I.p[texelAt(I, 1.0, 0.93)];
  assert.ok(toe > heel * 2, `pushing off: toe ${(toe / 1000).toFixed(0)} kPa, heel ${(heel / 1000).toFixed(0)} kPa`);
  // a ball's small patch: at least the texel under it
  drawContacts(I, [{ shape: 'disc', x: 2, z: 2, r: 0.01, load: 4 }]);
  assert.equal(imageStats(I).texels, 1, 'a part smaller than a texel still marks the one under it');
  // its slip and motion kept per texel (the hardest pressing part's)
  drawContacts(I, [{ shape: 'box', x: 1, z: 1, yaw: 0, L: 0.6, W: 0.6, load: 1000, slip: 0.8, vx: 0, vz: 0.8 }]);
  const t = texelAt(I, 1, 1);
  assert.ok(Math.abs(I.slip[t] - 0.8) < 1e-6 && Math.abs(I.vz[t] - 0.8) < 1e-6 && I.part[t] === 1, 'slip, motion and its part in the texel');
});

test('the surfaces\' rules from the file: snow packs by its pressure (a ball a little, a boot more, a hoof most); Bekker on soil', () => {
  const ball = snowTarget(900), boot = snowTarget(35000), hoof = snowTarget(150000);
  assert.ok(ball < 130 && boot > 330 && boot < 450 && hoof > 520, `kg/m³: ball ${ball.toFixed(0)}, boot ${boot.toFixed(0)}, hoof ${hoof.toFixed(0)}`);
  const mud = { n: 0.5, kc: 4, kphi: 400 }, soil = { n: 0.9, kc: 50, kphi: 6000 };
  assert.ok(bekkerSink(mud, 35000, 0.11) > bekkerSink(soil, 35000, 0.11) * 1.8, 'mud gives far more than firm soil');
});

test('the loads: a rider on his horse, a cart hitched to it, a crate pushed by a man', () => {
  const hoof = () => ({ touch: true, slip: 0 });
  const horse = { id: 'horse', mass: 500, contacts: [hoof(), hoof(), hoof(), hoof()] };
  const rider = { id: 'rider', mass: 80, contacts: [] };
  const wheel = () => ({ touch: true, rolling: true, S: { kind: 'snow' } });
  const cart = { id: 'cart', mass: 400, contacts: [wheel(), wheel()] };
  const R = shareLoads([horse, rider, cart], [{ kind: 'carry', from: 'rider', to: 'horse' }, { kind: 'hitch', from: 'cart', to: 'horse', share: 0.1 }]);
  assert.ok(Math.abs(R.ground.horse - (500 + 80 + 40) * 9.81) < 1, `the horse bears itself, its rider and the tongue: ${R.ground.horse.toFixed(0)} N`);
  assert.ok(Math.abs(R.ground.cart - 360 * 9.81) < 1 && Math.abs(cart.contacts[0].load - 180 * 9.81) < 1, 'the cart\'s wheels the rest');
  assert.ok(horse.contacts[0].traction > 0 && Math.abs(horse.contacts.reduce((a, c) => a + c.traction, 0) - R.resist.cart) < 1e-6, 'the cart\'s rolling resistance pulled through the hooves');
  // a man pushing a crate: its friction through his planted boots, his load to his toes
  const boot = (slip) => ({ touch: true, slip });
  const man = { id: 'man', mass: 80, contacts: [boot(0), { touch: false }] };
  const crate = { id: 'crate', mass: 120, contacts: [{ touch: true, slip: 0.8, mu: 0.3 }] };
  shareLoads([man, crate], [{ kind: 'push', from: 'man', to: 'crate' }]);
  assert.ok(Math.abs(man.contacts[0].traction - 0.3 * 120 * 9.81) < 1e-6 && man.contacts[1].traction === 0, 'the planted boot pushes the crate\'s friction, the swinging one nothing');
  assert.ok(man.contacts[0].bias >= GC.load.toeShift, 'on his toes');
});

test('a horse pulling a cart in snow: the hooves\' prints and the cart\'s two ruts, the snow between them untouched', async () => {
  const { w } = snowy();
  const S = w.snow;
  const scn = await run(w, 'horseCart', 9);
  const horse = scn.by.horse, cart = scn.by.cart;
  assert.ok(horse.p[0] > 17, `it walked (${horse.p[0].toFixed(1)})`);
  const hooves = marksOf(w).prints.filter((p) => p.shape === 3 && p.kind === 'snow');
  assert.ok(hooves.length >= 12, `hoof prints in the snow: ${hooves.length}`);
  // the ruts: along the cart's wheels (z = 8 ± GA), the snow packed; between them as it fell
  const x = 10;
  const d0 = S.depthAt(x, 10.5);
  const ruts = [S.depthAt(x, 8 + GA), S.depthAt(x, 8 - GA)];
  const between = S.depthAt(x, 8 + GA / 2);
  assert.ok(ruts.every((d) => d < d0 * 0.45), `the wheels' ruts ${ruts.map((d) => (d * 100).toFixed(1))} cm of ${(d0 * 100).toFixed(1)}`);
  assert.ok(between > d0 * 0.9, `between the wheels ${(between * 100).toFixed(1)} cm`);
  // the cart's load on its wheels, its tongue's on the horse; its resistance pulled through the hooves
  const L = sceneLoads(scn);
  const wheelN = L.cart.parts.wheelL.load + L.cart.parts.wheelR.load;
  assert.ok(Math.abs(wheelN - cart.mass * 9.81 * 0.9) < 5, `on the wheels ${wheelN.toFixed(0)} N of ${(cart.mass * 9.81).toFixed(0)}`);
  assert.ok(Object.values(L.horse.parts).some((c) => c.traction > 0), 'the hooves pull it');
  assert.equal(marksStats(w).cells, 0, 'nothing pressed into the soil under the snow');
});

test('a horse pulling a cart on mud: ruts pressed with their berms, the rolling wheels heaping no plough', async () => {
  const { w } = ground('mud', { moist: 0.6 });
  await run(w, 'horseCart', 9);
  const rut = rutAt(w, 10, 8 + GA), mid = rutAt(w, 10, 8 + GA / 2);
  assert.ok(rut > 0.02, `a rut ${(rut * 100).toFixed(1)} cm deep`);
  assert.ok(mid < rut * 0.3, `none between the wheels (${(mid * 100).toFixed(2)} cm)`);
  assert.ok(marksStats(w).cells > 200, 'the field pressed');
});

test('a ball kicked across fresh snow leaves a trail of its own, shallower than the man\'s boots', async () => {
  const { w } = snowy(true);
  const S = w.snow;
  const scn = await run(w, 'football', 10);
  const ball = scn.by.ball;
  assert.ok((ball.kicks ?? 0) >= 2, `kicked ${ball.kicks} times`);
  assert.ok(ball.p[0] > 12, `it went (${ball.p[0].toFixed(1)})`);
  // where it rolled the snow is packed a little (its track along z = 8 from where it lay)
  const d0 = S.depthAt(10, 12);
  const track = S.depthAt(9, scn.by.ball.p[2] * 0 + 8);
  assert.ok(track < d0 * 0.97 && track > d0 * 0.6, `the ball's trail ${(track * 100).toFixed(1)} of ${(d0 * 100).toFixed(1)} cm`);
  const boots = marksOf(w).prints.filter((p) => p.kind === 'snow' && p.shape === 0);
  assert.ok(boots.length >= 6, `his boots: ${boots.length} prints`);
  const meanBoot = boots.reduce((a, p) => a + p.d0, 0) / boots.length;
  assert.ok(meanBoot > (d0 - track) * 1.3, `his boots ${(meanBoot * 100).toFixed(1)} cm deep, the ball ${((d0 - track) * 100).toFixed(1)} cm`);
});

test('a man pushing a crate in fresh snow: the crate\'s drag mark, and his boots deeper than walking alone', async () => {
  const alone = snowy(true);
  const scnA = await loadTraceScene({ bodies: [{ id: 'man', rig: 'human#human', speed: 0.8 }], links: [] }, { x: 6, y: 0.2, z: 8, yaw: Math.PI / 2 });
  for (let t = 0; t < 10; t += 1 / 30) (alone.w.time += 1 / 30), stepTraceScene(alone.w, scnA, 1 / 30);
  const { w } = snowy(true);
  const S = w.snow;
  await run(w, 'crate', 10);
  const pA = marksOf(alone.w).prints.filter((p) => p.shape === 0), pC = marksOf(w).prints.filter((p) => p.shape === 0);
  assert.ok(pA.length >= 6 && pC.length >= 6, `prints alone ${pA.length}, pushing ${pC.length}`);
  // (the snow left under his boots: pushing, less; the crate went first, so his prints are deeper than its band and their bottom deeper than walking alone)
  const left = (P, F) => P.reduce((a, p) => a + F.depthAt(p.x, p.z), 0) / P.length;
  const lA = left(pA, alone.w.snow), lC = left(pC, S);
  assert.ok(lC < lA * 0.92, `snow left under his boots: pushing ${(lC * 100).toFixed(2)} cm, alone ${(lA * 100).toFixed(2)} cm`);
  // each print as deep as the snow was packed under it
  for (const p of pA) assert.ok(Math.abs(p.d0 - (0.25 - alone.w.snow.depthAt(p.x, p.z))) < 0.02 || p.d0 < 0.25 - alone.w.snow.depthAt(p.x, p.z), 'a print as deep as it pressed');
  // the crate's mark: a band 0.6 m wide packed along its way (between his feet too: it went first)
  const d0 = S.depthAt(10, 11);
  const band = [S.depthAt(10, 8), S.depthAt(10, 8.2), S.depthAt(10, 7.8)];
  assert.ok(band.every((d) => d < d0 * 0.8), `the drag band ${band.map((d) => (d * 100).toFixed(1))} cm of ${(d0 * 100).toFixed(1)}`);
});

test('a man pushing a crate on soil: the drag ploughs soil up ahead and beside it; his boots deeper', async () => {
  const { w } = ground('soil', { moist: 0.6 });
  await run(w, 'crate', 8);
  const s = marksStats(w);
  assert.ok(s.cells > 150, `the drag pressed ${s.cells} cells`);
  // its berm beside the band
  const M = marksOf(w);
  let berm = 0;
  for (const T of M.tiles.values()) for (let j = 0; j < T.dh.length; j++) if (T.dh[j] > 0) berm++;
  assert.ok(berm > 30, `berm cells ${berm}`);
});

test('a rider\'s weight goes into his horse\'s hooves: deeper prints in wet soil', async () => {
  const lone = ground('soil', { moist: 0.45 });
  const scn = await loadTraceScene({ bodies: [{ id: 'horse', rig: 'horse#horse', speed: 1.4 }], links: [] }, { x: 6, y: 0.2, z: 8, yaw: Math.PI / 2 });
  for (let t = 0; t < 8; t += 1 / 30) (lone.w.time += 1 / 30), stepTraceScene(lone.w, scn, 1 / 30);
  const rid = ground('soil', { moist: 0.45 });
  await run(rid.w, 'rider', 8);
  const mean = (w) => {
    const P = marksOf(w).prints.filter((p) => p.shape === 3);
    return P.reduce((a, p) => a + p.d0, 0) / P.length;
  };
  assert.ok(mean(rid.w) > mean(lone.w) * 1.05, `ridden ${(mean(rid.w) * 100).toFixed(2)} cm, alone ${(mean(lone.w) * 100).toFixed(2)} cm`);
});

test('the same image on each surface: grass laid flat, a wet road marked, hard ground nothing', () => {
  const grass = ground('grass', { moist: 0.1 });
  const c = () => ({ shape: 'box', x: 10, z: 8, yaw: 0, L: 0.6, W: 0.6, load: 1200, slip: 0.6, vx: 0, vz: 0.6, y: 0.2 });
  stampContacts(grass.w, [c()]);
  assert.ok(marksStats(grass.w).crushed > 0, 'grass laid flat');
  const road = ground('concrete');
  marksOf(road.w).rainWet = 1;
  stampContacts(road.w, [c()]);
  assert.ok(marksStats(road.w).crushed > 0, 'a wet road marked');
  const dry = ground('concrete');
  stampContacts(dry.w, [c()]);
  assert.equal(marksStats(dry.w).cells + marksStats(dry.w).crushed, 0, 'dry tarmac: nothing');
});

test('the rigs\' ground blocks and the scenes are files: masses from the rig files and the library', async () => {
  const h = rigGround('human#human'), hr = rigGround('horse#horse');
  assert.equal(h.mass, 80, 'his mass: his rig file\'s');
  assert.equal(hr.mass, 500, 'the horse\'s');
  assert.ok(Object.keys(h.contacts).length === 2 && Object.keys(hr.contacts).length === 4, 'two soles, four hooves');
  for (const k of ['horseCart', 'football', 'crate', 'rider']) assert.ok(TRACES.examples[k], k);
  const scn = await loadTraceScene('horseCart');
  assert.equal(scn.by.cart.mass, 150 + 250, 'the cart: its rig file\'s 150 kg and its cargo (ground-props.rig.json)');
});

test('cost: a scene step (the image drawn and applied) is a few tens of µs', async () => {
  const { w } = snowy();
  const scn = await loadTraceScene('horseCart', { x: 6, y: 0.2, z: 8, yaw: Math.PI / 2 });
  for (let k = 0; k < 30; k++) stepTraceScene(w, scn, 1 / 30);
  const n = 300;
  const t0 = process.hrtime.bigint();
  for (let k = 0; k < n; k++) stepTraceScene(w, scn, 1 / 30);
  const us = Number(process.hrtime.bigint() - t0) / 1000 / n;
  console.log(`horse and cart in snow: ${us.toFixed(1)} µs a step`);
  assert.ok(us < 400, `${us.toFixed(0)} µs a step`);
  const { w: w2 } = ground('soil', { moist: 0.45 });
  const st = {};
  const t1 = process.hrtime.bigint();
  let k = 0;
  for (let x = 4; x < 34; x += 0.05, k++) footfall(w2, st, [x, 0.2, 8], Math.PI / 2, 0.05, 0.05 / 1.4, { by: 'person', weight: 85 });
  console.log(`a walker's footfall: ${(Number(process.hrtime.bigint() - t1) / 1000 / k).toFixed(1)} µs a call (a print a stride)`);
});
