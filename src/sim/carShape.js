/**
 * The shape of a car's body (no three.js): the lines a shaped body is drawn along
 * (render/carShape.js) over the plain car's voxels (library/models/car.json: boxes), and what follows them,
 * the panes its winter sheets lie on (sim/carWinter.js winterPanels) and its windscreen
 * (sim/crashGlass.js windscreenOf).
 *
 * The family is picked from its size (the car model's length, width and height, sim/carPhysics.js
 * carSpec): a car ('sedan': bonnet, a raked windscreen, the glasshouse, the boot), a jeep ('suv':
 * a tall two-box, its tailgate upright), a tall long one ('van': a sloping nose, the cab's windows,
 * a box behind), a long heavy one ('truck': a cab, its cargo box behind). Its frame is the car's:
 * x forward, y up from the road, z across (the driver on −z).
 *
 *   const S = carShapeOf(c)   // { family, L, W, H, belt, axles, wr, ww, top, foot, hw, glass, ws, rear, side, roof, bonnet, boot }
 *   S.top: [[x, y]…] the body's top line (the bonnet, the belt, the boot, the roof for a van);
 *   S.glass: the glasshouse's stations [{ x, y0, y1, hw0, hw1 }] (null where the body is a box to the roof)
 *   S.ws, S.rear: { foot: [x, y], top: [x, y], hf, ht } (a raked pane: its foot and top lines, their half widths)
 *   S.side: { x0f, x1f, x0t, x1t, y0, y1, zf, zt } (the side windows: foot and top lines, the left's |z| at each)
 *   S.roof, S.bonnet, S.boot: { x0, x1, line: [[x, y, hw]…] } (the snow's surfaces along x)
 */

/** Which family a car of this size is drawn as. */
export function familyOf(spec = {}) {
  const L = spec.L ?? 4.2, H = spec.H ?? 1.45;
  if (spec.dyn === 'multibody') return 'suv';
  if (L >= 6) return 'truck';
  if (H >= 1.9 && L >= 4.6) return 'van';
  if (H >= 1.7 || spec.heavy) return 'suv';
  return 'sedan';
}

/**
 * A van's or a truck's front seats in its cab (FEAT-242: the office raid's van drove with nobody to be seen in it):
 * a car's front seats are 0.2 L less seatBack along it, right for a sedan and a jeep (their windscreen's foot is at
 * 0.2 L + 0.34) but, in a van, behind its side windows in the box, where no one sees the driver. In a van and a truck
 * they are as far behind the windscreen's foot as a sedan's are behind its (0.34 + seatBack), and their cushions as
 * far under its belt as a sedan's are under its (0.95 − 0.48: a van's cab floor is high). { x, y } in the car's
 * frame, or null (a sedan, a jeep: library/models/car.json's seats as they are).
 */
export const CAB_SEAT = { behindWindscreen: 0.34, underBelt: 0.47 };
export function cabSeat(spec = {}, seatBack) {
  const f = familyOf(spec);
  if (f !== 'van' && f !== 'truck') return null;
  const S = shapeFor(f, spec.L ?? 4.2, spec.W ?? 1.8, spec.H ?? 1.45);
  return { x: S.ws.foot[0] - CAB_SEAT.behindWindscreen - seatBack, y: S.belt - CAB_SEAT.underBelt };
}

export const lerpKeys = (keys, x) => {
  if (x <= keys[0][0]) return keys[0][1];
  for (let k = 1; k < keys.length; k++)
    if (x <= keys[k][0]) {
      const [x0, a] = keys[k - 1], [x1, b] = keys[k];
      return a + ((b - a) * (x - x0)) / Math.max(1e-9, x1 - x0);
    }
  return keys[keys.length - 1][1];
};

const cache = new WeakMap();

/** The shape of car c (from its spec: L, W, H, heavy). Cached per spec. */
export function carShapeOf(c) {
  const spec = c?.spec ?? {};
  if (cache.has(spec)) return cache.get(spec);
  const S = shapeFor(familyOf(spec), spec.L ?? 4.2, spec.W ?? 1.8, spec.H ?? 1.45);
  cache.set(spec, S);
  return S;
}

