/**
 * A house of the harbour village (the Fantasy world, the Fantasy world's file): a stone or plastered
 * ground floor with thick walls, a timber-framed upper storey jettied out over the street (posts,
 * rails, braces, plaster infill), a steep gabled roof of clay tiles, wood shingles or thatch, a
 * chimney stack on one gable, glazed windows with shutters, a plank door on a stone step.
 *
 * A house is its file (FEAT-200, PLAN3 HI): models/villageHouseDesign.js writes it from the plan here (`housePlan`)
 * and its drawing (render/villageHouse.js buildHouse), each drawn part's palette key a sim material its voxels are made
 * of (stone, ashlar, plaster, the oak of the frame, the roof's timbers, glass, the furniture), with the floors, the
 * roof's boards and covering (thatch is dry straw: twigs) and the door (sim/doors.js: it opens, E) as voxels only.
 * The voxels are hidden: render/villageDrawing.js draws the file's parts over them and follows them as they char,
 * burn away or fall. The scenes name the file (`params.file`: VILLAGE_HOUSES, tools/authoring/makeBuildingFiles.mjs).
 *
 * Frame: origin at the middle of the footprint on the ground; the ridge runs along x, the front
 * (the door) faces +z. Sides: front +z, back -z, left -x, right +x; along a side `u` runs along
 * +x (front, back) or +z (left, right).
 */

import { buildingPrims, buildingIgnite } from './buildingFile.js';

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

/** The village's house files (tools/authoring/makeBuildingFiles.mjs writes them from these parameters): id → [params, name]. */
export const VILLAGE_HOUSES = {
  'buildings/village/square-tiles': [{ width: 5.5, depth: 4.25, storeys: 2, ground: 'stone', roof: 'tiles', plasterColor: 'cream', seed: 3 }, 'Village house (the square’s, stone and tiles)'],
  'buildings/village/square-thatch': [{ width: 6, depth: 4.5, storeys: 1, ground: 'stone', roof: 'thatch', plasterColor: 'white', seed: 8 }, 'Village house (the square’s, thatched)'],
  'buildings/village/square-shingles': [{ width: 5.5, depth: 4.25, storeys: 2, ground: 'plaster', roof: 'shingles', plasterColor: 'ochre', seed: 5 }, 'Village house (the square’s, plaster and shingles)'],
  'buildings/village/square-timber': [{ width: 5.5, depth: 4.25, storeys: 2, ground: 'timber', roof: 'tiles', plasterColor: 'white', jetty: 0.35, seed: 11 }, 'Village house (the square’s, timber-framed)'],
  'buildings/village/harbour-office': [{ width: 5, depth: 3.5, storeys: 2, ground: 'stone', roof: 'tiles', plasterColor: 'white', jetty: 0, seed: 17 }, 'Harbour office (the docks’)'],
  'buildings/village/range-farmhouse': [{ width: 7, depth: 5, storeys: 1, ground: 'stone', roof: 'tiles', plasterColor: 'white', seed: 21 }, 'Farmhouse (the armour range’s)'],
  'buildings/village/spell-hall-house': [{ width: 6, depth: 4.5, storeys: 1, ground: 'stone', roof: 'tiles', plasterColor: 'white', seed: 24 }, 'Village house (the spell hall’s)'],
  'buildings/stone-house': [{ width: 7, depth: 5.5, storeys: 2, ground: 'stone', roof: 'tiles', jetty: 0.4, seed: 3 }, 'Village house (stone, two storeys)'],
  'buildings/cottage': [{ width: 6, depth: 4.5, storeys: 1, ground: 'plaster', roof: 'thatch', jetty: 0, seed: 7 }, 'Village cottage (thatched)'],
};

export default {
  label: 'Village house (stone and timber frame)',
  about: 'A house of the harbour village, its file (models/villageHouseDesign.js): drawn part by part over its voxels (render/villageDrawing.js)',
  params: {
    file: { value: 'buildings/village/square-tiles', options: Object.keys(VILLAGE_HOUSES), label: 'Its file' },
  },
  build(p, { h = 0.25 } = {}) {
    const file = p.file ?? 'buildings/village/square-tiles';
    const prims = buildingPrims(file, h);
    if (!prims) {
      console.warn(`villageHouse: ${file} is not read (models/buildingFile.js loadBuildingFiles)`);
      return { prims: [] };
    }
    const ignite = buildingIgnite(file) ?? { p: [0, 0.8, 0], radius: 0.4, power: 8000 };
    return { prims, ignite, props: [{ type: 'village', kind: 'house', params: { file }, p: [0, 0, 0] }] };
  },
};
