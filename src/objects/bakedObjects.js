/**
 * More code-built objects as library files (FEAT-177): what the world draws with its own builders (render/*:
 * the creatures' figures, the detailed helicopter, the train, the shaped cars, the village's houses and
 * props, the docks' boat and sheers, the dolphin and the whale) baked as they are built, not rewritten: the
 * builder's Object3D (or its villageKit Parts) read into a design mesh (objects/design.js' form), a region
 * per part and colour, a piece per part, its moving groups as pivots, hit zones round its biggest pieces.
 * objects/codeObjects.js adds these recipes to CODE_OBJECT_EXAMPLES; scripts/codeObjects.mjs writes them. (FEAT-200: an
 * object whose builder is gone is its file, objects/fileObjects.js: the jet, the rocket truck, the tank, the detailed helicopter.)
 * o.looks keeps each region's look (its render/materials.js kind and options), its uv and its own texture (a builder's
 * DataTexture, its map or its bump: kept by bakedTextures as the region's map, a PNG in the .glb), o.frame 'own' the
 * builder's frame.
 *
 * Node or a browser (the builders lazily imported, each only when its object is made).
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { centreOnBase } from './meshBuild.js';
import { guessMaterial } from '../models/modelLibrary.js';
import { bakeMaterial } from './library.js';
import { encodePng } from './materialLayers.js';

const TAU = Math.PI * 2;
const r3 = (v) => v.map((x) => +x.toFixed(3));
const title = (s) => String(s).replace(/^[a-z]+:/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase()).trim();

/**
 * An Object3D as an object: root (its meshes, the hidden ones left out), parts: [[name, Object3D | [Object3D]]] (a mesh
 * belongs to the nearest one above it, else 'Body'), o: { skip: Object3Ds left out, material: { part: sim material },
 * pivots: [{ name, label, role, of: Object3D, axis (its own), min, max, parts }], physics, kind, zones (how many) }.
 * → { mesh, rig, pieces, hitZones, physics }.
 */
export function bakeObject(root, parts = [], o = {}) {
  root.updateMatrixWorld(true);
  const partOf = new Map();
  for (const [name, objs] of parts) for (const x of [objs].flat()) if (x?.isObject3D && !partOf.has(x)) partOf.set(x, name);
  const skip = new Set(o.skip ?? []);
  const shown = (m) => {
    for (let q = m; q; q = q.parent) if (!q.visible || skip.has(q)) return false;
    return true;
  };
  // (a region per part and colour: each mesh's triangles, by its material groups, moved into the root's frame;
  // not objects/design.js fromObject3D, whose region a mesh is: a house of hundreds of meshes would pass 255)
  const P = [], C = [], I = [], R = [], UV = [], regions = [], regOf = new Map();
  let anyCol = false, anyUv = false;
  const v = new THREE.Vector3();
  root.traverse((m) => {
    if (!m.isMesh || m.isInstancedMesh || !shown(m) || !m.geometry?.getAttribute('position')) return;
    let part = null;
    for (let q = m; q && !part; q = q.parent) part = partOf.get(q) ?? null;
    part ??= 'Body';
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    const g = weld(m.geometry, mats.length > 1, !!o.looks), pos = g.getAttribute('position'), col = g.getAttribute('color'), idx = g.index;
    const uvA = o.looks ? g.getAttribute('uv') : null;
    const reg = (mi) => {
      const M = mats[mi] ?? mats[0];
      const color = M?.color?.isColor ? `#${M.color.getHexString()}` : '#999999';
      // (o.looks: the look it is drawn with kept in the file, its render/materials.js kind and options, FEAT-200)
      const look = o.looks ? lookOf(M) : null;
      const tex = o.looks ? ownTexture(M) : null;
      const k = `${part}|${color}${look ? `|${JSON.stringify(look)}` : ''}${tex ? `|${tex.uuid}` : ''}`;
      if (!regOf.has(k)) {
        regOf.set(k, regions.length);
        regions.push({ name: `${part} / ${color}`, color, ...(look ? { look } : {}), ...(tex ? { _tex: tex } : {}), material: o.material?.[part] ?? guessMaterial(part, color, { metalness: M?.metalness ?? 0, opacity: M?.transparent ? M.opacity ?? 1 : 1 }), _col: M?.color?.isColor ? [M.color.r, M.color.g, M.color.b] : [0.6, 0.6, 0.6] });
      }
      return regOf.get(k);
    };
    const base = P.length / 3;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      P.push(v.x, v.y, v.z);
      if (col) (anyCol = true), C.push(col.getX(i), col.getY(i), col.getZ(i));
      else C.push(-1, -1, -1);
      if (o.looks) {
        if (uvA) (anyUv = true), UV.push(uvA.getX(i), uvA.getY(i));
        else UV.push(0, 0);
      }
    }
    const flip = m.matrixWorld.determinant() < 0;
    const count = idx ? idx.count : pos.count;
    const groups = mats.length > 1 && g.groups.length ? g.groups : [{ start: 0, count, materialIndex: 0 }];
    const ok = (j) => Number.isFinite(P[(base + j) * 3] + P[(base + j) * 3 + 1] + P[(base + j) * 3 + 2]);
    for (const grp of groups) {
      const r = reg(grp.materialIndex ?? 0);
      for (let i = grp.start; i + 2 < Math.min(count, grp.start + grp.count); i += 3) {
        const a = idx ? idx.getX(i) : i, b = idx ? idx.getX(i + 1) : i + 1, c = idx ? idx.getX(i + 2) : i + 2;
        // (none with a point not a number: a degenerate bit of a builder)
        if (!ok(a) || !ok(b) || !ok(c)) continue;
        if (flip) I.push(base + a, base + c, base + b);
        else I.push(base + a, base + b, base + c);
        R.push(r);
      }
    }
  });
  if (regions.length > 255) throw new Error(`${regions.length} regions: more than a mesh holds`);
  // (a point no triangle uses, or not a number: moved onto a used one, so the bounds stay true)
  const used = new Uint8Array(P.length / 3);
  for (const j of I) used[j] = 1;
  const j0 = I.length ? I[0] : 0;
  for (let j = 0; j < used.length; j++) if (!used[j]) for (let a = 0; a < 3; a++) P[j * 3 + a] = P[j0 * 3 + a];
  let colArr = null;
  if (anyCol) {
    colArr = Float32Array.from(C);
    for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) if (colArr[I[t + k] * 3] < 0) colArr.set(regions[R[t / 3]]._col, I[t + k] * 3);
  }
  for (const r of regions) delete r._col;
  const mesh = { pos: Float32Array.from(P), idx: Uint32Array.from(I), reg: Uint8Array.from(R), regions, col: colArr, uv: anyUv ? Float32Array.from(UV) : null, texture: null };
  return finish(mesh, root, o);
}

