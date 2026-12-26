// FEAT-363 WP-STUDS2: a wall's studs after WP-STUDS. A stud's own voxel in a wall's gap is never a sheet (a later
// contact meets it as a stud, broken by its volume); a sheet's rim is each piece's own (the strips left between the
// holes, a held stud's column), not the rammer's whole outline; a stud's share of a skin cell weighs in the cell's mass;
// the smooth world surface (the city's) draws a sheet at its thickness.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation } from '../src/sim/createSimulation.js';
import { MATERIALS, MAT } from '../src/sim/materials.js';
import { F_FALLING } from '../src/sim/world.js';
import { FAILURE, isSheet, isStudVoxel, cellMass, studDensity, studShareAt } from '../src/sim/failure.js';
import { ramStructure } from '../src/sim/crush.js';
import { launchVoxel } from '../src/sim/vessels.js';
import { meshChunk, thinFace, THIN_STEPS } from '../src/render/mesher.js';
import { thinCode } from '../src/render/thinVoxels.js';

const H = 0.1;
const SKIN = FAILURE.studWall.skin / H; // (a 12.5 mm skin's fill of a 10 cm cell)
const SPACE = Math.round(FAILURE.studWall.stud.spacing / H);
const empty = () => createSimulation({ noFire: true, world: { size: [10, 4, 8], h: H, ground: 'soil' }, objects: [] });

/**
 * A stud wall along z built by hand in an empty yard: its near skin at x = 50 (12.5 mm plasterboard), the gap at 51
 * (a stud's own voxel every SPACE cells: wood at its share of the cell, world.studVoxel), the far skin at 52; up to
 * 2.5 m, z 20-60. studs: 'gap' (their own voxels) or 'skin' (a share of the near skin's cells, world.stud).
 */
function studWall(sim, { studs = 'gap', share = 0.28 } = {}) {
  const w = sim.world;
  const plaster = MAT.plaster, wood = MAT[FAILURE.studWall.stud.material];
  for (let y = 1; y <= 24; y++)
    for (let z = 20; z <= 60; z++) {
      const at = z % SPACE === 0;
      w.setVoxel(w.idx(50, y, z), plaster, { density: SKIN, ...(studs === 'skin' && at ? { stud: share } : {}) });
      w.setVoxel(w.idx(52, y, z), plaster, { density: SKIN });
      if (studs === 'gap' && at) w.setVoxel(w.idx(51, y, z), wood, { density: 0.45, studVoxel: true });
    }
  return w;
}
const ram = (sim, x, E, z = 4.05) => ramStructure(sim, [(x - 0.5) * H, 1.0, z], [1, 0, 0], E, { width: 1.8, height: 0.7, depth: 0.5, speed: 10, outline: { width: 1.8, height: 1.4, up: 0.35 } });
const standing = (w, x, name) => {
  let n = 0;
  for (let y = 1; y <= 24; y++) for (let z = 20; z <= 60; z++) {
    const i = w.idx(x, y, z);
    if (MATERIALS[w.mat[i]]?.name === name && !(w.flags[i] & F_FALLING)) n++;
  }
  return n;
};

test('a stud\'s own voxel in the gap is never a sheet of the rule (the office at 10 cm: its studs thin along the wall)', () => {
  const office = createSimulation({ noFire: true, world: { size: [28, 10, 18], h: H, ground: 'soil' }, objects: [{ type: 'officeBlock', params: { furnished: false }, x: 14, z: 9, y: 'auto' }] });
  const w = office.world;
  let studs = 0, thin = 0;
  for (let k = 0; k < w.solidCount; k++) {
    const i = w.solids[k];
    if (!isStudVoxel(w, i)) continue;
    studs++;
    assert.equal(MATERIALS[w.mat[i]].name, FAILURE.studWall.stud.material, 'a stud\'s voxel is its wood');
    assert.ok(!isSheet(w, i), 'never a sheet');
    if (w.dens[i] < FAILURE.sheet.maxFill) thin++;
  }
  assert.ok(studs > 200 && thin > 0.5 * studs, `the office's gap studs marked (${studs}; ${thin} filling less than a sheet's ${FAILURE.sheet.maxFill})`);
});

test('a later contact on a wall whose skin is gone meets its studs as studs: broken by their volume, not punched as a sheet round the whole front', () => {
  const sim = empty(), w = studWall(sim);
  // (the near skin punched before: gone)
  for (let y = 1; y <= 24; y++) for (let z = 20; z <= 60; z++) w.clearVoxel(w.idx(50, y, z));
  const before = standing(w, 51, 'wood');
  // (its line on a stud: z 42)
  const R = ram(sim, 51, 60e3, 4.25);
  assert.ok(!R.sheet, `no sheet met first: the studs are not one (${JSON.stringify(R.sheet)})`);
  assert.ok(standing(w, 51, 'wood') < before, `studs broken out (${before} → ${standing(w, 51, 'wood')})`);
  // (unmarked, as before WP-STUDS2, the same voxels were met as a wooden sheet, punched by a sheet's work)
  const old = empty(), ow = studWall(old);
  for (let y = 1; y <= 24; y++) for (let z = 20; z <= 60; z++) {
    ow.clearVoxel(ow.idx(50, y, z));
    if (ow.studVoxel) ow.studVoxel[ow.idx(51, y, z)] = 0;
  }
  const O = ram(old, 51, 60e3, 4.25);
  assert.ok(O.sheet && O.sheet.kind === 'tough', `unmarked: a wooden sheet (${JSON.stringify(O.sheet)})`);
});

