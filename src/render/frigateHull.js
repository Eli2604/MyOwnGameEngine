import * as THREE from 'three';
import { Parts, clean, box, boxMinMax, beam, rod, lathe, hoop, ring, lump, merge, mat4, tint } from './villageKit.js';
import { halfBreadth, innerHalf, railY, sternX, stemX, DECK_Y, BREAKS, DECK_THICK, BEAM_DEPTH, KEEL_Y, KEEL_DEPTH, HULL, inOutline } from '../vehicles/ship/frigateLayout.js';
import SKIN from '../files/rules/frigateSkin.json' with { type: 'json' };

/**
 * The frigate's hull modelled (src/vehicles/ship/frigateLayout.js; drawn over its voxels by
 * render/frigate.js through render/villageDrawing.js): everything of the ship that stands still
 * and has voxels under it, as parts (render/villageKit.js) that char, burn away and fall with them.
 *
 *  - the shell: strakes of planking lofted on the layout's half-breadths (girth strakes under the
 *    waterline, level ones above it, so the gunports' sills and heads are strake seams), butted
 *    every ~6 m, each plank a part; from the keel up to the main wale one smooth skin lofted on
 *    her frames instead (lowerHull: no stepped edge where a trough bares her bottom; its seams in
 *    its normals; src/files/rules/frigateSkin.json); copper sheathing below the waterline, the black wales and
 *    upper works, the ochre band along the gun deck's ports; its inboard face red ochre, the ports
 *    lined, the rail capped;
 *  - the stern: a rounded transom over the counter, the gallery of the great cabin (windows,
 *    balcony, balusters), quarter galleries, the carved taffrail; the bow: the knee of the head
 *    (cutwater), the head rails, a gilded lion for a figurehead, catheads, the hawse holes;
 *  - the decks: planks (instanced, staggered butts, pitch in the seams), the beams and hanging knees
 *    under them, stanchions, waterways, coamings, gratings, companion ladders, the break's
 *    bulkhead and rails, the gangways and their rails;
 *  - fittings: pin rails and fife rails with their belaying pins and coils, channels and
 *    chainplates, the riding bitts, the galley stove and its chimney, the pumps, the belfry, the
 *    binnacle and the skylight; on the gun deck the shot racks and their balls, cartridge boxes,
 *    rammers and sponges on their hooks, match tubs, mess tables; the launch on the booms.
 *
 * What moves (the guns, their port lids, the capstan, the wheel, the rudder, the anchors) and the
 * rig are render/frigate.js's. Plain geometry (no DOM): it builds in node.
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

/** The paint of a strake by its height (the layout's bands). */
function paintAt(y) {
  for (const b of HULL.paint) if (y >= b.y0 && y < b.y1) return b.paint;
  return 'black';
}
const PAINT_KEY = { copper: 'shipCopper', black: 'shipBlack', ochre: 'shipOchre', ochreDark: 'shipOchreDark', red: 'shipRed' };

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

