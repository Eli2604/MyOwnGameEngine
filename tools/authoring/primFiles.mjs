/**
 * A code model's prims to library files (FEAT-200, WP-E, code-to-files: "convert the src/models files that still lay
 * prims into library files, biggest first"). One way for all of them, so every model is moved the same:
 *
 *   1. its old builder (src/models/<model>.js at a commit, read from git: scripts/creatureFigures/lib.mjs oldModule) is
 *      run for each set of parameters the scenes place it with (public/examples/scenes/**, and its defaults), at the
 *      voxel size of the world it stands in, with the rng the scene builder gives it (models/voxelizer.js placeObject);
 *   2. its prims become a 📦 object's parts, a part a run of prims of the same fields (material, colour, mode, anchored,
 *      hidden…: kept whole in the part's `gen`, models/buildingFile.js lays each run in its turn): a box, cylinder,
 *      capsule, sphere, ellipsoid, cone or prism as its mesh; any other shape (a custom test, a height field, a gable's
 *      shell) as the voxels it filled at that size, merged into boxes;
 *   3. what else it built (props, heaters, doors, lights, spawn points: plain data) is kept as its layout's point
 *      `built`; its maker's frame as the point `origin`;
 *   4. the file is generated/<model>/<hash of its parameters> (models/primFile.js primFileId), listed in
 *      src/models/generatedFiles.js (read before a scene is built), and the model reads it (models/primFile.js primModel).
 *
 * The check (--check): the scene's voxels from the old builder against the file's, each material's volume (m³ of it: a
 * voxel's share times its size) and its voxels' count, at the size it was made for.
 *
 * An authoring tool (docs/engine/scripts.md), not an engine script: the files it wrote are committed and are the source.
 * Run it again only to make a file for a set of parameters no scene had (models/primFile.js warns when one is missing),
 * or to check a file against its old builder. Each model's revision and extra cases are MAKERS below (they were a
 * scripts/make<Model>Files.mjs each: git e0001b44).
 *
 *   node tools/authoring/primFiles.mjs <name …>           write the files of those (a MAKERS name or one of its models)
 *   node tools/authoring/primFiles.mjs <name …> --check   compare them with the old builder, voxel by voxel
 */
import * as THREE from 'three';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { oldModule, ROOT } from '../../scripts/creatureFigures/lib.mjs';
import { Building, bakeBuilding } from '../../src/world/gen/building/buildingDesign.js';
import { writeObject } from '../../scripts/devObjects.mjs';

const r4 = (v) => Math.round(v * 1e4) / 1e4;
/** A prim's fields that are its shape (the rest are what it is: kept whole on its part). */
const SHAPE_KEYS = new Set(['shape', 'min', 'max', 'a', 'b', 'r', 'c', 'base', 'height', 'x0', 'x1', 'y0', 'y1', 'z0', 'half', 'rise', 'shell', 'along', 'poly', 'hole', 'cell', 'nx', 'nz', 'lo', 'hi', 'bounds', 'test', 'densityAt', 'studAt']);
const MESHED = new Set(['box', 'cylinder', 'capsule', 'sphere', 'ellipsoid', 'cone', 'prism']);

/* ---------------------------------------------------------------- the scenes' placements */

/** Every placement of a model in the example scenes: [{ scene, params, h, owner }] (owner: its index among its world's objects). */
export function placements(model) {
  const out = [];
  const walk = (d) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (f.endsWith('.scene.json')) {
        const S = JSON.parse(readFileSync(p, 'utf8'));
        // (a world: its objects, its h; its zones each a world of its own)
        const world = (W, name) => {
          if (!W || typeof W !== 'object') return;
          const h = W.world?.h ?? 0.25;
          (W.objects ?? []).forEach((o, k) => {
            if (o?.type === model) out.push({ scene: name, params: o.params ?? {}, h, owner: k, rotation: o.rotation ?? 0, size: W.world?.size, y: typeof o.y === 'number' ? o.y : 0 });
          });
          for (const [z, Z] of Object.entries(W.zones ?? {})) world(Z, `${name}/${z}`);
        };
        world(S.scene ?? S, f.replace('.scene.json', ''));
      }
    }
  };
  walk(join(ROOT, 'public/examples/scenes'));
  return out;
}

/* ---------------------------------------------------------------- prims to meshes */

const orient = (g, a, b) => {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  if (d.lengthSq() > 1e-12) g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
};
/** A circle's radius for n sides of the same area (its voxels as many as the round prim's). */
const rArea = (r, n) => r * Math.sqrt((2 * Math.PI) / n / Math.sin((2 * Math.PI) / n));