test('a sheet\'s rim is each piece\'s own: a whole wall the face\'s outline as before, the strips held at the studs only where they hold on', () => {
  // a whole skin: the car's outline (1.8 x 1.4 m)
  const whole = empty();
  studWall(whole, { studs: 'skin' });
  const A = ram(whole, 50, 100);
  assert.ok(A.sheet && Math.abs(A.sheet.rim - 2 * (1.8 + 1.4)) < 0.25, `a whole skin round the outline (${A.sheet?.rim?.toFixed(2)} m)`);
  // the same skin punched before, its studded columns held (the cells between gone): those strips met
  const sim = empty(), w = studWall(sim, { studs: 'skin' });
  for (let y = 1; y <= 24; y++) for (let z = 20; z <= 60; z++) {
    const i = w.idx(50, y, z);
    if (w.mat[i] && !(studShareAt(w, i) > 0) && Math.abs(z * H + H / 2 - 4.05) < 0.95 && y * H > 0.6 && y * H < 2.1) w.clearVoxel(i);
  }
  const strips = [];
  for (let z = 20; z <= 60; z++) if (studShareAt(w, w.idx(50, 14, z)) > 0 && Math.abs(z * H + H / 2 - 4.05) < 0.95) strips.push(z);
  assert.ok(strips.length >= 2, `strips at the studs (${strips})`);
  const R = ram(sim, 50, 200);
  assert.ok(R.sheet, 'the strips met as a sheet');
  assert.ok(R.sheet.rim < 0.5 * A.sheet.rim, `their rim the strips' own (${R.sheet.rim.toFixed(2)} m), not the front's (${A.sheet.rim.toFixed(2)} m)`);
  assert.ok(R.sheet.rim <= strips.length * 2 * (H + 1.4) + 1e-6, 'no more than each strip round its outline');
  assert.ok(R.sheet.studs > 0, `the studs in them met (${JSON.stringify(R.sheet)})`);
  assert.ok(R.sheet.work < A.sheet.work, `less of the skin to punch (${R.sheet.work.toFixed(0)} J against ${A.sheet.work.toFixed(0)} J)`);
});

test('a stud\'s share of a skin cell weighs in its mass (sim/failure.js cellMass), and goes with it when it is thrown', () => {
  const sim = empty(), w = studWall(sim, { studs: 'skin', share: 0.28 });
  const i = w.idx(50, 10, 24), j = w.idx(50, 10, 25);
  assert.ok(studShareAt(w, i) > 0 && !(studShareAt(w, j) > 0), 'a studded cell and a bare one');
  const P = MATERIALS[MAT.plaster];
  const bare = P.density * SKIN * H ** 3;
  assert.ok(Math.abs(cellMass(w, j) - bare) < 1e-9, 'a bare skin its plaster');
  assert.ok(Math.abs(cellMass(w, i) - (bare + studDensity() * 0.28 * H ** 3)) < 1e-9, `a studded one its stud's wood too (${cellMass(w, i).toFixed(3)} kg against ${bare.toFixed(3)})`);
  assert.equal(studDensity(), MATERIALS[MAT[FAILURE.studWall.stud.material]].density, 'from the stud\'s material');
  assert.ok(cellMass(w, i) > 1.5 * bare, 'the stud heavier than its skin');
  launchVoxel(w, i, [1, 0, 0]);
  const d = w.debris[w.debris.length - 1];
  assert.ok(Math.abs(d.stud - 0.28) < 1e-6, 'its piece carries the stud');
});

test('the smooth world surface draws a sheet at its thickness (render/mesher.js thinFace, render/thinVoxels.js thinCode)', () => {
  // the code round trip: a skin's 12.5 mm in a 10 cm cell, across x, in the middle
  const sim = empty(), w = sim.world;
  for (let y = 1; y <= 24; y++) for (let z = 20; z <= 60; z++) w.setVoxel(w.idx(50, y, z), MAT.plaster, { density: SKIN });
  const code = thinCode(w, w.idx(50, 12, 40));
  assert.ok(code > 0, 'a skin cell coded thin');
  const t = Math.round(SKIN * THIN_STEPS) / THIN_STEPS;
  assert.ok(Math.abs(thinFace(code, 0, 1) - t / 2) < 1e-9 && Math.abs(thinFace(code, 0, -1) - t / 2) < 1e-9, 'its faces t/2 either side of its middle');
  assert.equal(thinFace(code, 1, 1), -1, 'not thin up');
  assert.equal(thinCode(w, w.idx(50, 0, 40)), 0, 'the ground a whole cube');
  // a one-voxel wall meshed with and without its slab: its faces at x 8 ± t/2, not 7.5 and 8.5
  const sample = (x, y, z) => (x === 8 && y >= 2 && y <= 12 && z >= 2 && z <= 12 ? MAT.plaster : 0);
  const box = [0, 0, 0, 16, 16, 16];
  const xs = (m) => {
    const out = [];
    for (let v = 0; v < m.pos.length / 3; v++) {
      const y = m.pos[v * 3 + 1] / H - 0.5, z = m.pos[v * 3 + 2] / H - 0.5;
      if (y > 4 && y < 10 && z > 4 && z < 10) out.push(m.pos[v * 3] / H - 0.5);
    }
    return out;
  };
  const sharp = { sharpOf: () => 1, h: H };
  const a = xs(meshChunk(sample, box, sharp));
  const b = xs(meshChunk(sample, box, { ...sharp, thinAt: (x, y, z) => (sample(x, y, z) ? code : 0) }));
  assert.ok(a.length && a.every((x) => Math.abs(Math.abs(x - 8) - 0.5) < 0.05), `a whole cube's faces half a voxel off (${[...new Set(a.map((x) => x.toFixed(2)))]})`);
  assert.ok(b.length && b.every((x) => Math.abs(Math.abs(x - 8) - t / 2) < 0.05), `the sheet's at its thickness (${[...new Set(b.map((x) => x.toFixed(3)))]})`);
});
