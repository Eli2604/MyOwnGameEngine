// FEAT-201: a contact's pressure as a tear load on sails, cloth and skins (sim/rigForces.js contactRim, answerSheet;
// sim/rigForceSinks.js rigTear on a sim/lines.js net; the Rig's Forces against a sheet, rig/rigForcesBench.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contactRim, answerSheet, compileRigForces, rigContact, rigTrack, sampleRigForces } from '../src/sim/rigForces.js';
import { rigTear, sheetStrength } from '../src/sim/rigForceSinks.js';
import { makeCloth, seamCloth, CLOTHS } from '../src/sim/lines.js';
import { makeSoft, SOFT_KINDS } from '../src/sim/softBodies.js';
import { Frigate } from '../src/vehicles/ship/frigateSim.js';
import { sailNet, readTorn } from '../src/vehicles/ship/sails.js';
import { startForcePreview, stepForcePreview, FORCE_TESTS } from '../src/rig/rigForcesBench.js';
import { rigOf } from '../src/rig/rigFiles.js';

const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e * Math.max(1, Math.abs(a), Math.abs(b));
const H = compileRigForces(rigOf('human'));
const fist = rigContact(H, 'fist'), foot = rigContact(H, 'foot');
// (the side kick's peak force: 8 kg at 7 m/s over 10 ms)
sampleRigForces(H, 'sideKick', 0.3, 0.33);
const KICK = H.samples[0].F;
const middle = (N) => {
  const c = Math.floor(N.rows / 2) * N.cols + Math.floor(N.cols / 2);
  return [N.x[c * 3], N.x[c * 3 + 1], N.x[c * 3 + 2]];
};
const gone = (N) => N.broken.slice(0, N.structEnd ?? N.nc).reduce((a, b) => a + b, 0);

test('the rim a contact presses round, and a sheet’s answer: its force over the rim against its strength (N/m)', () => {
  assert.ok(near(contactRim(fist), 2 * Math.PI * 0.05), 'a fist: a ball’s circle');
  assert.ok(near(contactRim(foot), 2 * (0.1 + 0.25)), 'a foot: its sole round');
  assert.ok(near(contactRim({ shape: 'sphere', size: [0.1], scale: 'k' }, 2), 2 * Math.PI * 0.2), 'at the rig’s scale');
  assert.equal(KICK, 5600);
  const a = answerSheet(600, contactRim(fist), CLOTHS.cotton.strength);
  assert.ok(!a.tears && near(a.q, 600 / (0.1 * Math.PI)) && a.over < 1, 'a shove does not tear a cotton sheet');
  assert.ok(answerSheet(600, contactRim(fist), SOFT_KINDS.balloon.skin.tear).tears, 'it bursts a balloon');
  assert.ok(answerSheet(KICK, contactRim(foot), CLOTHS.cotton.strength).tears, 'a side kick tears cotton');
  assert.ok(!answerSheet(KICK, contactRim(foot), CLOTHS.canvas.strength).tears, 'not canvas');
});

test('rigTear on a cloth: the threads under the contact part by its load, wet cloth by its wet strength, a seam stops it', () => {
  const sheet = () => makeCloth({ material: 'cotton', width: 2, height: 2, pinTop: 'all' });
  let N = sheet();
  const held = rigTear(N, fist, 600, middle(N));
  assert.ok(held.held && held.parted === 0 && gone(N) === 0, 'a shove holds');
  const r = rigTear(N, foot, KICK, middle(N));
  assert.ok(!r.held && r.parted >= 2 && gone(N) === r.parted, `a kick tears it (${r.parted} threads)`);
  assert.ok(N.events.some((e) => e.type === 'clothTorn'), 'heard as a tear');
  // a small contact on a coarse cloth: the nearest thread takes it
  N = makeCloth({ material: 'cotton', width: 2, height: 2, spacing: 0.4 });
  const p = middle(N);
  assert.equal(rigTear(N, { shape: 'sphere', size: [0.005] }, 200, [p[0] + 0.2, p[1], p[2]]).parted, 1, 'a point: one thread');
  // wet: cotton is stronger wet (CLOTHS wetStrength), silk weaker
  N = makeCloth({ material: 'silk', width: 1, height: 1, wet: 1 });
  assert.ok(sheetStrength(N) < CLOTHS.silk.strength);
  // a seam (tough Infinity): never parts under it
  N = sheet();
  seamCloth(N, { rows: [Math.floor(N.rows / 2)], cols: [Math.floor(N.cols / 2)], tough: Infinity });
  const t = rigTear(N, foot, KICK, middle(N));
  let seamUnder = 0;
  for (let c = 0; c < N.structEnd; c++) if (N.tough?.[c] === Infinity) assert.equal(N.broken[c], 0, 'a seam’s thread held'), seamUnder++;
  assert.ok(seamUnder > 0 && t.parted > 0, 'the cloth beside it torn, the seam whole');
});

test('rigTear on a skin: a balloon pushed by a fist bursts; a water bed holds a kick', () => {
  const B = makeSoft({ kind: 'balloon', pos: [0, 1.5, 0] });
  const c = [B.x[0], B.x[1], B.x[2]];
  const r = rigTear(B, fist, 600, c);
  assert.ok(r.parted > 0 && B.popped, 'popped');
  const W = makeSoft({ kind: Object.keys(SOFT_KINDS).find((k) => SOFT_KINDS[k].content === 'water'), pos: [0, 0.3, 0] });
  const w = rigTear(W, foot, KICK, [W.x[0], W.x[1], W.x[2]]);
  assert.ok(w.held && !W.holes, 'its skin holds');
});

test('rigTear on a sail: a man’s kick holds, a heavy blow tears it and the sail reads its torn from its net', () => {
  const s = new Frigate({ sails: 'set' });
  const q = s.sails.mainTopsail;
  const N = sailNet(q, s.rig);
  assert.ok(N, 'its net');
  const p = middle(N);
  assert.ok(rigTear(N, foot, KICK, p).held, 'sailcloth holds a kick');
  const claw = { shape: 'sphere', size: [0.08], mass: 60 };
  const r = rigTear(N, claw, (60 * 12) / 0.01, p);
  assert.ok(r.parted > 0, `torn (${r.parted})`);
  assert.ok(readTorn(q) > 0, `the sail torn ${readTorn(q)}`);
});

test('the Rig’s Forces against a sheet: a sail, a cotton sheet, a balloon', () => {
  assert.ok(FORCE_TESTS.sail && FORCE_TESTS.sheet && FORCE_TESTS.balloon);
  const run = (clip, obj) => {
    const P = startForcePreview(rigOf('human'), clip, obj);
    const lines = [];
    for (let i = 0; i < 60 && P.playing; i++) lines.push(...stepForcePreview(P, 1 / 30).lines);
    return { P, lines };
  };
  let R = run('sideKick', 'sheet');
  assert.ok(R.P.torn && R.lines.some((l) => /it tears \(8\.0 kN\/m/.test(l)), R.lines.join('\n'));
  assert.equal(R.P.frame.object.state, 'torn');
  R = run('sideKick', 'sail');
  assert.ok(!R.P.torn && R.lines.some((l) => /it holds/.test(l)));
  R = run('shove', 'balloon');
  assert.ok(R.P.torn && R.lines.some((l) => /it bursts/.test(l)));
  assert.ok(rigTrack(H, 'shove', { kind: 'push' }));
});
