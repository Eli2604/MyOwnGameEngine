/**
 * The city's buildings as files (FEAT-200, PLAN3 HI group 5): a generator that writes one file per parameter set
 * (kind, width, depth, floors, floor height, shops below; the floor plan they make: src/city/plan.js floorPlan), its
 * repeated modules stored once as pieces and placed by its layout (src/rig/rigLayout.js):
 *
 *   - a storey's facade (its outer walls round its windows and its doors out, 30 cm): one piece for every storey that
 *     has the same openings (the upper floors of a block are one), placed in that storey's frame;
 *   - the floor slab over a storey (20 cm concrete): whole, or round the stair core when its inside is built;
 *   - a storey's inside (its masonry and plasterboard walls, 20 cm, round their doors; the wall between the flights):
 *     one piece for every storey of the same plan; a storey's stair (two flights and the half landing) and the rail
 *     round the well at the top, each one piece;
 *   - the roof (a flat roof's parapet, its felt and the plant on it; a terraced house's boards, tiles and gable ends);
 *   - the entrance's canopy;
 *   each piece's file named by what it is (buildings/city/parts/<name>-<hash of its shape>): a piece the same in many sets
 *   (the stair of a storey height, the slab of a footprint, the upper floors' facade of a block) stored once for all;
 *   - the windows: a window of each size (its pane in a frame of four members, wood or aluminium) a row a wall a
 *     storey, repeated along it; the curtains (buildings/parts/curtain); the inner doors' leaves
 *     (buildings/parts/door-leaf), each its own name.
 *
 * Each storey has its frame (f0 … : at "$y<k>"): the model (models/cityBuilding.js) builds a band of its floors by its
 * ctx: f<k> (storey k is built), t<k> (it is the band's top: its slab whole, the rail at its stair), y<k> (where it
 * stands), inside (full detail: the insides, the doors' leaves, the curtains, the slabs round the core), coarse (the
 * city's metre grid: no floors inside), fine (a fine grid: the canopy), roofed (the band reaches the roof). The doors'
 * names and whether they stand open are its `door` points'; its rooms its `room` spaces, each in its storey's frame.
 *
 *   CITY_WALLS                     the walls by kind: [material, palette]
 *   cityFabric(p)                  the parameters that make the fabric (the rest, its colour and furniture, the seed's)
 *   cityBuildingFileId(p)          its file's id: buildings/city/<kind>-<W>x<D>-<F>x<H>[-mixed]-<its plan's hash>
 *   cityBuildingDesign(p)          { main: { b, layout, plan, … } (bakeBuilding's), pieces: [{ id, R }] }
 *   makeCityBuildingFiles(p)       → [{ id, entry, files }]: its pieces' files and its own (the caller writes them)
 *   cityBuildingFileFor(p)         node and the page: the files made and kept in memory unless read; its id
 */
import * as THREE from 'three';
import { Building, bakeBuilding } from './buildingDesign.js';
import { floorPlan, WT, IW, CORE_W } from '../city/plan.js';

export const CITY_WALLS = {
  apartments: ['brick', ['#8a4b3a', '#9a6a4f', '#7a5a4a', '#b49a7a', '#a35a40']],
  house: ['brick', ['#8a4b3a', '#7d3f30', '#a0705a', '#6f5a50']],
  offices: ['concrete', ['#9aa0a6', '#b5b2aa', '#7f8790', '#c8c4ba']],
  shop: ['concrete', ['#c9c0b0', '#b0a898', '#d8d0c0']],
  school: ['brick', ['#a0603a']],
  hospital: ['concrete', ['#e2e2dc']],
  police: ['brick', ['#6f6a66']],
  fire: ['brick', ['#9a3a2a']],
};

const ST = 0.2; // a floor slab
const PT = 0.25; // a flat roof's parapet
const FLIGHT = (CORE_W - 0.2) / 2;
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const v4 = (a) => a.map(r4);
const DEFAULTS = { kind: 'apartments', width: 20, depth: 14, floors: 3, floorH: 2.8, mixed: false, seed: 1 };

/** The parameters that make its fabric, filled in; seed: the plan's (a flat's size). */
export function cityFabric(p = {}) {
  const q = { ...DEFAULTS, ...p };
  return { kind: q.kind, width: +q.width, depth: +q.depth, floors: Math.max(1, Math.round(q.floors)), floorH: +q.floorH, mixed: !!q.mixed, seed: q.seed };
}

