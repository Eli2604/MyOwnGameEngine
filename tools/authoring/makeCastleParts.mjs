/**
 * The castle's court and great hall drawn as library parts (FEAT-491 stage 2, WP-PLACEPARTS2): what render/castleCourt.js
 * and render/greatHall.js built in code over their voxels, made once from the code that made it (the two at REV, read
 * from git: scripts/creatureFigures/lib.mjs oldModule) and written as objects of the 📦 library, a file a parameter set
 * (render/placeParts.js placePartsId: buildings/parts/castle/<court|hall>-<key>), for every set the scenes place
 * (public/examples/scenes: their worlds and zones) and the models' defaults:
 *
 *   court-<key>  the court's masonry and carving (the pond's coping, lining and floor, the flags, the fountain wall with its
 *                pilasters, cornice, coping, shell niche, rosettes and lion heads, the ditch's revetments and kerbs, the
 *                windlass's frames): a piece a material ('masonry:<key>', '.detail' its fine detail), its parts' triangles
 *                in order, each part's name, tint and voxel box in the entry's generator.drawing.parts; the lily pads and
 *                flowers; the drawbridge's planks, timbers and iron, a chain's link, the chain holes, the windlass's wheel
 *                and its coils
 *   hall-<key>   the hall's wall faces, string courses, window reveals, glass and leading, floor, door, roof timbers and
 *                boards, banners and their rods, the fireplace, the furniture, tapestries and the canopy, chandeliers and
 *                candlesticks, the feast on the tables: a piece a mesh ('<k>:<material>', in the old drawing's order),
 *                each mesh's place, shadows, material and voxel box in generator.drawing.meshes; and the things that move
 *                with the feast (a torch's handle, the poi's heads and a chain, the carried dish, jug, lute and drum)
 *
 * Each piece's triangles in the drawing's order, its points, normals and uv as the code drew them (objects/glb.js crease
 * 'kept'), then quantised by the model pipeline with the triangles kept in their order (castlePartGlb; the pipeline's keep).
 * The seeds the old code took from the placement's owner (the court's tints, block lengths and lilies) are the scene's
 * owner then (the first scene that places the set; the defaults' 0): the file keeps that look for every owner since.
 *
 *   node tools/authoring/makeCastleParts.mjs           write them
 *   node tools/authoring/makeCastleParts.mjs --check   each stored file's pieces against the old code (the file it would write now)
 */
import * as THREE from 'three';
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { oldModule } from '../../scripts/creatureFigures/lib.mjs';
import { writeObject } from '../../scripts/devObjects.mjs';
import { writeGlb } from '../../src/objects/glb.js';
import { readGlbMesh } from '../../src/render/fileModels.js';
import { optimizeGlb } from '../../src/objects/meshOpt.js';
import { buildScene } from '../../src/models/voxelizer.js';
import { flattenObjects } from '../../src/models/composite.js';
import { placePartsId, drawnKey, CASTLE_PARTS } from '../../src/render/placeParts.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');
const PIPELINE = JSON.parse(readFileSync(`${ROOT}/src/files/rules/modelPipeline.json`, 'utf8'));
/** The revision whose render/castleCourt.js and render/greatHall.js made the files (integrate-dec24 when they were made). */
export const REV = '437b780db';
/** The model each place is drawn for, and its old drawing. */
export const PLACES = {
  court: { model: 'castleCourt', module: 'src/render/castleCourt.js', cls: 'CastleCourtDrawing' },
  hall: { model: 'greatHall', module: 'src/render/greatHall.js', cls: 'GreatHallDrawing' },
};

/** A set of pieces as a file: written with the drawing's normals and put through the model pipeline, triangles in order. */
export function castlePartGlb(mesh, name) {
  const raw = writeGlb(mesh, { name, crease: 'kept' });
  const r = optimizeGlb(raw, PIPELINE, { keepOrder: true });
  return r.bytes ?? raw;
}

// ---------------------------------------------------------------- the parameter sets

/** Every scene file under public/examples/scenes. */
function sceneFiles(dir = `${ROOT}/public/examples/scenes`) {
  const out = [];
  for (const n of readdirSync(dir).sort()) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...sceneFiles(p));
    else if (n.endsWith('.scene.json')) out.push(p);
  }
  return out;
}