/** The shape of a family at a size (m). */
export function shapeFor(family, L, W, H) {
  const wr = 0.33, ww = 0.22;
  const axles = [0.32 * L, -0.32 * L]; // (library/models/car.json: the wheels at ±0.32 L)
  const hwBody = W / 2;
  const S = { family, L, W, H, wr, ww, axles, arch: wr + 0.09 };
  if (family === 'sedan') {
    const belt = Math.min(0.95, H - 0.42);
    const roof = H, gTop = H - 0.05;
    const xWF = 0.2 * L + 0.34, xWT = 0.2 * L - 0.24, xRT = -0.3 * L + 0.22, xRF = -0.3 * L - 0.3;
    const nose = belt - 0.24;
    S.belt = belt;
    S.top = [[-L / 2, belt - 0.33], [-L / 2 + 0.06, belt - 0.12], [-L / 2 + 0.25, belt - 0.03], [xRF, belt], [xWF, belt], [L / 2 - 0.35, nose + 0.08], [L / 2 - 0.07, nose], [L / 2, nose - 0.1]];
    S.foot = [[-L / 2, 0.42], [-L / 2 + 0.07, 0.3], [-L / 2 + 0.27, 0.27], [L / 2 - 0.27, 0.27], [L / 2 - 0.07, 0.32], [L / 2, 0.44]];
    S.hw = [[-L / 2, hwBody - 0.14], [-L / 2 + 0.1, hwBody - 0.04], [-L / 2 + 0.42, hwBody], [L / 2 - 0.42, hwBody], [L / 2 - 0.1, hwBody - 0.05], [L / 2, hwBody - 0.14]];
    const hwB = hwBody - 0.05, hwT = hwBody - 0.2;
    S.glass = [
      { x: xRF, y0: belt - 0.01, y1: belt + 0.02, hw0: hwB, hw1: hwB - 0.01 },
      { x: xRT, y0: belt - 0.01, y1: gTop, hw0: hwB, hw1: hwT },
      { x: xWT, y0: belt - 0.01, y1: gTop, hw0: hwB, hw1: hwT },
      { x: xWF, y0: belt - 0.01, y1: belt + 0.02, hw0: hwB, hw1: hwB - 0.01 },
    ];
    S.roofLine = { x0: xRT - 0.06, x1: xWT + 0.06, y0: gTop - 0.02, y1: roof, hw0: hwT + 0.02, hw1: hwT - 0.03 };
    S.ws = { foot: [xWF, belt + 0.02], top: [xWT, gTop - 0.01], hf: hwB - 0.04, ht: hwT - 0.02 };
    S.rear = { foot: [xRF, belt + 0.02], top: [xRT, gTop - 0.01], hf: hwB - 0.04, ht: hwT - 0.02 };
    S.side = side(xRF, xWF, xRT, xWT, belt, gTop, hwB, hwT, 0.42);
    S.roof = { x0: xRT, x1: xWT, line: [[xRT, roof, hwT - 0.04], [xWT, roof, hwT - 0.04]] };
    S.bonnet = { x0: xWF, x1: L / 2 - 0.08, line: sampleTop(S, xWF, L / 2 - 0.08) };
    S.boot = { x0: -L / 2 + 0.1, x1: xRF, line: sampleTop(S, -L / 2 + 0.1, xRF) };
  } else if (family === 'suv') {
    const belt = Math.min(1.12, H * 0.56 + 0.12);
    const roof = H, gTop = H - 0.06;
    const xWF = 0.2 * L + 0.32, xWT = 0.2 * L - 0.12, xRT = -L / 2 + 0.24, xRF = -L / 2 + 0.1;
    const nose = belt - 0.12;
    S.belt = belt;
    S.top = [[-L / 2, belt - 0.05], [-L / 2 + 0.05, belt], [xWF, belt], [L / 2 - 0.3, nose + 0.05], [L / 2 - 0.05, nose], [L / 2, nose - 0.12]];
    S.foot = [[-L / 2, 0.48], [-L / 2 + 0.07, 0.36], [L / 2 - 0.07, 0.36], [L / 2, 0.5]];
    S.hw = [[-L / 2, hwBody - 0.08], [-L / 2 + 0.12, hwBody], [L / 2 - 0.3, hwBody], [L / 2, hwBody - 0.1]];
    const hwB = hwBody - 0.05, hwT = hwBody - 0.15;
    S.glass = [
      { x: xRF, y0: belt - 0.01, y1: gTop - 0.02, hw0: hwB, hw1: hwT },
      { x: xRT, y0: belt - 0.01, y1: gTop, hw0: hwB, hw1: hwT },
      { x: xWT, y0: belt - 0.01, y1: gTop, hw0: hwB, hw1: hwT },
      { x: xWF, y0: belt - 0.01, y1: belt + 0.02, hw0: hwB, hw1: hwB - 0.01 },
    ];
    S.roofLine = { x0: xRF - 0.03, x1: xWT + 0.05, y0: gTop - 0.02, y1: roof, hw0: hwT + 0.02, hw1: hwT - 0.02 };
    S.ws = { foot: [xWF, belt + 0.02], top: [xWT, gTop - 0.01], hf: hwB - 0.04, ht: hwT - 0.02 };
    S.rear = { foot: [xRF, belt + 0.06], top: [xRF, gTop - 0.06], hf: hwT - 0.1, ht: hwT - 0.1 }; // (upright: the glasshouse's end)
    S.side = side(xRT + 0.02, xWF, xRT + 0.06, xWT, belt, gTop, hwB, hwT, 0.3);
    S.roof = { x0: xRF + 0.02, x1: xWT, line: [[xRF + 0.02, roof, hwT - 0.04], [xWT, roof, hwT - 0.04]] };
    S.bonnet = { x0: xWF, x1: L / 2 - 0.06, line: sampleTop(S, xWF, L / 2 - 0.06) };
    S.boot = { x0: -L / 2 + 0.01, x1: -L / 2 + 0.06, line: [[-L / 2 + 0.01, belt, hwBody - 0.1], [-L / 2 + 0.06, belt, hwBody - 0.1]] };
  } else {
    // a van (a truck: its cab the van's nose, a box behind it, a step up to its roof)
    const truck = family === 'truck';
    const belt = Math.min(1.2, H * 0.5 + 0.1);
    const cabH = truck ? Math.min(H, Math.max(2.2, H * 0.85)) : H;
    const cabL = truck ? 2.3 : 0;
    const xWF = L / 2 - 0.5, xWT = L / 2 - 1.0;
    const nose = belt - 0.1;
    S.belt = belt;
    S.cab = truck ? { x0: L / 2 - cabL, H: cabH } : null;
    const roofTo = truck ? L / 2 - cabL - 0.05 : -L / 2;
    S.top = [
      ...(truck ? [[-L / 2, H - 0.05], [-L / 2 + 0.05, H], [roofTo, H], [roofTo + 0.06, cabH]] : [[-L / 2, H - 0.12], [-L / 2 + 0.08, H]]),
      [xWT - 0.15, cabH], [xWT, cabH - 0.04], [xWF, belt + 0.1], [L / 2 - 0.12, nose], [L / 2, nose - 0.15],
    ];
    S.foot = [[-L / 2, 0.45], [-L / 2 + 0.1, 0.36], [L / 2 - 0.1, 0.36], [L / 2, 0.45]];
    S.hw = [[-L / 2, hwBody - 0.04], [-L / 2 + 0.1, hwBody], [L / 2 - 0.25, hwBody], [L / 2, hwBody - 0.1]];
    S.glass = null; // (the body is a box to the roof: its glass lies just proud of it)
    const hwG = hwBody + 0.008;
    S.ws = { foot: [xWF + 0.02, belt + 0.14], top: [xWT + 0.02, cabH - 0.1], hf: hwBody - 0.12, ht: hwBody - 0.14 };
    S.rear = truck
      ? { foot: [L / 2 - cabL - 0.005, cabH - 0.75], top: [L / 2 - cabL - 0.005, cabH - 0.3], hf: hwBody - 0.45, ht: hwBody - 0.45, flat: true }
      : { foot: [-L / 2 - 0.005, belt + 0.15], top: [-L / 2 - 0.005, H - 0.35], hf: hwBody - 0.2, ht: hwBody - 0.2 };
    S.side = { x0f: xWT - 0.95, x1f: xWF - 0.12, x0t: xWT - 0.95, x1t: xWT - 0.05, y0: belt + 0.12, y1: cabH - 0.18, zf: hwG, zt: hwG };
    S.roof = truck ? { x0: -L / 2 + 0.05, x1: roofTo, line: [[-L / 2 + 0.05, H, hwBody - 0.06], [roofTo, H, hwBody - 0.06]] } : { x0: -L / 2 + 0.1, x1: xWT - 0.2, line: [[-L / 2 + 0.1, H, hwBody - 0.06], [xWT - 0.2, H, hwBody - 0.06]] };
    S.bonnet = { x0: xWF + 0.02, x1: L / 2 - 0.05, line: sampleTop(S, xWF + 0.02, L / 2 - 0.05) };
    S.boot = truck ? { x0: xWT - 0.6, x1: xWT - 0.2, line: [[xWT - 0.6, cabH, hwBody - 0.06], [xWT - 0.2, cabH, hwBody - 0.06]] } : { x0: -L / 2 + 0.01, x1: -L / 2 + 0.06, line: [[-L / 2 + 0.01, H, hwBody - 0.1], [-L / 2 + 0.06, H, hwBody - 0.1]] };
  }
  return S;
}

