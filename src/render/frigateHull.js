import * as THREE from 'three';
import { Parts, clean } from './villageKit.js';
import { halfBreadth, railY, sternX, stemX, BREAKS, KEEL_Y } from '../vehicles/ship/frigateLayout.js';
import { placePartsId, placeParts, loadPlaceParts, drawnPiece, FRIGATE_HULL, FRIGATE_KIT, FRIGATE_RIG, FRIGATE_RIG_KIT } from './placeParts.js';
import SKIN from '../files/rules/frigateSkin.json' with { type: 'json' };

/**
 * The frigate's hull (src/vehicles/ship/frigateLayout.js; drawn over its voxels by render/frigate.js through
 * render/villageDrawing.js): everything of the ship that stands still and has voxels under it, as parts
 * (render/villageKit.js) that char, burn away and fall with them.
 *
 * Its drawing is library parts (FEAT-491 stage 6a, WP-PLACEPARTS6): the shell (the lower hull's smooth skin, the
 * strakes of planking over it, copper, wales, paint, the ports lined, the rail capped), the stern (transom, galleries,
 * balusters, taffrail and its carving), the bow (the knee of the head, head rails, catheads, the hawse holes), the decks
 * (planks, beams, knees, pillars, stanchions, waterways, coamings, gratings, ladders, bulkheads, gangways), the fittings
 * (pin and fife rails, belaying pins and coils, channels and chainplates, bitts, galley, pumps, belfry, binnacle,
 * skylight), the gun deck's racks, shot, boxes and mess tables, the booms and chocks, the keel and the stem:
 *
 *   ships/parts/frigate/hull         what every seed draws alike: a piece a material ('parts:<material>', '.detail' its
 *                                    fine detail), its parts' triangles in the drawing's order; its entry's
 *                                    generator.drawing.parts the parts list in order (each part's name, material,
 *                                    detail; a run of its piece's triangles, or the kit's shape it is an instance of and
 *                                    its matrix, or one of her fittings' files and where: the lion, the launch)
 *   ships/parts/frigate/kit          the shapes the drawing repeats, a piece each (deck planks, beams, knees, pillars,
 *                                    stanchions, pins, coils, balusters, the partners, shot), about their own origins
 *   ships/parts/frigate/hull-<key>   a seed's (frigateHullId: the seed only; her layout is one): its carvings ('seed:<material>':
 *                                    the arms, crown, scrolls, finials, gallery roofs and cathead faces, lumps by the
 *                                    seed) and generator.drawing.tints, a part's tint each
 *
 * made by tools/authoring/makeFrigateParts.mjs from the code that drew them (this file at its REV, read from git;
 * --check). A seed no maker made a file for is drawn with the default seed's (warned once). Read when she is drawn
 * (render/frigate.js frigateParts, FrigateDrawing.fitParts; render/props.js filesReady waits for them).
 *
 * Kept here as numbers and shapes (what the sim and the other drawings read): hullPoint (her outer face at a station,
 * a height, a side: objects/shipObject.js lofts the library's frigate on it), the wet band along her waterline (drawn
 * by render/frigate.js with the sea's foam on it), the lower hull's frames (lowerHullGrid: the skin's grid, its seams
 * in its normals; src/files/rules/frigateSkin.json), gridGeo (a surface from a grid, render/frigate.js's sails). Her
 * shape for the sim (buoyancy, hits, decks, ports) is her layout's, src/vehicles/ship/frigateLayout.js: none of it read
 * from these files.
 *
 * What moves (the guns, their port lids, the capstan, the wheel, the rudder, the anchors) and the rig are
 * render/frigate.js's. Plain geometry (no DOM): it builds in node.
 */


const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const SIDES = [1, -1]; // port (+z), starboard (-z)
const clampN = (v, a, b) => (v < a ? a : v > b ? b : v);