/** The look a builder's material was made with (render/materials.js mat/matUnique: its kind and options; userData.matSrc),
 * as a region's look in the file: { name, kind, color, draw: its options, plain values only }; null: not one of the library's. */
function lookOf(M) {
  const S = M?.userData?.matSrc;
  if (!S) return null;
  const draw = {};
  for (const [k, v] of Object.entries(S.opts ?? {})) {
    if (v == null) continue;
    if (k === 'color' || k === 'emissive') {
      const c = v?.isColor ? v : Array.isArray(v) ? new THREE.Color().setRGB(v[0], v[1], v[2], THREE.SRGBColorSpace) : new THREE.Color(v);
      draw[k] = `#${c.getHexString()}`;
    } else if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') draw[k] = v;
    // (a texture, a function: not kept; it draws without it; the builder's own map and bump: the region's map, 'own')
  }
  if (ownTexture(M)) {
    draw.map = 'own';
    if (S.opts.bumpMap === S.opts.map) draw.bumpMap = 'own';
  }
  return { name: S.kind, kind: S.kind, ...(draw.color ? { color: draw.color } : {}), draw };
}

/** The builder's own texture of a material (given to render/materials.js as its map: a DataTexture, its pixels at hand). */
function ownTexture(M) {
  const T = M?.userData?.matSrc?.opts?.map;
  return T?.isTexture && T.image?.data && T.image.width && T.image.height ? T : null;
}

const PNGS = new WeakMap();
/** A DataTexture as PNG bytes, its rows turned over (a DataTexture's first row is v = 0; a glTF image's top is). */
function texturePng(T) {
  if (!PNGS.has(T)) {
    const { data, width: w, height: h } = T.image;
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) rgba.set(data.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    const name = `${String(T.name || 'texture').replace(/[^\w-]+/g, '-')}.png`;
    PNGS.set(T, encodePng(rgba, w, h).then((data) => ({ name, mime: 'image/png', data })));
  }
  return PNGS.get(T);
}

/** A baked object's regions' own textures (o.looks: the builder's DataTextures) made their maps, PNGs the .glb keeps
 * (objects/glb.js writeGlb: the region's own map, with the mesh's uv). → the same object. */
export async function bakedTextures(B) {
  for (const r of B.mesh.regions) {
    if (!r._tex) continue;
    r.map = await texturePng(r._tex);
    delete r._tex;
  }
  return B;
}

/** A geometry's points welded by position (and colour), so a builder's unindexed triangles keep the file small; one of
 * several materials kept as it is (its groups count its triangles as they are). */
function weld(geo, keep, uv = false) {
  if (keep) return geo;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', geo.getAttribute('position'));
  if (uv && geo.getAttribute('uv')) g.setAttribute('uv', geo.getAttribute('uv'));
  if (geo.getAttribute('color')) g.setAttribute('color', geo.getAttribute('color'));
  if (geo.index) g.setIndex(geo.index);
  return mergeVertices(g, 1e-5);
}

