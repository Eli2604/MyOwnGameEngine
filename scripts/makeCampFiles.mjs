/**
 * The drone camp's bastions and tents as library objects (FEAT-200, WP-E; the user's decision of 2026-12-23: modelled
 * replacements, looking like the real thing, not the smoothed voxels of boxes the camp had), made here from numbers
 * (no old code to match: models/droneCamp.js laid soil boxes and canvas slabs as prims):
 *
 *   props/military/hesco-bastion   one cell of a HESCO MIL 1 bastion (1.06 × 1.37 × 1.06 m): its welded-mesh cage
 *                                  (galvanised wires every 0.23 m, a coil hinge at each corner), its geotextile liner
 *                                  bulging between the wires, the earth fill's top; its voxels the fill (soil, anchored)
 *   props/military/tent-command    the command tent (6 × 5 m, walls 1.9 m, ridge 3.0 m), a frame tent: its canvas walls
 *                                  and roof sagging between the frame's arches, its sod cloth, the east (+x) end open
 *                                  under the rolled-up door, mesh windows in the side walls, the aluminium frame (legs,
 *                                  rafters, ridge pole) inside, guy ropes to stakes; its voxels the canvas (fabric, thin)
 *   props/military/tent-crew       a crew tent (5 × 3.6 m) the same, its door end closed (the door's seam and its flap)
 *
 * Each part either drawn (tag `drawn` and its look: render/villageDrawing.js draws it, instanced, over the camp's
 * voxels) or voxels only (tag `hidden`: what the sim burns and blows away). The camp (models/droneCamp.js) lays them
 * by its layout (its ring of bastions round its gate, its tents) and the village drawing ties each copy to its voxels.
 *
 *   node scripts/makeCampFiles.mjs [ids…]    write them (all, or the ids named)
 *   node scripts/makeCampFiles.mjs --check   read them back: their parts, voxels of each at 0.1 and 0.5 m, the drawn parts' sizes
 */
import * as THREE from 'three';
import { execFileSync } from 'node:child_process';
import { ROOT } from './creatureFigures/lib.mjs';
import { Building, bakeBuilding, materialColor } from '../src/models/buildingDesign.js';
import { writeObject } from './devObjects.mjs';

export const BASTION_FILE = 'props/military/hesco-bastion';
export const COMMAND_TENT_FILE = 'props/military/tent-command';
export const CREW_TENT_FILE = 'props/military/tent-crew';

const r4 = (v) => Math.round(v * 1e4) / 1e4;

/* ---------------------------------------------------------------- geometry helpers */

/** A surface f(u, v) (u, v in 0..1) as a closed slab `t` thick (its back moved by -t along its normal): → a geometry. */
function slab(f, nu, nv, t) {
  const P = [], N = [];
  const e = 1e-4;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv;
      const p = new THREE.Vector3(...f(u, v));
      const du = new THREE.Vector3(...f(Math.min(1, u + e), v)).sub(new THREE.Vector3(...f(Math.max(0, u - e), v)));
      const dv = new THREE.Vector3(...f(u, Math.min(1, v + e))).sub(new THREE.Vector3(...f(u, Math.max(0, v - e))));
      P.push(p);
      N.push(du.cross(dv).normalize());
    }
  const at = (i, j) => j * (nu + 1) + i;
  const front = P, back = P.map((p, k) => p.clone().addScaledVector(N[k], -t));
  const pos = [];
  const tri = (a, b, c) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
      tri(front[a], front[b], front[c]), tri(front[a], front[c], front[d]);
      tri(back[a], back[c], back[b]), tri(back[a], back[d], back[c]);
    }
  // its edges closed
  const edge = (list) => {
    for (let k = 0; k + 1 < list.length; k++) {
      const a = list[k], b = list[k + 1];
      tri(front[a], back[a], back[b]), tri(front[a], back[b], front[b]);
    }
  };
  edge([...Array(nu + 1)].map((_, i) => at(i, 0)).reverse());
  edge([...Array(nv + 1)].map((_, j) => at(nu, j)).reverse());
  edge([...Array(nu + 1)].map((_, i) => at(i, nv)));
  edge([...Array(nv + 1)].map((_, j) => at(0, j)));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/** A bar (a square section `w` across) from a to b. */
function bar(a, b, w) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const g = new THREE.BoxGeometry(w, d.length(), w);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return g;
}

/** A round rod r across from a to b, n sides (open: no end caps). */
function rod(a, b, r, n = 6, open = false) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const g = new THREE.CylinderGeometry(r, r, d.length(), n, 1, open);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return g;
}

/** A drawn part: its name, its look (render/villageDrawing.js PALETTE key), its sim material (for the Objects module), its tint. */
function drawn(b, tints, name, look, material, tint) {
  b.part(name, material, undefined, ['drawn', `look:${look}`]);
  tints[name] = tint;
  // (as made: a drawn part need not be closed, its faces already outward; not turned by Building's mesh)
  return (geo) => {
    const P = b.parts.get(name);
    P.g.add(new THREE.Mesh(geo.index ? geo.toNonIndexed() : geo, P.mat));
  };
}