/** Each world's objects in a scene (its own, its zones', a place's), numbered as the voxelizer numbers them. */
function worldsOf(v, out = []) {
  if (Array.isArray(v)) v.forEach((x) => worldsOf(x, out));
  else if (v && typeof v === 'object') {
    if (Array.isArray(v.objects)) out.push(v.objects);
    for (const [k, x] of Object.entries(v)) if (k !== 'children') worldsOf(x, out);
  }
  return out;
}

/** The placements of a model in the scenes: [{ params, owner, from }] (the scenes' order, then the model's defaults). */
export function placements(model) {
  const out = [];
  for (const f of sceneFiles()) {
    const S = JSON.parse(readFileSync(f, 'utf8'));
    for (const objs of worldsOf(S)) flattenObjects(objs).forEach((e, i) => e.node.type === model && out.push({ params: e.node.params ?? {}, owner: i, from: f.slice(ROOT.length + 1).replace(/\\/g, '/') }));
  }
  out.push({ params: {}, owner: 0, from: `the model's defaults (public/library/models/${model}.json)` });
  return out;
}

/** The prop a placement draws (its model's drawn parameters: pr.params), its owner the scene's. */
export function placedProp(model, params, owner) {
  const r = buildScene({ world: { size: [6, 6, 6], h: 0.3 }, objects: [{ type: model, params, x: 3, z: 3, y: 0 }] });
  const pr = r.world.props.find((p) => p.type === model);
  return { ...pr, p: [0, 0, 0], heading: 0, owner };
}

/** The sets to make: [{ place, id, pr, from }], one per drawn parameter set (the first placement's owner). */
export function partSets() {
  const out = [];
  for (const [place, P] of Object.entries(PLACES)) {
    const seen = new Set();
    for (const q of placements(P.model)) {
      const pr = placedProp(P.model, q.params, q.owner);
      const id = placePartsId(place, pr.params);
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({ place, id, pr, from: q.from });
    }
  }
  return out;
}

/** The old drawing of a placement (no world: its geometry only). */
export async function oldDrawing(place, pr, rev = REV) {
  const P = PLACES[place];
  const M = await oldModule(rev, P.module);
  return new M[P.cls](pr, null);
}

// ---------------------------------------------------------------- the pieces

/** A geometry's corners as drawn (its index expanded): position, normal, uv (or null). */
function corners(g) {
  const A = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
  const n = g.index ? g.index.count : A.count;
  const at = (k) => (g.index ? g.index.getX(k) : k);
  return { n, A, N, U, at };
}

/** Pieces as one mesh of objects/glb.js' form: a region a piece, points shared where all of a corner is alike (to the bit). */
export function piecesMesh(pieces, withUv) {
  const pos = [], nrm = [], uv = [], idx = [], reg = [], regions = [];
  const at = new Map();
  const f = new Float32Array(8), bits = new Uint32Array(f.buffer);
  pieces.forEach((P, r) => {
    regions.push({ name: P.name, color: P.color ?? '#ffffff', material: P.material ?? 'stone' });
    for (const g of P.geos) {
      const { n, A, N, U, at: ix } = corners(g);
      for (let k = 0; k < n; k++) {
        const i = ix(k);
        f[0] = A.getX(i), f[1] = A.getY(i), f[2] = A.getZ(i);
        f[3] = N ? N.getX(i) : 0, f[4] = N ? N.getY(i) : 1, f[5] = N ? N.getZ(i) : 0;
        f[6] = withUv && U ? U.getX(i) : 0, f[7] = withUv && U ? U.getY(i) : 0; // (writeGlb turns v down the image, glTF's way)
        const key = `${r}|${bits.join(',')}`;
        let j = at.get(key);
        if (j === undefined) {
          j = pos.length / 3;
          at.set(key, j);
          pos.push(f[0], f[1], f[2]);
          nrm.push(f[3], f[4], f[5]);
          uv.push(f[6], f[7]);
        }
        idx.push(j);
      }
      for (let t = 0; t < n / 3; t++) reg.push(r);
    }
  });
  if (regions.length > 255) throw new Error(`${regions.length} pieces: a file holds 255`);
  return { pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), uv: withUv ? Float32Array.from(uv) : null, idx: Uint32Array.from(idx), reg: Uint8Array.from(reg), regions, col: null, texture: null };
}

const tris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
const r6 = (v) => Math.round(v * 1e6) / 1e6;
const round = (a) => a.map(r6);

/** The court's sim material of a drawn key (what a piece is, in the 📦 Objects module; its voxels are the sim). */
const COURT_SIM = { ashlar: 'ashlar', stone: 'stone', coal: 'stone', steel: 'copper', oak: 'oak' };

