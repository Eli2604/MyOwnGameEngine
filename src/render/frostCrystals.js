/**
 * Frost's crystals on glass, grown (no three.js; render/carWinter.js lays it over a car's panes):
 * a tileable N×N RGBA texture of fern frost, as it grows on a window on a clear freezing night.
 *
 * Seeds where the glass is flawed (scratches: short lines of them; specks of dust) grow feathers:
 * a stem that wanders a little, side branches off it at ~60° on both sides (shorter towards its
 * tip, fern-like), and those branch again, finer. Each pixel keeps:
 *
 *   R  the crystal there (0..1: a stem's bright core, a fine branch fainter)
 *   G  when it grew (0: at its seed, first; 1: last): thin frost shows only what grew first,
 *      the stems from the scratches and the edges; thick frost all of it
 *   B  the facet's tilt (a hash: which crystals catch the low sun, render/carWinter.js sparkle)
 *   A  the hoar's grain between the feathers (a fine fur, grown last)
 *
 *   const { data, size } = frostCrystals(512, seed)
 */
export function frostCrystals(N = 512, seed = 1) {
  let s = seed >>> 0 || 1;
  const rnd = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
  const R = new Float32Array(N * N), G = new Float32Array(N * N).fill(1), B = new Float32Array(N * N);
  const scale = N / 512;
  // a line from (x0, y0) to (x1, y1), wrapped: its core w px wide, its intensity a, its growth time t0 → t1
  const line = (x0, y0, x1, y1, w, a, t0, t1, tilt) => {
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
    const steps = Math.max(1, Math.ceil(len * 1.5));
    const r = Math.ceil(w + 1);
    for (let k = 0; k <= steps; k++) {
      const f = k / steps;
      const px = x0 + dx * f, py = y0 + dy * f, t = t0 + (t1 - t0) * f;
      const cx = Math.round(px), cy = Math.round(py);
      for (let oy = -r; oy <= r; oy++)
        for (let ox = -r; ox <= r; ox++) {
          const d = Math.hypot(cx + ox - px, cy + oy - py);
          if (d > w + 0.5) continue;
          const v = a * Math.min(1, w + 0.5 - d);
          const ix = (((cx + ox) % N) + N) % N, iy = (((cy + oy) % N) + N) % N;
          const i = ix + iy * N;
          if (v > R[i]) {
            R[i] = v;
            B[i] = tilt;
          }
          if (t < G[i]) G[i] = t;
        }
    }
  };
  // a feather: a stem from (x, y) heading a, its side branches, and theirs (depth)
  const feather = (x, y, a, len, w, t0, depth, inten) => {
    const seg = 3 * scale;
    const n = Math.max(2, Math.round(len / seg));
    const bend = (rnd() - 0.5) * 0.05;
    const every = Math.max(2, Math.round((depth >= 2 ? 3.2 : 2.4) * scale / seg * 2));
    let px = x, py = y, ang = a;
    for (let k = 0; k < n; k++) {
      ang += bend + (rnd() - 0.5) * 0.08;
      const nx = px + Math.cos(ang) * seg, ny = py + Math.sin(ang) * seg;
      const f = k / n;
      const t = t0 + (1 - t0) * 0.5 * f * (len / (140 * scale));
      line(px, py, nx, ny, w * (1 - 0.6 * f), inten * (1 - 0.35 * f), Math.min(1, t), Math.min(1, t + 0.004), rnd());
      // side branches: both sides at ~60°, shorter towards the tip
      if (depth > 0 && k % every === 0 && k > 0) {
        const bl = len * (depth >= 2 ? 0.34 : 0.4) * (1 - f) * (0.7 + 0.5 * rnd());
        if (bl > 4 * scale)
          for (const sd of [-1, 1]) if (rnd() < 0.92) feather(nx, ny, ang + sd * (1.0 + 0.15 * (rnd() - 0.5)), bl, Math.max(0.35, w * 0.55), Math.min(1, t + 0.02), depth - 1, inten * 0.8);
      }
      px = nx;
      py = ny;
    }
  };
  // the scratches: lines of seeds, their feathers growing off them on both sides, early
  const scratches = Math.round(5 + 3 * rnd());
  for (let q = 0; q < scratches; q++) {
    const x = rnd() * N, y = rnd() * N, a = rnd() * Math.PI, l = (60 + 120 * rnd()) * scale;
    line(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, 0.7 * scale, 0.75, 0.02, 0.05, rnd());
    for (let f = 0; f < 1; f += 0.12 + 0.1 * rnd()) {
      const sx = x + Math.cos(a) * l * f, sy = y + Math.sin(a) * l * f, sd = rnd() < 0.5 ? -1 : 1;
      feather(sx, sy, a + sd * (0.7 + 1.0 * rnd()), (25 + 60 * rnd()) * scale, 1.1 * scale, 0.05 + 0.1 * rnd(), 2, 0.95);
    }
  }
  // the specks: feathers from points, later
  const specks = Math.round(26 * (0.8 + 0.4 * rnd()));
  for (let q = 0; q < specks; q++) {
    const x = rnd() * N, y = rnd() * N, t0 = 0.15 + 0.45 * rnd();
    const arms = rnd() < 0.35 ? 3 + Math.floor(rnd() * 3) : 1;
    const a0 = rnd() * Math.PI * 2;
    for (let k = 0; k < arms; k++) feather(x, y, a0 + (k / arms) * Math.PI * 2 + (rnd() - 0.5) * 0.4, (40 + 90 * rnd()) * scale, (0.9 + 0.6 * rnd()) * scale, t0, 2, 0.9);
  }
  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    // the hoar's fur between them: a fine grain, grown late
    let h = rnd();
    h = h * h;
    data[i * 4] = Math.round(Math.min(1, R[i]) * 255);
    data[i * 4 + 1] = Math.round(Math.min(1, G[i]) * 255);
    data[i * 4 + 2] = Math.round(B[i] * 255);
    data[i * 4 + 3] = Math.round(h * 255);
  }
  return { data, size: N };
}