/** A surface from a grid of points (rows × columns, [x, y, z]); quads where keep(i, j). */
export function gridGeo(rows, flip = false, keep = null) {
  const nr = rows.length;
  const nc = rows[0].length;
  const P = new Float32Array(nr * nc * 3);
  for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) P.set(rows[i][j], (i * nc + j) * 3);
  const idx = [];
  for (let i = 0; i < nr - 1; i++)
    for (let j = 0; j < nc - 1; j++) {
      if (keep && !keep(i, j)) continue;
      const a = i * nc + j, b = (i + 1) * nc + j, c = (i + 1) * nc + j + 1, d = i * nc + j + 1;
      if (flip) idx.push(a, c, b, a, d, c);
      else idx.push(a, b, c, a, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return idx.length ? clean(g) : null;
}

/** The point of the hull's outer face at station x, height y, side s (clamped to the stem and the transom). */
export function hullPoint(x, y, s, out = 0) {
  const xs = sternX(y);
  const xf = stemX(y);
  const cx = clampN(x, xs + 1e-4, xf);
  const b = halfBreadth(cx, y);
  return [cx, y, s * (b > 0 ? b + out : 0)];
}

/** The lowest height of the hull's section at station x (the keel's top, or up the stem or the sternpost at the ends). */
function bottomAt(x) {
  if (x > stemX(KEEL_Y)) {
    let lo = KEEL_Y, hi = 8;
    for (let k = 0; k < 30; k++) {
      const m = (lo + hi) / 2;
      if (stemX(m) < x) lo = m;
      else hi = m;
    }
    return hi;
  }
  if (x < sternX(KEEL_Y)) {
    let lo = KEEL_Y, hi = 8;
    for (let k = 0; k < 30; k++) {
      const m = (lo + hi) / 2;
      if (sternX(m) > x) lo = m;
      else hi = m;
    }
    return hi;
  }
  return KEEL_Y;
}

/**
 * The wet band along her waterline: a skin a few centimetres off her side from well under the water
 * up to most of a metre over it, dark where the sea washes her and fading out above (vertex colours
 * with alpha: [rows, alpha] WET_BAND), so her hull meets the sea instead of standing on it. On a sea
 * with waves its shader (render/frigate.js wetBandFoam) wets it by where the sea is now and lays the
 * foam along that line: deep enough for a trough's (a sea of Hs 1.7 m left her a metre of dry,
 * stepped bottom planking under a band that ended 0.4 m down, the foam on none of it).
 */
export const WET_BAND = [[-1.6, 0.4], [-0.4, 0.4], [0, 0.55], [0.22, 0.38], [0.45, 0.1], [0.9, 0]];
export function wetBandGeometry(stations = 64) {
  const pos = [], col = [], idx = [];
  const nr = WET_BAND.length;
  for (const s of SIDES) {
    const base = pos.length / 3;
    const x0 = sternX(0) - 0.6, x1 = stemX(0) + 0.6;
    for (let i = 0; i <= stations; i++) {
      const x = x0 + ((x1 - x0) * i) / stations;
      for (const [y, a] of WET_BAND) {
        pos.push(...hullPoint(x, y, s, 0.03));
        // (where she narrows to nothing at the ends: faded out)
        col.push(0.03, 0.035, 0.03, a);
      }
    }
    for (let i = 0; i < stations; i++)
      for (let r = 0; r < nr - 1; r++) {
        const a = base + i * nr + r, b = a + nr, c = b + 1, d = a + 1;
        if (s > 0) idx.push(a, b, c, a, c, d);
        else idx.push(a, c, b, a, d, c);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  g.computeVertexNormals(); // (lit: a wet sheen, render/frigate.js)
  return g;
}

/** The levels above the waterline the strakes run between (the ports' sills and heads, the wales and the paint's edges among them). */
const LEVELS = [0, 0.15, 0.55, 0.875, 1.2, 1.6, 2.0, 2.375, 2.75, 3.05, 3.4, 3.75, 4.1, 4.45, 4.8, 5.1, 5.35, 5.5, 5.85, 6.15, 6.45, 6.7, 6.98];
const BOTTOM_STRAKES = 17;


/** The stations along the hull: every ~0.35 m, and the edges of every port and the breaks. */
function stations(L) {
  const xs = new Set();
  const a = sternX(8.4) - 0.01;
  const b = stemX(8.4) + 0.01;
  for (let x = a; x < b; x += 0.35) xs.add(+x.toFixed(4));
  xs.add(+b.toFixed(4));
  for (const G of L.guns) for (const d of [-G.port.width / 2, G.port.width / 2]) xs.add(+(G.port.centre[0] + d).toFixed(4));
  xs.add(BREAKS.quarterdeck);
  xs.add(BREAKS.forecastle);
  return [...xs].sort((p, q) => p - q);
}

/** The y of strake boundary k at station x (girth strakes under the waterline, the levels over it, the last at the rail). */
function strakeY(x, k, bottom) {
  if (k <= BOTTOM_STRAKES) {
    const yb = Math.min(bottom, 0);
    if (yb >= 0) return 0;
    // by girth: the section's arc from the keel up to the waterline, divided evenly
    const n = 28;
    const pts = [];
    let S = 0;
    let prev = null;
    for (let i = 0; i <= n; i++) {
      const y = yb + ((0 - yb) * i) / n;
      const p = [y, halfBreadth(clampN(x, sternX(y) + 1e-4, stemX(y)), y)];
      if (prev) S += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
      pts.push([y, S]);
      prev = p;
    }
    // (a little narrower towards the keel: the garboards wide, the bilge strakes narrower)
    const f = Math.pow(k / BOTTOM_STRAKES, 1.08);
    const want = f * S;
    for (let i = 1; i < pts.length; i++)
      if (pts[i][1] >= want) {
        const t = (want - pts[i - 1][1]) / Math.max(1e-9, pts[i][1] - pts[i - 1][1]);
        return pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t;
      }
    return 0;
  }
  const j = k - BOTTOM_STRAKES;
  return j < LEVELS.length ? Math.min(LEVELS[j], railY(x)) : railY(x);
}
const NSTRAKES = BOTTOM_STRAKES + LEVELS.length; // boundaries 0..NSTRAKES: strakes 0..NSTRAKES-1

/** The strake boundary the lower hull's skin runs up to (src/files/rules/frigateSkin.json top: one of the levels). */
export const SKIN_TOP = (() => {
  const j = LEVELS.indexOf(SKIN.top);
  if (j < 0) throw new Error(`frigateSkin.json top ${SKIN.top}: not a strake seam (${LEVELS.join(', ')})`);
  return BOTTOM_STRAKES + j;
})();

/** The lower hull's frames: from the transom to the stem at its top, every SKIN.stations.step m, closer within endLength m of either end (where she rounds in). */
function skinStations() {
  const T = SKIN.stations;
  const a = sternX(SKIN.top) - 0.01;
  const b = stemX(SKIN.top) + 0.01;
  const xs = [a];
  for (let x = a; x < b - 1e-6; ) {
    x = Math.min(b, x + (x - a < T.endLength || b - x < T.endLength ? T.ends : T.step));
    xs.push(+x.toFixed(4));
  }
  return xs;
}

/** The stations (by default the shell's) and the strake boundaries' heights at each (Y[i][k], k 0..NSTRAKES). */
function strakeGrid(L, xs = stations(L)) {
  const bottoms = xs.map(bottomAt);
  const Y = xs.map((x, i) => Array.from({ length: NSTRAKES + 1 }, (_, k) => strakeY(x, k, bottoms[i])));
  return { xs, Y };
}

/**
 * The lower hull on side s (AAA-13 (1)): one surface lofted on her frames from the keel up to the strake
 * boundary SKIN_TOP, every vertex on the hull's face (no set-in plank edges: no step where a trough bares
 * her), its normals smooth across it but leaned at each seam as a plank's rounded edge (the planking lines
 * as shading, not geometry; src/files/rules/frigateSkin.json). { xs, rows: [station][column] [x, y, z],
 * normals: likewise, cols: per column { k: the strake, seam: -1 | 0 | 1 }, bounds: the column of each strake
 * boundary k (0..SKIN_TOP) }.
 */
export function lowerHullGrid(L, s = 1, grid = strakeGrid(L, skinStations())) {
  const { xs, Y } = grid;
  const S = SKIN.seam;
  const n = Math.max(1, SKIN.rows);
  // a station's column heights (the same pattern at every station: a grid)
  const colsAt = (i) => {
    const out = [];
    for (let k = 0; k < SKIN_TOP; k++) {
      const y0 = Y[i][k];
      const y1 = Y[i][k + 1];
      const d = Math.min(S.half, Math.max(0, y1 - y0) * S.share);
      if (k === 0) out.push({ y: y0, k, seam: 0, bound: 0 });
      else out.push({ y: y0 + d / 3, k, seam: -1 }, { y: y0 + d, k, seam: 0 });
      for (let r = 1; r < n; r++) out.push({ y: y0 + ((y1 - y0) * r) / n, k, seam: 0 });
      if (k === SKIN_TOP - 1) out.push({ y: y1, k, seam: 0, bound: k + 1 });
      else out.push({ y: y1 - d, k, seam: 0 }, { y: y1 - d / 3, k, seam: 1, bound: k + 1 });
    }
    return out;
  };
  const meta = colsAt(Math.floor(xs.length / 2));
  const bounds = [];
  meta.forEach((c, j) => {
    if (c.bound != null) bounds[c.bound] = j;
  });
  const rows = xs.map((x, i) => colsAt(i).map((c) => hullPoint(x, c.y, s)));
  // smooth normals over the whole side (one indexed grid), then each seam's rows leaned
  const nr = rows.length;
  const nc = meta.length;
  const P = new Float32Array(nr * nc * 3);
  for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) P.set(rows[i][j], (i * nc + j) * 3);
  const idx = [];
  for (let i = 0; i < nr - 1; i++)
    for (let j = 0; j < nc - 1; j++) {
      const a = i * nc + j, b = (i + 1) * nc + j, c = (i + 1) * nc + j + 1, d = i * nc + j + 1;
      if (s < 0) idx.push(a, c, b, a, d, c);
      else idx.push(a, b, c, a, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const N = g.attributes.normal.array;
  const normals = [];
  const t = V();
  const nv = V();
  for (let i = 0; i < nr; i++) {
    const row = [];
    for (let j = 0; j < nc; j++) {
      const o = (i * nc + j) * 3;
      nv.set(N[o], N[o + 1], N[o + 2]);
      // (where her strakes run into the stem or the sternpost, a point with no area round it: out from her side)
      if (nv.lengthSq() < 0.25) nv.set(0, 0, s);
      const lean = meta[j].seam;
      if (lean && j > 0 && j < nc - 1) {
        const p = rows[i][j + 1], q = rows[i][j - 1];
        t.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
        if (t.lengthSq() > 1e-10) nv.addScaledVector(t.normalize(), lean * S.tilt);
      }
      nv.normalize();
      row.push([nv.x, nv.y, nv.z]);
    }
    normals.push(row);
  }
  g.dispose();
  return { xs, rows, normals, cols: meta, bounds };
}

// ------------------------------------------------------------------ her hull from its files

/** The parameters her hull's drawing is made from: the seed (its tints and its carvings' lumps; her layout is one). */
export const hullDrawn = (p = {}) => ({ seed: p.seed ?? 1 });
/** Her hull's seed file for a placement's parameters (its prop's params). */
export const frigateHullId = (params) => placePartsId('hull', hullDrawn(params));
/** The default seed's file (drawn for a seed no maker made one for). */
const DEFAULT_ID = frigateHullId({});
const WARNED = new Set();

/**
 * Her hull's files for a placement's parameters: { F: the shared file's { shapes, drawing }, K: the kit's, O: the seed's,
 * id } once read, else null (their reading started). A seed with no file: the default seed's.
 */
export function frigateHullFiles(params) {
  const F = placeParts(FRIGATE_HULL), K = placeParts(FRIGATE_KIT);
  let id = frigateHullId(params);
  let O = placeParts(id);
  if (O && !O.drawing && id !== DEFAULT_ID) {
    if (!WARNED.has(id)) console.warn(`frigate: no hull file for seed ${hullDrawn(params).seed} (${id}): drawn with the default seed's; node tools/authoring/makeFrigateParts.mjs`);
    WARNED.add(id);
    id = DEFAULT_ID;
    O = placeParts(id);
  }
  return F && K && O ? { F, K, O, id } : null;
}

/** A promise, when her hull's files for these parameters are read (or known not to be there). */
export function loadFrigateHull(params) {
  const id = frigateHullId(params);
  return Promise.all([loadPlaceParts(FRIGATE_HULL), loadPlaceParts(FRIGATE_KIT), loadPlaceParts(id)]).then(() => (placeParts(id)?.drawing || id === DEFAULT_ID ? null : loadPlaceParts(DEFAULT_ID)));
}

/**
 * The frigate's hull as parts (render/villageKit.js Parts) from its files, for a seed; P: her fittings' shapes from
 * their files (render/frigate.js frigateParts: the lion and the launch, parts of the hull; none: built without them).
 * → Parts; null while its files are being read (asked for); no parts (warned) where no maker made them.
 */
export function buildFrigateHull(seed = 1, P = null) {
  const H = frigateHullFiles({ seed });
  if (!H) return null;
  if (!H.F.drawing || !H.O.drawing || !H.K.shapes.size) {
    if (!WARNED.has(FRIGATE_HULL)) console.warn(`frigate: no hull files (${FRIGATE_HULL}, ${FRIGATE_KIT}, ${H.id}): node tools/authoring/makeFrigateParts.mjs`);
    WARNED.add(FRIGATE_HULL);
    return new Parts(seed);
  }
  return hullParts(H.F, H.K, H.O, P);
}

/**
 * The hull's parts from its files: in the drawing's order, each part a run of its material's piece's triangles (the
 * shared file's 'parts:<material>[.detail]', a seed's carving its file's 'seed:…'), an instance of a kit shape (the
 * kit's piece of its name, its matrix the drawing's), or a fitting's file laid where the drawing says (the lion, the launch's regions: P's); its
 * name, material and detail the drawing's, its tint the seed's.
 */
export function hullParts(F, K, O, P = null) {
  const B = new Parts(1);
  const T = O.drawing.tints;
  const at = new Map(); // piece → its triangles taken so far
  const run = (S, name, n) => {
    const g = drawnPiece(S.get(name), { plain: true });
    if (!g) return null;
    const t0 = at.get(name) ?? 0;
    at.set(name, t0 + n);
    const part = new THREE.BufferGeometry();
    for (const a of ['position', 'normal']) part.setAttribute(a, new THREE.BufferAttribute(g.attributes[a].array.slice(t0 * 9, (t0 + n) * 9), 3));
    return part;
  };
  F.drawing.parts.forEach((q, i) => {
    if (q.from === 'lion') {
      if (P) B.piece(q.key, P.lion.clone().translate(...q.at), { name: q.name });
      return;
    }
    if (q.from === 'launch') {
      if (P) for (const r of P.launch) B.piece(r.key, r.geo.clone().translate(...q.at), { name: `launch: ${r.name.toLowerCase()}`, tint: r.tint, detail: r.detail });
      return;
    }
    const o = { tint: T[i], detail: !!q.detail, name: q.name };
    if (q.inst) {
      B.inst(q.inst, () => drawnPiece(K.shapes.get(q.inst), { plain: true }), q.key, new THREE.Matrix4().fromArray(q.m), o);
      return;
    }
    const p = B.part(q.key, o);
    if (q.tris) p.add(run(q.seed ? O.shapes : F.shapes, `${q.seed ? 'seed' : 'parts'}:${q.key}${q.detail ? '.detail' : ''}`, q.tris));
  });
  return B;
}
// ------------------------------------------------------------------ her rig from its files

/**
 * Her rig's files (FEAT-491 stage 6b, WP-PLACEPARTS8; tools/authoring/makeFrigateRig.mjs): { R: the rig's { shapes,
 * drawing } (her masts, tops, crosstrees, caps, bowsprit and jib boom: a piece a material, 'rig:<material>', its parts'
 * triangles in the drawing's order; a mast's stump, 'stump:<mast>'), K: the rig kit's (a yard, a block, a deadeye, an
 * oar, a shot hole, stove-in planking: a piece a shape) } once read, else null (their reading started). The same for
 * every seed (a seed's tints are its own: render/frigate.js FrigateDrawing.addRig).
 */
export function frigateRigFiles() {
  const R = placeParts(FRIGATE_RIG), K = placeParts(FRIGATE_RIG_KIT);
  return R && K ? { R, K } : null;
}
/** A promise, when her rig's files are read (or known not to be there). */
export const loadFrigateRig = () => Promise.all([loadPlaceParts(FRIGATE_RIG), loadPlaceParts(FRIGATE_RIG_KIT)]);

/**
 * A shape of her rig kit as the code drew it, a geometry of its own (null while the kit is being read, or if it has
 * no such piece): unindexed; position and normal (colours: its painted vertex colours too, a shot hole's).
 */
export function rigKitShape(name, { colours = false } = {}) {
  const K = placeParts(FRIGATE_RIG_KIT);
  const g0 = K?.shapes.get(name);
  if (!g0) return null;
  const g = drawnPiece(g0, colours ? { uv: false } : { plain: true });
  const out = g.index ? g.toNonIndexed() : g.clone();
  out.userData = {};
  return out;
}
