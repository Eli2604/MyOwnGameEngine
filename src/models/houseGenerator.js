/**
 * The house generator (FEAT-200, PLAN3 HI; option c of docs/plans/history/code-to-files.md "T, V"): the parametric house's
 * 18 parameters (models/house.js once built it from them at runtime) write a house file once, its parts and its layout
 * table, into the 📦 library (public/library/objects/buildings/houses/<name>/); the scenes place those files and nothing
 * builds a house at runtime. The editor's House parameters call it (editor/editor.js), the assistant's house tool too
 * (editor/assistantSceneTools.js house_generate), and tools/authoring/makeBuildingFiles.mjs writes the scenes' houses with it.
 *
 * A house made of parts, each a closed mesh of one sim material at its real thickness (models/buildingDesign.js):
 *   Slab (15 cm concrete), Walls (brick, wood or concrete of the wall's thickness, round their openings), Gable walls,
 *   Floor boards (2.2 cm) and their joists, Stairs, Attic boards over the ceiling joists, Rafters, Roof boards, the
 *   Roof covering (tiles, shingles or steel sheet: `cover`), Fascia and soffits, Gutter, Chimney;
 * and its pieces stored once, placed by its layout (src/rig/rigLayout.js: frames, parts with repeat): a window is a
 * pane (buildings/parts/pane) in a frame of four members (buildings/parts/frame-wood | frame-upvc | frame-aluminium),
 * a row of them one entry per wall (repeat along it, and up its storeys), a curtain behind each (buildings/parts/
 * curtain), the joists and rafters one timber (buildings/parts/timber), the doors one leaf (buildings/parts/door-leaf).
 * Its furniture is code until furniture files exist (a part placing a model: { model: 'livingRoom' | 'bedroom' | 'bed',
 * room }); its fire's start (the sofa) a typed point (`ignite`), its rooms spaces (`room`), its doors points (`door`).
 *
 *   HOUSE_PARAMS                    the parameters (the editor's House panel), each { value, min, max, step, options, label }
 *   houseParams(p)                  p filled in with the defaults
 *   houseFileId(p)                  the file's id: buildings/houses/house (the defaults), else house-<hash of p>
 *   houseDesign(p)                  what tools/authoring/makeBuildingFiles.mjs and bakeBuilding take: { b, layout, kg, … }
 *   makeHouseFile(p, id?)           → { id, entry, files }: the file, written by the caller (writeObject, /__dev/objects)
 *   houseFileFor(p, id?)            node and the page: the file made and kept in memory (models/buildingFile.js
 *                                   registerBuildingFile) unless it is there already: its id. Tests and the editor's
 *                                   preview; the scenes name files on disk.
 */
import { Building, bakeBuilding } from './buildingDesign.js';

export const WALLS = { brick: 'brick', wood: 'wood', concrete: 'concrete' };
export const ROOFS = { tiles: 'tiles', 'wood shingles': 'shingles', metal: 'steel' };
const ROOF_THICK = { tiles: 0.024, 'wood shingles': 0.012, metal: 0.0006 };
// window frames: wood (solid sections), uPVC (hollow plastic profiles: their solid share), aluminium (thin walls)
const FRAMES = { wood: ['buildings/parts/frame-wood', 0.05], uPVC: ['buildings/parts/frame-upvc', 0.008], aluminium: ['buildings/parts/frame-aluminium', 0.003] };
// what closes the eaves: fascia boards along the roof edge and soffits under the overhang
const EAVES = { wood: ['wood', 0.022], uPVC: ['plastic', 0.004] };
const GUTTERS = { uPVC: ['plastic', 0.0025, [0.3, 0.3, 0.32]], metal: ['steel', 0.0007, [0.6, 0.6, 0.62]] };

