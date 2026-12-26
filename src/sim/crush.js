import { MATERIALS, mechanics } from './materials.js';
import { F_ANCHOR, F_FALLING } from './world.js';
import { launchVoxel } from './vessels.js';
import { markDamaged } from './collapseMarks.js';
import { raiseDust } from './groundDust.js';
import { simRandom } from './rng.js';
import { tiersOf } from '../render/quality.js';
import { emit } from './events.js';
import { FAILURE, failureOf, voxelWork, sheetWork, sheetAnswer, lineStrength, isSheet, wetShare, studShareAt, studWork, cellMass } from './failure.js';

/**
 * The debris of a ram by the quality tier (render/quality.js: the presets' `debris`): `chunks`
 * rigid lumps at once at most (past it what breaks falls as flying voxels, cheaper), `perRam`
 * voxels broken out by one blow at most (the rest of its energy cracks what is left).
 */
export const DEBRIS_TIERS = tiersOf('debris');
/** The quality tier's debris budget (render/view.js setQuality; node and the tests: high's, as it was). */
export function setDebrisTier(w, level) {
  if (w) w.debrisTier = DEBRIS_TIERS[level] ? level : 'high';
}
const debrisOf = (w) => DEBRIS_TIERS[w.debrisTier ?? 'high'] ?? DEBRIS_TIERS.high;

// (the ground itself does not give: a foot comes down on it, it does not stamp a hole in the island)
const GROUND = new Set(['soil', 'quarrySand', 'grass', 'beachSand', 'sand', 'gravel', 'hillRock', 'bedrock', 'basalt', 'mud', 'tephra', 'whiteSand', 'blackSand', 'desertSand', 'pebbles', 'coral', 'sinter']);

/**
 * A great weight coming down on what is built (a dragon stamping on a roof, slamming into a
 * wall): what is within `r` of p cracks, more the nearer and the harder (`force`, ~1 for a
 * dragon's foot). Glass breaks at once; tiles, boards and thin stuff go sooner than stone.
 * What is cracked through breaks off and is knocked away from `from` (it falls: what it held
 * up loses its support and comes down too, the next support check). Returns how many broke.
 */
export function crush(sim, p, r, force, from) {
  const w = sim.world;
  let broke = 0;
  sim.forSphere(p, r, (i) => {
    const m = w.mat[i];
    if (!m) return;
    const M = MATERIALS[m];
    // (steel plate, a deck, a hull does not give under a foot: it dents, nothing breaks off)
    if (M.fluidity >= 0.95 || GROUND.has(M.name) || M.density > 5000) return;
    const [x, y, z] = w.coords(i);
    if (y <= 1) return;
    const c = w.center(x, y, z);
    const d = Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]);
    if (d > r) return;
    if (M.shatterTemp !== Infinity) {
      w.flags[i] |= F_FALLING;
      broke++;
      return;
    }
    // how much it takes: heavy, dense stuff (stone, brick) more; tiles, boards, plaster less
    const toughness = Math.max(0.35, Math.min(2.2, (M.density * w.dens[i]) / 1100));
    w.crack[i] += (force * 1.4 * (1 - d / r)) / toughness;
    if (w.crack[i] < 1) return;
    w.flags[i] &= ~F_ANCHOR;
    const v = [c[0] - from[0], 0, c[2] - from[2]];
    const l = Math.hypot(v[0], v[2]) || 1;
    const s = Math.max(1, 1.5 * w.h) + 2.5 * sim.rand(); // (clear of its own cell on a coarse grid: else it fell back into it)
    launchVoxel(w, i, [(v[0] / l) * s, -1 - sim.rand() * 2, (v[2] / l) * s]);
    broke++;
  });
  if (broke) {
    w.structureDirty = true;
    w.listDirty = true;
    w.geomVersion++;
  }
  return broke;
}

/** Its tensile (bending) strength (Pa): masonry, concrete, stone a tenth of their crushing strength, wood half (sim/failure.js failureOf). */
export function tensileOf(M) {
  return failureOf(M).tensile;
}
/**
 * The work that breaks a voxel out of what it is built into (J): its tensile strength over its
 * volume (its share of the cell: dens) × RAM_WORK (calibrated on the SUV's ram through the brick
 * wall of the test track, 14 m/s: the wall's course broken out over its bumper as before; a car at
 * 11 m/s into a concrete parapet's end breaks a corner off it). A cracked one (w.crack) takes less; a soaked
 * plasterboard less too (sim/failure.js wetShare, FEAT-363); a stud's wood in it (a stud wall's skin) more (studWork).
 */
