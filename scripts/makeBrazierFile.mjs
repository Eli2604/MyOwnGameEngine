/**
 * The bronze brazier as a file with its parameters (FEAT-200, PLAN3 HN's method; the user's decision of 2026-12-19: a kind's
 * parameters the layout parameters of one file): public/library/objects/props/lights/bronze-brazier, its legs and its bowl
 * stored once (props/lights/parts/brazier-legs, props/lights/parts/brazier-bowl) and laid by its layout for a placement's
 * height and radius (the legs stretched up to the bowl and out to its radius, the bowl raised and widened: src/rig/rigLayout.js
 * "=…" numbers); its heater point where the fire sits. Made from the code that built it, models/brazier.js at REV (three bronze
 * legs, the bowl, its hollow of charcoal carved out), which then went: models/brazier.js reads the file
 * (models/buildingFile.js buildingPrims, buildingPoints) and keeps only the fire's numbers (sim data).
 *
 * Its voxels are the pieces' meshes' (models/meshVoxels.js), not the old prims: a leg's ends are level (the prim's were square
 * to it), the bowl's hollow is part of its shape (a cup, not a cylinder carved), a leg's thickness grows with the radius.
 *
 *   node scripts/makeBrazierFile.mjs            write the three files
 *   node scripts/makeBrazierFile.mjs --check    the voxels at the scenes' parameters, old code against the file (count and
 *                                               mass by material at 0.05 and 0.1 m), and the heater; exit 1 if off: at
 *                                               0.05 m as many voxels within 15 %; at 0.1 m (coarser than a leg, where the
 *                                               old prims' count jumped with the grid, 50 to 103, their mass twice the
 *                                               fine grid's) the file's mass within a quarter of its own at 0.05 m
 */
import * as THREE from 'three';
import { execFileSync } from 'node:child_process';
import { oldModule, ROOT } from './creatureFigures/lib.mjs';
import { Building, bakeBuilding } from '../src/models/buildingDesign.js';
import { writeObject } from './devObjects.mjs';

export const BRAZIER_REV = process.env.REV ?? 'e6aaeb88';
export const BRAZIER_FILE = 'props/lights/bronze-brazier';
export const LEGS_FILE = 'props/lights/parts/brazier-legs';
export const BOWL_FILE = 'props/lights/parts/brazier-bowl';

/** The parameters it is made at (the old model's defaults): the layout's ratios are to these. */
const REF = { height: 0.95, radius: 0.3 };
const BRONZE = [0.55, 0.4, 0.2];
const r7 = (v) => Math.round(v * 1e7) / 1e7;
/** A cylinder's radius for n sides of the same area as the circle (its voxels as many). */
const rArea = (r, n) => r * Math.sqrt((2 * Math.PI) / n / Math.sin((2 * Math.PI) / n));

/** The three legs (from the ground out at 0.7 r, in to 0.4 of that under the bowl), their ends level. */
function legs(b, name, H = REF.height, r = REF.radius) {
  for (const a of [0, 2.094, 4.189]) {
    const lx = Math.cos(a) * r * 0.7, lz = Math.sin(a) * r * 0.7;
    const A = [lx, 0, lz], B = [lx * 0.4, H - 0.2, lz * 0.4];
    const g = new THREE.CylinderGeometry(rArea(0.03, 12), rArea(0.03, 12), 1, 12).translate(0, 0.5, 0);
    // (sheared, not turned: its ends level, on the ground and under the bowl)
    g.applyMatrix4(new THREE.Matrix4().set(1, B[0] - A[0], 0, A[0], 0, B[1] - A[1], 0, A[1], 0, B[2] - A[2], 1, A[2], 0, 0, 0, 1));
    b.mesh(name, g);
  }
}
/** The bowl: 0.2 m deep, its hollow 0.15 deep and 0.8 of its radius across (the charcoal's), one closed cup. */
function bowl(b, name, H = REF.height, r = REF.radius) {
  const R = rArea(r, 32), Ri = rArea(r * 0.8, 32);
  const prof = [[0, H - 0.2], [R, H - 0.2], [R, H], [Ri, H], [Ri, H - 0.15], [0, H - 0.15]].map(([x, y]) => new THREE.Vector2(x, y));
  b.mesh(name, new THREE.LatheGeometry(prof, 32));
}
const boxOf = (b, name) => new THREE.Box3().setFromObject(b.parts.get(name).g);

