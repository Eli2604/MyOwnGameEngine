import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createHash } from 'node:crypto';
import { createSimulation } from '../src/sim/createSimulation.js';
import { diskScene } from '../src/files/sceneKeys.js';
import { WorldSurface, SHARP_OF_MAT } from '../src/render/worldSurface.js';
import { meshChunk } from '../src/render/mesher.js';
import { RAMPED_M } from '../src/sim/groundRamp.js';
import { InlandWaterRenderer, WATER_UNIFORMS, POND, CANOPY_M, onWaterPath } from '../src/render/waterSurface.js';
import { waterTops } from '../src/render/voxels.js';
import { Ocean } from '../src/render/ocean.js';
import { featherIn, terrainField, SURFACE_KEYS } from '../src/world/gen/terrain/terrain.js';
import { MAT } from '../src/sim/materials.js';

// AAA-6 (WP-POND2): the rescue team's pond as water. Its outline the ground's (no octagon of the voxels' coverage),
// its sheet at or under the bank all round (no slab standing over a dip, no slab of voxels under a crown), its depth
// going smoothly from the shore to the middle, its murk; the sea and the rivers as they were.
// Numbers: src/files/rules/horizon.json pond, areaFeather.

const LONG = { timeout: 120000 };
// (the outline simplified to within 3 cm: at least this many sides, none longer (m); its turn over ~1 m of it at most (°);
// the depth's change, m a metre. Before WP-POND2: 35 sides, 2.3 m, 67° (the voxels' coverage cut at its corners, the
// wedge under the crown); after: 60, 1.3 m, 30°)
const SHORE = { minSides: 50, maxSide: 1.6, maxTurn: 40, maxDepthSlope: 1.5 };
let PS = null;
/** The scene's world, its water's sheet and its ground as drawn (render/mesher.js, as render/worldSurface.js meshes it) round the pond. */
function pondScene() {
  if (PS) return PS;
  const sim = createSimulation({ ...JSON.parse(JSON.stringify(diskScene('rescueTeam'))), noFire: true });
  const w = sim.world, h = w.h;
  const R = new InlandWaterRenderer(new THREE.Group());
  R.setWorld(w);
  R.update(1, {});
  const WS = new WorldSurface(new THREE.Group());
  WS.seeThroughWater = true;
  WS.setWorld(w);
  WS.world = w;
  // the ground's highest surface under 1.5 m over the water (a crown over it is not the ground), on a 6 cm grid
  const level = R.levels[0].y;
  const X0 = 35, Z0 = 34, G = 0.0625, NX = Math.round(16 / G), NZ = Math.round(14 / G);
  const hm = new Float32Array(NX * NZ).fill(-1e9);
  for (let cz = Math.floor(Z0 / h / 16); cz <= Math.floor((Z0 + 14) / h / 16); cz++)
    for (let cx = Math.floor(X0 / h / 16); cx <= Math.floor((X0 + 16) / h / 16); cx++)
      for (let cy = Math.floor((level - 2) / h / 16); cy <= Math.floor((level + 2) / h / 16); cy++) {
        const { sample, box, s } = WS.chunkSampler({ x: cx, y: cy, z: cz, lod: 0 });
        const m = meshChunk(sample, box, { sharpOf: (mt) => SHARP_OF_MAT[mt], groundOf: (mt) => RAMPED_M[mt] === 1, h, step: s, ramp: WS.ramp });
        if (!m) continue;
        for (let t = 0; t < m.idx.length; t += 3) {
          const [a, b, c] = [m.idx[t], m.idx[t + 1], m.idx[t + 2]].map((v) => [m.pos[3 * v], m.pos[3 * v + 1], m.pos[3 * v + 2]]);
          const d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
          if (Math.abs(d) < 1e-9) continue;
          for (let iz = Math.max(0, Math.ceil((Math.min(a[2], b[2], c[2]) - Z0) / G)); iz <= Math.min(NZ - 1, Math.floor((Math.max(a[2], b[2], c[2]) - Z0) / G)); iz++)
            for (let ix = Math.max(0, Math.ceil((Math.min(a[0], b[0], c[0]) - X0) / G)); ix <= Math.min(NX - 1, Math.floor((Math.max(a[0], b[0], c[0]) - X0) / G)); ix++) {
              const x = X0 + ix * G, z = Z0 + iz * G;
              const u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / d, v = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / d;
              if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
              const y = a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]);
              if (y < level + 1.5 && y > hm[ix + NX * iz]) hm[ix + NX * iz] = y;
            }
        }
      }
  const ground = (x, z) => hm[Math.round((x - X0) / G) + NX * Math.round((z - Z0) / G)];
  // the sheet: its corners' edge (aIWE: > 1 past its outline), depth and murk, bilinear between them as the shader has them
  const g = R.mesh.geometry, P = g.getAttribute('position').array, E = g.getAttribute('aIWE').array, D = g.getAttribute('aIWD').array, Mk = g.getAttribute('aIWM').array;
  const corner = new Map();
  for (let k = 0; k < P.length / 3; k++) corner.set(Math.round(P[3 * k] / h) + ',' + Math.round(P[3 * k + 2] / h), [E[k], D[k], Mk[k]]);
  const at = (x, z, q) => {
    const fx = x / h, fz = z / h, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const c = (a, b) => corner.get(a + ',' + b)?.[q] ?? (q ? 0 : 3);
    return c(i, j) * (1 - u) * (1 - v) + c(i + 1, j) * u * (1 - v) + c(i, j + 1) * (1 - u) * v + c(i + 1, j + 1) * u * v;
  };
  // the pond's middle: its water's columns' mean
  let mx = 0, mz = 0, n = 0;
  for (let k = 0; k < P.length / 3; k++) if (D[k] > 0.3) (mx += P[3 * k]), (mz += P[3 * k + 2]), n++;
  return (PS = { sim, w, R, level, ground, edge: (x, z) => at(x, z, 0), depth: (x, z) => at(x, z, 1), murk: (x, z) => at(x, z, 2), mid: [mx / n, mz / n] });
}

