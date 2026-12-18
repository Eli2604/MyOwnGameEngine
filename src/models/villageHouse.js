/**
 * A house of the harbour village (the Fantasy world, src/fantasyWorld.js): a stone or plastered
 * ground floor with thick walls, a timber-framed upper storey jettied out over the street (posts,
 * rails, braces, plaster infill), a steep gabled roof of clay tiles, wood shingles or thatch, a
 * chimney stack on one gable, glazed windows with shutters, a plank door on a stone step.
 *
 * Simulated as voxels like any building: stone, plaster, the oak of the frame, floor boards,
 * rafters and the roof's covering (thatch is dry straw: kindling, twigs), glass, the door (sim/doors.js:
 * it opens, E) and a little furniture inside (a table, a bench, a bed of straw). The voxels are
 * hidden: the house is drawn by render/villageHouse.js from the same plan (`housePlan`), part by
 * part over its voxels, and follows them as they char, burn away or fall (render/villageDrawing.js).
 *
 * Frame: origin at the middle of the footprint on the ground; the ridge runs along x, the front
 * (the door) faces +z. Sides: front +z, back -z, left -x, right +x; along a side `u` runs along
 * +x (front, back) or +z (left, right).
 */

const ROOFS = { tiles: 'tiles', shingles: 'shingles', thatch: 'twigs' }; // (straw: kindling-dry stems; not 'grass', which grows blades: render/grassFur.js)
const PITCH = { tiles: 44, shingles: 47, thatch: 52 };

