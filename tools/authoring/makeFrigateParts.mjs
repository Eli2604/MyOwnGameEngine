/**
 * The frigate's hull as library parts (FEAT-491 stage 6a, WP-PLACEPARTS6): what render/frigateHull.js buildFrigateHull
 * built in code over her voxels (the shell: the lower hull's skin, the strakes of planking, the wales, the ports lined,
 * the rail capped; the stern: transom, galleries, balusters, taffrail and its carving; the bow: the knee of the head,
 * head rails, catheads, hawse holes; the decks: planks, beams, knees, pillars, stanchions, waterways, coamings,
 * gratings, ladders, bulkheads, gangways; the fittings: pin and fife rails, belaying pins and coils, channels and
 * chainplates, bitts, galley, pumps, belfry, binnacle, skylight; the gun deck's racks, shot, boxes and mess tables; the
 * booms and chocks; the keel and the stem), made once from the code that made it (render/frigateHull.js at REV, read
 * from git: scripts/creatureFigures/lib.mjs oldModule) and written as objects of the 📦 library:
 *
 *   ships/parts/frigate/hull        what every seed draws alike: a piece a material ('parts:<material>', '.detail' its
 *                                   fine detail), its parts' triangles in the drawing's order; the entry's generator.drawing.parts the parts list in order (each
 *                                   part's name, material, detail; a run of its piece's triangles, or an instance of a
 *                                   kit shape and its matrix, or a fitting's file and where it is laid: the lion, the
 *                                   launch, whose shapes are their own files, ships/parts/figurehead, ships/boats/launch)
 *   ships/parts/frigate/kit         the shapes the drawing repeats, a piece each by its name (its own file: their points
 *                                   quantised over their own size, not the hull's 60 m)
 *   ships/parts/frigate/hull-<key>  a seed's (render/frigateHull.js frigateHullId: the seed only; for every seed the
 *                                   scenes place and the model's default): the parts whose shape the seed changes (the
 *                                   carvings' lumps: 'seed:<material>') and generator.drawing.tints, a part's tint each
 *
 * A part is the seed's when its triangles differ between the seeds made (they are lumps); everything else must be the
 * same in every seed but its tint (said if not). The old code's two hawse holes were indexed discs whose index the
 * drawing never read (16 points drawn as five stray triangles, the shipPitch mesh's later triangles a point out): the
 * files hold their triangles (the discs drawn). Each piece's points and normals as the code drew them (objects/glb.js
 * crease 'kept'), quantised by the model pipeline with the triangles kept in their order (makeCastleParts.mjs
 * castlePartGlb; the pipeline's keep for ships/parts/frigate/); the entries on one line (many numbers).
 *
 *   node tools/authoring/makeFrigateParts.mjs           write them
 *   node tools/authoring/makeFrigateParts.mjs --check   each stored file's pieces and drawing against the old code
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { oldModule } from '../../scripts/creatureFigures/lib.mjs';
import { writeObject } from '../../scripts/devObjects.mjs';
import { readGlbMesh } from '../../src/render/fileModels.js';
import { frigateLayout } from '../../src/vehicles/ship/frigateLayout.js';
import { FRIGATE_HULL, FRIGATE_KIT, FRIGATE_PARTS } from '../../src/render/placeParts.js';
import { frigateHullId, hullDrawn } from '../../src/render/frigateHull.js';
import { placements, piecesMesh, castlePartGlb } from './makeCastleParts.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');
/** The revision whose render/frigateHull.js made the files (integrate-dec24 when they were made). */
export const REV = '7dcb61483';
const MODEL = 'frigate';
const MODULE = 'src/render/frigateHull.js';

/** The seeds to make: [{ seed, id, from }], one per seed the scenes place (the first placement's) and the default's. */
export function hullSets() {
  const out = [];
  const seen = new Set();
  for (const q of placements(MODEL)) {
    const seed = hullDrawn(q.params).seed;
    if (seen.has(seed)) continue;
    seen.add(seed);
    out.push({ seed, id: frigateHullId(q.params), from: q.from });
  }
  return out;
}

/**
 * Her fittings' files as the old code took them (render/frigate.js frigateParts: the lion, the launch's regions), each a
 * mark of where it is laid: a geometry whose clone's translate(x, y, z) gives { from, at } (the part's own shape is
 * its file's, read when drawn).
 */
const mark = (from) => ({ clone: () => ({ translate: (x, y, z) => ({ from, at: [x, y, z] }) }) });
export const MARK_P = { lion: mark('lion'), launch: [{ name: 'launch', key: 'shipBlack', detail: false, tint: [1, 1, 1], geo: mark('launch') }] };

