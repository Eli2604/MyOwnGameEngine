/**
 * Multi-frame overlay for rigged pieces (request 2026-12-16): show several moments of one clip at
 * the same time, in one picture, so you see how the object changes over time (an onion skin).
 *
 *   frameTimes(clip, count, { from, to })   evenly spaced times (seconds) over the clip
 *   multiFrame(mesh, pieces, clip, opts)    one posed mesh per frame (poseMesh at each time)
 *   overlayProjection(result, view)         flat polygons for every frame, in one shared frame and
 *                                           colour ramp (early blue → late orange), far to near
 *   drawOverlay(ctx, projection, opts)      draws the overlay on a 2D canvas (ghost frames, legend)
 *
 * Pure except drawOverlay's canvas calls: no three.js, no DOM. Tests drive it as it is.
 */
import { sampleClip, poseMesh, normalizePieceClip } from './pieceAnim.js';

/** Evenly spaced times over a clip: count frames from `from` to `to` (defaults: 0 … clip.length). */
export function frameTimes(clip, count = 5, opts = {}) {
  const C = normalizePieceClip(clip);
  const n = Math.max(2, Math.min(24, Math.round(Number(count) || 5)));
  const from = Math.max(0, Number.isFinite(+opts.from) ? +opts.from : 0);
  const to = Math.max(from, Number.isFinite(+opts.to) ? +opts.to : C.length);
  // (a looping clip does not repeat its first pose at the end)
  const span = C.loop && opts.to === undefined ? (to - from) * (n - 1) / n : to - from;
  return Array.from({ length: n }, (_, i) => from + (n === 1 ? 0 : (span * i) / (n - 1)));
}

/**
 * One posed mesh per frame. → { clip: { id, name, label, length, loop }, count, frames: [{ i, t, u,
 * alpha, pose, mesh }] }. Each frame mesh is a copy; the input mesh is not changed.
 */
export function multiFrame(mesh, pieces, clip0, opts = {}) {
  const clip = normalizePieceClip(clip0);
  const count = Math.max(2, Math.min(24, Math.round(Number(opts.frames) || 5)));
  const times = frameTimes(clip, count, opts);
  const frames = times.map((t, i) => {
    const pose = sampleClip(clip, t);
    return {
      i,
      t,
      u: clip.length ? Math.max(0, Math.min(1, t / clip.length)) : 0,
      alpha: 0.18 + 0.42 * (count === 1 ? 0 : i / (count - 1)),
      pose,
      mesh: poseMesh(mesh, pieces, pose),
    };
  });
  return {
    clip: { id: clip.id, name: clip.name, label: clip.label, length: clip.length, loop: clip.loop },
    count,
    frames,
  };
}

/** The colour of frame i of n on the ramp (early cool blue → late warm orange). */
export function frameColor(i, n) {
  const k = n <= 1 ? 0 : Math.max(0, Math.min(1, i / (n - 1)));
  const mix = (a, b) => Math.round(a + (b - a) * k);
  return [mix(70, 255), mix(150, 120), mix(255, 40)];
}
export function rgba(rgb, a = 1) {
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
}

const rot = (p, yaw, pitch) => {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  let x = p[0] * cy + p[2] * sy;
  let z = -p[0] * sy + p[2] * cy;
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  let y = p[1] * cp - z * sp;
  z = p[1] * sp + z * cp;
  return [x, y, z];
};

/**
 * Flatten all frames into one 2D picture (orthographic). view: { width, height, yaw, pitch, pad }.
 * → { width, height, polys: [{ frame, points: [[x,y]×3], depth, shade, color, alpha }], legend:
 * [{ frame, t, color, alpha }], frames }. Polys are sorted far to near so they can be filled in
 * order.
 */
