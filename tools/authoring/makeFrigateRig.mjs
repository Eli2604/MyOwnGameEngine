/**
 * The frigate's rig as library parts (FEAT-491 stage 6b, WP-PLACEPARTS8): what render/frigate.js buildSpars and
 * buildLines built in code (her masts tapered and hooped, their caps and trucks, the tops with their rims, rails,
 * trestle and cross trees, the crosstrees at the topmast heads, the bowsprit, jib boom, the bowsprit's cap and gammoning,
 * the spritsail yard and the martingale; a stump for each mast, what stands when it has gone; the yards' spar, the
 * blocks and the deadeyes), the oar of her launch's rowers (render/frigateSail.js boatOars) and the shot hole and
 * stove-in planking drawn on her side (render/frigateDamage.js shotHoleGeo, stoveGeo), made once from the code that made
 * them (those files at REV, read from git: scripts/creatureFigures/lib.mjs oldModule) and written as objects of the 📦
 * library:
 *
 *   ships/parts/frigate/rig       her still spars as every seed draws them: a piece a material ('rig:<material>'), its
 *                                 parts' triangles in the drawing's order; a mast's stump ('stump:<mast>'); the entry's
 *                                 generator.drawing { parts: [{ key, tag (its mast: gone with it), tris, jit (a spar's
 *                                 tint jittered by her seed's stream, ±jit, as the code drew it) }], stumps: [{ mast,
 *                                 tris, top }] }
 *   ships/parts/frigate/rig-kit   the shapes repeated, a piece each about its own origin: 'yard' (the unit spar every
 *                                 yard, the gaff and the boom scale: along z, -0.5..0.5), 'block', 'deadeye', 'oar' (from
 *                                 its rowlock along +x), 'shot hole' and 'stove in' (their painted vertex colours, +z out
 *                                 of her side)
 *
 * The block was a lump of Math.random's (each frigate's its own): the file's is the one the stream sim/rng.js
 * seedRandom(1) draws. Each piece's points and normals as the code drew them (objects/glb.js crease 'kept'), quantised
 * by the model pipeline with the triangles kept in their order (makeCastleParts.mjs castlePartGlb; the pipeline's keep
 * for ships/parts/frigate/).
 *
 * Kept in code (they follow the sim): the sails' cloth (a grid a sail, its belly, set and furled, braced, torn, shot
 * away: render/frigate.js, frigateSail.js, frigateDamage.js), the lines (each a run of a unit tube along its polyline as
 * it sags, hauls and parts), the flags (waved), the yards' and spars' places (hoisted, braced, swung, a mast lost), the
 * crew (posed by their work: render/frigateCrew.js; what they hold kit/tools/ship-tools already), the holes' places, the
 * grapnels' lines, the fires and smoke, her voxels; and THREE's own primitives sized by a number (the lines' and cables'
 * unit tube, a cannon ball, an abandoning boat's bowl, a staff's rod, the saw's blade and a plank on the shoulder).
 *
 *   node tools/authoring/makeFrigateRig.mjs           write them
 *   node tools/authoring/makeFrigateRig.mjs --check   each stored file's pieces and drawing against the old code
 */
import * as THREE from 'three';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { oldModule } from '../../scripts/creatureFigures/lib.mjs';
import { writeObject } from '../../scripts/devObjects.mjs';
import { readGlbMesh } from '../../src/render/fileModels.js';
import { frigateLayout } from '../../src/vehicles/ship/frigateLayout.js';
import { clean, rng } from '../../src/render/villageKit.js';
import { seedRandom } from '../../src/sim/rng.js';
import { FRIGATE_RIG, FRIGATE_RIG_KIT } from '../../src/render/placeParts.js';
import { piecesMesh, castlePartGlb } from './makeCastleParts.mjs';
import { kitMesh } from './makeTreeParts.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');
/** The revision whose render/frigate.js, frigateSail.js and frigateDamage.js made the files (integrate-dec24 when they were made). */
export const REV = '1ece6fdf4';
const MODEL = 'frigate';
const FRIGATE = 'src/render/frigate.js', SAIL = 'src/render/frigateSail.js', DAMAGE = 'src/render/frigateDamage.js';
/** The stream the block's lump is drawn from (it was Math.random's). */
export const BLOCK_SEED = 1;
/** The kit's shapes, in the file's order. */
export const KIT_SHAPES = ['yard', 'block', 'deadeye', 'oar', 'shot hole', 'stove in'];
/** The kit's shapes with their own vertex colours. */
export const KIT_COLOURED = new Set(['shot hole', 'stove in']);

