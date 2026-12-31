/**
 * The office's fixed trims and fittings as library parts (FEAT-491 stage 4, WP-PLACEPARTS4): what render/officeDress.js
 * built in code besides its tiles (the windows' aluminium cills, the roof's coping, the entrance's frame, glazed doors
 * and canopy, the lab door's pressed-steel frame and threshold, the fume hood: its cabinet, worktop, body, baffle, sash,
 * airflow monitor and duct; the doors' architraves and leaves), made once from the code that made it (render/officeDress.js
 * at REV, read from git: scripts/creatureFigures/lib.mjs oldModule) and written as an object of the 📦 library a parameter
 * set (render/placeParts.js placePartsId: buildings/parts/office/office-<key>), for every set the scenes place
 * (public/examples/scenes) and the model's defaults:
 *
 *   office-<key>  a piece a material, as the old drawing merged them ('alu', 'dark', 'white', 'leaf', 'unit', 'glass',
 *                 'frame', 'sash', 'lit': render/officeDress.js fittingMaterials), its triangles in the drawing's order;
 *                 the entry's generator.drawing: its meshes in order (piece, material, shadow) and the roof plant's spots
 *                 (the city's ac-unit and vent-stack files laid there with the 'unit' piece, as the old code laid them)
 *
 * The tiles (the facade's, walls', floors' and ceilings' finishes) stay the renderer's: each is snapped to the face its
 * voxels really have and goes with them (what the voxel sizes). Each piece's points, normals and uv as the code drew
 * them (objects/glb.js crease 'kept'), quantised by the model pipeline with the triangles kept in their order
 * (makeCastleParts.mjs castlePartGlb; the pipeline's keep for buildings/parts/office/).
 *
 *   node tools/authoring/makeOfficeParts.mjs           write them
 *   node tools/authoring/makeOfficeParts.mjs --check   each stored file's pieces and drawing against the old code
 */
import * as THREE from 'three';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { oldModule } from '../../scripts/creatureFigures/lib.mjs';
import { writeObject } from '../../scripts/devObjects.mjs';
import { readGlbMesh } from '../../src/render/fileModels.js';
import { buildScene } from '../../src/models/voxelizer.js';
import { fileShape } from '../../src/render/fileShapes.js';
import { CITY_PROP_FILES } from '../../src/render/cityProps.js';
import { fittingMaterials } from '../../src/render/officeDress.js';
import { placePartsId, drawnKey, OFFICE_PARTS } from '../../src/render/placeParts.js';
import { placements, piecesMesh, castlePartGlb } from './makeCastleParts.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');
/** The revision whose render/officeDress.js made the files (integrate-dec24 when they were made). */
export const REV = '561a30d15';
const MODEL = 'officeBlock';
const MODULE = 'src/render/officeDress.js';

/** The office's prop for a placement's parameters (its finishes' record: pr.params). */
export function placedOffice(params) {
  const r = buildScene({ world: { size: [6, 6, 6], h: 0.3 }, objects: [{ type: MODEL, params, x: 3, z: 3, y: 0 }] });
  const pr = r.world.props.find((p) => p.type === 'officeDress');
  return { ...pr, p: [0, 0, 0], heading: 0 };
}

/** The sets to make: [{ id, pr, from }], one per drawn parameter set. */
export function officeSets() {
  const out = [];
  const seen = new Set();
  for (const q of placements(MODEL)) {
    const pr = placedOffice(q.params);
    const id = placePartsId('office', pr.params);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ id, pr, from: q.from });
  }
  return out;
}

/** The old drawing of a placement (no world: its geometry only, every tile drawn). */
export async function oldOffice(pr, rev = REV) {
  const { OfficeDress } = await oldModule(rev, MODULE);
  return new OfficeDress(pr, null);
}

/** A material's look as a key: the same arguments made it (pbr.js pbrOpts, materials.js matSrc, a plain one's colour). */
const lookOf = (m) => `${m.type}|${m.name}|${JSON.stringify(m.userData.pbrOpts ?? m.userData.matSrc?.opts ?? null)}|${m.color?.getHexString() ?? ''}`;

/**
 * The roof plant's spots, as render/officeDress.js at REV laid them (statics(): two air-conditioning units beside the
 * plant room, one turned by the hatch, four vent stacks; all on the plant room's floor). Held to the old drawing by
 * officePieces (its 'unit' mesh's tail, to the bit).
 */
export function plantSpots(P) {
  const [px0, py0, pz0, , , pz1] = P.plant;
  return {
    y: py0,
    ac: [[px0 - 1.4, pz0 + 0.8, 0], [px0 - 1.4, pz1 - 0.6, 0], [-2.5, 3.5, Math.PI / 2]],
    vent: [[-9, -2.5], [-3, -5], [2.5, 4.8], [10.5, 2]],
  };
}