/** The three files' makers (bakeBuilding's R), by id. */
export function designs() {
  // the pieces: each stored once, at the reference size
  const L = Building();
  L.part('Legs', 'brass', BRONZE, ['anchored']);
  legs(L, 'Legs');
  const lb = boxOf(L, 'Legs');
  const mid = [(lb.min.x + lb.max.x) / 2, (lb.min.y + lb.max.y) / 2, (lb.min.z + lb.max.z) / 2].map(r7);
  const W = Building();
  W.part('Bowl', 'brass', BRONZE, ['anchored']);
  bowl(W, 'Bowl');
  const piece = (b, name, what) => ({
    b, kg: 4, hp: 40, zones: 1, levels: false, name, tags: ['brazier', 'prop', 'part', 'bronze'], category: 'Props', kind: 'thing',
    notes: `The bronze brazier’s ${what} (models/brazier.js at ${BRAZIER_REV}), stored once (FEAT-200): props/lights/bronze-brazier lays it for its height and radius; its voxels its mesh’s (brass, anchored).`,
  });
  // the brazier: drawn at the reference size (what the Objects module shows), its voxels the pieces laid for its parameters
  const M = Building();
  M.part('Legs (drawn)', 'brass', BRONZE, ['drawn']);
  M.part('Bowl (drawn)', 'brass', BRONZE, ['drawn']);
  legs(M, 'Legs (drawn)');
  bowl(M, 'Bowl (drawn)');
  const s = `$radius/${REF.radius}`;
  const layout = {
    parts: [
      { object: LEGS_FILE, at: [`=${mid[0]}*${s}`, '=($height-0.2)/2', `=${mid[2]}*${s}`], scale: [`=${s}`, `=($height-0.2)/${r7(REF.height - 0.2)}`, `=${s}`], name: 'legs' },
      { object: BOWL_FILE, at: [0, '=$height-0.1', 0], scale: [`=${s}`, 1, `=${s}`], name: 'bowl' },
    ],
    points: {
      heater: { type: 'heater', at: [0, '=$height-0.05', 0], note: 'the fire’s middle in the bowl: models/brazier.js puts its heater here (its power by the radius, its smoke the placement’s)' },
    },
  };
  const params = {
    height: { value: REF.height, min: 0.4, max: 1.5, step: 0.05, label: 'Height of its rim (m)' },
    radius: { value: REF.radius, min: 0.12, max: 0.6, step: 0.01, label: 'Bowl radius (m)' },
  };
  return {
    [LEGS_FILE]: piece(L, 'Brazier legs (the bronze brazier’s)', 'three legs'),
    [BOWL_FILE]: piece(W, 'Brazier bowl (the bronze brazier’s)', 'bowl, its hollow for the charcoal'),
    [BRAZIER_FILE]: {
      b: M, layout, params, kg: 24, hp: 80, zones: 1, name: 'Bronze brazier', tags: ['brazier', 'fire', 'bronze', 'prop', 'incense'], category: 'From the code: buildings and props', kind: 'thing',
      notes: `A bronze bowl on three legs with a slow, smoky fire of charcoal and incense in it (the temple’s, the catapult’s, the spell hall’s, the gravity lab’s), its file its source (FEAT-200): made by scripts/makeBrazierFile.mjs from models/brazier.js at ${BRAZIER_REV}; its parameters height and radius lay its legs and bowl (its layout); its heater point the fire’s place (models/brazier.js: its power by the radius, lit and smoke the placement’s).`,
    },
  };
}