/** A surface f(u, v) one-sided, its faces turned away from `centre` (a convex shape's: a liner's, a heap's top). */
function sheet(f, nu, nv, centre) {
  const pos = [];
  const c = new THREE.Vector3(...centre);
  const p = (u, v) => new THREE.Vector3(...f(u, v));
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = p(i / nu, j / nv), b = p((i + 1) / nu, j / nv), cc = p((i + 1) / nu, (j + 1) / nv), d = p(i / nu, (j + 1) / nv);
      for (const [x, y, z] of [[a, b, cc], [a, cc, d]]) {
        const n = new THREE.Vector3().subVectors(y, x).cross(new THREE.Vector3().subVectors(z, x));
        const m = new THREE.Vector3().add(x).add(y).add(z).divideScalar(3).sub(c);
        for (const q of n.dot(m) >= 0 ? [x, y, z] : [x, z, y]) pos.push(q.x, q.y, q.z);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/* ---------------------------------------------------------------- the bastion */

const HESCO = { W: 1.06, H: 1.37, grid: 5, rows: 6, wire: 0.007, out: 0.045, bulge: 0.035 };

export function bastionDesign() {
  const { W, H } = HESCO;
  const b = Building(), tints = {};
  const h = W / 2;
  // the liner: four sides bulging out between the cage's wires (most at mid height, held at the corners)
  const liner = drawn(b, tints, 'Liner', 'sack', 'fabric', [1.0, 0.94, 0.78]);
  for (let s = 0; s < 4; s++) {
    const a = (s * Math.PI) / 2;
    const c = Math.cos(a), sn = Math.sin(a);
    // (face s: its outward normal (c, sn) in x-z; u along it, v up)
    liner(
      sheet(
        (u, v) => {
          const x = (u - 0.5) * (W - 0.02);
          const y = 0.02 + v * (H - 0.05);
          const out = h - 0.012 + HESCO.bulge * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, 0.15 + v * 0.95));
          return [c * out - sn * x, y, sn * out + c * x];
        },
        6,
        4,
        [0, H / 2, 0],
      ),
    );
  }
  // the fill's top: earth heaped a little, 5 cm under the rim
  drawn(b, tints, 'Fill top', 'soil', 'soil', [0.95, 0.88, 0.72])(
    sheet((u, v) => [(u - 0.5) * (W - 0.03), H - 0.06 + 0.035 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v), (0.5 - v) * (W - 0.03)], 4, 4, [0, 0, 0]),
  );
  // the cage: welded wires on each face (verticals and rows), just outside the liner's bulge
  const cage = drawn(b, tints, 'Mesh', 'steel', 'steel', [0.92, 0.93, 0.9]);
  const o = h + HESCO.out;
  for (let s = 0; s < 4; s++) {
    const a = (s * Math.PI) / 2;
    const c = Math.cos(a), sn = Math.sin(a);
    const P = (x, y) => [c * o - sn * x, y, sn * o + c * x];
    for (let k = 1; k < HESCO.grid; k++) {
      const x = -o + (2 * o * k) / HESCO.grid;
      cage(rod(P(x, 0.0), P(x, H), HESCO.wire / 2, 3, true));
    }
    for (let k = 0; k < HESCO.rows; k++) {
      const y = 0.03 + ((H - 0.05) * k) / (HESCO.rows - 1);
      cage(rod(P(-o, y), P(o, y), HESCO.wire / 2, 3, true));
    }
  }
  // the coil hinges at the corners (each cell's join to the next)
  const coil = drawn(b, tints, 'Coils', 'steel', 'steel', [0.8, 0.8, 0.78]);
  for (const [x, z] of [[o, o], [-o, o], [-o, -o], [o, -o]]) coil(rod([x, 0, z], [x, H, z], 0.012, 5, true));
  // its voxels: the earth fill (anchored: it never falls)
  b.part('Fill (voxels)', 'soil', [0.7, 0.62, 0.46], ['hidden', 'anchored', 'vary:0.06']);
  b.box('Fill (voxels)', [-0.5, 0, -0.5], [0.5, H - 0.04, 0.5]);
  return {
    b, tints, kg: 2200, hp: 400, zones: 1, levels: false, name: 'HESCO bastion (one cell)', kind: 'thing', category: 'Props',
    tags: ['bastion', 'hesco', 'military', 'camp', 'wall', 'prop'],
    notes: 'One cell of a HESCO MIL 1 bastion (1.06 × 1.37 × 1.06 m), the drone camp’s ring (models/droneCamp.js lays them round its gate; FEAT-200, WP-E): a galvanised welded-mesh cage (wires every 0.23 m, a coil hinge at each corner), its geotextile liner bulging between the wires, the earth fill’s top heaped a little under the rim. Drawn over its voxels (render/villageDrawing.js, instanced); its voxels the fill (soil, anchored). Made by scripts/makeCampFiles.mjs.',
  };
}