/** A prim's shape as a closed mesh (its frame the model's), or null (not one of the meshed shapes). */
export function primGeometry(p, h) {
  const minT = h * 0.72;
  switch (p.shape) {
    case 'box': {
      // (thinner than a voxel: a voxel thick about its middle, as models/voxelizer.js lays a thin box)
      const s = [0, 1, 2].map((a) => Math.max(p.max[a] - p.min[a], h));
      return new THREE.BoxGeometry(...s).translate((p.min[0] + p.max[0]) / 2, (p.min[1] + p.max[1]) / 2, (p.min[2] + p.max[2]) / 2);
    }
    case 'cylinder': {
      const len = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]);
      const r = rArea(Math.max(p.r, minT), 16);
      return orient(new THREE.CylinderGeometry(r, r, Math.max(len, 1e-4), 16), p.a, p.b);
    }
    case 'capsule': {
      const len = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]);
      return orient(new THREE.CapsuleGeometry(rArea(Math.max(p.r, minT), 16), Math.max(len, 1e-4), 6, 16), p.a, p.b);
    }
    case 'sphere':
      return new THREE.IcosahedronGeometry(Math.max(p.r, minT) * 1.02, 3).translate(...p.c);
    case 'ellipsoid': {
      const [rx, ry, rz] = p.r.map((v) => Math.max(v, minT) * 1.02);
      return new THREE.IcosahedronGeometry(1, 3).scale(rx, ry, rz).translate(...p.c);
    }
    case 'cone':
      return new THREE.ConeGeometry(rArea(p.r, 16), p.height, 16).translate(p.base[0], p.base[1] + p.height / 2, p.base[2]);
    case 'prism': {
      // (its polygon in x-z, as the shape's (x, -z): extruded along y from y0 to y1)
      const S = new THREE.Shape(p.poly.map(([x, z]) => new THREE.Vector2(x, -z)));
      if (p.hole) S.holes.push(new THREE.Path(p.hole.map(([x, z]) => new THREE.Vector2(x, -z))));
      return new THREE.ExtrudeGeometry(S, { depth: p.y1 - p.y0, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, p.y0, 0);
    }
    default:
      return null;
  }
}

/** The voxel range models/voxelizer.js visits for a prim's bounds (in the model's frame, cell indices: x = i h, y = (j + 0.5) h, z = k h). */
function visitRange(p, lo, hi, h) {
  // (a voxel past its bounds each way (a test true outside them fills it); the model's origin on a voxel's middle across
  // and on a voxel's bottom face (the ground layer under it, which only an inGround prim takes))
  return [
    [Math.floor(lo[0] / h + 0.5) - 1, Math.ceil(hi[0] / h + 0.5) + 1],
    [Math.floor(lo[1] / h + 1) - 2, Math.ceil(hi[1] / h + 1)],
    [Math.floor(lo[2] / h + 0.5) - 1, Math.ceil(hi[2] / h + 0.5) + 1],
  ];
}

/**
 * The cells a prim fills at h, as models/voxelizer.js fills them: a box the middles it takes in (a face on a middle takes
 * it in; thinner than a voxel, one voxel about its middle), any other shape its test at each middle it visits.
 * → [[i, j, k], …] (x = i h, y = (j + 0.5) h, z = k h in the model's frame).
 */
/** (the frame put up between two voxels' middles by the placement being made for, m: models/primFile.js yPhase) */
let PHASE = 0;
export async function primCells(p, h) {
  const out = [];
  if (p.shape === 'box') {
    const EPS = 1e-6, off = [0, 0.5, 0], R = [];
    for (let a = 0; a < 3; a++) {
      let mn = p.min[a], mx = p.max[a];
      if (mx - mn < h) {
        const c = (mx + mn) / 2;
        (mn = c - h / 2), (mx = c + h / 2);
      }
      const s = a === 1 ? PHASE : 0;
      R.push([Math.ceil((mn + s - EPS) / h - off[a]), Math.floor((mx + s + EPS) / h - off[a])]);
    }
    // (under its floor too: a model put up off the ground (a camp on the water, a castle's foundations into its hill)
    // has them laid; on the ground the voxelizer leaves the ground layer and under it to the ground, as it did)
    for (let j = R[1][0]; j <= R[1][1]; j++) for (let k = R[2][0]; k <= R[2][1]; k++) for (let i = R[0][0]; i <= R[0][1]; i++) out.push([i, j, k]);
    return out;
  }
  const { insideFn } = await import('../../src/models/voxelizer.js');
  const { bounds, test } = insideFn(p, h);
  const up = (v) => [v[0], v[1] + PHASE, v[2]];
  const [[i0, i1], [j0, j1], [k0, k1]] = visitRange(p, up(bounds[0]), up(bounds[1]), h);
  for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) if (test(i * h, (j + 0.5) * h - PHASE, k * h)) out.push([i, j, k]);
  return out;
}

