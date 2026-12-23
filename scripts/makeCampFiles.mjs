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
 *   node scripts/makeCampFiles.mjs           write the three
 *   node scripts/makeCampFiles.mjs --check   read them back: their parts, voxels of each at 0.1 and 0.5 m, the drawn parts' sizes
 */
import * as THREE from 'three';
import { execFileSync } from 'node:child_process';
import { ROOT } from './creatureFigures/lib.mjs';
import { Building, bakeBuilding } from '../src/models/buildingDesign.js';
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

export const designs = () => ({ [BASTION_FILE]: bastionDesign(), [COMMAND_TENT_FILE]: tentDesign(6, 5, true), [CREW_TENT_FILE]: tentDesign(5, 3.6, false) });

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
  for (const id of [BASTION_FILE, COMMAND_TENT_FILE, CREW_TENT_FILE]) {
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

if (process.argv[1]?.endsWith('makeCampFiles.mjs')) {
  if (process.argv.includes('--check')) for (const l of await check()) console.log(l);
  else for (const [id, R] of Object.entries(designs())) await bakeAndWrite(id, R);
}
