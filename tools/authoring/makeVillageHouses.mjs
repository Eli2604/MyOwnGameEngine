/**
 * The village houses' files and the code that drew them (FEAT-491 stage 3, WP-PLACEPARTS3). The houses were already
 * library files (FEAT-200 HI): each house kind of src/files/rules/villageHouses.json is one building,
 * public/library/objects/buildings/village/<kind> (and buildings/stone-house, buildings/cottage), its drawing stored part
 * by part (walls in pieces round the openings, quoins, the timber frame and infill, the windows, shutters, the roof's
 * timbers, the chimney, the furniture: its `drawing` point and its triangles) with its voxels made from the same parts,
 * and its roofs' repeated pieces stored once (buildings/parts/village/pantile, board, ridge-tile) and laid by its layout.
 * render/villageDrawing.js draws the file over the voxels; nothing built a house in code at run time. What was left in
 * src/ was the generator the files were made from, render/villageHouse.js buildHouse: it is gone from src/ and read here
 * from git at REV (scripts/creatureFigures/lib.mjs oldModule, as makeChurchParts.mjs reads the church), so a house file
 * is still remade from the code that made it and held to it.
 *
 *   node tools/authoring/makeVillageHouses.mjs [id …]   remake them (makeBuildingFiles.mjs bakes them with the old
 *                                                       code's drawing, then scripts/optimizeModels.mjs --only)
 *   node tools/authoring/makeVillageHouses.mjs --check  each house file against the old code: its stored layout (the
 *                                                       drawing's pieces, tints, marks, the roof's pieces) to the bit, and
 *                                                       its drawing (render/villageDrawing.js) mesh by mesh
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { oldModule } from '../../scripts/creatureFigures/lib.mjs';
import { VILLAGE_HOUSES } from '../../src/world/gen/building/villageHousePlan.js';
import { VILLAGE_HOUSE_DEFAULTS, VILLAGE_SHAPES, drawSeed, villageHouseDesign } from '../../src/world/gen/building/villageHouseDesign.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url)).replace(/[\\/]$/, '');

/** The revision whose src/render/villageHouse.js made the files (integrate-dec24 when it left src/). */
export const REV = '52acb9be3';
/** The house files: a file a house kind (src/files/rules/villageHouses.json), the variants the scenes pick by `file`. */
export const VILLAGE_HOUSE_FILES = Object.keys(VILLAGE_HOUSES);
/** The roofs' repeated pieces, stored once (clay pantile, board, ridge tile). */
export const VILLAGE_SHAPE_FILES = [...new Set(Object.values(VILLAGE_SHAPES))];

/** The old generator: { buildHouse, pantile } of src/render/villageHouse.js at rev (its plan and kit today's). */
export function oldVillageHouse(rev = REV) {
  return oldModule(rev, 'src/render/villageHouse.js');
}

/** A house file's parameters, as its design was given them (the model's defaults, then its kind's). */
export const houseParams = (id) => ({ ...VILLAGE_HOUSE_DEFAULTS, ...VILLAGE_HOUSES[id][0] });

/** The old drawing of a house file's kind: render/villageDrawing.js over the parts the old code built (no world). */
export async function oldHouseDrawing(id, rev = REV) {
  const [{ buildHouse }, { VillageDrawing }] = await Promise.all([oldVillageHouse(rev), import('../../src/render/villageDrawing.js')]);
  const p = houseParams(id);
  return new VillageDrawing({ kind: 'house', p: [0, 0, 0] }, null, buildHouse(p, drawSeed(p)));
}

/** The drawing as the scenes draw it: from the file (render/villageDrawing.js VILLAGE_KINDS.house; no world). */
export async function fileHouseDrawing(id) {
  const { VillageDrawing } = await import('../../src/render/villageDrawing.js');
  return new VillageDrawing({ kind: 'house', params: { file: id }, p: [0, 0, 0] }, null);
}