/**
 * The water's outline as seen: along rays from the middle (every 2°), where it ends first, the ground rising over its
 * level or its sheet ending (edge > 1). → [{ p: [x, z], by: 'ground' | 'sheet', under }] (under: the ground's height
 * under the sheet's level there, m).
 */
function outline(S, step = 0.02) {
  const out = [];
  for (let k = 0; k < 180; k++) {
    const a = (k / 180) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
    for (let r = 0.5; r < 8; r += step) {
      const x = S.mid[0] + dx * r, z = S.mid[1] + dz * r;
      const gy = S.ground(x, z);
      if (gy > S.level) {
        out.push({ p: [x, z], by: 'ground', under: 0 });
        break;
      }
      if (S.edge(x, z) > 1) {
        out.push({ p: [x, z], by: 'sheet', under: S.level - gy });
        break;
      }
    }
  }
  return out;
}

/** Douglas–Peucker on a closed outline (tolerance m): its corners kept. */
function simplify(pts, tol) {
  const keep = new Uint8Array(pts.length);
  const dp = (i, j) => {
    const [ax, az] = pts[i], [bx, bz] = pts[j % pts.length];
    const L = Math.hypot(bx - ax, bz - az) || 1e-9;
    let best = -1, bd = tol;
    for (let k = i + 1; k < j; k++) {
      const [px, pz] = pts[k];
      const d = Math.abs((bx - ax) * (az - pz) - (ax - px) * (bz - az)) / L;
      if (d > bd) (bd = d), (best = k);
    }
    if (best < 0) return;
    keep[best] = 1;
    dp(i, best);
    dp(best, j);
  };
  const half = pts.length >> 1;
  keep[0] = keep[half] = 1;
  dp(0, half);
  dp(half, pts.length);
  return pts.filter((_, k) => keep[k]);
}

test('the pond\'s outline is the ground\'s: round and a little irregular, no long straight edges (no octagon)', LONG, () => {
  const S = pondScene();
  const O = outline(S);
  assert.equal(O.length, 180, 'the water ends along every ray');
  const pts = O.map((o) => o.p);
  // simplified to within 3 cm: many short sides; an octagon of the voxels' coverage came down to ~8-16 sides of 2-4 m
  const Q = simplify(pts, 0.03);
  const n = Q.length;
  let longest = 0, sharpest = 0;
  for (let k = 0; k < n; k++) longest = Math.max(longest, Math.hypot(Q[(k + 1) % n][0] - Q[k][0], Q[(k + 1) % n][1] - Q[k][1]));
  // (the angle between its edges: each of two rays' steps, ~0.5 m, against the next: a corner turns all at once)
  for (let k = 0; k < 180; k++) {
    const A = pts[(k + 178) % 180], B = pts[k], C = pts[(k + 2) % 180];
    const t = Math.atan2(C[1] - B[1], C[0] - B[0]) - Math.atan2(B[1] - A[1], B[0] - A[0]);
    sharpest = Math.max(sharpest, Math.abs(Math.atan2(Math.sin(t), Math.cos(t))));
  }
  assert.ok(n >= SHORE.minSides, `${n} sides within 3 cm (at least ${SHORE.minSides})`);
  assert.ok(longest <= SHORE.maxSide, `its longest straight side ${longest.toFixed(2)} m (at most ${SHORE.maxSide})`);
  assert.ok((sharpest * 180) / Math.PI <= SHORE.maxTurn, `its sharpest turn ${((sharpest * 180) / Math.PI).toFixed(0)}° (at most ${SHORE.maxTurn}°)`);
  // a little irregular: not the area's ellipse exactly (its roughness on the bed's slope, the noise the scene gives it)
  const r = O.map((o) => Math.hypot(o.p[0] - S.mid[0], o.p[1] - S.mid[1]));
  let wob = 0;
  for (let k = 0; k < r.length; k++) wob = Math.max(wob, Math.abs(r[k] - (r[(k + 179) % 180] + r[(k + 1) % 180]) / 2));
  assert.ok(wob > 0.005, `the shore not a perfect curve (${wob.toFixed(3)} m)`);
});