/** The old hull's parts for a seed (render/frigateHull.js at rev; P: her fittings' shapes, MARK_P their marks, null none). */
export async function oldHull(seed, P = MARK_P, rev = REV) {
  const { buildFrigateHull } = await oldModule(rev, MODULE);
  return buildFrigateHull(frigateLayout(), seed, P);
}

const r6 = (v) => Math.round(v * 1e6) / 1e6;
const round = (a) => a.map(r6);
/** A part's geometries as drawn triangles (an indexed one expanded: its index the drawing never read). */
export const drawnGeos = (p) => p.geos.map((g) => (g.index ? g.toNonIndexed() : g));
const tris = (g) => g.attributes.position.count / 3;
const sameArr = (a, b) => a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
const sameGeos = (A, B) => A.length === B.length && A.every((g, i) => sameArr(g.attributes.position.array, B[i].attributes.position.array) && sameArr(g.attributes.normal.array, B[i].attributes.normal.array));

/** The sim's material of a drawn key (what a piece is, in the 📦 Objects module; her voxels are the sim). */
const SIM = { shipCopper: 'copper', shipBlack: 'oak', shipOchre: 'oak', shipOchreDark: 'oak', shipRed: 'oak', shipBlue: 'oak', shipPaint: 'oak', shipDeck: 'pine', shipWood: 'pine', shipOak: 'oak', shipMast: 'pine', shipIron: 'steel', shipGilt: 'brass', shipGlass: 'glass', shipCabinGlass: 'glass', shipBrick: 'brick', shipPitch: 'charcoal', shipRope: 'fabric', shipCloth: 'fabric' };

/**
 * The files' pieces and drawings from the old hulls of every seed (Bs: [{ seed, B }], the first the default's): the
 * shared { pieces, drawing } and each seed's { pieces, drawing: { tints } }.
 */
export function hullPieces(Bs) {
  const B0 = Bs[0].B;
  const n = B0.list.length;
  for (const { seed, B } of Bs) {
    if (B.list.length !== n) throw new Error(`seed ${seed}: ${B.list.length} parts, the default's ${n}`);
    if (B.marks.length) throw new Error(`seed ${seed}: decal marks (not made here)`);
  }
  const groups = new Map(); // 'parts:<k>' → geometries
  const own = Bs.map(() => new Map()); // a seed's 'seed:<k>' → geometries
  const add = (M, k, geos) => (M.get(k) ?? M.set(k, []).get(k)).push(...geos);
  const parts = [];
  const tints = Bs.map(() => []);
  for (let i = 0; i < n; i++) {
    const ps = Bs.map(({ B }) => B.list[i]);
    const p = ps[0];
    const at = `part ${i} (${p.name})`;
    for (const q of ps) {
      if (q.name !== p.name || q.mat !== p.mat || q.detail !== p.detail || (q.inst ?? null) !== (p.inst ?? null)) throw new Error(`${at}: not the same part in every seed`);
      if (q.bind || q.follow != null || q.lit) throw new Error(`${at}: a voxel box, leader or glow (not made here)`);
    }
    // a fitting's file, laid where the drawing has it
    const m = p.geos[0]?.from;
    if (m) {
      for (const q of ps) if (q.geos.length !== 1 || q.geos[0].from !== m || !sameArr(q.geos[0].at, p.geos[0].at)) throw new Error(`${at}: its file laid alike in every seed`);
      parts.push(m === 'lion' ? { from: m, name: p.name, key: p.mat, at: p.geos[0].at } : { from: m, at: p.geos[0].at });
      tints.forEach((t) => t.push(null));
      continue;
    }
    const e = { name: p.name, key: p.mat };
    if (p.detail) e.detail = true;
    ps.forEach((q, s) => tints[s].push(round(q.tint)));
    if (p.inst) {
      for (const q of ps) if (!sameArr(q.matrix.elements, p.matrix.elements)) throw new Error(`${at}: its matrix not the same in every seed`);
      e.inst = p.inst;
      e.m = round(p.matrix.elements);
      parts.push(e);
      continue;
    }
    const G = ps.map(drawnGeos);
    e.tris = G[0].reduce((s, g) => s + tris(g), 0);
    const k = `${p.mat}${p.detail ? '.detail' : ''}`;
    if (G.every((g) => sameGeos(g, G[0]))) add(groups, `parts:${k}`, G[0]);
    else {
      for (const g of G) if (g.reduce((s, x) => s + tris(x), 0) !== e.tris) throw new Error(`${at}: its triangles not as many in every seed`);
      e.seed = true;
      G.forEach((g, s) => add(own[s], `seed:${k}`, g));
    }
    parts.push(e);
  }
  // the kit: the shapes repeated, the same in every seed
  const kit = [];
  for (const [key, S] of B0.shapes) {
    for (const { seed, B } of Bs) if (!sameGeos([B.shapes.get(key).geo], [S.geo])) throw new Error(`seed ${seed}: its ${key} not the default's`);
    kit.push({ name: key, geos: [S.geo], material: SIM[S.mat] ?? 'oak' });
  }
  const pieceList = (M) => [...M].map(([name, geos]) => ({ name, geos, material: SIM[name.split(':')[1].split('.')[0]] ?? 'oak' }));
  return {
    shared: { pieces: pieceList(groups), drawing: { parts } },
    kit: { pieces: kit, drawing: null },
    seeds: Bs.map(({ seed }, s) => ({ seed, pieces: pieceList(own[s]), drawing: { tints: tints[s] } })),
  };
}

