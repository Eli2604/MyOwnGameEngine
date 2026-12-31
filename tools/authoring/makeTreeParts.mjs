/**
 * The trees' close-up kit as one library file (FEAT-491 stage 5 of the place drawings, WP-PLACEPARTS7): the fixed shapes
 * render/treeDetail.js built in code and instanced over every tree in reach (a shelf bracket, a birch's hoof, a conifer's
 * red-belted conk, a climber's stem piece, an ivy leaf, a moss cushion, a lichen rosette, a ball of mistletoe, a drop of
 * resin, a wasp's paper nest), made once from the code that made them (render/treeDetail.js at REV, read from git:
 * scripts/creatureFigures/lib.mjs oldModule; each pool's geometry as the old renderer's build() made it) and written as
 * nature/parts/trees/kit, a piece a shape about its own origin (its unit size: each instance scales it), its vertex
 * colours as painted (the instance tints over them) and its normals as drawn (objects/glb.js crease 'kept'), quantised by
 * the model pipeline with its triangles kept in their order (makeCastleParts.mjs castlePartGlb; under the pipeline's
 * ladder threshold and marked optimised, scripts/optimizeModels.mjs leaves it as it is).
 *
 * What stays render/treeDetail.js's: where each one grows (sim/treeDetail.js treeGrowth, by the tree's seed: its trunk
 * line, its limbs, the ground's slope), how many the season and the tier give, the fade-in, the moss's cover and dryness,
 * the charring, a felled tree's fall; and the roots (the tree's own bark geometry and batched material, render/trees.js)
 * and the honey fungus (a file already: nature/plants/mushrooms).
 *
 *   node tools/authoring/makeTreeParts.mjs           write it
 *   node tools/authoring/makeTreeParts.mjs --check   the stored file's shapes against the old code's
 */
import * as THREE from 'three';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { oldModule } from '../../scripts/creatureFigures/lib.mjs';
import { writeObject } from '../../scripts/devObjects.mjs';
import { readGlbMesh } from '../../src/render/fileModels.js';
import { TREE_KIT, TREE_KIT_SHAPES } from '../../src/render/treeDetail.js';
import { castlePartGlb } from './makeCastleParts.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');
/** The revision whose render/treeDetail.js made the file (integrate-dec24 when it was made). */
export const REV = '7dcb61483';
const MODULE = 'src/render/treeDetail.js';

/** The sim material of each shape (what a piece is, in the 📦 Objects module). */
const SIM = { shelf: 'wood', hoof: 'wood', conk: 'wood', stem: 'twigs', leaf: 'leaves', pad: 'leaves', lichen: 'leaves', mistletoe: 'leaves', resin: 'wood', nest: 'paper' };

/** The old renderer, built (its pools: the shapes it instanced), from render/treeDetail.js at rev. */
export async function oldRenderer(rev = REV) {
  const { TreeDetailRenderer } = await oldModule(rev, MODULE);
  const R = new TreeDetailRenderer(new THREE.Group());
  R.build();
  return R;
}

/** The kit's shapes from the old renderer: [{ name, geo, material }] in TREE_KIT_SHAPES' order. */
export async function oldShapes(rev = REV) {
  const R = await oldRenderer(rev);
  return Object.entries(TREE_KIT_SHAPES).map(([name, S]) => ({ name, geo: R.pools[S.pool].geometry, material: SIM[name] }));
}

/**
 * The shapes as one mesh of objects/glb.js' form: a region a shape, each geometry's corners in its triangles' order
 * (its index expanded), a point shared where all of it (position, normal, uv, colour) is alike to the bit; a shape with
 * no colours white, with no uv (0, 0) (the renderer drops what the old shape had not: TREE_KIT_SHAPES).
 */
export function kitMesh(shapes) {
  const pos = [], nrm = [], uv = [], col = [], idx = [], reg = [], regions = [];
  const at = new Map();
  const f = new Float32Array(11), bits = new Uint32Array(f.buffer);
  shapes.forEach((P, r) => {
    regions.push({ name: P.name, color: '#ffffff', material: P.material ?? 'wood' });
    const g = P.geo;
    const A = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, C = g.attributes.color;
    const n = g.index ? g.index.count : A.count;
    for (let k = 0; k < n; k++) {
      const i = g.index ? g.index.getX(k) : k;
      f[0] = A.getX(i), f[1] = A.getY(i), f[2] = A.getZ(i);
      f[3] = N.getX(i), f[4] = N.getY(i), f[5] = N.getZ(i);
      f[6] = U ? U.getX(i) : 0, f[7] = U ? U.getY(i) : 0;
      f[8] = C ? C.getX(i) : 1, f[9] = C ? C.getY(i) : 1, f[10] = C ? C.getZ(i) : 1;
      const key = `${r}|${bits.join(',')}`;
      let j = at.get(key);
      if (j === undefined) {
        j = pos.length / 3;
        at.set(key, j);
        pos.push(f[0], f[1], f[2]);
        nrm.push(f[3], f[4], f[5]);
        uv.push(f[6], f[7]);
        col.push(f[8], f[9], f[10]);
      }
      idx.push(j);
    }
    for (let t = 0; t < n / 3; t++) reg.push(r);
  });
  return { pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), uv: Float32Array.from(uv), col: Float32Array.from(col), idx: Uint32Array.from(idx), reg: Uint8Array.from(reg), regions, texture: null };
}

