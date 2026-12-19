import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FIREFLY, FIREFLY_CAP, FIREFLY_FLOOR, FIREFLY_SPECKLE, fireflyGuard, fireflySafe } from '../src/render/post.js';
import { QUALITY_PRESETS, QUALITY_LEVELS } from '../src/render/quality.js';
import { SPLASH_R, splashCover } from '../src/render/castleCourt.js';

// The water's look (the fourth pass): the frame's firefly guard, the castle pond's splashes,
// the ships' waterline, the beach's sand and strand, the submarine's lines.

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

test('the firefly guard: NaN is black, +Inf and the hottest capped (hue kept), what is in range untouched', () => {
  assert.deepEqual(fireflySafe([NaN, 1, 1]), [0, 0, 0]);
  const inf = fireflySafe([Infinity, Infinity, Infinity]);
  assert.ok(Math.abs(lum(inf) - FIREFLY_CAP) < 1e-6, `${lum(inf)}`);
  const hot = fireflySafe([500, 250, 100]);
  assert.ok(Math.abs(lum(hot) - FIREFLY_CAP) < 1e-6);
  assert.ok(Math.abs(hot[0] / hot[1] - 2) < 1e-9 && Math.abs(hot[1] / hot[2] - 2.5) < 1e-9, 'its hue kept');
  assert.deepEqual(fireflySafe([0.4, 2.5, 7]), [0.4, 2.5, 7]);
  assert.deepEqual(fireflySafe([-1, 0.5, 0.2]), [0, 0.5, 0.2]);
});

test('the firefly guard: a lone hot pixel is pulled down to its neighbours; a patch of light and a glint keep theirs', () => {
  const dark = [[0.05, 0.06, 0.1], [0.04, 0.05, 0.08], [0.06, 0.07, 0.1], [0.05, 0.05, 0.09]];
  // one stray sample, 40 × white among a night's sea
  const lone = fireflyGuard([40, 40, 40], dark);
  assert.ok(lum(lone) <= FIREFLY_FLOOR + 1e-9, `${lum(lone)}`);
  // (still a white point: a glint on the water stays one)
  assert.ok(lum(lone) >= FIREFLY_FLOOR - 1e-9);
  // in a patch as hot as it (a fire, the sun on metal): kept whole
  const patch = [[30, 28, 20], [35, 30, 22], [28, 26, 20], [32, 30, 21]];
  assert.deepEqual(fireflyGuard([34, 30, 22], patch), [34, 30, 22]);
  // a value not a number among its neighbours: black, it does not spread
  assert.deepEqual(fireflyGuard([NaN, NaN, NaN], patch), [0, 0, 0]);
  // a neighbour that is NaN or +Inf does not let a pixel through: made safe first
  const withBad = fireflyGuard([1e5, 1e5, 1e5], [[NaN, 0, 0], [0.1, 0.1, 0.1], [0.1, 0.1, 0.1], [0.1, 0.1, 0.1]]);
  assert.ok(lum(withBad) <= FIREFLY_FLOOR + 1e-9);
  // the speckle test off (the low tiers): the cap alone
  assert.ok(Math.abs(lum(fireflyGuard([40, 40, 40], dark, { speckle: 0 })) - 40) < 1e-9);
  assert.ok(FIREFLY_SPECKLE >= 2 && FIREFLY_CAP >= 16);
});

