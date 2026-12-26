import { onYard, clothNode, gridOf } from './sails.js';
import { sagOfTension, sagOfSlack, sagPoints } from '../../sim/lines.js';
import { tuned } from '../../rig/rigTuning.js';

/**
 * The frigate's rigging under load (src/vehicles/ship/frigateLayout.js rigging; the sails' forces:
 * src/vehicles/ship/sails.js), in the ship's frame.
 *
 * Tension (N) in every line from the sails' forces, statically:
 *  - running rigging: a square sail's sheets take the pull at its clews (~30 % of its force each),
 *    a course's weather tack the rest of its foot; its braces hold the yardarms back against the
 *    sail's pull and the yard against the sail's turning moment about the mast (the brace on the
 *    side the wind would swing it);
 *    the halyard (jeers) the yard's weight and the sail's lift on it; a jib's lee sheet half its
 *    force, its halyard the luff's tension; the spanker's sheet, outhaul, halyards and lee vang;
 *    clewlines and buntlines only hauling the sail up;
 *  - standing rigging: each mast's share of the sails' force at their centre of effort's height,
 *    held at its hounds: across by the weather shrouds (lower and topmast: T = F·h/(H·sin θ)), the
 *    lee shrouds easing off their setting-up tension; ahead (the drive) by the backstays, aback
 *    by the stays; the stays the headsails set on also their luff's pull.
 * Every line's sag as drawn: a catenary (shallow: a parabola) between its leads, sag = w·L²/(8·T)
 * for its weight w a metre across the span (as the ship heels, gravity turns in her frame): taut
 * under load, slack when eased; a sheet eased further than the clew has gone hangs in a bight.
 */

// its numbers: public/examples/rigs/frigate.rig.json, rig frigate's tuning 'rigging.*' (PLAN3 HH, FEAT-206; live: the Rig workbench's Tuning)
export const RIG = tuned('frigate#frigate', {}, { group: 'rigging' });

const GRAV = 9.81;
const close = (a, b, e = 2e-3) => Math.abs(a[0] - b[0]) < e && Math.abs(a[1] - b[1]) < e && Math.abs(a[2] - b[2]) < e;

/**
 * Where each point of each line is held (once per line): on a sail (its cloth at u, v), on a
 * yard (where the yard is now), or fixed to the hull and masts.
 */
export function attachLines(L) {
  const sails = L.sails;
  const out = {};
  const ofSail = (p) => {
    for (const S of sails) {
      const C = S.corners;
      if (S.kind === 'square') {
        if (close(p, C.footL)) return { sail: S.id, u: 0, v: 1 };
        if (close(p, C.footR)) return { sail: S.id, u: 1, v: 1 };
        // (buntlines: along the foot)
        const dz = C.footL[2] - C.footR[2];
        if (Math.abs(p[1] - C.footL[1]) < 2e-3 && Math.abs(p[0] - C.footL[0]) < 2e-3 && Math.abs(dz) > 1e-3) return { sail: S.id, u: (C.footL[2] - p[2]) / dz, v: 1 };
      } else if (S.shape === 'triangle') {
        if (close(p, C.clew)) return { sail: S.id, u: 1, v: 1 };
        if (close(p, C.head)) return { sail: S.id, u: 0, v: 0 };
      } else {
        if (close(p, C.clew)) return { sail: S.id, u: 1, v: 1 };
        if (close(p, C.peak)) return { sail: S.id, u: 1, v: 0 };
        if (close(p, C.throat)) return { sail: S.id, u: 0, v: 0 };
      }
    }
    return null;
  };
  const ofYard = (p) => {
    for (const Y of Object.values(L.yards)) if (Math.abs(p[0] - Y.x) < 0.8 && Math.abs(p[1] - Y.y) < 0.75 && Math.abs(p[2]) <= Y.length / 2 + 0.3) return { yard: Y.id };
    return null;
  };
  for (const R of L.rigging) {
    const pts = [R.from, ...(R.via ?? []), R.to];
    out[R.id] = pts.map((p, k) => {
      // (the brails: on the spanker's body)
      if (R.kind === 'brail' && k === 0) return { p, sail: 'spanker', u: 0.35 + 0.35 * Number(R.id.slice(-1)), v: 0.55 };
      if (R.kind === 'vang' && k === 0) return { p, sail: 'spanker', u: 1, v: 0 };
      const s = ofSail(p);
      if (s) return { p, ...s };
      const y = ofYard(p);
      if (y) return { p, ...y };
      return { p };
    });
  }
  return out;
}

