/**
 * The port's straddle carrier as a file (FEAT-200: render/terminal.js draws it from the file).
 * Made from the old builder models/port.js straddleCarrier at REV, with its rig tuning (cranes.rig.json
 * straddleCarrier: hoist slide) and its pose parameters. Geometry only; sim data (heaters etc.) stay in code.
 *
 *   node scripts/makeStraddleCarrierFile.mjs                      write the file
 *   node scripts/makeStraddleCarrierFile.mjs --check              its mesh, regions, rig and pieces vs stored
 */
import * as THREE from 'three';
import { oldModule } from './creatureFigures/lib.mjs';
import { rigOf } from '../src/rig/rigFiles.js';
import { normalizeEntry } from '../src/models/modelLibrary.js';
import { editObjectFile, readObjectFile, addRegion, addBox } from './objectFileEdit.mjs';
import { normalizePhys } from '../src/objects/partPhysics.js';
import { ModelStore } from '../src/editor/modelStore.js';
import { saveDesign } from '../src/objects/library.js';

export const STRADDLE_REV = process.env.REV ?? '65ae3ccd';
export const STRADDLE_FILE = 'machines/harbour/straddle-carrier';
const SIBS = ['src/models/port.js', 'src/objects/primsObject.js', 'src/objects/bakedObjects.js'];
const OLD = await oldModule(STRADDLE_REV, 'src/models/port.js', { siblings: SIBS });
const OLD_PRIMS = await oldModule(STRADDLE_REV, 'src/objects/primsObject.js', { siblings: SIBS });
const OLD_BAKE = await oldModule(STRADDLE_REV, 'src/objects/bakedObjects.js', { siblings: SIBS });
const checkOnly = process.argv.includes('--check');

function hexToRgb(hex) { const v = parseInt(String(hex).replace('#', ''), 16); return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255]; }
const near = (a, hex) => { const t = hexToRgb(hex); return Math.abs(a[0]-t[0])<1e-6 && Math.abs(a[1]-t[1])<1e-6 && Math.abs(a[2]-t[2])<1e-6; };

export function straddleParams(over = {}) {
  const P = Object.fromEntries(Object.entries(OLD.straddleCarrier.params).map(([k, s]) => [k, s.value]));
  for (const a of process.argv.slice(2)) {
    const m = /^--([A-Za-z]+)=(.*)$/.exec(a);
    if (m && m[1] in P) P[m[1]] = typeof P[m[1]] === 'boolean' ? m[2] === 'true' : typeof P[m[1]] === 'number' ? +m[2] : m[2];
  }
  return { ...P, ...over };
}

export function straddleObject(p = straddleParams()) {
  let seed = ((p.seed ?? 1) * 7919 + 17) >>> 0;
  const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const b = OLD.straddleCarrier.build(p, { h: 0.05, rng });
  const c = p.color;
  const partOf = (prim) => {
    const col = prim.color;
    if (prim.shape === 'cylinder') return 'Spreader';
    if (near(col, '#2c2c2c')) return 'Frame';
    if (near(col, '#e6e7e8')) return 'Frame';
    if (near(col, c)) return 'Frame';
    if (near(col, '#23303a')) return 'Cab';
    if (near(col, '#e0b52a')) return 'Spreader';
    if (near(col, '#404040')) return 'Spreader';
    return 'Container';
  };
  const T = OLD_PRIMS.primsObject(b.prims, { partOf, h: 0.05 });
  T.root.updateMatrixWorld(true);
  // hoist pivot (slide) for Spreader + Container
  // compute bbox to place pivot so bakeObject's centreOnBase yields stored 'at' [0,6.25,-0.45]
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const q of b.prims) {
    const B = q.shape === 'box' ? [q.min, q.max] : q.shape === 'cylinder' ? [[q.a[0]-q.r, q.a[1]-q.r, q.a[2]-q.r], [q.b[0]+q.r, q.b[1]+q.r, q.b[2]+q.r]] : null;
    if (!B) continue;
    for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], B[0][a]); hi[a] = Math.max(hi[a], B[1][a]); }
  }
  const d = [-(lo[0]+hi[0])/2, -lo[1], -(lo[2]+hi[2])/2];
  const storedAt = [0, 6.25, -0.45];
  const pivPos = [storedAt[0]-d[0], storedAt[1]-d[1], storedAt[2]-d[2]];
  const piv = new THREE.Object3D();
  piv.position.set(...pivPos);
  T.root.add(piv);
  T.root.updateMatrixWorld(true);
  const out = OLD_BAKE.bakeObject(T.root, T.parts, {
    pivots: [{ name: 'hoist', label: 'Spreader hoist', role: 'hoist', of: piv, axis: [0, 1, 0], min: -2.85, max: 6.65, parts: ['Spreader', 'Container'], parent: 'body', joint: 'slide' }],
    hp: 5000,
    zones: 3,
    effect: 'none',
    material: T.material,
    like: 'vehicle',
    physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 1 },
  });
  // (the stored file groups the cab's geometry in region 2 and the engine house in region 3,
  //  the reverse of the builder's natural order: swap regions 2 and 3 to match the stored file)
  const reg = out.mesh.reg;
  for (let i = 0; i < reg.length; i++) if (reg[i] === 2) reg[i] = 3; else if (reg[i] === 3) reg[i] = 2;
  const regions = out.mesh.regions;
  const tmp = regions[2]; regions[2] = regions[3]; regions[3] = tmp;
  return { ...out, params: p };
}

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

export async function checkStraddle() {
  const made = straddleObject();
  const { entry, mesh } = await readObjectFile(STRADDLE_FILE);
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

if (process.argv[1] && process.argv[1].endsWith('makeStraddleCarrierFile.mjs')) {
const { made, out } = await checkStraddle();
if (checkOnly) {
  if (out.length) {
    for (const d of out) console.error('straddle file: ' + d);
    process.exit(1);
  }
  console.log(`straddle file: ${made.mesh.pos.length / 3} points, ${made.mesh.idx.length / 3} triangles, ${made.mesh.regions.length} regions, ${made.pieces.length} pieces: the stored file is as the parameters make it`);
} else {
  await editObjectFile(STRADDLE_FILE, (_mesh, entry) => ({
    mesh: made.mesh,
    entry: {
      ...entry,
      notes: 'The terminal’s straddle carrier, made by scripts/makeStraddleCarrierFile.mjs from its parameters; render/terminal.js draws it: Frame, Cab, Spreader (hoist), Container.',
      rig: made.rig,
      pieces: made.pieces,
      hitZones: made.hitZones,
      physics: made.physics,
    },
  }));
  console.log(`straddle file: wrote ${STRADDLE_FILE} (${made.mesh.idx.length / 3} triangles, ${made.pieces.length} pieces)`);
}
}
