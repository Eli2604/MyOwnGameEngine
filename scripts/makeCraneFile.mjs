/**
 * The port's ship-to-shore crane as a file with its parameters (FEAT-200: the editor or a tool computes the mesh from
 * the parameters once and stores the object file; the engine loads it):
 * public/library/objects/machines/harbour/sts-crane, its Portal, Boom, Trolley and Spreader pieces and the boom's
 * pivot. Made from the old builder models/port.js stsCrane at REV (the code that made the file: the same rev's
 * primsObject and bakeObject), with the crane's numbers of its rig file's tuning (cranes.rig.json, stsCrane: gauge,
 * span, height, outreach, backreach: the same numbers that pose its joints) and its pose parameters (trolley, lift,
 * load, liftFloor, color, seed). The trolley cab's window is a glass box on its front, as the file had it (393c072e).
 *
 *   node scripts/makeCraneFile.mjs                      write the file (its parameters as they are: the file is the same)
 *   node scripts/makeCraneFile.mjs --check              its mesh, regions, rig and pieces against the stored file
 *   node scripts/makeCraneFile.mjs --gauge=30 --span=20 write a crane at those numbers (a new file)
 */
import * as THREE from 'three';
import { oldModule } from './creatureFigures/lib.mjs';
import { rigOf } from '../src/rig/rigFiles.js';
import { tuningOf } from '../src/rig/rigTuning.js';
import { normalizeEntry } from '../src/models/modelLibrary.js';
import { editObjectFile, readObjectFile, addRegion, addBox } from './objectFileEdit.mjs';
import { normalizePhys } from '../src/objects/partPhysics.js';
import { ModelStore } from '../src/editor/modelStore.js';
import { saveDesign } from '../src/objects/library.js';

export const CRANE_REV = process.env.REV ?? '393c072e';
export const CRANE_FILE = 'machines/harbour/sts-crane';
const SIBS = ['src/models/port.js', 'src/objects/primsObject.js', 'src/objects/bakedObjects.js'];
const OLD = await oldModule(CRANE_REV, 'src/models/port.js', { siblings: SIBS });
const OLD_PRIMS = await oldModule(CRANE_REV, 'src/objects/primsObject.js', { siblings: SIBS });
const OLD_BAKE = await oldModule(CRANE_REV, 'src/objects/bakedObjects.js', { siblings: SIBS });
const checkOnly = process.argv.includes('--check');

/** Its parameters: the builder's defaults, the rig tuning's shape numbers, and what the command line overrides. */
export function craneParams(over = {}) {
  const P = Object.fromEntries(Object.entries(OLD.stsCrane.params).map(([k, s]) => [k, s.value]));
  const T = tuningOf(rigOf('cranes', 'stsCrane'));
  for (const k of ['gauge', 'span', 'height', 'outreach', 'backreach']) if (T[k] != null) P[k] = T[k];
  for (const a of process.argv.slice(2)) {
    const m = /^--([A-Za-z]+)=(.*)$/.exec(a);
    if (m && m[1] in P) P[m[1]] = typeof P[m[1]] === 'boolean' ? m[2] === 'true' : typeof P[m[1]] === 'number' ? +m[2] : m[2];
  }
  return { ...P, ...over };
}

/** The crane's mesh and rig from its parameters: the old builder's prims, the boom split at its hinge, its pieces. */
export function craneObject(p = craneParams()) {
  let seed = ((p.seed ?? 1) * 7919 + 17) >>> 0;
  const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const b = OLD.stsCrane.build(p, { h: 0.05, rng });
  const Z = p.gauge / 2 + 0.8; // (the boom's hinge over the waterside rail)
  const prims = [];
  b.prims.forEach((q, i) => {
    if (q.shape === 'box' && q.min[2] < Z && q.max[2] > Z && q.max[2] - q.min[2] > 5) {
      // (a boom girder: split at the hinge, its outer half the Boom that lifts)
      prims.push({ ...q, max: [q.max[0], q.max[1], Z], _i: i }, { ...q, min: [q.min[0], q.min[1], Z], _i: i, _boom: true });
    } else {
      // (the boom's cross ties beyond the hinge lift with it: boxes across the boom girders at its top)
      const tie = q.shape === 'box' && Math.abs(q.min[0] + 3.2) < 1e-6 && Math.abs(q.max[0] - 3.2) < 1e-6 && q.max[2] - q.min[2] < 1;
      prims.push({ ...q, _i: i, _boom: tie && q.min[2] >= Z - 0.5 });
    }
  });
  // (its moving parts: the trolley and its cab, the ropes, the spreader and the box on it)
  const near = (c, v) => !!c && Math.abs(c[0] - v) < 1e-6;
  const house = b.prims.reduce((k, q, i) => (q.shape === 'box' && near(q.color, 0.9019607843137255) && q.max[1] - q.min[1] > 3 ? i : k), -1);
  const partOf = (q) => {
    if (q._i > house) return q.shape === 'box' && (near(q.color, 0.9019607843137255) || near(q.color, 0.12549019607843137)) ? 'Trolley' : 'Spreader';
    if (q._boom) return 'Boom';
    return 'Portal';
  };
  const T = OLD_PRIMS.primsObject(prims, { partOf });
  T.root.updateMatrixWorld(true);
  const piv = new THREE.Object3D();
  piv.position.set(0, p.height + 1.2, Z);
  T.root.add(piv);
  T.root.updateMatrixWorld(true);
  const out = OLD_BAKE.bakeObject(T.root, T.parts, {
    pivots: [{ name: 'boom', label: 'Boom', of: piv, axis: [-1, 0, 0], min: 0, max: 1.4, parts: ['Boom', 'Trolley', 'Spreader'] }],
    hp: 20000,
    zones: 4,
    material: T.material,
  });
  // (the trolley cab's window: a pane on its front face, +z, in the file's frame: centred as bakeObject centres it)
  const { mesh } = out;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const q of b.prims) {
    const B = q.shape === 'box' ? [q.min, q.max] : q.shape === 'cylinder' ? [0, 1].map((k) => { const P = k ? q.b : q.a; return [0, 1, 2].map((a) => P[a] - q.r); }) : null;
    if (!B) continue;
    const B2 = q.shape === 'cylinder' ? q.b.map((v, a) => v + q.r) : q.max;
    for (let a = 0; a < 3; a++) (lo[a] = Math.min(lo[a], B[0][a])), (hi[a] = Math.max(hi[a], B2[a]));
  }
  const d = [-(lo[0] + hi[0]) / 2, -lo[1], -(lo[2] + hi[2]) / 2];
  const zt = p.gauge / 2 + p.trolley;
  const gl = addRegion(mesh, { name: 'Trolley glass', color: '#a0bccb', material: 'glass', phys: normalizePhys({ role: 'glass' }) });
  addBox(mesh, gl, [1.05 + d[0], p.height - 3 + d[1], zt + 1.21 + d[2]], [3.15 + d[0], p.height - 1.5 + d[1], zt + 1.25 + d[2]]);
  const trolley = out.pieces.find((x) => x.name === 'Trolley');
  if (trolley) trolley.regions.push(gl);
  return { ...out, params: p };
}

