/**
 * The docks' fixed drawing as library parts (FEAT-491 stage 7, WP-PLACEPARTS5): what render/docks.js buildDocks built in
 * code over the docks' voxels (the quay's walls, weed, coping and flagged apron, bollards and their rings, fenders, the
 * boat steps, the lanterns, the sheers and their windlass, the crane; the slip's ground ways and keel blocks, its
 * scaffolding, ladder and chips; the sawpit, its log and sawdust; the timber stacks; the steam box, its trestles and
 * boiler; the pitch pots on their fires; the rope walk; the workshop, its bench, tools and grindstone), made once from the
 * code that made it (render/docks.js at REV, read from git: scripts/creatureFigures/lib.mjs oldModule) and written as
 * objects of the 📦 library:
 *
 *   docks-<key>  a parameter set (render/docks.js docksPartsId: the quay's level, the berth, the seed; for every set the
 *                scenes place and the model's defaults): a piece a material ('parts:<material>', '.detail' its fine
 *                detail), its parts' triangles in the drawing's order; the entry's generator.drawing.parts the parts
 *                list in order (each part's name, material, tint, voxel box, what it follows, its glow; a run of its
 *                piece's triangles, or the kit's shape it is an instance of and its matrix)
 *   kit          the shapes the drawing repeats (a coping stone, a flag, a bollard, a fender, a keel block, a plank, a
 *                sticker, a baulk, a wall plank), one file for every set: a piece a shape
 *
 * The hull on the stocks is not in them (the model draws the docks with `slipHull` false: the yard's drawing frames and
 * planks her as it gets on, render/shipyardDrawing.js, which keeps her in code). The seeds the old code took from the
 * placement's owner (render/villageDrawing.js: seed × 7 + owner × 13) are the first scene's that places the set (the
 * defaults' 0): the file keeps that look for every owner since. Each piece's points and normals as the code drew them
 * (objects/glb.js crease 'kept'), quantised by the model pipeline with the triangles kept in their order
 * (makeCastleParts.mjs castlePartGlb; the pipeline's keep for buildings/parts/docks/).
 *
 *   node tools/authoring/makeDocksParts.mjs           write them
 *   node tools/authoring/makeDocksParts.mjs --check   each stored file's pieces and drawing against the old code
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { oldModule } from '../../scripts/creatureFigures/lib.mjs';
import { writeObject } from '../../scripts/devObjects.mjs';
import { readGlbMesh } from '../../src/render/fileModels.js';
import { buildScene } from '../../src/models/voxelizer.js';
import { DOCKS_PARTS, DOCKS_KIT } from '../../src/render/placeParts.js';
import { docksPartsId, docksDrawn } from '../../src/render/docks.js';
import { placements, piecesMesh, castlePartGlb } from './makeCastleParts.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');
/** The revision whose render/docks.js made the files (integrate-dec24 when they were made). */
export const REV = '17a8f6109';
const MODEL = 'docks';
const MODULE = 'src/render/docks.js';

/** The docks' drawing prop for a placement's parameters (the 'village' prop of kind 'docks': its params), its owner the scene's. */
export function placedDocks(params, owner) {
  const r = buildScene({ world: { size: [6, 6, 6], h: 0.3 }, objects: [{ type: MODEL, params, x: 3, z: 3, y: 0 }] });
  const pr = r.world.props.find((p) => p.type === 'village' && p.kind === 'docks');
  return { ...pr, p: [0, 0, 0], heading: 0, owner };
}

/** The sets to make: [{ id, pr, from }], one per drawn parameter set (the first placement's owner). */
export function docksSets() {
  const out = [];
  const seen = new Set();
  for (const q of placements(MODEL)) {
    const pr = placedDocks(q.params, q.owner);
    const id = docksPartsId(pr.params);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, pr, from: q.from });
  }
  return out;
}

/** The params the old code was given for a placement (render/villageDrawing.js: its seed the owner's). */
export const drawnParams = (pr) => ({ ...(pr.params ?? {}), seed: (pr.params?.seed ?? 1) * 7 + (pr.owner ?? 0) * 13 });

/** The old drawing's parts of a placement (render/docks.js at rev: buildDocks, as render/villageDrawing.js asked for them, no world). */
export async function oldDocks(pr, rev = REV) {
  const { buildDocks } = await oldModule(rev, MODULE);
  return buildDocks(drawnParams(pr), { ground: null });
}

const r6 = (v) => Math.round(v * 1e6) / 1e6;
const round = (a) => a.map(r6);
const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

