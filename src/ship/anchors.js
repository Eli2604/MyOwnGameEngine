/**
 * The frigate's ground tackle (src/ship/frigateLayout.js anchors, capstan): two bower anchors of
 * 2.4 t at the catheads, their hemp cables (17 cm, 219 m) in through the hawse holes, round the
 * riding bitts and the capstan's drum.
 *
 *  - letGo(anchor): the stopper cast off, the anchor drops from the cathead: through the air,
 *    into the sea, down through it under its weight (less the water's buoyancy: 87 %) against the
 *    drag on it (terminal ~4.5 m/s), the cable running out after it through the hawse (the
 *    capstan turning backwards, its pawls off: the cable's own speed sets it spinning). It strikes
 *    the bottom (a puff of sediment), its flukes take hold.
 *  - Held: the cable from the hawse to the anchor hangs as a catenary (its weight in the water w
 *    per metre): a horizontal pull H from the anchor, the part near the anchor lying on the
 *    bottom (s, the suspended length: s² = h² + 2·h·H/w; the distance out x = S − s + (H/w)·asinh(w·s/H),
 *    h the hawse's height over the bottom, S the cable out). The ship drifting back lifts more of
 *    it: H rises steeply as the scope runs out, then the cable stretches (taut: its elasticity).
 *    The pull at the hawse turns her bow to it: she swings to her anchor. An anchor holds as many
 *    times its weight as it has dug in (2× on the bottom, ~8× bedded in mud); pulled harder, it
 *    drags, and digs itself in as it drags.
 *  - weigh(anchor, rate): the capstan turned by its bars (rate rad/s: the men walking round),
 *    hauling the cable in its drum's girth a turn; its pawls click on the rim. The torque it needs
 *    is the cable's pull at the drum. The ship hauls herself up to her anchor; once the cable is up
 *    and down the anchor breaks out of the bottom and comes up to the hawse (aweigh), then is
 *    catted (stowed).
 */

export const ANCHOR = {
  wSub: 60, // N/m: the wet hemp cable's weight in the water
  EA: 2.5e7, // N: its stiffness
  holdOnBottom: 2,
  holdDug: 8,
  digIn: 3, // m of dragging to bed it in
  drag: 1.25, // Cd·A (m²) of the anchor falling through water
  payRate: 1.2, // m/s: veering cable at the bitts (letting it run to the scope asked)
  pawlTeeth: 8, // clicks a turn
  breakOut: 1.6, // the anchor's weight times this lifts it out of the bottom
  damp: 8e5, // N·s/m: the taut cable's damping
};
const GRAV = 9.81;
const RHO = 1025;

/** An anchor's state, stowed. */
export function makeAnchor(A) {
  return {
    id: A.id, def: A, state: 'stowed', p: null, v: [0, 0, 0], out: 0, scope: 0, payRate: 0, dug: 0, hold: 0,
    H: 0, Vt: 0, s: 0, tension: 0, onBottom: 0, hauling: 0, depth: 0, events: [],
  };
}

/**
 * The cable's catenary: horizontal distance X from the hawse to the anchor, the hawse's height h
 * over it, S cable out, w its weight a metre in water → { H (N, horizontal pull), s (m hanging),
 * T (N at the hawse), taut, lying (m on the bottom) }.
 */
export function catenary(X, h, S, w = ANCHOR.wSub, EA = ANCHOR.EA) {
  h = Math.max(0.05, h);
  const straight = Math.hypot(X, h);
  if (S <= h) {
    // (shorter than the depth: up and down, the anchor hanging or being lifted)
    const st = Math.max(0, straight - S);
    const T = w * S + (EA / Math.max(1, S)) * st;
    return { H: X > 0 ? (T * X) / straight : 0, s: S, T, V: w * S + (EA / Math.max(1, S)) * st * (h / straight), taut: true, lying: 0 };
  }
  const xAt = (H) => {
    const a = H / w;
    const s = Math.min(S, Math.sqrt(h * h + 2 * h * a));
    return S - s + a * Math.asinh(s / a);
  };
  const Hmax = (w * (S * S - h * h)) / (2 * h);
  const xMax = xAt(Hmax);
  if (X >= xMax) {
    // every metre of it off the bottom: then it stretches
    const T0 = Math.hypot(Hmax, w * S);
    const ext = X - xMax;
    const k = EA / S;
    const H = Hmax + k * ext * (X / Math.max(straight, 1e-3));
    return { H, s: S, T: Math.hypot(H, w * S), V: w * S, taut: true, lying: 0, T0 };
  }
  if (X <= S - h) {
    // slack: most of it lies on the bottom, the rest hangs from the hawse nearly straight down
    const H = w * 0.02;
    return { H, s: h, T: Math.hypot(H, w * h), V: w * h, taut: false, lying: S - h };
  }
  let lo = 1e-3, hi = Hmax;
  for (let k = 0; k < 50; k++) {
    const m = Math.sqrt(lo * hi);
    if (xAt(m) < X) lo = m;
    else hi = m;
  }
  const H = Math.sqrt(lo * hi);
  const s = Math.min(S, Math.sqrt(h * h + 2 * h * (H / w)));
  return { H, s, T: Math.hypot(H, w * s), V: w * s, taut: false, lying: S - s };
}

