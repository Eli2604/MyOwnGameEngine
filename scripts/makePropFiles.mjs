/**
 * The harbour village's props as files (FEAT-200, PLAN3 HN; the user's decision of 2026-12-19: one file a prop, the
 * per-placement seed's variety shrunk to a few parameters kept in the scene): the barrel, crate, cart, well, fence,
 * woodpile, sacks, lantern, stall, forge, hive and dung heap, each a 📦 object (public/library/objects/props/village/<kind>)
 * made once from the code that drew and voxelized them (render/villageProps.js buildProp, models/villageProp.js at
 * REV, before they were deleted), at seed 1:
 *
 *  - its drawing part by part (models/villageHouseDesign.js storeParts: each part's triangles, tint, bind, what it
 *    follows), every drawn part `drawn`; its repeated shapes (staves, slats, the well's stones, shingles, logs) stored
 *    once (props/village/parts/<kind>-<shape>) and placed by its layout, one entry each;
 *  - its voxels from meshes of what the code voxelized (a barrel's oak cylinder, a crate's box, a cart's bed …: tag
 *    `hidden`), their thin sheets at their real thickness (a 4 cm bed, a 2 mm awning);
 *  - its parameters (the entry's `params`: what models/villageProp.js reads, the editor shows and the assistant sets),
 *    laid out by its layout's rules: a part shown from a count (`when: { param: 'count', min: 2 }`), a barrel's lid on
 *    or off, a cart's load, the stall's stripes (a piece's `tintWhen`), the logs left on the woodpile, a fence's posts
 *    and rails repeated along its length (layout repeats, "=…" sums of the ctx: src/rig/rigLayout.js layoutExpr).
 *
 *   node scripts/makePropFiles.mjs [kind …]      write them (none: all)
 *   node scripts/makePropFiles.mjs --check       each file's drawing against the old code at seed 1 (to 1e-6 m, the
 *                                                tints the same), its voxels' count and mass by material
 */
import * as THREE from 'three';
import { execFileSync } from 'node:child_process';
import { oldModule, ROOT } from './creatureFigures/lib.mjs';
import { Building, bakeBuilding, standBuilding, materialColor } from '../src/models/buildingDesign.js';
import { storeParts, shapeMiddle } from '../src/models/villageHouseDesign.js';
import { decomposeMatrix } from '../src/rig/rigLayout.js';
import { writeObject } from './devObjects.mjs';

export const PROP_REV = process.env.REV ?? '73239398';
const OLD = await oldModule(PROP_REV, 'src/render/villageProps.js', { siblings: ['src/models/villageProp.js'] });
const OLD_MODEL = (await oldModule(PROP_REV, 'src/models/villageProp.js')).default;
const { propLayout } = await oldModule(PROP_REV, 'src/models/villageProp.js');
const { VILLAGE_PROP_FILES, VILLAGE_PROP_PARAMS, propCtx } = await import('../src/models/villageProp.js');

const r7 = (v) => Math.round(v * 1e7) / 1e7;
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const round = (o, f = r4) => JSON.parse(JSON.stringify(o, (_k, v) => (typeof v === 'number' ? f(v) : v)));
const kebab = (s) => s.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
const title = (s) => s.replace(/^./, (c) => c.toUpperCase());

/** The parameters each file is made at (the reference: every count shown; seed 1). */
const REF = { barrel: { count: 4 }, crate: { count: 5 }, sacks: { count: 6 }, hive: { count: 3 }, cart: { load: 'sacks' }, fence: { length: 4 }, woodpile: { length: 1.8 }, dung: { length: 2.2 }, well: {}, lantern: {}, stall: {}, forge: {} };
const KG = { barrel: 240, crate: 60, sacks: 300, hive: 25, cart: 150, fence: 40, woodpile: 300, dung: 400, well: 3000, lantern: 20, stall: 120, forge: 2000 };
const NAME = { barrel: 'Barrels', crate: 'Crates', sacks: 'Sacks', hive: 'Beehive', cart: 'Hand cart', fence: 'Village fence', woodpile: 'Woodpile', dung: 'Dung heap', well: 'Well', lantern: 'Lantern post', stall: 'Market stall', forge: 'Forge' };

const build = (kind, p) => OLD.buildProp(kind, { seed: 1, ...REF[kind], ...p }).parts;
const oldPrims = (kind, h, p = {}) => OLD_MODEL.build({ kind, seed: 1, ...REF[kind], ...p }, { h }).prims;

/* ---------------------------------------------------------------- the voxels: the old prims as meshes */

/** A cylinder's radius for n sides of the same area as the circle (its voxels as many). */
const rArea = (r, n) => r * Math.sqrt((2 * Math.PI) / n / Math.sin((2 * Math.PI) / n));
const N = 32;

/**
 * The old prims (made at h 0.1 and h 0.05: a density that changes with h is a thin sheet's, thin(m) = m / h, its thickness m = thin × 0.1
 * m) as closed meshes of parts. when(i) → the condition of prim i (or undefined). Returns the parts' conditions.
 */