export const HOUSE_PARAMS = {
  width: { value: 6, min: 3, max: 14, step: 0.1, label: 'Width X (m)' },
  depth: { value: 5, min: 3, max: 12, step: 0.1, label: 'Depth Z (m)' },
  storeys: { value: 1, min: 1, max: 3, step: 1, label: 'Storeys' },
  wallHeight: { value: 2.6, min: 2.2, max: 4, step: 0.1, label: 'Storey height (m)' },
  wallThickness: { value: 0.2, min: 0.05, max: 0.5, step: 0.01, label: 'Wall thickness (m)' },
  wallMaterial: { value: 'brick', options: Object.keys(WALLS), label: 'Walls' },
  roofMaterial: { value: 'tiles', options: Object.keys(ROOFS), label: 'Roof covering' },
  roofPitch: { value: 35, min: 10, max: 55, step: 1, label: 'Roof pitch (°)' },
  eaves: { value: 'wood', options: [...Object.keys(EAVES), 'open'], label: 'Fascia and soffits' },
  gutter: { value: 'uPVC', options: [...Object.keys(GUTTERS), 'none'], label: 'Gutter' },
  windowsPerSide: { value: 2, min: 0, max: 5, step: 1, label: 'Windows per long side' },
  windowWidth: { value: 1.0, min: 0.5, max: 2.5, step: 0.1, label: 'Window width (m)' },
  windowFrame: { value: 'wood', options: Object.keys(FRAMES), label: 'Window frames' },
  furnished: { value: true, label: 'Furnished' },
  curtains: { value: true, label: 'Curtains at the windows' },
  doorOpen: { value: false, label: 'Front door open' },
  backDoor: { value: false, label: 'Back door (wood, at -z)' },
  chimney: { value: true, label: 'Chimney' },
};

/** The parameters with their defaults (a number clamped to its range, an option one of its list). */
export function houseParams(p = {}) {
  const out = {};
  for (const [k, s] of Object.entries(HOUSE_PARAMS)) {
    let v = p[k] ?? s.value;
    if (s.options) v = s.options.includes(v) ? v : s.value;
    else if (typeof s.value === 'boolean') v = !!v;
    else v = Math.min(s.max, Math.max(s.min, Number.isFinite(+v) ? +v : s.value));
    out[k] = v;
  }
  out.storeys = Math.round(out.storeys);
  out.windowsPerSide = Math.round(out.windowsPerSide);
  return out;
}

/** The parameters that are not the defaults, in their order. */
const ownParams = (p) => Object.fromEntries(Object.entries(houseParams(p)).filter(([k, v]) => v !== HOUSE_PARAMS[k].value));

/** A file's id from its parameters: the same parameters, the same file (one file a house, however many place it). */
export function houseFileId(p = {}) {
  const own = JSON.stringify(ownParams(p));
  if (own === '{}') return 'buildings/houses/house';
  let h = 2166136261;
  for (let i = 0; i < own.length; i++) h = Math.imul(h ^ own.charCodeAt(i), 16777619) >>> 0;
  return `buildings/houses/house-${h.toString(16).padStart(8, '0')}`;
}

const R2 = (v) => Math.round(v * 1e4) / 1e4;
const D = (r) => R2((r * 180) / Math.PI);