export const RAM_WORK = FAILURE.workStrain;
export function breakWork(w, i) {
  const M = MATERIALS[w.mat[i]];
  // (and a stud's wood in it, a stud wall's skin where the gap has no voxel: WP-STUDS)
  return voxelWork(failureOf(M), w.h, Math.min(1, w.dens[i] ?? 1)) * wetShare(M, w.moist?.[i] ?? 0) + studWork(w, i);
}
/** Of what a vehicle brings into a structure (½ m v_n²), the share the structure takes (the rest its own crumple zone). */
export const RAM_SHARE = { car: 0.4, tank: 0.85, dragon: 0.55 };
/** Can it be broken out by a ram at all (not the ground, liquids, steel plate, loose sand)? */
export const rammable = (M) => !!M && !(M.fluidity >= 0.95 || GROUND.has(M.name) || M.density > 5000 || M.granular);
/**
 * Can voxel i be broken by a ram (FEAT-363 stage 2): what rammable says, and a sheet of metal too (thinner than its
 * cell: a shed's or a hangar's 1 mm steel, a door's skin; by the one rule's tough kind), but not a vehicle's own.
 */
export function rammableAt(w, i) {
  const M = MATERIALS[w.mat[i]];
  if (rammable(M)) return true;
  return !!M && M.density > 5000 && !(M.fluidity >= 0.95) && !M.granular && isSheet(w, i) && !w.carOwners?.has(w.owner[i]);
}

/**
 * A vehicle (anything heavy) rams what is built at p, pushing along n (into it, horizontal), with
 * the energy E (J) the structure takes: the voxels of the patch it presses on (width across n,
 * height, up to depth into it) are broken out nearest first, each costing its breakWork, until
 * the energy is spent; what is left of it cracks the next one (w.crack: it breaks sooner the next
 * time). What breaks comes away as rigid debris where the world has rigid bodies (lumps of up to
 * four voxels: bricks, blocks of concrete, splinters of a plank; sim.rigid.knockChunk), else as
 * flying voxels, thrown on along n at up to the ram's speed; glass bursts. The place is marked for
 * the load check (sim/collapse.js markDamaged): what it carried (a lintel, the floor above, the
 * roof) sags and comes down when what is left cannot hold it. Not the ground, liquids, steel
 * plate, the vehicles' own voxels (opts.skip: owners). → { broke, cracked, used }
 * A push straight down (n mostly vertical: a dragon falling on a roof, PLAN3 FA): the patch lies
 * flat (width along x, height along z), depth down into it; what breaks is knocked down and in.
 * A sheet met first (FEAT-363: voxels thinner than their cell, world.dens: plasterboard, a 2 cm partition, a
 * board, a pane, a sheet of metal) is punched through whole round the face's rim by the one rule (sim/failure.js
 * sheetWork, its kind's ε and band) or cracked by the share it got (→ out.sheet { work, t, rim, through, cells });
 * sheetsOnly: nothing else is broken (a man's barge). outline { width, height, up }: the rammer's whole front as a
 * sheet meets it (a car's from its bumper to its roof, up: its middle over p's), its rim the sheet's and the hole
 * its size; what is behind the sheet is still broken out by the face (the bumper's), as before.
 * Studs (WP-STUDS): a punched sheet's cells that hold a stud's wood (world.stud: a stud wall's skin where the gap has
 * no voxel) take its work too (sim/failure.js studWork), nearest the rammer's line first; where the blow has not enough
 * left such a cell is held, cracked, its place across the face in out.studHeld (m off the line; studBand: past it off
 * the line a stud is left standing, the skin torn along it, a man's shoulder's). The sheet's own cells
 * do not count against the tier's pieces a blow (debris perRam): what is behind it (the studs in the gap's own cells,
 * the far skin) is met in the same blow, not at the next contact.
 */