function voxelBody(b, kind, P1, P2, when = () => undefined, o = {}) {
  const conds = {};
  const names = new Map();
  // (its air (a well's shaft, a chimney's flue) cut out of its own solids: a box's holes, a tube round a shaft; the file's
  // `carve` parts would clear the world's voxels before its own are laid, not its own)
  const carves = P1.filter((p) => p.mode === 'carve');
  const meets = (lo, hi, c) => c.shape === 'box' && [0, 1, 2].every((a) => c.min[a] < hi[a] && c.max[a] > lo[a]);
  P1.forEach((p, i) => {
    if (o.skip?.(p, i) || p.mode === 'carve') return;
    const q = P2[i];
    const thin = p.density != null && q.density != null && Math.abs(q.density - p.density) > 1e-9;
    const m = thin ? p.density * 0.1 : null;
    const tags = ['hidden'];
    if (p.mode === 'carve') tags.splice(0, 1, 'carve');
    if (!thin && p.density != null && p.density !== 1 && p.shape !== 'custom' && p.shape !== 'gable') tags.push(`density:${r4(p.density)}`);
    if (p.anchored) tags.push('anchored');
    if (p.moisture != null) tags.push(`moisture:${p.moisture}`);
    if (p.fill != null) tags.push(`fill:${p.fill}`);
    const w = when(i);
    const mat = p.mode === 'carve' ? 'air' : p.material;
    const key = JSON.stringify([mat, tags, p.color ?? null, w ?? null]);
    if (!names.has(key)) {
      const base = o.name?.(p, i) ?? `${title(p.mode === 'carve' ? 'air' : p.material)} (voxels)`;
      let nm = base, k = 2;
      while ([...names.values()].includes(nm)) nm = `${base} ${k++}`;
      names.set(key, nm);
      b.part(nm, mat === 'air' ? 'stone' : mat, p.color ?? materialColor(mat), tags);
      if (w) conds[nm] = w;
    }
    const nm = names.get(key);
    if (p.shape === 'box') {
      const lo = p.min.slice(), hi = p.max.slice();
      if (thin) {
        // (a sheet: its thinnest side its real thickness, about its middle)
        const ext = [0, 1, 2].map((a) => hi[a] - lo[a]);
        const a = ext.indexOf(Math.min(...ext)), c = (lo[a] + hi[a]) / 2;
        lo[a] = c - m / 2;
        hi[a] = c + m / 2;
      }
      const holes = carves.filter((c) => meets(lo, hi, c)).map((c) => [c.min.map((v, a) => Math.max(v, lo[a])), c.max.map((v, a) => Math.min(v, hi[a]))]);
      if (holes.length) b.hollow(nm, lo, hi, holes);
      else b.box(nm, lo, hi);
    } else if (p.shape === 'cylinder') {
      if (thin) throw new Error(`${kind}: a thin cylinder`);
      // (a shaft down an upright cylinder: a tube, its floor below the shaft)
      const shaft = carves.find((c) => c.shape === 'cylinder' && c.a[0] === p.a[0] && c.a[2] === p.a[2] && c.b[0] === p.b[0] && c.b[2] === p.b[2] && c.r < p.r);
      if (shaft) {
        const ro = rArea(p.r, N), ri = rArea(shaft.r, N), y0 = p.a[1], y1 = p.b[1], yf = Math.max(y0, shaft.a[1]);
        const g = new THREE.LatheGeometry([[0, y0], [ro, y0], [ro, y1], [ri, y1], [ri, yf], [0, yf]].map(([x, y]) => new THREE.Vector2(x, y)), N);
        g.translate(p.a[0], 0, p.a[2]);
        b.mesh(nm, g);
      } else b.cylinder(nm, p.a, p.b, rArea(p.r, N), rArea(p.r, N), N);
    } else if (p.shape === 'ellipsoid') {
      if (thin) throw new Error(`${kind}: a thin ellipsoid`);
      const g = new THREE.SphereGeometry(1, 32, 20);
      g.scale(...p.r);
      g.translate(...p.c);
      b.mesh(nm, g);
    } else if (o.custom) o.custom(b, nm, p, i);
    else throw new Error(`${kind}: prim ${i} a ${p.shape}`);
  });
  return conds;
}

/** A sloped sheet (a lean-to roof, an awning) across x0..x1: its line y(z) from (z0, y0) to (z1, y1), t thick. */
function slope(b, nm, x0, x1, z0, y0, z1, y1, t) {
  const L = Math.hypot(z1 - z0, y1 - y0), nz = (-(y1 - y0) / L) * (t / 2), ny = ((z1 - z0) / L) * (t / 2);
  const P = (x, z, y, s) => [x, y + s * ny, z + s * nz];
  b.hexa(nm, [P(x0, z0, y0, 1), P(x0, z1, y1, 1), P(x0, z1, y1, -1), P(x0, z0, y0, -1), P(x1, z0, y0, 1), P(x1, z1, y1, 1), P(x1, z1, y1, -1), P(x1, z0, y0, -1)]);
}