test('the pond\'s surface sits at or under its bank all round: the ground rises over it where it ends, no slab over a dip', LONG, () => {
  const S = pondScene();
  const O = outline(S);
  const bad = O.filter((o) => o.by === 'sheet' && o.under > 0.01);
  assert.equal(bad.length, 0, `the sheet ending over lower ground at ${bad.map((o) => o.p.map((v) => v.toFixed(1)).join(',')).join('; ')}`);
  // and every column of open water has its sheet (not under the crown reaching over its east side: the voxels drawn as a slab)
  const { w } = S, { nx, ny, nz, mat, colTop } = w;
  const tops = waterTops(w);
  let crowned = 0;
  for (let c = 0; c < nx * nz; c++) {
    const cx = c % nx, cz = Math.floor(c / nx);
    if (Math.hypot((cx + 0.5) * w.h - S.mid[0], (cz + 0.5) * w.h - S.mid[1]) > 6 || colTop[c] < 0) continue;
    if (!CANOPY_M[mat[cx + nx * (colTop[c] + ny * cz)]]) continue;
    let y = colTop[c];
    while (y >= 0 && (!mat[cx + nx * (y + ny * cz)] || CANOPY_M[mat[cx + nx * (y + ny * cz)]])) y--;
    if (y < 0 || mat[cx + nx * (y + ny * cz)] !== MAT.water) continue;
    crowned++;
    assert.ok(tops[c] <= y, `the water under the crown at ${cx}, ${cz} open to the sky (drawn by the sheet, not as voxels)`);
    assert.ok(S.edge((cx + 0.5) * w.h, (cz + 0.5) * w.h) <= 1, `the sheet over the water under the crown at ${cx}, ${cz}`);
  }
  assert.ok(crowned > 0, 'the tree on its east bank reaches over the water (the case the bench showed)');
});

test('the pond\'s depth goes smoothly from its shore to its middle, its murk on all of it', LONG, () => {
  const S = pondScene();
  const O = outline(S);
  for (const o of O.filter((_, k) => k % 10 === 0)) {
    const [x1, z1] = o.p, [x0, z0] = S.mid;
    const L = Math.hypot(x1 - x0, z1 - z0);
    let prev = null, maxStep = 0;
    for (let s = 0; s <= L; s += 0.0625) {
      const d = S.depth(x0 + ((x1 - x0) * s) / L, z0 + ((z1 - z0) * s) / L);
      if (prev != null) maxStep = Math.max(maxStep, Math.abs(d - prev) / 0.0625);
      prev = d;
    }
    assert.ok(maxStep <= SHORE.maxDepthSlope, `its depth changes at most ${SHORE.maxDepthSlope} m a metre (${maxStep.toFixed(2)} towards ${x1.toFixed(1)}, ${z1.toFixed(1)})`);
  }
  // shallow where it meets its bank (a stone or a root standing in its shallows ends a ray in deeper water)
  const sd = O.map((o) => S.depth(...o.p)).sort((a, b) => a - b);
  assert.ok(sd[Math.floor(sd.length * 0.8)] < 0.1 && sd[sd.length - 1] < 0.4, `shallow at its shore (${sd[Math.floor(sd.length * 0.8)].toFixed(2)} m for 4 in 5, ${sd[sd.length - 1].toFixed(2)} m at most)`);
  assert.ok(S.depth(...S.mid) > 0.6, `deep in its middle (${S.depth(...S.mid).toFixed(2)} m)`);
  assert.ok(Math.abs(S.murk(...S.mid) - POND.murk) < 1e-6, 'its murk');
  assert.ok(S.R.stats.pondBank > 0 && S.R.stats.pond > 0, 'its sheet carried under its bank');
});