export function ramStructure(sim, p, n, E, { width = 1.6, height = 0.7, depth = 0.8, speed = 3, skip = null, sheetsOnly = false, outline = null, studBand = Infinity } = {}) {
  const w = sim.world;
  const out = { broke: 0, cracked: 0, used: 0 };
  if (!w?.mat || !(E > 0)) return out;
  const F = faceCells(sim, p, n, width, height, depth, skip);
  if (!F) return out;
  const { cand, f, s } = F;
  const broke = [];
  let left = E;
  // a sheet met first (a plasterboard, a 2 cm partition, a board: thinner than its cell): punched through whole
  // round the face's rim by the one rule (sim/failure.js sheetWork), or cracked by the share it got
  let sheet = null, ow = width, oh = height;
  if (isSheet(w, cand[0][1])) {
    // (the rammer's whole front against a sheet: its outline's cells of the sheet's layer, its rim)
    const O = outline && !(Math.abs(n[1] ?? 0) > 2 * Math.hypot(n[0], n[2])) ? outline : null;
    const FO = O ? faceCells(sim, [p[0], p[1] + (O.up ?? 0), p[2]], n, (ow = (O.width ?? width) + 2 * (O.margin ?? 0)), (oh = (O.height ?? height) + 2 * (O.margin ?? 0)), depth, skip, true) : null;
    sheet = sheetOf(w, FO ?? F, ow, oh, cand[0]);
    if (!FO) (ow = width), (oh = height);
  }
  if (sheet) {
    out.sheet = { work: sheet.work, t: sheet.t, rim: sheet.rim, through: false, cells: sheet.cells.length, kind: sheet.f.kind };
    if (left >= sheet.work) {
      left -= sheet.work;
      // (a pane bursts: its glass falls where it was, as a voxel of glass does)
      let held = null;
      if (sheet.f.glass) {
        for (const i of sheet.cells) w.flags[i] |= F_FALLING;
        out.broke += sheet.cells.length;
      } else {
        // (the studs in its cells, nearest the line first: broken by their work, else the cell held)
        held = new Set();
        const studded = sheet.cells.filter((i) => studShareAt(w, i) > 0).sort((a, b) => Math.abs(sheet.b.get(a)) - Math.abs(sheet.b.get(b)));
        let sw = 0;
        for (const i of studded) {
          const need = studWork(w, i) * Math.max(0, 1 - (w.crack[i] ?? 0));
          // (past studBand of the line (a man's shoulder) the skin tears along a stud it does not lean on: it stands)
          if (Math.abs(sheet.b.get(i)) > studBand) {
            held.add(i);
            (out.studHeld ??= []).push(sheet.b.get(i));
          } else if (left >= need) (left -= need), (sw += need);
          else {
            w.crack[i] = (w.crack[i] ?? 0) + left / Math.max(1e-9, need);
            sw += left;
            left = 0;
            held.add(i);
            (out.studHeld ??= []).push(sheet.b.get(i));
          }
        }
        if (studded.length) Object.assign(out.sheet, { studs: studded.length, studWork: sw, held: held.size });
        for (const i of sheet.cells) if (!held.has(i)) broke.push(i);
        if (held.size) out.cracked += held.size;
      }
      out.sheet.through = true;
      tornRound(w, held?.size ? { ...sheet, cells: sheet.cells.filter((i) => !held.has(i)) } : sheet);
    } else {
      for (const i of sheet.cells) w.crack[i] = (w.crack[i] ?? 0) + left / sheet.work;
      out.cracked += sheet.cells.length;
      left = 0;
    }
  }
  // (the tier's pieces a blow: past the sheet's own, which went whole)
  const most = debrisOf(w).perRam + (out.sheet?.through ? broke.length : 0);
  if (left > 0 && !sheetsOnly)
    for (const [, i] of cand) {
      if (sheet?.set.has(i)) continue;
      if (broke.length >= most) break;
      const M = MATERIALS[w.mat[i]];
      const glass = M.shatterTemp !== Infinity;
      const full = breakWork(w, i) * (glass ? 0.05 : 1);
      // (what it has taken already counts: work done on it by earlier blows is not lost, a push
      // that cracks it a little each tick breaks it in the end)
      const need = full * Math.max(0, 1 - (w.crack[i] ?? 0));
      if (left >= need) {
        left -= need;
        if (glass) {
          w.flags[i] |= F_FALLING;
          out.broke++;
        } else broke.push(i);
        continue;
      }
      w.crack[i] = (w.crack[i] ?? 0) + left / full;
      out.cracked++;
      left = 0;
      break;
    }
  out.used = E - left;
  landBroken(sim, out, broke, p, f, s, Math.max(width, ow), Math.max(height, oh), speed, out.sheet?.through && !sheet.f.glass ? sheet.set : null);
  return out;
}