const POS = 1e-3; // metres: the model pipeline's 16-bit step and its millimetre
const TINT = 2e-4; // the drawing point's tints kept to 1e-4
const NRM = Math.cos((3 * Math.PI) / 180);
const CREASE = Math.PI / 5; // the file's drawing's crease (render/villageKit.js partsFromDrawing: 36°)
const TIPPED = 0.02; // the share of corners whose crease the quantisation may tip (three's crease joins corners by a 1 cm hash)
const v3 = (A, i) => new THREE.Vector3(A[i * 3], A[i * 3 + 1], A[i * 3 + 2]);

/**
 * Two drawings of a house compared mesh by mesh (a the old code's, b the file's): their meshes in order (merged by
 * material and detail, then instanced by shape), each one's material, shadows, vertex count, positions (within POS),
 * colours (the parts' tints), glow; an instanced one's shape (its triangles, wherever the file put them in order) and
 * every instance's place, turn, size and tint. The normals, like with like: the file's drawing creases each part's
 * triangles at 36° (render/villageKit.js partsFromDrawing), so every corner is held within 3° to the old part's triangles
 * creased so; or, at no more than TIPPED of the corners, to the same triangles as the file keeps them (within its 0.1 mm
 * quantisation): three's toCreasedNormals joins a corner's faces by its position rounded to the centimetre, and a corner
 * that close to a rounding edge (a petal's, a hinge strap's) may join others after the quantisation. Where that is not the old normal is the
 * old code's own shading, recorded in stats.byPart (the most degrees off the old normal, and off its face): its round
 * things shown with facets (pipes, hinge pins, spars, the gutter: at most what the old normal was off its own face), the
 * hard edges three's lathe and the thatch's grid smoothed over shown hard (the pots' rims, the thatch's eaves), the
 * lumps it drew flat (leaves, petals, the mattress) shown smooth (known-limitations.md) → { bad: [what differs], stats }.
 */
export function compareHouseDrawings(a, b, at = '') {
  const bad = [];
  const st = { merged: 0, instanced: 0, corners: 0, tipped: 0, maxPos: 0, instances: 0, byPart: {} };
  if (!a.parts || !b.parts) return { bad: [`${at}: not drawn (${!a.parts ? 'old' : 'file'})`], stats: st };
  if (b.meshes.length !== a.meshes.length) bad.push(`${at}: ${b.meshes.length} meshes, the old ${a.meshes.length}`);
  const n = Math.min(a.meshes.length, b.meshes.length);
  for (let k = 0; k < n; k++) {
    const A = a.meshes[k], B = b.meshes[k];
    const tag = `${at} #${k} ${A.material.name}${A.isInstancedMesh ? ` ×${A.count}` : ''}`;
    if (B.material.name !== A.material.name || !!B.isInstancedMesh !== !!A.isInstancedMesh || !!B.userData.detail !== !!A.userData.detail || B.castShadow !== A.castShadow) {
      bad.push(`${tag}: its kind (${B.material.name}${B.isInstancedMesh ? ' instanced' : ''}${B.userData.detail ? ' detail' : ''})`);
      continue;
    }
    if (A.isInstancedMesh) compareInstanced(a, b, A, B, tag, bad, st);
    else compareMerged(a, A, B, tag, bad, st);
  }
  if (st.tipped > st.corners * TIPPED) bad.push(`${at}: ${st.tipped} of ${st.corners} corners' crease tipped by the quantisation (more than ${TIPPED * 100} %)`);
  return { bad, stats: st };
}