/* ---------------------------------------------------------------- the tents */

const TENT = { wall: 1.9, rise: 1.1, eave: 0.14, bay: 1.5, canvas: 0.0015, sag: 0.03 };

/** A frame tent L long (its ridge along x) and D wide; open: its +x end open under the rolled-up door. */
export function tentDesign(L, D, open) {
  const b = Building(), tints = {};
  const { wall: WH, rise: RH, eave: E } = TENT;
  const n = Math.max(2, Math.round(L / TENT.bay));
  const archX = [...Array(n + 1)].map((_, k) => -L / 2 + (L * k) / n);
  // (how far the canvas sags between two arches at x: 0 on an arch, 1 half way)
  const between = (x) => Math.sin(Math.PI * (((x + L / 2) / (L / n)) % 1)) ** 2;
  const OLIVE = [0.6, 0.72, 0.56];
  const canvas = drawn(b, tints, 'Canvas', 'cloth', 'fabric', OLIVE);
  // the side walls (z = ±D/2): drawn in towards the middle between the arches, the sod cloth flared out at the foot
  for (const side of [-1, 1]) {
    canvas(
      slab(
        (u, v) => {
          const x = (side > 0 ? 1 - u : u) * L - L / 2;
          const y = v * WH;
          const z = D / 2 - TENT.sag * between(x) * Math.sin(Math.PI * Math.min(1, v * 1.05)) + 0.09 * Math.max(0, 1 - y / 0.22);
          return [x, y, side * z];
        },
        n * 4,
        5,
        0.008,
      ),
    );
  }
  // the roof: two slopes from the eaves (out past the walls) to the ridge, sagging between the arches
  const half = D / 2 + E, slope = Math.hypot(half, RH);
  for (const side of [-1, 1]) {
    canvas(
      slab(
        (u, v) => {
          const x = (side > 0 ? u : 1 - u) * (L + 0.24) - L / 2 - 0.12;
          const s = v; // (0 at the eave, 1 at the ridge)
          const dip = 0.035 * between(Math.max(-L / 2, Math.min(L / 2, x))) * Math.sin(Math.PI * s);
          const y = WH - (E * RH) / half + s * (RH + (E * RH) / half) - dip * (half / slope);
          const z = side * (half * (1 - s)) - side * dip * (RH / slope) * 0.2;
          return [x, y, z];
        },
        n * 4,
        4,
        0.008,
      ),
    );
  }
  // the gable ends: the closed one whole; an open one only above the door and either side of it
  const gableY = (z) => WH + RH * (1 - Math.abs(z) / (D / 2));
  const DOOR = { half: Math.min(1.2, D / 2 - 0.5), top: 2.0 };
  for (const end of [-1, 1]) {
    const x0 = end * (L / 2);
    const panel = (z0, z1, yb) =>
      canvas(
        slab(
          (u, v) => {
            const z = end > 0 ? z0 + u * (z1 - z0) : z1 - u * (z1 - z0);
            const top = gableY(z) - 0.01;
            const y = yb(z) + v * (top - yb(z));
            return [x0 - end * TENT.sag * 0.6 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v), y, z];
          },
          8,
          6,
          0.008,
        ),
      );
    if (open && end > 0) {
      panel(-D / 2, -DOOR.half, () => 0);
      panel(DOOR.half, D / 2, () => 0);
      panel(-DOOR.half, DOOR.half, () => DOOR.top);
    } else panel(-D / 2, D / 2, () => 0);
  }
  const dark = drawn(b, tints, 'Door', 'cloth', 'fabric', [0.48, 0.58, 0.44]);
  if (open) {
    // the door rolled up over the opening, its ties
    dark(rod([L / 2 + 0.08, DOOR.top + 0.06, -DOOR.half], [L / 2 + 0.08, DOOR.top + 0.06, DOOR.half], 0.08, 10));
    for (const z of [-DOOR.half * 0.6, DOOR.half * 0.6]) dark(bar([L / 2 + 0.17, DOOR.top - 0.02, z], [L / 2 + 0.17, DOOR.top + 0.14, z], 0.025));
  } else {
    // the closed door: its flap (a panel a shade darker, just proud of the end) and its seam down the middle
    dark(slab((u, v) => [L / 2 + 0.012, 0.03 + v * (DOOR.top - 0.03), -0.75 + 1.5 * u], 4, 4, 0.006));
    dark(bar([L / 2 + 0.03, 0.03, 0], [L / 2 + 0.03, DOOR.top, 0], 0.03));
  }
  // windows of insect mesh in the side walls, two a side
  const win = drawn(b, tints, 'Windows', 'net', 'fabric', [0.35, 0.38, 0.34]);
  for (const side of [-1, 1])
    for (const k of [-1, 1]) {
      const xc = k * L * 0.25;
      win(slab((u, v) => [xc - 0.35 + 0.7 * u, 1.15 + 0.45 * v, side * (D / 2 - TENT.sag * between(xc - 0.35 + 0.7 * u) * 0.9 + 0.012)], 4, 2, 0.004));
    }
  // the frame: an arch at each bay (two legs, two rafters), the ridge pole
  const frame = drawn(b, tints, 'Frame', 'aluminium', 'aluminium', [1, 1, 1]);
  const inset = 0.06;
  for (const x of archX) {
    for (const side of [-1, 1]) {
      frame(rod([x, 0, side * (D / 2 - inset)], [x, WH - 0.02, side * (D / 2 - inset)], 0.022, 6, true));
      frame(rod([x, WH - 0.02, side * (D / 2 - inset)], [x, WH + RH - inset * 1.3, 0], 0.022, 6, true));
    }
  }
  frame(rod([-L / 2, WH + RH - inset * 1.3, 0], [L / 2, WH + RH - inset * 1.3, 0], 0.025, 6, true));
  // guy ropes from the eaves to stakes (the inner arches: the corners are held by the frame), the stakes
  const rope = drawn(b, tints, 'Guy ropes', 'rope', 'fabric', [0.9, 0.86, 0.72]);
  const stake = drawn(b, tints, 'Stakes', 'steel', 'steel', [0.5, 0.5, 0.48]);
  for (const x of archX.slice(1, -1))
    for (const side of [-1, 1]) {
      const top = [x, WH + 0.02, side * (half - 0.04)], foot = [x, 0.06, side * (half + 0.55)];
      rope(rod(top, foot, 0.006, 3, true));
      stake(bar([x, -0.02, side * (half + 0.56)], [x, 0.09, side * (half + 0.57)], 0.03));
    }
  // its voxels: the canvas at its thickness (fabric: it burns, a blast tears it), a little inside the drawn canvas
  const t = TENT.canvas;
  b.part('Canvas (voxels)', 'fabric', [0.36, 0.4, 0.28], ['hidden', 'moisture:0.08']);
  const iw = D / 2 - 0.05;
  for (const side of [-1, 1]) b.box('Canvas (voxels)', [-L / 2, 0, side > 0 ? iw - t : -iw], [L / 2, WH, side > 0 ? iw : -iw + t]);
  for (const end of [-1, 1]) {
    if (open && end > 0) continue;
    const xe = end * (L / 2 - 0.05);
    b.box('Canvas (voxels)', [end > 0 ? xe - t : xe, 0, -iw], [end > 0 ? xe : xe + t, WH, iw]);
    const sh = new THREE.Shape([new THREE.Vector2(-iw, WH), new THREE.Vector2(iw, WH), new THREE.Vector2(0, WH + RH - 0.05)]);
    b.mesh('Canvas (voxels)', new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false }).rotateY(Math.PI / 2).translate(end > 0 ? xe - t : xe, 0, 0));
  }
  b.gable('Canvas (voxels)', -L / 2 - 0.1, L / 2 + 0.1, WH - (E * RH) / half - 0.04, half, RH + (E * RH) / half, t);
  const name = open ? 'Command tent' : 'Crew tent';
  return {
    b, tints, kg: Math.round(L * D * 4), hp: 60, zones: 1, levels: false, name: `${name} (${L} × ${D} m)`, kind: 'thing', category: 'Props',
    tags: ['tent', 'military', 'camp', 'canvas', 'prop', ...(open ? ['command'] : ['crew'])],
    notes: `The drone camp’s ${name.toLowerCase()} (models/droneCamp.js lays it; FEAT-200, WP-E): a frame tent ${L} × ${D} m, its walls ${WH} m and its ridge ${WH + RH} m, olive canvas sagging between the aluminium frame’s ${n + 1} arches, a sod cloth at the foot, two mesh windows a side, ${open ? 'its east (+x) end open under the rolled-up door' : 'its door at the east (+x) end closed'}, guy ropes to stakes. Drawn over its voxels (render/villageDrawing.js, instanced); its voxels the canvas at its thickness (fabric, 1.5 mm: it burns, a blast tears it). Made by scripts/makeCampFiles.mjs.`,
  };
}