export function overlayProjection(result, view = {}) {
  const W = Math.max(80, Number(view.width) || 520);
  const H = Math.max(60, Number(view.height) || 380);
  const yaw = Number(view.yaw) || 0.55;
  const pitch = Number(view.pitch) || 0.12;
  const pad = Number.isFinite(+view.pad) ? +view.pad : 28;
  const legendH = 26;
  const F = result.frames;
  const n = F.length;
  const raw = F.map((f) => {
    const m = f.mesh;
    const pts = [];
    for (let i = 0; i < m.pos.length; i += 3) pts.push(rot([m.pos[i], m.pos[i + 1], m.pos[i + 2]], yaw, pitch));
    return pts;
  });
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const pts of raw) for (const p of pts) {
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minY) minY = p[1];
    if (p[1] > maxY) maxY = p[1];
  }
  if (!Number.isFinite(minX)) { minX = maxX = minY = maxY = 0; }
  const sx = (W - 2 * pad) / Math.max(1e-6, maxX - minX);
  const sy = (H - 2 * pad - legendH) / Math.max(1e-6, maxY - minY);
  const scale = Math.min(sx, sy);
  const offX = (W - (maxX - minX) * scale) / 2 - minX * scale;
  const offY = legendH + pad + (H - legendH - 2 * pad - (maxY - minY) * scale) / 2 + maxY * scale;
  const to2 = (p) => [p[0] * scale + offX, offY - p[1] * scale];
  const light = [0.35, 0.65, 0.55];
  const ll = Math.hypot(...light);
  const polys = [];
  for (let fi = 0; fi < n; fi++) {
    const f = F[fi];
    const pts = raw[fi];
    const rgb = frameColor(fi, n);
    const alpha = 0.16 + 0.36 * (n <= 1 ? 0 : fi / (n - 1));
    const m = f.mesh;
    for (let t = 0; t < m.reg.length; t++) {
      const a = pts[m.idx[t * 3]], b = pts[m.idx[t * 3 + 1]], c = pts[m.idx[t * 3 + 2]];
      if (!a || !b || !c) continue;
      // (face normal in view space for a little shading)
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      const shade = 0.5 + 0.5 * Math.abs((nx * light[0] + ny * light[1] + nz * light[2]) / ll);
      polys.push({
        frame: fi,
        points: [to2(a), to2(b), to2(c)],
        depth: (a[2] + b[2] + c[2]) / 3,
        shade,
        color: rgb,
        alpha,
      });
    }
  }
  // (far first: greater depth is farther in this view where +z points away)
  polys.sort((p, q) => q.depth - p.depth || p.frame - q.frame);
  const legend = F.map((f, i) => ({ frame: i, t: f.t, u: f.u, color: frameColor(i, n), alpha: 0.35 + 0.55 * (n <= 1 ? 1 : i / (n - 1)) }));
  return { width: W, height: H, polys, legend, frames: F.map((f) => ({ i: f.i, t: f.t, u: f.u, clip: result.clip })) };
}

/**
 * Draw a projection on a 2D canvas. selected: frame to show strong (the others are ghosts).
 * Returns false when there is no 2D context (e.g. a test DOM).
 */
export function drawOverlay(ctx, proj, opts = {}) {
  if (!ctx || typeof ctx.fillRect !== 'function') return false;
  const selected = Number.isInteger(opts.selected) ? opts.selected : proj.frames.length - 1;
  ctx.save?.();
  ctx.fillStyle = opts.background ?? '#11151a';
  ctx.fillRect(0, 0, proj.width, proj.height);
  for (const p of proj.polys) {
    const strong = p.frame === selected;
    const shade = p.shade ?? 0.8;
    const col = [Math.round(p.color[0] * shade), Math.round(p.color[1] * shade), Math.round(p.color[2] * shade)];
    ctx.beginPath();
    ctx.moveTo(p.points[0][0], p.points[0][1]);
    ctx.lineTo(p.points[1][0], p.points[1][1]);
    ctx.lineTo(p.points[2][0], p.points[2][1]);
    ctx.closePath?.();
    ctx.fillStyle = rgba(col, strong ? Math.min(0.95, (p.alpha + 0.4)) : p.alpha);
    ctx.fill();
    if (strong) {
      ctx.strokeStyle = rgba(col, 0.9);
      ctx.lineWidth = 0.9;
      ctx.stroke?.();
    }
  }
  // legend: one swatch and time per frame
  ctx.font = '11px system-ui, sans-serif';
  let x = 10;
  const y = 16;
  for (const L of proj.legend) {
    const strong = L.frame === selected;
    ctx.fillStyle = rgba(L.color, strong ? 1 : 0.8);
    ctx.fillRect(x, y - 9, 10, 10);
    ctx.fillStyle = strong ? '#ffffff' : '#cfd3d8';
    const txt = `t ${L.t.toFixed(2)}s${strong ? ' ◀' : ''}`;
    ctx.fillText?.(txt, x + 14, y);
    x += 16 + (txt.length * 6.4);
  }
  if (opts.caption) {
    ctx.fillStyle = '#e8eaed';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText?.(opts.caption, 10, proj.height - 10);
  }
  ctx.restore?.();
  return true;
}

/** A short read-out: "5 frames over 1.6 s — t 0.00, 0.40, 0.80, 1.20, 1.60 s". */
export function overlayText(result) {
  return `${result.count} frames over ${result.clip.length.toFixed(2)} s — t ${result.frames.map((f) => f.t.toFixed(2)).join(', ')} s`;
}