/**
 * The cells of a sheet left round the hole punched in it (its own, beside one punched out): w.torn, what the renderer
 * draws as a torn edge (render/thinVoxels.js). Nothing of the rule reads it.
 */
function tornRound(w, sheet) {
  const N = w.mat.length, { nx, ny } = w;
  const T = (w.torn ??= new Uint8Array(N));
  const L = (w.tornCells ??= []);
  const m0 = w.mat[sheet.cells[0]];
  for (const i of sheet.cells)
    for (const d of [1, -1, nx, -nx, nx * ny, -nx * ny]) {
      const j = i + d;
      if (j >= 0 && j < N && w.mat[j] === m0 && !sheet.set.has(j) && isSheet(w, j) && !T[j]) (T[j] = 1), L.push(j);
    }
  // (the torn edge's decals follow it: render/thinVoxels.js tornDecals)
  w.tornVersion = (w.tornVersion ?? 0) + 1;
}

/** The voxels of what is built in a contact's face (width across n, height, up to depth into it), nearest first. */
function faceCells(sim, p, n, width, height, depth, skip, foot = false) {
  const w = sim.world;
  const h = w.h;
  const l0 = Math.hypot(n[0], n[2]), l = l0 || 1;
  const vert = Math.abs(n[1] ?? 0) > 2 * l0;
  const f = vert ? [0, Math.sign(n[1]), 0] : [n[0] / l, 0, n[2] / l], s = vert ? [1, 0, 0] : [-f[2], 0, f[0]];
  const u = vert ? [0, 0, 1] : [0, 1, 0];
  const R = Math.hypot(width / 2, height / 2, depth) + h;
  const cand = [];
  sim.forSphere(p, R, (i) => {
    const m = w.mat[i];
    if (!m || w.flags[i] & F_FALLING) return;
    const M = MATERIALS[m];
    if (!rammable(M) && !rammableAt(w, i)) return;
    if (skip?.has(w.owner[i])) return;
    const [x, y, z] = w.coords(i);
    // (the row on the ground is left, but not a sheet's foot under a rammer's whole front (foot): a plasterboard's
    // bottom row left standing was a kerb half a metre high on a 25 cm grid that stopped the car through it, FEAT-363)
    if (y < 1 || (y === 1 && !(foot && isSheet(w, i)))) return;
    const c = w.center(x, y, z);
    const d = [c[0] - p[0], c[1] - p[1], c[2] - p[2]];
    const a = d[0] * f[0] + d[1] * f[1] + d[2] * f[2], b = d[0] * s[0] + d[2] * s[2], e = d[1] * u[1] + d[2] * u[2];
    if (a < -h || a > depth || Math.abs(b) > width / 2 + h * 0.5 || Math.abs(e) > height / 2 + h * 0.5) return;
    cand.push([Math.max(0, a) + 0.5 * Math.abs(b) + 0.5 * Math.abs(e), i, a, b, e]);
  });
  if (!cand.length) return null;
  cand.sort((A, B) => A[0] - B[0]);
  return { cand, f, s, u };
}

/**
 * The sheet in a face (the voxels thinner than their cell in the first layer met, of its material): its thickness
 * (h · dens, their mean), its rim (rimOf: each piece of it round its own outline in the face), what it takes to punch through
 * (sim/failure.js sheetWork, less what cracks have done), its line strength (σt · t). → null when none.
 */
