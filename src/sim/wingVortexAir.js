import RULES from '../files/rules/wingVortex.json' with { type: 'json' };
import WASH from '../files/rules/wingWash.json' with { type: 'json' };

/**
 * A flyer's trailing vortices felt by the air (FEAT-364, WP-WASH3): the read side of sim/wingVortex.js, kept apart so
 * sim/airAt.js, sim/air.js and sim/snowDrift.js reach it without pulling in the flyers (sim/flyerLift.js and on: an
 * import cycle back to the vehicles for pages that load a car first). The trail itself: sim/wingVortex.js.
 */
const TWO_PI = Math.PI * 2;
const GR = RULES.grid;
/** How far a segment reaches (m). */
export const reachOf = (s) => Math.max(s.rc * 2, Math.min(GR.maxReach, GR.reachB * s.b0, s.G / (TWO_PI * GR.minU)));

const _rel = [0, 0, 0];
/** One vortex line (its point q, its axis ±d, its circulation G) at p: Lamb-Oseen, × hat, added into out (core rc). */
function lineAt(s, q, sign, G, p, axial, rc, hat, out) {
  const d = s.d;
  _rel[0] = p[0] - q[0] - axial * d[0];
  _rel[1] = p[1] - q[1];
  _rel[2] = p[2] - q[2] - axial * d[2];
  const r2 = _rel[0] * _rel[0] + _rel[1] * _rel[1] + _rel[2] * _rel[2];
  if (r2 > s.R * s.R || r2 < 1e-10) return;
  const r = Math.sqrt(r2);
  let u = (G / (TWO_PI * r)) * (1 - Math.exp(-r2 / (rc * rc)));
  if (u > GR.maxU) u = GR.maxU;
  const k = (sign * hat * u) / r;
  // (axis × rel, the axis ±d level)
  out[0] += k * (-d[2] * _rel[1]);
  out[1] += k * (d[2] * _rel[0] - d[0] * _rel[2]);
  out[2] += k * (d[0] * _rel[1]);
}

const _q = [0, 0, 0];
/** A pair of lines half m either side of the segment's middle, y m high, circulation G, turning rot (1 the tips' way, −1 against), with their images under the ground. */
function pairAt(s, half, y, G, rot, p, axial, rc, hat, out) {
  // (right of its way: (−dz, 0, dx))
  const rx = -s.d[2] * half, rz = s.d[0] * half;
  const img = y - s.gy < s.R;
  for (const side of [-1, 1]) {
    _q[0] = s.c[0] + side * rx;
    _q[1] = y;
    _q[2] = s.c[2] + side * rz;
    const sign = -side * rot; // (the left tip about +d, the right about −d)
    lineAt(s, _q, sign, G, p, axial, rc, hat, out);
    if (img) {
      _q[1] = 2 * s.gy - y;
      lineAt(s, _q, -sign, G, p, axial, rc, hat, out);
    }
  }
}

/**
 * One segment pair's swirl at p (core at least rcMin) into out: the left tip turning +d, the right −d (down between),
 * their images under the ground; its spacing and height where it is along the trail (the Crow instability: s.bA,
 * s.yA); near the ground the secondary vortices the ground rolled up under them, turning the other way (s.sec).
 */
function segAt(s, p, out, rcMin = 0) {
  const dx = p[0] - s.c[0], dy = p[1] - s.c[1], dz = p[2] - s.c[2];
  if (dx * dx + dy * dy + dz * dz > s.rad * s.rad) return;
  const axial = dx * s.d[0] + dz * s.d[2];
  const hat = 1 - Math.abs(axial) / s.L;
  if (hat <= 0) return;
  const rc = Math.max(s.rc, rcMin);
  pairAt(s, (s.bA ?? s.b) / 2, s.yA ?? s.c[1], s.G, 1, p, axial, rc, hat, out);
  if (s.sec && s.sec.G > 0) pairAt(s, s.sec.y, s.gy + s.sec.z, s.sec.G, -1, p, axial, rc, hat, out);
}

/** The trail's air at p (m/s) added into out [x, y, z]; skip: leave out the segments written into the grid. */
export function vortexAt(w, p, out, skip = false, rcMin = 0) {
  const S = w?.vortex;
  const B = S?.box;
  if (!B || p[0] < B[0] || p[1] < B[1] || p[2] < B[2] || p[0] > B[3] || p[1] > B[4] || p[2] > B[5]) return out;
  for (const s of S.segs) if (!(skip && s.written)) segAt(s, p, out, rcMin);
  return out;
}

/**
 * Each air step (sim/air.js, after the wings' wash): the trail into the awake cells, the newest segments first, at
 * most RULES.grid.maxVisits cells looked at. into: with the air on the GPU, its pushed velocity (3 a cell, sim/gpu/
 * airPush.js) in place of the grid's vx, vy, vz.
 */
