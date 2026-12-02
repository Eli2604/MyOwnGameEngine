import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QUALITY_LEVELS, QUALITY_PRESETS, FX_TIERS, SURVEIL_QUALITY, LIVE, applyLive, autoStep, LADDER, gpuClass, startLevel, presetOf, AUTO_BEST } from '../src/render/quality.js';
import { pbrSwitchPlan } from '../src/render/pbr.js';

// The quality audit (docs/TODO.md, "quality scales with the hardware"): every tier has every field,
// each better or equal a tier up, the laptop's tiers keep its numbers, a switch is cheap, and the
// adaptive ladder climbs to ultra when the frames allow.

const AUDIT = ['tex', 'aniso', 'waterMirror', 'figFar', 'figFull', 'figDetail', 'animRates', 'creatureLod', 'leafNear', 'cover', 'sprayNear', 'flameNear', 'smokeSteps', 'viewReach', 'crowdNear', 'oceanSeg'];
// (better is lower: the frames between a far figure's animation updates)
const LOWER_IS_MORE = new Set(['animRates', 'shadowEvery', 'detailPx', 'shadowPx', 'mirrorEvery']);
const RANK = { aa: ['none', 'fxaa', 'smaa'], clouds: ['flat', 'volume'], mirror: ['env', 'planar'] };

/** a ≥ b in quality (for the field k). */
function atLeast(k, a, b) {
  if (a === undefined && b === undefined) return true;
  if (Array.isArray(a)) return a.every((v, i) => (LOWER_IS_MORE.has(k) ? v <= b[i] : v >= b[i]));
  if (typeof a === 'boolean') return a || !b;
  if (typeof a === 'string') return RANK[k].indexOf(a) >= RANK[k].indexOf(b);
  return LOWER_IS_MORE.has(k) ? a <= b : a >= b;
}

for (const [name, T] of Object.entries({ QUALITY_PRESETS, FX_TIERS, SURVEIL_QUALITY })) {
  test(`${name}: every tier has every field`, () => {
    assert.deepEqual(Object.keys(T), QUALITY_LEVELS);
    const keys = new Set(QUALITY_LEVELS.flatMap((L) => Object.keys(T[L])));
    // (the volume clouds' own numbers only where the clouds are a volume)
    const only = name === 'QUALITY_PRESETS' ? new Set(['cloudSteps', 'cloudLight', 'cloudRes', 'cloudShafts', 'cloudRain']) : new Set();
    for (const L of QUALITY_LEVELS)
      for (const k of keys) if (!only.has(k) || T[L].clouds === 'volume') assert.ok(k in T[L], `${name}.${L} has no ${k}`);
  });
  test(`${name}: ultra ≥ high ≥ medium ≥ low ≥ lowest, field by field`, () => {
    for (let i = 1; i < QUALITY_LEVELS.length; i++) {
      const a = T[QUALITY_LEVELS[i - 1]], b = T[QUALITY_LEVELS[i]];
      for (const k of Object.keys(b)) {
        if (k === 'post' || k === 'fog' || k === 'flareGain') continue; // (the same at every level; fog: the least haze, a look not a cost)
        if (!(k in a)) continue;
        assert.ok(atLeast(k, a[k], b[k]), `${name}.${QUALITY_LEVELS[i - 1]}.${k} (${a[k]}) below ${QUALITY_LEVELS[i]} (${b[k]})`);
      }
    }
  });
}

test('the audit: ultra has room above high, high above the laptop', () => {
  const P = QUALITY_PRESETS;
  for (const k of AUDIT) {
    assert.ok(k in P.ultra && k in P.lowest, k);
    assert.ok(atLeast(k, P.ultra[k], P.high[k]) && atLeast(k, P.high[k], P.medium[k]), k);
  }
  // more on the higher tiers, not the same
  for (const k of ['figFar', 'figFull', 'figDetail', 'creatureLod', 'leafNear', 'sprayNear', 'flameNear', 'smokeSteps', 'oceanSeg']) {
    assert.ok(P.high[k] > P.medium[k] && P.ultra[k] > P.high[k], k);
  }
  assert.ok(P.high.tex >= 1024 && P.ultra.tex >= 1024 && P.ultra.aniso > P.medium.aniso);
  assert.ok(P.ultra.waterMirror > P.high.waterMirror);
});