/** Cells as one closed geometry: runs along x merged into boxes (cells touch, never overlap). → geometry, or null. */
async function cellsGeometry(cells, h) {
  if (!cells.length) return null;
  const rows = new Map();
  for (const [i, j, k] of cells) {
    const key = `${j},${k}`;
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push(i);
  }
  const boxes = [];
  for (const [key, xs] of rows) {
    const [j, k] = key.split(',').map(Number);
    xs.sort((a, b) => a - b);
    let s = xs[0], prev = xs[0];
    for (let q = 1; q <= xs.length; q++) {
      const x = xs[q];
      if (x === prev + 1 || x === prev) {
        prev = x;
        continue;
      }
      boxes.push(new THREE.BoxGeometry((prev - s + 1) * h, h, h).translate(((s + prev) / 2) * h, (j + 0.5) * h - PHASE, k * h).toNonIndexed());
      (s = x), (prev = x);
    }
  }
  const { mergeGeometries } = await import('three/addons/utils/BufferGeometryUtils.js');
  return mergeGeometries(boxes);
}

/** The fields of a prim that are only what its voxels are (the rest make it a thing of the world: a door, a pipe…). */
const PLAIN_FIELDS = new Set(['material', 'color', 'variation', 'anchored', 'hidden', 'density', 'moisture', 'temp', 'finish', 'hull', 'inGround', 'cover', 'seed', 'mode', 'fill', 'name']);

/** What a prim is (its fields but its shape), as JSON (the key of its run). */
const propsOf = (p) => Object.fromEntries(Object.entries(p).filter(([k, v]) => !SHAPE_KEYS.has(k) && v !== undefined && typeof v !== 'function'));

/**
 * The builder's prims as a design (bakeBuilding's b): its parts in the order they are laid, each its prim fields (→ gens,
 * the part's `gen`), its shape the cells the prims filled. A run of prims that only set (no fill, replace, carve, chance
 * or door) is laid as the voxelizer left it, the last prim on a cell its owner: a part a kind of prim, none overlapping.
 * Any other prim is a part of its own, or joins the latest of its kind that nothing laid since overlaps (a door's prims
 * each its own: the world's door counts each prim's voxels). → { b, gens, sampled, dropped }.
 */
export async function primsDesign(prims, h) {
  const b = Building(), gens = {};
  let n = 0;
  const runs = [];
  const sampled = {}, dropped = new Set();
  const newPart = (key, props) => {
    const name = `${props.material ?? 'stone'} #${++n}`;
    b.part(name, props.material === 'air' || !props.material ? 'stone' : props.material, Array.isArray(props.color) ? props.color : undefined, []);
    gens[name] = props;
    const R = { key, name, boxes: [] };
    runs.push(R);
    return R;
  };
  const add = (R, g) => {
    g.computeBoundingBox();
    R.boxes.push(g.boundingBox.clone().expandByScalar(-1e-4));
    b.parts.get(R.name).g.add(new THREE.Mesh(g.index ? g.toNonIndexed() : g, b.parts.get(R.name).mat));
  };
  // (the block of prims that only set: each cell's last prim)
  let block = null;
  const flush = async () => {
    if (!block) return;
    const byKey = new Map();
    for (const [cell, key] of block.owner) {
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key).push(cell.split(',').map(Number));
    }
    for (const [key, cells] of byKey) {
      const g = await cellsGeometry(cells, h);
      if (g) add(newPart(key, block.props.get(key)), g);
    }
    block = null;
  };
  for (const p of prims) {
    for (const [k, v] of Object.entries(p)) if (typeof v === 'function' && !SHAPE_KEYS.has(k)) dropped.add(k);
    const props = propsOf(p);
    if (p.shape !== 'box') sampled[p.shape] = (sampled[p.shape] ?? 0) + 1;
    const cells = await primCells(p, h);
    // (a prim with a field that makes it a thing of the world (a door, a pickup, a gas or water pipe, a vessel…) is a
    // part of its own: the world keeps its voxels prim by prim)
    const plainOnly = Object.keys(props).every((k) => PLAIN_FIELDS.has(k));
    const setOnly = plainOnly && (props.mode ?? 'set') === 'set' && (props.fill ?? 1) >= 1;
    if (setOnly) {
      block ??= { owner: new Map(), props: new Map() };
      const key = JSON.stringify(props);
      block.props.set(key, props);
      for (const c of cells) {
        const ck = c.join(',');
        // (the last prim on a cell its owner: deleted first, so that the cell goes to the end, after the others)
        block.owner.delete(ck);
        block.owner.set(ck, key);
      }
      continue;
    }
    await flush();
    const g = await cellsGeometry(cells, h);
    if (!g) continue;
    const key = plainOnly ? JSON.stringify(props) : `own ${n + 1}`;
    g.computeBoundingBox();
    const bb = g.boundingBox.clone().expandByScalar(-1e-4);
    let run = null;
    for (let k = runs.length - 1; k >= 0; k--) {
      const R = runs[k];
      const hits = R.boxes.some((q) => q.intersectsBox(bb));
      if (R.key === key && !hits) {
        run = R;
        break;
      }
      if (hits) break;
    }
    add(run ?? newPart(key, props), g);
  }
  await flush();
  return { b, gens, sampled, dropped: [...dropped] };
}