/* ---------------------------------------------------------------- the drawing's variants */

/** The items each count adds (count n's list is count n-1's and more: checked): item → its count. */
function byCount(kind, key, max) {
  const lists = [];
  for (let n = 1; n <= max; n++) lists.push(build(kind, { [key]: n }).list);
  const sig = (q) => (q.inst ? `${q.inst}|${q.matrix.elements.join(',')}` : q.geos.map((g) => g.attributes.position.array.join(',')).join('|'));
  for (let n = 1; n < max; n++) if (!lists[n - 1].every((q, i) => sig(q) === sig(lists[n][i]))) throw new Error(`${kind}: count ${n + 1} is not count ${n} and more`);
  const out = [];
  lists.forEach((L, n) => {
    for (let i = n ? lists[n - 1].length : 0; i < L.length; i++) out[i] = n + 1;
  });
  return out;
}
const and = (...c) => {
  const l = c.filter(Boolean);
  return l.length === 0 ? undefined : l.length === 1 ? l[0] : { all: l };
};
const countFrom = (n, key = 'count') => (n > 1 ? { param: key, min: n } : undefined);

/** The condition's words in a part's name. */
const whenName = (w) =>
  w == null ? '' : w.all ? w.all.map(whenName).join(' and ') : w.not ? `not ${whenName(w.not)}` : w.param ? (w.is !== undefined ? `${w.param} ${w.is}` : w.min != null ? `${w.param} ≥ ${w.min}` : `${w.param} ≤ ${w.max}`) : JSON.stringify(w);

/* ---------------------------------------------------------------- the kinds */