function sheetOf(w, F, width, height, first = F.cand[0]) {
  const h = w.h;
  const [, i0, a0] = first;
  const m0 = w.mat[i0];
  const cells = [], across = new Map(), up = new Map();
  let t = 0, crack = 0;
  const M0 = MATERIALS[m0];
  for (const [, i, a, b, e] of F.cand) {
    if (w.mat[i] !== m0 || !isSheet(w, i) || Math.abs(a - a0) > h * 0.5) continue;
    cells.push(i);
    across.set(i, b);
    t += h * Math.min(1, w.dens[i] ?? 1);
    // (cracked, and soaked: a wet plasterboard weaker, sim/failure.js wetShare)
    crack += 1 - Math.max(0, 1 - Math.min(1, w.crack[i] ?? 0)) * wetShare(M0, w.moist?.[i] ?? 0);
    up.set(i, e);
  }
  if (!cells.length) return null;
  t /= cells.length;
  crack /= cells.length;
  const fl = failureOf(M0);
  const rim = rimOf(w, cells, across, up, F, width, height);
  const weak = Math.max(0, 1 - crack);
  return { cells, set: new Set(cells), b: across, t, rim, f: fl, work: sheetWork(fl, t, rim) * weak, strength: lineStrength(fl, t) * weak };
}

/**
 * A sheet's rim in a face (WP-STUDS2): each piece of it (its cells joined in its plane; a wall punched before leaves the
 * strips between its holes, a held stud's column) round its own outline, no wider than the face, and no longer than
 * where it holds on to something (its edges against a hole cost nothing to tear). A whole sheet is one piece held all
 * round: the face's rim as before.
 */
const NEARS = new Map();
const NEAR = (nx, ny) => {
  const key = nx * 1e6 + ny;
  let L = NEARS.get(key);
  if (!L) {
    L = [];
    for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy || dz) L.push(dx + nx * (dy + ny * dz));
    NEARS.set(key, L);
  }
  return L;
};
function rimOf(w, cells, across, up, F, width, height) {
  const h = w.h, { nx, ny } = w;
  const set = new Set(cells);
  // (its plane's two axes: across the push and up, or x and z under a push from above)
  const f = F.f;
  const steps = f[1] ? [1, nx * ny] : Math.abs(f[0]) >= Math.abs(f[2]) ? [nx * ny, nx] : [1, nx];
  const N = w.mat.length;
  const seen = new Set();
  let rim = 0;
  for (const c0 of cells) {
    if (seen.has(c0)) continue;
    seen.add(c0);
    const piece = [c0];
    let held = 0, b0 = Infinity, b1 = -Infinity, e0 = Infinity, e1 = -Infinity;
    for (let k = 0; k < piece.length; k++) {
      const i = piece[k];
      const b = across.get(i), e = up.get(i);
      b0 = Math.min(b0, b), b1 = Math.max(b1, b), e0 = Math.min(e0, e), e1 = Math.max(e1, e);
      // (held: its edges in its plane against something standing, not in the face's sheet)
      for (const st of steps)
        for (const d of [st, -st]) {
          const j = i + d;
          if (j >= 0 && j < N && !set.has(j) && w.mat[j] && !(w.flags[j] & F_FALLING)) held++;
        }
      // (joined: any cell of it round this one, corners too: a wall at a slant is a staircase of cells, one piece)
      for (const d of NEAR(nx, ny)) {
        const j = i + d;
        if (set.has(j) && !seen.has(j)) seen.add(j), piece.push(j);
      }
    }
    rim += Math.min(2 * (Math.min(width, b1 - b0 + h) + Math.min(height, e1 - e0 + h)), held * h);
  }
  return rim;
}

/** What a ram or a push broke: its dust, its pieces thrown on, the place marked for the load check. */
function landBroken(sim, out, broke, p, f, s, width, height, speed, ahead = null) {
  const w = sim.world;
  const h = w.h;
  out.broke += broke.length;
  if (broke.length) {
    // the dust of it (mortar, brick and concrete dust, plaster, splinters' fines): a little of what broke,
    // its colour, into the shared dust volume (sim/groundDust.js)
    let kg = 0;
    const col = [0, 0, 0];
    for (const i of broke) {
      const M = MATERIALS[w.mat[i]];
      // (a stud's wood in it too: sim/failure.js cellMass, WP-STUDS2)
      const m = cellMass(w, i);
      kg += m;
      for (let k = 0; k < 3; k++) col[k] += (M.color?.[k] ?? 0.5) * m;
    }
    if (kg > 0) raiseDust(w, [p[0] + f[0] * 0.3, p[1], p[2] + f[2] * 0.3], Math.min(3, kg * 0.004), { color: col.map((x) => x / kg), v: [f[0] * speed * 0.3, 0.8, f[2] * speed * 0.3], r: Math.max(0.5, width * 0.5) });
    throwOut(sim, broke, f, s, speed, ahead);
  }
  if (out.broke || out.cracked) {
    markDamaged(w, p.slice(), Math.max(width, height) / 2 + h);
    w.structureDirty = true;
    w.listDirty = true;
    w.geomVersion++;
  }
}