/** Its plan (src/city/plan.js), as its parameters make it. */
const planOf = (f) => floorPlan({ id: 'b', width: f.width, depth: f.depth, floors: f.floors, floorH: f.floorH, kind: f.kind, mixed: f.mixed, seed: f.seed });

const hash = (s) => {
  let x = 2166136261;
  for (let k = 0; k < s.length; k++) x = Math.imul(x ^ s.charCodeAt(k), 16777619) >>> 0;
  return x.toString(36).slice(0, 6);
};
/** Where the city buildings' shared pieces are (their ids: <name>-<hash of their shape>). */
export const CITY_PARTS = 'buildings/city/parts/';

/** A piece's shape about its middle (its parts' names, materials, colours, tags and every corner): its file's hash. */
function shapeHash(b, mid) {
  b.root.updateMatrixWorld(true);
  const out = [];
  const v = new THREE.Vector3();
  for (const [n, P] of b.parts) {
    out.push(n, P.material, P.mat.color.getHexString(), (P.tags ?? []).join(','));
    P.g.traverse((m) => {
      if (!m.isMesh) return;
      const pos = m.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        out.push(r4(v.x - mid[0]), r4(v.y - mid[1]), r4(v.z - mid[2]));
      }
    });
  }
  const s = out.join(' ');
  // (two hashes of it: 60 bits, no two pieces of the city's hundreds alike by chance)
  let a = 2166136261, c = 5381;
  for (let k = 0; k < s.length; k++) {
    a = Math.imul(a ^ s.charCodeAt(k), 16777619) >>> 0;
    c = (Math.imul(c, 33) + s.charCodeAt(k)) >>> 0;
  }
  return a.toString(36).padStart(6, '0').slice(0, 6) + c.toString(36).padStart(6, '0').slice(0, 6);
}

/** What of the plan its fabric is (its rooms' kinds, rects and outer sides, its doors, its core): two seeds with one plan share a file. */
const planKey = (P) => JSON.stringify([P.W, P.D, P.floorH, P.core.rect, P.core.entry, P.levels.map((L) => [L.rooms.map((r) => [r.kind, r.rect, r.outer, r.unit]), L.doors.map((d) => [d.id, d.a, d.b, d.p, d.axis, d.w, d.kind])])]);

/** Its file's id (one for each plan its parameters make). */
export function cityBuildingFileId(p = {}) {
  const f = cityFabric(p);
  const P = planOf(f);
  const n = (v) => String(r4(v)).replace('.', '_');
  return `buildings/city/${f.kind}-${n(f.width)}x${n(f.depth)}-${f.floors}x${n(f.floorH)}${f.mixed ? '-mixed' : ''}-${hash(planKey(P))}`;
}

/** Does room rect b lie across side `side` of rect a (sharing some of that wall)? */
function touches(a, b, side) {
  const e = 0.02;
  if (side === 'x0') return Math.abs(b[2] - a[0]) < e && b[1] < a[3] - e && b[3] > a[1] + e;
  if (side === 'x1') return Math.abs(b[0] - a[2]) < e && b[1] < a[3] - e && b[3] > a[1] + e;
  if (side === 'z0') return Math.abs(b[3] - a[1]) < e && b[0] < a[2] - e && b[2] > a[0] + e;
  return Math.abs(b[1] - a[3]) < e && b[0] < a[2] - e && b[2] > a[0] + e;
}
/** A point of the stair core: a along its entry side (0..CORE_W), b in from it; a box of it. */
function coreMap(core) {
  const [x0, z0, x1, z1] = core.rect;
  const depth = core.entry === 'u0' ? x1 - x0 : z1 - z0;
  const map = core.entry === 'u0' ? (a, b) => [x0 + b, z0 + a] : (a, b) => [x0 + a, z1 - b];
  const boxAB = (a0, b0, a1, b1, y0, y1) => {
    const [p, q] = map(a0, b0), [r, s] = map(a1, b1);
    return [[Math.min(p, r), y0, Math.min(q, s)], [Math.max(p, r), y1, Math.max(q, s)]];
  };
  return { depth, boxAB };
}