async function bakeAndWrite(id, R) {
  // (its rev and creation the committed entry's: made again, the same rev)
  let old = null;
  try {
    old = JSON.parse(execFileSync('git', ['show', `HEAD:public/library/objects/${id}/entry.json`], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
  } catch {}
  const { entry, files } = await bakeBuilding(id, R, old);
  const E = R.params ? { ...entry, params: R.params } : entry;
  await writeObject(ROOT, { entry: E, files });
  console.log(id, E.parts.length, 'parts', files.map((f) => `${f.name} ${Math.round((f.data.length * 3) / 4 / 1024)} KB`).join(', '));
}

/** The placements the scenes have (the temple's, the catapult's, the gravity lab's, the spell hall's). */
export const CASES = [{ height: 0.95, radius: 0.3 }, { height: 0.9, radius: 0.3 }, { height: 0.9, radius: 0.4 }, { height: 0.95, radius: 0.35 }];

/** Its voxels by material ({ name: [count, kg] }), the old code's and the file's, at h; and the heater each made. */
export async function compare(p, h) {
  const OLD = (await oldModule(BRAZIER_REV, 'src/models/brazier.js')).default;
  const { MODELS } = await import('../src/models/index.js');
  const { buildScene } = await import('../src/models/voxelizer.js');
  const { MATERIALS } = await import('../src/sim/materials.js');
  MODELS.__oldBrazier = OLD;
  const one = (type) => {
    const { world: w } = buildScene({ world: { size: [3, 3, 3], h, ground: 'none' }, objects: [{ type, params: { ...p, lit: true }, x: 1.5, z: 1.5 }] });
    const out = {};
    for (let i = 0; i < w.mat.length; i++) {
      if (!w.mat[i]) continue;
      const M = MATERIALS[w.mat[i]];
      const r = (out[M.name ?? w.mat[i]] ??= [0, 0]);
      r[0]++;
      r[1] += w.dens[i] * (M.density ?? 0) * h ** 3;
    }
    return out;
  };
  const heat = (M) => M.build({ ...p, lit: true, smoke: 0.6 }, { h }).heaters[0];
  const res = { old: one('__oldBrazier'), now: one('brazier'), heat: [heat(OLD), heat(MODELS.brazier)] };
  delete MODELS.__oldBrazier;
  return res;
}

const args = process.argv.slice(2);
if (process.argv[1]?.endsWith('makeBrazierFile.mjs')) {
  if (!args.includes('--check')) {
    for (const [id, R] of Object.entries(designs())) await bakeAndWrite(id, R);
  } else {
    let bad = 0;
    for (const p of CASES) {
      let fine = null;
      for (const h of [0.05, 0.1]) {
        const v = await compare(p, h);
        const mats = [...new Set([...Object.keys(v.old), ...Object.keys(v.now)])];
        const line = mats.map((m) => `${m} ${v.old[m]?.[0] ?? 0} → ${v.now[m]?.[0] ?? 0} (${(v.old[m]?.[1] ?? 0).toFixed(1)} → ${(v.now[m]?.[1] ?? 0).toFixed(1)} kg)`).join(', ');
        const [a, b] = v.heat;
        const heatSame = !!a && !!b && a.pos.every((x, k) => Math.abs(x - b.pos[k]) < 1e-9) && Math.abs(a.power - b.power) < 1e-6 && a.radius === b.radius && a.smokeYield === b.smokeYield;
        const kg = (o) => Object.values(o).reduce((s, x) => s + x[1], 0);
        const off = fine == null
          ? mats.some((m) => Math.abs((v.now[m]?.[0] ?? 0) - (v.old[m]?.[0] ?? 0)) > (v.old[m]?.[0] ?? 0) * 0.15)
          : Math.abs(kg(v.now) - fine) > fine / 4;
        fine ??= kg(v.now);
        if (off || !heatSame) bad++;
        console.log(`height ${p.height}, radius ${p.radius}, h ${h}: ${line}; heater ${heatSame ? 'the same' : 'DIFFERS'}${off ? ' VOXELS OFF' : ''}`);
      }
    }
    if (bad) process.exit(1);
  }
}