/**
 * A force F (N) pressed on what is built at p along n over a face (width × height): a sheet there (thinner than its
 * cell) holds or is punched through by the one rule's line load (sim/failure.js sheetAnswer: F over the face's rim
 * against σt · t), as a cloth is (sim/rigForceSinks.js rigTear). Thick things are not broken by a steady push here
 * (ramStructure by energy, sim/tankCrush.js by bending). → { tears, q, strength, over, broke, sheet }
 */
export function pressSheet(sim, p, n, F, { width = 0.4, height = 0.5, depth = 0.4, speed = 1, skip = null } = {}) {
  const w = sim.world;
  const out = { tears: false, q: 0, strength: Infinity, over: 0, broke: 0, cracked: 0, sheet: false };
  if (!w?.mat || !(F > 0)) return out;
  const Fc = faceCells(sim, p, n, width, height, depth, skip);
  if (!Fc || !isSheet(w, Fc.cand[0][1])) return out;
  const S = sheetOf(w, Fc, width, height);
  if (!S) return out;
  Object.assign(out, sheetAnswer(F, S.rim, S.strength), { sheet: true });
  if (out.tears && S.f.glass) {
    // (a pane pressed past its strength bursts: its glass falls where it was)
    for (const i of S.cells) w.flags[i] |= F_FALLING;
    out.broke += S.cells.length;
    landBroken(sim, out, [], p, Fc.f, Fc.s, width, height, speed);
  } else if (out.tears) landBroken(sim, out, S.cells, p, Fc.f, Fc.s, width, height, speed);
  return out;
}

/**
 * A man running (or walking) into a wall (FEAT-363): m (his p, mass), dir [x, z] his heading, v (m/s). A sheet
 * wall in front of his chest (plasterboard, a 2 cm plaster partition, a board) takes `body.share` of his ½ m v²:
 * enough for the one rule's punch-through work round his outline (failure.json body: 0.5 × 1.7 m), and he is
 * through, a hole about his size, its pieces and dust falling, his speed what the wall's work leaves him
 * (√(v² − 2 W / m)); not enough, it cracks and he is stopped. A thick wall (a voxel filled) stops him whole.
 * → null (nothing within reach), or { through, sheet, v, used, broke, material }
 */
export function bargeThrough(sim, m, dir, v, o = {}) {
  const w = sim.world;
  const B = FAILURE.body;
  const h = w.h;
  const l = Math.hypot(dir[0], dir[1]) || 1;
  const n = [dir[0] / l, 0, dir[1] / l];
  const y = m.p[1] + (o.height ?? B.height) / 2 + 0.05;
  const { hit, at } = wallAt(w, m.p, n, o.reach ?? B.reach);
  if (hit < 0) return null;
  const material = MATERIALS[w.mat[hit]].name;
  if (!isSheet(w, hit) || !rammableAt(w, hit)) return { through: false, sheet: false, v: 0, used: 0, broke: 0, material };
  const mass = o.mass ?? m.mass ?? B.mass;
  const E = B.share * 0.5 * mass * v * v;
  const q = [m.p[0] + n[0] * Math.max(0, at - h * 0.5), y, m.p[2] + n[2] * Math.max(0, at - h * 0.5)];
  const m0 = w.mat[hit];
  const r = ramStructure(sim, q, n, E, { width: o.width ?? B.width, height: o.height ?? B.height, depth: h * 1.5, speed: v, sheetsOnly: true, studBand: FAILURE.studWall.shoulder / 2 });
  // (a stud behind the skin he punched, in his shoulder's way: it stops him, the skin holed; FEAT-363 stage 4; or one
  // in the skin's own cells, where the gap has no voxel, that his blow did not break: WP-STUDS)
  const inSkin = r.studHeld?.some((b) => Math.abs(b) <= FAILURE.studWall.shoulder / 2) ? hit : -1;
  const stud = r.sheet?.through ? (inSkin >= 0 ? inSkin : studBehind(w, m.p, n, at, m0)) : -1;
  const through = !!r.sheet?.through && stud < 0;
  const vOut = through ? Math.sqrt(Math.max(0, v * v - (2 * r.used) / mass)) : 0;
  const name = through ? `Through the ${material} wall` : stud >= 0 ? `Stopped by a stud behind the ${material}` : `Stopped by the ${material} wall`;
  emit(w, { type: 'wallBroken', pos: q, time: w.time, by: m.name ?? null, material, through, v, vOut, work: r.sheet?.work ?? 0, ...(stud >= 0 ? { stud: true } : {}), name });
  return { through, sheet: true, v: vOut, used: r.used, broke: r.broke, material, work: r.sheet?.work ?? 0, stud: stud >= 0 };
}