/** A point of a sail at (u, v) on its grid now (its cloth, or its flat place). */
function sailUV(s, u, v, o) {
  const N = s.cloth?.n ?? gridOf(s);
  const x = Math.max(0, Math.min(1, u)) * (N - 1), y = Math.max(0, Math.min(1, v)) * (N - 1);
  const i0 = Math.min(N - 2, Math.floor(x)), j0 = Math.min(N - 2, Math.floor(y));
  const fu = x - i0, fv = y - j0;
  const a = clothNode(s, i0, j0, [0, 0, 0]), b = clothNode(s, i0 + 1, j0, [0, 0, 0]);
  const c = clothNode(s, i0, j0 + 1, [0, 0, 0]), d = clothNode(s, i0 + 1, j0 + 1, [0, 0, 0]);
  if (!a) return null;
  for (let q = 0; q < 3; q++) o[q] = (a[q] * (1 - fu) + b[q] * fu) * (1 - fv) + (c[q] * (1 - fu) + d[q] * fu) * fv;
  return o;
}

/** A line's points now (ship frame): each where what holds it has gone. */
export function linePointsNow(rig, att, id) {
  const A = att[id];
  if (!A) return null;
  return A.map((a) => {
    if (a.sail) {
      const s = rig.sails[a.sail];
      if (s && s.anchors) {
        // (furled: the clew is up at the yard: the sail's flat place says where)
        const p = sailUV(s, a.u, a.v, [0, 0, 0]);
        if (p) return p;
      }
    }
    if (a.yard) return onYard(rig.yards[a.yard], a.p);
    return a.p;
  });
}

/** The weight a metre of a line of radius r (N/m). */
export const ropeWeight = (r) => Math.PI * r * r * RIG.ropeDensity * GRAV;

/**
 * Points along a line's leads (pts) sagging under its weight against its tension T: n points in
 * all (spread over the spans by their lengths). g: gravity's direction in the ship's frame (unit);
 * slack: metres of it more than the leads' length (a bight).
 */
export function sagLine(pts, T, r, g = [0, -1, 0], n = 9, slack = 0) {
  const spans = [];
  let total = 0;
  for (let k = 0; k < pts.length - 1; k++) {
    const l = Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1], pts[k + 1][2] - pts[k][2]);
    spans.push(l);
    total += l;
  }
  const w = ropeWeight(r);
  const out = [pts[0].slice()];
  const segs = Math.max(pts.length - 1, n - 1);
  for (let k = 0; k < spans.length; k++) {
    const a = pts[k], b = pts[k + 1], l = spans[k];
    const m = Math.max(1, Math.round((segs * l) / Math.max(total, 1e-6)));
    const u = [(b[0] - a[0]) / (l || 1), (b[1] - a[1]) / (l || 1), (b[2] - a[2]) / (l || 1)];
    const gu = g[0] * u[0] + g[1] * u[1] + g[2] * u[2];
    const gp = [g[0] - gu * u[0], g[1] - gu * u[1], g[2] - gu * u[2]];
    const gl = Math.hypot(gp[0], gp[1], gp[2]);
    // (the one line simulation's static shapes: sim/lines.js)
    let sag = gl > 1e-6 ? sagOfTension(w * gl, l, Math.max(T, 1)) : 0;
    if (slack > 0) sag = Math.max(sag, sagOfSlack(l, slack * (l / Math.max(total, 1e-6))));
    sag = Math.min(sag, RIG.maxSag * l);
    const dir = gl > 1e-6 ? gp.map((x) => x / gl) : [0, -1, 0];
    out.push(...sagPoints(a, b, sag, m, dir).slice(1));
  }
  return out;
}