/** The side windows: from the rear foot xa to the front foot xb along the belt, the top line between xc and xd; tumblehome inward. */
function side(xa, xb, xc, xd, belt, gTop, hwB, hwT, inset) {
  return { x0f: xa + inset * 0.4, x1f: xb - inset, x0t: xc + 0.04, x1t: xd - 0.04, y0: belt + 0.02, y1: gTop - 0.03, zf: hwB + 0.005, zt: hwT + 0.005 };
}

/** The body's top line from x0 to x1 sampled ([x, y, hw]). */
function sampleTop(S, x0, x1, n = 6) {
  const out = [];
  for (let k = 0; k <= n; k++) {
    const x = x0 + ((x1 - x0) * k) / n;
    out.push([x, lerpKeys(S.top, x), lerpKeys(S.hw, x) - 0.06]);
  }
  return out;
}

/** A unit vector. */
const unit = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};

/**
 * The winter panels of a shaped car (sim/carWinter.js): each pane { o, eu, ev, n, quad } where quad
 * is its four corners (u, v) = (0,0) (1,0) (1,1) (0,1) on the glass (a trapezoid: its top narrower)
 * and o, eu, ev the parallelogram of its foot and side (what the sim's grid is laid over); each
 * surface { o, eu, ev, n, line } (line: the body's height and half width along it).
 */