/** Its triangles as a sorted list, each by its three corners (mm) and region: two meshes equal when the lists are. */
const triangleList = (m) => {
  const out = [];
  for (let t = 0; t < m.reg.length; t++) {
    const P = [];
    for (let c = 0; c < 3; c++) {
      const i = m.idx[t * 3 + c] * 3;
      P.push([m.pos[i], m.pos[i + 1], m.pos[i + 2]].map((v) => Math.round(v * 1000) / 1000).join(','));
    }
    out.push(P.sort().join('|') + '@' + m.reg[t]);
  }
  return out.sort();
};

/** Differences between the made crane and the stored file ([] when the same). */
export async function checkCrane() {
  const made = craneObject();
  const { entry, mesh } = await readObjectFile(CRANE_FILE);
  const out = [];
  const A = triangleList(made.mesh), S = triangleList(mesh);
  if (A.length !== S.length) out.push(`triangles: ${A.length} vs stored ${S.length}`);
  else {
    let k = 0;
    while (k < A.length && A[k] === S[k]) k++;
    if (k < A.length) out.push(`${A.length - k} triangles differ (first: made ${A[k]} / stored ${S[k]})`);
  }
  const store = new ModelStore();
  const E = await saveDesign(store, made.mesh, { entry: { ...entry, rig: made.rig, pieces: made.pieces, hitZones: made.hitZones, physics: made.physics } });
  const rigText = (X) => JSON.stringify(normalizeEntry({ ...X, rig: X.rig ?? null }).rig ?? null);
  if (rigText(entry) !== rigText(E)) out.push(`rig: made ${JSON.stringify(E.rig)} vs stored ${JSON.stringify(entry.rig ?? null)}`);
  if (JSON.stringify(entry.pieces ?? null) !== JSON.stringify(E.pieces ?? null)) out.push(`pieces differ (made ${JSON.stringify(E.pieces)} vs stored ${JSON.stringify(entry.pieces)})`);
  if (JSON.stringify(entry.physics ?? null) !== JSON.stringify(E.physics ?? null)) out.push(`physics: ${JSON.stringify(E.physics)} vs stored ${JSON.stringify(entry.physics)}`);
  return { made, saved: E, out };
}

const { made, out } = await checkCrane();
if (checkOnly) {
  if (out.length) {
    for (const d of out) console.error('crane file: ' + d);
    process.exit(1);
  }
  console.log(`crane file: ${made.mesh.pos.length / 3} points, ${made.mesh.idx.length / 3} triangles, ${made.mesh.regions.length} regions, ${made.pieces.length} pieces: the stored file is as the parameters make it`);
} else {
  await editObjectFile(CRANE_FILE, (_mesh, entry) => ({
    mesh: made.mesh,
    entry: {
      ...entry,
      notes: 'The terminal’s ship-to-shore gantry crane, made by scripts/makeCraneFile.mjs from its parameters (cranes.rig.json stsCrane tuning: gauge, span, height, outreach, backreach; and the maker’s pose parameters); render/terminal.js draws it: portal, its boom raised on a pivot at the seaward legs, the trolley and spreader as pieces.',
      rig: made.rig,
      pieces: made.pieces,
      hitZones: made.hitZones,
      physics: made.physics,
    },
  }));
  console.log(`crane file: wrote ${CRANE_FILE} (${made.mesh.idx.length / 3} triangles, ${made.pieces.length} pieces)`);
}
