// The swarms' figure from the code that made their shapes (render/swarms.js insectShape and fishShape before WP-E, at
// SWARMS_REV): one figure, a geometry a species — the butterfly, dragonfly, midge and moth (a diamond body, a quad a
// wing a side: their vertices aWing 1) and the minnow, stickleback, sardine and damselfish (a body flattened sideways,
// its back and belly coloured, a forked tail) — as the renderer instanced them: position, color, aWing, normal, not
// indexed, a unit long along +z (render/swarms.js scales each by its species' length). Its library object
// (creatures/animals/swarms) shows the eight side by side; this script makes both.
//   node scripts/creatureFigures/makeSwarms.mjs            write the object and its figure.glb
//   node scripts/creatureFigures/makeSwarms.mjs --check    the figure against the old code, to the bit
import { writeFileSync, readFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as THREE from 'three';
import { ROOT, repo } from './lib.mjs';

export const SWARMS_REV = process.env.REV ?? '54cea4c8';
export const SWARMS_ID = 'creatures/animals/swarms';
const ATTRS = ['position', 'color', 'aWing', 'normal'];

/** The old shapes (triangles, insectShape, fishShape), taken from their source at the revision (they were not exported). */
export async function oldSwarms(rev = SWARMS_REV) {
  const { SWARM_SPECIES } = await repo('src/world/gen/terrain/swarmPaint.js');
  const src = execFileSync('git', ['show', `${rev}:src/render/swarms.js`], { cwd: ROOT, encoding: 'utf8' }).replace(/\r\n/g, '\n');
  const body = src.slice(src.indexOf('function triangles(list)'), src.indexOf('/* ---------------------------------------------------------------- the shader */'));
  const f = new Function('THREE', 'SWARM_SPECIES', `${body}\nreturn { insectShape, fishShape };`)(THREE, SWARM_SPECIES);
  return Object.fromEntries(Object.keys(SWARM_SPECIES).map((sp) => [sp, SWARM_SPECIES[sp].kind === 'fish' ? f.fishShape(sp) : f.insectShape(sp)]));
}

/** The library object: the eight side by side (a metre long each, as the figure has them), body and wings apart. */
async function objectDesign(G) {
  const { Building } = await repo('src/world/gen/building/buildingDesign.js');
  const { SWARM_SPECIES } = await repo('src/world/gen/terrain/swarmPaint.js');
  const b = Building();
  Object.keys(G).forEach((sp, k) => {
    const geo = G[sp];
    const P = geo.attributes.position.array, C = geo.attributes.color.array, W = geo.attributes.aWing.array;
    // (a part a colour of it: its first vertex's colour each triangle; the wings their own part)
    const by = new Map();
    for (let t = 0; t < P.length / 9; t++) {
      const wing = W[t * 3] > 0.5;
      const c = [C[t * 9], C[t * 9 + 1], C[t * 9 + 2]];
      const key = `${wing ? 'wing' : 'body'}|${c.map((v) => v.toFixed(4)).join(',')}`;
      if (!by.has(key)) by.set(key, { wing, c, pos: [] });
      for (let i = 0; i < 9; i++) by.get(key).pos.push(P[t * 9 + i] + (i % 3 === 0 ? (k % 4) * 1.6 - 2.4 : i % 3 === 2 ? Math.floor(k / 4) * 1.6 - 0.8 : 0.3));
    }
    let n = 0;
    for (const q of by.values()) {
      const name = `${SWARM_SPECIES[sp].label.replace(/ \(.*\)$/, '')}: ${q.wing ? 'wings' : `body ${++n}`}`;
      const s = {};
      new THREE.Color().setRGB(...q.c).getRGB(s, THREE.SRGBColorSpace);
      b.part(name, q.wing ? 'glass' : 'skin', [s.r, s.g, s.b], ['drawn']);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(q.pos, 3));
      g.computeVertexNormals();
      b.parts.get(name).g.add(new THREE.Mesh(g, b.parts.get(name).mat));
    }
  });
  return {
    b, kg: 0.01, hp: 1, zones: 1, levels: false, name: 'Swarms (insects and small fish)', kind: 'thing', category: 'Creatures',
    tags: ['insect', 'fish', 'swarm', 'butterfly', 'dragonfly', 'midge', 'moth', 'minnow', 'stickleback', 'sardine', 'damselfish', 'creature'],
    notes: `The swarms' shapes (FEAT-208 d, WP-E: its figure.glb their source): the butterfly, dragonfly, midge, moth, minnow, stickleback, sardine and damselfish a unit long along +z, as render/swarms.js instances and poses them in the GPU (scaled by each species' length, world/gen/terrain/swarmPaint.js SWARM_SPECIES). Its figure.glb a geometry a species (position, color, aWing: 1 on a wing's vertices, normal); made by scripts/creatureFigures/makeSwarms.mjs from the code that made them (render/swarms.js at ${SWARMS_REV}). Its object.glb the eight side by side.`,
  };
}

async function write() {
  const { writeFigure } = await repo('src/objects/figureFile.js');
  const { bakeBuilding } = await repo('src/world/gen/building/buildingDesign.js');
  const { writeObject } = await import('../devObjects.mjs');
  const { installFigure } = await import('./installFigure.mjs');
  const G = await oldSwarms();
  let old = null;
  try {
    old = JSON.parse(execFileSync('git', ['show', `HEAD:public/library/objects/${SWARMS_ID}/entry.json`], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
  } catch {}
  const { entry, files } = await bakeBuilding(SWARMS_ID, await objectDesign(G), old);
  await writeObject(ROOT, { entry, files });
  const species = Object.keys(G);
  const out = writeFigure({
    name: 'swarms',
    geometries: Object.fromEntries(species.map((sp) => [sp, { attributes: Object.fromEntries(ATTRS.map((a) => [a, G[sp].attributes[a]])), index: null }])),
    data: { kind: 'swarms', unit: 'a unit long along +z (scaled by the species length); aWing 1 on a wing (it beats about the body’s long axis)', species, default: 'swarms', variants: { swarms: { geometries: species } } },
  });
  const tmp = join(mkdtempSync(join(tmpdir(), 'swarms-')), 'figure.glb');
  writeFileSync(tmp, out);
  const e = installFigure(SWARMS_ID, tmp);
  console.log(SWARMS_ID, e.files.map((q) => `${q.name} ${q.size}`).join(', '));
}

/** The figure's geometries against the old code's, every attribute to the bit. → the numbers compared. */
export async function check() {
  const { readFigure } = await repo('src/objects/figureFile.js');
  const F = readFigure(readFileSync(join(ROOT, 'public/library/objects', SWARMS_ID, 'figure.glb')));
  const O = await oldSwarms();
  let n = 0;
  for (const [sp, a] of Object.entries(O)) {
    const g = F.geometries[sp];
    if (!g) throw new Error(`${sp}: not in the figure`);
    for (const at of ATTRS) {
      const x = a.attributes[at].array, y = g.attributes[at]?.array;
      if (!y || x.length !== y.length || x.some((v, i) => !Object.is(v, y[i]))) throw new Error(`${sp} ${at} differs`);
      n += x.length;
    }
  }
  return n;
}

if (process.argv[1]?.endsWith('makeSwarms.mjs')) {
  if (process.argv.includes('--check')) console.log(`swarms compared: ${await check()} numbers the same to the bit`);
  else await write();
}