test('the laptop keeps its numbers: medium as tuned (low and lowest cheaper: PLAN3 AV), LIVE defaults medium', () => {
  const P = QUALITY_PRESETS;
  const was = { aniso: 8, waterMirror: 0.5, figFar: 23, figFull: 4, figDetail: 6, animRates: [1, 2, 4, 8], creatureLod: 1, leafNear: 20, cover: 1, sprayNear: 160, flameNear: 12, smokeSteps: 96, viewReach: 1, crowdNear: 1, oceanSeg: 1 };
  for (const k in was) assert.deepEqual(P.medium[k], was[k], `medium.${k}`);
  // (low and lowest: the integrated GPU's cheaper tiers, nearer detail distances; never more than medium)
  for (const L of ['low', 'lowest']) for (const k in was) assert.ok(atLeast(k, P.medium[k], P[L][k]), `${L}.${k}`);
  for (const k of ['figFar', 'leafNear', 'cover', 'smokeSteps', 'waterMirror']) assert.ok(P.low[k] < P.medium[k], `low.${k} cheaper`);
  for (const k in was) assert.deepEqual(LIVE[k], was[k], `LIVE.${k}`);
  assert.equal(P.medium.tex, 512);
  assert.equal(P.lowest.tex, 256);
  // applyLive copies a preset's fields and back
  applyLive(presetOf(0));
  assert.equal(LIVE.figFar, P.ultra.figFar);
  applyLive(presetOf(2));
  for (const k in was) assert.deepEqual(LIVE[k], was[k], `LIVE.${k} restored`);
});

test('a switch re-bakes the textures only for a bigger size, and then in the background', () => {
  const done = Uint8Array.from([1, 0, 1]);
  assert.equal(pbrSwitchPlan(null, 512), 'fresh');
  assert.equal(pbrSwitchPlan({ size: 512, done }, 512), 'keep'); // medium -> low? no: same size, nothing
  assert.equal(pbrSwitchPlan({ size: 1024, done }, 512), 'down'); // copied from the mips
  assert.equal(pbrSwitchPlan({ size: 512, done }, 256), 'down');
  assert.equal(pbrSwitchPlan({ size: 256, done }, 512), 'up'); // baked behind, the old drawn meanwhile
  assert.equal(pbrSwitchPlan({ size: 256, done }, 512, { size: 512 }), 'keep'); // already baking
  assert.equal(pbrSwitchPlan({ size: 512, done: new Uint8Array(3) }, 1024), 'fresh'); // nothing baked yet
  // each step of the ladder: the same size or a step down never bakes
  for (let i = 1; i < QUALITY_LEVELS.length; i++) {
    const a = presetOf(i - 1).tex, b = presetOf(i).tex;
    assert.ok(['keep', 'down'].includes(pbrSwitchPlan({ size: a, done }, b)), `${QUALITY_LEVELS[i - 1]} -> ${QUALITY_LEVELS[i]}`);
  }
});

/** Run the ladder over windows of these median frame times (ms; or a function of the level) from a level; the levels it went through. */
function ladder(level, frames, opts) {
  const q = { level };
  const seen = [level];
  let t = 0;
  for (const ms of frames) {
    t += 1.5;
    const to = autoStep(q, typeof ms === 'function' ? ms(q.level) : ms, t, opts);
    if (to != null) {
      q.level = to;
      seen.push(to);
    }
  }
  return { q, seen };
}

test('the adaptive ladder climbs past high to ultra on fast frames', () => {
  const { q } = ladder(AUTO_BEST, Array(30).fill(8));
  assert.equal(q.level, 0, 'ultra');
  // from the lowest, all the way up
  assert.equal(ladder(4, Array(60).fill(8)).q.level, 0);
  // fast but not fast enough for ultra: stays at high
  assert.equal(ladder(4, Array(60).fill(LADDER.ultraMs + 3)).q.level, 1);
  // software rendering: never above medium
  assert.equal(ladder(4, Array(60).fill(8), { top: 2 }).q.level, 2);
  // slow, and each step down helps much: down to the lowest
  assert.equal(ladder(1, Array(30).fill((lv) => [200, 120, 80, 55, 35][lv])).q.level, 4);
  // middling: stays
  assert.equal(ladder(2, Array(30).fill(35)).q.level, 2);
});

