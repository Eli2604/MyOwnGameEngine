/**
 * The church's drawn stonework, glass, furnishings and timber as library parts (FEAT-491 stage 1, WP-PLACEPARTS1): what
 * render/church.js built in code over the church's voxels (bar tracery and its infill, sills, the arch rings, rib vaults
 * and bosses, the west portal, pinnacles and cornices, the iron armatures, the window panes, the floor rosette's disc,
 * pews and the altar, beams, boards, ladders, the bell, the centering, the partition, the treadwheel crane) made once
 * from the code that made it (render/church.js at REV, fetched from git: scripts/creatureFigures/lib.mjs oldModule) for
 * the church's spec (buildings/church's point `drawing`), and written as four objects of the 📦 library:
 *
 *   buildings/parts/church/stonework    the part 'static' (tracery, vaults, ribs, portal, pinnacles, armatures) and the rosette disc
 *   buildings/parts/church/glass        a piece a glazed window: its lights' panes (their uv the painted glass's)
 *   buildings/parts/church/furnishings  the pews and the altar
 *   buildings/parts/church/timber       the frames, trusses, scaffolding, ladders, bell, centering, partition, crane
 *
 * A piece a drawn part and material: '<part>:<material>' (render/church.js's part, whose voxels it stands for, and its
 * own material key: stone, rib, vault, oak, … ; 'glass' a window's panes, 'rosette' the floor's disc). Each piece's
 * triangles in the drawing's order, its points, normals and uv as the code drew them (the file's normals kept, not
 * creased: objects/glb.js crease 'kept'; uv in glTF's way, v down, turned back by the renderer), then quantised by the model
 * pipeline with the triangles kept in their order (within 0.5 mm and 1.5°: churchPartGlb). render/church.js
 * draws them through render/fileShapes.js with its own materials; the sun through the glass, the painted glass and
 * stone, the candle flames, charring and parts burnt away stay its own (they follow the sim).
 *
 *   node tools/authoring/makeChurchParts.mjs           write the four
 *   node tools/authoring/makeChurchParts.mjs --check   each stored file's pieces against the old code (the file it would write now, to the bit)
 */
import * as THREE from 'three';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { oldModule } from '../../scripts/creatureFigures/lib.mjs';
import { writeObject } from '../../scripts/devObjects.mjs';
import { writeGlb } from '../../src/objects/glb.js';
import { readGlbMesh } from '../../src/render/fileModels.js';
import { optimizeGlb } from '../../src/objects/meshOpt.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');
const PIPELINE = JSON.parse(readFileSync(`${ROOT}/src/files/rules/modelPipeline.json`, 'utf8'));
/**
 * A piece set's file: written (objects/glb.js, the drawing's normals kept) and put through the model pipeline with its
 * triangles in their order (objects/meshOpt.js optimizeGlb keepOrder: points merged and quantised, within its tolerances;
 * no detail ladder: src/files/rules/modelPipeline.json keep). → its bytes.
 */
export function churchPartGlb(mesh, name) {
  const raw = writeGlb(mesh, { name, crease: 'kept' });
  const r = optimizeGlb(raw, PIPELINE, { keepOrder: true });
  return r.bytes ?? raw;
}
/** The revision whose render/church.js made the files (integrate-dec24 when they were made). */
export const REV = 'fd29f5a89';
export const CHURCH_PART_FILES = {
  stonework: 'buildings/parts/church/stonework',
  glass: 'buildings/parts/church/glass',
  furnishings: 'buildings/parts/church/furnishings',
  timber: 'buildings/parts/church/timber',
};
/** The sim material of each drawn material key (what the piece is, in the 📦 Objects module; the church's voxels are its sim). */
const SIM = { stone: 'ashlar', rib: 'ashlar', block: 'ashlar', vault: 'plaster', oak: 'oak', pole: 'pine', board: 'wood', pew: 'oak', iron: 'steel', bronze: 'copper', gold: 'brass', linen: 'cotton', wax: 'beeswax', rope: 'fabric', fir: 'needles', glass: 'glass', rosette: 'marble' };

/** The church's spec, as its file keeps it (buildings/church: its point `drawing`). */
export function churchSpec() {
  const E = JSON.parse(readFileSync(`${ROOT}/public/library/objects/buildings/church/entry.json`, 'utf8'));
  return E.layout.points.drawing.spec;
}