/** The design stood on its base and centred across (as the bake will), and its maker's origin there: → its `origin` point. */
function stand(b) {
  b.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(b.root);
  const d = [-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2].map(r4);
  b.root.traverse((o) => o.isMesh && o.geometry.translate(...d));
  return { type: 'origin', at: d };
}

/** Plain data only (what JSON keeps), and what was not. */
function plain(v) {
  const lost = new Set();
  const walk = (x, path) => {
    if (typeof x === 'function') return void lost.add(path);
    if (x && typeof x === 'object') {
      if (ArrayBuffer.isView(x)) return Array.from(x);
      if (Array.isArray(x)) return x.map((y, i) => walk(y, path));
      return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, walk(y, `${path}.${k}`)]).filter(([, y]) => y !== undefined));
    }
    return x;
  };
  return { value: walk(v, 'built'), lost: [...lost] };
}

/* ---------------------------------------------------------------- the old builder run, the file written */

/** The old builder of a model at rev, run as the scene builder runs it: → what it returned. */
/** A model's module and export (def.module: its file's name under src/models, else the model's; def.export, else default). */
const where = (model, def = {}) => ({ path: `src/models/${def.module ?? model}.js`, name: def.export ?? (def.module ? model : 'default') });
export async function oldModel(model, rev, def = {}) {
  const W = where(model, def);
  // (an export's member, `SURVEIL_MODELS.guardedOffice`: a model the module keeps in its list)
  return W.name.split('.').reduce((o, k) => o?.[k], await oldModule(rev, W.path, { siblings: def.siblings ?? [] }));
}
export async function runOld(model, rev, { params = {}, h, owner = 0, def = {} }) {
  const M = await oldModel(model, rev, def);
  const { resolveParams } = await import('../../src/models/index.js');
  const P = resolveParams(M, params);
  let seed = (P.seed ?? 1) * 7919 + owner * 104729 + 17;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  let rig = null;
  if (M.rig != null) {
    const { sceneObjectRig } = await import('../../src/rig/rigFiles.js');
    rig = sceneObjectRig({ type: model, params }, M);
  }
  return { M, P, built: M.build(P, { h, rng, rig }) };
}