/** The ports on side s: [{ x0, x1, y0, y1 }]. */
function portsOn(L, s) {
  return L.guns.filter((G) => Math.sign(G.port.centre[2]) === s).map((G) => ({ x0: G.port.centre[0] - G.port.width / 2, x1: G.port.centre[0] + G.port.width / 2, y0: G.port.sill, y1: G.port.head, gun: G.id }));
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

/** The strake's paint (its middle's height amidships, as the shell's strakes have it). */
function strakePaint(Y, k) {
  const m = Y[Math.floor(Y.length / 2)];
  return PAINT_KEY[paintAt((m[k] + m[k + 1]) / 2)];
}

/** The lower hull's skin as parts: panels of the grid (sharing their edges' vertices and normals), by paint. */
function lowerHull(B, L, grid) {
  const R = B.R;
  const { Y } = grid;
  const P = SKIN.panel;
  // the bands across: every P.strakes strakes, and where the paint changes
  const cuts = [0];
  for (let k = 1; k < SKIN_TOP; k++) if (k % P.strakes === 0 || strakePaint(Y, k) !== strakePaint(Y, k - 1)) cuts.push(k);
  cuts.push(SKIN_TOP);
  for (const s of SIDES) {
    const G = lowerHullGrid(L, s, grid);
    const { xs, rows, normals, bounds } = G;
    for (let b = 0; b < cuts.length - 1; b++) {
      const c0 = bounds[cuts[b]];
      const c1 = bounds[cuts[b + 1]];
      const mat = strakePaint(Y, cuts[b]);
      // the panels along: every P.length m, staggered band to band
      const off = ((b * 1.3) % P.length) - P.length / 2;
      const ends = [0];
      for (let i = 1; i < xs.length - 1; i++) if (Math.floor((xs[i] - off) / P.length) !== Math.floor((xs[i - 1] - off) / P.length)) ends.push(i);
      ends.push(xs.length - 1);
      for (let e = 0; e < ends.length - 1; e++) {
        const i0 = ends[e];
        const i1 = ends[e + 1];
        const nc = c1 - c0 + 1;
        const pos = [];
        const nor = [];
        for (let i = i0; i <= i1; i++)
          for (let j = c0; j <= c1; j++) {
            pos.push(...rows[i][j]);
            nor.push(...normals[i][j]);
          }
        const idx = [];
        const at = (i, j) => rows[i0 + i][c0 + j];
        for (let i = 0; i < i1 - i0; i++)
          for (let j = 0; j < nc - 1; j++) {
            // (no quad where the strakes have run out: none of area)
            const a = at(i, j), bq = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
            const area = triArea(a, bq, c) + triArea(a, c, d);
            if (area < 1e-7) continue;
            const A = i * nc + j, Bq = (i + 1) * nc + j, C = (i + 1) * nc + j + 1, D = i * nc + j + 1;
            if (s < 0) idx.push(A, C, Bq, A, D, C);
            else idx.push(A, Bq, C, A, C, D);
          }
        if (!idx.length) continue;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        g.setIndex(idx);
        B.piece(mat, clean(g), { tint: tint(R, SKIN.tint[0], SKIN.tint[1]), name: 'lower hull' });
      }
    }
  }
}
const triArea = (a, b, c) => {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
};

// ------------------------------------------------------------------ the shell

function shell(B, L) {
  const R = B.R;
  const grid = strakeGrid(L);
  const { xs, Y } = grid;
  // under the main wale: one smooth skin (lowerHull); over it the planks, a part each
  lowerHull(B, L, strakeGrid(L, skinStations()));
  for (const s of SIDES) {
    const ports = portsOn(L, s);
    const cut = (x0, x1, y0, y1) => ports.some((p) => (x0 + x1) / 2 > p.x0 && (x0 + x1) / 2 < p.x1 && (y0 + y1) / 2 > p.y0 && (y0 + y1) / 2 < p.y1);
    for (let k = SKIN_TOP; k < NSTRAKES; k++) {
      // the butts: every ~6.2 m, staggered strake to strake
      const off = ((k * 2.3) % 6.2) - 3.1;
      const butts = [0];
      for (let i = 1; i < xs.length - 1; i++) if (Math.floor((xs[i] - off) / 6.2) !== Math.floor((xs[i - 1] - off) / 6.2)) butts.push(i);
      butts.push(xs.length - 1);
      const midY = (Y[Math.floor(xs.length / 2)][k] + Y[Math.floor(xs.length / 2)][k + 1]) / 2;
      const mat = PAINT_KEY[paintAt(midY)];
      for (let b = 0; b < butts.length - 1; b++) {
        const i0 = butts[b];
        const i1 = butts[b + 1];
        const rows = [];
        let span = 0;
        for (let i = i0; i <= i1; i++) {
          const y0 = Y[i][k];
          const y1 = Y[i][k + 1];
          span = Math.max(span, y1 - y0);
          // across the plank: its edges set in a little (the seam), its face proud
          const d = Math.min(0.02, (y1 - y0) * 0.2);
          const pa = hullPoint(xs[i], y0, s, -0.012);
          const pb = hullPoint(xs[i], y0 + d, s);
          const pc = hullPoint(xs[i], y1 - d, s);
          const pd = hullPoint(xs[i], y1, s, -0.012);
          rows.push([pa, pb, pc, pd]);
        }
        if (span < 0.005) continue;
        const keep = (i, j) => !cut(xs[i0 + i], xs[i0 + i + 1], Y[i0 + i][k], Y[i0 + i][k + 1]);
        const geo = gridGeo(rows, s < 0, keep);
        if (!geo) continue;
        B.piece(mat, geo, { tint: tint(R, mat === 'shipCopper' ? 0.05 : 0.06, 0.02), name: `strake ${k}` });
      }
    }
    // the wales: thick strakes standing out of the planking, their edges bevelled
    for (const W of HULL.wales) {
      const rows = [];
      const xa = Math.max(sternX(W.y1), xs[0]);
      for (const x of xs) {
        if (x < xa - 0.01) continue;
        const b0 = halfBreadth(clampN(x, sternX(W.y0) + 1e-4, stemX(W.y0)), W.y0);
        if (b0 < 0.3) continue;
        rows.push([hullPoint(x, W.y0, s), hullPoint(x, W.y0 + 0.03, s, W.out), hullPoint(x, W.y1 - 0.03, s, W.out), hullPoint(x, W.y1, s)]);
      }
      // (in lengths, each a part)
      for (let a = 0; a < rows.length - 1; a += 16) {
        const geo = gridGeo(rows.slice(a, Math.min(rows.length, a + 17)), s < 0);
        if (geo) B.piece('shipBlack', geo, { tint: tint(R, 0.04, 0.01), name: W.id });
      }
    }
    // the inboard face (the ceiling and the bulwarks inside: red ochre), from the gun deck up to the rail; the ports cut through
    const inner = (x, y) => {
      const cx = clampN(x, sternX(y) + HULL.frame + 0.02, stemX(y));
      return [cx, y, s * Math.max(0, halfBreadth(cx, y) - HULL.frame)];
    };
    const lv = [DECK_Y.gun - DECK_THICK, ...LEVELS.filter((y) => y > DECK_Y.gun - DECK_THICK)];
    const xsIn = xs.filter((x) => x > sternX(lv[0]) + HULL.frame && x < stemX(lv[0]) - 0.1);
    for (let a = 0; a < xsIn.length - 1; a += 14) {
      const seg = xsIn.slice(a, Math.min(xsIn.length, a + 15));
      for (let k = 0; k < lv.length; k++) {
        const rows = seg.map((x) => {
          const y0 = Math.min(lv[k], railY(x));
          const y1 = k + 1 < lv.length ? Math.min(lv[k + 1], railY(x)) : railY(x);
          return [inner(x, y0), inner(x, y1)];
        });
        const keep = (i) => !cut(seg[i], seg[i + 1], rows[i][0][1], rows[i][1][1]);
        const geo = gridGeo(rows, s > 0, keep);
        if (geo) B.piece('shipRed', geo, { tint: tint(R, 0.03, 0.01), name: 'inboard' });
      }
    }
    // the ports' linings (the opening through the side, red) and their frames outside
    for (const p of ports) {
      const geos = [];
      const corner = (x, y, o) => (o ? hullPoint(x, y, s, 0.005) : inner(x, y));
      const quad = (a, b, c, d) => gridGeo([[a, d], [b, c]], s < 0);
      geos.push(quad(corner(p.x0, p.y0, 1), corner(p.x1, p.y0, 1), corner(p.x1, p.y0, 0), corner(p.x0, p.y0, 0))); // sill
      geos.push(quad(corner(p.x1, p.y1, 1), corner(p.x0, p.y1, 1), corner(p.x0, p.y1, 0), corner(p.x1, p.y1, 0))); // head
      geos.push(quad(corner(p.x0, p.y1, 1), corner(p.x0, p.y0, 1), corner(p.x0, p.y0, 0), corner(p.x0, p.y1, 0)));
      geos.push(quad(corner(p.x1, p.y0, 1), corner(p.x1, p.y1, 1), corner(p.x1, p.y1, 0), corner(p.x1, p.y0, 0)));
      // (both windings: seen from inside or out)
      const all = geos.filter(Boolean);
      B.piece('shipRed', merge([...all, ...all.map((g) => flipGeo(g))]), { tint: tint(R, 0.03, 0.01), name: 'port lining' });
    }
    // the rail's cap along the top of the side, from the taffrail to the bow
    const cap = [];
    for (const x of xs) {
      const y = railY(x);
      if (x < sternX(y) + 0.05 || x > stemX(y) - 0.4) continue;
      const o = hullPoint(x, y, s, 0.04);
      const i = inner(x, y);
      i[2] -= s * 0.04;
      cap.push([[o[0], y - 0.06, o[2]], [o[0], y + 0.07, o[2]], [i[0], y + 0.07, i[2]], [i[0], y - 0.06, i[2]]]);
    }
    for (let a = 0; a < cap.length - 1; a += 16) B.piece('shipOak', gridGeo(cap.slice(a, a + 17), s < 0), { tint: tint(R, 0.04, 0.01), name: 'rail cap' });
  }
}

/** The same triangles facing the other way. */
function flipGeo(g) {
  const h = g.clone();
  const P = h.attributes.position.array;
  const N = h.attributes.normal.array;
  for (let t = 0; t < P.length; t += 9)
    for (let k = 0; k < 3; k++) {
      const tmp = P[t + 3 + k];
      P[t + 3 + k] = P[t + 6 + k];
      P[t + 6 + k] = tmp;
      const tn = N[t + 3 + k];
      N[t + 3 + k] = N[t + 6 + k];
      N[t + 6 + k] = tn;
    }
  for (let k = 0; k < N.length; k++) N[k] = -N[k];
  return h;
}

// ------------------------------------------------------------------ the stern

function stern(B, L) {
  const R = B.R;
  // the transom: from where the counter starts (the stern still wide enough) up to the taffrail;
  // rounded aft in plan, its panels by height (black counter, blue panels with the gallery's
  // windows, the taffrail's carving)
  const y0 = -0.9;
  const yTop = railY(sternX(8));
  const ys = [];
  for (let y = y0; y < yTop; y += 0.2) ys.push(y);
  ys.push(yTop);
  const nz = 18;
  const at = (y, u) => {
    const xs = sternX(y);
    const b = halfBreadth(xs + 1e-4, y);
    const z = b * (u * 2 - 1);
    return [xs - 0.28 * (1 - (z / Math.max(b, 1e-3)) ** 2) * smooth01((y - y0) / 2), y, z];
  };
  const win = { y0: 4.35, y1: 5.45 };
  const band = (ya, yb, mat, keep = null) => {
    const rows = [];
    for (const y of ys.filter((y) => y >= ya - 1e-6 && y <= yb + 1e-6)) rows.push(Array.from({ length: nz + 1 }, (_, j) => at(y, j / nz)));
    if (rows.length < 2) return;
    const g = gridGeo(rows, true, keep);
    if (g) B.piece(mat, g, { tint: tint(R, 0.03, 0.01), name: 'transom' });
  };
  ys.push(win.y0, win.y1, 1.2, 3.05);
  ys.sort((a, b) => a - b);
  band(y0, 1.2, 'shipBlack');
  band(1.2, 3.05, 'shipOchre');
  band(3.05, win.y0, 'shipBlue');
  band(win.y1, yTop, 'shipBlue');
  // the inside of the transom (the cabin's after wall, red)
  {
    const rows = [];
    for (const y of ys.filter((y) => y >= DECK_Y.upper - 0.01 && y <= yTop)) rows.push(Array.from({ length: nz + 1 }, (_, j) => { const p = at(y, j / nz); return [p[0] + HULL.frame, y, p[2] * 0.95]; }));
    const keep = (i) => !(rows[i][0][1] >= win.y0 - 1e-3 && rows[i + 1][0][1] <= win.y1 + 1e-3);
    const g = gridGeo(rows, false, keep);
    if (g) B.piece('shipRed', g, { name: 'transom inside' });
  }
  // the gallery's windows: lights between gilt mullions, a sill and a cornice
  const nW = 7;
  const bW = halfBreadth(sternX(5) + 1e-4, 5) * 0.86;
  for (let k = 0; k <= nW; k++) {
    const u = 0.5 + ((k / nW) * 2 - 1) * (bW / halfBreadth(sternX(5) + 1e-4, 5)) * 0.5;
    const a = at(win.y0, u);
    const b = at(win.y1, u);
    B.piece('shipGilt', beam(a, b, 0.12, 0.12, 0.02), { name: 'mullion' });
  }
  for (let k = 0; k < nW; k++) {
    const u0 = 0.5 + (((k + 0.08) / nW) * 2 - 1) * (bW / halfBreadth(sternX(5) + 1e-4, 5)) * 0.5;
    const u1 = 0.5 + (((k + 0.92) / nW) * 2 - 1) * (bW / halfBreadth(sternX(5) + 1e-4, 5)) * 0.5;
    const rows = [];
    for (const y of [win.y0 + 0.05, (win.y0 + win.y1) / 2, win.y1 - 0.05]) rows.push([at(y, u0), at(y, (u0 + u1) / 2), at(y, u1)].map((p) => [p[0] + 0.04, p[1], p[2]]));
    B.piece('shipCabinGlass', gridGeo(rows, true), { name: 'stern light' });
    // (the glazing bars)
    const m = at((win.y0 + win.y1) / 2, u0);
    const n = at((win.y0 + win.y1) / 2, u1);
    B.piece('shipGilt', beam([m[0] - 0.01, m[1], m[2]], [n[0] - 0.01, n[1], n[2]], 0.025, 0.025, 0.004), { detail: true });
  }
  // the panels between them and over the windows' edges (where the band left the opening's sides)
  for (const u of [0.04, 0.96]) {
    const rows = [];
    for (const y of [win.y0, win.y1]) {
      const edge = 0.5 + (u < 0.5 ? -1 : 1) * (bW / halfBreadth(sternX(5) + 1e-4, 5)) * 0.5;
      rows.push(u < 0.5 ? [at(y, 0), at(y, edge)] : [at(y, edge), at(y, 1)]);
    }
    B.piece('shipBlue', gridGeo(rows, true), { name: 'transom side' });
  }
  // the balcony (the stern walk) under the windows: its floor, balusters, a rail; a cornice over the windows
  const walk = [];
  const nb = 26;
  for (let k = 0; k <= nb; k++) {
    const u = k / nb;
    const p = at(win.y0 - 0.25, u);
    walk.push([[p[0] + 0.05, p[1], p[2] * 0.98], [p[0] - 0.7, p[1], p[2] * 0.92]]);
  }
  const floor = gridGeo(walk, false);
  B.piece('shipOak', merge([floor, flipGeo(floor)]), { name: 'stern walk' });
  const railPts = walk.map((r) => [r[1][0], win.y0 + 0.65, r[1][2]]);
  for (let k = 0; k < railPts.length - 1; k++) B.piece('shipGilt', beam(railPts[k], railPts[k + 1], 0.07, 0.06, 0.01), { name: 'stern walk rail' });
  for (let k = 0; k <= nb; k += 1) {
    const p = walk[k][1];
    B.inst('baluster', () => lathe([[0.03, 0], [0.045, 0.06], [0.025, 0.2], [0.05, 0.36], [0.03, 0.5], [0.04, 0.62], [0.03, 0.65]], 8), 'shipGilt', mat4(p[0] + 0.03, p[1], p[2]), { detail: true });
  }
  const corn = [];
  for (let k = 0; k <= nb; k++) {
    const p = at(win.y1 + 0.1, k / nb);
    corn.push([[p[0] + 0.02, p[1] - 0.12, p[2]], [p[0] - 0.35, p[1], p[2] * 0.97], [p[0] + 0.02, p[1] + 0.12, p[2]]]);
  }
  B.piece('shipGilt', gridGeo(corn, true), { name: 'cornice' });
  // a gilt moulding along the top of the counter and round the panels
  for (const y of [1.2, 3.05, 6.2]) {
    const pts = Array.from({ length: 19 }, (_, j) => at(y, j / 18));
    for (let k = 0; k < pts.length - 1; k++) B.piece('shipGilt', beam([pts[k][0] - 0.03, y, pts[k][2]], [pts[k + 1][0] - 0.03, y, pts[k + 1][2]], 0.06, 0.06, 0.012), { detail: true });
  }
  // the taffrail's crown: an arched carved panel over the transom with the arms of Spain (gilt)
  const tx = sternX(yTop) - 0.1;
  const crown = [];
  for (let k = 0; k <= 16; k++) {
    const u = k / 16;
    const z = (u * 2 - 1) * 2.4;
    const y = yTop + 0.55 * Math.sqrt(Math.max(0, 1 - (u * 2 - 1) ** 2));
    crown.push([[tx, yTop - 0.02, z], [tx, y, z]]);
  }
  const cg = gridGeo(crown, true);
  B.piece('shipBlue', merge([cg, flipGeo(cg)]), { name: 'taffrail' });
  B.piece('shipGilt', lump(0.32, [0.25, 1.15, 0.85], 0.12, R, 1).translate(tx - 0.07, yTop + 0.28, 0), { name: 'arms' });
  B.piece('shipGilt', lump(0.18, [0.35, 0.5, 1], 0.2, R, 1).translate(tx - 0.08, yTop + 0.68, 0), { detail: true, name: 'crown' });
  for (const s of SIDES) B.piece('shipGilt', lump(0.2, [0.4, 1.6, 0.6], 0.25, R, 1).translate(tx - 0.06, yTop + 0.1, s * 1.6), { detail: true, name: 'scroll' });
  // the quarter galleries: a box on each quarter at the cabin's level, windows, a finial under it
  for (const s of SIDES) {
    const x0 = -21.7, x1 = -19.5;
    const ya = 3.85, yb = 6.05;
    const bz = (x, y) => halfBreadth(clampN(x, sternX(y) + 0.05, 30), y);
    const out = 0.6;
    const rows = [];
    for (let k = 0; k <= 8; k++) {
      const x = x0 + ((x1 - x0) * k) / 8;
      const bulge = out * Math.sin((k / 8) * Math.PI) ** 0.5;
      rows.push([[x, ya, s * bz(x, ya)], [x, ya + 0.2, s * (bz(x, ya) + bulge * 0.8)], [x, yb - 0.2, s * (bz(x, yb) + bulge)], [x, yb, s * bz(x, yb)]]);
    }
    B.piece('shipBlue', gridGeo(rows, s < 0), { name: 'quarter gallery' });
    for (let k = 1; k <= 3; k++) {
      const x = x0 + ((x1 - x0) * (k + 0.5)) / 5;
      const z = s * (bz(x, 5) + out * 0.98);
      B.piece('shipCabinGlass', box(0.4, 0.75, 0.02, x, 4.95, z), { name: 'gallery light' });
      B.piece('shipGilt', box(0.06, 0.85, 0.04, x - 0.23, 4.95, z), { detail: true });
    }
    B.piece('shipGilt', lump(0.28, [1, 1.6, 1], 0.2, R, 1).translate((x0 + x1) / 2, ya - 0.35, s * (bz((x0 + x1) / 2, ya) + 0.2)), { name: 'finial' });
    B.piece('shipBlack', lump(0.6, [1.9, 0.45, 0.7], 0.08, R, 1).translate((x0 + x1) / 2, yb + 0.1, s * (bz((x0 + x1) / 2, yb) + 0.25)), { name: 'gallery roof' });
  }
}
const smooth01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// ------------------------------------------------------------------ the bow

function bow(B, L) {
  const R = B.R;
  // the knee of the head: a fin forward of the stem from under the water up to the figurehead
  const prof = [];
  for (let y = -1.4; y <= 5.3; y += 0.25) prof.push([stemX(y) - 0.15, stemX(y) + 2.7 * smooth01((y + 1.4) / 6.2) ** 1.4 + 0.12, y]);
  const rows = [];
  for (const [xa, xb, y] of prof) rows.push([[xa, y, 0.17], [xb, y, 0.15], [xb, y, -0.15], [xa, y, -0.17]]);
  B.piece('shipBlack', gridGeo(rows, false), { name: 'knee of the head' });
  // its fore edge, the cheeks along it (gilt)
  for (let k = 0; k < prof.length - 1; k++) B.piece('shipGilt', rod([prof[k][1], prof[k][2], 0], [prof[k + 1][1], prof[k + 1][2], 0], 0.09, 0.09, 6), { detail: true });
  const top = prof[prof.length - 1];
  // the figurehead: a crowned lion rampant, gilt, leaping forward off the knee
  const fx = top[1] - 0.1;
  const fy = top[2] + 0.1;
  // (its file's: ships/parts/figurehead, its mount on the knee's top; render/frigate.js frigateParts)
  if (B.P) B.piece('shipGilt', B.P.lion.clone().translate(fx, fy, 0), { name: 'figurehead' });
  // the head rails: from behind the figurehead sweeping aft and up to the bows, the head timbers between them
  for (const s of SIDES) {
    for (let r = 0; r < 2; r++) {
      const pts = [];
      for (let k = 0; k <= 10; k++) {
        const t = k / 10;
        const x = top[1] - 0.3 - t * (top[1] - 0.3 - 20.4);
        const y = top[2] - 0.15 - r * 0.55 + Math.sin(t * Math.PI * 0.5) * (1.6 - r * 0.25);
        const z = s * (0.18 + t * t * Math.max(0.2, halfBreadth(clampN(x, 0, stemX(y) - 0.01), y) - 0.18));
        pts.push([x, y, z]);
      }
      for (let k = 0; k < pts.length - 1; k++) B.piece('shipOchre', rod(pts[k], pts[k + 1], 0.07, 0.07, 6), { name: 'head rail' });
      if (r === 0) for (let k = 2; k < 9; k += 2) B.piece('shipBlack', rod([pts[k][0], pts[k][1] - 0.6, pts[k][2] * 0.95], pts[k], 0.05, 0.05, 5), { detail: true });
    }
  }
  // the head's grating between the rails (a platform forward of the stem)
  const gp = [];
  for (let k = 0; k <= 6; k++) {
    const x = stemX(4.4) + (k / 6) * 1.8;
    const w = 0.25 + (1 - k / 6) * 1.1;
    gp.push([[x, 4.4, w], [x, 4.4, -w]]);
  }
  const gg = gridGeo(gp, false);
  B.piece('shipOak', merge([gg, flipGeo(gg)]), { name: 'head grating' });
  // the hawse holes: lined with iron, a lip round them
  for (const A of L.anchors) {
    const s = Math.sign(A.hawse.out[2]);
    const o = A.hawse.out;
    const n = new THREE.Vector3(0.55, 0, s * 0.83).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), n);
    B.piece('shipIron', ring(A.hawse.r, 0.05, 14, 6).rotateX(Math.PI / 2).applyQuaternion(q).translate(o[0], o[1], o[2]), { name: 'hawse' });
    B.piece('shipPitch', new THREE.CircleGeometry(A.hawse.r, 14).deleteAttribute('uv').applyQuaternion(q).translate(o[0] - n.x * 0.06, o[1], o[2] - n.z * 0.06), { name: 'hawse hole' });
    // the cathead: a timber out over the bow, a gilt lion's face on its end, sheaves
    const C = A.cathead;
    B.piece('shipOak', beam(C.inboard, C.end, 0.32, 0.32, 0.03), { name: 'cathead' });
    B.piece('shipGilt', lump(0.17, [1, 1, 0.35], 0.15, R, 1).translate(C.end[0] + 0.05, C.end[1], C.end[2] + s * 0.02), { detail: true, name: 'cathead face' });
    B.piece('shipOak', beam([C.end[0] - 0.9, C.end[1] - 0.15, C.end[2] - s * 0.7], [C.end[0] - 1.3, C.end[1] - 1.1, C.end[2] - s * 1.1], 0.18, 0.18, 0.02), { detail: true, name: 'supporter' });
  }
}