/** A geometry's corners as drawn (its index expanded): Float32Arrays of position, normal, uv (or null). */
function cornersOf(g) {
  const n = g.index ? g.index.count : g.attributes.position.count;
  const at = (k) => (g.index ? g.index.getX(k) : k);
  const take = (A, s) => {
    if (!A) return null;
    const out = new Float32Array(n * s);
    for (let k = 0; k < n; k++) for (let c = 0; c < s; c++) out[k * s + c] = A.getComponent(at(k), c);
    return out;
  };
  return { n, pos: take(g.attributes.position, 3), nrm: take(g.attributes.normal, 3), uv: take(g.attributes.uv, 2) };
}

/** Corners k0..k1 of a non-indexed geometry as a geometry of their own. */
function sliceOf(g, k0, k1) {
  const out = new THREE.BufferGeometry();
  for (const [n, s] of [['position', 3], ['normal', 3], ['uv', 2]]) {
    const A = g.attributes[n];
    if (A) out.setAttribute(n, new THREE.BufferAttribute(A.array.slice(k0 * s, k1 * s), s));
  }
  return out;
}

const SIM = { alu: 'steel', dark: 'steel', white: 'steel', leaf: 'oak', unit: 'steel', glass: 'glass', frame: 'steel', sash: 'glass', lit: 'glass' };

/** A set's pieces and drawing from its old drawing: { pieces, drawing }. */
export function officePieces(d) {
  const looks = new Map(Object.entries(fittingMaterials()).map(([k, m]) => [lookOf(m), k]));
  const spots = plantSpots(d.p);
  const pieces = [];
  const meshes = [];
  for (const m of d.group.children) {
    if (!m.isMesh || m.isInstancedMesh) continue; // (the tiles: the renderer's)
    const key = looks.get(lookOf(m.material));
    if (!key) throw new Error(`office: a mesh of ${m.material.name} not known`);
    let g = m.geometry;
    let piece = key;
    if (key === 'unit') {
      // (the roof plant laid with the hood's units: its files' own, laid again at its spots; held to the old to the bit)
      const plant = [];
      const ac = fileShape(CITY_PROP_FILES.ac, 'Casing'), vs = fileShape(CITY_PROP_FILES.vent, 'Stack');
      if (!ac || !vs) throw new Error('office: the roof plant\'s files not read');
      for (const [x, z, r] of spots.ac) plant.push(ac.clone().rotateY(r).translate(x, spots.y, z));
      for (const [x, z] of spots.vent) plant.push(vs.clone().translate(x, spots.y, z));
      const tail = plant.reduce((s, p) => s + cornersOf(p).n, 0);
      const all = cornersOf(g);
      let k = all.n - tail;
      for (const p of plant) {
        const c = cornersOf(p);
        for (let i = 0; i < c.n * 3; i++) if (!Object.is(c.pos[i], all.pos[k * 3 + i]) || !Object.is(c.nrm[i], all.nrm[k * 3 + i])) throw new Error('office: the roof plant not where plantSpots says');
        k += c.n;
      }
      g = all.n > tail ? sliceOf(g.index ? g.toNonIndexed() : g, 0, all.n - tail) : null;
      if (!g) piece = null;
    }
    if (g) pieces.push({ name: key, geos: [g], material: SIM[key] });
    meshes.push({ piece, mat: key, cast: m.castShadow });
  }
  return { pieces, drawing: { meshes, plant: spots } };
}

/** A set's pieces and drawing, made from the old drawing. */
export async function makeOfficeSet(S, rev = REV) {
  const d = await oldOffice(S.pr, rev);
  const made = officePieces(d);
  return { ...made, mesh: piecesMesh(made.pieces, true) };
}

/** The stored files against the old code's: each piece's points, normals and uv, and its drawing. → the differences. */
export async function checkOfficeParts(rev = REV) {
  const bad = [];
  for (const S of officeSets()) {
    const dir = `${ROOT}/public/library/objects/${S.id}`;
    if (!existsSync(`${dir}/object.glb`)) {
      bad.push(`${S.id}: no file (for ${S.from}): node tools/authoring/makeOfficeParts.mjs`);
      continue;
    }
    const made = await makeOfficeSet(S, rev);
    const A = readGlbMesh(castlePartGlb(made.mesh, 'office')), B = readGlbMesh(new Uint8Array(readFileSync(`${dir}/object.glb`)));
    const same = (a, b) => (a == null && b == null) || (a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i])));
    if (!same(A.pos, B.pos) || !same(A.nrm, B.nrm) || !same(A.uv, B.uv) || A.regions.length !== B.regions.length || A.regions.some((r, i) => r.name !== B.regions[i].name || !same(r.index, B.regions[i].index))) bad.push(`${S.id}: its pieces differ from the code at ${rev}`);
    const E = JSON.parse(readFileSync(`${dir}/entry.json`, 'utf8'));
    if (JSON.stringify(E.generator?.drawing) !== JSON.stringify(made.drawing)) bad.push(`${S.id}: its drawing differs from the code at ${rev}`);
  }
  return bad;
}