/** The catenary's points from the hawse (world) down to the anchor (world), n of them (for drawing). */
export function cablePoints(hawse, anchor, H, S, w = ANCHOR.wSub, n = 24, bottomY = null) {
  const dx = anchor[0] - hawse[0], dz = anchor[2] - hawse[2];
  const X = Math.hypot(dx, dz);
  const ux = X > 1e-6 ? dx / X : 0, uz = X > 1e-6 ? dz / X : 0;
  const h = hawse[1] - anchor[1];
  const a = Math.max(1e-3, H / w);
  const s = Math.min(S, Math.sqrt(Math.max(0, h * h + 2 * h * a)));
  const xs = a * Math.asinh(s / a); // the hanging part's run
  const lying = Math.max(0, X - xs);
  const pts = [];
  for (let k = 0; k < n; k++) {
    const t = k / (n - 1);
    // the hanging part from the hawse down to the touchdown, then along the bottom to the anchor
    const share = X > 0 ? xs / X : 1;
    let x, y;
    if (t <= share || lying <= 0.01) {
      const xx = (t / Math.max(share, 1e-6)) * xs; // from the touchdown back up: xx from the hawse
      const xFromTd = xs - Math.min(xs, xx);
      x = Math.min(xs, xx);
      y = anchor[1] + a * (Math.cosh(xFromTd / a) - 1);
    } else {
      x = xs + ((t - share) / (1 - share)) * lying;
      y = anchor[1];
    }
    if (bottomY != null) y = Math.max(y, bottomY);
    pts.push([hawse[0] + ux * x, Math.min(hawse[1], y), hawse[2] + uz * x]);
  }
  pts[0] = hawse.slice();
  pts[n - 1] = anchor.slice();
  return pts;
}

/**
 * One step of an anchor (world frame): hawse, its world position now; hawseV its velocity;
 * cathead: where it hangs stowed (world); floor(x, z): the sea bed's height; level: the sea's.
 * Returns the force on the ship at the hawse (world) and moves the capstan (cap).
 */
