/**
 * The harbour village's house as a file (FEAT-200, PLAN3 HI group 3): its drawing (the old render/villageHouse.js buildHouse,
 * given by its maker: walls in pieces, quoins, timbers, infill, windows, shutters, the roof's timbers, chimney, furniture)
 * stored in its file part by part, and its voxels made from the same parts (each drawn part's palette key a sim material:
 * LOOK_MATERIAL). The generator is no longer in src/ (FEAT-491 stage 3, WP-PLACEPARTS3): tools/authoring/makeVillageHouses.mjs
 * reads it from git and holds the files to it. Written by tools/authoring/makeBuildingFiles.mjs (VILLAGE_HOUSES); read by library/models/villageHouse.json (its voxels:
 * models/buildingFile.js buildingPrims) and render/villageDrawing.js (its drawing: buildingDrawing, render/villageKit.js
 * partsFromDrawing), which ties each part to the voxels under it as before (its charring).
 *
 *  - the drawn parts: grouped into the file's parts by name and palette key ("Wall (stone)", "Post (oak)"), each part's
 *    own triangles in order; its tint, name, detail, follow, bind in the file's `drawing` point (`pieces`), with the
 *    decals' marks. A part that stands for voxels (a wall, a timber, a pane, the furniture) is voxelized as its sim
 *    material (tag `hidden`: the drawing draws it); the rest (shutters, flower boxes, gutters, pots, thatch's coat, fine
 *    detail, a part that follows another) is tagged `drawn` (no voxels);
 *  - the repeated pieces (clay tiles, shingles, ridge tiles, ridge boards) stored once (buildings/parts/village/<shape>)
 *    and placed by the layout's parts, one entry each ({ object, inst, at, rot, scale, tint });
 *  - what the drawing does not show but the voxels are: the flags, the floors, the roof's boards and its covering
 *    (tiles 3 cm, shingles 1.5 cm, thatch 36 cm: `cover`), the door (door:front door; render/doors.js draws it);
 *  - its points: `origin` (the middle of its footprint on the ground), `ignite` (the straw bed, else the room), `drawing`.
 */
import * as THREE from 'three';
import { Building, standBuilding } from './buildingDesign.js';
import { housePlan, wallPoint } from './villageHousePlan.js';
import { decomposeMatrix } from '../../../rig/rigLayout.js';

/** A palette key (render/villageDrawing.js PALETTE) as the sim's material (its voxels). */
export const LOOK_MATERIAL = {
  stone: 'stone', ashlar: 'ashlar', plaster: 'plaster', oak: 'oak', board: 'wood', tile: 'tiles', shingle: 'shingles', thatch: 'twigs', straw: 'twigs',
  iron: 'steel', steel: 'steel', glass: 'glass', soil: 'soil', leaf: 'leaves', petal: 'fabric', bark: 'bark', wood: 'wood', endgrain: 'wood', cloth: 'fabric',
  rope: 'fabric', net: 'fabric', sack: 'fabric', leather: 'fabric', coal: 'charcoal', cobble: 'stone', weed: 'seaweed', barnacle: 'stone', water: 'water', brick: 'brick',
};

/** The model's defaults (library/models/villageHouse.json params), as a scene's house was given them. */
export const VILLAGE_HOUSE_DEFAULTS = { width: 6, depth: 4.5, storeys: 2, ground: 'stone', roof: 'tiles', pitch: 0, jetty: 0.3, chimney: true, plasterColor: 'cream', sag: 0.04, furnished: true, seed: 1 };

/** The pieces the repeated shapes are stored as (an instance key → its piece). */
export const VILLAGE_SHAPES = { tile: 'buildings/parts/village/pantile', shingle: 'buildings/parts/village/board', ridgeBoard: 'buildings/parts/village/board', ridgeTile: 'buildings/parts/village/ridge-tile' };

/** Parts only drawn (no voxels of their own: the drawing ties them to the wall's, the roof's). */
const DRAWN_ONLY = new Set(['shutter', 'flowerBox', 'gutter', 'pot', 'thatch', 'ridgeRoll']);