test('the firefly guard sits before the bloom, tests NaN by its bits, and is on at every tier (its speckle test above low)', () => {
  const src = readFileSync(new URL('../src/render/post.js', import.meta.url), 'utf8');
  const at = (s) => src.indexOf(s);
  assert.ok(at('composer.addPass(this.groundFog)') < at('composer.addPass(this.firefly)'));
  assert.ok(at('composer.addPass(this.firefly)') < at('composer.addPass(this.bloom)'));
  assert.match(FIREFLY.fragmentShader, /floatBitsToUint/);
  assert.doesNotMatch(FIREFLY.fragmentShader, /isnan\s*\(/, "(D3D folds isnan away: 'value cannot be NaN')");
  for (const k of ['tDiffuse', 'uTexel', 'uCap', 'uSpeckle', 'uFloor']) assert.ok(FIREFLY.uniforms[k], k);
  for (const L of QUALITY_LEVELS) assert.ok(QUALITY_PRESETS[L].firefly >= 1, L);
  for (const L of ['ultra', 'high', 'medium']) assert.equal(QUALITY_PRESETS[L].firefly, 2, L);
});

test("the castle pond's jets land in a splash: broken white water, rings running out, no disc", () => {
  const seed = 0.11;
  const N = 64;
  // its rim: nothing (no disc's edge)
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    assert.equal(splashCover(Math.cos(a) * SPLASH_R * 0.999, Math.sin(a) * SPLASH_R * 0.999, 1.3, seed) < 0.02, true);
    assert.equal(splashCover(Math.cos(a) * SPLASH_R * 1.1, Math.sin(a) * SPLASH_R * 1.1, 1.3, seed), 0);
  }
  for (const t of [0.4, 1.7, 3.2]) {
    // the foot: churned, broken: some of it white, some open water, not one solid white
    const core = [];
    for (let i = 0; i < N; i++)
      for (let j = 0; j < N; j++) {
        const x = ((i + 0.5) / N - 0.5) * SPLASH_R * 0.5, z = ((j + 0.5) / N - 0.5) * SPLASH_R * 0.5;
        if (Math.hypot(x, z) < SPLASH_R * 0.2) core.push(splashCover(x, z, t, seed));
      }
    const white = core.filter((v) => v > 0.6).length / core.length;
    const open = core.filter((v) => v < 0.15).length / core.length;
    assert.ok(white > 0.15 && white < 0.9, `t ${t}: white ${white.toFixed(2)}`);
    assert.ok(open > 0.05, `t ${t}: open ${open.toFixed(2)}`);
    // out from it, along a line: rings (more than one rise and fall of white)
    const prof = [];
    for (let i = 0; i <= 200; i++) {
      const r = SPLASH_R * (0.3 + 0.65 * (i / 200));
      let m = 0;
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        m = Math.max(m, splashCover(Math.cos(a) * r, Math.sin(a) * r, t, seed));
      }
      prof.push(m);
    }
    let peaks = 0;
    for (let i = 2; i < prof.length - 2; i++) if (prof[i] > 0.25 && prof[i] >= prof[i - 1] && prof[i] > prof[i + 1] && prof[i] >= prof[i - 2] && prof[i] > prof[i + 2]) peaks++;
    assert.ok(peaks >= 2, `t ${t}: ${peaks} rings`);
    // a ring is broken along its round: its whiteness varies round it
    // (the youngest of its three rings: the whitest)
    const ph = Math.min(...[0, 1, 2].map((k) => (t * 0.9 + k / 3 + seed) % 1));
    const ringR = SPLASH_R * (0.16 + 0.78 * ph);
    const round = [];
    for (let k = 0; k < 90; k++) {
      const a = (k / 90) * Math.PI * 2;
      round.push(splashCover(Math.cos(a) * ringR, Math.sin(a) * ringR, t, seed));
    }
    assert.ok(Math.max(...round) - Math.min(...round) > 0.3, `t ${t}: the ring unbroken`);
  }
  // it moves: the rings run out
  assert.notEqual(splashCover(0.2, 0.05, 0.5, seed), splashCover(0.2, 0.05, 0.8, seed));
  const src = readFileSync(new URL('../src/render/castleCourt.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /CircleGeometry\(0\.22/, 'no flat disc where a jet lands');
});

test("a lightning flash through a world camera is capped by the camera's exposure too (the kraken's white blobs at night)", async () => {
  const { flashLight, flashExposure, FLASH } = await import('../src/render/lightningFlash.js');
  assert.equal(flashExposure(1.7, 1), 1.7);
  assert.ok(Math.abs(flashExposure(1.7, 2.46) - 1.7 * 2.46) < 1e-12);
  // (a camera that darkens the frame does not let the flash brighten)
  assert.equal(flashExposure(1.7, 0.5), 1.7);
  assert.equal(flashExposure(1.7, NaN), 1.7);
  // the night's intro shot: tone mapping 1.7, the camera ×2.46: what a lit face gets, as it is
  // seen (× the exposure the frame goes through), is no more than the cap
  const e = flashExposure(1.7, 2.46);
  const F = flashLight(1, { exposure: e, sun: 0.02, hemi: 0.6 });
  assert.ok(F.sun * 1.7 * 2.46 <= FLASH.cap + 1e-9, `${F.sun * 1.7 * 2.46}`);
  const old = flashLight(1, { exposure: 1.7, sun: 0.02, hemi: 0.6 });
  assert.ok(old.sun * 1.7 * 2.46 > FLASH.cap * 2, 'the camera\'s gain left out, it was over twice the cap');
  const src = readFileSync(new URL('../src/render/view.js', import.meta.url), 'utf8');
  assert.match(src, /flashExposure\(this\.renderer\.toneMappingExposure, cineGain\)/);
});

test("a beach's land carried on past the box (the dunes' world edge): its own cross-section out from each side of land, facing up, the sea's side left to the ocean", async () => {
  const { shoreSkirt, SKIRT_ROWS } = await import('../src/render/edgeGround.js');
  const { MAT } = await import('../src/sim/materials.js');
  const nx = 40, ny = 20, nz = 60, h = 0.5;
  const w = { nx, ny, nz, h, mat: new Uint8Array(nx * ny * nz), sea: { level: 3, box: [0, 0, 0, 0] } };
  const at = (x, y, z) => x + nx * (y + ny * z);
  const topOf = (z) => Math.round((1 + (5 * z) / nz) / h); // voxels: 1 m at the sea's side, 6 m inland
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) for (let y = 0; y < topOf(z); y++) w.mat[at(x, y, z)] = MAT.beachSand;
  const S = shoreSkirt(w);
  assert.ok(S, 'a skirt');
  assert.equal(S.layer, 'sand');
  const P = S.pos;
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (let k = 0; k < P.length; k += 3) (minX = Math.min(minX, P[k])), (maxX = Math.max(maxX, P[k])), (minZ = Math.min(minZ, P[k + 2])), (maxZ = Math.max(maxZ, P[k + 2]));
  const far = SKIRT_ROWS.at(-1);
  assert.ok(minX <= -far + 1e-6 && maxX >= nx * h + far - 1e-6, 'out from both ends of the beach');
  assert.ok(maxZ >= nz * h + far - 1e-6, 'and inland');
  assert.ok(minZ >= -far - 1e-6 && minZ < 0, '(the sides along the coast run on past the corners)');
  // not out over the sea's side: nothing beyond z < 0 except the corners' run of the sides
  for (let k = 0; k < P.length; k += 3) if (P[k + 2] < -0.01) assert.ok(P[k] < 0.01 || P[k] > nx * h - 0.01, 'the sea side is the ocean\'s');
  // every face up
  const I = S.idx;
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3];
    const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    const ny_ = u[2] * v[0] - u[0] * v[2];
    assert.ok(ny_ > 0, `face ${t / 3} faces down`);
  }
  // at the edge it meets the beach's own top (within a few cm: a little under it)
  for (let k = 0; k < P.length; k += 3)
    if (Math.abs(P[k]) < 1e-6 && P[k + 2] > 1 && P[k + 2] < nz * h - 1) {
      const z = Math.min(nz - 1, Math.floor(P[k + 2] / h));
      assert.ok(Math.abs(P[k + 1] - topOf(z) * h) < 0.35, `at z ${P[k + 2]}: ${P[k + 1]} vs ${topOf(z) * h}`);
    }
  // past the corner on the sea's end it falls away under the sea (it ran on at the shore's height:
  // a canal of sea between meadows to the horizon at low tide), deeper the further it goes
  for (let k = 0; k < P.length; k += 3) if (P[k + 2] < -5) assert.ok(P[k + 1] < 3 - 0.2, `past the corner at z ${P[k + 2]}: ${P[k + 1]}`);
  // with a tide: under even its low water; the strand (within the tide's reach) sand, inland the land's own
  const g = { ...w, mat: w.mat.slice(), sea: { level: 3, level0: 3, tideRange: 2, box: [0, 0, 0, 0] } };
  for (let z = Math.floor(nz / 2); z < nz; z++) for (let x = 0; x < nx; x++) g.mat[at(x, topOf(z) - 1, z)] = MAT.grass;
  const T = shoreSkirt(g);
  for (let k = 0; k < T.pos.length; k += 3) if (T.pos[k + 2] < -5) assert.ok(T.pos[k + 1] < 2, 'under the low water');
  assert.deepEqual(T.groups.map((G) => G.layer), ['grass', 'sand']);
  assert.equal(T.groups[0].count + T.groups[1].count, T.idx.length);
  // none: no sea, the open sea, a ship's box at sea
  assert.equal(shoreSkirt({ ...w, sea: null }), null);
  assert.equal(shoreSkirt({ ...w, sea: { level: 3, deep: true } }), null);
  assert.equal(shoreSkirt({ ...w, sea: { level: 3, box: [0, 0, 10, 10] } }), null);
  // all under the sea: nothing
  assert.equal(shoreSkirt({ ...w, sea: { level: 9, box: [0, 0, 0, 0] } }), null);
});