/** Every file's pieces, mesh and drawing, made from the old code: { shared, seeds: [{ seed, id, from, … }] }. */
export async function makeHull(rev = REV) {
  const sets = hullSets();
  const Bs = [];
  for (const S of sets) Bs.push({ seed: S.seed, B: await oldHull(S.seed, MARK_P, rev) });
  const made = hullPieces(Bs);
  return {
    shared: { ...made.shared, mesh: piecesMesh(made.shared.pieces, false) },
    kit: { ...made.kit, mesh: piecesMesh(made.kit.pieces, false) },
    seeds: made.seeds.map((x, s) => ({ ...x, ...sets[s], mesh: piecesMesh(x.pieces, false) })),
  };
}

/** Whether a stored glb is what this mesh writes now (points, normals, regions and their triangles, to the bit). */
function sameGlb(mesh, name, file) {
  const A = readGlbMesh(castlePartGlb(mesh, name)), B = readGlbMesh(new Uint8Array(readFileSync(file)));
  return sameArr(A.pos, B.pos) && sameArr(A.nrm, B.nrm) && A.regions.length === B.regions.length && A.regions.every((r, i) => r.name === B.regions[i].name && sameArr(r.index, B.regions[i].index));
}

/** The stored files against the old code's: each piece's points and normals, the drawing, the tints. → the differences. */
export async function checkFrigateParts(rev = REV) {
  const bad = [];
  const made = await makeHull(rev);
  for (const [id, x, name] of [[FRIGATE_HULL, made.shared, 'frigateHull'], [FRIGATE_KIT, made.kit, 'frigateKit'], ...made.seeds.map((S) => [S.id, S, `frigateHull-${S.seed}`])]) {
    const dir = `${ROOT}/public/library/objects/${id}`;
    if (!existsSync(`${dir}/object.glb`)) {
      bad.push(`${id}: no file: node tools/authoring/makeFrigateParts.mjs`);
      continue;
    }
    if (!sameGlb(x.mesh, name, `${dir}/object.glb`)) bad.push(`${id}: its pieces differ from the code at ${rev}`);
    const E = JSON.parse(readFileSync(`${dir}/entry.json`, 'utf8'));
    if (JSON.stringify(E.generator?.drawing) !== JSON.stringify(x.drawing)) bad.push(`${id}: its drawing differs from the code at ${rev}`);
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
    const want = P.geos.reduce((s, g) => s + tris(g), 0), have = back.regions.find((r) => r.name === P.name).index.length / 3;
    if (want !== have) throw new Error(`${id} ${P.name}: ${have} triangles written, ${want} drawn`);
  }
}