/**
 * A stud behind a skin a man has punched (from his feet p along n, the skin at `at` m, its material m0): a voxel within
 * failure.json studWall.shoulder of his line and studWall.behind m behind the skin, at his chest, that is not more of a
 * skin like it (a thick voxel, or a sheet of something else: a timber stud). → its voxel, or -1.
 */
function studBehind(w, p, n, at, m0) {
  const SW = FAILURE.studWall, h = w.h, s = [-n[2], n[0]];
  for (let d = at + h * 0.5; d <= at + SW.behind; d += h * 0.5)
    for (let b = -SW.shoulder / 2; b <= SW.shoulder / 2 + 1e-9; b += h * 0.5)
      for (const up of [1.0, 1.4]) {
        const j = w.voxelAt(p[0] + n[0] * d + s[0] * b, p[1] + up, p[2] + n[2] * d + s[1] * b);
        if (j < 0 || !w.mat[j] || w.flags[j] & F_FALLING || MATERIALS[w.mat[j]].fluidity >= 0.95) continue;
        if (w.mat[j] === m0 && isSheet(w, j)) continue;
        return j;
      }
  return -1;
}

/** The first voxel built in front of a man's chest (from his feet p along n, up to reach m): { hit (-1: none), at (m) }. */
function wallAt(w, p, n, reach) {
  const h = w.h;
  for (let d = 0; d <= reach; d += h * 0.5) {
    const i = w.voxelAt(p[0] + n[0] * d, p[1] + 1.2, p[2] + n[2] * d);
    if (i >= 0 && w.mat[i] && !(w.flags[i] & F_FALLING) && MATERIALS[w.mat[i]].fluidity < 0.95) return { hit: i, at: d };
  }
  return { hit: -1, at: 0 };
}

/**
 * A thin wall a man could shoulder in front of his chest (from his feet p along dir [x, z], within reach m): its
 * voxel, or -1 (nothing there, or a thick wall, a door, cloth: those are the planner's, the doors' and sim/clothCut.js's).
 */
export function sheetAhead(w, p, dir, reach = FAILURE.body.reach) {
  const l = Math.hypot(dir[0], dir[1]) || 1;
  const { hit } = wallAt(w, p, [dir[0] / l, 0, dir[1] / l], reach);
  if (hit < 0 || !isSheet(w, hit) || !rammableAt(w, hit) || w.doorTag?.[hit] || mechanics(MATERIALS[w.mat[hit]].name).shape === 'soft') return -1;
  return hit;
}

/**
 * A man (the AI's, the player: m { p, mass, name }) whose step along dir [x, z] at v m/s is blocked (FEAT-363 stage 2):
 * running (v ≥ failure.json body.bargeSpeed) he shoulders a thin wall there by the one rule (bargeThrough), at most
 * once in body.bargeEvery s (the work done counts the next time); walking he never tries (he stops, or goes round).
 * Through, he keeps the speed the wall left him for body.slowFor s (bargeSlowK). → bargeThrough's answer, or null.
 */