test('the sea\'s material and uniforms are as they were; a river\'s water gets no pond\'s murk or bank', LONG, () => {
  const o = new Ocean();
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, defines: {} };
  o.material.onBeforeCompile(sh, null);
  const hx = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);
  // (pinned from integrate-dec24, before WP-POND2; again after WP-WINGWASH (FEAT-364) gave every water the air's ripples: uWAir, uWAirD;
  // again after WP-COAST: the coast's foam line from its distance field (uCoastOn, the shore texture's fourth channel) and the swash far off (uSeaGrid);
  // again after WP-TAA3: the waves at the last frame's clock for the TAA's motion, uTimePrev and oWavesAt;
  // again after WP-SSR2: its own screen-space reflection along its waves, SSR_BLEND_GLSL and its uniforms;
  // again after WP-DARKWALLS: that trace reads its refraction's copy, uWBehind and uWBehindDepth, not tSsrBColor and tSsrBDepth (SSR_BLEND_SEA_GLSL))
  assert.deepEqual(
    { vs: hx(sh.vertexShader), fs: hx(sh.fragmentShader), uniforms: hx(Object.keys(sh.uniforms).sort().join(',')), water: hx(Object.keys(WATER_UNIFORMS).sort().join(',')), key: o.material.customProgramCacheKey() },
    { vs: 'b221c30f62d3ca9c', fs: '0a40d659c8cdc694', uniforms: '296f52154d2713ac', water: 'cf7b4081fe192e3f', key: 'ocean-v8|ocean:805:u9c6nuk5d' },
  );
  for (const id of ['riverBank', 'terrainWater']) {
    const w = createSimulation({ ...JSON.parse(JSON.stringify(diskScene(id))), noFire: true }).world;
    const R = new InlandWaterRenderer(new THREE.Group());
    R.setWorld(w);
    R.update(1, {});
    const g = R.mesh.geometry, P = g.getAttribute('position').array, Mk = g.getAttribute('aIWM').array;
    let onPath = 0;
    for (let k = 0; k < P.length / 3; k++) {
      // (a vertex well inside a water path's channel: none of a pond's murk)
      if (!onWaterPath(w, P[3 * k] + 0.3, P[3 * k + 2] + 0.3) || !onWaterPath(w, P[3 * k] - 0.3, P[3 * k + 2] - 0.3) || !onWaterPath(w, P[3 * k] + 0.3, P[3 * k + 2] - 0.3) || !onWaterPath(w, P[3 * k] - 0.3, P[3 * k + 2] + 0.3)) continue;
      onPath++;
      assert.equal(Mk[k], 0, `${id}: no pond's murk on its river at ${P[3 * k].toFixed(1)}, ${P[3 * k + 2].toFixed(1)}`);
    }
    if ((w.rivers ?? []).some((r) => r.stations?.length)) assert.ok(onPath > 0, `${id}: its river's water seen`);
  }
});

test('an area\'s ragged edge (feather): its surface in patches near its outline, all of it further in; none set, as it was', () => {
  const a = { feather: 1.2 };
  let inEdge = 0, n = 0;
  for (let k = 0; k < 400; k++) {
    const x = (k % 20) * 0.37, z = Math.floor(k / 20) * 0.41;
    assert.equal(featherIn(a, x, z, 0, 1), false, 'none at the outline');
    assert.equal(featherIn(a, x, z, 1.2, 1), true, 'all of it a feather in');
    assert.equal(featherIn({ feather: 0 }, x, z, 0.01, 1), true, 'no feather: as it was');
    n++;
    if (featherIn(a, x, z, 0.6, 1)) inEdge++;
  }
  assert.ok(inEdge > 0.15 * n && inEdge < 0.85 * n, `half way in, patches of it (${inEdge} of ${n})`);
  // the rescue team's shore: mud and grass mixed in its outer metre, mud nearer the water
  const sc = diskScene('rescueTeam').scene ?? diskScene('rescueTeam');
  const T = sc.objects.find((o) => o.type === 'terrain');
  const F = terrainField(T.params, sc.world?.h ?? 0.25);
  const shore = T.params.areas.find((q) => q.feather > 0);
  assert.ok(shore, 'the pond\'s shore is ragged');
  const kinds = { mud: 0, grass: 0 };
  for (let k = 0; k < 360; k += 3) {
    const a0 = (k * Math.PI) / 180;
    const r = 0.5 - 0.4 / Math.max(shore.width, shore.depth); // (a ring 0.2 m in from its outline, about)
    const x = shore.x + Math.cos(a0) * shore.width * r, z = shore.z + Math.sin(a0) * shore.depth * r;
    const c = Math.round(x / F.h + F.hx) + F.nx * Math.round(z / F.h + F.hz);
    const s = SURFACE_KEYS[F.surf[c]];
    if (s in kinds) kinds[s]++;
  }
  assert.ok(kinds.mud > 5 && kinds.grass > 5, `mud and grass mixed along its outer edge (${JSON.stringify(kinds)})`);
});