async function write(rev = REV) {
  const IP = `${ROOT}/public/library/objects/index.json`;
  const made = await makeHull(rev);
  const ids = new Set([FRIGATE_HULL, FRIGATE_KIT, ...made.seeds.map((S) => S.id)]);
  const before = JSON.parse(readFileSync(IP, 'utf8')).items.filter((x) => !ids.has(x.id));
  const glb = castlePartGlb(made.shared.mesh, 'frigateHull');
  heldTriangles(FRIGATE_HULL, made.shared.pieces, glb);
  const E = entryOf(FRIGATE_HULL, made.shared.mesh, glb, {
    name: 'Frigate hull (drawn)',
    tags: ['frigate', 'ship', 'hull', 'deck', 'planking'],
    notes: `The frigate's hull as her drawing has it over her voxels, what every seed draws alike: the lower hull's smooth skin, the strakes of planking, copper, wales and paint, the ports lined, the rail capped; the transom, galleries, balusters and taffrail; the knee of the head, head rails, catheads and hawse holes; the decks' planks, beams, knees, pillars, stanchions, waterways, coamings, gratings, ladders, bulkheads and gangways; pin and fife rails, belaying pins and coils, channels and chainplates, bitts, galley, pumps, belfry, binnacle and skylight; the gun deck's racks, shot, boxes and mess tables; the booms and chocks; the keel and the stem. A piece a material, its parts' triangles in the drawing's order (the shapes it repeats are ${FRIGATE_KIT}'s); the parts list (names, materials, detail, each instance's matrix, where the lion and the launch are laid: their own files) its generator.drawing; a seed's tints and carvings in ${FRIGATE_PARTS}/hull-<key>. In her layout's frame (src/vehicles/ship/frigateLayout.js: x forward, y up from the waterline, z to port). Made by tools/authoring/makeFrigateParts.mjs from the code that made it (${MODULE} at ${rev}), its normals as drawn; drawn by render/frigate.js through render/villageDrawing.js.`,
    generator: { model: MODEL, by: 'tools/authoring/makeFrigateParts.mjs', rev, for: 'every seed', drawing: made.shared.drawing },
  });
  await writeObject(ROOT, { entry: E, files: [{ name: 'object.glb', data: Buffer.from(glb).toString('base64') }], compact: true });
  console.log(`${FRIGATE_HULL}: ${made.shared.pieces.length} pieces, ${made.shared.drawing.parts.length} parts, ${made.shared.mesh.idx.length / 3} triangles, ${made.shared.mesh.pos.length / 3} points, ${(glb.length / 1024).toFixed(0)} kB`);
  const kglb = castlePartGlb(made.kit.mesh, 'frigateKit');
  heldTriangles(FRIGATE_KIT, made.kit.pieces, kglb);
  const K = entryOf(FRIGATE_KIT, made.kit.mesh, kglb, {
    name: 'Frigate hull kit (drawn)',
    tags: ['frigate', 'ship', 'deck plank', 'knee', 'belaying pin', 'baluster'],
    notes: `The shapes the frigate's hull drawing repeats, each about its own origin as the code made it once: a deck plank, a stanchion, a deck beam, a hanging knee, a pillar, a belaying pin, a coil of rope, a baluster, the partners' ring, an 18-pound shot (a piece a shape, its name the drawing's). Laid by ${FRIGATE_HULL}'s drawing (each instance's matrix; its tint the seed's). Made by tools/authoring/makeFrigateParts.mjs from the code that made them (${MODULE} at ${rev}), its normals as drawn.`,
    generator: { model: MODEL, by: 'tools/authoring/makeFrigateParts.mjs', rev, for: 'every seed', drawing: null },
  });
  await writeObject(ROOT, { entry: K, files: [{ name: 'object.glb', data: Buffer.from(kglb).toString('base64') }], compact: true });
  console.log(`${FRIGATE_KIT}: ${made.kit.pieces.length} shapes, ${made.kit.mesh.idx.length / 3} triangles, ${(kglb.length / 1024).toFixed(0)} kB`);
  for (const S of made.seeds) {
    const g = castlePartGlb(S.mesh, `frigateHull-${S.seed}`);
    heldTriangles(S.id, S.pieces, g);
    const e = entryOf(S.id, S.mesh, g, {
      name: `Frigate hull, seed ${S.seed} (drawn)`,
      tags: ['frigate', 'ship', 'hull', 'carving'],
      notes: `The frigate's hull's look for seed ${S.seed} (for ${S.from}): its carvings, whose lumps the seed shapes (the taffrail's arms, crown and scrolls, the quarter galleries' finials and roofs, the catheads' faces: 'seed:<material>', their triangles in the drawing's order), and each part's tint (generator.drawing.tints, in the order of ${FRIGATE_HULL}'s parts). Made by tools/authoring/makeFrigateParts.mjs from the code that made it (${MODULE} at ${rev}).`,
      generator: { model: MODEL, by: 'tools/authoring/makeFrigateParts.mjs', rev, for: hullDrawn({ seed: S.seed }), from: S.from, drawing: S.drawing },
    });
    await writeObject(ROOT, { entry: e, files: [{ name: 'object.glb', data: Buffer.from(g).toString('base64') }], compact: true });
    console.log(`${S.id} (seed ${S.seed}, ${S.from}): ${S.pieces.length} pieces, ${S.mesh.idx.length / 3} triangles, ${(g.length / 1024).toFixed(0)} kB`);
  }
  // (the index as it was, the hull's files after the ship's other parts)
  const I = JSON.parse(readFileSync(IP, 'utf8'));
  const mine = I.items.filter((x) => ids.has(x.id)).sort((a, b) => a.id.localeCompare(b.id));
  let at = -1;
  before.forEach((x, i) => /^ships\/parts\//.test(x.id) && (at = i));
  before.splice(at < 0 ? before.length : at + 1, 0, ...mine);
  writeFileSync(IP, JSON.stringify({ ...I, items: before }, null, 1) + '\n');
}

if (process.argv[1]?.endsWith('makeFrigateParts.mjs')) {
  if (process.argv.includes('--check')) {
    const bad = await checkFrigateParts();
    console.log(bad.length ? bad.join('\n') : `the frigate's hull files (${FRIGATE_PARTS}) are the code's`);
    process.exitCode = bad.length ? 1 : 0;
  } else await write();
}