/* ---------------------------------------------------------------- the camp's small pieces (WP-E, the user's "yes" of 2026-12-23) */

// (the old prims of models/droneCamp.js, each piece's voxels the same boxes and cylinders in its own frame: its foot's
// middle at 0; a thin steel part (the code's `thin(0.004)`: 4 mm of steel in a voxel) now a 4 mm plate or tube, which
// models/meshVoxels.js gives its share of a voxel as the code did)
export const DESK_FILE = 'props/military/ops-desk';
export const PAD_FILE = 'props/military/launch-pad';
export const JAMMER_FILE = 'props/military/jammer-case';
export const PANEL_FILE = 'props/military/power-panel';
export const MAST_FOOT_FILE = 'props/military/mast-foot';
export const LAMP_POLE_FILE = 'props/military/lamp-pole';
export const SANDBAGS_FILE = 'props/military/sandbag-wall';

const STEEL_SHEET = 0.004;
const boxGeo = (min, max) => new THREE.BoxGeometry(max[0] - min[0], max[1] - min[1], max[2] - min[2]).translate((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
/** A tube from y0 to y1, r across outside, its wall w thick (closed: an annulus extruded). */
function tube(r, w, y0, y1, n = 16) {
  const s = new THREE.Shape();
  s.absarc(0, 0, r, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, r - w, 0, Math.PI * 2, true);
  s.holes.push(hole);
  return new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false, curveSegments: n }).rotateX(-Math.PI / 2).translate(0, y0, 0);
}
/**
 * A piece stood on its base and centred across (as the bake would), and where its maker's origin (the old prim's foot,
 * its x-z middle: where the camp puts it) is then: its layout's point `origin` (models/droneCamp.js lays the piece by it).
 */