/** The old drawing, made by render/church.js at REV (no world: its geometry only). */
export async function oldChurchDrawing(rev = REV) {
  const { ChurchDrawing } = await oldModule(rev, 'src/render/church.js');
  return new ChurchDrawing(churchSpec(), null, { p: [0, 0, 0], heading: 0 }, new THREE.Vector3(0.6, 1.2, 0.4), { intensity: 2.4 });
}

/** Which of the four files a piece goes in. */
export const fileOfPiece = (part, mat) => (mat === 'glass' ? 'glass' : part === 'static' ? 'stonework' : /^(pew|altar)/.test(part) ? 'furnishings' : 'timber');

/**
 * A drawing's fixed geometry as pieces: [{ part, mat, name: 'part:mat', geometry, material }], in the drawing's order (its
 * parts, then each part's meshes). Its glass (the inner pane; the outer draws the same geometry), its rosette disc; not
 * the light through the glass, the shafts or the flames (the renderer's own).
 */
export function drawnPieces(d) {
  const out = [];
  for (const p of d.parts.values())
    for (const m of p.group.children) {
      if (!m.isMesh) continue;
      const mat = m.userData.mat ?? (m.userData.glass ? 'glass' : m.userData.floor ? 'rosette' : null);
      if (!mat) continue; // (the outer glass, the light, the shafts, the flames)
      out.push({ part: p.name, mat, name: `${p.name}:${mat}`, geometry: m.geometry, material: m.material });
    }
  return out;
}

/** The pieces as one mesh of objects/glb.js' form: a region a piece, points shared where all of a corner is alike (to the bit). */
export function piecesMesh(pieces) {
  const pos = [], nrm = [], uv = [], idx = [], reg = [], regions = [];
  const at = new Map();
  const f = new Float32Array(8), bits = new Uint32Array(f.buffer);
  pieces.forEach((P, r) => {
    const g = P.geometry, A = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    const c = P.material?.color?.isColor ? `#${P.material.color.getHexString()}` : '#ffffff';
    const src = P.material?.userData?.matSrc;
    regions.push({ name: P.name, color: c, material: SIM[P.mat] ?? 'stone', ...(src ? { look: { name: src.kind, kind: src.kind, color: c, draw: { color: c } } } : {}) });
    const n = g.index ? g.index.count : A.count;
    for (let k = 0; k < n; k++) {
      const i = g.index ? g.index.getX(k) : k;
      f[0] = A.getX(i), f[1] = A.getY(i), f[2] = A.getZ(i);
      f[3] = N ? N.getX(i) : 0, f[4] = N ? N.getY(i) : 1, f[5] = N ? N.getZ(i) : 0;
      f[6] = U ? U.getX(i) : 0, f[7] = U ? U.getY(i) : 0;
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
  });
  return { pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), uv: Float32Array.from(uv), idx: Uint32Array.from(idx), reg: Uint8Array.from(reg), regions, col: null, texture: null };
}

const ABOUT = {
  stonework: ['Church stonework (drawn)', 'The gothic church\'s stone detail over its voxels: bar tracery and the reveals\' infill, sills, the arch rings, imposts and shafts of its openings, the rib vaults with their webs and bosses, the apse\'s vault, the west portal (archivolts, tympanum, rosette, gable), pinnacles and cornices, the iron saddle bars and the unglazed windows\' armatures, the crossing\'s rosette disc.', ['church', 'gothic', 'tracery', 'vault', 'stone']],
  glass: ['Church glass (drawn)', 'The gothic church\'s stained glass panes, a piece a glazed window (its lights; uv over the whole window, the painted glass\'s).', ['church', 'gothic', 'glass', 'window']],
  furnishings: ['Church furnishings (drawn)', 'The gothic church\'s pews (bench ends with poppyheads, kneelers) and its altar (mensa, linen, the cross and two candlesticks).', ['church', 'pew', 'altar', 'furniture']],
  timber: ['Church timber (drawn)', 'The unfinished church\'s timber: the tower\'s and south arm\'s frames and trusses with their iron ties, the floors\' boards, pole scaffolding and ladders, the bell, the fir bough, the windows\' and the vault\'s centering, the boarded partition, the treadwheel crane with its load.', ['church', 'timber', 'scaffolding', 'crane']],
};