/** The drawn list (with each item's `when`) and the voxels (b's parts and their conditions) of a kind. */
function kindDesign(kind, b) {
  const h1 = oldPrims(kind, 0.1), h2 = oldPrims(kind, 0.05);
  if (kind === 'barrel' || kind === 'crate' || kind === 'sacks') {
    const B = build(kind, {});
    const cnt = byCount(kind, 'count', REF[kind].count);
    // (the prims: one a barrel, crate or sack, in order)
    const conds = voxelBody(b, kind, h1, h2, (i) => countFrom(i + 1));
    B.list.forEach((q, i) => (q.when = countFrom(cnt[i])));
    if (kind === 'barrel') {
      // a barrel's head on or off: lids 'on' / 'off' (else each as made); the other's parts from a build with them turned
      const Lo = propLayout('barrel', { seed: 1, ...REF.barrel });
      const flipped = OLD.buildProp('barrel', { seed: 1, ...REF.barrel, layout: { barrels: Lo.barrels.map((x) => ({ ...x, lid: !x.lid })) } }).parts;
      const per = B.list.length / Lo.barrels.length;
      const extra = [];
      Lo.barrels.forEach((x, k) => {
        const i = k * per + per - 1, a = B.list[i], f = flipped.list[i];
        if (!!a.inst || !!f.inst || a.name === f.name) throw new Error('barrel: its lid is not its last part');
        const on = { param: 'lids', is: 'on' }, off = { param: 'lids', is: 'off' };
        a.when = and(countFrom(k + 1), x.lid ? { not: off } : { not: on });
        extra.push({ ...f, id: 10000 + i, when: and(countFrom(k + 1), x.lid ? off : on) });
      });
      B.list.push(...extra);
    }
    return { B, conds };
  }
  if (kind === 'hive') {
    const B = build(kind, {});
    // (bench, two legs, then three parts a skep; the skeps laid for three: a count of 1 or 2 hides the last)
    B.list.forEach((q, i) => (q.when = i < 3 ? undefined : countFrom(Math.floor((i - 3) / 3) + 1)));
    const conds = voxelBody(b, kind, h1, h2, (i) => (i < 3 ? undefined : countFrom(i - 2)));
    return { B, conds };
  }
  if (kind === 'cart') {
    const A = build(kind, { load: 'sacks' }), H = build(kind, { load: 'hay' });
    let k = 0;
    const sig = (q) => q.geos.map((g) => g.attributes.position.array.join(',')).join('|');
    while (k < A.list.length && k < H.list.length && sig(A.list[k]) === sig(H.list[k]) && A.list[k].name === H.list[k].name) k++;
    const hay = { param: 'load', is: 'hay' };
    A.list.forEach((q, i) => (q.when = i >= k ? { not: hay } : undefined));
    A.list.push(...H.list.slice(k).map((q, j) => ({ ...q, id: 10000 + j, follow: q.follow != null && q.follow >= k ? 10000 + q.follow - k : q.follow, when: hay })));
    const P1h = oldPrims(kind, 0.1, { load: 'hay' }), P2h = oldPrims(kind, 0.05, { load: 'hay' });
    const last = h1.length - 1;
    const conds = voxelBody(b, kind, [...h1, P1h[last]], [...h2, P2h[last]], (i) => (i === last ? { not: hay } : i === last + 1 ? hay : undefined));
    return { B: A, conds };
  }
  if (kind === 'stall') {
    const A = build(kind, {});
    const Lo = propLayout('stall', { seed: 1 });
    const other = Lo.stripes === 'red' ? 'blue' : 'red';
    const O = OLD.buildProp('stall', { seed: 1, layout: { ...Lo, stripes: other } }).parts;
    A.list.forEach((q, i) => {
      const t = O.list[i].tint;
      if (t.some((v, a) => v !== q.tint[a])) q.tintWhen = [[{ param: 'stripes', is: other }, t]];
    });
    const conds = voxelBody(b, kind, h1, h2, undefined, {
      custom: (bb, nm, p) => {
        // (the awning: a 2 mm cloth sloping from the back's top down to the front)
        const { W, D, H } = Lo;
        slope(bb, nm, -W / 2 - 0.15, W / 2 + 0.15, -D / 2, H - 0.02, D / 2 + 0.4, H - 0.02 - 0.45, 0.002);
      },
    });
    return { B: A, conds, stripes: Lo.stripes };
  }
  if (kind === 'forge') {
    const Lo = propLayout('forge', { seed: 1 });
    const conds = voxelBody(b, kind, h1, h2, undefined, {
      custom: (bb, nm) => {
        // (the lean-to roof: shingles 1.5 cm from the back wall's top down to the front)
        const { W, D, H, back } = Lo;
        slope(bb, nm, -W / 2 - 0.3, W / 2 + 0.3, -D / 2 - 0.2, H + 0.2, D / 2 + 0.4, back, 0.015);
      },
    });
    return { B: build(kind, {}), conds };
  }
  if (kind === 'well') {
    const Lo = propLayout('well', { seed: 1 });
    const conds = voxelBody(b, kind, h1, h2, undefined, {
      custom: (bb, nm, p) => {
        if (p.shape !== 'gable') throw new Error('well: a ' + p.shape);
        // (its little roof: 2 cm of shingles on the posts)
        bb.gable(nm, p.x0, p.x1, p.y0, p.half, p.rise, 0.02);
      },
    });
    return { B: build(kind, {}), conds, Lo };
  }
  if (kind === 'woodpile') {
    const B = build(kind, {});
    // (the logs: the first n shown, `logs` of them; the pile's voxels a row a slab, shown while its row has a log)
    const logs = B.list.filter((q) => q.name === 'log');
    logs.forEach((q, i) => (q.when = { param: 'logs', min: i + 1 }));
    const Lo = propLayout('woodpile', { seed: 1, ...REF.woodpile });
    const rows = Math.round(Lo.H / 0.14);
    const ys = logs.map((q) => q.matrix.elements[13]);
    const first = Array.from({ length: rows }, (_, r) => ys.findIndex((y) => Math.abs(y - (0.08 + r * 0.135)) < 0.03));
    const pile = h1[0];
    const P1 = [], P2 = [], W = [];
    for (let r = 0; r < rows; r++) {
      const y0 = (Lo.H * r) / rows, y1 = (Lo.H * (r + 1)) / rows;
      P1.push({ ...pile, min: [pile.min[0], y0, pile.min[2]], max: [pile.max[0], y1, pile.max[2]] });
      P2.push(P1[r]);
      W.push({ param: 'logs', min: first[r] + 1 });
    }
    const conds = voxelBody(b, kind, [...P1, ...h1.slice(1)], [...P2, ...h2.slice(1)], (i) => W[i], { name: (p, i) => (i < rows ? `Woodpile row ${i + 1} (voxels)` : undefined) });
    return { B, conds, logs: logs.length };
  }
  return { B: build(kind, {}), conds: voxelBody(b, kind, h1, h2) };
}

/** standBuilding's p ↦ where it went, to 1e-7 m (its own rounds to 1e-4: a copy's place must be the old one's to 1e-6). */
function standAt(b) {
  standBuilding(b);
  const d = b.root.position.toArray();
  return (p) => p.map((v, a) => r7(v + d[a]));
}

/* ---------------------------------------------------------------- the pieces stored once */

const pieceDesigns = new Map(); // id → design

/** A shape's piece (its file: one part, drawn), deduplicated by its triangles and look. */
function shapePiece(kind, key, shape) {
  const id = `props/village/parts/${kebab(kind)}-${kebab(key)}`;
  if (!pieceDesigns.has(id))
    pieceDesigns.set(id, () => {
      const b = Building();
      const nm = `${title(key.replace(/\d+x\d+$/, ''))} (${shape.mat}, drawn)`;
      b.part(nm, LOOK_MATERIAL[shape.mat] ?? 'wood', undefined, ['drawn', `look:${shape.mat}`]);
      b.parts.get(nm).g.add(new THREE.Mesh(shape.geo.clone(), b.parts.get(nm).mat));
      return { b, kg: 1, hp: 10, zones: 1, levels: false, name: `${title(kebab(key).replace(/-/g, ' '))} (the village’s ${NAME[kind].toLowerCase()})`, tags: ['village', 'prop', 'part', shape.mat], category: 'Props', kind: 'thing', notes: `A repeated piece of the village’s ${NAME[kind].toLowerCase()} (render/villageProps.js ${key} at ${PROP_REV}), stored once (FEAT-200, PLAN3 HN): its file places it, one entry a copy with its tint (render/villageDrawing.js draws them instanced).` };
    });
  return id;
}