/** The regions merged by part and colour, named so; the mesh on its base; pieces, pivots and zones. */
function finish(mesh, root, o) {
  const keep = new Map(), regions = [], partNames = [];
  const map = mesh.regions.map((r) => {
    const part = r.name.split(' / ')[0];
    const k = `${part}|${r.color}${r.look ? `|${JSON.stringify(r.look)}` : ''}${r._tex ? `|${r._tex.uuid}` : ''}`;
    if (!keep.has(k)) {
      if (!partNames.includes(part)) partNames.push(part);
      const same = regions.filter((q) => q.part === part).length;
      const material = o.material?.[part] ?? r.material ?? guessMaterial(part, r.color);
      keep.set(k, regions.length);
      regions.push({ part, name: same ? `${part} ${same + 1}` : part, color: r.color, material, ...(r.look ? { look: r.look } : {}), ...(r._tex ? { _tex: r._tex } : {}) });
    }
    return keep.get(k);
  });
  if (regions.length > 255) throw new Error(`${regions.length} regions: more than a mesh holds`);
  mesh.reg = Uint8Array.from(mesh.reg, (r) => map[r]);
  mesh.regions = regions.map(({ part: _p, ...r }) => ({ ...r, phys: { role: roleOf(r.material) } }));
  // (o.frame 'own': the builder's frame kept, the one the simulation places it in; else centred on its base)
  const d = o.frame === 'own' ? [0, 0, 0] : centreOnBase(mesh);
  const pieces = partNames.map((name) => {
    const idx = regions.map((r, k) => (r.part === name ? k : -1)).filter((k) => k >= 0);
    const material = regions[idx[0]].material;
    return { id: `piece-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, name, regions: idx, material, phys: { role: roleOf(material) }, tags: [] };
  });
  // hit zones: a box round each of its biggest pieces (by its triangles' bounds)
  const box = pieces.map(() => [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity], 0]);
  const pieceOfReg = new Map();
  pieces.forEach((p, k) => p.regions.forEach((r) => pieceOfReg.set(r, k)));
  for (let t = 0; t < mesh.reg.length; t++) {
    const B = box[pieceOfReg.get(mesh.reg[t])];
    B[2]++;
    for (let c = 0; c < 3; c++) {
      const i = mesh.idx[t * 3 + c] * 3;
      for (let a = 0; a < 3; a++) (B[0][a] = Math.min(B[0][a], mesh.pos[i + a])), (B[1][a] = Math.max(B[1][a], mesh.pos[i + a]));
    }
  }
  const vol = (B) => (B[2] ? (B[1][0] - B[0][0] + 0.05) * (B[1][1] - B[0][1] + 0.05) * (B[1][2] - B[0][2] + 0.05) : 0);
  const order = pieces.map((p, k) => k).filter((k) => box[k][2]).sort((a, b) => vol(box[b]) - vol(box[a])).slice(0, o.zones ?? 5);
  const hp = o.hp ?? 200;
  const hitZones = order.map((k, n) => {
    const [lo, hi] = box[k];
    const p = pieces[k];
    return { id: `zone-${p.id.slice(6)}`, name: p.name, shape: 'box', center: r3(lo.map((v, a) => (v + hi[a]) / 2)), size: r3(lo.map((v, a) => Math.max(0.05, hi[a] - v))), multiplier: n ? 1.2 : 1, hp: Math.round(hp * (n ? 0.5 : 1)), effect: o.effect ?? (p.material === 'glass' ? 'break' : 'none'), linkedPart: p.name };
  });
  let rig = o.rig ?? null;
  if (!rig && o.pivots?.length) {
    const v = new THREE.Vector3(), q = new THREE.Quaternion();
    const pivots = o.pivots.filter((P) => P.of).map((P) => {
      P.of.getWorldPosition(v);
      P.of.getWorldQuaternion(q);
      const ax = new THREE.Vector3(...(P.axis ?? [0, 1, 0])).applyQuaternion(q).normalize();
      return { name: P.name, label: P.label ?? title(P.name), role: P.role ?? 'other', at: r3([v.x + d[0], v.y + d[1], v.z + d[2]]), axis: r3([ax.x, ax.y, ax.z]), min: P.min ?? 0, max: P.max ?? TAU, parts: P.parts ?? [], ...(P.parent ? { parent: P.parent } : {}), ...(P.joint === 'slide' ? { joint: 'slide' } : {}) };
    });
    const lo = [0, 1, 2].map((a) => Math.min(...box.filter((B) => B[2]).map((B) => B[0][a])));
    const hi = [0, 1, 2].map((a) => Math.max(...box.filter((B) => B[2]).map((B) => B[1][a])));
    rig = { kind: 'pivots', like: o.like ?? 'other', height: +(hi[1] - lo[1]).toFixed(2), length: +(hi[0] - lo[0]).toFixed(2), width: +(hi[2] - lo[2]).toFixed(2), body: r3([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2]), pivots };
  }
  return { mesh, ...(rig ? { rig } : {}), pieces, hitZones, physics: o.physics ?? { environment: 'land', gravity: 1, buoyancy: 0, wind: 1 } };
}

const ROLE = { glass: 'glass', steel: 'metal part', aluminium: 'metal part', brass: 'metal part', copper: 'metal part', rubber: 'wheel' };
const roleOf = (m) => ROLE[m] ?? 'body';

/* ------------------------------------------------------------------ the village's Parts (render/villageKit.js) */

/** A palette key's colour and sim material (render/villageDrawing.js PALETTE: its library material, as a plain colour). */
const PALETTE = {
  stone: ['#8a8580', 'stone'], ashlar: ['#b8b2a6', 'stone'], plaster: ['#d8cfbf', 'plaster'], oak: ['#6b4e33', 'wood'], board: ['#8a6a48', 'wood'],
  tile: ['#a4553a', 'ceramic'], shingle: ['#6e5a48', 'wood'], thatch: ['#b59a5c', 'wood'], straw: ['#d8c07a', 'wood'], iron: ['#3a3836', 'steel'],
  steel: ['#8a8d90', 'steel'], glass: ['#9fb0b0', 'glass'], soil: ['#5a4632', 'stone'], leaf: ['#5d8a3c', 'wood'], petal: ['#e8e0e0', 'fabric'],
  bark: ['#5a4634', 'wood'], wood: ['#9a7a56', 'wood'], endgrain: ['#c8a878', 'wood'], cloth: ['#c8bca8', 'fabric'], rope: ['#a8946a', 'fabric'],
  net: ['#8a7a5a', 'fabric'], sack: ['#b8a888', 'fabric'], leather: ['#6a4a30', 'skin'], coal: ['#202020', 'stone'], cobble: ['#7a7570', 'stone'],
  weed: ['#4a5a30', 'wood'], barnacle: ['#c8c4b8', 'stone'], water: ['#33473f', 'glass'], brick: ['#9a4a38', 'brick'],
};

/** villageKit Parts as an Object3D: a mesh per part (its name, else its palette key), coloured by its key and tint. */
function partsObject(B) {
  const root = new THREE.Group();
  const mats = new Map();
  const matOf = (key, tint) => {
    const [hex] = PALETTE[key] ?? PALETTE.plaster;
    const c = new THREE.Color(hex);
    c.r *= tint[0] ?? 1, c.g *= tint[1] ?? 1, c.b *= tint[2] ?? 1;
    const k = `${key}|${c.getHexString()}`;
    if (!mats.has(k)) mats.set(k, bakeMaterial({ roughness: 1, color: c, transparent: PALETTE[key]?.[1] === 'glass', opacity: PALETTE[key]?.[1] === 'glass' ? 0.5 : 1 }));
    return mats.get(k);
  };
  const groups = new Map();
  for (const p of B.list) {
    // (one colour per part name: the first one's tint, so the regions stay few)
    const name = title(p.name || p.mat);
    if (!groups.has(name)) {
      const g = new THREE.Group();
      g.name = name;
      g.userData.mat = matOf(p.mat, p.tint ?? [1, 1, 1]);
      g.userData.key = p.mat;
      groups.set(name, g);
      root.add(g);
    }
    const g = groups.get(name);
    const geos = p.inst ? [B.shapes.get(p.inst).geo] : p.geos;
    for (const geo of geos) {
      if (!geo?.getAttribute?.('position')) continue;
      const m = new THREE.Mesh(geo, g.userData.mat);
      if (p.inst) {
        m.matrixAutoUpdate = false;
        m.matrix.copy(p.matrix);
      }
      g.add(m);
    }
  }
  return { root, parts: [...groups].map(([n, g]) => [n, g]), material: Object.fromEntries([...groups].map(([n, g]) => [n, (PALETTE[g.userData.key] ?? PALETTE.plaster)[1]])) };
}

const bakeParts = (B, o = {}) => {
  const P = partsObject(B);
  return bakeObject(P.root, P.parts, { ...o, material: { ...P.material, ...(o.material ?? {}) } });
};

/* ------------------------------------------------------------------ the builders */

async function creature(pick) {
  const { creatureMesh, creatureLike } = await import('./creatures.js');
  const mesh = await creatureMesh(pick);
  const like = creatureLike(pick);
  let rig = null;
  if (like) {
    try {
      const { fitQuadruped } = await import('./rigFit.js');
      rig = fitQuadruped(mesh.pos, { forward: '+z', like });
    } catch {
      rig = null; // (a fit that fails: kept unrigged, as saveCreatureObject does)
    }
  }
  // (creatureMesh: centred on its base already, its regions by part; finish() keeps them, adds pieces and zones)
  mesh.regions = mesh.regions.map((r) => ({ ...r, name: `${r.name.replace(/ \d+$/, '').replace(/ \(bone\)$/, '')} / ${r.name}` }));
  const B = finish(mesh, null, { rig, effect: 'blood', hp: 60, zones: 4 });
  return B;
}

async function train() {
  const { buildTrain } = await import('../render/railTrain.js');
  const T = buildTrain(1);
  const car = T.cars[0];
  const doors = (car.doors ?? []).flatMap((d) => d.leaves ?? []);
  return bakeObject(T.group, [['Doors', doors], ['Car', car.group]], { physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 0 }, hp: 1500, like: 'train', zones: 3 });
}

async function shapedCar(spec, color) {
  const { buildShapedCar } = await import('../render/carShape.js');
  const C = buildShapedCar({ spec, params: { bodyColor: color } });
  const parts = [['Glass', C.glass], ...C.wheels.map((w, k) => [`Wheel ${['FL', 'FR', 'RL', 'RR'][k] ?? k}`, w.steer]), ['Body', C.body]];
  return bakeObject(C.group, parts, {
    skip: [C.lamps],
    material: { Glass: 'glass', Body: 'steel', ...Object.fromEntries(C.wheels.map((w, k) => [`Wheel ${['FL', 'FR', 'RL', 'RR'][k] ?? k}`, 'rubber'])) },
    like: 'car',
    pivots: C.wheels.map((w, k) => ({ name: `wheel${['FL', 'FR', 'RL', 'RR'][k] ?? k}`, label: `Wheel ${['FL', 'FR', 'RL', 'RR'][k] ?? k}`, role: 'wheel', of: w.spin, axis: [0, 0, 1], min: -4, max: 4, parts: [`Wheel ${['FL', 'FR', 'RL', 'RR'][k] ?? k}`] })),
    hp: 420,
  });
}

async function rowBoatDetailed() {
  const { buildRowBoatMesh } = await import('../render/rowBoatMesh.js');
  const R = buildRowBoatMesh();
  const oars = (R.oars ?? []).map((o) => o.pivot ?? o.group ?? o).filter((x) => x?.isObject3D);
  return bakeObject(R.group, [['Oars', oars], ['Hull', R.hull?.isObject3D ? R.hull : R.group]], {
    material: { Oars: 'wood', Hull: 'wood' },
    like: 'boat',
    physics: { environment: 'sea', gravity: 1, buoyancy: 1, wind: 1 },
    hp: 200,
  });
}

async function village(kind, p, o = {}) {
  if (kind === 'house') {
    const { buildHouse } = await import('../render/villageHouse.js');
    const out = buildHouse(p, p.seed ?? 1);
    return bakeParts(out.parts ?? out, { hp: 1200, zones: 6, ...o });
  }
  const { buildProp } = await import('../render/villageProps.js');
  return bakeParts(buildProp(kind, p).parts, { hp: 80, ...o });
}

async function dockPiece(kind, p = {}, o = {}) {
  const { buildDockPiece } = await import('../render/docks.js');
  const out = buildDockPiece(kind, p);
  return bakeParts(out.parts ?? out, o);
}

async function cetacean(kind) {
  const C = await import('../render/cetaceans.js');
  const whale = kind === 'whale';
  // (1 long along +z in the builder; scaled as the world scales them: a bottlenose 2.6 m, a humpback 14 m)
  const root = new THREE.Group();
  root.scale.setScalar(whale ? 14 : 2.6);
  const skin = bakeMaterial({ roughness: 1, color: whale ? 0x3c434a : 0x6f7c87 });
  const body = new THREE.Mesh(whale ? C.whaleGeometry(1) : C.dolphinGeometry(1), skin);
  root.add(body);
  // (a humpback's pectorals apart, on their pivots: render/cetaceans.js holds them out and down)
  const pecs = whale ? [1, -1].map((sd) => {
    const piv = new THREE.Group();
    piv.position.set(sd * 0.075, -0.055, 0.5 - 0.27);
    piv.rotation.set(0, sd * 0.5, sd * -0.55, 'YXZ');
    piv.add(new THREE.Mesh(C.humpbackPec(sd), skin));
    root.add(piv);
    return piv;
  }) : [];
  const parts = [['Body', body], ...pecs.map((p, i) => [`Pectoral ${i ? 'R' : 'L'}`, p])];
  return bakeObject(root, parts, {
    material: Object.fromEntries(parts.map(([n]) => [n, 'skin'])),
    like: kind,
    pivots: pecs.map((p, i) => ({ name: `pec${i ? 'R' : 'L'}`, label: `Pectoral ${i ? 'R' : 'L'}`, of: p, axis: [0, 0, 1], min: -1, max: 1, parts: [`Pectoral ${i ? 'R' : 'L'}`] })),
    physics: { environment: 'sea', gravity: 1, buoyancy: 1, wind: 0 }, effect: 'blood', hp: whale ? 3000 : 300, zones: 3,
  });
}

/**
 * The giant spider (sim/giantSpider.js, drawn by render/giantSpider.js) at rest: no figure of its own, so one is written
 * from the sim's own layout: spawned on flat ground with no lair (sim/giantSpider.js spawnSpider: its legs planted where
 * its footRest puts them, its joints by its own IK) and drawn by its renderer at that pose; its instanced parts made
 * plain (the chitin under its hair: the hair's shells are the renderer's shader), a piece each. Its legs' segments
 * (coxa, femur, tibia, metatarsus) on pivots, each the child of the one before (the coxa swings about the vertical,
 * the rest bend in the leg's plane), its palps too: so it can be rigged and posed.
 */
async function giantSpider() {
  const { spawnSpider } = await import('../sim/giantSpider.js');
  const { GiantSpiderRenderer } = await import('../render/giantSpider.js');
  const world = { size: [20, 10, 20], h: 0.1 };
  const O = [10, 0, 10];
  const S = spawnSpider(world, { at: O, lair: null, seed: 3 });
  const holder = new THREE.Group();
  const R = new GiantSpiderRenderer(holder);
  R.update(world, 0, 0, { x: O[0], y: 2, z: O[2] + 4 });
  const it = [...R.items.values()][0];
  const root = new THREE.Group();
  const COL = { carapace: 0x3a2a1e, abdomen: 0x2e2218, cheli: 0x2a1c14, fang: 0x1a0705, eye: 0x050403, leg: 0x3b2b1f };
  const mats = Object.fromEntries(Object.entries(COL).map(([k, c]) => [k, bakeMaterial({ roughness: k === 'eye' || k === 'fang' ? 0.2 : 0.85, color: c })]));
  const m4 = new THREE.Matrix4();
  // (an instance of an instanced mesh, plain, where it is: moved to the spider's own frame, its feet on y = 0)
  const plain = (IM, i, mat) => {
    IM.getMatrixAt(i, m4);
    const g = IM.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(IM.matrix, m4));
    g.translate(-O[0], -O[1], -O[2]);
    const m = new THREE.Mesh(g, mat);
    root.add(m);
    return m;
  };
  const parts = [];
  // (the carapace and abdomen: their first shell, the skin)
  parts.push(['Carapace', plain(it.carapace, 0, mats.carapace)], ['Abdomen', plain(it.abdomen, 0, mats.abdomen)]);
  for (let i = 0; i < 2; i++) parts.push([`Chelicera ${i ? 'R' : 'L'}`, plain(it.cheli, i, mats.cheli)], [`Fang ${i ? 'R' : 'L'}`, plain(it.fangs, i, mats.fang)]);
  parts.push(['Eyes', Array.from({ length: it.eyes.count }, (_, i) => plain(it.eyes, i, mats.eye))]);
  // (the legs: the renderer put each leg's segments in order, coxa…meta, then the palps' tibia and meta)
  const legName = (L) => `Leg ${L.side < 0 ? 'L' : 'R'}${L.j + 1}`;
  const SEG = ['coxa', 'femur', 'tibia', 'meta'];
  const SEG_LABEL = { coxa: 'coxa', femur: 'femur', tibia: 'tibia', meta: 'metatarsus' };
  const n = { coxa: 0, femur: 0, tibia: 0, meta: 0 };
  const pivots = [];
  const here = (p) => {
    const o = new THREE.Object3D();
    o.position.set(p[0] - O[0], p[1] - O[1], p[2] - O[2]);
    root.add(o);
    return o;
  };
  const up = [0, 1, 0];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => {
    const l = Math.hypot(...a) || 1;
    return a.map((v) => v / l);
  };
  for (const L of S.legs) {
    if (!L.knee) continue;
    const joints = [L.hip, L.coxa, L.knee, L.ankle];
    // (its plane's normal: across the leg, seen from above: the knee and ankle bend about it)
    const out = unit([L.foot[0] - L.hip[0], 0, L.foot[2] - L.hip[2]]);
    const bendAxis = unit(cross(up, out));
    SEG.forEach((seg, k) => {
      const name = `${legName(L)} ${SEG_LABEL[seg]}`;
      parts.push([name, plain(it.legs[seg], n[seg]++, mats.leg)]);
      const pname = `${legName(L).replace(/ /g, '')}${seg}`;
      pivots.push({ name: pname, label: name, role: 'other', of: here(joints[k]), axis: k === 0 ? up : bendAxis, min: k === 0 ? -0.5 : -0.7, max: k === 0 ? 0.5 : 0.7, parts: [name], ...(k ? { parent: `${legName(L).replace(/ /g, '')}${SEG[k - 1]}` } : {}) });
    });
  }
  S.palps.forEach((P, i) => {
    if (!P.base) return;
    const side = P.side < 0 ? 'L' : 'R';
    parts.push([`Palp ${side} base`, plain(it.legs.tibia, n.tibia++, mats.leg)], [`Palp ${side} tip`, plain(it.legs.meta, n.meta++, mats.leg)]);
    pivots.push({ name: `palp${side}`, label: `Palp ${side}`, role: 'other', of: here(P.base), axis: [1, 0, 0], min: -0.6, max: 0.6, parts: [`Palp ${side} base`, `Palp ${side} tip`] });
    void i;
  });
  R.dispose();
  return bakeObject(root, parts, {
    material: Object.fromEntries(parts.map(([nm]) => [nm, /Eyes|Fang/.test(nm) ? 'bone' : 'skin'])),
    like: 'spider',
    pivots,
    physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 0 },
    effect: 'blood',
    hp: 240,
    zones: 4,
  });
}

/** A bone of an ape's or a monkey's skeleton (render/apeAnatomy.js BONES, monkeyAnatomy.js MBONES) → the piece it is in. */
function primatePart(bone) {
  const m = /^(clav|upperArm|foreArm|hand|fingA|fingB|thumb|thigh|shin|foot|toes)([LR])$/.exec(bone);
  if (m) {
    const P = { clav: 'Body', upperArm: 'Upper arm', foreArm: 'Forearm', hand: 'Hand', fingA: 'Hand', fingB: 'Hand', thumb: 'Hand', thigh: 'Thigh', shin: 'Shin', foot: 'Foot', toes: 'Foot' }[m[1]];
    return P === 'Body' ? P : `${P} ${m[2]}`;
  }
  if (/^tail/.test(bone)) return 'Tail';
  if (/^(root|pelvis|spine1|spine2)$/.test(bone)) return 'Body';
  return 'Head';
}

/**
 * A great ape or a monkey as the world sculpts it (render/creatureSculpt.js: its anatomy melted and meshed, the grid the
 * medium preset's), at its rest (standing, its arms down and out, as its skeleton's rest is), one individual of a kind:
 * its skin in its coat's colours (each vertex's, the sculpt's: a silverback's saddle, a chimpanzee's pale face), its
 * limbs as pieces by the bone each vertex follows most, each on a pivot at its joint (shoulder, elbow, wrist, hip, knee,
 * ankle, the neck, the tail's root), each the child of the one before. Its hair is not in it: the world draws it as
 * shells over the skin by a shader of its own (render/apes.js coatMaterial), which a .glb does not carry.
 */
async function primate(kind, build, size = 1) {
  const { sculptNow } = await import('../render/sculptClient.js');
  const A = kind === 'ape' ? await import('../render/apeAnatomy.js') : await import('../render/monkeyAnatomy.js');
  const BONES = kind === 'ape' ? A.BONES : A.MBONES;
  const rest = kind === 'ape' ? A.restOf(build) : A.monkeyRest(build);
  const M = sculptNow(kind, build, kind === 'ape' ? 1.6 : 1.9);
  const partOfV = new Array(M.vertices);
  for (let v = 0; v < M.vertices; v++) {
    let best = 0;
    for (let j = 1; j < 4; j++) if (M.skinWeight[v * 4 + j] > M.skinWeight[v * 4 + best]) best = j;
    partOfV[v] = primatePart(BONES[M.skinIndex[v * 4 + best]]?.[0] ?? 'root');
  }
  // (a triangle to the piece two of its corners are in, else its first's)
  const tris = new Map();
  for (let t = 0; t < M.index.length; t += 3) {
    const [a, b, c] = [M.index[t], M.index[t + 1], M.index[t + 2]].map((v) => partOfV[v]);
    const p = b === c ? b : a;
    if (!tris.has(p)) tris.set(p, []);
    tris.get(p).push(M.index[t], M.index[t + 1], M.index[t + 2]);
  }
  const root = new THREE.Group();
  root.scale.setScalar(size);
  const skin = bakeMaterial({ roughness: 0.9, color: 0xffffff });
  const parts = [];
  for (const [name, idx] of tris) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(M.position, 3));
    g.setAttribute('color', new THREE.BufferAttribute(M.color, 3));
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, skin);
    root.add(mesh);
    parts.push([name, mesh]);
  }
  root.updateMatrixWorld(true);
  const B = Object.fromEntries(BONES.map(([n], i) => [n, rest[i]]));
  const here = (p) => {
    const o = new THREE.Object3D();
    o.position.set(...p);
    root.add(o);
    return o;
  };
  const have = new Set(tris.keys());
  const pivots = [];
  const piv = (name, label, bone, axis, min, max, part, parent = null) => have.has(part) && B[bone] && pivots.push({ name, label, role: 'other', of: here(B[bone]), axis, min, max, parts: [part], ...(parent ? { parent } : {}) });
  piv('neck', 'Neck', 'neck', [1, 0, 0], -0.5, 0.5, 'Head');
  for (const s of ['L', 'R']) {
    piv(`shoulder${s}`, `Shoulder ${s}`, `upperArm${s}`, [1, 0, 0], -1.2, 1.2, `Upper arm ${s}`);
    piv(`elbow${s}`, `Elbow ${s}`, `foreArm${s}`, [1, 0, 0], -1.4, 0.1, `Forearm ${s}`, `shoulder${s}`);
    piv(`wrist${s}`, `Wrist ${s}`, `hand${s}`, [1, 0, 0], -0.7, 0.7, `Hand ${s}`, `elbow${s}`);
    piv(`hip${s}`, `Hip ${s}`, `thigh${s}`, [1, 0, 0], -1, 1, `Thigh ${s}`);
    piv(`knee${s}`, `Knee ${s}`, `shin${s}`, [1, 0, 0], -0.1, 1.4, `Shin ${s}`, `hip${s}`);
    piv(`ankle${s}`, `Ankle ${s}`, `foot${s}`, [1, 0, 0], -0.6, 0.6, `Foot ${s}`, `knee${s}`);
  }
  piv('tail', 'Tail', 'tail1', [0, 1, 0], -0.8, 0.8, 'Tail');
  return bakeObject(root, parts, {
    material: Object.fromEntries(parts.map(([n]) => [n, 'skin'])),
    like: kind,
    pivots,
    physics: { environment: 'land', gravity: 1, buoyancy: 0, wind: 0 },
    effect: 'blood',
    hp: kind === 'ape' ? 400 : 80,
    zones: 4,
  });
}

/* ------------------------------------------------------------------ the recipes */

const V = 'From the code: vehicles';
const C = 'From the code: creatures';
const B = 'From the code: buildings and props';

const SPECIES_NAMES = {
  cat: 'Cat', tiger: 'Tiger', leopard: 'Leopard', lion: 'Lion', squirrel: 'Squirrel', rabbit: 'Rabbit', mouse: 'Mouse', adder: 'Adder', grassSnake: 'Grass snake',
  songbird: 'Songbird', starling: 'Starling', owl: 'Owl', bat: 'Bat', swallow: 'Swallow', chicken: 'Chicken',
};
const SPECIES_KG = { cat: 4.5, tiger: 220, leopard: 60, lion: 190, squirrel: 0.4, rabbit: 2, mouse: 0.03, adder: 0.15, grassSnake: 0.25, songbird: 0.03, starling: 0.08, owl: 0.6, bat: 0.02, swallow: 0.02, chicken: 2.5 };
const BREED_NAMES = { shepherd: 'German shepherd', malinois: 'Malinois', labrador: 'Labrador', husky: 'Husky', wolf: 'Wolf' };
const BIRDS = new Set(['songbird', 'starling', 'owl', 'bat', 'swallow', 'chicken']);

export const BAKED_RECIPES = [
  ...Object.entries(SPECIES_NAMES).map(([sp, name]) => ({
    id: `example-${sp.replace(/([A-Z])/g, '-$1').toLowerCase()}`, name, tags: [sp, BIRDS.has(sp) ? 'bird' : 'animal', 'animal', 'creature', 'rigged'].filter((t, i, a) => a.indexOf(t) === i), category: C, kind: 'creature', kg: SPECIES_KG[sp],
    notes: `The ${name.toLowerCase()} as the world builds it (render/animals.js buildAnimal, at rest: objects/creatures.js creatureMesh), baked as an object: its parts as pieces, hit zones; four-legged ones rigged (objects/rigFit.js fitQuadruped).`,
    build: () => creature(`sp:${sp}`),
  })),
  ...Object.entries(BREED_NAMES).map(([k, name]) => ({
    id: `example-dog-${k}`, name, tags: [k, 'dog', 'animal', 'creature', 'rigged'], category: C, kind: 'creature', kg: k === 'wolf' ? 40 : 30,
    notes: `The ${name} as the world builds it (render/dogs.js buildDog, standing), baked as an object: its parts as pieces, hit zones, rigged as a four-legged animal (objects/rigFit.js fitQuadruped).`,
    build: () => creature(`dog:${k}`),
  })),
  { id: 'example-giant-spider', name: 'Giant spider', tags: ['spider', 'giant', 'monster', 'creature', 'rigged'], category: C, kind: 'creature', kg: 60, notes: 'The giant spider (sim/giantSpider.js, drawn by render/giantSpider.js) at a neutral rest written from the sim’s own leg layout (spawned on flat ground: its feet where it plants them, its joints by its IK), its chitin under its hair: carapace, abdomen, chelicerae, fangs, eyes, and each leg’s coxa, femur, tibia and metatarsus a piece on a pivot, each the child of the one before, the palps too.', build: giantSpider },
  { id: 'example-gorilla-silverback', name: 'Gorilla (silverback)', tags: ['gorilla', 'silverback', 'ape', 'primate', 'animal', 'creature', 'rigged'], category: C, kind: 'creature', kg: 170, notes: 'A silverback gorilla as the world sculpts him (render/creatureSculpt.js apeSculpt, render/apeAnatomy.js silverback, the medium preset’s grid) at his skeleton’s rest: his skin in his coat’s colours (the silver saddle), his limbs as pieces on pivots (neck, shoulders, elbows, wrists, hips, knees, ankles). His hair is not in it: the world draws it as shells by its own shader (render/apes.js coatMaterial).', build: () => primate('ape', 'silverback') },
  { id: 'example-chimpanzee', name: 'Chimpanzee', tags: ['chimpanzee', 'chimp', 'ape', 'primate', 'animal', 'creature', 'rigged'], category: C, kind: 'creature', kg: 55, notes: 'A chimpanzee as the world sculpts him (render/creatureSculpt.js apeSculpt, render/apeAnatomy.js chimpanzee, 0.92 of a gorilla as render/apes.js draws him) at his skeleton’s rest: his skin in his coat’s colours, his pale face, his limbs as pieces on pivots. His hair: the world’s shells (render/apes.js), not in it.', build: () => primate('ape', 'chimpanzee', 0.92) },
  ...[['macaque', 'Macaque', 8], ['capuchin', 'Capuchin', 3.5], ['langur', 'Langur', 12]].map(([k, name, kg]) => ({
    id: `example-monkey-${k}`, name, tags: [k, 'monkey', 'primate', 'animal', 'creature', 'rigged'], category: C, kind: 'creature', kg,
    notes: `A ${name.toLowerCase()} as the world sculpts it (render/creatureSculpt.js monkeySculpt, render/monkeyAnatomy.js ${k}) at its skeleton’s rest, its tail straight out behind: its skin in its coat’s colours, its limbs and tail as pieces on pivots. Its hair: the world’s shells (render/monkeys.js), not in it.`,
    build: () => primate('monkey', k),
  })),
  { id: 'example-dolphin', name: 'Dolphin', tags: ['dolphin', 'sea', 'animal', 'creature'], category: C, kind: 'creature', kg: 150, notes: 'The bottlenose dolphin of render/cetaceans.js (dolphinGeometry) baked as an object, 2.6 m long.', build: () => cetacean('dolphin') },
  { id: 'example-whale', name: 'Humpback whale', tags: ['whale', 'humpback', 'sea', 'animal', 'creature'], category: C, kind: 'creature', kg: 30000, notes: 'The humpback of render/cetaceans.js (whaleGeometry, humpbackPec) baked as an object, 14 m: its body and its two pectorals on pivots.', build: () => cetacean('whale') },
  { id: 'example-train-car', name: 'Train car', tags: ['train', 'rail', 'vehicle'], category: V, kind: 'vehicle', kg: 45000, notes: 'A car of the train (render/railTrain.js buildTrain) baked as an object (its doors shut, as it stands at a platform).', build: train },
  { id: 'example-sedan', name: 'Sedan (shaped)', tags: ['car', 'sedan', 'vehicle', 'rigged'], category: V, kind: 'vehicle', kg: 1300, notes: 'The shaped sedan the city drives (render/carShape.js buildShapedCar) baked as an object: body, glass and four wheels on pivots.', build: () => shapedCar({ L: 4.4, W: 1.8, H: 1.45 }, '#2f5fa8') },
  { id: 'example-suv', name: 'SUV (shaped)', tags: ['car', 'suv', 'jeep', 'vehicle', 'rigged'], category: V, kind: 'vehicle', kg: 2100, notes: 'The shaped SUV (render/carShape.js buildShapedCar, family suv) baked as an object: body, glass and four wheels on pivots.', build: () => shapedCar({ L: 4.7, W: 1.9, H: 1.75 }, '#4a5a3a') },
  { id: 'example-van', name: 'Van (shaped)', tags: ['car', 'van', 'vehicle', 'rigged'], category: V, kind: 'vehicle', kg: 2600, notes: 'The shaped van (render/carShape.js buildShapedCar, family van) baked as an object: body, glass and four wheels on pivots.', build: () => shapedCar({ L: 5.2, W: 2.0, H: 2.1 }, '#d8d8d2') },
  { id: 'example-truck', name: 'Truck (shaped)', tags: ['truck', 'lorry', 'vehicle', 'rigged'], category: V, kind: 'vehicle', kg: 9000, notes: 'The shaped truck (render/carShape.js buildShapedCar, family truck) baked as an object: body, glass and wheels on pivots.', build: () => shapedCar({ L: 7.5, W: 2.4, H: 3.0 }, '#a8322a') },
  { id: 'example-rowboat-detailed', name: 'Rowing boat (detailed)', tags: ['boat', 'rowboat', 'vehicle'], category: V, kind: 'vehicle', kg: 180, notes: 'The rowing boat the world floats (render/rowBoatMesh.js buildRowBoatMesh) baked as an object: hull, thwarts and oars.', build: rowBoatDetailed },
  { id: 'example-dock-launch', name: 'Shipyard launch', tags: ['boat', 'launch', 'docks', 'vehicle'], category: V, kind: 'vehicle', kg: 400, notes: 'The shipyard’s boat (render/docks.js buildDockPiece launch): thwarts and oars.', build: () => dockPiece('launch', {}, { physics: { environment: 'sea', gravity: 1, buoyancy: 1, wind: 1 } }) },
  { id: 'example-dock-sheers', name: 'Sheer legs', tags: ['sheers', 'crane', 'docks', 'prop'], category: B, kind: 'thing', kg: 600, notes: 'The shipyard’s sheer legs (render/docks.js buildDockPiece sheers): two spars lashed at the head, a tackle hanging from it.', build: () => dockPiece('sheers', { h: 9 }) },
  { id: 'example-village-house', name: 'Village house (stone, two storeys)', tags: ['house', 'village', 'building', 'stone'], category: B, kind: 'building', kg: 60000, notes: 'A village house as the world builds it (render/villageHouse.js buildHouse): stone ground floor, jettied upper storey, tiled roof; walls, timbers, windows, door and roof as pieces.', build: () => village('house', { width: 7, depth: 5.5, storeys: 2, ground: 'stone', roof: 'tile', jetty: 0.4, seed: 3 }) },
  { id: 'example-village-cottage', name: 'Village cottage (thatched)', tags: ['house', 'cottage', 'village', 'building', 'thatch'], category: B, kind: 'building', kg: 30000, notes: 'A thatched one-storey cottage (render/villageHouse.js buildHouse): plastered walls, thatched roof.', build: () => village('house', { width: 6, depth: 4.5, storeys: 1, ground: 'plaster', roof: 'thatch', jetty: 0, seed: 7 }) },
  ...[['barrel', 'Barrels', 60, { count: 3 }], ['crate', 'Crates', 40, { count: 4 }], ['cart', 'Hand cart', 150, {}], ['well', 'Well', 3000, {}], ['fence', 'Village fence', 40, { length: 4 }], ['woodpile', 'Woodpile', 300, {}], ['sacks', 'Sacks', 100, {}], ['lantern', 'Lantern post', 20, {}], ['stall', 'Market stall', 120, {}], ['forge', 'Forge', 2000, {}], ['hive', 'Beehive', 25, {}]].map(([k, name, kg, p]) => ({
    id: `example-village-${k}`, name, tags: [k, 'village', 'prop'], category: B, kind: 'thing', kg,
    notes: `The village’s ${name.toLowerCase()} as the world builds it (render/villageProps.js buildProp ${k}) baked as an object: its parts as pieces, hit zones.`,
    build: () => village(k, { seed: 1, ...p }),
  })),
];