export function stirVortexAir(w, into = null) {
  const S = w.vortex;
  if (!S || (!S.segs.length && !S.cells.length)) return;
  if (!w.NA || !w.vx) return;
  if (!S.M || S.M.length !== w.NA) (S.M = new Uint8Array(w.NA)), (S.cells.length = 0);
  const { M, cells } = S;
  for (const a of cells) M[a] = 0;
  cells.length = 0;
  S.stirT = w.time ?? 0;
  const { anx, any, anz, ah, vx, vy, vz, occ } = w;
  const awake = w.airAwake;
  const P = [0, 0, 0], v = [0, 0, 0];
  let visits = 0;
  for (let i = S.segs.length - 1; i >= 0; i--) {
    const s = S.segs[i];
    s.written = false;
    const lat = Math.max((s.bA ?? s.b) / 2, s.sec?.y ?? 0) + s.R;
    const hx = Math.abs(s.d[0]) * s.L + Math.abs(s.d[2]) * lat, hz = Math.abs(s.d[2]) * s.L + Math.abs(s.d[0]) * lat;
    const x0 = Math.max(0, Math.floor((s.c[0] - hx) / ah)), x1 = Math.min(anx - 1, Math.floor((s.c[0] + hx) / ah));
    const cy = s.yA ?? s.c[1], dyA = Math.abs(cy - s.c[1]);
    const y0 = Math.max(0, Math.floor((s.c[1] - dyA - s.R) / ah)), y1 = Math.min(any - 1, Math.floor((s.c[1] + dyA + s.R) / ah));
    const z0 = Math.max(0, Math.floor((s.c[2] - hz) / ah)), z1 = Math.min(anz - 1, Math.floor((s.c[2] + hz) / ah));
    if (x1 < x0 || y1 < y0 || z1 < z0) continue;
    const n = (x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1);
    if (visits + n > GR.maxVisits) continue;
    visits += n;
    s.written = true;
    for (let az = z0; az <= z1; az++) {
      P[2] = (az + 0.5) * ah;
      for (let ay = y0; ay <= y1; ay++) {
        P[1] = (ay + 0.5) * ah;
        for (let ax = x0; ax <= x1; ax++) {
          const a = ax + anx * (ay + any * az);
          if (awake && !awake[a]) continue;
          const open = 1 - occ[a];
          if (open <= 0.05) continue;
          P[0] = (ax + 0.5) * ah;
          v[0] = v[1] = v[2] = 0;
          segAt(s, P, v, ah / 2);
          if (Math.abs(v[0]) + Math.abs(v[1]) + Math.abs(v[2]) < GR.minU) continue;
          const uy = (ay === 0 && v[1] < 0 ? 0 : v[1]) * open;
          if (into) {
            into[a * 3] += v[0] * open;
            into[a * 3 + 1] += uy;
            into[a * 3 + 2] += v[2] * open;
          } else {
            vx[a] += v[0] * open;
            vy[a] += uy;
            vz[a] += v[2] * open;
          }
          if (!M[a]) {
            M[a] = 1;
            cells.push(a);
          }
        }
      }
    }
  }
}

const _v = [0, 0, 0];
/** airAt's hook (sim/airAt.js): the trail's air into its { vx, vy, vz, speed }; a: the cell (−1 outside the grid): the segments written there left out. */
export function addVortexAir(w, p, o, a = -1) {
  const S = w.vortex;
  if (!S?.box) return o;
  const carried = a >= 0 && !!S.M?.[a] && (w.time ?? 0) - S.stirT < WASH.grid.trust && !(w.airAwake && !w.airAwake[a]);
  _v[0] = _v[1] = _v[2] = 0;
  vortexAt(w, p, _v, carried);
  if (_v[0] === 0 && _v[1] === 0 && _v[2] === 0) return o;
  o.vx += _v[0];
  o.vy += _v[1];
  o.vz += _v[2];
  o.speed = Math.hypot(o.vx, o.vy, o.vz);
  return o;
}

/** The trail's footprints near the ground, as washes (sim/snowDrift.js washDrift): at most RULES.snow.maxSpots. */
export function vortexSpots(w) {
  const segs = w.vortex?.segs;
  if (!segs?.length) return [];
  const low = segs.filter((s) => s.c[1] - s.gy < RULES.snow.groundB * s.b0);
  const n = RULES.snow.maxSpots;
  const st = Math.max(1, Math.ceil(low.length / n));
  const out = [];
  for (let i = low.length - 1; i >= 0 && out.length < n; i -= st) {
    const s = low[i];
    out.push({ kind: 'vortex', p: [s.c[0], s.gy, s.c[2]], air: { type: 'vortex', R: (s.b / 2 + (s.R ?? reachOf(s))) / 5 } });
  }
  return out;
}