/** Every line's tension now (N) from the sails' forces: into out { lineId: N }. */
export function rigTensions(L, rig, out = {}) {
  const byMast = {};
  for (const R of L.rigging) out[R.id] = R.pin ? RIG.running : RIG.standing;
  const add = (id, T) => {
    if (id && out[id] != null) out[id] += T;
  };
  const set = (id, T) => {
    if (id && out[id] != null) out[id] = T;
  };
  for (const s of Object.values(rig.sails)) {
    const S = s.def;
    const F = s.F;
    const f = Math.hypot(F[0], F[1], F[2]);
    // the side the wind is on: the sail pushes to leeward
    const lee = F[2] >= 0 ? 'port' : 'starboard';
    const wea = lee === 'port' ? 'starboard' : 'port';
    const m = (byMast[s.mast] ??= { fx: 0, fz: 0, fh: 0, f: 0 });
    m.fx += F[0];
    m.fz += F[2];
    m.fh += f * s.ce[1];
    m.f += f;
    if (s.kind === 'square') {
      const Y = rig.yards[s.yard];
      const yardW = Math.PI * Y.def.radius ** 2 * Y.def.length * 600 * GRAV;
      add(S.halyard, yardW + 0.1 * f);
      for (const id of S.sheets ?? []) add(id, 0.3 * f);
      for (const id of S.tacks ?? []) if (id.endsWith(wea)) add(id, 0.2 * f);
      // the braces against the sail's turning moment about the mast
      const tau = s.ce[2] * F[0] - (s.ce[0] - Y.mastX) * F[2];
      const lever = 0.4 * Y.def.length;
      add(`${s.yard}.brace.${tau > 0 ? 'port' : 'starboard'}`, Math.abs(tau) / lever);
      // (and the yardarms pulled forward by the sail: the braces lead aft, they hold them back)
      for (const side of ['port', 'starboard']) add(`${s.yard}.brace.${side}`, 0.12 * f);
      for (const id of S.lifts ?? []) add(id, 0);
      const hauling = s.setTarget < s.set - 1e-3;
      for (const id of [...(S.clewlines ?? []), ...(S.buntlines ?? [])]) add(id, hauling ? 600 + 0.04 * f : s.set < 0.05 ? 300 : 0);
    } else if (s.kind === 'triangle') {
      for (const id of S.sheets ?? []) add(id, id.endsWith(lee) ? 0.5 * f : 0);
      add(S.halyard, 0.45 * f + 150);
      add(S.stay, 0.6 * f);
    } else {
      for (const id of S.sheets ?? []) add(id, 0.45 * f);
      add(S.halyard, 0.2 * f + 800);
      add(S.peakHalyard, 0.2 * f + 600);
      add(S.outhaul, 0.25 * f);
      add(`gaff.vang.${lee}`, 0.15 * f);
    }
  }
  // the masts' loads into the standing rigging
  for (const M of L.masts) {
    const m = byMast[M.id];
    if (!m || m.f < 1) continue;
    const h = m.fh / m.f;
    const yp = L.hull.deckY[M.deck] ?? 4;
    const hounds = M.hounds.lower;
    const lever = Math.max(0.5, (h - yp) / Math.max(1, hounds - yp));
    const wea = m.fz >= 0 ? 'starboard' : 'port';
    const lee = wea === 'port' ? 'starboard' : 'port';
    const lower = L.rigging.filter((r) => r.mast === M.id && r.kind === 'shroud' && r.level === 'lower');
    const sinT = 0.5;
    const Tlat = (Math.abs(m.fz) * lever) / sinT;
    const nW = lower.filter((r) => r.side === wea).length || 1;
    for (const r of lower) {
      if (r.side === wea) add(r.id, (0.75 * Tlat) / nW);
      else set(r.id, Math.max(400, RIG.standing - (0.3 * Tlat) / nW));
    }
    const top = L.rigging.filter((r) => r.mast === M.id && r.kind === 'shroud' && r.level === 'topmast');
    const nT = top.filter((r) => r.side === wea).length || 1;
    for (const r of top) {
      if (r.side === wea) add(r.id, (0.25 * Tlat) / nT);
      else set(r.id, Math.max(300, RIG.standing * 0.6 - (0.1 * Tlat) / nT));
    }
    const back = L.rigging.filter((r) => r.mast === M.id && r.kind === 'backstay');
    const stays = L.rigging.filter((r) => r.mast === M.id && r.kind === 'stay');
    if (m.fx > 0) for (const r of back) add(r.id, (m.fx * lever * (r.side === wea ? 1.4 : 0.6)) / (0.45 * back.length));
    else for (const r of stays) add(r.id, (-m.fx * lever) / (0.6 * Math.max(1, stays.length)));
  }
  return out;
}