// ------------------------------------------------------------------ decks

/** The x-intervals of a row of planks at z (|z| inside the deck at both edges), less holes. */
function rowIntervals(y, z, w, x0, x1, holes) {
  const out = [];
  let a = null;
  const step = 0.05;
  for (let x = x0; x <= x1 + 1e-6; x += step) {
    const ok = Math.abs(z) + w / 2 < innerHalf(x, y + 0.2) - 0.06 && !holes.some((H) => (H.r != null ? Math.hypot(x - H.x, z) < H.r + w / 2 : x > H.x0 - 0.02 && x < H.x1 + 0.02 && z + w / 2 > H.z0 - 0.02 && z - w / 2 < H.z1 + 0.02));
    if (ok && a == null) a = x;
    if (!ok && a != null) {
      if (x - a > 0.2) out.push([a, x - step]);
      a = null;
    }
  }
  if (a != null && x1 - a > 0.2) out.push([a, x1]);
  return out;
}

function decks(B, L) {
  const R = B.R;
  const W = 0.2; // a plank's width
  const TH = 0.07;
  const holesOf = (id) => {
    const D = L.decks.find((d) => d.id === id);
    return [...(D?.holes ?? []), ...L.hatches.filter((H) => H.deck === id && !H.open).map((H) => ({ x0: H.centre[0] - H.size[0] / 2, x1: H.centre[0] + H.size[0] / 2, z0: -H.size[1] / 2, z1: H.size[1] / 2 })), ...(D?.masts ?? []).map((m) => ({ x: m.x, r: m.r + 0.06 }))];
  };
  const plankRuns = (id, y, x0, x1, zRange = null) => {
    const holes = holesOf(id);
    const half = Math.max(...Array.from({ length: 50 }, (_, k) => innerHalf(-4 + k * 0.1, y + 0.2)));
    let row = 0;
    for (let z = -half + W / 2; z < half; z += W, row++) {
      if (zRange && !zRange(z)) continue;
      for (const [a, b] of rowIntervals(y, z, W, x0, x1, holes)) {
        // planks of up to 6.5 m, the butts staggered row to row
        let x = a;
        const first = 1.3 + ((row * 1.9) % 5.2);
        let len = Math.min(first, b - a);
        while (x < b - 1e-3) {
          len = Math.min(len, b - x);
          const t = tint(R, 0.07, 0.03);
          B.inst('deckPlank', () => box(1, TH, W - 0.012), 'shipDeck', mat4(x + len / 2, y - TH / 2, z, 0, 0, 0, [len - 0.008, 1, 1]), { tint: t, name: `${id} plank` });
          x += len;
          len = 6.5;
        }
      }
    }
    // the pitch in the seams under them (a dark sheet at the planks' middle), the deck's outline less its holes
    const D = L.decks.find((d) => d.id === id);
    if (!D) return;
    const outline = D.outline.filter(([px]) => px >= x0 - 0.3 && px <= x1 + 0.3);
    const shape = new THREE.Shape(outline.map(([px, pz]) => new THREE.Vector2(px, -pz)));
    for (const H of D.holes) shape.holes.push(new THREE.Path([new THREE.Vector2(H.x0, -H.z0), new THREE.Vector2(H.x1, -H.z0), new THREE.Vector2(H.x1, -H.z1), new THREE.Vector2(H.x0, -H.z1)]));
    const g = clean(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, y - TH * 0.5, 0));
    B.piece('shipPitch', g, { name: `${id} seams` });
  };
  const g = DECK_Y.gun, u = DECK_Y.upper, q = DECK_Y.quarterdeck;
  plankRuns('gun', g, sternX(g) + 0.35, stemX(g) - 0.4);
  plankRuns('upper', u, sternX(u) + 0.35, stemX(u) - 0.4);
  plankRuns('quarterdeck', q, sternX(q) + 0.35, BREAKS.quarterdeck);
  plankRuns('forecastle', q, BREAKS.forecastle, stemX(q) - 0.45);
  for (const s of SIDES) {
    const id = `gangway.${s > 0 ? 'port' : 'starboard'}`;
    const D = L.decks.find((d) => d.id === id);
    const zin = (x) => innerHalf(x, q + 0.2) - 1.25;
    for (let z = 0; z < 1.2; z += W) {
      const zz = s * (innerHalf(0, q + 0.2) - 0.1 - z);
      for (const [a, b] of rowIntervals(q, zz, W, BREAKS.quarterdeck, BREAKS.forecastle, [])) {
        let x = a;
        let len = 1 + ((z * 37) % 4);
        while (x < b - 1e-3) {
          len = Math.min(len, b - x);
          if (Math.abs(zz) > zin(x + len / 2) - 0.05) B.inst('deckPlank', () => box(1, TH, W - 0.012), 'shipDeck', mat4(x + len / 2, q - TH / 2, zz, 0, 0, 0, [len - 0.008, 1, 1]), { tint: tint(R, 0.07, 0.03), name: 'gangway plank' });
          x += len;
          len = 6.5;
        }
      }
    }
    // its inboard edge: a fascia, stanchions and a rail (you do not fall into the waist)
    const pts = [];
    for (let x = BREAKS.quarterdeck; x <= BREAKS.forecastle + 1e-6; x += 1.0) pts.push([x, q, s * zin(x)]);
    for (let k = 0; k < pts.length - 1; k++) {
      B.piece('shipOak', beam([pts[k][0], q - 0.12, pts[k][2]], [pts[k + 1][0], q - 0.12, pts[k + 1][2]], 0.08, 0.25, 0.01), { name: 'gangway fascia' });
      B.piece('shipOak', beam([pts[k][0], q + 0.95, pts[k][2]], [pts[k + 1][0], q + 0.95, pts[k + 1][2]], 0.08, 0.07, 0.01), { name: 'gangway rail' });
    }
    for (const p of pts) B.inst('stanchion1', () => rod([0, 0, 0], [0, 0.95, 0], 0.035, 0.03, 6), 'shipIron', mat4(p[0], q, p[2]), { detail: true });
    // the gangway's carlings: beams across under it to the side
    for (let x = BREAKS.quarterdeck + 0.6; x < BREAKS.forecastle; x += 1.2) {
      const zi = innerHalf(x, q);
      B.inst('deckBeam', () => box(1, 1, 1), 'shipOak', mat4(x, q - DECK_THICK + 0.05 - BEAM_DEPTH / 2, s * (zi - 0.62), 0, 0, 0, [0.18, BEAM_DEPTH, 1.3]), { tint: tint(R, 0.05, 0.02) });
    }
    void D;
  }
  // the beams under the upper deck, the quarterdeck and the forecastle (seen from below), their hanging knees, stanchions on the gun deck
  const beams = (y, x0, x1, step, posts) => {
    for (let x = x0; x <= x1; x += step) {
      if (L.hatches.some((H) => H.open && H.deck === 'upper' && y > u - 0.5 && y < u + 0.5 && Math.abs(x - H.centre[0]) < H.size[0] / 2 - 0.05)) continue;
      const zi = innerHalf(x, y - 0.3);
      if (zi < 1) continue;
      const yb = y - DECK_THICK + 0.07 - BEAM_DEPTH / 2;
      B.inst('deckBeam', () => box(1, 1, 1), 'shipOak', mat4(x, yb, 0, 0, 0, 0, [0.22, BEAM_DEPTH, zi * 2]), { tint: tint(R, 0.05, 0.02), name: 'beam' });
      for (const s of SIDES) B.inst('knee', kneeGeo, 'shipOak', mat4(x, yb - BEAM_DEPTH / 2, s * (zi - 0.02), 0, s > 0 ? 0 : Math.PI, 0), { tint: tint(R, 0.05, 0.02), detail: true });
      if (posts && Math.abs(x) < 20 && !L.masts.some((m) => Math.abs(m.x - x) < 0.8) && !L.ladders.some((l) => x > Math.min(l.foot[0], l.top[0]) - 0.4 && x < Math.max(l.foot[0], l.top[0]) + 0.4 && Math.abs(l.foot[2]) < 1))
        B.inst('pillar', () => lathe([[0.07, 0], [0.09, 0.05], [0.06, 0.12], [0.055, 0.9], [0.06, 1.6], [0.09, 1.68], [0.07, 1.75]], 8), 'shipOak', mat4(x, DECK_Y.gun, 0, 0, 0, 0, [1, (yb - BEAM_DEPTH / 2 - DECK_Y.gun) / 1.75, 1]), { tint: tint(R, 0.05, 0.02), detail: true });
    }
  };
  beams(u, sternX(u) + 0.6, stemX(u) - 1.0, 1.15, true);
  beams(q, sternX(q) + 0.6, BREAKS.quarterdeck - 0.2, 1.1, false);
  beams(q, BREAKS.forecastle + 0.2, stemX(q) - 1.0, 1.1, false);
  // the waterways: a timber along each deck's edge
  for (const [y, x0, x1] of [[g, sternX(g) + 0.4, stemX(g) - 0.6], [u, sternX(u) + 0.4, stemX(u) - 0.6], [q, sternX(q) + 0.4, BREAKS.quarterdeck], [q, BREAKS.forecastle, stemX(q) - 0.6]])
    for (const s of SIDES) {
      const pts = [];
      for (let x = x0; x <= x1; x += 0.7) pts.push([x, y + 0.06, s * (innerHalf(x, y + 0.1) - 0.08)]);
      for (let k = 0; k < pts.length - 1; k++) B.piece('shipOak', beam(pts[k], pts[k + 1], 0.16, 0.13, 0.03), { tint: tint(R, 0.04, 0.02), name: 'waterway' });
    }
}