function stood(b) {
  b.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(b.root);
  const d = [-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2].map(r4);
  b.root.traverse((o) => o.isMesh && o.geometry.translate(...d));
  return { points: { origin: { type: 'origin', at: d } } };
}
const piece = (b, tints, name, kg, notes, tags, extra = {}) => ({ layout: stood(b), b, tints, kg, hp: 80, zones: 1, levels: false, name, kind: 'thing', category: 'Props', tags: ['military', 'camp', 'prop', ...tags], notes: `${notes} Made by scripts/makeCampFiles.mjs (FEAT-200, WP-E); models/droneCamp.js lays it.`, ...extra });

/** The operations desk: a wooden top on two steel end frames, the electronics rack beside it (its frame: the desk's middle). */
export function deskDesign() {
  const b = Building(), tints = {};
  drawn(b, tints, 'Top', 'wood', 'wood', [0.62, 0.56, 0.5])(boxGeo([-0.4, 0.7, -1.2], [0.4, 0.78, 1.2]));
  const frame = drawn(b, tints, 'Frame', 'steel', 'steel', [0.45, 0.46, 0.47]);
  for (const z of [-1.1, 1.1]) {
    for (const x of [-0.33, 0.33]) frame(bar([x, 0, z], [x, 0.7, z], 0.04));
    frame(bar([-0.35, 0.08, z], [0.35, 0.08, z], 0.03));
    frame(bar([-0.35, 0.68, z], [0.35, 0.68, z], 0.03));
  }
  const rack = drawn(b, tints, 'Rack', 'plastic', 'steel', [0.22, 0.23, 0.25]);
  rack(boxGeo([-0.9, 0, 1.6], [-0.2, 1.4, 2.2]));
  // (the rack's units: a face plate each, a shade lighter)
  const units = drawn(b, tints, 'Rack units', 'aluminium', 'steel', [0.55, 0.56, 0.58]);
  for (let k = 0; k < 6; k++) units(boxGeo([-0.21, 0.12 + k * 0.2, 1.64], [-0.19, 0.27 + k * 0.2, 2.16]));
  b.part('Top (voxels)', 'wood', [0.38, 0.33, 0.27], ['hidden', 'anchored']);
  b.box('Top (voxels)', [-0.4, 0.7, -1.2], [0.4, 0.78, 1.2]);
  b.part('Frame (voxels)', 'steel', materialColor('steel'), ['hidden', 'anchored']);
  for (const z of [-1.1, 1.1]) b.box('Frame (voxels)', [-0.35, 0, z - STEEL_SHEET / 2], [0.35, 0.7, z + STEEL_SHEET / 2]);
  b.part('Rack (voxels)', 'steel', [0.15, 0.16, 0.17], ['hidden', 'anchored', 'density:0.12']);
  b.box('Rack (voxels)', [-0.9, 0, 1.6], [-0.2, 1.4, 2.2]);
  return piece(b, tints, 'Drone operations desk', 90, 'The drone camp’s operations desk (2.4 m: a wooden top on two steel end frames) and its electronics rack (what burns and what a blast wrecks); the monitors, chair and map are drawn by render/campPower.js.', ['desk', 'electronics']);
}

/** A launch pad: a concrete slab 2 × 2 m, its top 12 cm up, a painted H (its frame: the slab's middle on the ground). */
export function padDesign() {
  const b = Building(), tints = {};
  drawn(b, tints, 'Slab', 'concrete', 'concrete', [0.95, 0.95, 0.93])(boxGeo([-1, -0.2, -1], [1, 0.12, 1]));
  const paint = drawn(b, tints, 'Marking', 'plastic', 'plastic', [0.92, 0.9, 0.82]);
  for (const z of [-0.35, 0.35]) paint(boxGeo([-0.45, 0.12, z - 0.06], [0.45, 0.125, z + 0.06]));
  paint(boxGeo([-0.06, 0.12, -0.29], [0.06, 0.125, 0.29]));
  b.part('Slab (voxels)', 'concrete', [0.55, 0.55, 0.53], ['hidden', 'anchored']);
  b.box('Slab (voxels)', [-1, -0.2, -1], [1, 0.12, 1]);
  return piece(b, tints, 'Drone launch pad', 1500, 'A drone launch pad: a concrete slab 2 × 2 m, its top 12 cm over the ground, a painted H.', ['pad', 'drone', 'concrete']);
}