/** The windows of a storey of the plan (its frame: y from its floor): [{ side, c, w, y0, y1, curtain }]. */
function windowsOf(L, P, kind) {
  const hx = P.W / 2, hz = P.D / 2, H = P.floorH;
  const outDoors = L.floor === 0 ? L.doors.filter((d) => d.b === null) : [];
  const out = [];
  for (const r of L.rooms) {
    for (const side of r.outer) {
      const alongX = side === 'z0' || side === 'z1';
      const [a0, a1] = alongX ? [r.rect[0], r.rect[2]] : [r.rect[1], r.rect[3]];
      const len = a1 - a0;
      const shopFront = r.kind === 'shop' && side === 'z1' && L.floor === 0;
      const wide = ['office', 'classroom', 'ward', 'meeting', 'shop', 'garage', 'dorm'].includes(r.kind);
      const ww = shopFront ? Math.min(3, len - 1) : r.kind === 'bathroom' ? 0.6 : wide ? 1.8 : 1.2;
      if (len < ww + 0.6 || (r.kind === 'stairs' && side !== 'z0' && side !== 'z1')) continue;
      const n = Math.max(1, Math.floor((len - 0.4) / (ww + (shopFront ? 0.4 : wide ? 0.6 : 1.4))));
      const sill = shopFront ? 0.3 : r.kind === 'bathroom' ? 1.5 : r.kind === 'stairs' ? 1.2 : 0.9;
      const head = Math.min(H - ST - 0.35, shopFront ? 2.8 : 2.2);
      for (let k = 0; k < n; k++) {
        const c = a0 + (len * (k + 0.5)) / n;
        if (side === 'z1' && outDoors.some((d) => Math.abs(d.p[0] - c) < (d.w + ww) / 2 + 0.25)) continue;
        out.push({ side, c: r4(c), w: r4(ww), y0: r4(sill), y1: r4(head), curtain: r.kind === 'living' || r.kind === 'bedroom' });
      }
    }
  }
  void hx, void hz, void kind;
  return out;
}

/** The outer doors of the ground floor: [{ x, w, tall, kind, name, leaf: [material, thickness, colour] }]. */
function outerDoorsOf(P, kind) {
  let no = 0;
  return P.levels[0].doors
    .filter((d) => d.b === null)
    .map((d) => {
      const tall = d.kind === 'garage' ? Math.min(P.floorH - ST - 0.2, 3.8) : 2.3;
      const glass = d.kind === 'shop' || (d.kind === 'entrance' && ['offices', 'hospital', 'shop', 'school', 'police'].includes(kind));
      const leaf = d.kind === 'garage' ? ['steel', 0.002, [0.7, 0.15, 0.12]] : glass ? ['glass', 0.01, [0.6, 0.7, 0.75]] : ['wood', 0.045, [0.35, 0.2, 0.12]];
      return { x: d.p[0], w: d.w, tall, kind: d.kind, name: `${d.kind === 'garage' ? 'bay door' : d.kind === 'shop' ? 'shop door' : 'front door'} ${++no}`, leaf };
    });
}