/** The sim's material of a drawn key (what a piece is, in the 📦 Objects module). */
const SIM = { shipBlack: 'oak', shipWood: 'pine', shipOak: 'oak', shipMast: 'pine', shipIron: 'steel', shipRope: 'fabric' };
const KIT_SIM = { yard: 'pine', block: 'oak', deadeye: 'oak', oar: 'pine', 'shot hole': 'oak', 'stove in': 'oak' };

/**
 * The old drawing's rig for a seed (render/frigate.js at rev): buildSpars and buildLines run on a drawing of their own (no
 * hull, no fittings), what they merged with what stands still recorded in order ({ key, geo, tint, tag, jit: how many of
 * the seed stream's jitters its tint drew }), and the shapes they instanced. Her block drawn on seedRandom(BLOCK_SEED).
 */
export async function oldRig(seed = 1, rev = REV) {
  const { FrigateDrawing } = await oldModule(rev, FRIGATE);
  const d = Object.create(FrigateDrawing.prototype);
  d.L = frigateLayout();
  d.R = rng(seed * 31 + 7);
  d.rig = new THREE.Group();
  d.pr = { p: [0, 0, 0], params: { seed } };
  const parts = [];
  let jits = 0;
  const jit = d.R.jit;
  d.R.jit = (s) => {
    jits++;
    return jit(s);
  };
  d.still = {
    tag: null,
    mats: new Map(),
    add(key, geo, tint = [1, 1, 1]) {
      if (!geo) return;
      parts.push({ key, geo: clean(geo), tint, tag: this.tag ?? null, jit: jits });
      jits = 0;
    },
  };
  d.buildSpars();
  const S = seedRandom(BLOCK_SEED);
  try {
    d.buildLines();
  } finally {
    S.restore();
  }
  return { parts, stumps: d.stumps, yard: d.yards.geometry, block: d.blocks.geometry, deadeye: d.deadeyeMesh.geometry };
}

/** The old shapes of her launch's oar and her side's holes (render/frigateSail.js, render/frigateDamage.js at rev). */
export async function oldKitShapes(rev = REV) {
  const { oldBoatOars } = await oldModule(rev, SAIL, { append: 'export { boatOars as oldBoatOars };' });
  const { oldShotHoleGeo, oldStoveGeo } = await oldModule(rev, DAMAGE, { append: 'export { shotHoleGeo as oldShotHoleGeo, stoveGeo as oldStoveGeo };' });
  const LM = new THREE.Group();
  oldBoatOars(LM, { length: 9.1, beam: 2.6, men: [] });
  return { oar: LM.userData.oars.geometry, 'shot hole': oldShotHoleGeo(), 'stove in': oldStoveGeo() };
}

const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const sameArr = (a, b) => a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
/** Position, normal (and colour) only, as drawn. */
const plain = (g, colours = false) => {
  const out = new THREE.BufferGeometry();
  for (const a of ['position', 'normal', ...(colours ? ['color'] : [])]) out.setAttribute(a, g.attributes[a]);
  return out;
};

/**
 * The rig file's pieces and drawing from the old rigs of every seed (Rs: the first the default's): the parts' shapes
 * the same in every seed, their tints the seed's stream's (each spar's jitter drawn in order: only how much it is, kept).
 */
