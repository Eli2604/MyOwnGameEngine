/**
 * A hand design's mesh worked out on plain arrays (FEAT-378, WP-HANDS3): the same on the page's thread
 * (operator/handSculpt.js, where there are no workers: node, the tests) and in a worker (handShape.worker.js; ~130 ms
 * the first time a design was met, on the page's thread before). Imports nothing: the rig's chains, the nails' frames,
 * the hands' frames and the rules come in the job (handSculpt.js handJob).
 *
 *   shapeHandArrays(job)   → { P (the moved positions), plates (a bare hand's long nails: nailPlates) | null }
 *   handBuffers(r)         the buffers a reply transfers
 *
 * job: { P0, N0, U (aUV), n, chains [{ id, slot, P, Q, r, len, thick, last }], nails (NAILS), frames (HAND_FRAMES),
 *        rules (hands.json), h (normalized), fat (handFat(h): the design's, the body's fat read as a hand's, WP-HANDLOD), glove (true: a glove over the hands) }
 *
 * A glove (the soldier's gloved hands, a gloves shell; hands.json glove) is moved as the bare flesh is: along each digit by
 * its length, round its bones by its thickness (taken over the knuckle: a thick-fingered, big-knuckled design shows
 * through the leather), out along its normals by the hand's fat (a wider palm); its fingertips carried out past the
 * finger's flesh and its long nails where the glove's own room there is short (nothing pokes through); no nail plates.
 */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sm = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const _c = [0, 0, 0];

/** Each digit's nearest bone to p: best[j] { e (its distance to the flesh's surface there), k (the bone), t (how far along it) }; → the least e. */
function nearest(C, p, best) {
  let emin = Infinity;
  for (let j = 0; j < C.length; j++) {
    const c = C[j];
    let be = Infinity, bk = 0, bt = 0;
    for (let k = 0; k < 3; k++) {
      const a = c.P[k], b = c.P[k + 1], ab = sub(b, a), L2 = dot(ab, ab) || 1;
      const t = dot(sub(p, a), ab) / L2, tc = Math.max(0, Math.min(1, t));
      _c[0] = a[0] + ab[0] * tc;
      _c[1] = a[1] + ab[1] * tc;
      _c[2] = a[2] + ab[2] * tc;
      const e = Math.hypot(p[0] - _c[0], p[1] - _c[1], p[2] - _c[2]) - (c.r[k] + (c.r[k + 1] - c.r[k]) * tc);
      if (e < be) (be = e), (bk = k), (bt = t);
    }
    best[j].e = be;
    best[j].k = bk;
    best[j].t = bt;
    if (be < emin) emin = be;
  }
  return emin;
}

/**
 * A glove's fingertips: how far (m) each digit's tip is carried out along its last bone. The glove's own room past the
 * bone's end (its farthest vertex on that bone; past the bone's end the flesh is scaled by his thickness, not his length)
 * against what must fit there: the flesh past the bone's end (rules.glove.fleshPast × the last bone, × his thickness) and
 * his long nails with a clearance.
 */
function gloveTips(C, P0, n, rules, h) {
  const G = rules.glove, nl = h?.nails?.len > 0 ? h.nails.len + G.nailClear : 0;
  const best = C.map(() => ({ e: 0, k: 0, t: 0 }));
  const far = C.map(() => -Infinity);
  for (let i = 0; i < n; i++) {
    const p = [P0[i * 3], P0[i * 3 + 1], P0[i * 3 + 2]];
    const emin = nearest(C, p, best);
    if (emin > 0.006) continue;
    for (let j = 0; j < C.length; j++) if (best[j].e === emin && best[j].k === 2) far[j] = Math.max(far[j], best[j].t);
  }
  return C.map((c, j) => {
    const L = Math.hypot(...sub(c.P[3], c.P[2])) * c.thick;
    const room = Number.isFinite(far[j]) ? (far[j] - 1) * L : 0;
    return Math.max(0, G.fleshPast * L + nl - room);
  });
}