/** The sim's material of a drawn key (what a piece is, in the 📦 Objects module; the docks' voxels are the sim). */
const SIM = { ashlar: 'ashlar', weed: 'seaweed', iron: 'steel', stone: 'stone', rope: 'fabric', oak: 'oak', glass: 'glass', board: 'wood', bark: 'bark', wood: 'pine', straw: 'twigs', endgrain: 'oak', brick: 'brick', coal: 'charcoal', sack: 'fabric', shingle: 'shingles' };

/** The parts' pieces and drawing, and the kit's shapes, from the old drawing's parts: { pieces, kit, drawing }. */
export function docksPieces(B) {
  const groups = new Map();
  const parts = [];
  for (const p of B.list) {
    if (p.when) throw new Error(`docks part ${p.name}: shown \`when\` (not made here)`);
    const e = { name: p.name, key: p.mat, tint: round(p.tint) };
    if (p.detail) e.detail = true;
    if (p.bind) e.bind = p.bind.map(round);
    if (p.follow != null) e.follow = p.follow;
    if (p.lit) e.lit = p.lit;
    if (p.inst) {
      e.inst = p.inst;
      e.m = round(p.matrix.elements);
    } else {
      const k = `${p.mat}${p.detail ? '.detail' : ''}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(...p.geos);
      e.tris = p.geos.reduce((s, g) => s + tris(g), 0);
    }
    parts.push(e);
  }
  const pieces = [...groups].map(([k, geos]) => ({ name: `parts:${k}`, geos, material: SIM[k.split('.')[0]] ?? 'stone' }));
  const kit = [...B.shapes].map(([k, S]) => ({ name: k, geos: [S.geo], material: SIM[S.mat] ?? 'stone' }));
  return { pieces, kit, drawing: { parts } };
}

/** A set's pieces, kit and drawing, made from the old drawing. */
export async function makeDocksSet(S, rev = REV) {
  const made = docksPieces((await oldDocks(S.pr, rev)).parts);
  return { ...made, mesh: piecesMesh(made.pieces, false), kitMesh: piecesMesh(made.kit, false) };
}

const same = (a, b) => (a == null && b == null) || (a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i])));
/** Whether a stored glb is what this mesh writes now (points, normals, regions and their triangles, to the bit). */
function sameGlb(mesh, name, file) {
  const A = readGlbMesh(castlePartGlb(mesh, name)), B = readGlbMesh(new Uint8Array(readFileSync(file)));
  return same(A.pos, B.pos) && same(A.nrm, B.nrm) && same(A.uv, B.uv) && A.regions.length === B.regions.length && A.regions.every((r, i) => r.name === B.regions[i].name && same(r.index, B.regions[i].index));
}

/** The stored files against the old code's: each piece's points and normals, the kit's shapes, the drawing. → the differences. */
export async function checkDocksParts(rev = REV) {
  const bad = [];
  const kitDir = `${ROOT}/public/library/objects/${DOCKS_KIT}`;
  if (!existsSync(`${kitDir}/object.glb`)) bad.push(`${DOCKS_KIT}: no file: node tools/authoring/makeDocksParts.mjs`);
  for (const S of docksSets()) {
    const dir = `${ROOT}/public/library/objects/${S.id}`;
    if (!existsSync(`${dir}/object.glb`)) {
      bad.push(`${S.id}: no file (for ${S.from}): node tools/authoring/makeDocksParts.mjs`);
      continue;
    }
    const made = await makeDocksSet(S, rev);
    if (!sameGlb(made.mesh, 'docks', `${dir}/object.glb`)) bad.push(`${S.id}: its pieces differ from the code at ${rev}`);
    if (existsSync(`${kitDir}/object.glb`) && !sameGlb(made.kitMesh, 'docksKit', `${kitDir}/object.glb`)) bad.push(`${DOCKS_KIT}: its shapes differ from those of ${S.id} at ${rev}`);
    const E = JSON.parse(readFileSync(`${dir}/entry.json`, 'utf8'));
    if (JSON.stringify(E.generator?.drawing) !== JSON.stringify(made.drawing)) bad.push(`${S.id}: its drawing differs from the code at ${rev}`);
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
    category: 'Buildings',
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

/** Its triangles as many as drawn, each piece (a part is a run of its piece's triangles). */
function heldTriangles(id, pieces, glb) {
  const back = readGlbMesh(glb);
  for (const P of pieces) {
    const want = P.geos.reduce((s, g) => s + tris(g), 0), have = back.regions.find((r) => r.name === P.name).index.length / 3;
    if (want !== have) throw new Error(`${id} ${P.name}: ${have} triangles written, ${want} drawn`);
  }
}

async function write(rev = REV) {
  const IP = `${ROOT}/public/library/objects/index.json`;
  const sets = docksSets();
  const ids = new Set([...sets.map((S) => S.id), DOCKS_KIT]);
  const before = JSON.parse(readFileSync(IP, 'utf8')).items.filter((x) => !ids.has(x.id));
  let kitDone = null;
  for (const S of sets) {
    const made = await makeDocksSet(S, rev);
    const glb = castlePartGlb(made.mesh, 'docks');
    heldTriangles(S.id, made.pieces, glb);
    const entry = entryOf(S.id, made.mesh, glb, {
      name: 'Docks and shipyard (drawn)',
      tags: ['docks', 'quay', 'shipyard', 'harbour', 'timber'],
      notes: `The docks' fixed drawing over their voxels: the quay's ashlar walls, weed and coping, the flagged apron, the stone bollards and their rings, rope fenders, the boat steps, the lanterns on their posts, the sheers and their windlass, the crane; the slip's ground ways and keel blocks, its scaffolding, ladder and chips; the sawpit with its log; the stacks of plank, baulks and spars; the steam box and its boiler; the pitch pots on their fires; the rope walk; the workshop with its bench, tools and grindstone. A piece a material, its parts' triangles in the drawing's order; the drawing's parts list (names, tints, voxel boxes, what each follows, its glow; the repeated shapes instances of ${DOCKS_KIT}) its generator.drawing. In the docks' own frame (world/gen/port/docksLayout.js: x along the quay, z across it, y up from the sea). For the parameters of ${S.from}. Made by tools/authoring/makeDocksParts.mjs from the code that made it (${MODULE} at ${rev}), its normals as drawn; drawn by ${MODULE} through render/villageDrawing.js. The hull on the stocks is the yard's drawing's (render/shipyardDrawing.js).`,
      generator: { model: MODEL, by: 'tools/authoring/makeDocksParts.mjs', rev, for: docksDrawn(S.pr.params), owner: S.pr.owner, from: S.from, drawing: made.drawing },
    });
    await writeObject(ROOT, { entry, files: [{ name: 'object.glb', data: Buffer.from(glb).toString('base64') }] });
    console.log(`${S.id} (${S.from}): ${made.pieces.length} pieces, ${made.drawing.parts.length} parts, ${made.mesh.idx.length / 3} triangles, ${made.mesh.pos.length / 3} points, ${(glb.length / 1024).toFixed(0)} kB`);
    // the kit: the same shapes from every set (said if not)
    const kglb = castlePartGlb(made.kitMesh, 'docksKit');
    if (kitDone) {
      if (!Buffer.from(kglb).equals(Buffer.from(kitDone))) throw new Error(`${S.id}: its repeated shapes are not the kit's`);
      continue;
    }
    heldTriangles(DOCKS_KIT, made.kit, kglb);
    kitDone = kglb;
    const kentry = entryOf(DOCKS_KIT, made.kitMesh, kglb, {
      name: 'Docks kit (drawn)',
      tags: ['docks', 'quay', 'coping', 'flagstone', 'bollard', 'plank'],
      notes: `The shapes the docks' drawing repeats, each about its own origin as the code made it once: a coping stone, a flagstone, a stone bollard, a rope fender, a keel block, a plank, a sticker, a baulk, a wall plank (a piece a shape, its name the drawing's). Laid by the docks' files' drawings (${DOCKS_PARTS}/docks-<key>: each instance's matrix and tint). Made by tools/authoring/makeDocksParts.mjs from the code that made them (${MODULE} at ${rev}), its normals as drawn.`,
      generator: { model: MODEL, by: 'tools/authoring/makeDocksParts.mjs', rev, from: 'the shapes of every set', drawing: null },
    });
    await writeObject(ROOT, { entry: kentry, files: [{ name: 'object.glb', data: Buffer.from(kglb).toString('base64') }] });
    console.log(`${DOCKS_KIT}: ${made.kit.length} shapes, ${made.kitMesh.idx.length / 3} triangles, ${(kglb.length / 1024).toFixed(0)} kB`);
  }
  // (the index as it was, the docks' parts put after the other places')
  const I = JSON.parse(readFileSync(IP, 'utf8'));
  const mine = I.items.filter((x) => ids.has(x.id)).sort((a, b) => a.id.localeCompare(b.id));
  let at = -1;
  before.forEach((x, i) => /^buildings\/parts\/(castle|church|office|camp)\//.test(x.id) && (at = i));
  before.splice(at < 0 ? before.length : at + 1, 0, ...mine);
  writeFileSync(IP, JSON.stringify({ ...I, items: before }, null, 1) + '\n');
}

if (process.argv[1]?.endsWith('makeDocksParts.mjs')) {
  if (process.argv.includes('--check')) {
    const bad = await checkDocksParts();
    console.log(bad.length ? bad.join('\n') : `the docks part files (${DOCKS_PARTS}) are the code's`);
    process.exitCode = bad.length ? 1 : 0;
  } else await write();
}