export function rigPieces(Rs) {
  const R0 = Rs[0];
  for (const R of Rs) {
    if (R.parts.length !== R0.parts.length) throw new Error(`${R.parts.length} parts, the default's ${R0.parts.length}`);
    R.parts.forEach((p, i) => {
      const q = R0.parts[i];
      if (p.key !== q.key || p.tag !== q.tag || p.jit !== q.jit || !sameArr(p.geo.attributes.position.array, q.geo.attributes.position.array)) throw new Error(`part ${i}: not the same in every seed`);
    });
  }
  const groups = new Map();
  const parts = [];
  for (const p of R0.parts) {
    if (p.jit !== 0 && p.jit !== 3) throw new Error(`part ${parts.length}: ${p.jit} jitters`);
    if (!p.jit && !p.tint.every((v) => v === 1)) throw new Error(`part ${parts.length}: a tint of its own`);
    const name = `rig:${p.key}`;
    (groups.get(name) ?? groups.set(name, []).get(name)).push(plain(p.geo));
    const e = { key: p.key, tris: tris(p.geo) };
    if (p.tag) e.tag = p.tag;
    if (p.jit) e.jit = 0.05;
    parts.push(e);
  }
  // (the jitter as much as the code drew: its tint 1 ± 0.05 each channel)
  for (const R of Rs)
    R.parts.forEach((p) => {
      if (p.jit && p.tint.some((v) => Math.abs(v - 1) > 0.05 + 1e-9)) throw new Error('a tint jittered more than 0.05');
    });
  const pieces = [...groups].map(([name, geos]) => ({ name, geos, material: SIM[name.split(':')[1]] ?? 'oak' }));
  const stumps = [];
  for (const [mast, S] of Object.entries(R0.stumps)) {
    pieces.push({ name: `stump:${mast}`, geos: [plain(S.geo)], material: 'pine' });
    stumps.push({ mast, tris: tris(S.geo), top: S.top });
  }
  return { pieces, drawing: { parts, stumps } };
}

/** The kit's shapes from the old code: [{ name, geo, material }] in KIT_SHAPES' order. */
export async function kitPieces(R0, rev = REV) {
  const more = await oldKitShapes(rev);
  const G = { yard: R0.yard, block: R0.block, deadeye: R0.deadeye, ...more };
  return KIT_SHAPES.map((name) => ({ name, geo: plain(G[name], KIT_COLOURED.has(name)), material: KIT_SIM[name] }));
}

/** The seeds the scenes place, and the default's (the frigate hull's: tools/authoring/makeFrigateParts.mjs hullSets). */
export async function rigSeeds() {
  const { hullSets } = await import('./makeFrigateParts.mjs');
  return hullSets().map((S) => S.seed);
}

/** Both files' pieces, meshes and drawings, made from the old code. */
export async function makeRig(rev = REV) {
  const seeds = await rigSeeds();
  const Rs = [];
  for (const s of seeds) Rs.push(await oldRig(s, rev));
  const rig = rigPieces(Rs);
  const kit = await kitPieces(Rs[0], rev);
  return { seeds, rig: { ...rig, mesh: piecesMesh(rig.pieces, false) }, kit: { pieces: kit, mesh: kitMesh(kit) } };
}

/** Whether a stored glb is what this mesh writes now (points, normals, colours, regions and their triangles, to the bit). */
function sameGlb(mesh, name, file) {
  const A = readGlbMesh(castlePartGlb(mesh, name)), B = readGlbMesh(new Uint8Array(readFileSync(file)));
  const same = (a, b) => (a == null && b == null) || (a && b && sameArr(a, b));
  return same(A.pos, B.pos) && same(A.nrm, B.nrm) && same(A.col, B.col) && A.regions.length === B.regions.length && A.regions.every((r, i) => r.name === B.regions[i].name && sameArr(r.index, B.regions[i].index));
}