/** A hanging knee: down the side from under a beam's end, along under the beam (its arm along -x? no: along z inboard). */
function kneeGeo() {
  // (in its frame: the side at z 0, inboard -z; down the side 0.8 m, along under the beam 0.7 m)
  return merge([box(0.16, 0.8, 0.14, 0, -0.4, -0.07), box(0.16, 0.16, 0.7, 0, -0.08, -0.35), beam([0, -0.62, -0.06], [0, -0.1, -0.55], 0.14, 0.12, 0.02)]);
}

// ------------------------------------------------------------------ ladders, hatches, the breaks

function fittings(B, L) {
  const R = B.R;
  const u = DECK_Y.upper, q = DECK_Y.quarterdeck, g = DECK_Y.gun;
  // the companion ladders: two stringers, a tread a quarter metre up and along, a hand rope
  for (const Ld of L.ladders) {
    const dx = Math.sign(Ld.top[0] - Ld.foot[0]);
    const n = Math.round((Ld.top[1] - Ld.foot[1]) / 0.25);
    const w = Ld.width / 2;
    const geos = [];
    for (const s of SIDES) geos.push(beam([Ld.foot[0] - dx * 0.12, Ld.foot[1], Ld.foot[2] + s * w], [Ld.top[0] + dx * 0.05, Ld.top[1] + 0.05, Ld.foot[2] + s * w], 0.06, 0.24, 0.01));
    for (let k = 0; k < n; k++) geos.push(box(0.26, 0.05, Ld.width - 0.1, Ld.foot[0] + dx * (k * 0.25 + 0.125), Ld.foot[1] + (k + 1) * 0.25 - 0.025, Ld.foot[2]));
    B.piece('shipOak', merge(geos), { tint: tint(R, 0.05, 0.02), name: Ld.id });
    for (const s of SIDES) B.piece('shipRope', rod([Ld.foot[0] - dx * 0.05, Ld.foot[1] + 0.95, Ld.foot[2] + s * (w + 0.05)], [Ld.top[0], Ld.top[1] + 0.95, Ld.foot[2] + s * (w + 0.05)], 0.018, 0.018, 5), { detail: true });
  }
  // the hatches' coamings, the gratings (battens crossing), the skylight's glass
  for (const H of L.hatches) {
    const [cx, y, cz] = H.centre;
    const [sx, sz] = H.size;
    const ch = H.deck === 'gun' ? 0.06 : 0.22;
    const geos = [];
    geos.push(box(sx + 0.2, ch, 0.1, cx, y + ch / 2, cz + sz / 2 + 0.05), box(sx + 0.2, ch, 0.1, cx, y + ch / 2, cz - sz / 2 - 0.05));
    geos.push(box(0.1, ch, sz, cx + sx / 2 + 0.05, y + ch / 2, cz), box(0.1, ch, sz, cx - sx / 2 - 0.05, y + ch / 2, cz));
    B.piece('shipOak', merge(geos), { tint: tint(R, 0.05, 0.02), name: `${H.id} coaming` });
    if (H.grating) {
      const gg = [];
      for (let x = cx - sx / 2 + 0.06; x < cx + sx / 2; x += 0.12) gg.push(box(0.045, 0.05, sz, x, y + ch - 0.03, cz));
      for (let z = cz - sz / 2 + 0.06; z < cz + sz / 2; z += 0.12) gg.push(box(sx, 0.035, 0.045, cx, y + ch - 0.045, z));
      B.piece('shipOak', merge(gg), { tint: tint(R, 0.06, 0.02), name: `${H.id} grating` });
    }
    if (H.skylight) {
      for (const s of SIDES) {
        const rows = [[[cx - sx / 2, y + ch, cz + s * sz / 2], [cx - sx / 2, y + ch + 0.4, cz + s * 0.05]], [[cx + sx / 2, y + ch, cz + s * sz / 2], [cx + sx / 2, y + ch + 0.4, cz + s * 0.05]]];
        B.piece('shipCabinGlass', gridGeo(rows, s < 0), { name: 'skylight' });
      }
      B.piece('shipOak', merge([beam([cx - sx / 2, y + ch + 0.42, cz], [cx + sx / 2, y + ch + 0.42, cz], 0.08, 0.06), box(0.06, 0.42, sz, cx - sx / 2, y + ch + 0.21, cz), box(0.06, 0.42, sz, cx + sx / 2, y + ch + 0.21, cz)]), { name: 'skylight frame' });
    }
    if (H.id === 'magazineScuttle') B.piece('shipOak', box(sx - 0.05, 0.05, sz - 0.05, cx, y + 0.07, cz), { name: 'scuttle lid' });
  }
  // the breaks: the cabin's bulkhead under the quarterdeck (panelled, a door, windows), the breastwork rails over it and the forecastle's
  const bx = BREAKS.quarterdeck;
  const bh = innerHalf(bx, u + 1);
  {
    const geos = [];
    for (let z = -bh; z < bh - 0.01; z += 0.55) {
      const z1 = Math.min(bh, z + 0.55);
      if (Math.abs((z + z1) / 2) < 0.55) continue; // the door
      geos.push(box(0.06, q - DECK_THICK - u, z1 - z - 0.02, bx - 0.05, (u + q - DECK_THICK) / 2, (z + z1) / 2));
    }
    B.piece('shipBlue', merge(geos), { name: 'cabin bulkhead' });
    const trim = [];
    for (let z = -bh; z <= bh + 1e-6; z += 0.55) trim.push(box(0.09, q - DECK_THICK - u, 0.06, bx - 0.03, (u + q - DECK_THICK) / 2, z));
    trim.push(box(0.1, 0.1, 2 * bh, bx - 0.02, u + 0.95, 0), box(0.1, 0.12, 2 * bh, bx - 0.02, q - DECK_THICK - 0.06, 0));
    B.piece('shipGilt', merge(trim), { detail: true, name: 'bulkhead trim' });
    B.piece('shipOak', merge([box(0.06, 1.9, 0.5, bx - 0.12, u + 0.95, 0.27), box(0.06, 1.9, 0.5, bx - 0.12, u + 0.95, -0.27)]).rotateY(0), { name: 'cabin door' });
    for (const s of SIDES) B.piece('shipCabinGlass', box(0.02, 0.5, 0.42, bx - 0.09, u + 1.45, s * 1.65), { name: 'bulkhead light' });
  }
  for (const [x, dir] of [[BREAKS.quarterdeck, 1], [BREAKS.forecastle, -1]]) {
    const hz = innerHalf(x, q + 0.5) - 1.25;
    const pts = [];
    for (let z = -hz; z <= hz + 1e-6; z += 0.28) pts.push(z);
    const geos = [beam([x + dir * 0.05, q + 0.95, -hz], [x + dir * 0.05, q + 0.95, hz], 0.1, 0.08, 0.015, { side: [1, 0, 0] })];
    for (const z of pts) {
      if (Math.abs(Math.abs(z) - 2.9) < 0.45) continue; // (the ladders come up there)
      geos.push(lathe([[0.035, 0], [0.05, 0.08], [0.03, 0.3], [0.055, 0.55], [0.03, 0.8], [0.04, 0.9]], 7).translate(x + dir * 0.05, q, z));
    }
    B.piece('shipOchre', merge(geos), { tint: tint(R, 0.04, 0.02), name: 'breastwork' });
  }
  // the rails at the forecastle's fore end and round the quarterdeck's (the taffrail is the side's)
  // the pin rails along the bulwarks, the fife rails round the masts, their pins and the coils hung on them
  const usedPins = new Set(L.rigging.filter((r) => r.pin).map((r) => r.pin));
  for (const Rl of L.rails) {
    const pins = Rl.pins.map((id) => L.pins.find((p) => p.id === id));
    if (Rl.kind === 'pinRail') {
      for (let a = 0; a < pins.length - 1; a += 12) {
        const seg = pins.slice(a, Math.min(pins.length, a + 13));
        const geos = [];
        for (let k = 0; k < seg.length - 1; k++) geos.push(beam([seg[k].at[0], seg[k].at[1] - 0.04, seg[k].at[2]], [seg[k + 1].at[0], seg[k + 1].at[1] - 0.04, seg[k + 1].at[2]], 0.16, 0.07, 0.015));
        B.piece('shipOak', merge(geos), { tint: tint(R, 0.04, 0.02), name: 'pin rail' });
      }
    } else {
      // a fife rail: a rectangle of rail round the mast's foot on four posts
      const xs = pins.map((p) => p.at[0]);
      const zs = pins.map((p) => p.at[2]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs) - 0.15, z1 = Math.max(...zs) + 0.15;
      const y = pins[0].at[1] - 0.04;
      const geos = [box(0.16, 0.07, z1 - z0, x0, y, (z0 + z1) / 2), box(0.16, 0.07, z1 - z0, x1, y, (z0 + z1) / 2), box(x1 - x0, 0.07, 0.14, (x0 + x1) / 2, y, z0), box(x1 - x0, 0.07, 0.14, (x0 + x1) / 2, y, z1)];
      for (const [px, pz] of [[x0, z0], [x0, z1], [x1, z0], [x1, z1]]) geos.push(lathe([[0.08, 0], [0.09, 0.1], [0.06, 0.4], [0.07, 0.75], [0.09, y - (y - 0.82) + 0.0]], 8).translate(px, y - 0.82, pz));
      B.piece('shipOak', merge(geos), { tint: tint(R, 0.04, 0.02), name: Rl.id });
    }
    for (const p of pins) {
      B.inst('pin', () => lathe([[0.012, -0.12], [0.022, -0.08], [0.018, 0.0], [0.028, 0.02], [0.03, 0.08], [0.02, 0.16], [0.001, 0.18]], 6), 'shipOak', mat4(p.at[0], p.at[1], p.at[2]), { tint: tint(R, 0.05, 0.02), detail: true });
      // a coil of the line made fast there, hung on the pin
      if (usedPins.has(p.id)) {
        const s = Math.sign(p.at[2]) || 1;
        const ry = Rl.kind === 'pinRail' ? 0 : Math.PI / 2;
        B.inst('coil', () => ring(0.17, 0.028, 12, 5).rotateX(Math.PI / 2).scale(1, 1.6, 1), 'shipRope', mat4(p.at[0], p.at[1] - 0.22, p.at[2] - s * (Rl.kind === 'pinRail' ? 0.07 : 0), 0, ry, 0), { tint: tint(R, 0.06, 0.02), detail: true });
      }
    }
  }
  // the channels outside the bulwarks (planks the shrouds spread from) and their chainplates down the side
  for (const m of L.masts)
    for (const s of SIDES) {
      const side = s > 0 ? 'port' : 'starboard';
      const sh = L.rigging.filter((r) => r.mast === m.id && r.kind === 'shroud' && r.level === 'lower' && r.side === side);
      const bs = L.rigging.filter((r) => r.mast === m.id && r.kind === 'backstay' && r.side === side);
      const all = [...sh, ...bs];
      const xs = all.map((r) => r.to[0]);
      const x0 = Math.min(...xs) - 0.4, x1 = Math.max(...xs) + 0.4;
      const cy = sh[0].to[1] - 0.55 - 0.08;
      const rows = [];
      for (let x = x0; x <= x1 + 1e-6; x += 0.4) {
        const b = halfBreadth(x, cy);
        rows.push([[x, cy - 0.08, s * (b - 0.02)], [x, cy - 0.08, s * (b + 0.82)], [x, cy + 0.08, s * (b + 0.82)], [x, cy + 0.08, s * (b - 0.02)]]);
      }
      const cg = gridGeo(rows, s < 0);
      B.piece('shipBlack', merge([cg, flipGeo(cg)]), { tint: tint(R, 0.03, 0.01), name: `${m.id} channel` });
      for (const r of all) if (r.chainplate || r.kind === 'backstay') {
        const top = [r.to[0], cy - 0.05, r.to[2]];
        const foot = r.chainplate ?? [r.to[0], cy - 1.3, s * (halfBreadth(r.to[0], cy - 1.3) + 0.03)];
        B.piece('shipIron', beam(top, foot, 0.06, 0.025, 0.004), { detail: true, name: 'chainplate' });
      }
    }
  // the riding bitts: two posts and a crosspiece
  {
    const Bt = L.bitts;
    const geos = [];
    for (const z of Bt.z) geos.push(box(0.36, Bt.y1 - Bt.y0, 0.36, Bt.x, (Bt.y0 + Bt.y1) / 2, z));
    geos.push(box(0.26, 0.28, 2.5, Bt.x - 0.2, Bt.crosspiece, 0));
    B.piece('shipOak', merge(geos), { tint: tint(R, 0.05, 0.02), name: 'bitts' });
  }
  // the galley stove: brick on a hearth, an iron top and hood, its chimney up through the forecastle with a cowl
  {
    const G = L.galley;
    const [x, y] = G.at;
    const [sx, sz, sh] = G.size;
    B.piece('shipBrick', box(sx, sh * 0.75, sz, x, y + sh * 0.375, 0), { name: 'stove' });
    B.piece('shipIron', merge([box(sx + 0.06, 0.08, sz + 0.06, x, y + sh * 0.79, 0), box(sx * 0.7, sh * 0.25, sz * 0.7, x, y + sh * 0.95, 0), rod([x, y + sh, 0], [x, G.chimney[1] + 0.6, 0], 0.16, 0.14, 10)]), { name: 'stove top' });
    B.piece('shipIron', lathe([[0.16, 0], [0.26, 0.1], [0.26, 0.35], [0.12, 0.45]], 10).translate(x, G.chimney[1] + 0.6, 0), { name: 'cowl' });
  }
  // the pumps (by the mainmast), the belfry at the forecastle's break, the binnacle before the wheel
  for (const p of L.pumps) B.piece('shipOak', merge([lathe([[0.18, 0], [0.2, 0.05], [0.17, 0.9], [0.2, 0.95], [0.12, 1.0]], 10).translate(p[0], p[1], p[2]), box(0.9, 0.06, 0.06, p[0] - 0.2, p[1] + 1.05, p[2])]), { name: 'pump' });
  {
    const x = BREAKS.forecastle + 0.6;
    const geos = [rod([x, q, -0.5], [x, q + 1.6, -0.5], 0.06, 0.05, 6), rod([x, q, 0.5], [x, q + 1.6, 0.5], 0.06, 0.05, 6), beam([x, q + 1.62, -0.6], [x, q + 1.62, 0.6], 0.14, 0.1, 0.02)];
    B.piece('shipOak', merge(geos), { name: 'belfry' });
    B.piece('shipGilt', lathe([[0.001, 0.36], [0.08, 0.35], [0.12, 0.25], [0.14, 0.08], [0.19, 0.0], [0.17, -0.02]], 12).translate(x, q + 1.18, 0), { name: 'bell' });
  }
  {
    const W = L.wheel;
    const x = W.at[0] + 1.0;
    B.piece('shipOak', box(0.55, 0.95, 0.65, x, q + 0.475, 0), { name: 'binnacle' });
    B.piece('shipGlass', lathe([[0.22, 0], [0.2, 0.12], [0.1, 0.2], [0.001, 0.22]], 10).translate(x, q + 0.95, 0), { name: 'binnacle glass' });
    B.piece('shipGilt', hoop(0.22, q + 0.96, 0.05, 0.02, 12).translate(x, 0, 0), { detail: true });
  }
  // the mast partners: a ring of wedges round each mast where it comes through a deck
  for (const m of L.masts)
    for (const y of [DECK_Y.gun, DECK_Y.upper, DECK_Y[m.deck]])
      B.inst(`partners`, () => hoop(1, 0, 0.12, 0.25, 16), 'shipOak', mat4(m.x, y + 0.06, 0, 0, 0, 0, [m.radius, 1, m.radius]), { detail: true });
}