export function bargeBlocked(sim, m, dir, v, o = {}) {
  const B = FAILURE.body;
  const w = sim.world;
  if (!(v >= B.bargeSpeed) || !w?.mat) return null;
  const now = w.time ?? 0;
  if (m.bargeAt != null && now - m.bargeAt < B.bargeEvery && now >= m.bargeAt) return null;
  m.bargeAt = now;
  const r = bargeThrough(sim, m, dir, v, o);
  if (r?.through) m.bargeSlow = { k: Math.max(0.1, r.v / v), until: now + B.slowFor };
  return r;
}
/** The share of his pace a man keeps just after barging through a wall (1 when he has not). */
export const bargeSlowK = (m, now) => (m.bargeSlow && now < m.bargeSlow.until ? m.bargeSlow.k : 1);

/**
 * Could a man (mass kg) running at v break through voxel i by the rule (a sheet he can punch round his outline with
 * body.share of ½ m v²)? The AI plans its runs through such walls (ai/enemies.js path, its runs: a flight).
 */
export function canBarge(w, i, mass = FAILURE.body.mass, v = 0) {
  if (i < 0 || !w.mat[i] || !isSheet(w, i) || !rammableAt(w, i)) return false;
  const B = FAILURE.body;
  const t = w.h * Math.min(1, w.dens[i] ?? 1);
  const M = MATERIALS[w.mat[i]];
  const W = sheetWork(failureOf(M), t, 2 * (B.width + B.height)) * Math.max(0, 1 - (w.crack[i] ?? 0)) * wetShare(M, w.moist?.[i] ?? 0);
  return B.share * 0.5 * mass * v * v >= W;
}

/**
 * The voxels broken out (cells) thrown on along f (s across it): lumps of rigid debris, or flying voxels. ahead: the
 * cells of a sheet punched through, pushed on ahead of what went through it (faster than it: a car's front, a man's
 * shoulder), not left in its way to fall back into the hole.
 */
const AHEAD = FAILURE.sheet.piecesAhead;
function throwOut(sim, cells, f, s, speed, ahead = null) {
  const w = sim.world;
  const rnd = () => sim.rand?.() ?? simRandom();
  // (at least far enough to clear the cell it came from: on a coarse grid (the armour range's 1 m)
  // a brick knocked out at a walking pace fell back into its own cell, the wall's piece gone for a
  // moment and back again)
  const vMin = 2 + 2.5 * w.h;
  const vel = (i) => {
    const k = Math.max(vMin, speed) * (ahead?.has(i) ? AHEAD[0] + (AHEAD[1] - AHEAD[0]) * rnd() : 0.45 + 0.5 * rnd()), q = (rnd() - 0.5) * speed * 0.35;
    // (knocked down and in, by a push from above: no hop up first)
    if (f[1]) return [s[0] * q, f[1] * k * 0.5, (rnd() - 0.5) * speed * 0.35];
    return [f[0] * k + s[0] * q, 0.4 + rnd() * 1.2, f[2] * k + s[2] * q];
  };
  for (const i of cells) w.flags[i] &= ~F_ANCHOR;
  const RB = sim.rigid;
  const cap = debrisOf(w).chunks;
  if (!RB?.knockChunk || (RB.chunks?.length ?? 0) > cap) {
    for (const i of cells) launchVoxel(w, i, vel(i));
    return;
  }
  // (lumps: up to four face neighbours broken together, as bricks and blocks come away)
  const set = new Set(cells);
  const { nx, ny } = w;
  const steps = [1, -1, nx, -nx, nx * ny, -nx * ny];
  for (const i of cells) {
    if (!set.has(i)) continue;
    set.delete(i);
    const lump = [i];
    for (let k = 0; k < lump.length && lump.length < 4; k++)
      for (const d of steps) {
        const j = lump[k] + d;
        if (lump.length < 4 && set.has(j)) {
          set.delete(j);
          lump.push(j);
        }
      }
    const v = vel(i);
    // (past the tier's lumps at once: the rest of this blow as flying voxels, PLAN3 FA)
    if ((RB.chunks?.length ?? 0) >= cap) {
      for (const j of lump) launchVoxel(w, j, v);
      continue;
    }
    RB.knockChunk(lump, v, [(rnd() - 0.5) * 3, (rnd() - 0.5) * 3, (rnd() - 0.5) * 3]);
  }
}