const title = (s) => String(s || '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const r5 = (v) => Math.round(v * 1e5) / 1e5;
const round = (o, f = r4) => JSON.parse(JSON.stringify(o, (_k, v) => (typeof v === 'number' ? f(v) : v)));

/** A shape's box middle (the bake stands a piece on its base: its layout places it by its middle). */
export function shapeMiddle(geo) {
  geo.computeBoundingBox();
  const c = new THREE.Vector3();
  geo.boundingBox.getCenter(c);
  return [c.x, c.y, c.z];
}

/** The drawing's seed of a house (its plan's own is params.seed: the voxels' and the drawing's plan the same). */
export const drawSeed = (p) => (p.seed ?? 1) * 7;

/**
 * A Parts list (render/villageKit.js: a village house's, a dock piece's) stored in a building (world/gen/building/buildingDesign.js
 * Building) part by part: its non-instanced parts first (their order kept), grouped into the file's parts by name,
 * palette key, voxels or not and `when` ("Wall (stone)", "Post (oak)", "Oak (oak, drawn)"), each part's own triangles
 * in order. The voxel rule: a part is voxels of its palette key's sim material (LOOK_MATERIAL; tag `hidden`: the drawing
 * draws it) unless it is fine detail, follows another or is named in o.drawnOnly (tag `drawn`: no voxels). A part's
 * `when` (a layout condition: models/buildingFile.js buildingDrawing reads it against the ctx) goes with it: a cart's
 * load shown or not. Returns { groups (the file's part names), tris (their triangles), pieces (the `drawing` point's:
 * { g, n, name, key, tint, detail?, follow? (renumbered), bind?, lit?, when? }), insts (the instanced parts, after the
 * rest in the numbering: the caller places them by its layout) }.
 */
export function storeParts(B, b, o = {}) {
  const drawnOnly = o.drawnOnly ?? new Set();
  // (a `when` that is an object (a prop's { param: 'count', min: 2 }): its words in the part's name, its JSON in its key)
  const whenKey = (w) => (w == null ? '' : typeof w === 'string' ? w : JSON.stringify(w));
  const list = B.list;
  const solo = list.filter((q) => !q.inst), insts = list.filter((q) => q.inst);
  const newId = new Map([...solo, ...insts].map((q, k) => [q.id, k]));
  const groups = [], groupOf = new Map(), tris = [];
  const pieces = solo.map((q) => {
    const vox = !o.allDrawn && !q.detail && q.follow == null && !drawnOnly.has(q.name);
    const key = `${q.name}|${q.mat}|${vox}|${whenKey(q.when)}`;
    if (!groupOf.has(key)) {
      const nm = `${title(q.name || q.mat)} (${q.mat}${vox ? '' : ', drawn'}${q.when ? `, when ${o.whenName?.(q.when) ?? whenKey(q.when)}` : ''})`;
      const tags = [vox ? 'hidden' : 'drawn', `look:${q.mat}`, ...(q.mat === 'straw' ? ['moisture:0.06'] : [])];
      b.part(nm, LOOK_MATERIAL[q.mat] ?? 'wood', undefined, tags);
      groupOf.set(key, groups.length);
      groups.push(nm);
      tris.push(0);
    }
    const g = groupOf.get(key);
    const Pt = b.parts.get(groups[g]);
    let n = 0;
    for (const geo of q.geos) {
      const m = new THREE.Mesh(vox ? outward(geo) : geo, Pt.mat);
      Pt.g.add(m);
      n += geo.attributes.position.count / 3;
    }
    tris[g] += n;
    const out = { g, n, name: q.name, key: q.mat, tint: q.tint };
    if (q.detail) out.detail = 1;
    if (q.follow != null) out.follow = newId.get(q.follow);
    if (q.bind) out.bind = q.bind;
    if (q.lit) out.lit = q.lit;
    if (q.when) out.when = q.when;
    if (q.tintWhen) out.tintWhen = q.tintWhen;
    return out;
  });
  return { groups, tris, pieces, insts };
}

/**
 * A piece drawn from a Parts list (a dock piece: the spar, the cart, the sheers) as a file: its parts stored by
 * storeParts, stood as the bake stands it; its points `origin` (where its maker's origin went: the drawing and the
 * voxels given back in that frame) and `drawing` (kind o.kind). o: { name, tags, notes, kg, hp, zones, generator,
 * category, drawnOnly }. Returns the design ({ b, layout, …, check }) makeBuildingFiles bakes.
 */
export function partsDesign(B, o = {}) {
  const b = Building();
  const { groups, tris, pieces, insts } = storeParts(B, b, { drawnOnly: o.drawnOnly });
  if (insts.length) throw new Error(`${o.name}: instanced parts need a layout of their pieces (as the village house's)`);
  const at = standBuilding(b);
  const points = {
    origin: { type: 'origin', at: at([0, 0, 0]), note: 'its maker’s origin: the frame its drawing and voxels are given back in (where the yard places it)' },
    drawing: { type: 'drawing', at: at([0, 0, 0]), kind: o.kind ?? 'piece', groups, pieces: round(pieces), marks: round(B.marks ?? []), note: 'what render/villageDrawing.js draws: each part of the file’s groups (its triangles in order), its tint, what it follows and when it is shown; in its own frame' },
  };
  return { b, layout: { points }, kg: o.kg ?? 100, hp: o.hp ?? 100, zones: o.zones ?? 1, name: o.name, tags: o.tags, notes: o.notes, category: o.category, generator: o.generator, check: { groups, tris } };
}

/**
 * A village house's design: { b, layout, kg, hp, zones, name, tags, notes, generator, check }. `check` is what its
 * maker compares the file with when it is read back (each group's triangles). buildHouse: the drawing's generator
 * (params, seed) → { parts } (tools/authoring/makeVillageHouses.mjs oldVillageHouse: the old render/villageHouse.js).
 */
export function villageHouseDesign(p0 = {}, name = 'Village house', buildHouse = null) {
  if (!buildHouse) throw new Error('villageHouseDesign: give it the drawing\'s generator (tools/authoring/makeVillageHouses.mjs oldVillageHouse)');
  const p = { ...VILLAGE_HOUSE_DEFAULTS, ...p0 };
  const P = housePlan(p);
  const built = buildHouse(p, drawSeed(p));
  const B = built.parts;
  const b = Building();
  // ---- the drawn parts (the instances placed by the layout, below)
  const { groups, tris, pieces, insts } = storeParts(B, b, { drawnOnly: DRAWN_ONLY });
  // ---- what the voxels are and the drawing does not show
  const { hx, hz, hzU, G, H, S } = P;
  const x0 = -hx - P.gx, x1 = hx + P.gx;
  b.part('Flags', 'stone', [0.55, 0.53, 0.5], ['anchored', 'hidden']);
  b.box('Flags', [-hx, 0, -hz], [hx, 0.1, hz]);
  b.part('Floor boards', 'wood', [0.6, 0.45, 0.3], ['hidden']);
  b.box('Floor boards', [-hx, G, -hzU], [hx, G + 0.05, hzU]);
  if (S === 2) b.box('Floor boards', [-hx, H, -hzU], [hx, H + 0.03, hzU]);
  const cT = P.roof === 'thatch' ? 0.36 : P.roof === 'tiles' ? 0.03 : 0.015;
  b.part('Roof boards', 'wood', [0.6, 0.45, 0.3], ['hidden']);
  b.gable('Roof boards', x0, x1, P.y0, P.half, P.rise, 0.04, -cT);
  const cover = { tiles: ['Roof tiles', 'tiles', [0.62, 0.32, 0.22]], shingles: ['Roof shingles', 'shingles', [0.5, 0.4, 0.3]], thatch: ['Roof thatch', 'twigs', [0.62, 0.52, 0.32]] }[P.roof];
  b.part(cover[0], cover[1], cover[2], ['hidden', 'cover', ...(P.roof === 'thatch' ? ['moisture:0.08'] : [])]);
  b.gable(cover[0], x0, x1, P.y0, P.half, P.rise, cT);
  // the door: a 4.5 cm leaf in the middle of its wall (sim/doors.js; render/doors.js draws it)
  const d = P.door, T = P.wt;
  const a = wallPoint(P, d.side, 0, d.u - d.w / 2, 0.1, -T / 2 + 0.0225), c = wallPoint(P, d.side, 0, d.u + d.w / 2, d.y1, -T / 2 - 0.0225);
  b.part('Front door', 'wood', [0.42, 0.27, 0.16], ['door:front door']);
  b.box('Front door', a.map((v, k) => Math.min(v, c[k])), a.map((v, k) => Math.max(v, c[k])));
  // ---- stood as the bake stands it; the instances, the points in its frame
  const at = standBuilding(b);
  const parts = insts.map((q) => {
    const shape = B.shapes.get(q.inst);
    const mid = shapeMiddle(shape.geo);
    const M = q.matrix.elements;
    const D = decomposeMatrix(M);
    const w = new THREE.Vector3(...mid).applyMatrix4(q.matrix);
    return { object: VILLAGE_SHAPES[q.inst], inst: q.inst, at: at([w.x, w.y, w.z]).map(r5), rot: D.rotation.map((v) => r4((v * 180) / Math.PI)), scale: D.scale.map(r5), tint: q.tint.map(r4) };
  });
  const iz = hz - P.wt;
  const ignite = p.furnished !== false ? { p: [0, 0.55, -iz + 0.5], radius: 0.35, power: 9000 } : { p: [0, 0.8, 0], radius: 0.4, power: 8000 };
  const points = {
    origin: { type: 'origin', at: at([0, 0, 0]), note: 'the middle of its footprint on the ground: the frame its scene places it in, and its drawing’s' },
    fire: { type: 'ignite', at: at(ignite.p), radius: ignite.radius, power: ignite.power, note: p.furnished !== false ? 'the straw bed against the back wall' : 'the room' },
    drawing: { type: 'drawing', at: at([0, 0, 0]), kind: 'villageHouse', groups, pieces: round(pieces), marks: round(B.marks), note: 'what render/villageDrawing.js draws: each part of the file’s groups (its triangles in order), its tint and what it follows; the decals’ marks; in its own frame' },
  };
  const said = `${p.storeys >= 2 ? 'two storeys' : 'one storey'}, ${p.width} × ${p.depth} m, its ground floor ${p.ground}, its roof ${p.roof}`;
  return {
    b, layout: { points, parts }, kg: p.storeys >= 2 ? 60000 : 30000, hp: 1200, zones: 6, name, tags: ['house', 'village', 'building', p.ground, p.roof],
    notes: `A house of the harbour village (${said}), its file its source (FEAT-200 HI): its drawing part by part (render/villageHouse.js made it: walls in pieces round the openings, quoins, the timber frame and infill, windows, shutters, the roof’s timbers, the chimney, the furniture), each part’s palette key a sim material its voxels are made of; its tiles or shingles stored once (buildings/parts/village) and placed by its layout; the floors, the roof’s boards and covering and the door voxels only. render/villageDrawing.js draws it over its voxels and chars it with them.`,
    generator: { model: 'villageHouse', params: p },
    check: { groups, tris },
  };
}

/** A geometry's triangles turned outward if they were not (its signed volume), as voxels need a closed, outward mesh. */
function outward(geo) {
  const p = geo.attributes.position.array;
  let v = 0;
  for (let i = 0; i < p.length; i += 9)
    v += p[i] * (p[i + 4] * p[i + 8] - p[i + 5] * p[i + 7]) - p[i + 1] * (p[i + 3] * p[i + 8] - p[i + 5] * p[i + 6]) + p[i + 2] * (p[i + 3] * p[i + 7] - p[i + 4] * p[i + 6]);
  if (v >= 0) return geo;
  const g = geo.clone();
  const q = g.attributes.position.array;
  for (let i = 0; i < q.length; i += 9) for (let a = 0; a < 3; a++) [q[i + 3 + a], q[i + 6 + a]] = [q[i + 6 + a], q[i + 3 + a]];
  return g;
}

/** A repeated shape's piece (a clay tile, a board, a ridge tile): made as a house makes it (buildHouse as villageHouseDesign's), drawn only. */
export function villageShapeDesign(key, buildHouse = null) {
  if (!buildHouse) throw new Error('villageShapeDesign: give it the drawing\'s generator (tools/authoring/makeVillageHouses.mjs oldVillageHouse)');
  const p = { ...VILLAGE_HOUSE_DEFAULTS, roof: key === 'tile' || key === 'ridgeTile' ? 'tiles' : 'shingles' };
  const B = buildHouse(p, 1).parts;
  const shape = B.shapes.get(key);
  const b = Building();
  const nm = { tile: 'Clay tile', shingle: 'Board', ridgeBoard: 'Board', ridgeTile: 'Ridge tile' }[key];
  b.part(nm, LOOK_MATERIAL[shape.mat], { tile: [0.62, 0.32, 0.22], shingle: [0.55, 0.45, 0.35] }[shape.mat] ?? [0.6, 0.5, 0.4], ['drawn', `look:${shape.mat}`]);
  b.parts.get(nm).g.add(new THREE.Mesh(shape.geo.clone(), b.parts.get(nm).mat));
  const what = { tile: 'a clay pantile (25 × 36 cm, 1.8 cm thick, its roll 4.2 cm)', shingle: 'a 1 m cube of board, scaled per instance to a shingle or a ridge board', ridgeBoard: 'a 1 m cube of board', ridgeTile: 'a half-round ridge tile (40 cm long, 12 cm radius)' }[key];
  return { b, kg: 3, hp: 20, zones: 1, name: `${nm} (village roofs)`, tags: ['village', 'roof', 'part', shape.mat], category: 'Buildings', notes: `A repeated piece of the village’s roofs, stored once (FEAT-200 HI): ${what}. A village house’s layout places it, one entry per piece with its tint (render/villageDrawing.js draws them instanced).` };
}
