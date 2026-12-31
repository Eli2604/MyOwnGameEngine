// FEAT-197's acceptance case (the user's): a man wearing glasses gets a glass of wine thrown in the face.
// His hair (the fringe and front) wet and clumping; the wine beading on the lenses and frames and dripping
// off them, a film left; his face wet with red runs down the chin and neck; his shirt going red at the
// collar and front, soaking in and spreading along the weave, drying darker. The throw is the one the
// example scene replays (public/examples/scenes/wineInFace) and the Splat tool's preset.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TraceMap, THROWS, fromHead, TR_REGIONS } from '../src/sim/traceMap.js';

const COVER = { cloth: ['neck', 'chest', 'belly', 'back', 'upperArmL', 'upperArmR', 'foreArmL', 'foreArmR'], hair: true, glasses: true };
const steps = (m, s) => {
  for (let i = 0; i < Math.round(s * 10); i++) m.step(0.1);
};
const redder = (c) => c[0] > c[1] * 2.5 && c[0] > c[2] * 1.5;

test('wine in the face: hair, glasses, skin and shirt, and the drips', () => {
  const m = new TraceMap(64, COVER, 7);
  const hits = m.throwFluid(THROWS.wineInFace);
  const on = [0, 0, 0, 0];
  for (const h of hits) on[h.layer]++;
  assert.ok(on[0] > 0 && on[2] > 0 && on[3] > 0, `it lands on skin, hair and the lenses: ${on}`);
  const L = m.L, NN = L.NN;
  const sum = (layer, f) => {
    let s = 0;
    for (let t = 0; t < NN; t++) if (L.mask[layer * NN + t]) s += f(layer * NN + t, t);
    return s;
  };
  // just after: the lenses beaded (liquid sitting on them, nothing soaked in)
  steps(m, 0.3);
  const beads0 = sum(3, (g) => m.F[g]);
  assert.ok(beads0 > 0.05, `beads on the lenses: ${beads0}`);
  assert.equal(sum(3, (g) => m.W[g]), 0, 'glass soaks nothing in');
  steps(m, 3);
  // the hair: the fringe and front wet (the locks clump in the shader by this wet), stained red
  const hairWet = sum(2, (g, t) => (L.P[t * 3 + 1] > 1.66 ? m.W[g] + m.F[g] : 0));
  assert.ok(hairWet > 0.3, `his fringe wet: ${hairWet}`);
  // the face: wet and red, the runs below where it hit (down the chin and onto the neck)
  const chin = fromHead([0, -0.1, 0.07]);
  const lowest = (() => {
    let y = Infinity;
    for (let t = 0; t < NN; t++) {
      for (const layer of [0, 1]) {
        const g = layer * NN + t;
        if (L.mask[g] && m.St[g] > 0.03 && redder([m.C[g * 3], m.C[g * 3 + 1], m.C[g * 3 + 2]])) y = Math.min(y, L.P[t * 3 + 1]);
      }
    }
    return y;
  })();
  assert.ok(lowest < chin[1] - 0.05, `red runs below the chin: ${lowest.toFixed(3)} vs the chin ${chin[1].toFixed(3)}`);
  const faceWet = sum(0, (g, t) => (L.reg[t] === 0 && L.P[t * 3 + 1] < 1.66 ? m.W[g] + m.F[g] : 0));
  assert.ok(faceWet > 1, `his face wet: ${faceWet}`);
  // the drips: off the lenses' lower rims and his chin
  assert.ok(m.drips.length > 0, 'drips');
  assert.ok(m.drips.some((d) => d.layer === 3), 'some off the glasses');
  // the shirt: red at the collar and front, soaking in and spreading
  const shirt = () => sum(1, (g) => (m.St[g] > 0.03 ? 1 : 0));
  const shirt3 = shirt();
  assert.ok(shirt3 > 0, 'the collar and shirt front reddening');
  const collarFront = sum(1, (g, t) => (L.P[t * 3 + 1] > 1.2 && L.P[t * 3 + 2] > 0 && m.St[g] > 0.03 ? 1 : 0));
  assert.ok(collarFront > 0, 'at the front, high up');
  steps(m, 20);
  const shirt23 = shirt();
  assert.ok(shirt23 > shirt3, `spreading along the weave: ${shirt3} → ${shirt23}`);
  // some seconds later: the lenses' beads gone into a film, the face drying
  steps(m, 60);
  assert.ok(sum(3, (g) => m.F[g]) < beads0 * 0.2, 'the beads dried off the lenses');
  assert.ok(sum(3, (g) => m.St[g]) > 0, 'a film left on them');
  // later still: the shirt's stain dry and kept (darker: its colour towards the aged)
  steps(m, 400);
  let dry = 0, kept = 0;
  sum(1, (g) => {
    if (m.St[g] > 0.03) (kept++, (dry += m.Ag[g]));
    return 0;
  });
  assert.ok(kept >= shirt3, 'the stain stays');
  assert.ok(dry / kept > 0.8, `dried: ${dry / kept}`);
  const R = m.regions();
  assert.ok(R.stain[TR_REGIONS.indexOf('chest') * 4 + 3] > 0, 'the chest\'s tint at middle distance');
});

test('the example scene replays the same throw', async () => {
  const S = JSON.parse(fs.readFileSync(new URL('../public/examples/scenes/wineInFace/wineInFace.scene.json', import.meta.url), 'utf8'));
  const man = (S.scene?.objects ?? S.objects ?? []).find((o) => o.type === 'portrait');
  assert.ok(man, 'the man');
  assert.equal(man.params.splat, 'wineInFace', 'the throw at him');
  assert.equal(THROWS[man.params.splat].fluid, 'wine');
  assert.ok(man.params.splatEvery > 0, 'replayed');
  // (the portrait steps it: a throw queued on him at its time, washed clean first)
  const { portraitStep } = await import('../src/sim/portrait.js');
  const portrait = (await import('../src/models/fileModel.js')).fileModel('portrait');
  const e = portrait.build({ ...Object.fromEntries(Object.entries(portrait.params).map(([k, v]) => [k, v.value])), ...man.params }).enemies[0];
  // (in clear glasses (ai/agentKit.js FACEGEAR, drawn by operator/kitGear.js where the sunglasses are: the map's glasses), his hair his own, a shirt)
  assert.equal(e.kit.gear?.face, 'glasses', 'his glasses');
  const { FACEGEAR, normalizeGear } = await import('../src/ai/agentKit.js');
  assert.ok(FACEGEAR.glasses && normalizeGear(e.kit.gear).face === 'glasses');
  assert.equal(man.params.dress, 'home');
  e.p = [0, 0, 0];
  const w = { events: [], time: 0 };
  portraitStep(w, e, 1);
  assert.ok(!e.splats?.length, 'not yet');
  portraitStep(w, e, man.params.splatAt + 0.1);
  assert.deepEqual(e.splats, [{ preset: 'wineInFace', fresh: true }]);
  e.splats.length = 0;
  portraitStep(w, e, man.params.splatAt + 0.2);
  assert.equal(e.splats.length, 0, 'once per replay');
  portraitStep(w, e, man.params.splatAt + man.params.splatEvery + 0.1);
  assert.equal(e.splats.length, 1, 'again');
});