// ------------------------------------------------------------------ the gun deck's things

function gunDeck(B, L) {
  const R = B.R;
  for (const G of L.guns) {
    const s = Math.sign(G.axis[2]);
    const [x, y] = G.at;
    // the shot rack: a timber along the waterway with hollows, the balls in it
    const rk = G.rack;
    B.piece('shipOak', box(0.85, 0.12, 0.2, rk.at[0], y + 0.06, rk.at[2]), { tint: tint(R, 0.05, 0.02), name: 'shot rack' });
    for (let k = 0; k < Math.min(rk.count, 6); k++) B.inst('shot18', () => lump(1, [1, 1, 1], 0.0, Math.random, 1), 'shipIron', mat4(rk.at[0] - 0.33 + k * 0.13, y + 0.12 + rk.ball * 0.8, rk.at[2], 0, 0, 0, rk.ball), { detail: true });
    // a cartridge box by the side
    const cb = G.cartridges;
    B.piece('shipWood', box(0.36, 0.42, 0.3, cb.at[0], y + 0.21, cb.at[2]), { tint: tint(R, 0.05, 0.02), name: 'cartridge box' });
    B.piece('shipIron', box(0.38, 0.03, 0.32, cb.at[0], y + 0.43, cb.at[2]), { detail: true });
    // the rammer and the sponge on their hooks under the beams (gun deck) or along the bulwark (upper)
    B.piece('shipWood', merge([rod(G.rammer.a, G.rammer.b, 0.025, 0.025, 6), lathe([[0.001, 0], [0.065, 0.01], [0.065, 0.16], [0.001, 0.17]], 8).rotateX(-s * Math.PI / 2).translate(G.rammer.b[0], G.rammer.b[1], G.rammer.b[2])]), { detail: true, name: 'rammer' });
    B.piece('shipWood', rod(G.sponge.a, G.sponge.b, 0.025, 0.025, 6), { detail: true, name: 'sponge' });
    B.piece('shipCloth', lathe([[0.001, 0], [0.07, 0.02], [0.075, 0.24], [0.001, 0.26]], 8).rotateX(-s * Math.PI / 2).translate(G.sponge.b[0], G.sponge.b[1], G.sponge.b[2]), { detail: true, tint: [0.45, 0.4, 0.33], name: 'sponge head' });
    // the match tub (every other gun on the gun deck)
    if (G.deck === 'upper' || G.index % 2 === 0) B.piece('shipWood', merge([lathe([[0.001, 0], [0.2, 0], [0.22, 0.4], [0.2, 0.42], [0.001, 0.3]], 10).translate(G.tub.at[0], y, G.tub.at[2]), hoop(0.215, y + 0.1, 0.03, 0.01, 10).translate(G.tub.at[0], 0, G.tub.at[2]), hoop(0.215, y + 0.32, 0.03, 0.01, 10).translate(G.tub.at[0], 0, G.tub.at[2])]), { tint: tint(R, 0.05, 0.02), name: 'match tub' });
    // a mess table between this gun and the next one aft, hung from the beam over it (the gun deck)
    if (G.deck === 'gun' && G.index > 1) {
      const tx = x - 1.375;
      const tz = s * (Math.abs(G.at[2]) - 0.6);
      B.piece('shipWood', merge([box(0.65, 0.05, 1.2, tx, y + 0.78, tz), box(0.3, 0.04, 1.1, tx - 0.55, y + 0.45, tz), box(0.3, 0.04, 1.1, tx + 0.55, y + 0.45, tz)]), { tint: tint(R, 0.06, 0.02), detail: true, name: 'mess table' });
      B.piece('shipRope', merge([rod([tx, y + 0.8, tz - 0.5], [tx, DECK_Y.upper - DECK_THICK - BEAM_DEPTH + 0.05, tz - 0.5], 0.012, 0.012, 4), rod([tx, y + 0.8, tz + 0.5], [tx, DECK_Y.upper - DECK_THICK - BEAM_DEPTH + 0.05, tz + 0.5], 0.012, 0.012, 4)]), { detail: true });
    }
  }
}