/** A house's design: its parts, its layout, what its file says of itself. */
export function houseDesign(p0 = {}, name = null) {
  const p = houseParams(p0);
  const slab = 0.15, Wd = p.width, Dp = p.depth, wh = p.wallHeight, S = p.storeys, H = S * wh, wt = p.wallThickness;
  const hx = Wd / 2, hz = Dp / 2, ix = hx - wt, iz = hz - wt;
  const wallMat = WALLS[p.wallMaterial];
  const b = Building();
  const layout = { frames: {}, points: {}, spaces: {}, parts: [] };
  const P = (o) => layout.parts.push(o);
  // (the volume of each material, for its weight: the parts' own and its pieces')
  const vol = {};
  const addVol = (m, v) => (vol[m] = (vol[m] ?? 0) + v);
  const box = (name, min, max) => {
    b.box(name, min, max);
    addVol(b.parts.get(name).material, (max[0] - min[0]) * (max[1] - min[1]) * (max[2] - min[2]));
  };

  // ---- the slab and the walls round their openings
  b.part('Slab', 'concrete', undefined, ['anchored']);
  box('Slab', [-hx, 0, -hz], [hx, slab, hz]);
  b.part('Walls', wallMat, undefined, ['anchored']);
  const winW = p.windowWidth, sill = 0.9, head = 2.0;
  const dx = hx * 0.35, bdx = -hx * 0.35; // the front door (at +z), the back door (at -z)
  const n = p.windowsPerSide;
  // windows: [wall, u along it in its frame, storey]
  const wins = { front: [], back: [], right: [], left: [] };
  for (let k = 0; k < S; k++) {
    for (let j = 0; j < n; j++) {
      const x = -hx + (Wd * (j + 1)) / (n + 1);
      if (!(k === 0 && p.backDoor && Math.abs(x - bdx) <= 1.0)) wins.back.push([-x, k]);
      if (k > 0 || Math.abs(x - dx) > 1.0) wins.front.push([x, k]);
    }
    if (n > 0) (wins.right.push([0, k]), wins.left.push([0, k]));
  }
  const holesOf = (list) => list.map(([u, k]) => [u - winW / 2, u + winW / 2, k * wh + sill, k * wh + head]);
  const doorHole = (x) => [x - 0.45, x + 0.45, slab, 2.05];
  // front (+z) and back (-z) along x; the ends (±x) along z between them. (Holes in world coordinates along the wall.)
  const fh = holesOf(wins.front.map(([u, k]) => [u, k]));
  fh.push(doorHole(dx));
  const bh = holesOf(wins.back.map(([u, k]) => [-u, k]));
  if (p.backDoor) bh.push(doorHole(bdx));
  const wallVol = (us, ns, holes) => addVol(wallMat, (us[1] - us[0]) * (H - slab) * (ns[1] - ns[0]) - holes.reduce((s, h) => s + (h[1] - h[0]) * (h[3] - h[2]) * (ns[1] - ns[0]), 0));
  b.wall('Walls', 'x', [-hx, hx], [slab, H], [hz - wt, hz], fh);
  wallVol([-hx, hx], [hz - wt, hz], fh);
  b.wall('Walls', 'x', [-hx, hx], [slab, H], [-hz, -hz + wt], bh);
  wallVol([-hx, hx], [-hz, -hz + wt], bh);
  const eh = holesOf(wins.right.map(([u, k]) => [u, k]));
  for (const x of [hx - wt, -hx]) {
    b.wall('Walls', 'z', [-iz, iz], [slab, H], [x, x + wt], eh);
    wallVol([-iz, iz], [x, x + wt], eh);
  }
  // the gable ends over the end walls (brick on brick, else timber)
  const pitch = (p.roofPitch * Math.PI) / 180, tan = Math.tan(pitch), cosP = Math.cos(pitch);
  b.part('Gable walls', wallMat === 'brick' ? 'brick' : 'wood', undefined, ['anchored']);
  for (const x0 of [-hx, hx - wt]) b.prism('Gable walls', x0, x0 + wt, [-hz, H], [hz, H], [0, H + hz * tan]);
  addVol(b.parts.get('Gable walls').material, 2 * wt * hz * hz * tan);

  // ---- the frames of the walls (each its windows along its x, its outside +z) and the storeys
  layout.frames.front = { at: [0, 0, R2(hz - wt / 2)] };
  layout.frames.back = { at: [0, 0, R2(-(hz - wt / 2))], rot: [0, 180, 0] };
  layout.frames.right = { at: [R2(hx - wt / 2), 0, 0], rot: [0, 90, 0] };
  layout.frames.left = { at: [R2(-(hx - wt / 2)), 0, 0], rot: [0, -90, 0] };

  // ---- windows: one entry per wall a row (repeat along it at its windows, up the storeys that have that row)
  const [frameId, fth] = FRAMES[p.windowFrame];
  const fw = 0.06, wH = head - sill, mid = (sill + head) / 2;
  const curtains = p.furnished && p.curtains;
  for (const [wall, list] of Object.entries(wins)) {
    const rows = new Map(); // (its windows' u along the wall → the storeys that have that row)
    for (let k = 0; k < S; k++) {
      const us = list.filter((w) => w[1] === k).map((w) => R2(w[0]));
      if (!us.length) continue;
      const key = us.join(',');
      rows.set(key, [...(rows.get(key) ?? []), R2(k * wh)]);
    }
    for (const [key, ys] of rows) {
      const repeat = [{ axis: 'x', at: key.split(',').map(Number) }, { axis: 'y', at: ys }];
      const nW = repeat[0].at.length * ys.length;
      P({ object: 'buildings/parts/pane', into: 'Window glass', frame: wall, at: [0, mid, 0], scale: [winW, wH, 0.006], repeat });
      addVol('glass', nW * winW * wH * 0.006);
      for (const s of [-1, 1]) P({ object: frameId, into: 'Window frames', frame: wall, at: [R2(s * (winW / 2 - fw / 2)), mid, 0], scale: [fw, wH, fth], repeat });
      for (const y of [sill + fw / 2, head - fw / 2]) P({ object: frameId, into: 'Window frames', frame: wall, at: [0, R2(y), 0], scale: [R2(winW - 2 * fw), fw, fth], repeat });
      addVol('frame', nW * (2 * fw * wH + 2 * (winW - 2 * fw) * fw) * fth);
      if (curtains) {
        // (a curtain half drawn to one side, inside on its rail 15 cm off the wall, hanging over a third of the glass;
        // held by its rail (anchored): clear of the wall it fell to the floor, and a sofa fire did not climb it, PLAN3 HI)
        // (drawn to the window's side at the lower x or z of the house, whichever way its wall's frame is turned, as
        // the house's code had it: the back wall's over the sofa)
        const sg = wall === 'back' || wall === 'right' ? -1 : 1;
        const c0 = -winW / 2 - 0.15, c1 = -winW / 2 + Math.max(0.3, winW * 0.35);
        P({ object: 'buildings/parts/curtain', into: 'Curtains', frame: wall, at: [R2((sg * (c0 + c1)) / 2), R2(mid + 0.025), R2(-(wt / 2 + 0.15))], scale: [R2(c1 - c0), R2(wH + 0.45), 0.003], repeat, tags: ['anchored'] });
        addVol('fabric', nW * (c1 - c0) * (wH + 0.45) * 0.003);
      }
    }
  }
  // ---- doors: one leaf (0.9 × 1.95 × 0.04 m), stretched to its opening; the front door open: no leaf in it
  const leaf = (wall, u, name) => {
    P({ object: 'buildings/parts/door-leaf', into: name, tags: [`door:${name.toLowerCase()}`], frame: wall, at: [R2(u), R2((slab + 2.05) / 2), 0], scale: [1, R2((2.05 - slab) / 1.95), 1] });
    addVol('wood', 0.9 * (2.05 - slab) * 0.04);
  };
  if (!p.doorOpen) leaf('front', dx, 'Front door');
  if (p.backDoor) leaf('back', -bdx, 'Back door');
  layout.points.frontDoor = { type: 'door', frame: 'front', at: [R2(dx), R2(slab), 0], open: p.doorOpen };
  if (p.backDoor) layout.points.backDoor = { type: 'door', frame: 'back', at: [R2(-bdx), R2(slab), 0] };

  // ---- the storeys: floors of boards on joists (a stairwell through them, a stair in it); the rooms
  const T = 'buildings/parts/timber';
  // (the joists and rafters dried timber, 12 %: the pine of the piece is a living tree's, 45 %, and barely burned)
  const DRY = ['moisture:0.12'];
  const stair = { x0: -ix + 0.1, x1: -ix + 1.1, z0: iz - 2.4, z1: iz - 0.2 };
  const joistX = (x0, x1, sp = 0.4) => {
    const out = [];
    for (let x = x0 + 0.025; x <= x1 - 0.025 + 1e-6; x += sp) out.push(R2(x));
    return out;
  };
  b.part('Floor boards', 'wood', [0.62, 0.46, 0.3]);
  b.part('Stairs', 'wood', [0.55, 0.4, 0.26]);
  for (let k = 1; k < S; k++) {
    const yb = k * wh;
    const well = [stair.x0, stair.x1, stair.z0, stair.z1];
    b.plate('Floor boards', [0, 2, 1], [-ix, ix], [-iz, iz], [yb, yb + 0.022], [well]);
    addVol('wood', (4 * ix * iz - (stair.x1 - stair.x0) * (stair.z1 - stair.z0)) * 0.022);
    // the joists (5 × 15 cm a 40 cm) across the house wall to wall; cut short at the stairwell (a trimmer at its edge)
    const xs = joistX(-ix, ix);
    const full = xs.filter((x) => x < stair.x0 - 0.03 || x > stair.x1 + 0.03), cut = xs.filter((x) => !full.includes(x));
    P({ object: T, tags: DRY, into: 'Floor joists', at: [0, R2(yb - 0.075), 0], scale: [0.05, 0.15, R2(2 * iz)], repeat: { axis: 'x', at: full } });
    if (cut.length) P({ object: T, tags: DRY, into: 'Floor joists', at: [0, R2(yb - 0.075), R2((-iz + stair.z0) / 2)], scale: [0.05, 0.15, R2(stair.z0 + iz)], repeat: { axis: 'x', at: cut } });
    P({ object: T, tags: DRY, into: 'Floor joists', at: [R2((stair.x0 + stair.x1) / 2), R2(yb - 0.075), R2(stair.z0 - 0.025)], scale: [R2(stair.x1 - stair.x0 + 0.1), 0.15, 0.05] });
    addVol('pine', (full.length * 2 * iz + cut.length * (stair.z0 + iz) + (stair.x1 - stair.x0 + 0.1)) * 0.05 * 0.15);
    // the stair: treads up from the storey below, along -z in the well
    const nT = Math.max(2, Math.round(wh / 0.2)), run = (stair.z1 - stair.z0) / nT, rise = wh / nT, y0 = (k - 1) * wh + (k === 1 ? slab : 0.022);
    for (let s = 1; s < nT; s++) {
      const z1 = stair.z1 - (s - 1) * run, y = y0 + s * rise - (k === 1 ? slab / nT : 0);
      box('Stairs', [stair.x0, y - 0.04, z1 - run - 0.03], [stair.x1, y, z1]);
    }
  }
  // the ceiling joists over the top storey (on the long walls), the attic's boards on them
  const xs = joistX(-ix, ix);
  P({ object: T, tags: DRY, into: 'Ceiling joists', at: [0, R2(H + 0.075), 0], scale: [0.05, 0.15, R2(Dp - 0.04)], repeat: { axis: 'x', at: xs } });
  addVol('pine', xs.length * (Dp - 0.04) * 0.05 * 0.15);
  b.part('Attic boards', 'wood', [0.62, 0.46, 0.3]);
  box('Attic boards', [-ix, H + 0.15, -iz], [ix, H + 0.172, iz]);

  // ---- the roof: rafters (5 × 15 cm a 60 cm) from the wall plate to the ridge, boards on them, the covering on the boards
  const oh = 0.3, d = 0.15, Hr = H + 0.15;
  const half = hz + oh, rise = half * tan, y0 = Hr + d / cosP - oh * tan; // (the rafters' top line at the eaves)
  const Lr = Math.hypot(half, rise), c = half / Lr, s = rise / Lr, th = Math.atan2(rise, half);
  const nr = Math.max(1, Math.round((2 * hx + 2 * oh - 0.05) / 0.6));
  P({ object: T, tags: DRY, into: 'Rafters', at: [R2(-hx - oh + 0.025), R2(y0 + rise / 2 - (c * d) / 2), R2(half / 2 - (s * d) / 2)], rot: [D(th), 0, 0], scale: [0.05, d, R2(Lr)],
    repeat: { axis: 'x', count: nr + 1, from: 0, to: R2(2 * hx + 2 * oh - 0.05) }, mirror: ['z'] });
  addVol('pine', 2 * (nr + 1) * 0.05 * d * Lr);
  b.part('Roof boards', 'wood', [0.6, 0.45, 0.3]);
  b.gable('Roof boards', -hx - oh, hx + oh, y0, half, rise, 0.022, 0.0001);
  addVol('wood', 2 * (2 * hx + 2 * oh) * Lr * 0.022);
  const cover = ROOFS[p.roofMaterial];
  b.part('Roof covering', cover, undefined, ['cover', 'vary:0.08']);
  b.gable('Roof covering', -hx - oh, hx + oh, y0, half, rise, ROOF_THICK[p.roofMaterial], 0.0222);
  addVol(cover, 2 * (2 * hx + 2 * oh) * Lr * ROOF_THICK[p.roofMaterial]);
  // the eaves along the long sides: a soffit under the overhang from the wall to the fascia, the fascia along the edge
  const yS = y0 - d / cosP;
  if (EAVES[p.eaves]) {
    const [m, t] = EAVES[p.eaves];
    b.part('Fascia and soffits', m, [0.93, 0.92, 0.88]);
    for (const sd of [-1, 1]) {
      const zr = [sd * hz, sd * (hz + oh)].sort((a, e) => a - e), zf = [sd * (hz + oh), sd * (hz + oh + t)].sort((a, e) => a - e);
      box('Fascia and soffits', [-hx - oh, yS - t, zr[0]], [hx + oh, yS, zr[1]]);
      box('Fascia and soffits', [-hx - oh, y0 - 0.2, zf[0]], [hx + oh, y0 + 0.08, zf[1]]);
    }
  }
  if (GUTTERS[p.gutter]) {
    const [m, t, color] = GUTTERS[p.gutter];
    b.part('Gutter', m, color);
    const zo = hz + oh + (EAVES[p.eaves] ? EAVES[p.eaves][1] : 0);
    for (const sd of [-1, 1]) {
      const z = (a, e) => [sd * a, sd * e].sort((u, v) => u - v);
      const [a0, a1] = z(zo, zo + 0.12), [i0, i1] = z(zo, zo + t), [o0, o1] = z(zo + 0.12 - t, zo + 0.12);
      box('Gutter', [-hx - oh, y0 - 0.16, a0], [hx + oh, y0 - 0.16 + t, a1]);
      box('Gutter', [-hx - oh, y0 - 0.16 + t, i0], [hx + oh, y0 - 0.04, i1]);
      box('Gutter', [-hx - oh, y0 - 0.16 + t, o0], [hx + oh, y0 - 0.04, o1]);
    }
  }
  if (p.chimney) {
    b.part('Chimney', 'brick', undefined, ['anchored']);
    const cx = hx * 0.5;
    box('Chimney', [cx - 0.25, H, hz * 0.2], [cx + 0.25, H + half * tan + 0.6, hz * 0.2 + 0.5]);
  }

  // ---- the rooms (a storey each), the furniture in them (code until furniture files), the fire's start
  for (let k = 0; k < S; k++) {
    const f = k === 0 ? slab : k * wh + 0.022;
    const room = { x0: R2(-ix), x1: R2(ix), z0: R2(-iz), z1: R2(iz), f: R2(f) };
    layout.spaces[k === 0 ? 'downstairs' : `storey${k + 1}`] = { type: 'room', min: [room.x0, room.f, room.z0], max: [room.x1, R2((k + 1) * wh), room.z1], storey: k, use: k === 0 ? 'living room' : 'bedroom' };
    if (!p.furnished) continue;
    if (k === 0) P({ name: 'livingRoom', model: 'livingRoom', room, bed: S === 1 });
    else P({ name: k === 1 ? 'bedroom' : `bed${k + 1}`, model: k === 1 ? 'bedroom' : 'bed', room });
  }
  layout.points.fire = p.furnished
    ? { type: 'ignite', at: [R2(-ix + 1.2), R2(slab + 0.35), R2(-iz + 0.55)], radius: 0.35, materials: ['foam', 'fabric'], power: 8000, note: 'the sofa’s seat' }
    : { type: 'ignite', at: [0, 1, 0], radius: 0.4, power: 8000 };

  // ---- its weight: the volumes by material (the frame's by its kind)
  const DENS = { brick: 1800, wood: 500, concrete: 2300, pine: 500, glass: 2500, tiles: 2000, shingles: 500, steel: 7850, plastic: 1400, fabric: 300, aluminium: 2700 };
  vol[{ wood: 'wood', uPVC: 'plastic', aluminium: 'aluminium' }[p.windowFrame]] = (vol[{ wood: 'wood', uPVC: 'plastic', aluminium: 'aluminium' }[p.windowFrame]] ?? 0) + (vol.frame ?? 0);
  delete vol.frame;
  const kg = Math.round(Object.entries(vol).reduce((sum, [m, v]) => sum + v * (DENS[m] ?? 1000), 0));
  const own = ownParams(p);
  const said = `${Wd} × ${Dp} m, ${S} storey${S > 1 ? 's' : ''}, ${p.wallMaterial} walls, ${p.roofMaterial} roof`;
  return {
    b, layout, kg, hp: Math.round(kg / 20), zones: 3 * S,
    name: name ?? `House (${said})`,
    tags: ['house', 'building', p.wallMaterial, 'generated'],
    notes: `A house written by the house generator (models/houseGenerator.js, FEAT-200 HI) from its parameters (${JSON.stringify(own)}): ${said}; its parts each one sim material at its real thickness, its windows, doors, joists and rafters pieces stored once and placed by its layout. Change its parameters in the editor's House panel: a new file is written.`,
    generator: { model: 'house', params: p },
    volumes: Object.fromEntries(Object.entries(vol).map(([m, v]) => [m, Math.round(v * 1000) / 1000])),
  };
}