/** One placement's file: made from the old builder's output, written; → { id, entry, report }. */
export async function bakePrimFile({ model, rev, params, h, owner, def, name, notes, y = 0, tags = [], category = 'From the code: places' }) {
  const { primFileId, yPhase } = await import('../../src/models/primFile.js');
  const { M, P, built: all } = await runOld(model, rev, { params, h, owner, def });
  // (def.strip: what of the old output is another file's, put in by the model's pass (the catapult's brazier, its own
  // file): left out of this one)
  const built = def.strip ? def.strip(all) : all;
  const id = primFileId(model, P, { ...def, params: M.params }, h, y);
  const { prims = [], ...rest } = built;
  PHASE = yPhase(y, h) / 1000;
  let design;
  try {
    design = await primsDesign(prims, h);
  } finally {
    PHASE = 0;
  }
  const { b, gens, sampled, dropped } = design;
  const origin = stand(b);
  const kept = plain(rest);
  const layout = { points: { origin, built: { type: 'built', at: [0, 0, 0], built: kept.value, h, made: { rev, owner } } } };
  let old = null;
  try {
    old = JSON.parse(execFileSync('git', ['show', `HEAD:public/library/objects/${id}/entry.json`], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
  } catch {}
  const R = {
    b, layout, kg: null, hp: 400, zones: 1, levels: false, kind: 'thing', category,
    name: name ?? `${M.label} (${Object.entries(params).map(([k, v]) => `${k} ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(', ') || 'as made'})`,
    tags: ['generated', model, ...tags],
    notes: notes ?? `${M.label}: what models/${model}.js built at ${rev} for these parameters (${JSON.stringify(params)}), at ${h} m, its prims a part a run (FEAT-200, WP-E: tools/authoring/primFiles.mjs); models/${model}.js reads it.`,
  };
  const { entry, files } = await bakeBuilding(id, R, old);
  const own = (p) => p.name.split(' / ').pop();
  const E = { ...entry, kg: entry.kg ?? undefined, parts: entry.parts.map((p) => (gens[own(p)] ? { ...p, gen: { kind: 'prim', props: gens[own(p)] } } : p)) };
  if (E.kg == null) delete E.kg;
  await writeObject(ROOT, { entry: E, files });
  return { id, entry: E, report: { prims: prims.length, parts: Object.keys(gens).length, sampled, dropped, lost: kept.lost } };
}

/** src/models/generatedFiles.js: the generated files' ids (read before a scene is built), this model's set to `ids`. */
export function listFiles(model, ids) {
  const path = join(ROOT, 'src/models/generatedFiles.js');
  let all = [];
  try {
    const src = readFileSync(path, 'utf8');
    all = JSON.parse(/PRIM_FILES = (\[[\s\S]*?\]);/.exec(src)[1]);
  } catch {}
  all = [...new Set([...all.filter((id) => !id.startsWith(`generated/${model}/`)), ...ids])].sort();
  // (this model's files no longer made: gone from the library and its index)
  const dir = join(ROOT, 'public/library/objects/generated', model);
  try {
    for (const h of readdirSync(dir)) if (!ids.includes(`generated/${model}/${h}`)) rmSync(join(dir, h), { recursive: true, force: true });
  } catch {}
  const ip = join(ROOT, 'public/library/objects/index.json');
  const I = JSON.parse(readFileSync(ip, 'utf8'));
  const n = I.items.length;
  I.items = I.items.filter((q) => !q.id.startsWith(`generated/${model}/`) || ids.includes(q.id));
  if (I.items.length !== n) writeFileSync(ip, JSON.stringify(I, null, 1) + '\n');
  const body = `/**\r\n * The library files made from code models' builders (tools/authoring/primFiles.mjs; models/primFile.js reads them): read before a\r\n * scene is built (models/buildingFile.js BUILDING_FILES). Written by tools/authoring/primFiles.mjs: not edited by hand.\r\n */\r\nexport const PRIM_FILES = ${JSON.stringify(all, null, 2).replace(/\n/g, '\r\n')};\r\n`;
  writeFileSync(path, body);
}

/**
 * The scene's voxels from the old builder against the file's: each material's volume (m³) and voxel count at h.
 * → { lines, worst } (worst: the largest share a material's volume is off by, of those over 0.05 m³).
 */
export async function compareOld({ model, rev, params, h, owner, def, size, y = 0 }) {
  const { buildScene } = await import('../../src/models/voxelizer.js');
  const { MODELS } = await import('../../src/models/index.js');
  const { MATERIALS } = await import('../../src/sim/materials.js');
  const { M, built: oldBuilt } = await runOld(model, rev, { params, h, owner, def });
  // (put up off the ground by as much as it goes under its floor: what it lays there compared too)
  const { insideFn } = await import('../../src/models/voxelizer.js');
  const under = Math.max(0, ...oldBuilt.prims.map((q) => -insideFn(q, h).bounds[0][1]));
  // (and by the placement's offset between two voxels' middles: the file made for it)
  const { yPhase } = await import('../../src/models/primFile.js');
  const lift = (under > 0 ? Math.min(40, Math.ceil(under / h + 2) * h) : 0) + yPhase(y, h) / 1000;
  const count = (type) => {
    // (the same owner index: the old builder's rng as the scene's)
    const objects = [...Array(owner).fill(null).map(() => ({ type: '__none', params: {}, x: 0, z: 0 })), { type, params, x: size[0] / 2, z: size[2] / 2, ...(lift ? { y: lift } : {}) }];
    const { world: w } = buildScene({ world: { size: [size[0], size[1] + Math.ceil(lift), size[2]], h, ground: 'none' }, objects });
    const by = { __w: w };
    for (let i = 0; i < w.mat.length; i++) if (w.mat[i]) {
      const r = (by[MATERIALS[w.mat[i]].name] ??= [0, 0]);
      r[0]++;
      r[1] += w.dens[i] * h ** 3;
    }
    return by;
  };
  MODELS.__none = { label: 'none', params: {}, build: () => ({ prims: [] }) };
  MODELS.__old = M;
  const A = count('__old'), B = count(model);
  delete MODELS.__old;
  delete MODELS.__none;
  const lines = [];
  let worst = 0;
  // (voxel by voxel: its material and its density the same)
  const wa = A.__w, wb = B.__w;
  delete A.__w, delete B.__w;
  let diff = 0;
  for (let i = 0; i < wa.mat.length; i++) if (wa.mat[i] !== wb.mat[i] || Math.abs(wa.dens[i] - wb.dens[i]) > 1e-3 || wa.flags[i] !== wb.flags[i]) diff++;
  const solid = wa.mat.reduce((n, m) => n + (m ? 1 : 0), 0);
  lines.push(`  voxels: ${diff} of ${solid} differ (material, density or flags: anchored, hidden…)`);
  // (the world's lists the prims made: doors, gas pipes, vessels, hull, lights…: the same)
  const lists = [];
  for (const k of Object.keys(wa)) {
    const a = wa[k], b = wb[k];
    if (k === 'objectTree' || !Array.isArray(a) || a.length > 20000 || !a.length || typeof a[0] !== 'object') continue;
    let ja, jb;
    try {
      // (an id from a running count, a cloth's `cloth-<n>`: the second world's later, not a difference)
      const flat = (x) => JSON.stringify(x, (k, v) => (ArrayBuffer.isView(v) ? Array.from(v) : typeof v === 'function' || (k === 'id' && /^[a-z]+-\d+$/i.test(v)) ? undefined : v));
      (ja = flat(a)), (jb = flat(b));
    } catch {
      continue;
    }
    if (ja !== jb) lists.push(k);
  }
  lines.push(`  the world's lists: ${lists.length ? 'DIFFER: ' + lists.join(', ') : 'the same'}`);
  if (lists.length) worst = Math.max(worst, 1);
  worst = Math.max(worst, diff / Math.max(1, solid));
  // (what else it built: the same data)
  const { prims: _a, ...ra } = M.build(resolveP(M, params), { h, rng: rngOf(resolveP(M, params), owner), rig: null });
  const nowBuilt = MODELS[model].build(resolveP(M, params), { h });
  const { prims: _b, ...rb } = nowBuilt;
  const same = JSON.stringify(sortKeys(JSON.parse(JSON.stringify(ra)))) === JSON.stringify(sortKeys(rb));
  lines.push(`  what else it built (${Object.keys(ra).join(', ') || 'nothing'}): ${same ? 'the same' : 'DIFFERS'}`);
  if (!same) worst = Math.max(worst, 1);
  for (const m of new Set([...Object.keys(A), ...Object.keys(B)])) {
    const [na, va] = A[m] ?? [0, 0], [nb, vb] = B[m] ?? [0, 0];
    const off = Math.abs(vb - va) / Math.max(va, 1e-9);
    if (Math.max(va, vb) > 0.05) worst = Math.max(worst, off);
    lines.push(`  ${m}: ${na} → ${nb} voxels, ${va.toFixed(3)} → ${vb.toFixed(3)} m³ (${(off * 100).toFixed(1)} %)`);
  }
  return { lines, worst };
}

const resolveP = (M, params) => Object.fromEntries(Object.entries(M.params).map(([k, s]) => [k, params[k] ?? s.value]));
function rngOf(P, owner) {
  let seed = (P.seed ?? 1) * 7919 + owner * 104729 + 17;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
const sortKeys = (v) => (Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v);

/**
 * A model's files: writes them (the scenes' placements, `extra` and its defaults), or with `--check` compares each
 * with the old builder (exit 1 past `tolerance`).
 */
export async function runMaker({ model, rev, def: given = {}, size = [40, 12, 40], tolerance = 0.1, extra = [] }) {
  // (the parameters it is not shaped by: the model's own say, models/primFile.js primModel's `free`)
  const W = where(model, given);
  // (the models' index first: a model's module read first may come round to it half made, the frigate's by her world steps)
  const { MODELS: NOW } = await import('../../src/models/index.js');
  // (a model whose definition is a file, public/library/models/<model>.json: its registry entry, no module of its own)
  const now = NOW[model]?.fromFile ? NOW[model] : W.name.split('.').reduce((o, k) => o?.[k], await import(`../../${W.path}`));
  const def = { free: now.free ?? [], flags: now.flags ?? [], bake: now.bake ?? {}, ...given };
  const P = placements(model);
  // (and its defaults: what the editor places, at the scenes' first voxel size)
  const cases = [...P, ...extra, { scene: 'defaults', params: {}, h: def.h ?? P[0]?.h ?? 0.2, owner: 0 }];
  const { primFileId } = await import('../../src/models/primFile.js');
  const M = await oldModel(model, rev, def);
  const { resolveParams } = await import('../../src/models/index.js');
  // (one file a set of parameters: the first placement's h and owner)
  const seen = new Map();
  for (const c of cases) {
    // (a set it lays nothing by, models/primFile.js `bare`: no file)
    if (now.bare?.(resolveParams(M, c.params))) continue;
    const id = primFileId(model, resolveParams(M, c.params), { ...def, params: M.params }, c.h, c.y);
    if (!seen.has(id)) seen.set(id, c);
  }
  if (!process.argv.includes('--check')) {
    for (const [, c] of seen) {
      // (made with its free parameters at their defaults: the model's pass puts a placement's in)
      const params = { ...Object.fromEntries(Object.entries(c.params).filter(([k]) => !def.free.includes(k))), ...def.bake };
      const { id, report } = await bakePrimFile({ model, rev, def, ...c, params });
      console.log(id, `(${c.scene ?? 'defaults'}, h ${c.h}):`, JSON.stringify(report));
    }
    listFiles(model, [...seen.keys()]);
    return;
  }
  let bad = 0;
  // (every case: a placement whose free parameters differ reads the same file through the model's pass)
  const checked = new Set();
  for (const c of cases) {
    const id = primFileId(model, resolveParams(M, c.params), { ...def, params: M.params }, c.h, c.y);
    const key = JSON.stringify([c.params, c.h, c.owner, c.y ?? 0]);
    if (checked.has(key)) continue;
    checked.add(key);
    // (its world's size, twice across: the model laid in its middle, not where the scene has it)
    const S = c.size ? [c.size[0] * 2, c.size[1] + 2, c.size[2] * 2] : size;
    const { lines, worst } = await compareOld({ model, rev, def, ...c, size: S });
    console.log(`${id} (${c.scene ?? 'defaults'}, h ${c.h}): within ${(worst * 100).toFixed(1)} %`);
    for (const l of lines) console.log(l);
    if (worst > tolerance) bad++;
  }
  if (bad) {
    console.log(`${bad} off by more than ${(tolerance * 100).toFixed(0)} %`);
    process.exitCode = 1;
  }
}

/* ---------------------------------------------------------------- the models made so (their old builders' revisions) */

const fantasyCastle = { width: 24, depth: 26, keepHeight: 11, well: false, hall: false, foundation: 6 };
const hallwayTests = [{ length: 7 }, { length: 7, pipeIn: 'wall', ceiling: 'plain' }, { length: 6 }, { length: 8 }];
/** name → the runMaker calls (rev: the commit before the model's move to files; extra: cases the scenes do not place). */
export const MAKERS = {
  carrierBelow: [{
    model: 'carrierBelow', rev: 'a464b647', def: { module: 'carrier' }, extra: [
      // (its fire, gas line and systems set otherwise: test/carrier.test.js's rack fire after 1 s; the burst elsewhere, no sprinklers)
      { scene: 'test: rack fire after 1 s', params: { rackFireAfter: 1 }, h: 0.2, owner: 0 },
      { scene: 'burst at 0.7, no sprinklers', params: { gasPipeBurstAt: 0.7, gasPipePower: 300000, gasPipeBurstAfter: 60, sprinklers: false, inertSystem: false }, h: 0.2, owner: 0 },
      { scene: 'gas line only by fire', params: { gasPipeBurst: 'only by fire or blast' }, h: 0.2, owner: 0 },
      // (a second carrier's below decks: library/models/carrier.json gives its ladder down its own zone, test/carrierObject.test.js)
      { scene: 'a second carrier', params: { downTo: 'lower2', upTo: '..' }, h: 0.2, owner: 0 },
    ],
  }],
  castle: [{
    model: 'castle', rev: '482bb6a5', def: {}, size: [44, 22, 44], extra: [
      // (test/fantasy.test.js's: the fantasy castle with its portcullis down; its gates shut)
      { scene: 'the fantasy castle, portcullis down, gates shut', params: { ...fantasyCastle, portcullisDown: true, gateOpen: false }, h: 0.3, owner: 1 },
    ],
  }],
  castleCourt: [{
    model: 'castleCourt', rev: '8d06aff6', def: {}, size: [44, 12, 30], extra: [
      // (test/castleCourt.test.js's and test/shores.test.js's: the defaults at 0.3 m, put up 4.5 m)
      { scene: 'the tests\' court, put up 4.5 m', params: {}, h: 0.3, owner: 0, y: 4.5 },
      { scene: 'raised, its spouts pouring harder', params: { raised: true, spoutRate: 1.5 }, h: 0.3, owner: 0, y: 4.5 },
    ],
  }],
  catacombs: [{ model: 'catacombs', rev: 'fc89c188', size: [44, 6, 44] }],
  catapult: [{
    // (its frame: the old builder's first 18 prims; the brazier's after them)
    model: 'catapult', rev: '24d18cbb', def: { strip: (b) => ({ ...b, prims: b.prims.slice(0, 18), heaters: [] }) }, size: [12, 6, 16], extra: [
      { scene: 'no crew, a blue one, cold bolts', params: { crew: false, side: 'blue', burning: false, arm: 5, power: 40000 }, h: 0.25, owner: 0 },
    ],
  }],
  cryptChapel: [{ model: 'cryptChapel', rev: '3b48ab19', def: {}, size: [40, 8, 30], extra: [{ scene: 'no benches, a short passage', params: { benches: 0, passage: 3 }, h: 0.2, owner: 0 }] }],
  dustyAltar: [{
    model: 'dustyAltar', rev: '16f1383c', def: {}, size: [14, 6, 24], extra: [
      { scene: 'thick dust, no map, no webs, a clean gallery', params: { dust: 5, map: false, webs: false, galleryDust: 0 }, h: 0.1, owner: 0 },
      { scene: 'no torches, a short gallery', params: { torches: false, gallery: 2 }, h: 0.1, owner: 0 },
    ],
  }],
  fairground: [{
    model: 'fairground', rev: 'e381db53', def: {}, size: [26, 6, 14], extra: [
      { scene: 'fewer balloons, no man, quicker darts', params: { balloons: 3, board: 5, dartEvery: 1.5, carried: false }, h: 0.15, owner: 0 },
    ],
  }],
  frigate: [{
    model: 'frigate', rev: 'ba9d7d29', def: { module: 'frigate' }, size: [60, 16, 20], extra: [
      // (test/frigate.test.js's; and her gear, load and crew, which do not shape her)
      { scene: 'the test\'s, at 0.25 m', params: {}, h: 0.25, owner: 0 },
      { scene: 'British, veteran crew, rum aboard, her boat to the village', params: { nation: 'britain', crewLevel: 'veteran', cargo: 'rum', cargoKg: 20000, powder: 3000, boatTo: 'village', boatLabel: 'Ashore', sails: 'furled' }, h: 0.25, owner: 2 },
      { scene: 'unfurnished', params: { furnished: false }, h: 0.25, owner: 0 },
    ],
  }],
  guardedOffice: [{
    model: 'guardedOffice', rev: '7ee04adf', def: { module: 'surveillance', export: 'SURVEIL_MODELS.guardedOffice' }, size: [18, 6, 12], extra: [
      { scene: 'brick, red', params: { wallMaterial: 'brick', color: '#a05040' }, h: 0.25, owner: 0 },
      { scene: 'at 0.2 m', params: {}, h: 0.2, owner: 0 },
    ],
  }],
  hallway: [{
    model: 'hallway', rev: '96ffe937', size: [40, 8, 30], extra: [
      // (its burst, way out, extinguisher and sprinklers set otherwise: they read the same file)
      { scene: 'burst by fire only, powder, no way out', params: { burstTrigger: 'only by fire or blast', extinguisher: 'powder', sprinklers: false }, h: 0.1, owner: 0 },
      { scene: 'burst after 5 s at 300 kW, a way out', params: { burstAfter: 5, burstPower: 300000, exitTo: 'street', exitLabel: 'Door: the street' }, h: 0.1, owner: 0 },
      // (the tests' hallways: test/hallway.test.js, gpuAir.test.js, rooms.test.js)
      ...hallwayTests.map((params) => ({ scene: `the tests' ${JSON.stringify(params)}`, params, h: 0.1, owner: 0 })),
    ],
  }],
  militaryBase: [
    { model: 'hqBuilding', size: [30, 14, 20], extra: [{ scene: 'a door to nowhere', params: { width: 14, depth: 8, doorX: -3, doorTo: '' }, h: 0.5, owner: 6 }] },
    { model: 'barracks', size: [20, 8, 14] },
    { model: 'helipad', size: [20, 6, 20] },
    { model: 'guardPost', size: [16, 8, 16], extra: [{ scene: 'Kilo, no remote, lockdown', params: { roadWidth: 6, side: '-z', unit: 'Kilo', remote: false, lockdown: true }, h: 0.5, owner: 14 }] },
  ].map((o) => ({ ...o, rev: 'f015e5af', def: { module: 'militaryBase' } })),
  riverCamp: [{ model: 'riverCamp', rev: '16f1383c', def: {}, size: [40, 10, 60] }],
  seaColossus: [
    { model: 'seaColossus', size: [50, 46, 50], extra: [{ scene: 'its torch out', params: { sea: 8.75, bed: 7.5, rock: 9.5, lit: false }, h: 0.5, owner: 1 }] },
    { model: 'causeway', size: [180, 14, 20] },
    { model: 'waystone', size: [10, 6, 10], extra: [{ scene: 'a marker, unlit, no start', params: { lit: false, to: '', start: false }, h: 0.5, owner: 3 }, { scene: 'to the harbour, facing east', params: { to: 'harbour', label: 'Waystone: the harbour', facing: 90 }, h: 0.25, owner: 0 }] },
  ].map((o) => ({ ...o, rev: '9c705e08', def: { module: 'seaColossus' } })),
  shipSection: [{
    model: 'shipSection', rev: '39ad647f', def: {}, size: [20, 8, 10], extra: [
      // (test/decompression.test.js's and test/rooms.test.js's)
      { scene: 'the tests\' 12 m section', params: { length: 12, beam: 6, burstAfter: 9999 }, h: 0.2, owner: 0 },
      { scene: 'sprinklers, no stores, no blast, no ladder, a cooler burst', params: { sprinklers: true, cargo: false, burstBlast: 0, upTo: '', burstPower: 80000, burstAfter: 5 }, h: 0.2, owner: 0 },
      { scene: 'unfurnished', params: { furnished: false }, h: 0.2, owner: 0 },
    ],
  }],
  spaceship: [{
    model: 'spaceship', rev: '7190ba42', size: [40, 8, 20], extra: [
      // (her fire, cargo and sealing set otherwise: they read the same file)
      { scene: 'no fire, no cargo, no sealing', params: { fireAfter: 0, cargo: false, autoSeal: false }, h: 0.2, owner: 0 },
      { scene: 'a fire after 5 s', params: { fireAfter: 5 }, h: 0.2, owner: 0 },
      // (test/spaceshipDrawn.test.js: a ship of another size, drawn as her voxels)
      { scene: 'the tests\' 24 m ship', params: { length: 24, fireAfter: 0 }, h: 0.2, owner: 0 },
    ],
  }],
};

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('tools/authoring/primFiles.mjs')) {
  const names = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const all = Object.values(MAKERS).flat();
  const runs = names.flatMap((n) => MAKERS[n] ?? all.filter((m) => m.model === n));
  if (!names.length || runs.length === 0) {
    console.log(`node tools/authoring/primFiles.mjs <name …> [--check]: one of ${Object.keys(MAKERS).join(', ')} (or a model of one: ${all.map((m) => m.model).join(', ')})`);
    process.exitCode = names.length ? 1 : 0;
  } else for (const m of runs) await runMaker(m);
}