function compareMerged(a, A, B, tag, bad, st) {
  st.merged++;
  const PA = A.geometry.attributes.position.array, PB = B.geometry.attributes.position.array;
  if (PA.length !== PB.length) return bad.push(`${tag}: ${PB.length / 3} vertices, the old ${PA.length / 3}`);
  let dp = 0;
  for (let i = 0; i < PA.length; i++) dp = Math.max(dp, Math.abs(PA[i] - PB[i]));
  st.maxPos = Math.max(st.maxPos, dp);
  if (!(dp <= POS)) bad.push(`${tag}: positions ${dp} m off`);
  const CA = A.geometry.attributes.color.array, CB = B.geometry.attributes.color.array;
  let dc = 0;
  for (let i = 0; i < CA.length; i++) dc = Math.max(dc, Math.abs(CA[i] - CB[i]));
  if (!(dc <= TINT)) bad.push(`${tag}: tints ${dc} off`);
  const GA = A.geometry.attributes.aGlow.array, GB = B.geometry.attributes.aGlow.array;
  if (GA.some((v, i) => Math.abs(v - GB[i]) > 1e-4)) bad.push(`${tag}: its glow`);
  // (the normals: each old part's triangles creased as the file's drawing creases them, a little either side of its angle)
  const NA = A.geometry.attributes.normal.array, NB = B.geometry.attributes.normal.array;
  const deg = (d) => (Math.acos(Math.max(-1, Math.min(1, d))) * 180) / Math.PI;
  for (const p of a.parts.list) {
    if (p.mesh !== A || p.inst || !p.range?.[1]) continue;
    const [s, c] = p.range;
    const creased = (P) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(P.slice(s * 3, (s + c) * 3), 3));
      return toCreasedNormals(g, CREASE).attributes.normal.array;
    };
    const lo = creased(PA), hi = creased(PB);
    const rec = (st.byPart[p.name || p.mat] ??= { corners: 0, tipped: 0, offOld: 0, oldOffFace: 0 });
    let miss = 0, worst = 0;
    for (let v = 0; v < c; v++) {
      const i = s + v;
      const m = v3(NB, i);
      const t = i - ((i - s) % 3);
      const F = v3(PA, t + 1).sub(v3(PA, t)).cross(v3(PA, t + 2).sub(v3(PA, t)));
      if (!(m.lengthSq() > 0.25 && F.lengthSq() > 1e-14)) continue; // (a degenerate triangle's)
      m.normalize();
      F.normalize();
      st.corners++;
      rec.corners++;
      const d = v3(lo, v).normalize().dot(m);
      if (d < NRM) {
        const q = v3(hi, v).normalize().dot(m);
        if (q >= NRM) (st.tipped++, rec.tipped++);
        else (miss++, (worst = Math.max(worst, deg(Math.max(d, q)))));
      }
      const o = v3(NA, i);
      if (o.lengthSq() > 0.25) {
        o.normalize();
        rec.offOld = Math.max(rec.offOld, deg(o.dot(m)));
        rec.oldOffFace = Math.max(rec.oldOffFace, deg(o.dot(F)));
      }
    }
    if (miss) bad.push(`${tag}: part ${p.name || p.mat}: ${miss} corners' normals not the old triangles creased (${worst.toFixed(1)}° off)`);
  }
}