/** A design's mesh: the positions moved (and a bare hand's long nails' plates). */
export function shapeHandArrays(job) {
  const { P0, N0, U, n, chains: C, rules, h, fat: F, frames, glove } = job;
  const P = new Float32Array(P0);
  const moved = C.filter((c) => c.len !== 1 || c.thick !== 1);
  const inflate = F?.geo ? (F.fat - rules.fat.neutral) * rules.fat.inflate : 0;
  const G = rules.glove;
  const tips = glove ? gloveTips(C, P0, n, rules, h) : null;
  const tipOn = !!tips?.some((x) => x > 0);
  const SIG = 0.0015;
  const best = C.map(() => ({ e: 0, k: 0, t: 0 }));
  for (let i = 0; i < n; i++) {
    const p = [P0[i * 3], P0[i * 3 + 1], P0[i * 3 + 2]];
    let dx = 0, dy = 0, dz = 0;
    if (moved.length || tipOn) {
      const emin = nearest(C, p, best);
      // (blended between the digits by their distance: the webs stretch with them, not torn at an edge)
      let ws = 0;
      for (let j = 0; j < C.length; j++) {
        const c = C[j], B = best[j];
        const w = Math.exp(-(B.e - emin) / SIG);
        if (w < 1e-4) continue;
        ws += w;
        const tip = tips ? tips[j] : 0;
        if (c.len === 1 && c.thick === 1 && !(tip > 0 && B.k === 2)) continue;
        const k = B.k, t = B.t, tc = Math.max(0, Math.min(1, t));
        const a = c.P[k], b = c.P[k + 1], a1 = c.Q[k], b1 = c.Q[k + 1];
        const cx = a[0] + (b[0] - a[0]) * tc, cy = a[1] + (b[1] - a[1]) * tc, cz = a[2] + (b[2] - a[2]) * tc;
        let qx = a1[0] + (b1[0] - a1[0]) * tc, qy = a1[1] + (b1[1] - a1[1]) * tc, qz = a1[2] + (b1[2] - a1[2]) * tc;
        // (thicker round the bone; on the first bone fading in over its first third: the knuckle kept. A glove's over the knuckle)
        const s = k === 0 ? 1 + (c.thick - 1) * (glove ? sm(G.knuckle[0], G.knuckle[1], t) : sm(0, 0.35, t)) : c.thick;
        if (tip > 0 && k === 2) {
          // (a glove's fingertip out along its last bone: room for the flesh and the nails)
          const L = Math.hypot(b1[0] - a1[0], b1[1] - a1[1], b1[2] - a1[2]) || 1, f = (tip * sm(G.stretchFrom, 1, t)) / L;
          qx += (b1[0] - a1[0]) * f;
          qy += (b1[1] - a1[1]) * f;
          qz += (b1[2] - a1[2]) * f;
        }
        dx += w * (qx + (p[0] - cx) * s - p[0]);
        dy += w * (qy + (p[1] - cy) * s - p[1]);
        dz += w * (qz + (p[2] - cz) * s - p[2]);
      }
      // (the palm and the back of the hand away from every finger: kept)
      const far = 1 - sm(0.006, 0.016, emin);
      const k = ws > 0 ? far / ws : 0;
      dx *= k;
      dy *= k;
      dz *= k;
    }
    if (inflate) {
      // (the fat along the skin's normal, faded out at the wrist)
      const H = frames[Math.hypot(...sub(p, frames[0].W)) < Math.hypot(...sub(p, frames[1].W)) ? 0 : 1];
      const al = sub(H.Km, H.W), u = dot(sub(p, H.W), al) / (H.L * H.L);
      const f = inflate * sm(rules.fat.wrist[0], rules.fat.wrist[1], u);
      dx += N0[i * 3] * f;
      dy += N0[i * 3 + 1] * f;
      dz += N0[i * 3 + 2] * f;
    }
    P[i * 3] += dx;
    P[i * 3 + 1] += dy;
    P[i * 3 + 2] += dz;
  }
  const plates = !glove && U && h?.nails?.len > 0 ? nailPlates(job, P) : null;
  return { P, plates };
}

/** The buffers a reply transfers (its own: not the job's). */
export function handBuffers(r) {
  const out = [r.P.buffer];
  if (r.plates) for (const a of Object.values(r.plates.attr)) out.push(a.buffer);
  if (r.plates) out.push(r.plates.index.buffer, r.plates.src.buffer);
  return out;
}

/** The half width of a nail's free edge at s (0 the nail's end .. 1 its tip) for its shape. */
function nailWidth(shape, s) {
  if (shape === 'square') return s < 0.8 ? 1 : Math.sqrt(Math.max(0, 1 - ((s - 0.8) / 0.2) ** 2)) * 0.7 + 0.3 * (1 - (s - 0.8) / 0.2);
  if (shape === 'pointed') return Math.pow(Math.max(0, 1 - s), 0.85);
  return Math.sqrt(Math.max(0, 1 - s * s));
}
/**
 * The nails' free edges (hands.len > 0): a plate on each, from under the nail's end out past the fingertip (its shape's
 * outline, curved across as the nail is, drooping), laid on the shaped mesh's nail (P). → { count, src (the vertex each
 * copies its other attributes from), attr { position, normal, aUV, aAO }, index, own (each vertex's last joint) }.
 */