export function shapePanels(S) {
  const P = {};
  // a raked pane: foot line at G.foot (its half width hf), top line at G.top (ht); left (−z) is u = 0 for the windscreen
  const raked = (G, fwd) => {
    const s = fwd ? 1 : -1; // (the rear: u from +z to −z)
    const q = [
      [G.foot[0], G.foot[1], -s * G.hf],
      [G.foot[0], G.foot[1], s * G.hf],
      [G.top[0], G.top[1], s * G.ht],
      [G.top[0], G.top[1], -s * G.ht],
    ];
    const ev = [G.top[0] - G.foot[0], G.top[1] - G.foot[1], 0];
    const n = unit(fwd ? [ev[1], -ev[0], 0] : [-ev[1], ev[0], 0]);
    return { o: q[0], eu: [0, 0, 2 * s * G.hf], ev, n, quad: q };
  };
  P.ws = { ...raked(S.ws, true), up: 0.6 };
  P.rear = { ...raked(S.rear, false), up: 0.6 };
  const D = S.side;
  for (const [id, s] of [['sideL', -1], ['sideR', 1]]) {
    // sideL: from the rear forward (u), the driver's side; sideR: from the front back
    const fwd = s < 0;
    const f0 = [fwd ? D.x0f : D.x1f, D.y0, s * D.zf], f1 = [fwd ? D.x1f : D.x0f, D.y0, s * D.zf];
    const t1 = [fwd ? D.x1t : D.x0t, D.y1, s * D.zt], t0 = [fwd ? D.x0t : D.x1t, D.y1, s * D.zt];
    const ev = [0, D.y1 - D.y0, s * (D.zt - D.zf)];
    P[id] = { o: f0, eu: [f1[0] - f0[0], 0, 0], ev, n: unit([0, D.zf - D.zt, s * (D.y1 - D.y0)]), quad: [f0, f1, t1, t0], up: 0.5 };
  }
  for (const id of ['roof', 'bonnet', 'boot']) {
    const R = S[id];
    const y0 = R.line[0][1], hw = Math.min(...R.line.map((q) => q[2]));
    P[id] = { o: [R.x0, y0, -hw], eu: [R.x1 - R.x0, 0, 0], ev: [0, 0, 2 * hw], n: [0, 1, 0], up: 1, line: R.line };
  }
  for (const k in P) {
    P[k].w = Math.hypot(...P[k].eu);
    P[k].h = Math.hypot(...P[k].ev);
  }
  return P;
}