async function write(rev = REV) {
  const IP = `${ROOT}/public/library/objects/index.json`;
  const sets = officeSets();
  const ids = new Set(sets.map((S) => S.id));
  const before = JSON.parse(readFileSync(IP, 'utf8')).items.filter((x) => !ids.has(x.id));
  for (const S of sets) {
    const made = await makeOfficeSet(S, rev);
    const glb = castlePartGlb(made.mesh, 'office');
    const back = readGlbMesh(glb);
    for (const P of made.pieces) {
      const want = P.geos.reduce((s, g) => s + (g.index ? g.index.count : g.attributes.position.count) / 3, 0);
      const have = back.regions.find((r) => r.name === P.name).index.length / 3;
      if (want !== have) throw new Error(`${S.id} ${P.name}: ${have} triangles written, ${want} drawn`);
    }
    const entry = {
      id: S.id,
      name: 'Office fittings (drawn)',
      tags: ['office', 'fittings', 'trim', 'fume hood', 'doors'],
      source: 'designed',
      category: 'Buildings',
      kind: 'part',
      kg: 0,
      created: Date.UTC(2026, 11, 31),
      notes: `The office block's fixed trims and fittings over its voxels: the windows' aluminium cills, the roof's coping, the entrance's frame, glazed doors and canopy, the lab door's pressed-steel frame and threshold, the lab's fume hood (base cabinet, worktop, enamelled body, baffle, raised sash, airflow monitor, duct), the doors' architraves and their leaves standing open; a piece a material (render/officeDress.js fittingMaterials). In the office's own frame (library/models/${MODEL}.json: its middle on the ground). For the parameters of ${S.from}. Made by tools/authoring/makeOfficeParts.mjs from the code that made it (${MODULE} at ${rev}), its normals and uv as drawn; drawn by ${MODULE} through render/placeParts.js, the roof plant (props/city/ac-unit, vent-stack) laid at its drawing's spots.`,
      files: [{ name: 'object.glb', type: 'model/gltf-binary', size: glb.length }],
      main: 'object.glb',
      transform: { scale: 1, height: null, up: 'y', rot: [0, 0, 0], pivot: 'origin' },
      collision: { mode: 'none' },
      parts: made.mesh.regions.map((r) => ({ name: r.name, color: r.color, material: r.material })),
      pieces: made.mesh.regions.map((r, i) => ({ id: `piece-${r.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`, name: r.name, regions: [i], material: r.material, tags: [] })),
      physics: { environment: 'land', gravity: 0, buoyancy: 0, wind: 0 },
      generator: { model: MODEL, by: 'tools/authoring/makeOfficeParts.mjs', rev, for: JSON.parse(drawnKey('office', S.pr.params)), from: S.from, drawing: made.drawing },
      rev: 1,
    };
    await writeObject(ROOT, { entry, files: [{ name: 'object.glb', data: Buffer.from(glb).toString('base64') }] });
    console.log(`${S.id} (${S.from}): ${made.pieces.length} pieces, ${made.mesh.idx.length / 3} triangles, ${made.mesh.pos.length / 3} points, ${(glb.length / 1024).toFixed(0)} kB`);
  }
  // (the index as it was, the office's parts put after the castle's)
  const I = JSON.parse(readFileSync(IP, 'utf8'));
  const mine = I.items.filter((x) => ids.has(x.id)).sort((a, b) => a.id.localeCompare(b.id));
  let at = -1;
  before.forEach((x, i) => (x.id.startsWith('buildings/parts/castle/') || x.id.startsWith('buildings/parts/church/')) && (at = i));
  before.splice(at < 0 ? before.length : at + 1, 0, ...mine);
  writeFileSync(IP, JSON.stringify({ ...I, items: before }, null, 1) + '\n');
}

if (process.argv[1]?.endsWith('makeOfficeParts.mjs')) {
  if (process.argv.includes('--check')) {
    const bad = await checkOfficeParts();
    console.log(bad.length ? bad.join('\n') : `the office part files (${OFFICE_PARTS}) are the code's`);
    process.exitCode = bad.length ? 1 : 0;
  } else await write();
}