/** The stored files against the old code's: each piece's points and normals, the drawing. → the differences. */
export async function checkFrigateRig(rev = REV) {
  const bad = [];
  const made = await makeRig(rev);
  for (const [id, x, name, drawing] of [[FRIGATE_RIG, made.rig, 'frigateRig', made.rig.drawing], [FRIGATE_RIG_KIT, made.kit, 'frigateRigKit', null]]) {
    const dir = `${ROOT}/public/library/objects/${id}`;
    if (!existsSync(`${dir}/object.glb`)) {
      bad.push(`${id}: no file: node tools/authoring/makeFrigateRig.mjs`);
      continue;
    }
    if (!sameGlb(x.mesh, name, `${dir}/object.glb`)) bad.push(`${id}: its pieces differ from the code at ${rev}`);
    const E = JSON.parse(readFileSync(`${dir}/entry.json`, 'utf8'));
    if (JSON.stringify(E.generator?.drawing ?? null) !== JSON.stringify(drawing)) bad.push(`${id}: its drawing differs from the code at ${rev}`);
  }
  return bad;
}

/** An entry for a file of pieces. */
function entryOf(id, mesh, glb, o) {
  return {
    id,
    name: o.name,
    tags: o.tags,
    source: 'designed',
    category: 'From the code: ship and port',
    kind: 'part',
    kg: 0,
    created: Date.UTC(2026, 11, 31),
    notes: o.notes,
    files: [{ name: 'object.glb', type: 'model/gltf-binary', size: glb.length }],
    main: 'object.glb',
    transform: { scale: 1, height: null, up: 'y', rot: [0, 0, 0], pivot: 'origin' },
    collision: { mode: 'none' },
    parts: mesh.regions.map((r) => ({ name: r.name, color: r.color, material: r.material })),
    pieces: mesh.regions.map((r, i) => ({ id: `piece-${r.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`, name: r.name, regions: [i], material: r.material, tags: [] })),
    physics: { environment: 'land', gravity: 0, buoyancy: 0, wind: 0 },
    generator: o.generator,
    rev: 1,
  };
}

/** Its triangles as many as drawn, each piece. */
function heldTriangles(id, pieces, glb) {
  const back = readGlbMesh(glb);
  for (const P of pieces) {
    const want = (P.geos ?? [P.geo]).reduce((s, g) => s + tris(g), 0), have = back.regions.find((r) => r.name === P.name).index.length / 3;
    if (want !== have) throw new Error(`${id} ${P.name}: ${have} triangles written, ${want} drawn`);
  }
}