function compareInstanced(a, b, A, B, tag, bad, st) {
  st.instanced++;
  const key = A.userData.instKey;
  if (B.userData.instKey !== key) return bad.push(`${tag}: its shape ${B.userData.instKey}, the old ${key}`);
  if (B.count !== A.count) return bad.push(`${tag}: ${B.count} instances, the old ${A.count}`);
  // the shape: the old one's triangles, each found in the file's (its triangles may be in another order; centred on its middle)
  const SA = a.parts.shapes.get(key).geo, SB = b.parts.shapes.get(key).geo;
  SA.computeBoundingBox();
  SB.computeBoundingBox();
  const c = SA.boundingBox.getCenter(new THREE.Vector3()).sub(SB.boundingBox.getCenter(new THREE.Vector3()));
  const pa = SA.attributes.position.array, pb = SB.attributes.position.array;
  if (pa.length !== pb.length) bad.push(`${tag}: its shape ${pb.length / 9} triangles, the old ${pa.length / 9}`);
  else {
    const tb = [];
    for (let t = 0; t < pb.length / 9; t++) tb.push([0, 1, 2].map((q) => v3(pb, t * 3 + q).add(c)));
    const used = new Set();
    let lost = 0;
    for (let t = 0; t < pa.length / 9; t++) {
      const ta = [0, 1, 2].map((q) => v3(pa, t * 3 + q));
      const hit = tb.findIndex((T, j) => !used.has(j) && [0, 1, 2].some((r) => ta.every((P, q) => P.distanceTo(T[(q + r) % 3]) <= POS)));
      if (hit < 0) lost++;
      else used.add(hit);
    }
    if (lost) bad.push(`${tag}: ${lost} of its shape's triangles not in the file's`);
  }
  // each instance: the old shape's box corners where the old matrix put them, the file's (its shape centred) where its put them
  const corners = [];
  const bb = SA.boundingBox;
  for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) corners.push(new THREE.Vector3(x, y, z));
  const MA = new THREE.Matrix4(), MB = new THREE.Matrix4(), ca = new THREE.Color(), cb = new THREE.Color();
  let dp = 0, dc = 0, glow = 0;
  for (let k = 0; k < A.count; k++) {
    A.getMatrixAt(k, MA);
    B.getMatrixAt(k, MB);
    for (const P of corners) dp = Math.max(dp, P.clone().applyMatrix4(MA).distanceTo(P.clone().sub(c).applyMatrix4(MB)));
    A.getColorAt(k, ca);
    B.getColorAt(k, cb);
    dc = Math.max(dc, Math.abs(ca.r - cb.r), Math.abs(ca.g - cb.g), Math.abs(ca.b - cb.b));
    glow = Math.max(glow, Math.abs(A.geometry.attributes.aGlow.getX(k) - B.geometry.attributes.aGlow.getX(k)));
  }
  st.instances += A.count;
  st.maxPos = Math.max(st.maxPos, dp);
  if (!(dp <= POS * 2)) bad.push(`${tag}: its instances ${dp} m off`);
  if (!(dc <= TINT)) bad.push(`${tag}: its instances' tints ${dc} off`);
  if (glow > 1e-4) bad.push(`${tag}: its instances' glow`);
}

/** A house file's stored layout (its drawing point, its marks, its roof's pieces) against the old code's design, to the bit. */
export async function sameLayout(id, rev = REV) {
  const { buildHouse } = await oldVillageHouse(rev);
  const [params, name] = VILLAGE_HOUSES[id];
  const want = villageHouseDesign(params, name, buildHouse).layout;
  const E = JSON.parse(readFileSync(`${ROOT}/public/library/objects/${id}/entry.json`, 'utf8'));
  return JSON.stringify(E.layout) === JSON.stringify(JSON.parse(JSON.stringify(want)));
}

/** Every house file against the old code (its layout to the bit, its drawing mesh by mesh). → the differences. */
export async function checkVillageHouses(rev = REV) {
  const bad = [];
  for (const id of VILLAGE_HOUSE_FILES) {
    if (!(await sameLayout(id, rev))) bad.push(`${id}: its stored layout is not what the code at ${rev} makes`);
    bad.push(...compareHouseDrawings(await oldHouseDrawing(id, rev), await fileHouseDrawing(id), id).bad);
  }
  return bad;
}

/** Remake the files (all, or the ids given): baked by makeBuildingFiles.mjs from the old code, then optimised. */
function write(ids) {
  const want = ids.length ? ids : [...VILLAGE_SHAPE_FILES, ...VILLAGE_HOUSE_FILES];
  execFileSync(process.execPath, [`${ROOT}/tools/authoring/makeBuildingFiles.mjs`, ...want], { stdio: 'inherit', cwd: ROOT });
  execFileSync(process.execPath, [`${ROOT}/scripts/optimizeModels.mjs`, '--only', want.join(',')], { stdio: 'inherit', cwd: ROOT });
}

if (process.argv[1]?.endsWith('makeVillageHouses.mjs')) {
  if (process.argv.includes('--check')) {
    const bad = await checkVillageHouses();
    console.log(bad.length ? bad.join('\n') : `the ${VILLAGE_HOUSE_FILES.length} village house files are the code's at ${REV}`);
    process.exitCode = bad.length ? 1 : 0;
  } else write(process.argv.slice(2).filter((a) => !a.startsWith('--')));
}