test('the ladder does not see-saw: a level too slow right after the climb is held off', () => {
  const q = { level: 1 };
  let t = 0;
  const run = (ms, n) => {
    for (let i = 0; i < n; i++) {
      t += 1.5;
      const to = autoStep(q, ms, t);
      if (to != null) q.level = to;
    }
  };
  run(8, 10); // climbs to ultra
  assert.equal(q.level, 0);
  run(80, LADDER.slowWin); // too slow there: back to high
  assert.equal(q.level, 1);
  run(8, 40); // fast again at high (60 s): not back to ultra yet
  assert.equal(q.level, 1);
  run(8, 60); // after the hold (120 s): it tries again
  assert.equal(q.level, 0);
});

test('auto starts by the GPU', () => {
  assert.equal(gpuClass('ANGLE (Intel, Intel(R) UHD Graphics (0x0000A721) Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'integrated');
  assert.equal(gpuClass('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'discrete');
  assert.equal(gpuClass('ANGLE (AMD, AMD Radeon RX 6700 XT Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'discrete');
  assert.equal(gpuClass('ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'integrated');
  assert.equal(gpuClass('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)'), 'software');
  assert.equal(startLevel('discrete'), 1);
  assert.equal(startLevel('integrated'), 2);
  assert.equal(startLevel('software'), 2);
  // (the integrated GPU starts where its textures are the size they always were: no bigger bake at load)
  assert.equal(presetOf(startLevel('integrated')).tex, 512);
});

test('a switch moves the features’ numbers, and back (render/qualityApply.js)', async () => {
  const { applyQualityKnobs } = await import('../src/render/qualityApply.js');
  const { FIGURE_FAR, FIGURE_LOD } = await import('../src/render/enemies.js');
  const { lod } = await import('../src/render/lod.js');
  const { COVER_RANGE } = await import('../src/render/groundCover.js');
  const { leafShare } = await import('../src/render/trees.js');
  const { animalLod } = await import('../src/render/animals.js');
  const before = { far: { ...FIGURE_FAR }, rates: FIGURE_LOD.rates.slice(), full: lod.budgets.character, cover: { ...COVER_RANGE }, leaf: leafShare(30), animal: animalLod(20) };
  applyQualityKnobs(presetOf(0));
  assert.equal(FIGURE_FAR.in, QUALITY_PRESETS.ultra.figFar);
  assert.ok(FIGURE_FAR.out > FIGURE_FAR.in);
  assert.deepEqual(FIGURE_LOD.rates, QUALITY_PRESETS.ultra.animRates);
  assert.equal(lod.budgets.character, QUALITY_PRESETS.ultra.figFull);
  assert.ok(COVER_RANGE.grass > before.cover.grass);
  assert.ok(leafShare(30) > before.leaf, 'all the leaf cards further out');
  assert.ok(animalLod(20) < before.animal, 'the fur shells further out');
  // the laptop's tier (medium): exactly as before
  applyQualityKnobs(presetOf(2));
  assert.deepEqual({ ...FIGURE_FAR }, before.far);
  assert.deepEqual(FIGURE_LOD.rates, before.rates);
  assert.equal(lod.budgets.character, before.full);
  assert.deepEqual({ ...COVER_RANGE }, before.cover);
  assert.equal(leafShare(30), before.leaf);
  assert.equal(animalLod(20), before.animal);
  applyQualityKnobs(presetOf(2));
});

test('a face animates only where its figure is at full detail: figDetail reaches faceFar on every tier', () => {
  // (the face rig is on the full sculpt only: past figDetail a face set to blink by faceFar has no lids)
  for (const lv of QUALITY_LEVELS) {
    const P = QUALITY_PRESETS[lv];
    assert.ok(P.figDetail >= P.faceFar, `${lv}: figDetail ${P.figDetail} m ≥ faceFar ${P.faceFar} m`);
  }
});

test('low and lowest nearer than medium: the figures, the leaves, the cover (PLAN3 AV: the cheaper tiers)', async () => {
  const { applyQualityKnobs } = await import('../src/render/qualityApply.js');
  const { FIGURE_FAR } = await import('../src/render/enemies.js');
  const { COVER_RANGE } = await import('../src/render/groundCover.js');
  const { leafShare } = await import('../src/render/trees.js');
  applyQualityKnobs(presetOf(2));
  const med = { far: FIGURE_FAR.in, cover: COVER_RANGE.grass, leaf: leafShare(18) };
  applyQualityKnobs(presetOf(3));
  assert.ok(FIGURE_FAR.in < med.far && COVER_RANGE.grass < med.cover && leafShare(18) < med.leaf);
  applyQualityKnobs(presetOf(2));
});
