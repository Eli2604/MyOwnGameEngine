/**
 * The candle as a file (props/lights/candle): its wax, wick and holder. Made from models/candle.js.
 * Geometry only; sim data (heater, ignite, detail) stays in code.
 *
 *   node scripts/makeCandleFile.mjs                      write the file
 *   node scripts/makeCandleFile.mjs --check              its mesh, regions, pieces vs stored
 */
import * as THREE from 'three';
import { oldModule } from './creatureFigures/lib.mjs';
import { normalizeEntry } from '../src/models/modelLibrary.js';
import { editObjectFile, readObjectFile } from './objectFileEdit.mjs';
import { ModelStore } from '../src/editor/modelStore.js';
import { saveDesign } from '../src/objects/library.js';

export const CANDLE_REV = process.env.REV ?? '65ae3ccd';
export const CANDLE_FILE = 'props/lights/candle';
const SIBS = ['src/models/candle.js', 'src/models/util.js', 'src/objects/primsObject.js', 'src/objects/bakedObjects.js'];
const OLD = await oldModule(CANDLE_REV, 'src/models/candle.js', { siblings: SIBS });
const OLD_PRIMS = await oldModule(CANDLE_REV, 'src/objects/primsObject.js', { siblings: SIBS });
const OLD_BAKE = await oldModule(CANDLE_REV, 'src/objects/bakedObjects.js', { siblings: SIBS });
const checkOnly = process.argv.includes('--check');

export function candleParams(over = {}) {
  const M = OLD.default;
  const P = Object.fromEntries(Object.entries(M.params).map(([k, s]) => [k, s.value]));
  for (const a of process.argv.slice(2)) {
    const m = /^--([A-Za-z]+)=(.*)$/.exec(a);
    if (m && m[1] in P) P[m[1]] = typeof P[m[1]] === 'boolean' ? m[2] === 'true' : typeof P[m[1]] === 'number' ? +m[2] : m[2];
  }
  return { ...P, ...over };
}

export function candleObject(p = candleParams()) {
  const M = OLD.default;
  const b = M.build(p, { h: 0.01 });
  const T = OLD_PRIMS.primsObject(b.prims, { partOf: () => 'Candle', h: 0.01 });
  T.root.updateMatrixWorld(true);
  const out = OLD_BAKE.bakeObject(T.root, T.parts, {
    hp: 5,
    zones: 1,
    effect: 'fire',
    material: { Candle: 'wax' },
    physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 1 },
  });
  return { ...out, params: p, heaters: b.heaters, ignite: b.ignite };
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

export async function checkCandle() {
  const made = candleObject();
  const { entry, mesh } = await readObjectFile(CANDLE_FILE);
  const out = [];
  const A = triangleList(made.mesh), S = triangleList(mesh);
  if (A.length !== S.length) out.push(`triangles: ${A.length} vs stored ${S.length}`);
  else {
    let k = 0;
    while (k < A.length && A[k] === S[k]) k++;
    if (k < A.length) out.push(`${A.length - k} triangles differ (first: made ${A[k]} / stored ${S[k]})`);
  }
  const store = new ModelStore();
  const E = await saveDesign(store, made.mesh, { entry: { ...entry, pieces: made.pieces, hitZones: made.hitZones, physics: made.physics } });
  if (JSON.stringify(entry.pieces ?? null) !== JSON.stringify(E.pieces ?? null)) out.push(`pieces differ (made ${JSON.stringify(E.pieces)} vs stored ${JSON.stringify(entry.pieces)})`);
  if (JSON.stringify(entry.physics ?? null) !== JSON.stringify(E.physics ?? null)) out.push(`physics: ${JSON.stringify(E.physics)} vs stored ${JSON.stringify(entry.physics)}`);
  return { made, saved: E, out };
}

if (process.argv[1] && process.argv[1].endsWith('makeCandleFile.mjs')) {
  const { made, out } = await checkCandle();
  if (checkOnly) {
    if (out.length) { for (const d of out) console.error('candle file: ' + d); process.exit(1); }
    console.log(`candle file: ${made.mesh.pos.length / 3} points, ${made.mesh.idx.length / 3} triangles, ${made.mesh.regions.length} regions, ${made.pieces.length} pieces: the stored file is as the parameters make it`);
  } else {
    await editObjectFile(CANDLE_FILE, (_mesh, entry) => ({
      mesh: made.mesh,
      entry: { ...entry, notes: 'The candle, made by scripts/makeCandleFile.mjs; render/torches.js draws it.', rig: made.rig, pieces: made.pieces, hitZones: made.hitZones, physics: made.physics },
    }));
    console.log(`candle file: wrote ${CANDLE_FILE} (${made.mesh.idx.length / 3} triangles, ${made.pieces.length} pieces)`);
  }
}
EOF