function nailPlates(job, P) {
  const { h, U, n, chains: C, nails: NAILS, rules } = job;
  const NR = rules.nails;
  const len = h.nails.len, shape = h.nails.shape ?? NR.shape, PL = NR.plate;
  const pos = [], nrm = [], uv = [], ao = [], src = [], own = [], idx = [];
  for (const N of NAILS) {
    // (its vertices: where it is marked)
    const vs = [];
    for (let i = 0; i < n; i++) if (U[i * 2 + 1] === N.slot + 1 && U[i * 2] > 0.2) vs.push(i);
    if (vs.length < 6) continue;
    let o = [0, 0, 0];
    for (const i of vs) o = add(o, [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
    o = mul(o, 1 / vs.length);
    const L = vs.map((i) => {
      const q = sub([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], o);
      return [dot(q, N.X), dot(q, N.Y), dot(q, N.Z)];
    });
    const a1 = Math.max(...L.map((q) => q[0]));
    const hw = Math.max(...L.map((q) => Math.abs(q[1]))) * 0.95;
    const tipSet = L.filter((q) => q[0] > a1 - 0.0018);
    const mid = tipSet.filter((q) => Math.abs(q[1]) < hw * 0.35), side = tipSet.filter((q) => Math.abs(q[1]) > hw * 0.65);
    const z0 = Math.max(...(mid.length ? mid : tipSet).map((q) => q[2]));
    const ze = side.length ? side.reduce((a, q) => a + q[2], 0) / side.length : z0 - PL.curve;
    const cv = Math.max(0, Math.min(PL.curve * 2, z0 - ze)) / Math.max(1e-6, hw * hw * 0.72);
    const s0 = vs.reduce((b, i, k) => (Math.abs(L[k][1]) + Math.abs(L[k][0] - a1 * 0.5) < Math.abs(L[b.k][1]) + Math.abs(L[b.k][0] - a1 * 0.5) ? { i, k } : b), { i: vs[0], k: 0 }).i;
    const last = C.find((c) => c.slot === N.slot)?.last ?? null;
    const Nr = PL.rows, Nc = PL.cols, x0 = a1 - PL.rootIn, x1 = a1 + len;
    const base = pos.length / 3;
    const at = (x, y, z) => add(add(add(o, mul(N.X, x)), mul(N.Y, y)), mul(N.Z, z));
    // (top then bottom: (Nr + 1) × (Nc + 1) each)
    for (const top of [1, 0])
      for (let r = 0; r <= Nr; r++) {
        const x = x0 + ((x1 - x0) * r) / Nr, b = Math.max(0, x - a1), s = len > 0 ? b / len : 0;
        const w = hw * (x <= a1 ? 1 : Math.max(0.02, nailWidth(shape, s)));
        for (let c = 0; c <= Nc; c++) {
          const y = w * ((2 * c) / Nc - 1);
          const zt = z0 + PL.lift - cv * y * y - PL.droop * (b / 0.01) * (b / 0.01);
          const z = top ? zt : zt - PL.thick;
          pos.push(...at(x, y, z));
          // (its normal: out of the nail, tilted by the curve across it and the droop; the underside's the other way)
          const ny = 2 * cv * y, nx = (2 * PL.droop * b) / 1e-4;
          const nn = add(add(N.Z, mul(N.Y, ny)), mul(N.X, nx)), l = Math.hypot(...nn) || 1;
          nrm.push(...mul(nn, (top ? 1 : -1) / l));
          uv.push(x > a1 + 0.0006 ? 0.45 : 0.3, N.slot + 1);
          ao.push(top ? 1 : 0.6);
          src.push(s0);
          own.push(last);
        }
      }
    const V = (top, r, c) => base + (top ? 0 : (Nr + 1) * (Nc + 1)) + r * (Nc + 1) + c;
    const quad = (a, b, c, d, out) => {
      // (wound to face out: against the quad's intended way)
      const pa = pos.slice(a * 3, a * 3 + 3), pb = pos.slice(b * 3, b * 3 + 3), pc = pos.slice(c * 3, c * 3 + 3);
      const f = [(pb[1] - pa[1]) * (pc[2] - pa[2]) - (pb[2] - pa[2]) * (pc[1] - pa[1]), (pb[2] - pa[2]) * (pc[0] - pa[0]) - (pb[0] - pa[0]) * (pc[2] - pa[2]), (pb[0] - pa[0]) * (pc[1] - pa[1]) - (pb[1] - pa[1]) * (pc[0] - pa[0])];
      if (dot(f, out) >= 0) idx.push(a, b, c, a, c, d);
      else idx.push(a, c, b, a, d, c);
    };
    for (let r = 0; r < Nr; r++)
      for (let c = 0; c < Nc; c++) {
        quad(V(1, r, c), V(1, r + 1, c), V(1, r + 1, c + 1), V(1, r, c + 1), N.Z);
        quad(V(0, r, c), V(0, r + 1, c), V(0, r + 1, c + 1), V(0, r, c + 1), mul(N.Z, -1));
      }
    // (its sides and its tip: the top's edge to the bottom's)
    for (let r = 0; r < Nr; r++) {
      quad(V(1, r, 0), V(1, r + 1, 0), V(0, r + 1, 0), V(0, r, 0), mul(N.Y, -1));
      quad(V(1, r, Nc), V(1, r + 1, Nc), V(0, r + 1, Nc), V(0, r, Nc), N.Y);
    }
    for (let c = 0; c < Nc; c++) quad(V(1, Nr, c), V(1, Nr, c + 1), V(0, Nr, c + 1), V(0, Nr, c), N.X);
  }
  if (!pos.length) return null;
  return {
    count: pos.length / 3,
    src: Uint32Array.from(src),
    own,
    index: Uint32Array.from(idx),
    attr: { position: Float32Array.from(pos), normal: Float32Array.from(nrm), aUV: Float32Array.from(uv), aAO: Float32Array.from(ao) },
  };
}