/** A jammer's case on the ground (0.7 × 0.55 × 0.5 m; its antennas and light drawn by render/campPower.js). */
export function jammerDesign() {
  const b = Building(), tints = {};
  drawn(b, tints, 'Case', 'plastic', 'plastic', [0.55, 0.62, 0.5])(boxGeo([-0.35, 0, -0.25], [0.35, 0.55, 0.25]));
  const trim = drawn(b, tints, 'Latches', 'steel', 'steel', [0.6, 0.6, 0.6]);
  for (const x of [-0.22, 0.22]) trim(boxGeo([x - 0.04, 0.38, 0.25], [x + 0.04, 0.46, 0.27]));
  trim(bar([-0.12, 0.56, 0], [0.12, 0.56, 0], 0.025));
  b.part('Case (voxels)', 'plastic', [0.3, 0.33, 0.27], ['hidden', 'anchored', 'density:0.3']);
  b.box('Case (voxels)', [-0.35, 0, -0.25], [0.35, 0.55, 0.25]);
  return piece(b, tints, 'Jammer case', 35, 'An electronic-warfare jammer’s rugged case (0.7 × 0.55 × 0.5 m): latches and a handle; its whip antennas and its light (cyan GNSS, violet radio link) drawn by render/campPower.js.', ['jammer', 'electronics']);
}

/** The power panel where the cables come in (0.8 × 1.6 × 0.5 m). */
export function panelDesign() {
  const b = Building(), tints = {};
  drawn(b, tints, 'Cabinet', 'steel', 'steel', [0.62, 0.66, 0.56])(boxGeo([-0.4, 0, -0.25], [0.4, 1.6, 0.25]));
  const trim = drawn(b, tints, 'Doors', 'steel', 'steel', [0.5, 0.53, 0.45]);
  trim(boxGeo([-0.005, 0.08, 0.25], [0.005, 1.52, 0.262]));
  for (const x of [-0.06, 0.06]) trim(boxGeo([x - 0.012, 0.78, 0.25], [x + 0.012, 0.9, 0.285]));
  trim(boxGeo([-0.42, 1.6, -0.27], [0.42, 1.64, 0.3]));
  b.part('Cabinet (voxels)', 'steel', [0.55, 0.57, 0.5], ['hidden', 'anchored', 'density:0.1']);
  b.box('Cabinet (voxels)', [-0.4, 0, -0.25], [0.4, 1.6, 0.25]);
  return piece(b, tints, 'Power panel', 160, 'The camp’s power panel (0.8 × 1.6 × 0.5 m), where the cables from the solar park and the wind turbine come in: a steel cabinet, two doors, a rain hood.', ['power', 'panel', 'electric']);
}

/** The radio mast's foot: a concrete block, the mast's steel tube to 9 m (voxels only: its lattice drawn from machines/comms/radio-mast). */
export function mastFootDesign() {
  const b = Building(), tints = {};
  drawn(b, tints, 'Foot', 'concrete', 'concrete', [0.9, 0.9, 0.88])(boxGeo([-0.4, 0, -0.4], [0.4, 0.5, 0.4]));
  const bolt = drawn(b, tints, 'Base plate', 'steel', 'steel', [0.5, 0.5, 0.5]);
  bolt(boxGeo([-0.22, 0.5, -0.22], [0.22, 0.52, 0.22]));
  b.part('Foot (voxels)', 'concrete', materialColor('concrete'), ['hidden', 'anchored']);
  b.box('Foot (voxels)', [-0.4, 0, -0.4], [0.4, 0.5, 0.4]);
  b.part('Mast (voxels)', 'steel', materialColor('steel'), ['hidden', 'anchored']);
  b.mesh('Mast (voxels)', tube(0.15, STEEL_SHEET, 0.5, 9));
  return piece(b, tints, 'Radio mast foot', 900, 'The radio mast’s foot: a concrete block and a base plate; its voxels the block and the mast (a steel tube to 9 m, its 4 mm wall: what a blast or the fire takes down). The lattice is drawn from machines/comms/radio-mast (render/campPower.js).', ['mast', 'radio', 'concrete']);
}