/** A piece being made: a Building of its parts; its middle (where the layout places it) when done. */
function piece(name) {
  const b = Building();
  return {
    b,
    name,
    middle() {
      b.root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(b.root);
      return box.isEmpty() ? null : v4([(box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2]);
    },
  };
}

/** The building of these parameters: its own file (the ground slab, its layout) and its pieces'. */
export function cityBuildingDesign(p = {}, id = null) {
  const f = cityFabric(p);
  id ??= cityBuildingFileId(f);
  const P = planOf(f);
  const { W, D, floorH: H, floors: F } = P;
  const hx = W / 2, hz = D / 2;
  const [wallMat] = CITY_WALLS[f.kind] ?? CITY_WALLS.apartments;
  const flat = f.kind !== 'house';
  const brickIn = ['house', 'apartments', 'school', 'police', 'fire'].includes(f.kind);
  const frameWood = f.kind === 'house' || f.kind === 'apartments';
  const pieces = new Map(); // key → { id, R, middle }
  const layout = { frames: {}, points: {}, spaces: {}, parts: [] };
  const put = (o) => layout.parts.push(o);
  /**
   * A piece stored once (its key: what it is made of in this building), its id: its file's name its shape's (what it
   * is made of about its middle: buildings/city/parts/<name>-<hash>), so a piece the same in another set is that file.
   */
  const stored = (key, name, make, R) => {
    if (pieces.has(key)) return pieces.get(key);
    const pc = piece(name);
    make(pc.b);
    const mid = pc.middle();
    if (!mid) return null;
    const pid = `${CITY_PARTS}${name.replace(/-\d+$/, '')}-${shapeHash(pc.b, mid)}`;
    const S = { id: pid, middle: mid, R: { b: pc.b, kg: R?.kg ?? 1000, hp: 2000, zones: 1, name: `City ${(R?.label ?? name).replace(/ of storey \d+$/, '').toLowerCase()} (${pid.split('-').pop()})`, tags: ['city', 'building', 'piece'], category: 'Buildings', levels: false, notes: 'A piece of the city’s buildings (models/cityBuildingDesign.js), stored once for every set it is in, placed by their layouts.' } };
    pieces.set(key, S);
    return S;
  };
  const place = (S, k, when, extra = {}) => S && put({ object: S.id, frame: k == null ? 'roof' : `f${k}`, at: S.middle, when, ...extra });

  // ---- the frames: a storey's at "$y<k>" (the model's: its band's floors from the ground), the roof's at "$yTop"
  for (let k = 0; k < F; k++) layout.frames[`f${k}`] = { at: [0, `$y${k}`, 0], note: `storey ${k}` };
  layout.frames.roof = { at: [0, '$yTop', 0], note: 'the roof (the top of the top storey)' };

  // ---- the facades: a storey's outer walls round its windows and doors out (one piece for the same openings)
  const doorsOut = outerDoorsOf(P, f.kind);
  for (const L of P.levels) {
    const k = L.floor;
    const wins = windowsOf(L, P, f.kind);
    const doors = k === 0 ? doorsOut : [];
    const key = 'facade:' + JSON.stringify([wins.map((w) => [w.side, w.c, w.w, w.y0, w.y1]), doors.map((d) => [d.x, d.w, d.tall, d.name, d.leaf])]);
    const S = stored(key, `facade-${k}`, (b) => {
      b.part('Outer walls', wallMat, undefined, ['anchored', 'vary:0.05']);
      const holes = { z1: [], z0: [], x0: [], x1: [] };
      for (const w of wins) holes[w.side].push([w.c - w.w / 2, w.c + w.w / 2, w.y0, w.y1]);
      for (const d of doors) holes.z1.push([d.x - d.w / 2, d.x + d.w / 2, 0, d.tall]);
      b.wall('Outer walls', 'x', [-hx, hx], [0, H], [hz - WT, hz], holes.z1);
      b.wall('Outer walls', 'x', [-hx, hx], [0, H], [-hz, -hz + WT], holes.z0);
      b.wall('Outer walls', 'z', [-hz + WT, hz - WT], [0, H], [-hx, -hx + WT], holes.x0);
      b.wall('Outer walls', 'z', [-hz + WT, hz - WT], [0, H], [hx - WT, hx], holes.x1);
      // its doors out: a leaf in the wall's middle (a front door's wood, a shop's glass, a garage's steel sheet)
      for (const d of doors) {
        const [m, th, colour] = d.leaf;
        // (its part's name not ending in a number: the bake reads a trailing number as a copy's)
        b.part(`${d.name} panel`, m, colour, [`door:${d.name}`]);
        b.box(`${d.name} panel`, [d.x - d.w / 2, 0, hz - WT / 2 - th / 2], [d.x + d.w / 2, d.tall, hz - WT / 2 + th / 2]);
      }
    }, { label: `Facade of storey ${k}`, kg: 2 * (W + D) * H * WT * 1800 });
    place(S, k, `f${k}`);
    // its windows: a pane in the wall's middle in a frame of four members, a row a wall (repeated along it)
    const rows = new Map();
    for (const w of wins) {
      const rk = [w.side, w.w, w.y0, w.y1, w.curtain].join('|');
      if (!rows.has(rk)) rows.set(rk, { ...w, at: [] });
      rows.get(rk).at.push(w.c);
    }
    const [frameId, fth] = frameWood ? ['buildings/parts/frame-wood', 0.05] : ['buildings/parts/frame-aluminium', 0.003];
    const fw = 0.06;
    for (const R of rows.values()) {
      const alongX = R.side === 'z0' || R.side === 'z1';
      const n = R.side === 'x0' ? -hx : R.side === 'x1' ? hx : R.side === 'z0' ? -hz : hz;
      const s = R.side === 'x0' || R.side === 'z0' ? 1 : -1;
      const mid = n + (s * WT) / 2, ym = (R.y0 + R.y1) / 2, wh = R.y1 - R.y0;
      // (its frame's along-axis is the wall's: x along the front and back, z along the ends; the members turned with it)
      const at = (u, y, v = 0) => v4(alongX ? [u, y, mid + v] : [mid + v, y, u]);
      const size = (su, sy, sn) => v4(alongX ? [su, sy, sn] : [sn, sy, su]);
      const repeat = { axis: alongX ? 'x' : 'z', at: R.at.map(r4) };
      // (a window of its size: its pane in a frame of four members, one piece for every set that has it, along x; turned
      // for a wall along z)
      const win = stored(`window:${R.w}|${wh}|${frameId}`, 'window', (b) => {
        b.part('Window glass', 'glass', [0.82, 0.9, 0.92]);
        b.box('Window glass', [-R.w / 2, -wh / 2, -0.003], [R.w / 2, wh / 2, 0.003]);
        if (R.w - 2 * fw > 0.1) {
          b.part('Window frames', frameWood ? 'wood' : 'aluminium', frameWood ? [0.92, 0.9, 0.86] : [0.55, 0.56, 0.58]);
          for (const sg of [-1, 1]) b.box('Window frames', [sg * (R.w / 2 - fw / 2) - fw / 2, -wh / 2, -fth / 2], [sg * (R.w / 2 - fw / 2) + fw / 2, wh / 2, fth / 2]);
          for (const sg of [-1, 1]) b.box('Window frames', [-R.w / 2 + fw, sg * (wh / 2 - fw / 2) - fw / 2, -fth / 2], [R.w / 2 - fw, sg * (wh / 2 - fw / 2) + fw / 2, fth / 2]);
        }
      }, { label: 'Window', kg: R.w * wh * 15 });
      if (win) put({ object: win.id, frame: `f${k}`, at: at(0, ym), ...(alongX ? {} : { rot: [0, 90, 0] }), repeat, when: `f${k}` });
      // (a curtain half drawn to one side, inside on its rail, in the living rooms and bedrooms: its inside's)
      if (R.curtain) {
        const u0 = -R.w / 2 - 0.15, u1 = -R.w / 2 + Math.max(0.3, R.w * 0.35);
        put({ object: 'buildings/parts/curtain', into: 'Curtains', frame: `f${k}`, at: at((u0 + u1) / 2, ym, s * (WT / 2 + 0.15)), scale: size(u1 - u0, wh + 0.4, 0.003), repeat, tags: ['anchored'], when: { all: [`f${k}`, 'inside'] } });
      }
    }
  }
  // the entrance's canopy (a block's; on a fine grid only: on the city's metre grid its one voxel was a lump)
  const mainDoor = P.entrances[0];
  const entrance = mainDoor && P.levels[0].doors.find((d) => d.id === mainDoor.door);
  if (entrance && flat) {
    const x = entrance.p[0], dw = entrance.w;
    const S = stored('canopy', 'canopy', (b) => {
      b.part('Canopy', 'concrete', [0.5, 0.5, 0.48], ['anchored']);
      b.box('Canopy', [x - dw / 2 - 0.6, 2.8, hz], [x + dw / 2 + 0.6, 2.95, hz + 1.4]);
    }, { label: 'Canopy', kg: 1500 });
    place(S, 0, { all: ['f0', 'fine'] });
  }

  // ---- the slabs over the storeys: whole (the band's top, the roof's; a shell's on a fine grid) or round the core
  const core = P.core.rect;
  const slabPiece = (holed) =>
    stored(holed ? 'slab-core' : 'slab', holed ? 'slab-core' : 'slab', (b) => {
      b.part('Floor slabs', 'concrete', [0.62, 0.62, 0.6], ['anchored']);
      const holes = holed ? [[[core[0], H - ST - 0.01, core[1]], [core[2], H + 0.01, core[3]]]] : [];
      b.hollow('Floor slabs', [-hx + WT, H - ST, -hz + WT], [hx - WT, H, hz - WT], holes);
    }, { label: holed ? 'Floor slab (round the stair core)' : 'Floor slab', kg: W * D * ST * 2400 });
  for (let k = 0; k < F; k++) {
    place(slabPiece(false), k, { all: [`f${k}`, { any: [`t${k}`, { all: ['!inside', '!coarse'] }] }] });
    place(slabPiece(true), k, { all: [`f${k}`, `!t${k}`, 'inside'] });
  }

  // ---- the roof
  const roof = stored('roof', 'roof', (b) => {
    if (flat) {
      // a parapet round it, its felt over the slab (only where the slab is not: on a fine grid a voxel of its own, thin;
      // where it shares the slab's voxel the slab's), the plant of an office or a hospital
      b.part('Parapet', wallMat, undefined, ['anchored', 'vary:0.05']);
      b.hollow('Parapet', [-hx, 0, -hz], [hx, 0.9, hz], [[[-hx + PT, -0.01, -hz + PT], [hx - PT, 0.91, hz - PT]]]);
      b.part('Roof felt', 'plastic', [0.42, 0.41, 0.39], ['fill']);
      b.box('Roof felt', [-hx + PT, 0, -hz + PT], [hx - PT, 0.005, hz - PT]);
      if (f.kind === 'offices' || f.kind === 'hospital') {
        b.part('Roof plant', 'steel', [0.7, 0.72, 0.7], ['density:0.15']);
        b.box('Roof plant', [hx - 4, 0, -hz + 1], [hx - 1.5, 1.2, -hz + 2.6]);
      }
    } else {
      // a terraced house's gable roof, its ridge along the street: boards (3 cm), tiles over them, its gable ends brick
      const pitch = (38 * Math.PI) / 180, oh = 0.3, half = hz + oh, rise = half * Math.tan(pitch);
      const y0 = -oh * Math.tan(pitch);
      b.part('Roof boards', 'wood', [0.5, 0.36, 0.24]);
      b.gable('Roof boards', -hx, hx, y0, half, rise, 0.03);
      b.part('Roof tiles', 'tiles', [0.55, 0.25, 0.18], ['cover']);
      b.gable('Roof tiles', -hx, hx, y0, half, rise, 0.024, 0.024);
      b.part('Gable walls', 'brick', undefined, ['anchored', 'fill']);
      const gr = hz * Math.tan(pitch);
      for (const x0 of [-hx, hx - WT]) b.prism('Gable walls', x0, x0 + WT, [-hz, 0], [hz, 0], [0, gr]);
    }
  }, { label: 'Roof', kg: W * D * 300 });
  place(roof, null, 'roofed');

  // ---- the insides: a storey's walls round their doors and the wall between the flights; its stair; the top's rail
  const { depth: coreD, boxAB } = coreMap(P.core);
  const { n: steps, rise, run } = P.core.stair;
  for (const L of P.levels) {
    const k = L.floor;
    const wtop = H - ST;
    const walls = new Map(); // (a wall once: both rooms on it name it)
    for (const r of L.rooms) {
      if (r.kind === 'corridor') continue;
      const [x0, z0, x1, z1] = r.rect;
      for (const side of ['x0', 'x1', 'z0', 'z1']) {
        if (r.outer.includes(side)) continue;
        const across = L.rooms.filter((q) => q !== r && touches(r.rect, q.rect, side));
        const same = r.unit && across.length && across.every((q) => q.unit === r.unit);
        const box = side === 'x0' || side === 'x1' ? [[(side === 'x0' ? x0 : x1) - IW / 2, 0, z0 - IW / 2], [(side === 'x0' ? x0 : x1) + IW / 2, wtop, z1 + IW / 2]] : [[x0 - IW / 2, 0, (side === 'z0' ? z0 : z1) - IW / 2], [x1 + IW / 2, wtop, (side === 'z0' ? z0 : z1) + IW / 2]];
        const wk = JSON.stringify(box.map(v4));
        if (!walls.has(wk) || !same) walls.set(wk, { box, party: !same });
      }
    }
    const holes = L.doors
      .filter((d) => d.b !== null)
      .map((d) => {
        const [x, z] = d.p, th = IW / 2 + 0.06, dh = d.kind === 'open' ? wtop + 0.01 : 2.1;
        return d.axis === 'x' ? [[x - d.w / 2, -0.01, z - th], [x + d.w / 2, dh, z + th]] : [[x - th, -0.01, z - d.w / 2], [x + th, dh, z + d.w / 2]];
      });
    const key = 'inside:' + JSON.stringify([[...walls.values()].map((w) => [w.box, w.party]), holes]);
    const S = stored(key, `inside-${k}`, (b) => {
      b.part('Party walls', brickIn ? 'brick' : 'concrete', [0.85, 0.83, 0.78], ['anchored']);
      b.part('Partitions', 'plaster', [0.92, 0.9, 0.86]);
      b.part('Core walls', 'concrete', [0.8, 0.79, 0.76], ['anchored']);
      for (const w of walls.values()) {
        const [lo, hi] = w.box;
        const mine = holes.filter(([a, c]) => a.every((v, i) => v < hi[i]) && c.every((v, i) => v > lo[i]));
        b.hollow(w.party ? 'Party walls' : 'Partitions', lo, hi, mine);
      }
      const [a, c] = boxAB(FLIGHT, 0, FLIGHT + 0.2, run, 0, wtop);
      b.box('Core walls', a, c);
    }, { label: `Inside of storey ${k}`, kg: 20000 });
    place(S, k, { all: [`f${k}`, 'inside'] });
    // the inner doors' leaves: the library's leaf stretched to the opening, each its own name (a flat's front door shut,
    // the doors inside it open: its `door` point says)
    for (const d of L.doors) {
      if (d.b === null || d.kind === 'open') continue;
      const ra = L.rooms.find((q) => q.id === d.a), rb = L.rooms.find((q) => q.id === d.b);
      const front = !!((ra?.kind === 'corridor' || rb?.kind === 'corridor') && (ra?.unit || rb?.unit));
      const name = `door ${d.id}`;
      const th = front ? 0.045 : 0.035;
      const [x, z] = d.p;
      put({ object: 'buildings/parts/door-leaf', into: front ? 'Flat doors' : 'Inner doors', tags: ['doors'], frame: `f${k}`, at: v4([x, 1.05, z]), ...(d.axis === 'z' ? { rot: [0, 90, 0] } : {}), scale: v4([d.w / 0.9, 2.1 / 1.95, th / 0.04]), when: { all: [`f${k}`, 'inside'] } });
      layout.points[`door${d.id.replace(/[^\w]/g, '_')}`] = { type: 'door', frame: `f${k}`, at: v4([x, 0, z]), door: name, ...(front ? {} : { open: true }), width: d.w, leaf: v4(d.axis === 'z' ? [th / 2, 2.1, d.w / 2] : [d.w / 2, 2.1, th / 2]), when: `f${k}` };
    }
  }
  // a storey's stair (up to the next: not on the band's top), the rail round the well (the band's top)
  const stair = stored('stair', 'stair', (b) => {
    b.part('Stairs', 'concrete', [0.7, 0.69, 0.66], ['anchored']);
    const T = run / steps;
    for (let i = 1; i <= steps; i++) {
      const y = i * rise;
      b.box('Stairs', ...boxAB(0, (i - 1) * T, FLIGHT, i * T, y - 0.3, y));
      const y2 = H / 2 + i * rise;
      b.box('Stairs', ...boxAB(FLIGHT + 0.2, run - i * T, CORE_W, run - (i - 1) * T, y2 - 0.3, y2));
    }
    b.box('Stairs', ...boxAB(0, run, CORE_W, coreD, H / 2 - 0.2, H / 2));
  }, { label: 'Stair (a storey)', kg: 6000 });
  const rail = stored('rail', 'rail', (b) => {
    b.part('Rail', 'steel', [0.3, 0.3, 0.32], ['anchored', 'density:0.3']);
    b.box('Rail', ...boxAB(0, 0, FLIGHT, 0.1, 0, 1.0));
  }, { label: 'Stair rail', kg: 40 });
  for (let k = 0; k < F; k++) {
    place(stair, k, { all: [`f${k}`, `!t${k}`, 'inside'] });
    place(rail, k, { all: [`t${k}`, 'inside'] });
  }
  // its doors out (their leaves the ground facade's), its rooms (in their storeys' frames)
  for (const d of doorsOut) layout.points[d.name.replace(/\s+/g, '_')] = { type: 'door', frame: 'f0', at: v4([d.x, 0, hz - WT / 2]), door: d.name, width: d.w, height: d.tall, kind: d.kind, when: 'f0' };
  for (const L of P.levels) for (const r of L.rooms) layout.spaces[`room_${r.id.replace(/[^\w]/g, '_')}`] = { type: 'room', frame: `f${L.floor}`, min: v4([r.rect[0], 0, r.rect[1]]), max: v4([r.rect[2], H - ST, r.rect[3]]), storey: L.floor, use: r.kind, ...(r.unit ? { unit: r.unit } : {}) };

  // ---- its own: the ground slab (20 cm: the file stands on its underside, its origin the slab's top)
  const b = Building();
  b.part('Ground slab', 'concrete', [0.62, 0.62, 0.6], ['anchored']);
  b.box('Ground slab', [-hx, 0, -hz], [hx, ST, hz]);
  layout.points.origin = { type: 'origin', at: [0, ST, 0], note: 'its ground floor’s top (its slab under it): the model’s origin' };
  layout.frames.f0.note = 'storey 0 (the ground floor): its y the model’s, the origin’s plus its band’s height';
  const LABEL = { apartments: 'Apartments', offices: 'Offices', shop: 'Shop', house: 'Terraced house', school: 'School', hospital: 'Hospital', police: 'Police station', fire: 'Fire station' };
  const main = {
    b,
    layout,
    kg: Math.round(W * D * F * 450),
    hp: 20000,
    zones: Math.max(1, F),
    name: `${LABEL[f.kind] ?? f.kind} (${r4(W)} × ${r4(D)} m, ${F} floor${F > 1 ? 's' : ''})`,
    tags: ['city', 'building', f.kind],
    generator: { model: 'cityBuilding', params: { kind: f.kind, width: f.width, depth: f.depth, floors: f.floors, floorH: f.floorH, mixed: f.mixed, seed: f.seed } },
    // (its plan: its storeys' rooms and doors, its units, its stair core, its entrances: what its model furnishes and
    // where its portals are, what the city's people walk, src/city/indoor.js; read from here, not made again)
    plan: planData(P),
    levels: false,
    notes: `A city building from its plan (models/cityBuildingDesign.js; src/city/plan.js): its storeys' facades, slabs, insides and stairs pieces (${pieces.size} for ${F} storeys, in ${CITY_PARTS}, shared with the other sets), its windows the library's pane and frames a row a wall, its doors' leaves; its band of floors, its detail and its colour the scene's (models/cityBuilding.js).`,
  };
  return { main, pieces: [...pieces.values()] };
}

/** A plan as its file keeps it (src/city/plan.js floorPlan's, less what is made again from it: the rooms' desks' grid). */
export function planData(P) {
  return {
    W: P.W, D: P.D, floorH: P.floorH, floors: P.floors, plan: P.plan, core: P.core, entrances: P.entrances,
    levels: P.levels.map((L) => ({ floor: L.floor, rooms: L.rooms.map((r) => ({ ...r })), doors: L.doors.map((d) => ({ ...d })) })),
    units: P.units,
  };
}

/**
 * Its files: its pieces' and its own (→ [{ id, entry, files }], its own last). skip: the ids of pieces already made (a
 * set of them, filled in): a piece shared with a set made before is not made again.
 */
export async function makeCityBuildingFiles(p = {}, id = null, skip = new Set()) {
  const { main, pieces } = cityBuildingDesign(p, id);
  const out = [];
  for (const S of pieces) {
    if (skip.has(S.id)) continue;
    skip.add(S.id);
    out.push({ id: S.id, ...(await bakeBuilding(S.id, S.R)) });
  }
  const mid = id ?? cityBuildingFileId(p);
  out.push({ id: mid, ...(await bakeBuilding(mid, main)) });
  return out;
}

/** The files of these parameters kept in memory (read as files would be) unless they are read: its id. */
export async function cityBuildingFileFor(p = {}) {
  const { registerBuildingFile, loadBuildingFiles, buildingRig } = await import('./buildingFile.js');
  const id = cityBuildingFileId(p);
  if (!buildingRig(id) && typeof window !== 'undefined') await loadBuildingFiles([id]).catch(() => {});
  if (buildingRig(id)) return id;
  // (its pieces read where the library has them: only those it has not made here)
  const { pieces } = cityBuildingDesign(p, id);
  const want = [...new Set(pieces.map((S) => S.id))];
  if (typeof window !== 'undefined') await Promise.all(want.map((q) => loadBuildingFiles([q]).catch(() => {})));
  for (const F of await makeCityBuildingFiles(p, id, new Set(want.filter((q) => buildingRig(q))))) registerBuildingFile(F.id, F.entry, F.files);
  return id;
}