/** Seeded numbers for the plan (the same in the model and its drawing). */
function planRng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * The timber frame of one storey of one wall (a side's length L, from yb to yt), round its
 * openings ({ u, w, y0, y1 }): posts at the corners and either side of every opening, studs
 * where a bay is wider than `bay`, a sill beam and a wall plate, a rail across each bay without
 * an opening and down braces in the end bays; the infill panels between them.
 */
export function frameWall(L, yb, yt, openings, o = {}) {
  const pw = o.post ?? 0.2;
  const bay = o.bay ?? 1.15;
  const beamH = o.beam ?? 0.2;
  const posts = new Set([-L / 2 + pw / 2, L / 2 - pw / 2]);
  for (const op of openings) {
    posts.add(op.u - op.w / 2 - pw / 2);
    posts.add(op.u + op.w / 2 + pw / 2);
  }
  let us = [...posts].sort((a, b) => a - b);
  // studs in wide bays
  const extra = [];
  for (let k = 1; k < us.length; k++) {
    const gap = us[k] - us[k - 1];
    const inOpening = openings.some((op) => op.u > us[k - 1] && op.u < us[k]);
    if (inOpening || gap <= bay) continue;
    const n = Math.ceil(gap / bay);
    for (let j = 1; j < n; j++) extra.push(us[k - 1] + (gap * j) / n);
  }
  us = [...us, ...extra].sort((a, b) => a - b);
  const members = [];
  const panels = [];
  const y0 = yb + beamH;
  const y1 = yt - beamH;
  members.push({ kind: 'sill', u0: -L / 2, u1: L / 2, y0: yb, y1: y0 });
  members.push({ kind: 'plate', u0: -L / 2, u1: L / 2, y0: y1, y1: yt });
  for (const u of us) members.push({ kind: 'post', u0: u - pw / 2, u1: u + pw / 2, y0, y1 });
  const mid = (y0 + y1) / 2;
  for (let k = 1; k < us.length; k++) {
    const a = us[k - 1] + pw / 2;
    const b = us[k] - pw / 2;
    if (b - a < 0.05) continue;
    const op = openings.find((q) => q.u > a && q.u < b);
    if (op) {
      // the window's sill and head rails; panels under and over it (none under a door)
      if (op.y0 > y0 + 0.05) {
        members.push({ kind: 'rail', u0: a, u1: b, y0: op.y0 - 0.12, y1: op.y0 });
        if (op.y0 - 0.12 - y0 > 0.05) panels.push({ u0: a, u1: b, y0, y1: op.y0 - 0.12 });
      }
      if (op.y1 < y1 - 0.05) {
        members.push({ kind: 'rail', u0: a, u1: b, y0: op.y1, y1: op.y1 + 0.12 });
        if (y1 - op.y1 - 0.12 > 0.05) panels.push({ u0: a, u1: b, y0: op.y1 + 0.12, y1 });
      }
      continue;
    }
    members.push({ kind: 'rail', u0: a, u1: b, y0: mid - 0.06, y1: mid + 0.06 });
    panels.push({ u0: a, u1: b, y0, y1: mid - 0.06 }, { u0: a, u1: b, y0: mid + 0.06, y1 });
    // down braces in the end bays: from the corner post down to the sill
    if (k === 1) members.push({ kind: 'brace', a: [a, y1 - 0.05], b: [b, y0 + 0.05] });
    if (k === us.length - 1) members.push({ kind: 'brace', a: [b, y1 - 0.05], b: [a, y0 + 0.05] });
  }
  return { members, panels, posts: us };
}

/** The whole plan of a house from its params (seeded): sizes, heights, openings, frames, roof. */
export function housePlan(p) {
  const R = planRng(p.seed ?? 1);
  const W = p.width;
  const D = p.depth;
  const hx = W / 2;
  const hz = D / 2;
  const S = p.storeys >= 2 ? 2 : 1;
  const ground = p.ground; // 'stone' | 'plaster' | 'timber'
  const wt = ground === 'timber' ? 0.25 : ground === 'stone' ? 0.45 : 0.35;
  const ut = 0.25;
  const G = p.groundHeight ?? 2.6;
  const U = 2.35;
  const J = S === 2 ? p.jetty : 0;
  const H = S === 2 ? G + U : G;
  const hzU = hz + J;
  const roof = p.roof;
  const pitch = ((p.pitch || PITCH[roof]) * Math.PI) / 180;
  const tan = Math.tan(pitch);
  const oh = roof === 'thatch' ? 0.55 : 0.45; // the eaves past the wall
  const gx = roof === 'thatch' ? 0.35 : 0.3; // the verges past the gables
  const half = hzU + oh;
  const y0 = H - oh * tan;
  const rise = half * tan;
  // openings: the door at the front, windows round it, a window or two at the back and the ends
  const door = { side: 'front', storey: 0, u: Math.round((R() - 0.5) * W * 0.4 * 4) / 4, w: 1.0, y0: 0.0, y1: 2.05, kind: 'door' };
  const openings = [door];
  const win = (side, storey, u, w = 0.8, h = 1.0) => {
    const yb = storey === 0 ? 0 : G;
    const sill = storey === 0 ? 0.95 : 0.75;
    openings.push({ side, storey, u, w, y0: yb + sill, y1: yb + sill + h, kind: 'window' });
  };
  const slots = (L, n, avoid = []) => {
    const out = [];
    for (let k = 0; k < n; k++) {
      const u = -L / 2 + (L * (k + 1)) / (n + 1);
      if (avoid.every((a) => Math.abs(u - a) > 1.15)) out.push(u);
    }
    return out;
  };
  const nLong = Math.max(1, Math.round((W - 1.5) / 2));
  for (const u of slots(W, nLong + 1, [door.u])) win('front', 0, u);
  for (const u of slots(W, nLong)) win('back', 0, u, 0.7, 0.9);
  const chimneyLeft = R() < 0.6;
  win(chimneyLeft ? 'right' : 'left', 0, (R() - 0.5) * 0.6, 0.7, 0.9);
  if (S === 2) {
    for (const u of slots(W, nLong)) win('front', 1, u, 0.8, 0.95);
    for (const u of slots(W, Math.max(1, nLong - 1))) win('back', 1, u, 0.7, 0.85);
  }
  // the gable window in the attic, under the ridge
  const gableWin = { side: chimneyLeft ? 'right' : 'left', storey: 2, u: 0, w: 0.55, y0: H + 0.35, y1: H + 1.0, kind: 'window' };
  if (rise - oh * tan > 1.6) openings.push(gableWin);
  // the chimney stack on one gable: its breast inside the wall, up past the ridge
  const cz = (R() - 0.5) * D * 0.3;
  const ridge = y0 + rise;
  const chimney = p.chimney ? { x0: chimneyLeft ? -hx - 0.12 : hx - 0.78, x1: chimneyLeft ? -hx + 0.78 : hx + 0.12, z0: cz - 0.42, z1: cz + 0.42, top: ridge + 0.75, side: chimneyLeft ? -1 : 1 } : null;
  // the timber frames: the upper storey (and the ground floor of a timber house)
  const frames = [];
  const sides = [
    { side: 'front', L: W },
    { side: 'back', L: W },
    { side: 'left', L: 2 * hzU },
    { side: 'right', L: 2 * hzU },
  ];
  const ops = (side, storey) => openings.filter((o) => o.side === side && o.storey === storey);
  if (S === 2)
    for (const s of sides) {
      // (the chimney breast takes the place of the frame round it)
      const chOps = chimney && ((s.side === 'left' && chimney.side < 0) || (s.side === 'right' && chimney.side > 0)) ? [{ u: cz, w: 0.84, y0: G, y1: H }] : [];
      frames.push({ side: s.side, storey: 1, yb: G, yt: H, L: s.L, ...frameWall(s.L, G, H, [...ops(s.side, 1), ...chOps]) });
    }
  if (ground === 'timber')
    for (const s of sides.map((q) => ({ ...q, L: q.side === 'left' || q.side === 'right' ? D : W }))) {
      const chOps = chimney && ((s.side === 'left' && chimney.side < 0) || (s.side === 'right' && chimney.side > 0)) ? [{ u: cz, w: 0.84, y0: 0, y1: G }] : [];
      frames.push({ side: s.side, storey: 0, yb: 0.25, yt: G, L: s.L, ...frameWall(s.L, 0.25, G, [...ops(s.side, 0), ...chOps]) });
    }
  return { W, D, hx, hz, S, ground, wt, ut, G, U, J, H, hzU, roof, pitch, tan, oh, gx, half, y0, rise, ridge, openings, door, chimney, frames, seed: p.seed ?? 1, plaster: p.plasterColor, sag: p.sag ?? 0.04 }; // (no sag given: its default; undefined made the roof's covering NaN, lost from the baked cottage and stone house: PLAN3 HI)
}

/**
 * Where (side, u, y, out) of a wall is in the house's frame: `out` metres out from the wall's
 * outer face (negative: in), storey 0 the ground floor's face, else the upper storey's.
 */
export function wallPoint(P, side, storey, u, y, out = 0) {
  const zf = (storey >= 1 ? P.hzU : P.hz) + out;
  const xf = P.hx + out;
  if (side === 'front') return [u, y, zf];
  if (side === 'back') return [u, y, -zf];
  if (side === 'left') return [-xf, y, u];
  return [xf, y, u];
}

/** The outward normal of a side. */
export const SIDE_N = { front: [0, 0, 1], back: [0, 0, -1], left: [-1, 0, 0], right: [1, 0, 0] };

export default {
  label: 'Village house (stone and timber frame)',
  params: {
    width: { value: 6, min: 4, max: 10, step: 0.25, label: 'Width X (m)' },
    depth: { value: 4.5, min: 3.5, max: 7, step: 0.25, label: 'Depth Z (m)' },
    storeys: { value: 2, min: 1, max: 2, step: 1, label: 'Storeys' },
    ground: { value: 'stone', options: ['stone', 'plaster', 'timber'], label: 'Ground floor' },
    roof: { value: 'tiles', options: Object.keys(ROOFS), label: 'Roof' },
    pitch: { value: 0, min: 0, max: 60, step: 1, label: 'Roof pitch (°; 0: by the covering)' },
    jetty: { value: 0.3, min: 0, max: 0.6, step: 0.05, label: 'Upper storey jettied out (m)' },
    chimney: { value: true, label: 'Chimney' },
    plasterColor: { value: 'cream', options: ['cream', 'ochre', 'white', 'pink', 'grey'], label: 'Plaster' },
    sag: { value: 0.04, min: 0, max: 0.15, step: 0.01, label: 'Ridge sag (m)' },
    furnished: { value: true, label: 'Furnished (table, bench, bed)' },
    seed: { value: 1, min: 1, max: 999, step: 1, label: 'Seed (its looks)' },
  },
  build(p, { h }) {
    const P = housePlan(p);
    const { hx, hz, hzU, G, H, wt, ut, S } = P;
    const thin = (m) => Math.min(1, Math.max(0.004, m / h));
    const hid = { hidden: true };
    const groundMat = P.ground === 'stone' ? 'stone' : P.ground === 'plaster' ? 'plaster' : 'plaster';
    const prims = [
      // the floor: flagstones on the ground
      { shape: 'box', min: [-hx, 0, -hz], max: [hx, h, hz], material: 'stone', anchored: true, ...hid },
      // the ground floor's walls, hollowed out
      { shape: 'box', min: [-hx, h, -hz], max: [hx, G, hz], material: groundMat, density: P.ground === 'timber' ? 0.6 : 1, ...hid },
      { shape: 'box', min: [-hx + wt, h * 1.01, -hz + wt], max: [hx - wt, G, hz - wt], mode: 'carve' },
      // the floor of the upper storey (or the loft): boards on joists, out over the jetty
      { shape: 'box', min: [-hx, G, -hzU], max: [hx, G + h, hzU], material: 'wood', density: thin(0.05), ...hid },
    ];
    if (S === 2) {
      prims.push(
        { shape: 'box', min: [-hx, G + h, -hzU], max: [hx, H, hzU], material: 'plaster', density: thin(0.12), ...hid },
        { shape: 'box', min: [-hx + ut, G + h * 1.01, -hzU + ut], max: [hx - ut, H, hzU - ut], mode: 'carve' },
        { shape: 'box', min: [-hx, H, -hzU], max: [hx, H + h, hzU], material: 'wood', density: thin(0.03), ...hid },
      );
    }
    // the timber frames: oak where the posts, rails and braces are
    for (const F of P.frames) {
      const T = F.storey === 0 ? wt : ut;
      for (const m of F.members) {
        if (m.kind === 'brace') {
          const a = wallPoint(P, F.side, F.storey, m.a[0], m.a[1], -T / 2);
          const b = wallPoint(P, F.side, F.storey, m.b[0], m.b[1], -T / 2);
          prims.push({ shape: 'cylinder', a, b, r: 0.08, material: 'oak', mode: 'replace', ...hid });
          continue;
        }
        const a = wallPoint(P, F.side, F.storey, m.u0, m.y0, 0);
        const b = wallPoint(P, F.side, F.storey, m.u1, m.y1, -T);
        prims.push({ shape: 'box', min: a.map((v, k) => Math.min(v, b[k])), max: a.map((v, k) => Math.max(v, b[k])), material: 'oak', mode: 'replace', ...hid });
      }
    }
    // the roof: rafters and boards, the covering over them
    const cover = ROOFS[P.roof];
    const x0 = -hx - P.gx;
    const x1 = hx + P.gx;
    const coverT = P.roof === 'thatch' ? 0.42 : h * 1.05;
    prims.push(
      { shape: 'gable', x0, x1, y0: P.y0, half: P.half, rise: P.rise, shell: coverT + h * 1.2, material: 'wood', density: thin(0.04), ...hid },
      {
        shape: 'gable', x0, x1, y0: P.y0, half: P.half, rise: P.rise, shell: coverT, material: cover, mode: 'replace', ...hid,
        ...(P.roof === 'thatch' ? { moisture: 0.08, color: [0.62, 0.52, 0.32] } : { density: thin(P.roof === 'tiles' ? 0.03 : 0.015) }),
      },
      // the gables: framed and plastered up to the roof
      { shape: 'gable', x0: -hx, x1: -hx + ut, y0: H, half: hzU, rise: hzU * P.tan, material: 'plaster', mode: 'fill', density: thin(0.12), ...hid },
      { shape: 'gable', x0: hx - ut, x1: hx, y0: H, half: hzU, rise: hzU * P.tan, material: 'plaster', mode: 'fill', density: thin(0.12), ...hid },
    );
    if (P.chimney) {
      const C = P.chimney;
      prims.push({ shape: 'box', min: [C.x0, h, C.z0], max: [C.x1, C.top, C.z1], material: 'stone', ...hid });
    }
    // windows: through the wall, a pane in the middle; the door: the plank door (sim/doors.js)
    for (const o of P.openings) {
      const T = o.storey === 0 ? wt : ut;
      const st = Math.min(o.storey, 1);
      const a = wallPoint(P, o.side, st, o.u - o.w / 2, o.y0 + (o.kind === 'door' ? h * 1.01 : 0), 0.02);
      const b = wallPoint(P, o.side, st, o.u + o.w / 2, o.y1, -T - 0.02);
      const mn = a.map((v, k) => Math.min(v, b[k]));
      const mx = a.map((v, k) => Math.max(v, b[k]));
      prims.push({ shape: 'box', min: mn, max: mx, mode: 'carve' });
      const c = wallPoint(P, o.side, st, 0, 0, -T / 2);
      const n = o.side === 'front' || o.side === 'back' ? 2 : 0;
      const lo = mn.slice();
      const hi = mx.slice();
      lo[n] = c[n] - h / 2;
      hi[n] = c[n] + h / 2;
      if (o.kind === 'door') prims.push({ shape: 'box', min: lo, max: hi, material: 'wood', color: [0.42, 0.27, 0.16], density: thin(0.045), door: 'front door' });
      else prims.push({ shape: 'box', min: lo, max: hi, material: 'glass', density: thin(0.004), ...hid });
    }
    // inside: a table and a bench by the window, a bed of straw against the back wall
    let ignite = { p: [0, 0.8, 0], radius: 0.4, power: 8000 };
    if (p.furnished) {
      const ix = hx - wt;
      const iz = hz - wt;
      const tx = P.chimney?.side < 0 ? ix - 0.9 : -ix + 0.9;
      prims.push(
        { shape: 'box', min: [tx - 0.55, 0.7, -0.4], max: [tx + 0.55, 0.78, 0.4], material: 'wood', ...hid, name: 'table' },
        { shape: 'box', min: [tx - 0.45, h, -0.3], max: [tx + 0.45, 0.7, 0.3], material: 'wood', density: 0.25, ...hid },
        { shape: 'box', min: [tx - 0.5, h, 0.55], max: [tx + 0.5, 0.45, 0.85], material: 'wood', density: 0.35, ...hid },
        { shape: 'box', min: [-0.9, h, -iz + 0.05], max: [0.9, 0.45, -iz + 0.95], material: 'wood', density: 0.4, ...hid },
        { shape: 'box', min: [-0.85, 0.45, -iz + 0.1], max: [0.85, 0.62, -iz + 0.9], material: 'twigs', moisture: 0.06, color: [0.7, 0.6, 0.38], ...hid },
      );
      ignite = { p: [0, 0.55, -iz + 0.5], radius: 0.35, power: 9000 };
    }
    return { prims, ignite, props: [{ type: 'village', kind: 'house', params: { ...p }, p: [0, 0, 0] }] };
  },
};