// ------------------------------------------------------------------ the launch on the booms

function launch(B, L) {
  const R = B.R;
  const Bt = L.boats[0];
  const [cx, cy, cz] = Bt.at;
  // the launch itself (its shell outside black with an ochre strake, inside oiled wood; its transom, thwarts, the
  // oars laid along them): its file's (ships/boats/launch, on its keel at the chocks; render/frigate.js
  // frigateParts), a part a region; the chocks under it on the booms
  if (B.P) for (const r of B.P.launch) B.piece(r.key, r.geo.clone().translate(cx, cy - 0.25, cz), { name: `launch: ${r.name.toLowerCase()}`, tint: r.tint, detail: r.detail });
  // the booms: spars across the waist from gangway to gangway and spare spars along them
  const bm = L.booms;
  const geos = [];
  for (const x of [bm.x0, (bm.x0 + bm.x1) / 2, bm.x1]) {
    const zi = innerHalf(x, bm.y) - 1.2;
    geos.push(box(0.24, 0.22, 2 * zi, x, bm.y - 0.11 + 0.02, 0));
  }
  for (const z of [-bm.z, bm.z, -bm.z * 0.6]) geos.push(rod([bm.x0 - 0.6, bm.y + 0.08, z], [bm.x1 + 0.6, bm.y + 0.08, z], 0.11, 0.09, 8));
  B.piece('shipOak', merge(geos), { tint: tint(R, 0.05, 0.02), name: 'booms' });
  for (const x of [bm.x0 + 0.6, bm.x1 - 0.6]) B.piece('shipOak', box(0.2, 0.3, 1.2, x, bm.y + 0.25, cz), { name: 'chock' });
}