/** A floodlight's pole (5.2 m, steel; its lamp head drawn by render/campPower.js, lit by the camp's grid). */
export function lampPoleDesign() {
  const b = Building(), tints = {};
  const pole = drawn(b, tints, 'Pole', 'steel', 'steel', [0.6, 0.62, 0.64]);
  pole(rod([0, 0, 0], [0, 5.2, 0], 0.07, 8, true));
  pole(boxGeo([-0.14, 0, -0.14], [0.14, 0.03, 0.14]));
  b.part('Pole (voxels)', 'steel', materialColor('steel'), ['hidden', 'anchored']);
  b.mesh('Pole (voxels)', tube(0.08, STEEL_SHEET, 0, 5.2, 12));
  return piece(b, tints, 'Floodlight pole', 60, 'A floodlight’s steel pole (5.2 m) on its foot plate; its voxels a 4 mm tube. The lamp head and its light are drawn by render/campPower.js.', ['lamp', 'pole', 'light']);
}

/** Sandbags by the gate: three courses of bags in a block 0.8 × 0.9 × 0.8 m. */
export function sandbagsDesign() {
  const b = Building(), tints = {};
  const bag = drawn(b, tints, 'Bags', 'sack', 'fabric', [0.82, 0.74, 0.56]);
  const H = 0.3, L = 0.4, D = 0.8;
  for (let row = 0; row < 3; row++)
    for (let k = 0; k < 2; k++) {
      // (a bag: a flattened, rounded pillow, its long side across the wall, each course's seams staggered)
      const g = new THREE.SphereGeometry(0.5, 10, 6);
      g.scale(L * 0.98, H * 0.95, D * 0.98).translate(-0.2 + k * L + (row % 2 ? 0.02 : -0.02), H / 2 + row * H, 0);
      bag(g);
    }
  b.part('Bags (voxels)', 'quarrySand', [0.62, 0.55, 0.4], ['hidden', 'anchored']);
  b.box('Bags (voxels)', [-0.4, 0, -0.4], [0.4, 0.9, 0.4]);
  return piece(b, tints, 'Sandbags (a block of three courses)', 700, 'Sandbags by the camp’s gate: three courses of filled bags in a block 0.8 × 0.9 × 0.8 m; its voxels the sand.', ['sandbags', 'sand', 'wall']);
}

export const SMALL_FILES = [DESK_FILE, PAD_FILE, JAMMER_FILE, PANEL_FILE, MAST_FOOT_FILE, LAMP_POLE_FILE, SANDBAGS_FILE];

export const designs = () => ({
  [BASTION_FILE]: bastionDesign(),
  [COMMAND_TENT_FILE]: tentDesign(6, 5, true),
  [CREW_TENT_FILE]: tentDesign(5, 3.6, false),
  [DESK_FILE]: deskDesign(),
  [PAD_FILE]: padDesign(),
  [JAMMER_FILE]: jammerDesign(),
  [PANEL_FILE]: panelDesign(),
  [MAST_FOOT_FILE]: mastFootDesign(),
  [LAMP_POLE_FILE]: lampPoleDesign(),
  [SANDBAGS_FILE]: sandbagsDesign(),
});