const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const same = (a, b) => (a == null && b == null) || (a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i])));

/** The kit's file as the old code makes it now (its bytes) and its mesh. */
export async function makeTreeKit(rev = REV) {
  const shapes = await oldShapes(rev);
  const mesh = kitMesh(shapes);
  return { shapes, mesh, glb: castlePartGlb(mesh, 'treeKit') };
}

/** The stored file against the old code's: → the differences ([] when it is what the maker writes now). */
export async function checkTreeParts(rev = REV) {
  const dir = `${ROOT}/public/library/objects/${TREE_KIT}`;
  if (!existsSync(`${dir}/object.glb`)) return [`${TREE_KIT}: no file: node tools/authoring/makeTreeParts.mjs`];
  const { glb } = await makeTreeKit(rev);
  const A = readGlbMesh(glb), B = readGlbMesh(new Uint8Array(readFileSync(`${dir}/object.glb`)));
  const ok = same(A.pos, B.pos) && same(A.nrm, B.nrm) && same(A.uv, B.uv) && same(A.col, B.col) && A.regions.length === B.regions.length && A.regions.every((r, i) => r.name === B.regions[i].name && same(r.index, B.regions[i].index));
  return ok ? [] : [`${TREE_KIT}: its shapes differ from the code at ${rev}`];
}

async function write(rev = REV) {
  const IP = `${ROOT}/public/library/objects/index.json`;
  const { shapes, mesh, glb } = await makeTreeKit(rev);
  // (its triangles as many as drawn, each shape)
  const back = readGlbMesh(glb);
  for (const S of shapes) {
    const have = back.regions.find((r) => r.name === S.name).index.length / 3;
    if (have !== tris(S.geo)) throw new Error(`${TREE_KIT} ${S.name}: ${have} triangles written, ${tris(S.geo)} drawn`);
  }
  const entry = {
    id: TREE_KIT,
    name: 'Tree close-up kit (drawn)',
    tags: ['tree', 'fungus', 'bracket', 'ivy', 'moss', 'lichen', 'mistletoe', 'resin', 'nest'],
    source: 'designed',
    category: 'Nature',
    kind: 'part',
    kg: 0,
    created: Date.UTC(2026, 11, 31),
    notes: `The shapes render/treeDetail.js instances over every tree close to the eye, each about its own origin at its unit size (an instance scales and tints it): shelf, hoof and conk (bracket fungi growing out of the wood along +z), stem (a climber's stem piece along +y), leaf (an ivy leaf, its stalk at the origin, its tip at +z 1), pad (a moss cushion), lichen (a rosette), mistletoe (a ball, radius 1), resin (a drop), nest (a wasp's paper nest hanging from y 0). Their vertex colours as painted. Where each grows, how many and how big is each tree's own (sim/treeDetail.js treeGrowth, by its seed), the season's and the tier's. Made by tools/authoring/makeTreeParts.mjs from the code that made them (${MODULE} at ${rev}), its normals as drawn.`,
    files: [{ name: 'object.glb', type: 'model/gltf-binary', size: glb.length }],
    main: 'object.glb',
    transform: { scale: 1, height: null, up: 'y', rot: [0, 0, 0], pivot: 'origin' },
    collision: { mode: 'none' },
    parts: mesh.regions.map((r) => ({ name: r.name, color: r.color, material: r.material })),
    pieces: mesh.regions.map((r, i) => ({ id: `piece-${r.name.toLowerCase()}`, name: r.name, regions: [i], material: r.material, tags: [] })),
    physics: { environment: 'land', gravity: 0, buoyancy: 0, wind: 0 },
    generator: { model: 'treeDetail', by: 'tools/authoring/makeTreeParts.mjs', rev, from: 'the close-up kit of every tree', drawing: null },
    rev: 1,
  };
  const before = JSON.parse(readFileSync(IP, 'utf8')).items.filter((x) => x.id !== TREE_KIT);
  await writeObject(ROOT, { entry, files: [{ name: 'object.glb', data: Buffer.from(glb).toString('base64') }] });
  console.log(`${TREE_KIT}: ${shapes.length} shapes, ${mesh.idx.length / 3} triangles, ${mesh.pos.length / 3} points, ${(glb.length / 1024).toFixed(0)} kB`);
  // (the index as it was, the kit put after the trees)
  const I = JSON.parse(readFileSync(IP, 'utf8'));
  const mine = I.items.filter((x) => x.id === TREE_KIT);
  let at = -1;
  before.forEach((x, i) => /^nature\/trees\//.test(x.id) && (at = i));
  before.splice(at < 0 ? before.length : at + 1, 0, ...mine);
  writeFileSync(IP, JSON.stringify({ ...I, items: before }, null, 1) + '\n');
}

if (process.argv[1]?.endsWith('makeTreeParts.mjs')) {
  if (process.argv.includes('--check')) {
    const bad = await checkTreeParts();
    console.log(bad.length ? bad.join('\n') : `the trees' close-up kit (${TREE_KIT}) is the code's`);
    process.exitCode = bad.length ? 1 : 0;
  } else await write();
}