/** The house file of these parameters: { id, entry, files } (written by the caller). */
export async function makeHouseFile(p = {}, id = null, { name = null, old = null } = {}) {
  id ??= houseFileId(p);
  const R = houseDesign(p, name);
  const { entry, files } = await bakeBuilding(id, R, old);
  return { id, entry, files, volumes: R.volumes };
}

/** The house file of these parameters kept in memory (read as a file would be): its id. */
export async function houseFileFor(p = {}, id = null) {
  const { hasBuildingFile, registerBuildingFile } = await import('./buildingFile.js');
  id ??= houseFileId(p);
  if (hasBuildingFile(id)) return id;
  const F = await makeHouseFile(p, id);
  registerBuildingFile(id, F.entry, F.files);
  return id;
}

/**
 * The page's generator (the editor's House panel, the assistant's house tool): the file of these parameters made, kept
 * in memory and written to the project by the dev server (POST /__dev/objects, scripts/devObjects.mjs); its id.
 * → { id, saved: true | false (kept in this page only: no dev server) | 'there' (the file is there already), error? }
 */
export async function generateHouse(p = {}, { fetch: F = globalThis.fetch, endpoint = '/__dev/objects' } = {}) {
  const { hasBuildingFile, registerBuildingFile, loadBuildingFiles } = await import('./buildingFile.js');
  const id = houseFileId(p);
  if (!hasBuildingFile(id)) await loadBuildingFiles([id]).catch(() => {});
  if (hasBuildingFile(id)) return { id, saved: 'there' };
  const { entry, files } = await makeHouseFile(p, id);
  registerBuildingFile(id, entry, files);
  try {
    const r = await F(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ entry, files }) });
    return r.ok ? { id, saved: true } : { id, saved: false, error: `the dev server answered ${r.status}` };
  } catch (e) {
    return { id, saved: false, error: String(e?.message ?? e) };
  }
}