let LOOK_MATERIAL;

/** A prop's design: { b, layout, … }. */
async function propDesign(kind) {
  ({ LOOK_MATERIAL } = await import('../src/models/villageHouseDesign.js'));
  if (kind === 'fence') return fenceDesign();
  const b = Building();
  const D = kindDesign(kind, b);
  const B = D.B;
  const { groups, tris, pieces, insts } = storeParts(B, b, { allDrawn: true, whenName });
  for (const [nm, w] of Object.entries(D.conds)) b.parts.get(nm).when = w;
  // (the drawn parts' conditions on their parts too: the voxels' parts carry theirs)
  const at = standAt(b);
  const parts = insts.map((q) => {
    const shape = B.shapes.get(q.inst);
    const mid = shapeMiddle(shape.geo);
    const Dm = decomposeMatrix(q.matrix.elements);
    const w = new THREE.Vector3(...mid).applyMatrix4(q.matrix);
    return { object: shapePiece(kind, q.inst, shape), inst: q.inst, at: at([w.x, w.y, w.z]).map(r7), rot: Dm.rotation.map((v) => r7((v * 180) / Math.PI)), scale: Dm.scale.map(r7), tint: q.tint.map(r7), ...(q.when ? { when: q.when } : {}), ...(q.name ? { name: q.name } : {}) };
  });
  const points = {
    origin: { type: 'origin', at: at([0, 0, 0]), note: 'the middle of its footprint on the ground: the frame its scene places it in, its drawing’s and its voxels’' },
    drawing: { type: 'drawing', at: at([0, 0, 0]), kind, groups, pieces: round(pieces, r7), marks: round(B.marks ?? []), note: 'what render/villageDrawing.js draws: each part of the file’s groups (its triangles in order), its tint (tintWhen: by a parameter), what it follows and when it is shown' },
  };
  if (kind === 'hive') {
    const Lo = propLayout('hive', { seed: 1, ...REF.hive });
    Lo.entrances.forEach((e, k) => (points[`entrance${k + 1}`] = { type: 'entrance', at: at(e), ...(k ? { when: countFrom(k + 1) } : {}), note: 'a skep’s entrance: its colony (sim/insects.js)' }));
  }
  return finish(kind, b, { points, parts }, { groups, tris }, D);
}

/** The entry's parameters and the rest. */
function finish(kind, b, layout, check, D = {}) {
  const params = JSON.parse(JSON.stringify(VILLAGE_PROP_PARAMS[kind]));
  if (kind === 'woodpile') params.logs.max = params.logs.value = D.logs;
  if (kind === 'stall') params.stripes.value = D.stripes;
  const said = Object.entries(params).map(([k, s]) => `${k} (${s.label})`).join('; ');
  return {
    b, layout, params, kg: KG[kind], hp: 80, zones: 1, name: NAME[kind], tags: [kind, 'village', 'prop'], category: 'From the code: buildings and props', kind: 'thing',
    notes: `The village’s ${NAME[kind].toLowerCase()}, its file its source (FEAT-200, PLAN3 HN): its drawing part by part as render/villageProps.js drew it at seed 1 (${PROP_REV}), its repeated shapes stored once and placed by its layout, its voxels meshes of what models/villageProp.js voxelized. Its parameters, set per placement in the scene (the editor, the assistant): ${said}.`,
    check,
  };
}

