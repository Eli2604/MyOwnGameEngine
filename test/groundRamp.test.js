import { test } from 'node:test';
import assert from 'node:assert/strict';
import { meshChunk, meshFromSamples, GROUND_RAMP, sampleMargin, SAMPLE_MARGIN_Y } from '../src/render/mesher.js';

/** The meshed ground's slope along z (per 2 columns, at x = 4.5) of a beach of one-voxel terraces W columns wide. */
function slopes(W, ramp) {
  const top = (z) => 30 - Math.floor(z / W);
  const sample = (x, y, z) => (y <= top(z) ? 1 : 0);
  const m = meshChunk(sample, [0, Math.max(0, top(160) - 6), 0, 8, 36, 160], { groundOf: () => true, h: 1, ramp });
  const pts = [];
  for (let v = 0; v < m.pos.length / 3; v++) if (Math.abs(m.pos[v * 3] - 4.5) < 0.6 && m.nrm[v * 3 + 1] > 0.5) pts.push([m.pos[v * 3 + 2], m.pos[v * 3 + 1]]);
  pts.sort((a, b) => a[0] - b[0]);
  const at = (z) => {
    const i = pts.findIndex((p) => p[0] >= z);
    const [z0, y0] = pts[i - 1], [z1, y1] = pts[i];
    return y0 + ((y1 - y0) * (z - z0)) / (z1 - z0 || 1);
  };
  const out = [];
  for (let z = 44; z < 120; z += 2) out.push((at(z) - at(z + 2)) / 2);
  return out;
}

test("a gentle slope's terraces of every width up to a third more than the ramp's reach are one smooth slope (a beach's strand: no flat treads, no step band)", () => {
  for (const [ramp, widths] of [[GROUND_RAMP, [4, 6, 8, 12, 16, 20, 24, 32]], [12, [4, 8, 12, 16]]]) {
    for (const W of widths) {
      const s = slopes(W, ramp);
      const lo = Math.min(...s) * W, hi = Math.max(...s) * W;
      // (the slope everywhere within a fifth of the terraces' mean, 1/W)
      const tol = W <= ramp ? 0.06 : 0.2;
      assert.ok(lo > 1 - tol && hi < 1 + tol, `ramp ${ramp}, terraces ${W} wide: slope ${lo.toFixed(2)}–${hi.toFixed(2)} × the mean`);
    }
  }
  // (a dune beach's: 1:16 and 1:20 terraces, its strand and its dry sand at 0.25 m voxels, by the default)
  assert.ok(GROUND_RAMP >= 20);
});

test('meshed in a worker the same, with its margin by the reach', () => {
  const W = 20;
  const sample = (x, y, z) => (y <= 30 - Math.floor(z / W) ? 1 : 0);
  for (const ramp of [12, GROUND_RAMP]) {
    const box = [0, 20, 32, 16, 36, 48];
    const E = sampleMargin(ramp), EY = SAMPLE_MARGIN_Y;
    const o = [box[0] - E, box[1] - EY, box[2] - E];
    const n = [box[3] - box[0] + 2 * E + 1, box[4] - box[1] + 2 * EY + 1, box[5] - box[2] + 2 * E + 1];
    const data = new Uint8Array(n[0] * n[1] * n[2]);
    for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++) data[x + n[0] * (y + n[1] * z)] = sample(o[0] + x, o[1] + y, o[2] + z);
    const r = meshFromSamples({ box, step: 1, h: 1, sub: { o, n, data }, sharp: [0, 0], field: [0, 1], ramp });
    const m = meshChunk(sample, box, { groundOf: (mt) => mt === 1, h: 1, ramp });
    assert.deepEqual(Array.from(r.m.pos), Array.from(m.pos), `ramp ${ramp}`);
  }
});

test("its occlusion even across the terraces (probed from the voxels' surface, not from the ramp sunk under a tread: a sharp light line at each terrace's edge)", () => {
  for (const W of [8, 16, 22]) {
    const sample = (x, y, z) => (y <= 30 - Math.floor(z / W) ? 1 : 0);
    const m = meshChunk(sample, [0, 0, 0, 8, 36, 120], { groundOf: () => true, h: 1 });
    const ao = [];
    for (let v = 0; v < m.pos.length / 3; v++) if (Math.abs(m.pos[v * 3] - 4.5) < 0.6 && m.nrm[v * 3 + 1] > 0.5 && m.pos[v * 3 + 2] > 40 && m.pos[v * 3 + 2] < 100) ao.push(m.ao[v]);
    const lo = Math.min(...ao), hi = Math.max(...ao);
    assert.ok(hi - lo < 0.06 && lo > 0.85, `terraces ${W} wide: occlusion ${lo.toFixed(2)}–${hi.toFixed(2)}`);
  }
});

test("a beach's crust laid over nothing (2 voxels thick): its terraces' risers laid onto the ramp too, no crease along their edges", () => {
  for (const W of [16, 18, 22]) {
    const top = (z) => 30 - Math.floor(z / W);
    const sample = (x, y, z) => (y <= top(z) && y >= top(z) - 2 ? 1 : 0);
    const m = meshChunk(sample, [0, 0, 0, 8, 36, 120], { groundOf: () => true, h: 1 });
    const pts = [];
    for (let v = 0; v < m.pos.length / 3; v++) if (Math.abs(m.pos[v * 3] - 4.5) < 0.6 && m.nrm[v * 3 + 1] > 0.5 && m.pos[v * 3 + 2] > 40 && m.pos[v * 3 + 2] < 100) pts.push([m.pos[v * 3 + 2], m.pos[v * 3 + 1], m.ao[v]]);
    pts.sort((a, b) => a[0] - b[0]);
    // (the top: down the slope all the way, no vertex sunk under the ramp)
    let worst = 0;
    for (let i = 1; i < pts.length; i++) if (pts[i][0] - pts[i - 1][0] > 0.2) worst = Math.max(worst, pts[i][1] - pts[i - 1][1]);
    const ao = Math.min(...pts.map((p) => p[2]));
    assert.ok(worst < 0.03, `terraces ${W} wide: a rise of ${worst.toFixed(3)} going down`);
    assert.ok(ao > 0.9, `terraces ${W} wide: occlusion down to ${ao.toFixed(2)}`);
  }
});