async function bakeAndWrite(id, R) {
  let old = null;
  try {
    old = JSON.parse(execFileSync('git', ['show', `HEAD:public/library/objects/${id}/entry.json`], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
  } catch {}
  const { entry, files } = await bakeBuilding(id, R, old);
  // (a drawn part's tint: render/villageDrawing.js multiplies its look by it)
  const own = (p) => p.name.split(' / ').pop();
  const E = { ...entry, parts: entry.parts.map((p) => (R.tints[own(p)] ? { ...p, tint: R.tints[own(p)].map(r4) } : p)) };
  await writeObject(ROOT, { entry: E, files });
  console.log(id, E.parts.length, 'parts', files.map((f) => `${f.name} ${Math.round((f.data.length * 3) / 4 / 1024)} KB`).join(', '));
}

/** Each file read back: its parts, and its voxels by material at h. */
export async function check() {
  const { buildingPrims, buildingRig } = await import('../src/models/buildingFile.js');
  const { buildScene } = await import('../src/models/voxelizer.js');
  const { MODELS } = await import('../src/models/index.js');
  const { MATERIALS } = await import('../src/sim/materials.js');
  const out = [];
  for (const id of [BASTION_FILE, COMMAND_TENT_FILE, CREW_TENT_FILE, ...SMALL_FILES]) {
    const E = buildingRig(id);
    if (!E) throw new Error(`${id}: not read`);
    for (const h of [0.1, 0.5]) {
      MODELS.__campPiece = { label: id, params: {}, build: (_p, { h: hh }) => ({ prims: buildingPrims(id, hh) }) };
      const { world: w } = buildScene({ world: { size: [9, 5, 9], h, ground: 'none' }, objects: [{ type: '__campPiece', params: {}, x: 4.5, z: 4.5 }] });
      delete MODELS.__campPiece;
      const by = {};
      for (let i = 0; i < w.mat.length; i++) if (w.mat[i]) {
        const r = (by[MATERIALS[w.mat[i]].name] ??= [0, 0]);
        r[0]++;
        r[1] += w.dens[i] * (MATERIALS[w.mat[i]].density ?? 0) * h ** 3;
      }
      out.push(`${id} at ${h} m: ${Object.entries(by).map(([m, [n, kg]]) => `${m} ${n} voxels ${kg.toFixed(1)} kg`).join(', ')}`);
    }
    out.push(`  parts: ${E.parts.map((p) => `${p.name.split(' / ').pop()} [${(p.tags ?? []).filter((t) => /^(drawn|hidden|look:)/.test(t)).join(' ')}]`).join(', ')}; ${E.shape?.size?.map((v) => v.toFixed(2)).join(' × ')} m`);
  }
  return out;
}

/** The commit whose models/droneCamp.js still laid the small pieces as prims (the desk, pads, mast, jammers, panel, poles, sandbags). */
export const OLD_CAMP_REV = 'b624eaa5';

/**
 * The camp's small pieces against the old prims (OLD_CAMP_REV's models/droneCamp.js): each material's volume (m³ of it:
 * a voxel's share times its size) in the camp built from the files, at 0.1 m, against the old boxes' and cylinders' own
 * volume (over the ground, at their density). The old prims' voxels are not the measure: a box was rounded out to whole
 * voxels (the sandbags' 0.8 × 0.9 × 0.8 m were 0.73 m³ at 0.1 m and 1 m³ at 0.5 m), the files' parts are voxelized
 * by their share (models/meshVoxels.js). The thin steel (the code's thin(0.004): a share that changed with the voxel
 * size) is reported, not compared. → { lines, worst } (worst: the largest share a compared material is off by).
 */
export async function compareOld({ radius = 9, gate = 90, drones = 4, jammers = 2 } = {}) {
  const { oldModule } = await import('./creatureFigures/lib.mjs');
  const { buildScene } = await import('../src/models/voxelizer.js');
  const { MODELS } = await import('../src/models/index.js');
  const { MATERIALS } = await import('../src/sim/materials.js');
  const old = (await oldModule(OLD_CAMP_REV, 'src/models/droneCamp.js')).default;
  const now = (await import('../src/models/droneCamp.js')).default;
  const params = { ...Object.fromEntries(Object.entries(now.params).map(([k, v]) => [k, v.value])), radius, gate, drones, jammers };
  // (the old prims' own volumes: its boxes and cylinders, over the ground)
  const want = {};
  for (const q of old.build(params, { h: 0.1 }).prims) {
    // (its own boxes and cylinders: not the bastions' and tents' parts, the same files in both)
    if (q.shape !== 'box' && q.shape !== 'cylinder') continue;
    let v = 0;
    if (q.shape === 'box') v = (q.max[0] - q.min[0]) * (Math.min(q.max[1], 1e9) - Math.max(q.min[1], 0)) * (q.max[2] - q.min[2]);
    else if (q.shape === 'cylinder') v = Math.PI * q.r * q.r * Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1], q.b[2] - q.a[2]);
    want[q.material] = (want[q.material] ?? 0) + v * (q.density ?? 1);
  }
  const lines = [];
  let worst = 0;
  for (const h of [0.1, 0.5]) {
    MODELS.__camp = now;
    const { world: w } = buildScene({ world: { size: [24, 12, 24], h, ground: 'none' }, objects: [{ type: '__camp', params, x: 12, z: 12 }] });
    delete MODELS.__camp;
    const got = {};
    for (let i = 0; i < w.mat.length; i++) if (w.mat[i]) got[MATERIALS[w.mat[i]].name] = (got[MATERIALS[w.mat[i]].name] ?? 0) + w.dens[i] * h ** 3;
    for (const [m, v] of Object.entries(want)) {
      const g = got[m] ?? 0, off = Math.abs(g - v) / v;
      const thin = m === 'steel';
      if (!thin && h === 0.1) worst = Math.max(worst, off);
      lines.push(`  h ${h}: ${m}: the old prims ${v.toFixed(3)} m³, the files ${g.toFixed(3)} m³ (${(off * 100).toFixed(0)} %)${thin ? ' (thin: reported)' : h === 0.1 ? '' : ' (reported)'}`);
    }
  }
  return { lines, worst };
}

if (process.argv[1]?.endsWith('makeCampFiles.mjs')) {
  if (process.argv.includes('--check')) {
    for (const l of await check()) console.log(l);
    const { lines, worst } = await compareOld();
    for (const l of lines) console.log(l);
    console.log(`the small pieces against ${OLD_CAMP_REV}'s prims: within ${(worst * 100).toFixed(1)} % at 0.1 m`);
    if (worst > 0.2) process.exitCode = 1;
  }
  else {
    // (only the ids named, else all: a file written again gets a new rev)
    const only = process.argv.slice(2).filter((a) => a.includes('/'));
    for (const [id, R] of Object.entries(designs())) if (!only.length || only.includes(id)) await bakeAndWrite(id, R);
  }
}