test("the beach's sand scans flattened at their bake (no lattice of dark smudges where they repeat)", async () => {
  const { PBR_LAYERS } = await import('../src/render/pbr.js');
  const { SCAN_FRAG } = await import('../src/render/pbrScans.js');
  for (const n of ['sand', 'wetSand']) assert.equal(PBR_LAYERS.find((l) => l.name === n).flat, 1, n);
  // (walls keep their courses and their stains)
  for (const n of ['brick', 'stoneAshlar', 'timberPlanks']) assert.equal(PBR_LAYERS.find((l) => l.name === n).flat, 0, n);
  assert.match(SCAN_FRAG, /uniform float uFlat/);
  // its albedo over the blur toward the whole scan's mean, its height, and its normal's tilt
  assert.match(SCAN_FRAG, /all \/ max\(lo, 1e-3\)/);
  assert.match(SCAN_FRAG, /lowOf\(uNH, vUv\)\.b/);
  assert.match(SCAN_FRAG, /n -= \(lowOf\(uNH, vUv\)\.rg/);
  const src = readFileSync(new URL('../src/render/pbr.js', import.meta.url), 'utf8');
  assert.match(src, /u\.uFlat\.value = PBR_LAYERS\[k\]\.flat/);
});

test("the sea's fine middle follows the camera (a ship a mile out no longer on its 10-40 m outer cells: her waterline's jagged band)", async () => {
  const { oceanSnap, oceanOffset } = await import('../src/render/ocean.js');
  const snap = oceanSnap(64, 230);
  assert.ok(snap > 0.3 && snap < 0.6, `${snap}`);
  // at the scene's middle: where it was
  assert.deepEqual(oceanOffset([30, 5, 30], [30, 30], snap), [0, 0]);
  // a mile out: the mesh's middle under the camera, to within a step, on the steps' lattice
  const [ox, oz] = oceanOffset([1852.3, 10, -640.7], [30, 30], snap);
  assert.ok(Math.abs(30 + ox - 1852.3) <= snap / 2 + 1e-9 && Math.abs(30 + oz + 640.7) <= snap / 2 + 1e-9);
  assert.ok(Math.abs(ox / snap - Math.round(ox / snap)) < 1e-9 && Math.abs(oz / snap - Math.round(oz / snap)) < 1e-9);
  // a small move of the camera: the mesh does not move (no swimming), a step's worth: one step
  assert.deepEqual(oceanOffset([30 + snap * 0.3, 0, 30], [30, 30], snap), [0, 0]);
  assert.ok(Math.abs(oceanOffset([30 + snap * 1.2, 0, 30], [30, 30], snap)[0] - snap) < 1e-9);
  // the hole (a ship's slice) tested in the world's frame now, not the mesh's own
  const src = readFileSync(new URL('../src/render/ocean.js', import.meta.url), 'utf8');
  assert.match(src, /vOLocal = vec2\(oW\.x, -oW\.z\);/);
  assert.doesNotMatch(src, /vOLocal = position\.xy/);
  const view = readFileSync(new URL('../src/render/view.js', import.meta.url), 'utf8');
  assert.match(view, /this\.ocean\.follow\(this\.cameraLocal\(\)/);
});

test('the intro keeps its docks built while it is at sea, whatever the tier (a jump back to them is not a rebuild)', () => {
  const view = readFileSync(new URL('../src/render/view.js', import.meta.url), 'utf8');
  const keptPlaces = new Function(`${view.match(/function keptPlaces\([^]*?\n}/)[0]}; return keptPlaces;`)();
  assert.equal(keptPlaces(0, 1), 1, 'the lowest tier keeps none, the intro asks for one');
  assert.equal(keptPlaces(2, 1), 2, 'ultra keeps its two');
  assert.equal(keptPlaces(1, 0), 1);
  assert.equal(keptPlaces(undefined, 0), 0);
  // (GF: the trees and the cars' bodies kept with them, by the same count)
  assert.match(view, /this\.surface\.keep = this\.props\.keep = this\.trees\.keep = this\.cars\.keep = keptPlaces\(P\.keepPlaces, this\.keepFloor\)/);
  const player = readFileSync(new URL('../src/cinema/filmPlayer.js', import.meta.url), 'utf8');
  assert.match(player, /setKeepFloor\?\.\(INTRO_KEEP\)/);
  assert.match(player, /setKeepFloor\?\.\(0\)/, 'and lets them go when the game begins');
  assert.equal(QUALITY_PRESETS.lowest.keepPlaces, 0);
});

test("the beach's sand hex-tiled on medium too (its dimples a lattice from above without): the ground's layers alone, by the tier", async () => {
  const { PBR_LAYERS, PBR_UNIFORMS, setPBRQuality } = await import('../src/render/pbr.js');
  for (const n of ['sand', 'wetSand']) assert.equal(PBR_LAYERS.find((l) => l.name === n).hex, 2, n);
  assert.equal(PBR_LAYERS.find((l) => l.name === 'rock').hex, 1);
  assert.equal(QUALITY_PRESETS.medium.hex, false);
  assert.equal(QUALITY_PRESETS.medium.hexGround, true);
  assert.ok(QUALITY_PRESETS.low.hexGround, 'low too: the ladder sits there on the laptop under load');
  assert.ok(!QUALITY_PRESETS.lowest.hexGround);
  // the shader's test: hexL > 0.5 and uPbrHex × hexL > 0.75
  const on = (u, l) => l > 0.5 && u * l > 0.75;
  setPBRQuality(QUALITY_PRESETS.medium);
  assert.equal(PBR_UNIFORMS.uPbrHex.value, 0.5);
  assert.ok(on(0.5, 2) && !on(0.5, 1) && !on(0.5, 0), 'medium: the sand only');
  setPBRQuality(QUALITY_PRESETS.high);
  assert.equal(PBR_UNIFORMS.uPbrHex.value, 1);
  assert.ok(on(1, 2) && on(1, 1) && !on(1, 0), 'high: all marked');
  setPBRQuality(QUALITY_PRESETS.lowest);
  assert.equal(PBR_UNIFORMS.uPbrHex.value, 0);
  const src = readFileSync(new URL('../src/render/pbr.js', import.meta.url), 'utf8');
  assert.match(src, /if \(hexL > 0\.5 && uPbrHex \* hexL > 0\.75\)/);
});

test("a frigate's waterline at sea: her wet band reaches a trough's depth, wet and foamed by where the sea is now (no dry stepped band under it)", async () => {
  const { WET_BAND, wetBandGeometry } = await import('../src/render/frigateHull.js');
  assert.ok(WET_BAND[0][0] <= -1.5, `down to ${WET_BAND[0][0]} m (a sea of Hs 1.7 m: troughs ~0.9 m down)`);
  assert.ok(WET_BAND.at(-1)[0] >= 0.85 && WET_BAND.at(-1)[1] === 0, 'up to most of a metre, faded out');
  const g = wetBandGeometry(16);
  let lo = 0;
  for (let i = 0; i < g.attributes.position.count; i++) lo = Math.min(lo, g.attributes.position.getY(i));
  assert.ok(lo <= -1.5);
  const src = readFileSync(new URL('../src/render/frigate.js', import.meta.url), 'utf8');
  const sh = src.slice(src.indexOf('export function wetBandFoam'));
  // its wetness from the sea's own height there (oceanRise), its foam at least ~0.25 m of her side and nearly opaque
  assert.match(sh, /diffuseColor\.a = 0\.55 \* \(1\.0 - smoothstep\(0\.03, 0\.6, wbAbove\)\)/);
  assert.match(sh, /float wbTop = 0\.24 \+ 0\.3 \*/);
  assert.match(sh, /diffuseColor\.a = max\(diffuseColor\.a, 0\.95 \* wbF\)/);
  assert.match(src, /'frigate-wet-foam2'/);
});

test("the submarine's jumping wires drawn as lines too (one pixel however far: a thin rod broke into dashes), her flooding holes a lit dark recess", async () => {
  const { JUMPING_WIRES } = await import('../src/render/submarine.js');
  const W = JUMPING_WIRES();
  assert.equal(W.length, 2);
  for (const [a, b] of W) assert.ok(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) > 10 && [...a, ...b].every(Number.isFinite));
  const src = readFileSync(new URL('../src/render/submarine.js', import.meta.url), 'utf8');
  assert.match(src, /new THREE\.LineSegments\(wl, /);
  assert.doesNotMatch(src, /hole: new THREE\.MeshBasicMaterial\(\{ color: 0x070808 \}\)/);
});

test('the kraken blanches to a pale flesh, not near-white (white arms at night under a flash and the film\'s exposure)', async () => {
  const { KRAKEN_PALE } = await import('../src/render/kraken.js');
  assert.ok(lum(KRAKEN_PALE) < 0.45, `${lum(KRAKEN_PALE)}`);
  assert.ok(KRAKEN_PALE[0] > KRAKEN_PALE[2], 'a flesh, warm');
  const src = readFileSync(new URL('../src/render/kraken.js', import.meta.url), 'utf8');
  assert.match(src, /uKPale \* 0\.75\)/);
  assert.doesNotMatch(src, /vec3\(0\.74, 0\.72, 0\.68\)/);
});

test("the background compile's stand-ins: dimmed by the light there is, and a shader-coloured material's not its white base (the kraken's white arms after a jump)", async () => {
  const THREE = await import('three');
  const { standColor } = await import('../src/render/asyncCompile.js');
  const red = new THREE.MeshStandardMaterial({ color: 0xff0000 });
  assert.ok(Math.abs(standColor(red).r - 0.6) < 1e-6);
  const own = new THREE.MeshPhysicalMaterial({ color: 0xffffff });
  own.onBeforeCompile = () => {};
  assert.ok(standColor(own).r < 0.2, 'its colour is its shader\'s: a dark grey stand-in');
  own.userData.standColor = [0.1, 0.025, 0.015];
  assert.ok(Math.abs(standColor(own).r - 0.1) < 1e-6 && standColor(own).b < 0.02);
  const view = readFileSync(new URL('../src/render/view.js', import.meta.url), 'utf8');
  const standInLight = new Function(`${view.match(/function standInLight\([^]*?\n}/)[0]}; return standInLight;`)();
  assert.equal(standInLight(1.2, 2.4), 1, 'by day: as it was');
  assert.ok(standInLight(0.6, 0.02) < 0.3, 'by night: a third of it');
  const kraken = readFileSync(new URL('../src/render/kraken.js', import.meta.url), 'utf8');
  assert.match(kraken, /m\.userData\.standColor = \[0\.1, 0\.025, 0\.015\]/);
});

test("the wet strand's ripple marks wander and come in patches (not ruled stripes down the strand)", () => {
  const src = readFileSync(new URL('../src/render/waterSurface.js', import.meta.url), 'utf8');
  assert.match(src, /0\.34 \* wNoise\(uwP\.xz \* 0\.55\)/);
  assert.match(src, /smoothstep\(0\.25, 0\.65, wNoise\(uwP\.xz \* 0\.3 \+ 5\.3\)\)/);
});