/** The court's pieces and drawing from its old drawing: { pieces, drawing }. */
export function courtPieces(d) {
  const pieces = [];
  const parts = [];
  // the masonry: a piece a material (and detail), its parts' triangles in the order the drawing merges them
  const groups = new Map();
  for (const p of d.masonry.parts.list) {
    if (p.inst || p.follow || p.lit) throw new Error(`court part ${p.name}: an instance, follower or light (not made here)`);
    const k = `${p.mat}${p.detail ? '.detail' : ''}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(p);
  }
  for (const [k, ps] of groups) {
    pieces.push({ name: `masonry:${k}`, geos: ps.flatMap((p) => p.geos), material: COURT_SIM[k.split('.')[0]] ?? 'stone' });
  }
  // (the parts in the drawing's own order: each a run of its piece's triangles, taken in turn by the renderer)
  for (const p of d.masonry.parts.list) parts.push({ name: p.name, key: p.mat, ...(p.detail ? { detail: true } : {}), tris: p.geos.reduce((s, g) => s + tris(g), 0), tint: round(p.tint), ...(p.bind ? { bind: p.bind.map(round) } : {}) });
  // the lilies: their pads and flowers
  const kids = d.group.children;
  const pads = kids.find((m) => m.isMesh && m.material?.name === 'pbr:moss');
  const flowers = kids.find((m) => m.isMesh && m.material?.name === 'mat:foliage');
  if (pads) pieces.push({ name: 'lilies:pads', geos: [pads.geometry], material: 'leaves' });
  if (flowers) pieces.push({ name: 'lilies:flowers', geos: [flowers.geometry], material: 'leaves' });
  // the drawbridge, its chains' link, the holes they go in by, the windlass's wheel and coils
  if (d.pivot) {
    const [wood, beams, iron] = d.pivot.children[0].children;
    pieces.push({ name: 'bridge:wood', geos: [wood.geometry], material: 'oak' }, { name: 'bridge:beams', geos: [beams.geometry], material: 'oak' }, { name: 'bridge:iron', geos: [iron.geometry], material: 'steel' });
    pieces.push({ name: 'chain:link', geos: [d.chains[0].geometry], material: 'steel' });
    const i = kids.indexOf(d.chains[1]);
    pieces.push({ name: 'holes:iron', geos: [kids[i + 1].geometry], material: 'steel' }, { name: 'hole:dark', geos: [kids[i + 2].geometry], material: 'stone' });
    const [spokes, coils] = d.wheel.children;
    pieces.push({ name: 'wheel:beams', geos: [spokes.geometry], material: 'oak' }, { name: 'wheel:iron', geos: [coils.geometry], material: 'steel' });
  }
  return { pieces, drawing: { parts }, uv: false };
}

/** The hall's material of a mesh: the drawing's own (its M) or what the old code made for it. */
function hallMaterial(d, m) {
  const own = Object.entries(d.M).find(([, x]) => x === m.material)?.[0];
  if (own) return { mat: own };
  const bi = d.banners.indexOf(m);
  if (bi >= 0) return { mat: 'banner', banner: bi };
  const b = d.bound.find((q) => q.m === m);
  if (b?.cloth) return { mat: 'tapestry' };
  if (b) {
    const n = m.material.name;
    if (n === 'pbr:timberBeam') return { mat: 'oakOwn' };
    if (m.material.color?.getHex() === d.M.linen.color.getHex()) return { mat: 'linenOwn' };
    if (m.material.color?.getHex() === d.M.red.color.getHex()) return { mat: 'redOwn' };
  }
  const hex = m.material.color?.getHex();
  if (m.material.name === 'mat:organic' && hex === 0x7a4422) return { mat: 'food' };
  if (m.material.name === 'mat:organic' && hex === 0xb98a4e) return { mat: 'bread' };
  if (m.material.name === 'mat:pewter') return { mat: 'pewter' };
  throw new Error(`hall: a mesh of ${m.material.name} not known`);
}
const HALL_SIM = { ashlar: 'ashlar', carved: 'ashlar', paving: 'ashlar', beam: 'oak', boards: 'wood', oak: 'oak', oakOwn: 'oak', iron: 'steel', gold: 'brass', linen: 'cotton', linenOwn: 'cotton', red: 'fabric', redOwn: 'fabric', soot: 'stone', glass: 'glass', banner: 'fabric', tapestry: 'fabric', food: 'organic', bread: 'organic', pewter: 'steel' };

/** The hall's pieces and drawing from its old drawing (its things made once each, as a servant first carries them). */
export function hallPieces(d) {
  const pieces = [];
  const meshes = [];
  const p = d.p;
  // (the tapestries' pictures: the back wall's in order, kinds 0, 1, …; the cloth of estate's kind 1; seeds 1, 2, …)
  const backs = (p.tapestries ?? []).filter((t) => t.side === 'back').length;
  let ti = 0;
  for (const m of d.group.children) {
    if (!m.isMesh) break; // (the jester's fire and the feast's things after: below)
    if (d.poi.some((q) => q.head === m || q.chain === m)) break;
    const k = pieces.length;
    const M = hallMaterial(d, m);
    const name = `${String(k).padStart(2, '0')}:${M.mat}`;
    pieces.push({ name, geos: [m.geometry], material: HALL_SIM[M.mat] ?? 'stone' });
    const b = d.bound.find((q) => q.m === m);
    const e = { piece: name, mat: M.mat, cast: m.castShadow, receive: m.receiveShadow, uv: !!m.geometry.attributes.uv };
    if (m.position.lengthSq()) e.at = round(m.position.toArray());
    if (m.rotation.x || m.rotation.y || m.rotation.z) e.rot = round([m.rotation.x, m.rotation.y, m.rotation.z]);
    if (m.material.side !== THREE.FrontSide && (M.mat === 'boards')) e.side = m.material.side;
    if (M.banner != null) e.banner = M.banner;
    if (M.mat === 'tapestry') {
      const G = m.geometry.parameters;
      e.tapestry = { kind: ti < backs ? ti : 1, seed: ti + 1, w: r6(G.width), h: r6(G.height) };
      ti++;
    }
    if (b) e.bind = b.box.map(round);
    meshes.push(e);
  }
  // what moves with the feast: a torch's handle, a poi's head and chain, the things carried and played
  pieces.push({ name: 'torch:handle', geos: [d.torches[0].g.children[0].geometry], material: 'wood' });
  d.poi.forEach((q, i) => pieces.push({ name: `poi:head${i}`, geos: [q.head.geometry], material: 'fabric' }));
  pieces.push({ name: 'poi:chain', geos: [d.poi[0].chain.geometry], material: 'steel' });
  for (const t of ['dish', 'jug', 'lute', 'drum']) pieces.push({ name: `thing:${t}`, geos: [d.things[t]().geometry], material: { dish: 'steel', jug: 'clay', lute: 'wood', drum: 'leather' }[t] });
  return { pieces, drawing: { meshes }, uv: true };
}

/** A set's pieces and drawing, made from the old drawing. */
export async function makeSet(S, rev = REV) {
  const d = await oldDrawing(S.place, S.pr, rev);
  const made = S.place === 'court' ? courtPieces(d) : hallPieces(d);
  return { ...made, mesh: piecesMesh(made.pieces, made.uv) };
}

/** The stored files' pieces against the old code's: each piece's points, normals and uv, and its drawing. → the differences. */
export async function checkCastleParts(rev = REV) {
  const bad = [];
  for (const S of partSets()) {
    const dir = `${ROOT}/public/library/objects/${S.id}`;
    if (!existsSync(`${dir}/object.glb`)) {
      bad.push(`${S.id}: no file (for ${S.from}): node tools/authoring/makeCastleParts.mjs`);
      continue;
    }
    const made = await makeSet(S, rev);
    const A = readGlbMesh(castlePartGlb(made.mesh, S.place)), B = readGlbMesh(new Uint8Array(readFileSync(`${dir}/object.glb`)));
    const same = (a, b) => (a == null && b == null) || (a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i])));
    if (!same(A.pos, B.pos) || !same(A.nrm, B.nrm) || !same(A.uv, B.uv) || A.regions.length !== B.regions.length || A.regions.some((r, i) => r.name !== B.regions[i].name || !same(r.index, B.regions[i].index))) bad.push(`${S.id}: its pieces differ from the code at ${rev}`);
    const E = JSON.parse(readFileSync(`${dir}/entry.json`, 'utf8'));
    if (JSON.stringify(E.generator?.drawing) !== JSON.stringify(made.drawing)) bad.push(`${S.id}: its drawing differs from the code at ${rev}`);
  }
  return bad;
}

const ABOUT = {
  court: ['Castle court (drawn)', 'The castle court\'s masonry and carving over its voxels (the pond\'s coping, lining and floor, the flagstones, the fountain wall: plinth, coursed ashlar, pilasters, cornice and coping, the shell niche, rosettes and lion heads with their bronze spouts; the ditch\'s revetments and kerbs; the windlass\'s frames), the lilies on the pond, the drawbridge\'s planks, timbers and iron, a chain\'s link, the chain holes and the windlass\'s wheel.', ['castle', 'court', 'fountain', 'drawbridge', 'stone']],
  hall: ['Great hall (drawn)', 'The great hall\'s inside over its voxels: ashlar wall faces, string courses, the lancets\' reveals, glass and leading, the flagged floor, the door, the hammer-beam roof, banners, the fireplace, the tables, benches, dais, high table and throne, tapestries and the canopy, chandeliers and candlesticks, the feast; a torch\'s handle, a poi, the carried dish, jug, lute and drum.', ['castle', 'hall', 'feast', 'roof', 'furniture']],
};

async function write(rev = REV) {
  const IP = `${ROOT}/public/library/objects/index.json`;
  const sets = partSets();
  const ids = new Set(sets.map((S) => S.id));
  const before = JSON.parse(readFileSync(IP, 'utf8')).items.filter((x) => !ids.has(x.id));
  for (const S of sets) {
    const made = await makeSet(S, rev);
    const glb = castlePartGlb(made.mesh, S.place);
    const back = readGlbMesh(glb);
    // (the triangles kept, each piece as many as drawn: a court part is a run of its piece's triangles)
    made.pieces.forEach((P, i) => {
      const want = P.geos.reduce((s, g) => s + tris(g), 0), have = back.regions.find((r) => r.name === P.name).index.length / 3;
      if (want !== have) throw new Error(`${S.id} ${P.name}: ${have} triangles written, ${want} drawn`);
    });
    const [name, notes, tags] = ABOUT[S.place];
    const P = PLACES[S.place];
    const entry = {
      id: S.id,
      name,
      tags,
      source: 'designed',
      category: 'Buildings',
      kind: 'part',
      kg: 0,
      created: Date.UTC(2026, 11, 31),
      notes: `${notes} In the castle's own frame (its origin the courtyard's middle on the ground, the gate to -x: library/models/${P.model}.json). For the parameters of ${S.from}. Made by tools/authoring/makeCastleParts.mjs from the code that made it (${P.module} at ${rev}), its normals and uv as drawn; drawn by ${P.module} through render/placeParts.js.`,
      files: [{ name: 'object.glb', type: 'model/gltf-binary', size: glb.length }],
      main: 'object.glb',
      transform: { scale: 1, height: null, up: 'y', rot: [0, 0, 0], pivot: 'origin' },
      collision: { mode: 'none' },
      parts: made.mesh.regions.map((r) => ({ name: r.name, color: r.color, material: r.material })),
      pieces: made.mesh.regions.map((r, i) => ({ id: `piece-${r.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`, name: r.name, regions: [i], material: r.material, tags: [] })),
      physics: { environment: 'land', gravity: 0, buoyancy: 0, wind: 0 },
      generator: { model: P.model, by: 'tools/authoring/makeCastleParts.mjs', rev, for: JSON.parse(drawnKey(S.place, S.pr.params)), owner: S.pr.owner, from: S.from, drawing: made.drawing },
      rev: 1,
    };
    await writeObject(ROOT, { entry, files: [{ name: 'object.glb', data: Buffer.from(glb).toString('base64') }] });
    console.log(`${S.id} (${S.from}): ${made.pieces.length} pieces, ${made.mesh.idx.length / 3} triangles, ${made.mesh.pos.length / 3} points, ${(glb.length / 1024).toFixed(0)} kB`);
  }
  // (the index as it was, the castle's parts put after the church's)
  const I = JSON.parse(readFileSync(IP, 'utf8'));
  const mine = I.items.filter((x) => ids.has(x.id)).sort((a, b) => a.id.localeCompare(b.id));
  let at = -1;
  before.forEach((x, i) => x.id.startsWith('buildings/parts/church/') && (at = i));
  before.splice(at < 0 ? before.length : at + 1, 0, ...mine);
  writeFileSync(IP, JSON.stringify({ ...I, items: before }, null, 1) + '\n');
}

if (process.argv[1]?.endsWith('makeCastleParts.mjs')) {
  if (process.argv.includes('--check')) {
    const bad = await checkCastleParts();
    console.log(bad.length ? bad.join('\n') : `the castle part files (${CASTLE_PARTS}) are the code's`);
    process.exitCode = bad.length ? 1 : 0;
  } else await write();
}