export function stepAnchor(a, dt, { hawse, hawseV, cathead, floor, level, cap }) {
  const F = [0, 0, 0];
  a.events.length = 0;
  const W = a.def.anchor.weight;
  const wSub = W * GRAV * (1 - RHO / 7850);
  if (a.state === 'stowed') {
    a.p = cathead.slice();
    a.out = 0;
    a.tension = 0;
    return F;
  }
  const bottom = floor(a.p[0], a.p[2]);
  a.depth = level - bottom;
  if (a.state === 'falling' || a.state === 'hanging') {
    // through the air, then the water: its weight, the water's buoyancy and drag; the cable after it
    const wet = a.p[1] < level;
    const g = wet ? wSub / W : GRAV;
    a.v[1] -= g * dt;
    if (wet) {
      const sp = Math.hypot(a.v[0], a.v[1], a.v[2]);
      const k = (0.5 * RHO * ANCHOR.drag * sp) / W;
      for (let q = 0; q < 3; q++) a.v[q] /= 1 + k * dt;
    }
    if (a.state === 'hanging') {
      // aweigh: hanging at the cable's end under the hawse, hauled up
      const d = [a.p[0] - hawse[0], a.p[1] - hawse[1], a.p[2] - hawse[2]];
      a.p = [hawse[0] + d[0] * 0.2, hawse[1] - a.out, hawse[2] + d[2] * 0.2];
      a.v = hawseV.slice();
      a.tension = W * GRAV;
      F[1] = -a.tension;
      if (a.out <= 0.6) {
        a.state = 'stowed';
        a.events.push({ kind: 'catted' });
      }
      return F;
    }
    for (let q = 0; q < 3; q++) a.p[q] += a.v[q] * dt;
    // the cable runs out after it (as fast as the anchor pulls it: it never holds it back)
    const d = Math.hypot(a.p[0] - hawse[0], a.p[1] - hawse[1], a.p[2] - hawse[2]);
    const was = a.out;
    a.out = Math.max(a.out, d + 0.3);
    a.payRate = (a.out - was) / dt;
    if (a.p[1] <= bottom + 0.15) {
      a.p[1] = bottom + 0.15;
      const vImp = Math.hypot(a.v[0], a.v[1], a.v[2]);
      a.state = 'bottom';
      a.v = [0, 0, 0];
      a.dug = 0.25;
      a.events.push({ kind: 'bottom', p: a.p.slice(), v: vImp });
    }
  }
  if (a.state === 'bottom') {
    // veering to the scope asked (the cable let run at the bitts, then stoppered)
    const wantOut = Math.max(a.scope, 0);
    if (a.hauling <= 0 && a.out < wantOut) {
      const d = Math.min(ANCHOR.payRate * dt, wantOut - a.out);
      a.out += d;
      a.payRate = d / dt;
    } else if (a.hauling <= 0) a.payRate = 0;
    const X = Math.hypot(hawse[0] - a.p[0], hawse[2] - a.p[2]);
    const h = hawse[1] - a.p[1];
    const c = catenary(X, h, a.out);
    a.H = c.H;
    a.Vt = c.V;
    a.s = c.s;
    a.tension = c.T;
    a.onBottom = c.lying;
    const ux = X > 1e-6 ? (a.p[0] - hawse[0]) / X : 0, uz = X > 1e-6 ? (a.p[2] - hawse[2]) / X : 0;
    // (a cable coming taut is no spring that throws her about: its hemp and the water it moves through damp it)
    // (the rate the cable stretches: the hawse going away from the anchor, the cable hauled in at the capstan)
    const vAway = -(hawseV[0] * ux + hawseV[2] * uz) + (a.haulSpeed ?? 0) - (a.payRate ?? 0);
    const Hd = Math.max(0, c.H + ANCHOR.damp * Math.min(1, c.H / 1e5) * vAway);
    a.H = Hd;
    F[0] = Hd * ux;
    F[2] = Hd * uz;
    F[1] = -c.V;
    // the anchor holds what it is dug in for; pulled harder, it drags (towards the ship), bedding itself in
    a.hold = W * GRAV * (ANCHOR.holdOnBottom + (ANCHOR.holdDug - ANCHOR.holdOnBottom) * a.dug);
    if (c.H > a.hold && X > 0.5) {
      const vd = Math.min(0.6, 0.4 * (c.H / a.hold - 1));
      a.p[0] -= ux * vd * dt;
      a.p[2] -= uz * vd * dt;
      a.dug = Math.min(1, a.dug + (vd * dt) / ANCHOR.digIn);
      a.dragging = vd;
    } else a.dragging = 0;
    // up and down (hove short) and hauled on: it breaks out of the bottom
    if (a.hauling > 0 && a.out <= h + 1.0 && c.V > wSub * (1 + ANCHOR.breakOut * a.dug) - 1) {
      a.state = 'hanging';
      a.events.push({ kind: 'breakOut', p: a.p.slice() });
    } else if (a.hauling > 0 && a.out <= h + 1.0) {
      // (the pull to break it out: as the men heave, the cable's tension climbs)
      a.tension = Math.max(a.tension, wSub * (1 + ANCHOR.breakOut * a.dug));
    }
    a.p[1] = floor(a.p[0], a.p[2]) + 0.15;
  }
  return F;
}

/** The capstan: its angle (rad, + hauling in), rate, the torque the cable asks of it, its pawls. */
export function makeCapstan(C) {
  return { def: C, angle: 0, rate: 0, torque: 0, pawls: true, clicks: 0, bars: true, events: [] };
}

/**
 * The cable moved at the capstan this step (m, + in): its angle turned by as much (the drum's
 * girth a turn: haulPerTurn), the pawls clicking past their teeth while it heaves in.
 */
export function turnCapstan(cap, dIn, dt, tension) {
  cap.events.length = 0;
  const per = cap.def.haulPerTurn;
  const da = (dIn / per) * 2 * Math.PI;
  const tooth = (2 * Math.PI) / ANCHOR.pawlTeeth;
  const before = Math.floor(cap.angle / tooth);
  cap.angle += da;
  cap.rate = dt > 0 ? da / dt : 0;
  const after = Math.floor(cap.angle / tooth);
  if (cap.pawls && after > before) {
    cap.clicks += after - before;
    cap.events.push({ kind: 'pawl', n: after - before });
  }
  cap.torque = tension * (cap.def.drum.radius + 0.085);
  return cap;
}