// ------------------------------------------------------------------ all of it

/** The frigate's hull as parts (render/villageKit.js Parts), from its layout; P: its fittings' shapes (render/frigate.js frigateParts). */
export function buildFrigateHull(L, seed = 1, P = null) {
  const B = new Parts(seed);
  // (the shapes of its fittings from their files: the figurehead, the launch; none: built without them)
  B.P = P;
  shell(B, L);
  stern(B, L);
  bow(B, L);
  decks(B, L);
  fittings(B, L);
  gunDeck(B, L);
  launch(B, L);
  // the keel and the sternpost, the stem (the timbers the planking runs into)
  const kg = [];
  kg.push(box(stemX(KEEL_Y) - sternX(KEEL_Y) + 0.2, KEEL_DEPTH, 0.36, (stemX(KEEL_Y) + sternX(KEEL_Y)) / 2, KEEL_Y - KEEL_DEPTH / 2, 0));
  for (let y = KEEL_Y; y < 4.6; y += 0.5) {
    kg.push(beam([stemX(y) - 0.15, y, 0], [stemX(y + 0.5) - 0.15, y + 0.5, 0], 0.3, 0.42, 0.04));
  }
  for (let y = KEEL_Y - KEEL_DEPTH; y < -0.6; y += 0.5) kg.push(beam([sternX(y) + 0.1, y, 0], [sternX(y + 0.5) + 0.1, y + 0.5, 0], 0.32, 0.42, 0.04));
  B.piece('shipCopper', merge(kg), { name: 'keel and stem' });
  void inOutline;
  void boxMinMax;
  return B;
}