/** The four objects' meshes, made from the old drawing: { stonework: { pieces, mesh }, … }. */
export async function makeChurchParts(rev = REV) {
  const d = await oldChurchDrawing(rev);
  const by = {};
  for (const P of drawnPieces(d)) (by[fileOfPiece(P.part, P.mat)] ??= []).push(P);
  const out = {};
  for (const k of Object.keys(CHURCH_PART_FILES)) out[k] = { pieces: by[k], mesh: piecesMesh(by[k]) };
  return out;
}

/** The stored file's pieces against the old code's: each piece's triangles' corners, normals and uv (as written, to the bit). → the differences. */
export async function checkChurchParts(rev = REV) {
  const made = await makeChurchParts(rev);
  const bad = [];
  for (const [k, id] of Object.entries(CHURCH_PART_FILES)) {
    const want = churchPartGlb(made[k].mesh, k);
    const have = new Uint8Array(readFileSync(`${ROOT}/public/library/objects/${id}/object.glb`));
    const A = readGlbMesh(want), B = readGlbMesh(have);
    const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
    if (!same(A.pos, B.pos) || !same(A.nrm, B.nrm) || !same(A.uv, B.uv) || A.regions.length !== B.regions.length || A.regions.some((r, i) => r.name !== B.regions[i].name || !same(r.index, B.regions[i].index))) bad.push(`${id}: differs from the code at ${rev}`);
  }
  return bad;
}

async function write(rev = REV) {
  const made = await makeChurchParts(rev);
  // (the index as it was, the four put after the church itself: devObjects.mjs writeObject sorts it all by name)
  const IP = `${ROOT}/public/library/objects/index.json`;
  const before = JSON.parse(readFileSync(IP, 'utf8')).items.filter((x) => !Object.values(CHURCH_PART_FILES).includes(x.id));
  for (const [k, id] of Object.entries(CHURCH_PART_FILES)) {
    const { mesh, pieces } = made[k];
    const glb = churchPartGlb(mesh, k);
    const [name, notes, tags] = ABOUT[k];
    const entry = {
      id,
      name,
      tags,
      source: 'designed',
      category: 'Buildings',
      kind: 'part',
      kg: 0,
      created: Date.UTC(2026, 11, 31),
      notes: `${notes} In the church's own frame (x east, z south, y up, the crossing's floor its origin; buildings/church's drawing). A piece a drawn part and material ('<part>:<material>'): render/church.js draws it with its own material and hides it with the part's voxels. Made by tools/authoring/makeChurchParts.mjs from the code that made it (src/render/church.js at ${rev}), its normals and uv as drawn.`,
      files: [{ name: 'object.glb', type: 'model/gltf-binary', size: glb.length }],
      main: 'object.glb',
      transform: { scale: 1, height: null, up: 'y', rot: [0, 0, 0], pivot: 'origin' },
      collision: { mode: 'none' },
      parts: mesh.regions.map((r) => ({ name: r.name, color: r.color, material: r.material, ...(r.look ? { look: r.look } : {}) })),
      pieces: mesh.regions.map((r, i) => ({ id: `piece-${r.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`, name: r.name, regions: [i], material: r.material, tags: [] })),
      physics: { environment: 'land', gravity: 0, buoyancy: 0, wind: 0 },
      rev: 1,
    };
    await writeObject(ROOT, { entry, files: [{ name: 'object.glb', data: Buffer.from(glb).toString('base64') }] });
    console.log(`${id}: ${pieces.length} pieces, ${mesh.idx.length / 3} triangles, ${mesh.pos.length / 3} points, ${(glb.length / 1024).toFixed(0)} kB`);
  }
  const I = JSON.parse(readFileSync(IP, 'utf8'));
  const mine = I.items.filter((x) => Object.values(CHURCH_PART_FILES).includes(x.id));
  const at = before.findIndex((x) => x.id === 'buildings/church');
  before.splice(at < 0 ? before.length : at + 1, 0, ...mine);
  writeFileSync(IP, JSON.stringify({ ...I, items: before }, null, 1) + '\n');
}

if (process.argv[1]?.endsWith('makeChurchParts.mjs')) {
  if (process.argv.includes('--check')) {
    const bad = await checkChurchParts();
    console.log(bad.length ? bad.join('\n') : 'the four church part files are the code\'s');
    process.exitCode = bad.length ? 1 : 0;
  } else await write();
}