/** The fence: its first post here, the rest and the rails pieces repeated along its length. */
function fenceDesign() {
  const kind = 'fence';
  const B = build(kind, {});
  const Lo = propLayout(kind, { seed: 1, ...REF.fence });
  const P1 = oldPrims(kind, 0.1);
  const n = Lo.posts.length - 1, L = Lo.L, bay0 = L / n;
  const nom = (k) => -L / 2 + k * bay0;
  // the items: post k and its cap (two each), then each bay's two rails
  const postItems = (k) => B.list.slice(2 * k, 2 * k + 2);
  const railItems = (k) => B.list.slice(2 * (n + 1) + 2 * k, 2 * (n + 1) + 2 * k + 2);
  const postPrim = (k) => P1[k];
  const railPrims = (k) => P1.slice(n + 1).filter((p) => Math.abs(p.min[0] - Lo.posts[k].x) < 1e-9);
  // a piece of drawn items and voxel prims, in its nominal frame (its post's nominal x at 0)
  const piece = (id, label, items, prims, x0) => {
    const b = Building();
    const shift = (g) => g.clone().translate(-x0, 0, 0);
    const partTints = {};
    for (const [i, q] of items.entries()) {
      // (a part an item: its own tint, drawn as an instance of its own: models/buildingFile.js buildingDrawing)
      const nm = `${title(q.name || q.mat)} ${i + 1} (${q.mat}, drawn)`;
      partTints[nm] = q.tint;
      b.part(nm, LOOK_MATERIAL[q.mat] ?? 'wood', undefined, ['drawn', `look:${q.mat}`]);
      for (const g of q.geos) b.parts.get(nm).g.add(new THREE.Mesh(shift(g), b.parts.get(nm).mat));
    }
    for (const p of prims) {
      const nm = p.density != null ? 'Fence rails (voxels)' : 'Fence posts (voxels)';
      b.part(nm, 'wood', materialColor('wood'), ['hidden', ...(p.density != null ? [`density:${p.density}`] : [])]);
      b.box(nm, [p.min[0] - x0, p.min[1], p.min[2]], [p.max[0] - x0, p.max[1], p.max[2]]);
    }
    return { id, b, partTints, label };
  };
  const made = [];
  // (post 0 the file's own; posts 1, 2, 3 and the rails of bays 0, 1, 2 pieces, laid round again along a longer fence)
  for (const k of [1, 2, 3]) made.push({ k, kindOf: 'post', ...piece(`props/village/parts/fence-post-${k}`, `post ${k}`, postItems(k), [postPrim(k)], nom(k)) });
  for (const k of [0, 1, 2]) made.push({ k, kindOf: 'rails', ...piece(`props/village/parts/fence-rails-${k + 1}`, `rails of bay ${k + 1}`, railItems(k), railPrims(k), nom(k)) });
  // the file itself: post 0 in place
  const b = Building();
  const items0 = postItems(0);
  const own = { list: items0.map((q, i) => ({ ...q, id: i, follow: q.follow != null ? q.follow - items0[0].id : null })), marks: [] };
  const { groups, tris, pieces } = storeParts(own, b, { allDrawn: true });
  const p0 = postPrim(0);
  b.part('Fence posts (voxels)', 'wood', materialColor('wood'), ['hidden']);
  b.box('Fence posts (voxels)', p0.min, p0.max);
  const at = standAt(b);
  const e = at([0, 0, 0]); // (where the maker's origin was at the reference length: its x the first post's nominal + L / 2)
  const s0 = e[0] - L / 2; // (the first post's nominal x in the file's frame)
  const parts = [];
  for (const M of made) {
    const box = new THREE.Box3().setFromObject(M.b.root);
    const c = [(box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2];
    const y = r7(c[1] + (e[1] - 0)), z = r7(c[2] + e[2]);
    const J = M.k;
    const entry =
      M.kindOf === 'post'
        ? { object: M.id, inst: M.id.split('/').pop(), at: [`=${r7(s0 + c[0])} + ${J}*$bay`, y, z], repeat: { axis: 'x', count: J === 3 ? '=floor($n/3)' : `=max(0, floor(($n - ${J})/3) + 1)`, spacing: '=3*$bay' }, tint: [1, 1, 1], name: 'post' }
        : { object: M.id, inst: M.id.split('/').pop(), at: [`=${r7(s0)} + ${J}*$bay + ${r7(c[0])}*$sx`, y, z], scale: ['$sx', 1, 1], repeat: { axis: 'x', count: `=max(0, floor(($n - 1 - ${J})/3) + 1)`, spacing: '=3*$bay' }, tint: [1, 1, 1], name: 'rail' };
    parts.push(entry);
    pieceDesigns.set(M.id, () => ({ b: M.b, kg: 4, hp: 10, zones: 1, levels: false, name: `Fence ${M.label} (the village’s)`, tags: ['village', 'prop', 'part', 'fence'], category: 'Props', kind: 'thing', notes: `The village fence’s ${M.label} (render/villageProps.js at ${PROP_REV}, seed 1), stored once (FEAT-200, PLAN3 HN): drawn (each part’s tint its drawing’s) and its voxels (hidden), laid along a fence of any length by props/village/fence’s layout.`, partTints: M.partTints }));
  }
  const points = {
    origin: { type: 'origin', at: [`=${r7(s0)} + $length/2`, e[1], e[2]], note: 'the fence’s middle on the ground: its first post (this file’s own) at -length / 2' },
    drawing: { type: 'drawing', at: [0, 0, 0], kind, groups, pieces: round(pieces, r7), marks: [], note: 'the first post and its cap; the other posts and the rails are its layout’s pieces' },
  };
  return finish(kind, b, { points, parts }, { groups, tris });
}

/* ---------------------------------------------------------------- writing */

async function bakeAndWrite(id, R) {
  // (its rev and creation the committed entry's: made again, the same rev)
  let old = null;
  try {
    old = JSON.parse(execFileSync('git', ['show', `HEAD:public/library/objects/${id}/entry.json`], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
  } catch {}
  const conds = Object.fromEntries([...R.b.parts].filter(([, P]) => P.when).map(([n, P]) => [n, P.when]));
  const { entry, files } = await bakeBuilding(id, R, old);
  let E = entry;
  // (a part's condition: models/buildingFile.js buildingPrims reads it against the ctx)
  const own = (p) => p.name.split(' / ').pop();
  E = { ...E, parts: E.parts.map((p) => ({ ...p, ...(conds[own(p)] ? { when: conds[own(p)] } : {}), ...(R.partTints?.[own(p)] ? { tint: R.partTints[own(p)].map(r7) } : {}) })) };
  if (R.params) E = { ...E, params: R.params };
  await writeObject(ROOT, { entry: E, files });
  console.log(id, E.parts.length, 'parts', files.map((f) => `${f.name} ${Math.round((f.data.length * 3) / 4 / 1024)} KB`).join(', '));
}

const args = process.argv.slice(2);
if (process.argv[1]?.endsWith('makePropFiles.mjs') && !args.includes('--check')) {
  const kinds = args.length ? args : Object.keys(REF);
  const designs = {};
  for (const k of kinds) designs[k] = await propDesign(k);
  for (const [id, f] of pieceDesigns) await bakeAndWrite(id, f());
  for (const k of kinds) await bakeAndWrite(VILLAGE_PROP_FILES[k], designs[k]);
}

/* ---------------------------------------------------------------- the check: the files against the old code */

/** A Parts list as comparable parts: { mat, tint, pos (world triangles) }, solo and instanced apart, in a stable order. */
function flat(B) {
  const out = [];
  const tri = (g, m) => {
    const G = (g.index ? g.toNonIndexed() : g).clone();
    if (m) G.applyMatrix4(m);
    return Array.from(G.attributes.position.array);
  };
  for (const q of B.list) {
    const pos = q.inst ? tri(B.shapes.get(q.inst).geo, q.matrix) : q.geos.flatMap((g) => tri(g));
    out.push({ mat: q.inst ? B.shapes.get(q.inst).mat : q.mat, tint: q.tint, pos, inst: !!q.inst, detail: !!q.detail, lit: q.lit ?? 0 });
  }
  const key = (x) => `${x.inst ? 1 : 0}|${x.mat}|${x.pos.length}|${x.pos.slice(0, 3).map((v) => v.toFixed(3)).join(',')}|${x.pos.slice(-3).map((v) => v.toFixed(3)).join(',')}`;
  return out.filter((x) => x.pos.length).sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}

/** The old drawing and the file's at a placement's params: { parts, tris, dPos (m), dTint }. */
async function compareDrawing(kind, params, oldParams = params) {
  const { buildingDrawing } = await import('../src/models/buildingFile.js');
  const { partsFromDrawing } = await import('../src/render/villageKit.js');
  const O = flat(OLD.buildProp(kind, { seed: 1, ...REF[kind], ...oldParams }).parts);
  const Nw = flat(partsFromDrawing(buildingDrawing(VILLAGE_PROP_FILES[kind], propCtx(kind, { ...REF[kind], ...params }))));
  let dPos = 0, dTint = 0, tris = 0;
  if (O.length !== Nw.length) return { parts: `${O.length} → ${Nw.length}`, dPos: Infinity, dTint: Infinity, tris };
  // (each old part with the file's nearest of its material and size: their order is not the same)
  const pool = new Map();
  for (const n of Nw) {
    const k = `${n.mat}|${n.pos.length}`;
    if (!pool.has(k)) pool.set(k, []);
    pool.get(k).push(n);
  }
  const dist = (o, n) => {
    let d = 0;
    for (let k = 0; k < o.pos.length; k += Math.max(3, 3 * Math.floor(o.pos.length / 60))) d = Math.max(d, Math.abs(o.pos[k] - n.pos[k]), Math.abs(o.pos[k + 1] - n.pos[k + 1]), Math.abs(o.pos[k + 2] - n.pos[k + 2]));
    return d;
  };
  for (const o of O) {
    const L = pool.get(`${o.mat}|${o.pos.length}`);
    if (!L?.length) return { parts: O.length, tris, dPos: Infinity, dTint: Infinity, missing: o.mat };
    let bi = 0, bd = Infinity;
    L.forEach((n, i) => {
      const d = dist(o, n);
      if (d < bd) (bd = d), (bi = i);
    });
    const n = L.splice(bi, 1)[0];
    for (let k = 0; k < o.pos.length; k++) dPos = Math.max(dPos, Math.abs(o.pos[k] - n.pos[k]));
    for (let a = 0; a < 3; a++) dTint = Math.max(dTint, Math.abs(o.tint[a] - n.tint[a]));
    tris += o.pos.length / 9;
  }
  return { parts: O.length, tris, dPos, dTint };
}

/** The voxels of the old model and of the file at h: { mat: [count, kg] } each. */
async function compareVoxels(kind, params, h = 0.1, oldParams = params) {
  const { MODELS } = await import('../src/models/index.js');
  const { buildScene } = await import('../src/models/voxelizer.js');
  const { MATERIALS } = await import('../src/sim/materials.js');
  MODELS.__oldVillageProp = OLD_MODEL;
  const one = (type, p) => {
    const { world: w } = buildScene({ world: { size: [12, 6, 12], h, ground: 'none' }, objects: [{ type, params: { kind, seed: 1, ...REF[kind], ...p }, x: 6, z: 6 }] });
    const out = {};
    for (let i = 0; i < w.mat.length; i++) {
      if (!w.mat[i]) continue;
      const M = MATERIALS[w.mat[i]];
      const r = (out[M.name ?? w.mat[i]] ??= [0, 0]);
      r[0]++;
      r[1] += w.dens[i] * (M.density ?? 0) * h ** 3;
    }
    return out;
  };
  return { old: one('__oldVillageProp', oldParams), now: one('villageProp', params) };
}

/** Its fire old and now: lit in its middle, the voxels alight and its burnt mass at 10, 20, 30 s (h 0.1). */
async function compareBurn(kind, params, oldParams = params) {
  const { MODELS } = await import('../src/models/index.js');
  const { createSimulation } = await import('../src/sim/createSimulation.js');
  const { F_BURNING } = await import('../src/sim/world.js');
  const MATS = await import('../src/sim/materials.js');
  MODELS.__oldVillageProp = OLD_MODEL;
  const run = (type, p) => {
    const sim = createSimulation({ world: { size: [7, 4, 7], h: 0.1, ground: 'soil' }, objects: [{ type, params: { kind, seed: 1, ...REF[kind], ...p }, x: 3.5, z: 3.5 }] });
    const w = sim.world;
    const { MAT } = MATS;
    const own = () => {
      let n = 0, b = 0;
      for (let i = 0; i < w.mat.length; i++) {
        if (!w.mat[i] || w.mat[i] === MAT.soil || w.mat[i] === MAT.air) continue;
        n++;
        if (w.flags[i] & F_BURNING) b++;
      }
      return [n, b];
    };
    const [n0] = own();
    sim.ignite([3.5, 0.4, 3.5], 0.6);
    const out = [];
    for (let t = 1; t <= 300; t++) {
      sim.step(0.1);
      if (t % 100 === 0) {
        const [n, b] = own();
        out.push(`${t / 10} s: ${b} alight, ${n0 - n} of ${n0} gone`);
      }
    }
    return out.join('; ');
  };
  return { old: run('__oldVillageProp', oldParams), now: run('villageProp', params) };
}

const CASES = {
  barrel: [[{}], [{ count: 1 }], [{ count: 2 }], [{ count: 3 }], [{ lids: 'on' }, 'lidsOn'], [{ lids: 'off' }, 'lidsOff']],
  crate: [[{}], [{ count: 1 }], [{ count: 3 }]],
  sacks: [[{}], [{ count: 1 }], [{ count: 4 }]],
  hive: [[{}]],
  cart: [[{}], [{ load: 'hay' }]],
  fence: [[{}]],
  woodpile: [[{}]],
  stall: [[{}], [{ stripes: 'blue' }, 'blue']],
  well: [[{}]], lantern: [[{}]], forge: [[{}]], dung: [[{}]],
};
/** The old code's params for a case its builder had no parameter for (lids, stripes: its layout turned). */
function oldParamsOf(kind, p, how) {
  if (how === 'lidsOn' || how === 'lidsOff') {
    const Lo = propLayout('barrel', { seed: 1, ...REF.barrel, ...p });
    return { ...p, layout: { barrels: Lo.barrels.map((x) => ({ ...x, lid: how === 'lidsOn' })) } };
  }
  if (how === 'blue') return { ...p, layout: { ...propLayout('stall', { seed: 1 }), stripes: 'blue' } };
  return p;
}

if (args.includes('--check')) {
  let bad = 0;
  const kinds = args.filter((a) => !a.startsWith('--'));
  for (const kind of kinds.length ? kinds : Object.keys(REF)) {
    for (const [p, how] of CASES[kind]) {
      const r = await compareDrawing(kind, p, oldParamsOf(kind, p, how));
      const ok = r.dPos <= 1e-6 && r.dTint <= 1e-6;
      if (!ok) bad++;
      console.log(`${ok ? 'ok ' : 'BAD'} ${kind} ${JSON.stringify(p)}: ${r.parts} parts, ${r.tris} triangles, max ${r.dPos.toExponential(2)} m, tint ${r.dTint.toExponential(2)}`);
    }
    if (args.includes('--burn') && ['barrel', 'crate', 'cart', 'woodpile', 'hive', 'fence', 'stall', 'sacks'].includes(kind)) {
      const r = await compareBurn(kind, { ...REF[kind] }, {});
      console.log(`    fire, old: ${r.old}\n    fire, now: ${r.now}`);
    }
    if (args.includes('--voxels')) {
      const v = await compareVoxels(kind, { ...REF[kind] }, 0.1, {});
      const mats = [...new Set([...Object.keys(v.old), ...Object.keys(v.now)])];
      console.log(`    voxels at 0.1 m: ${mats.map((m) => `${m} ${v.old[m]?.[0] ?? 0} → ${v.now[m]?.[0] ?? 0} (${(v.old[m]?.[1] ?? 0).toFixed(1)} → ${(v.now[m]?.[1] ?? 0).toFixed(1)} kg)`).join(', ')}`);
    }
  }
  if (bad) process.exitCode = 1;
}

export { propDesign, REF, build, oldPrims, OLD, OLD_MODEL, propCtx };