async function write(rev = REV) {
  const IP = `${ROOT}/public/library/objects/index.json`;
  const made = await makeRig(rev);
  const ids = new Set([FRIGATE_RIG, FRIGATE_RIG_KIT]);
  const before = JSON.parse(readFileSync(IP, 'utf8')).items.filter((x) => !ids.has(x.id));
  const glb = castlePartGlb(made.rig.mesh, 'frigateRig');
  heldTriangles(FRIGATE_RIG, made.rig.pieces, glb);
  const E = entryOf(FRIGATE_RIG, made.rig.mesh, glb, {
    name: 'Frigate rig (drawn)',
    tags: ['frigate', 'ship', 'mast', 'rig', 'bowsprit', 'top'],
    notes: `The frigate's still spars as her drawing has them, what every seed draws alike: her three masts (lower, top and topgallant, tapered, hounds swelling under each head, iron hoops down them), their caps and the topgallants' trucks; each top (its platform with the lubber's hole, its rim, the rail on its after edge, the trestle and cross trees under it) and the crosstrees at the topmast heads; the bowsprit and jib boom, the bowsprit's cap and gammoning, the spritsail yard and the martingale. A piece a material ('rig:<material>'), its parts' triangles in the drawing's order; each mast's stump ('stump:<mast>': the lower mast broken off a few metres over the deck, drawn when it has gone). The parts list its generator.drawing (each part's material, its mast: gone with it, how many triangles, and whether its tint is jittered by her seed's stream, ±jit; the stumps' tops). The yards, gaff and boom, the blocks and the deadeyes are ${FRIGATE_RIG_KIT}'s shapes. In her layout's frame (src/vehicles/ship/frigateLayout.js: x forward, y up from the waterline, z to port). Made by tools/authoring/makeFrigateRig.mjs from the code that made it (${FRIGATE} at ${rev}), its normals as drawn; drawn by render/frigate.js.`,
    generator: { model: MODEL, by: 'tools/authoring/makeFrigateRig.mjs', rev, for: 'every seed', seeds: made.seeds, drawing: made.rig.drawing },
  });
  await writeObject(ROOT, { entry: E, files: [{ name: 'object.glb', data: Buffer.from(glb).toString('base64') }], compact: true });
  console.log(`${FRIGATE_RIG}: ${made.rig.pieces.length} pieces, ${made.rig.drawing.parts.length} parts, ${made.rig.mesh.idx.length / 3} triangles, ${made.rig.mesh.pos.length / 3} points, ${(glb.length / 1024).toFixed(0)} kB`);
  const kglb = castlePartGlb(made.kit.mesh, 'frigateRigKit');
  heldTriangles(FRIGATE_RIG_KIT, made.kit.pieces, kglb);
  const K = entryOf(FRIGATE_RIG_KIT, made.kit.mesh, kglb, {
    name: 'Frigate rig kit (drawn)',
    tags: ['frigate', 'ship', 'yard', 'block', 'deadeye', 'oar', 'shot hole'],
    notes: `The shapes the frigate's drawing repeats, each about its own origin as the code made it once: yard (the unit spar every yard, the gaff and the boom are scaled from: along z from -0.5 to 0.5, radius 1 in its middle, tapering to its arms), block (a rigging block, a lump; scaled 0.09 × 0.13 × 0.09 at each lead), deadeye (a shroud's, its face across y), oar (her launch's rowers': from its rowlock along +x, the loom inboard, the blade out), shot hole (a ball's hole through her side in units of the mark's radius: the black middle, the charred rim, the broken planking, the strakes sprung, the splinters; +z out of her side, x along her planks; its painted vertex colours) and stove in (a ram's or the kraken's breach, the broken planks' ends bent in; its colours). Instanced by render/frigate.js (yards, blocks, deadeyes), render/frigateSail.js (the oars) and render/frigateDamage.js (the holes). Made by tools/authoring/makeFrigateRig.mjs from the code that made them (${FRIGATE}, ${SAIL} and ${DAMAGE} at ${rev}; the block on sim/rng.js seedRandom(${BLOCK_SEED}): it was Math.random's), its normals as drawn.`,
    generator: { model: MODEL, by: 'tools/authoring/makeFrigateRig.mjs', rev, for: 'every seed', drawing: null },
  });
  await writeObject(ROOT, { entry: K, files: [{ name: 'object.glb', data: Buffer.from(kglb).toString('base64') }], compact: true });
  console.log(`${FRIGATE_RIG_KIT}: ${made.kit.pieces.length} shapes, ${made.kit.mesh.idx.length / 3} triangles, ${(kglb.length / 1024).toFixed(0)} kB`);
  // (the index as it was, the rig's files after the frigate's other parts)
  const I = JSON.parse(readFileSync(IP, 'utf8'));
  const mine = I.items.filter((x) => ids.has(x.id)).sort((a, b) => a.id.localeCompare(b.id));
  let at = -1;
  before.forEach((x, i) => /^ships\/parts\//.test(x.id) && (at = i));
  before.splice(at < 0 ? before.length : at + 1, 0, ...mine);
  writeFileSync(IP, JSON.stringify({ ...I, items: before }, null, 1) + '\n');
}

if (process.argv[1]?.endsWith('makeFrigateRig.mjs')) {
  if (process.argv.includes('--check')) {
    const bad = await checkFrigateRig();
    console.log(bad.length ? bad.join('\n') : `the frigate's rig files (${FRIGATE_RIG}, ${FRIGATE_RIG_KIT}) are the code's`);
    process.exitCode = bad.length ? 1 : 0;
  } else await write();
}
